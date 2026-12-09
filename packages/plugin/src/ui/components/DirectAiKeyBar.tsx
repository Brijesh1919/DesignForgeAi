import React, { useState } from "react";
import { useAppStore } from "../stores/appStore";
import { useFigmaMessages } from "../hooks/useFigmaMessages";
import {
  PROVIDER_PRESETS,
  normalizeProviderId,
  type AiProviderId,
} from "../utils/direct-ai-client";

/**
 * Compact inline AI provider, model & API key setup bar used in Photo and AI tabs.
 * Auto-saves changes to figma.clientStorage so users can bring their own key
 * and run Photo, AI Create, and AI Copilot without running a local backend.
 */
export const DirectAiKeyBar: React.FC = () => {
  const { settings, updateSetting } = useAppStore();
  const { sendMessage } = useFigmaMessages();

  const providerId = normalizeProviderId(settings.aiProvider);
  const preset = PROVIDER_PRESETS[providerId];
  const hasKey = Boolean(settings.apiKey && settings.apiKey.trim().length > 0);
  const needsKeySetup = preset.isDirect && !hasKey;

  const [expanded, setExpanded] = useState<boolean>(needsKeySetup);
  const [showKey, setShowKey] = useState<boolean>(false);

  const persist = (patch: Partial<typeof settings>) => {
    const next = { ...settings, ...patch };
    for (const [k, v] of Object.entries(patch)) {
      updateSetting(k as keyof typeof settings, v as any);
    }
    sendMessage({ type: "SAVE_SETTINGS", payload: next });
  };

  const handleProviderChange = (nextId: AiProviderId) => {
    const nextPreset = PROVIDER_PRESETS[nextId];
    persist({
      aiProvider: nextId,
      geminiModel: nextPreset.defaultModel,
    });
    if (nextPreset.isDirect && !hasKey) {
      setExpanded(true);
    }
  };

  return (
    <div
      style={{
        background: "var(--bg-secondary)",
        border: needsKeySetup
          ? "1px solid rgba(245, 158, 11, 0.45)"
          : "1px solid var(--border-default)",
        borderRadius: "var(--radius-md)",
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      {/* Top compact summary bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              flexShrink: 0,
              background: preset.isDirect
                ? hasKey
                  ? "#10b981"
                  : "#f59e0b"
                : "#6366f1",
            }}
          />
          <div
            style={{
              fontSize: "11px",
              color: "var(--text-primary)",
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {preset.isDirect ? (
              <>
                {preset.label.replace(" (Direct — No Backend)", "")} •{" "}
                <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                  {settings.geminiModel || preset.defaultModel}
                </span>
              </>
            ) : (
              <>
                {preset.label} •{" "}
                <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                  {settings.backendUrl || "http://localhost:3001"}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          style={{
            background: needsKeySetup ? "rgba(245, 158, 11, 0.16)" : "var(--surface-glass)",
            border: needsKeySetup
              ? "1px solid rgba(245, 158, 11, 0.4)"
              : "1px solid var(--border-default)",
            borderRadius: "var(--radius-sm)",
            color: needsKeySetup ? "#fbbf24" : "var(--text-secondary)",
            fontSize: "11px",
            fontWeight: 600,
            padding: "4px 8px",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          {expanded
            ? "Hide Setup"
            : needsKeySetup
              ? "Add API Key"
              : "API / Model"}
        </button>
      </div>

      {/* Expandable configuration fields */}
      {expanded && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            paddingTop: "6px",
            borderTop: "1px solid var(--border-default)",
          }}
        >
          {/* Provider selector */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "10px",
                  fontWeight: 600,
                  color: "var(--text-tertiary)",
                  marginBottom: "4px",
                  textTransform: "uppercase",
                }}
              >
                AI Mode / Provider
              </label>
              <select
                value={providerId}
                onChange={(e) => handleProviderChange(e.target.value as AiProviderId)}
                className="select"
                style={{ fontSize: "11px", padding: "6px 8px", height: "32px" }}
              >
                {Object.values(PROVIDER_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Model input */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "10px",
                  fontWeight: 600,
                  color: "var(--text-tertiary)",
                  marginBottom: "4px",
                  textTransform: "uppercase",
                }}
              >
                Model Name
              </label>
              <input
                type="text"
                value={settings.geminiModel}
                onChange={(e) => persist({ geminiModel: e.target.value })}
                placeholder={preset.defaultModel}
                className="input"
                style={{ fontSize: "11px", padding: "6px 8px", height: "32px" }}
              />
            </div>
          </div>

          {/* Preset model quick chips */}
          {preset.presetModels.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
              {preset.presetModels.map((modelSlug) => {
                const isSelected = (settings.geminiModel || preset.defaultModel) === modelSlug;
                return (
                  <button
                    key={modelSlug}
                    type="button"
                    onClick={() => persist({ geminiModel: modelSlug })}
                    style={{
                      fontSize: "10px",
                      padding: "2px 7px",
                      borderRadius: "999px",
                      border: isSelected
                        ? "1px solid var(--accent-primary)"
                        : "1px solid var(--border-default)",
                      background: isSelected ? "rgba(139, 92, 246, 0.18)" : "var(--bg-primary)",
                      color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                      cursor: "pointer",
                    }}
                  >
                    {modelSlug}
                  </button>
                );
              })}
            </div>
          )}

          {/* API Key or Backend URL */}
          {preset.isDirect ? (
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "10px",
                  fontWeight: 600,
                  color: "var(--text-tertiary)",
                  marginBottom: "4px",
                  textTransform: "uppercase",
                }}
              >
                Your API Key (Runs Direct — No Backend Server Needed)
              </label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type={showKey ? "text" : "password"}
                  value={settings.apiKey}
                  onChange={(e) => persist({ apiKey: e.target.value })}
                  placeholder={preset.keyPlaceholder}
                  className="input input--mono"
                  style={{ flex: 1, fontSize: "11px", padding: "6px 8px", height: "32px" }}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  style={{
                    background: "var(--surface-glass)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-sm)",
                    color: "var(--text-secondary)",
                    fontSize: "11px",
                    padding: "0 10px",
                    cursor: "pointer",
                  }}
                >
                  {showKey ? "Hide" : "Show"}
                </button>
              </div>
              <p style={{ fontSize: "10px", color: "var(--text-tertiary)", margin: "4px 0 0 0" }}>
                {preset.helperText}
              </p>
            </div>
          ) : (
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "10px",
                  fontWeight: 600,
                  color: "var(--text-tertiary)",
                  marginBottom: "4px",
                  textTransform: "uppercase",
                }}
              >
                Backend URL
              </label>
              <input
                type="text"
                value={settings.backendUrl}
                onChange={(e) => persist({ backendUrl: e.target.value })}
                placeholder="http://localhost:3001"
                className="input"
                style={{ fontSize: "11px", padding: "6px 8px", height: "32px" }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
