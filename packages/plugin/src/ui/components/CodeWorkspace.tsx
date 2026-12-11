import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useAppStore } from "../stores/appStore";
import { useAnalysis } from "../hooks/useAnalysis";
import { useFigmaMessages } from "../hooks/useFigmaMessages";
import { extractDesignFromHtmlCss, sanitizeDigitLeadingCssClasses } from "../utils/dom-extractor";

type LeftTab = "html" | "css" | "settings";
type SplitViewMode = "split" | "full-code" | "full-preview";
type PreviewViewportMode = "fit" | "fluid" | "1440" | "768" | "375";

export const CodeWorkspace: React.FC = () => {
  const {
    htmlContent,
    cssContent,
    setHtmlContent,
    setCssContent,
    settings,
    updateSetting,
    addToast,
    setAnalysisJson,
    selectedImage,
    clearImage,
    inputMode,
  } = useAppStore();

  const { convertHtmlCssToFigma } = useAnalysis();
  const { sendMessage } = useFigmaMessages();

  const [leftTab, setLeftTab] = useState<LeftTab>("html");
  const [viewMode, setViewMode] = useState<SplitViewMode>("split");
  const [previewMode, setPreviewMode] = useState<PreviewViewportMode>("fit");
  const [splitPercent, setSplitPercent] = useState<number>(48);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(0);

  const [localHtml, setLocalHtml] = useState(htmlContent);
  const [localCss, setLocalCss] = useState(cssContent);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showDeveloper, setShowDeveloper] = useState(false);
  const [liveSceneGraph, setLiveSceneGraph] = useState<string>("");

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(440);

  // Sync state with store on load/change
  useEffect(() => {
    setLocalHtml(htmlContent);
  }, [htmlContent]);

  useEffect(() => {
    setLocalCss(cssContent);
  }, [cssContent]);

  // Measure right preview pane width for Auto-Fit scaling
  useEffect(() => {
    const el = previewViewportRef.current;
    if (!el) return;

    const measure = () => {
      if (el) {
        setContainerWidth(Math.max(180, el.clientWidth - 24));
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode, splitPercent]);

  // Draggable Splitter Mouse Handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const offset = e.clientX - rect.left;
      const newPercent = Math.max(22, Math.min(78, (offset / rect.width) * 100));
      setSplitPercent(newPercent);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging]);

  // Real-time Scene Graph Extraction
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (localHtml.trim()) {
        try {
          const analysis = await extractDesignFromHtmlCss(localHtml, localCss, {
            createAutoLayout: settings.createAutoLayout,
            createComponents: settings.createComponents,
            createVariables: settings.createVariables,
            createPaintStyles: settings.createPaintStyles,
            createTextStyles: settings.createTextStyles,
            generateConstraints: settings.generateConstraints,
            preserveAbsolutePosition: settings.preserveAbsolutePosition,
            optimizeLayerNames: settings.optimizeLayerNames,
            viewportPreset: settings.viewportPreset,
            debugMode: settings.debugMode,
          });
          const jsonStr = JSON.stringify(analysis, null, 2);
          setLiveSceneGraph(jsonStr);
          setAnalysisJson(jsonStr);
        } catch (err) {
          setLiveSceneGraph(`Scene graph error: ${err instanceof Error ? err.message : String(err)}`);
        }
      } else {
        setLiveSceneGraph("");
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [localHtml, localCss, settings, setAnalysisJson]);

  // Detect natural preview width & height from parsed viewport/scene or HTML/CSS
  const { designWidth, designHeight } = useMemo(() => {
    if (selectedImage?.width && selectedImage?.height) {
      return { designWidth: selectedImage.width, designHeight: selectedImage.height };
    }
    try {
      if (liveSceneGraph.startsWith("{")) {
        const parsed = JSON.parse(liveSceneGraph);
        const w = parsed?.rootFrame?.bounds?.width || parsed?.metadata?.sourceWidth;
        const h = parsed?.rootFrame?.bounds?.height || parsed?.metadata?.sourceHeight;
        if (w > 0 && h > 0) {
          return { designWidth: Math.round(w), designHeight: Math.round(h) };
        }
      }
    } catch {
      // ignore
    }
    const presetParts = (settings.viewportPreset || "1440x900").split("x");
    return {
      designWidth: parseInt(presetParts[0] || "1440", 10) || 1440,
      designHeight: parseInt(presetParts[1] || "900", 10) || 900,
    };
  }, [selectedImage, liveSceneGraph, settings.viewportPreset]);

  const effectiveScale = useMemo(() => {
    if (previewMode !== "fit") return 1;
    return Math.min(1, Math.max(0.15, containerWidth / Math.max(1, designWidth)));
  }, [previewMode, containerWidth, designWidth]);

  // Build sanitized srcDoc for right-side Live Preview
  const previewSrcDoc = useMemo(() => {
    if (!localHtml.trim() && !localCss.trim()) {
      return `<!DOCTYPE html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#64748b;font-size:13px;text-align:center;padding:24px;">Paste or write HTML &amp; CSS on the left to preview live here.</body></html>`;
    }

    const { html: safeHtml, css: safeCss } = sanitizeDigitLeadingCssClasses(localHtml, localCss);
    const trimmed = safeHtml.trim();
    const isFullDoc = /<!DOCTYPE\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed);

    if (isFullDoc) {
      if (!safeCss.trim()) {
        return trimmed;
      }
      if (/<\/head>/i.test(trimmed)) {
        return trimmed.replace(/<\/head>/i, `<style>\n${safeCss}\n</style>\n</head>`);
      }
      return `<style>\n${safeCss}\n</style>\n${trimmed}`;
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #ffffff; color: #111827; }
    ${safeCss}
  </style>
</head>
<body>
  ${trimmed}
</body>
</html>`;
  }, [localHtml, localCss]);

  const handleConvert = () => {
    setHtmlContent(localHtml);
    setCssContent(localCss);
    convertHtmlCssToFigma(localHtml, localCss);
  };

  const handleCheckboxChange = (key: keyof typeof settings) => {
    const newVal = !settings[key];
    updateSetting(key, newVal as any);
    sendMessage({ type: "SAVE_SETTINGS", payload: { ...settings, [key]: newVal } });
  };

  const handleExport = (type: "html" | "css" | "json") => {
    let content = "";
    let filename = "";

    if (type === "html") {
      content = localHtml;
      filename = "design.html";
    } else if (type === "css") {
      content = localCss;
      filename = "design.css";
    } else {
      content = liveSceneGraph || "{}";
      filename = "scene-graph.json";
    }

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    addToast("success", `${filename} exported successfully!`);
  };

  const parseDOMTree = (html: string): string => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const formatNode = (node: Element, depth = 0): string => {
        const indent = "  ".repeat(depth);
        const className = node.className ? `.${node.className.trim().split(/\s+/)[0]}` : "";
        const idName = node.id ? `#${node.id}` : "";
        let res = `${indent}<${node.tagName.toLowerCase()}${idName}${className}>\n`;
        for (const child of Array.from(node.children)) {
          res += formatNode(child, depth + 1);
        }
        return res;
      };
      return doc.body.children.length ? Array.from(doc.body.children).map((c) => formatNode(c)).join("") : "Empty DOM";
    } catch {
      return "Invalid HTML DOM Structure";
    }
  };

  const extractTokensFromCss = (css: string): string => {
    const hexMatches = css.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    const varMatches = css.match(/--[\w-]+\s*:\s*[^;]+/g) || [];
    const uniqueHex = Array.from(new Set(hexMatches));
    const uniqueVars = Array.from(new Set(varMatches));
    return `[Colors]\n${uniqueHex.join("\n") || "No colors discovered"}\n\n[CSS Variables]\n${uniqueVars.join("\n") || "No CSS variables discovered"}`;
  };

  const findComponentsInHtml = (html: string): string => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const tagCounts: Record<string, number> = {};
      const walk = (node: Element) => {
        tagCounts[node.tagName.toLowerCase()] = (tagCounts[node.tagName.toLowerCase()] || 0) + 1;
        for (const child of Array.from(node.children)) {
          walk(child);
        }
      };
      for (const child of Array.from(doc.body.children)) {
        walk(child);
      }
      return (
        "Component Candidates (Repeating tags):\n" +
        Object.entries(tagCounts)
          .filter(([_, count]) => count > 1)
          .map(([tag, count]) => `- ${tag} (${count} instances)`)
          .join("\n")
      );
    } catch {
      return "No components detected";
    }
  };

  const activeText = leftTab === "html" ? localHtml : localCss;
  const activeLines = activeText ? activeText.split("\n").length : 0;
  const activeKb = (activeText.length / 1024).toFixed(1);

  return (
    <div
      className="code-workspace fade-in"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        flex: 1,
        minHeight: 0,
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* ─── TOP STUDIO HEADER & STICKY CONVERT CTA ─── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-default)",
          borderRadius: "8px",
          padding: "6px 10px",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {(inputMode === "screenshot" || inputMode === "generate-ai") && (htmlContent || cssContent) && (
            <button
              onClick={() => {
                clearImage();
                setHtmlContent("");
                setCssContent("");
              }}
              className="btn btn--secondary btn--sm"
              style={{ padding: "4px 8px", fontSize: "11px" }}
            >
              ← Back
            </button>
          )}
          <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
            📄 Code to Figma
          </span>
          <span style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
            {designWidth} × {designHeight} px
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          {/* Split / Code / Preview Mode Switcher */}
          <div
            style={{
              display: "flex",
              background: "var(--bg-tertiary)",
              padding: "2px",
              borderRadius: "6px",
              border: "1px solid var(--border-default)",
            }}
          >
            {(
              [
                { id: "split", label: "◫ Split" },
                { id: "full-code", label: "📄 Code" },
                { id: "full-preview", label: "👁️ Preview" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                onClick={() => setViewMode(mode.id)}
                style={{
                  padding: "3px 8px",
                  borderRadius: "4px",
                  border: "none",
                  background: viewMode === mode.id ? "var(--accent-primary)" : "transparent",
                  color: viewMode === mode.id ? "#ffffff" : "var(--text-secondary)",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Target Viewport Select */}
          <select
            value={settings.viewportPreset || "1440x900"}
            onChange={(e) => {
              const newVal = e.target.value as any;
              updateSetting("viewportPreset", newVal);
              sendMessage({ type: "SAVE_SETTINGS", payload: { ...settings, viewportPreset: newVal } });
            }}
            title="Target viewport preset"
            style={{
              background: "var(--bg-tertiary)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-default)",
              borderRadius: "6px",
              padding: "4px 6px",
              fontSize: "11px",
              cursor: "pointer",
            }}
          >
            <option value="1920x1080">1920 × 1080</option>
            <option value="1440x900">1440 × 900</option>
            <option value="1024x768">1024 × 768</option>
            <option value="768x1024">768 × 1024</option>
            <option value="389x844">389 × 844</option>
          </select>

          {/* Always-Accessible Convert CTA (zero scroll) */}
          <button
            onClick={handleConvert}
            className="btn btn--primary"
            style={{
              padding: "5px 14px",
              fontSize: "12px",
              fontWeight: 700,
              borderRadius: "6px",
              whiteSpace: "nowrap",
            }}
          >
            🚀 Continue to Figma
          </button>
        </div>
      </div>

      {/* ─── STRETCHABLE SPLIT-PANE STUDIO ─── */}
      <div
        ref={splitContainerRef}
        style={{
          display: "flex",
          flex: 1,
          minHeight: 0,
          height: "100%",
          position: "relative",
          overflow: "hidden",
          userSelect: isDragging ? "none" : "auto",
        }}
      >
        {/* ─── LEFT PANE: CODE EDITOR & SETTINGS ─── */}
        <div
          style={{
            width: viewMode === "full-code" ? "100%" : viewMode === "full-preview" ? "0%" : `${splitPercent}%`,
            display: viewMode === "full-preview" ? "none" : "flex",
            flexDirection: "column",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "8px",
            overflow: "hidden",
            flexShrink: 0,
            minHeight: 0,
            transition: isDragging ? "none" : "width 0.15s ease",
          }}
        >
          {/* Left Pane Tabs (HTML | CSS | Settings) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "var(--bg-tertiary)",
              padding: "5px 10px",
              borderBottom: "1px solid var(--border-default)",
              flexShrink: 0,
              gap: "6px",
            }}
          >
            <div style={{ display: "flex", gap: "4px" }}>
              {(
                [
                  { id: "html", label: "📄 HTML" },
                  { id: "css", label: "🎨 CSS" },
                  { id: "settings", label: "⚙️ Settings" },
                ] as const
              ).map((tab) => {
                const isActive = leftTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setLeftTab(tab.id)}
                    style={{
                      padding: "4px 9px",
                      borderRadius: "4px",
                      border: "none",
                      background: isActive ? "var(--bg-primary)" : "transparent",
                      color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                      fontSize: "11px",
                      fontWeight: isActive ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {leftTab !== "settings" && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
                  {activeLines} lines · {activeKb} KB
                </span>
                {activeText.length > 0 && (
                  <button
                    onClick={() => (leftTab === "html" ? setLocalHtml("") : setLocalCss(""))}
                    title={`Clear ${leftTab.toUpperCase()}`}
                    style={{
                      padding: "2px 6px",
                      borderRadius: "4px",
                      border: "1px solid var(--border-default)",
                      background: "transparent",
                      color: "var(--text-secondary)",
                      fontSize: "10px",
                      cursor: "pointer",
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Left Pane Body */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: leftTab === "settings" ? "auto" : "hidden",
            }}
          >
            {leftTab === "html" && (
              <textarea
                value={localHtml}
                onChange={(e) => setLocalHtml(e.target.value)}
                placeholder="<!-- Paste full HTML (with <style>) or HTML markup here -->"
                className="input input--mono"
                spellCheck={false}
                style={{
                  width: "100%",
                  height: "100%",
                  flex: 1,
                  minHeight: 0,
                  background: "#080d1a",
                  border: "none",
                  padding: "10px 12px",
                  color: "#e2e8f0",
                  fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                  fontSize: "11.5px",
                  lineHeight: 1.5,
                  resize: "none",
                  outline: "none",
                }}
              />
            )}

            {leftTab === "css" && (
              <textarea
                value={localCss}
                onChange={(e) => setLocalCss(e.target.value)}
                placeholder="/* Write or paste CSS rules here */"
                className="input input--mono"
                spellCheck={false}
                style={{
                  width: "100%",
                  height: "100%",
                  flex: 1,
                  minHeight: 0,
                  background: "#080d1a",
                  border: "none",
                  padding: "10px 12px",
                  color: "#e2e8f0",
                  fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                  fontSize: "11.5px",
                  lineHeight: 1.5,
                  resize: "none",
                  outline: "none",
                }}
              />
            )}

            {leftTab === "settings" && (
              <div style={{ padding: "10px", display: "flex", flexDirection: "column", gap: "10px" }}>
                {/* Advanced Options */}
                <div
                  className="card"
                  style={{
                    padding: "10px 12px",
                    background: "var(--bg-primary)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "8px",
                  }}
                >
                  <div
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                    onClick={() => setShowAdvanced(!showAdvanced)}
                  >
                    <h4 style={{ margin: 0, fontSize: "12px" }}>⚙️ Advanced Options</h4>
                    <span style={{ fontSize: "11px" }}>{showAdvanced ? "▼" : "▶"}</span>
                  </div>

                  {showAdvanced && (
                    <div className="checkbox-grid" style={{ marginTop: "8px" }}>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.createAutoLayout}
                          onChange={() => handleCheckboxChange("createAutoLayout")}
                          className="custom-checkbox"
                        />
                        Create Auto Layout
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.createComponents}
                          onChange={() => handleCheckboxChange("createComponents")}
                          className="custom-checkbox"
                        />
                        Create Components
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.createVariables}
                          onChange={() => handleCheckboxChange("createVariables")}
                          className="custom-checkbox"
                        />
                        Create Variables
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.createPaintStyles}
                          onChange={() => handleCheckboxChange("createPaintStyles")}
                          className="custom-checkbox"
                        />
                        Create Paint Styles
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.createTextStyles}
                          onChange={() => handleCheckboxChange("createTextStyles")}
                          className="custom-checkbox"
                        />
                        Create Text Styles
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.generateConstraints}
                          onChange={() => handleCheckboxChange("generateConstraints")}
                          className="custom-checkbox"
                        />
                        Generate Constraints
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.preserveAbsolutePosition}
                          onChange={() => handleCheckboxChange("preserveAbsolutePosition")}
                          className="custom-checkbox"
                        />
                        Preserve Absolute Position
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={settings.optimizeLayerNames}
                          onChange={() => handleCheckboxChange("optimizeLayerNames")}
                          className="custom-checkbox"
                        />
                        Optimize Layer Names
                      </label>
                    </div>
                  )}
                </div>

                {/* Developer Options */}
                <div
                  className="card"
                  style={{
                    padding: "10px 12px",
                    background: "var(--bg-primary)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "8px",
                  }}
                >
                  <div
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                    onClick={() => setShowDeveloper(!showDeveloper)}
                  >
                    <h4 style={{ margin: 0, fontSize: "12px" }}>🛠️ Developer Options</h4>
                    <span style={{ fontSize: "11px" }}>{showDeveloper ? "▼" : "▶"}</span>
                  </div>

                  {showDeveloper && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                      <div className="checkbox-grid">
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={settings.showDOMTree}
                            onChange={() => handleCheckboxChange("showDOMTree")}
                            className="custom-checkbox"
                          />
                          Show DOM Tree
                        </label>
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={settings.showDesignTokens}
                            onChange={() => handleCheckboxChange("showDesignTokens")}
                            className="custom-checkbox"
                          />
                          Show Design Tokens
                        </label>
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={settings.showComponentTree}
                            onChange={() => handleCheckboxChange("showComponentTree")}
                            className="custom-checkbox"
                          />
                          Show Component Tree
                        </label>
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={settings.showSceneGraph}
                            onChange={() => handleCheckboxChange("showSceneGraph")}
                            className="custom-checkbox"
                          />
                          Show Scene Graph
                        </label>
                      </div>

                      <div style={{ display: "flex", gap: "6px" }}>
                        <button onClick={() => handleExport("html")} className="btn btn--secondary btn--sm" style={{ flex: 1 }}>
                          Export HTML
                        </button>
                        <button onClick={() => handleExport("css")} className="btn btn--secondary btn--sm" style={{ flex: 1 }}>
                          Export CSS
                        </button>
                        <button onClick={() => handleExport("json")} className="btn btn--secondary btn--sm" style={{ flex: 1 }}>
                          Export JSON
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {settings.showDOMTree && (
                  <div className="card" style={{ padding: "10px", borderRadius: "8px" }}>
                    <h5 style={{ margin: "0 0 6px 0", fontSize: "11px" }}>🌲 Live DOM Tree</h5>
                    <pre style={{ fontSize: "10.5px", maxHeight: "130px", overflow: "auto", background: "var(--bg-primary)", padding: "6px", borderRadius: "4px" }}>
                      {parseDOMTree(localHtml)}
                    </pre>
                  </div>
                )}

                {settings.showDesignTokens && (
                  <div className="card" style={{ padding: "10px", borderRadius: "8px" }}>
                    <h5 style={{ margin: "0 0 6px 0", fontSize: "11px" }}>🪙 Live Design Tokens</h5>
                    <pre style={{ fontSize: "10.5px", maxHeight: "130px", overflow: "auto", background: "var(--bg-primary)", padding: "6px", borderRadius: "4px" }}>
                      {extractTokensFromCss(localCss)}
                    </pre>
                  </div>
                )}

                {settings.showComponentTree && (
                  <div className="card" style={{ padding: "10px", borderRadius: "8px" }}>
                    <h5 style={{ margin: "0 0 6px 0", fontSize: "11px" }}>🧩 Live Component Tree</h5>
                    <pre style={{ fontSize: "10.5px", maxHeight: "130px", overflow: "auto", background: "var(--bg-primary)", padding: "6px", borderRadius: "4px" }}>
                      {findComponentsInHtml(localHtml)}
                    </pre>
                  </div>
                )}

                {settings.showSceneGraph && (
                  <div className="card" style={{ padding: "10px", borderRadius: "8px" }}>
                    <h5 style={{ margin: "0 0 6px 0", fontSize: "11px" }}>💠 Live Scene Graph (Figma Ready)</h5>
                    <pre style={{ fontSize: "10.5px", maxHeight: "130px", overflow: "auto", background: "var(--bg-primary)", padding: "6px", borderRadius: "4px" }}>
                      {liveSceneGraph}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Left Pane Pinned Quick Footer (Auto Layout toggle + Convert CTA always reachable) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              padding: "6px 10px",
              background: "var(--bg-tertiary)",
              borderTop: "1px solid var(--border-default)",
              flexShrink: 0,
            }}
          >
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "11px",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={settings.createAutoLayout}
                onChange={() => handleCheckboxChange("createAutoLayout")}
                className="custom-checkbox"
              />
              Auto Layout
            </label>

            <button
              onClick={() => setLeftTab(leftTab === "settings" ? "html" : "settings")}
              style={{
                padding: "3px 8px",
                borderRadius: "4px",
                border: "1px solid var(--border-default)",
                background: "transparent",
                color: "var(--text-secondary)",
                fontSize: "10.5px",
                cursor: "pointer",
              }}
            >
              {leftTab === "settings" ? "← Back to Code" : "⚙️ More Options"}
            </button>
          </div>
        </div>

        {/* ─── DRAGGABLE RESIZE SPLITTER ─── */}
        {viewMode === "split" && (
          <div
            onMouseDown={handleMouseDown}
            title="Drag to resize code and preview panes"
            style={{
              width: "12px",
              cursor: "col-resize",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              userSelect: "none",
              zIndex: 20,
            }}
          >
            <div
              style={{
                width: isDragging ? "4px" : "3px",
                height: "56px",
                borderRadius: "4px",
                background: isDragging ? "var(--accent-primary)" : "rgba(255, 255, 255, 0.2)",
                boxShadow: isDragging ? "0 0 12px var(--accent-primary)" : "none",
                transition: "background 0.15s, width 0.15s",
              }}
            />
          </div>
        )}

        {/* ─── RIGHT PANE: STRETCHABLE LIVE PREVIEW ─── */}
        <div
          style={{
            flex: viewMode === "full-preview" ? "1 1 100%" : "1 1 0%",
            width: viewMode === "full-code" ? "0%" : undefined,
            display: viewMode === "full-code" ? "none" : "flex",
            flexDirection: "column",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "8px",
            overflow: "hidden",
            minWidth: 0,
            minHeight: 0,
            transition: isDragging ? "none" : "width 0.15s ease",
          }}
        >
          {/* Preview Header Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "var(--bg-tertiary)",
              padding: "5px 10px",
              borderBottom: "1px solid var(--border-default)",
              flexShrink: 0,
              gap: "6px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "12px" }}>👁️</span>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-primary)" }}>
                Live Preview
              </span>
              {previewMode === "fit" && (
                <span
                  style={{
                    fontSize: "9.5px",
                    color: "var(--text-secondary)",
                    background: "var(--bg-primary)",
                    padding: "1px 5px",
                    borderRadius: "3px",
                  }}
                >
                  Fit ({Math.round(effectiveScale * 100)}%)
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              {(
                [
                  { id: "fit", label: "⬌ Fit" },
                  { id: "fluid", label: "🌊 Fluid" },
                  { id: "1440", label: "🖥️ 1440" },
                  { id: "768", label: "📱 768" },
                  { id: "375", label: "📱 375" },
                ] as const
              ).map((vp) => (
                <button
                  key={vp.id}
                  onClick={() => setPreviewMode(vp.id)}
                  style={{
                    padding: "2px 6px",
                    borderRadius: "4px",
                    border: "1px solid transparent",
                    background: previewMode === vp.id ? "var(--accent-primary)" : "transparent",
                    color: previewMode === vp.id ? "#ffffff" : "var(--text-secondary)",
                    fontSize: "10px",
                    fontWeight: previewMode === vp.id ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  {vp.label}
                </button>
              ))}
              <button
                onClick={() => setIframeKey((k) => k + 1)}
                title="Reload preview"
                style={{
                  padding: "2px 6px",
                  borderRadius: "4px",
                  border: "1px solid var(--border-default)",
                  background: "var(--bg-primary)",
                  color: "var(--text-secondary)",
                  fontSize: "10px",
                  cursor: "pointer",
                }}
              >
                🔄
              </button>
            </div>
          </div>

          {/* Preview Viewport Area */}
          <div
            ref={previewViewportRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflow: "auto",
              display: "flex",
              justifyContent: "center",
              alignItems: "flex-start",
              background: "#060913",
              padding: "12px",
              position: "relative",
            }}
          >
            {previewMode === "fit" ? (
              <div
                style={{
                  width: `${Math.round(designWidth * effectiveScale)}px`,
                  height: `${Math.round(designHeight * effectiveScale)}px`,
                  minHeight: `${Math.round(designHeight * effectiveScale)}px`,
                  position: "relative",
                  overflow: "hidden",
                  boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
                  borderRadius: "8px",
                  background: "#ffffff",
                  flexShrink: 0,
                  transition: isDragging ? "none" : "width 0.15s ease, height 0.15s ease",
                }}
              >
                <iframe
                  key={iframeKey}
                  srcDoc={previewSrcDoc}
                  title="Code to Figma Live Preview"
                  sandbox="allow-scripts allow-same-origin"
                  style={{
                    width: `${designWidth}px`,
                    height: `${designHeight}px`,
                    transform: `scale(${effectiveScale})`,
                    transformOrigin: "top left",
                    border: "none",
                    background: "#ffffff",
                    pointerEvents: isDragging ? "none" : "auto",
                  }}
                />
              </div>
            ) : previewMode === "fluid" ? (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  minHeight: "100%",
                  display: "flex",
                  boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
                  borderRadius: "8px",
                  overflow: "hidden",
                }}
              >
                <iframe
                  key={iframeKey}
                  srcDoc={previewSrcDoc}
                  title="Code to Figma Live Preview"
                  sandbox="allow-scripts allow-same-origin"
                  style={{
                    width: "100%",
                    height: "100%",
                    minHeight: "100%",
                    border: "none",
                    background: "#ffffff",
                    pointerEvents: isDragging ? "none" : "auto",
                  }}
                />
              </div>
            ) : (
              <div
                style={{
                  width: `${previewMode}px`,
                  height: `${designHeight}px`,
                  minHeight: "100%",
                  boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
                  borderRadius: "8px",
                  overflow: "hidden",
                  background: "#ffffff",
                  flexShrink: 0,
                }}
              >
                <iframe
                  key={iframeKey}
                  srcDoc={previewSrcDoc}
                  title="Code to Figma Live Preview"
                  sandbox="allow-scripts allow-same-origin"
                  style={{
                    width: "100%",
                    height: "100%",
                    border: "none",
                    background: "#ffffff",
                    pointerEvents: isDragging ? "none" : "auto",
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
