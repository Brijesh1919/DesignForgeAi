import React, { useState, useEffect, useRef, useCallback } from "react";
import { useAppStore } from "../stores/appStore";
import { useAnalysis } from "../hooks/useAnalysis";
import { useFigmaMessages } from "../hooks/useFigmaMessages";
import { DirectAiKeyBar } from "./DirectAiKeyBar";
import {
  isDirectProvider,
  generateCopilotEditDirect,
} from "../utils/direct-ai-client";

const CREATE_EXAMPLE_PROMPTS = [
  "Create a modern SaaS landing page for an AI resume builder with hero, features, pricing and testimonials.",
  "Design a sleek dark-mode crypto analytics dashboard with portfolio overview, live chart, and recent transactions.",
  "Build a clean mobile banking app screen with balance card, quick transfer buttons, and activity list.",
];

const COPILOT_EXAMPLE_PROMPTS = [
  "Increase text contrast and make headings bolder with clearer hierarchy",
  "Convert child groups into clean Auto Layout with balanced 16px gaps and padding",
  "Round corners to 16px and add subtle layered card drop shadows",
  "Restyle this frame in a clean minimal dark theme while keeping layout intact",
];

type AiTabSubMode = "create" | "copilot";

export const GenerateAIView: React.FC = () => {
  const { aiPrompt, setAiPrompt, isGeneratingAi, settings, addToast } = useAppStore();
  const { generateFromPrompt } = useAnalysis();
  const { sendMessage } = useFigmaMessages();

  const [subMode, setSubMode] = useState<AiTabSubMode>("create");
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [duplicateFirst, setDuplicateFirst] = useState(true);
  const [isApplyingCopilot, setIsApplyingCopilot] = useState(false);
  const [selectionNodes, setSelectionNodes] = useState<any[]>([]);
  const [copilotStatus, setCopilotStatus] = useState<{
    type: "success" | "error";
    summary: string;
    details?: string;
  } | null>(null);

  const pendingRequestsRef = useRef<Map<string, (payload: any) => void>>(new Map());

  const requestSelectionRefresh = useCallback(() => {
    const requestId = `copilot-sel-${Date.now()}`;
    sendMessage({ type: "GET_CANVAS_SELECTION", payload: { requestId } });
  }, [sendMessage]);

  const sendPluginRequest = useCallback(
    <T = any>(
      msgFactory: (requestId: string) => any,
      prefix: string,
      timeoutMs = 15000
    ): Promise<T> => {
      return new Promise((resolve, reject) => {
        const requestId = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const timer = window.setTimeout(() => {
          if (pendingRequestsRef.current.has(requestId)) {
            pendingRequestsRef.current.delete(requestId);
            reject(new Error("Figma sandbox request timed out."));
          }
        }, timeoutMs);

        pendingRequestsRef.current.set(requestId, (payload: T) => {
          window.clearTimeout(timer);
          resolve(payload);
        });

        sendMessage(msgFactory(requestId));
      });
    },
    [sendMessage]
  );

  // Listen for selection changes & eval script execution responses from controller.ts
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg || !msg.type) return;

      if (msg.type === "CANVAS_SELECTION_RESULT") {
        const nodes = Array.isArray(msg.payload?.selection)
          ? msg.payload.selection
          : Array.isArray(msg.payload?.nodes)
            ? msg.payload.nodes
            : [];
        setSelectionNodes(nodes);

        const reqId = msg.payload?.requestId;
        if (reqId && pendingRequestsRef.current.has(reqId)) {
          const resolve = pendingRequestsRef.current.get(reqId)!;
          pendingRequestsRef.current.delete(reqId);
          resolve(msg.payload);
        }
      }

      if (msg.type === "EVAL_SCRIPT_RESULT") {
        const reqId = msg.payload?.requestId;
        if (reqId && pendingRequestsRef.current.has(reqId)) {
          const resolve = pendingRequestsRef.current.get(reqId)!;
          pendingRequestsRef.current.delete(reqId);
          resolve(msg.payload);
        }
      }
    };

    window.addEventListener("message", onMessage);
    requestSelectionRefresh();
    return () => window.removeEventListener("message", onMessage);
  }, [requestSelectionRefresh]);

  useEffect(() => {
    if (subMode === "copilot") {
      requestSelectionRefresh();
    }
  }, [subMode, requestSelectionRefresh]);

  // Create New workflow
  const handleCreateGenerate = () => {
    if (!aiPrompt.trim() || isGeneratingAi) return;
    generateFromPrompt(aiPrompt);
  };

  // Inline Canvas Copilot workflow
  const handleRunCopilot = async () => {
    if (!copilotPrompt.trim() || isApplyingCopilot) return;

    if (!isDirectProvider(settings.aiProvider)) {
      addToast("error", "Select Google Gemini, OpenRouter, or OpenAI in the AI Setup bar above.");
      setCopilotStatus({
        type: "error",
        summary: "Direct AI provider required for Copilot",
        details: "Pick Google Gemini, OpenRouter, or OpenAI in the setup bar above and enter your API key.",
      });
      return;
    }

    try {
      setIsApplyingCopilot(true);
      setCopilotStatus(null);

      // 1. Pull latest live selection tree right before prompting AI
      const selPayload = await sendPluginRequest<{ selection?: any[]; nodes?: any[] }>(
        (requestId) => ({ type: "GET_CANVAS_SELECTION", payload: { requestId } }),
        "copilot-sel"
      );
      const freshNodes = Array.isArray(selPayload?.selection)
        ? selPayload.selection
        : Array.isArray(selPayload?.nodes)
          ? selPayload.nodes
          : selectionNodes;
      setSelectionNodes(freshNodes);

      if (!freshNodes || freshNodes.length === 0) {
        throw new Error("Select a frame or layer on your Figma canvas first.");
      }

      // 2. Ask configured Direct AI provider for executable Figma Plugin API script
      let editPlan = await generateCopilotEditDirect(copilotPrompt, freshNodes, settings);

      // 3. Execute on Figma canvas
      let evalRes = await sendPluginRequest<{ success: boolean; data?: any; error?: string }>(
        (requestId) => ({
          type: "EXECUTE_EVAL_SCRIPT",
          payload: {
            requestId,
            code: editPlan.code,
            duplicateFirst,
          },
        }),
        "copilot-eval"
      );

      // 4. 1 automatic self-heal retry if script threw inside Figma sandbox
      if (!evalRes.success) {
        editPlan = await generateCopilotEditDirect(copilotPrompt, freshNodes, settings, {
          previousCode: editPlan.code,
          errorMessage: evalRes.error || "Unknown Figma API runtime error",
        });

        evalRes = await sendPluginRequest<{ success: boolean; data?: any; error?: string }>(
          (requestId) => ({
            type: "EXECUTE_EVAL_SCRIPT",
            payload: {
              requestId,
              code: editPlan.code,
              duplicateFirst,
            },
          }),
          "copilot-eval-retry"
        );
      }

      if (!evalRes.success) {
        throw new Error(evalRes.error || "Failed to execute Copilot edit on canvas.");
      }

      const details =
        typeof evalRes.data === "string"
          ? evalRes.data
          : evalRes.data !== undefined
            ? JSON.stringify(evalRes.data)
            : undefined;

      setCopilotStatus({
        type: "success",
        summary: editPlan.summary,
        details: details ? `${details} • Press Ctrl+Z to undo` : "Press Ctrl+Z to undo",
      });
      addToast("success", `Copilot applied: ${editPlan.summary}`);
      requestSelectionRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Copilot edit failed";
      setCopilotStatus({
        type: "error",
        summary: "Copilot could not complete this edit",
        details: msg,
      });
      addToast("error", msg);
    } finally {
      setIsApplyingCopilot(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (subMode === "create") {
        handleCreateGenerate();
      } else {
        handleRunCopilot();
      }
    }
  };

  const primaryNode = selectionNodes[0];

  return (
    <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {/* Inline Provider + API Key Bar (No Backend Required) */}
      <DirectAiKeyBar />

      {/* Mode Switch: Create New vs Edit Selected (Copilot) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "4px",
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-md)",
          padding: "4px",
        }}
      >
        <button
          type="button"
          onClick={() => setSubMode("create")}
          style={{
            padding: "7px 10px",
            borderRadius: "var(--radius-sm)",
            border: "none",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
            background: subMode === "create" ? "var(--accent-primary)" : "transparent",
            color: subMode === "create" ? "#ffffff" : "var(--text-secondary)",
            transition: "all var(--transition-fast)",
          }}
        >
          ✨ Create New
        </button>
        <button
          type="button"
          onClick={() => setSubMode("copilot")}
          style={{
            padding: "7px 10px",
            borderRadius: "var(--radius-sm)",
            border: "none",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
            background: subMode === "copilot" ? "var(--accent-primary)" : "transparent",
            color: subMode === "copilot" ? "#ffffff" : "var(--text-secondary)",
            transition: "all var(--transition-fast)",
          }}
        >
          🪄 Edit Selected (Copilot)
        </button>
      </div>

      {subMode === "create" ? (
        <>
          {/* Create Mode Header */}
          <div>
            <h3
              style={{
                fontSize: "14px",
                fontWeight: 700,
                color: "var(--text-primary)",
                margin: "0 0 2px 0",
              }}
            >
              Generate UI from Prompt
            </h3>
            <p style={{ fontSize: "11px", color: "var(--text-secondary)", margin: 0 }}>
              Describe the screen you want and convert it directly into editable Figma layers
            </p>
          </div>

          {/* Prompt Textarea */}
          <div style={{ position: "relative" }}>
            <textarea
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGeneratingAi}
              placeholder='e.g. "Create a modern SaaS landing page for an AI resume builder with navbar, hero, features, testimonials and pricing."'
              className="input"
              style={{
                width: "100%",
                height: "136px",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-md)",
                padding: "12px",
                color: "var(--text-primary)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                lineHeight: 1.55,
                resize: "vertical",
                outline: "none",
                boxSizing: "border-box",
                opacity: isGeneratingAi ? 0.7 : 1,
              }}
            />
            <span
              style={{
                position: "absolute",
                right: "10px",
                bottom: "8px",
                fontSize: "10px",
                color: "var(--text-tertiary)",
                pointerEvents: "none",
              }}
            >
              {aiPrompt.length > 0 ? `${aiPrompt.length} chars • Ctrl+Enter` : "Ctrl+Enter to run"}
            </span>
          </div>

          {/* Quick Examples */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span
              style={{
                fontSize: "10px",
                fontWeight: 600,
                color: "var(--text-tertiary)",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
              💡 Example Prompts
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              {CREATE_EXAMPLE_PROMPTS.map((example, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAiPrompt(example)}
                  disabled={isGeneratingAi}
                  style={{
                    textAlign: "left",
                    background: "var(--surface-glass)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-sm)",
                    padding: "7px 10px",
                    color: "var(--text-secondary)",
                    fontSize: "11px",
                    lineHeight: 1.4,
                    cursor: isGeneratingAi ? "not-allowed" : "pointer",
                  }}
                >
                  "{example}"
                </button>
              ))}
            </div>
          </div>

          {/* Generate Button */}
          <button
            onClick={handleCreateGenerate}
            disabled={isGeneratingAi || !aiPrompt.trim()}
            className="btn btn--primary btn--full btn--lg"
            style={{
              marginTop: "2px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              cursor: isGeneratingAi || !aiPrompt.trim() ? "not-allowed" : "pointer",
            }}
          >
            {isGeneratingAi ? (
              <>
                <span style={{ animation: "spin-slow 2s linear infinite", display: "inline-block" }}>
                  ⚙️
                </span>
                Generating your design...
              </>
            ) : (
              <>
                <span>✨</span>
                Generate HTML/CSS
              </>
            )}
          </button>
        </>
      ) : (
        <>
          {/* Copilot Live Selection Card */}
          <div
            style={{
              background: "var(--bg-secondary)",
              border: primaryNode
                ? "1px solid rgba(16, 185, 129, 0.35)"
                : "1px dashed var(--border-default)",
              borderRadius: "var(--radius-md)",
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.4px",
                  color: primaryNode ? "#34d399" : "var(--text-tertiary)",
                }}
              >
                {primaryNode ? "Selected Target" : "No Canvas Selection"}
              </div>
              <div
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  marginTop: "2px",
                }}
              >
                {primaryNode
                  ? selectionNodes.length > 1
                    ? `${primaryNode.name} (+${selectionNodes.length - 1} more selected)`
                    : `${primaryNode.name} (${primaryNode.type} • ${primaryNode.width}×${primaryNode.height})`
                  : "Click any frame or layer in Figma to edit with AI"}
              </div>
            </div>

            <button
              type="button"
              onClick={requestSelectionRefresh}
              disabled={isApplyingCopilot}
              style={{
                background: "var(--surface-glass)",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-sm)",
                color: "var(--text-secondary)",
                fontSize: "11px",
                padding: "5px 8px",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              ↻ Sync
            </button>
          </div>

          {/* Duplicate Safety Toggle */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "11px",
              color: "var(--text-secondary)",
              cursor: "pointer",
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={duplicateFirst}
              onChange={(e) => setDuplicateFirst(e.target.checked)}
              style={{ accentColor: "var(--accent-primary)" }}
            />
            <span>Duplicate selection side-by-side before editing (safe preview)</span>
          </label>

          {/* Copilot Prompt Textarea */}
          <div style={{ position: "relative" }}>
            <textarea
              value={copilotPrompt}
              onChange={(e) => setCopilotPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isApplyingCopilot}
              placeholder='e.g. "Change primary buttons to #111827, add 24px padding and make the title 28px bold"'
              className="input"
              style={{
                width: "100%",
                height: "116px",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-md)",
                padding: "12px",
                color: "var(--text-primary)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                lineHeight: 1.55,
                resize: "vertical",
                outline: "none",
                boxSizing: "border-box",
                opacity: isApplyingCopilot ? 0.7 : 1,
              }}
            />
            <span
              style={{
                position: "absolute",
                right: "10px",
                bottom: "8px",
                fontSize: "10px",
                color: "var(--text-tertiary)",
                pointerEvents: "none",
              }}
            >
              Ctrl+Enter to apply
            </span>
          </div>

          {/* Quick Copilot Suggestions */}
          <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            <span
              style={{
                fontSize: "10px",
                fontWeight: 600,
                color: "var(--text-tertiary)",
                textTransform: "uppercase",
                letterSpacing: "0.5px",
              }}
            >
              🪄 Quick Canvas Edits
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
              {COPILOT_EXAMPLE_PROMPTS.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCopilotPrompt(chip)}
                  disabled={isApplyingCopilot}
                  style={{
                    textAlign: "left",
                    background: "var(--surface-glass)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-sm)",
                    padding: "5px 8px",
                    color: "var(--text-secondary)",
                    fontSize: "11px",
                    cursor: isApplyingCopilot ? "not-allowed" : "pointer",
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Execution Status Banner */}
          {copilotStatus && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                background:
                  copilotStatus.type === "success"
                    ? "rgba(16, 185, 129, 0.12)"
                    : "rgba(239, 68, 68, 0.12)",
                border:
                  copilotStatus.type === "success"
                    ? "1px solid rgba(16, 185, 129, 0.35)"
                    : "1px solid rgba(239, 68, 68, 0.35)",
                fontSize: "11px",
                lineHeight: 1.45,
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  color: copilotStatus.type === "success" ? "#34d399" : "#f87171",
                }}
              >
                {copilotStatus.type === "success" ? "✅ " : "❌ "}
                {copilotStatus.summary}
              </div>
              {copilotStatus.details && (
                <div style={{ color: "var(--text-secondary)", marginTop: "3px" }}>
                  {copilotStatus.details}
                </div>
              )}
            </div>
          )}

          {/* Apply Copilot Edit Button */}
          <button
            onClick={handleRunCopilot}
            disabled={isApplyingCopilot || !copilotPrompt.trim() || !primaryNode}
            className="btn btn--primary btn--full btn--lg"
            style={{
              marginTop: "2px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              cursor:
                isApplyingCopilot || !copilotPrompt.trim() || !primaryNode
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            {isApplyingCopilot ? (
              <>
                <span style={{ animation: "spin-slow 2s linear infinite", display: "inline-block" }}>
                  ⚙️
                </span>
                Applying AI edit to canvas...
              </>
            ) : (
              <>
                <span>🪄</span>
                Apply Edit to Selection
              </>
            )}
          </button>
        </>
      )}
    </div>
  );
};
