/**
 * DesignForge AI — Responsive Viewport Converter View
 *
 * Direct tab to convert any selected desktop/tablet design
 * into responsive Mobile (375/390/412), Tablet (768/834), Desktop (1280/1440),
 * or custom viewport breakpoints with 1 click.
 */

import React, { useState, useEffect } from "react";
import { useFigmaMessages } from "../hooks/useFigmaMessages";

interface SelectedFrameInfo {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  layoutMode?: string;
  childrenCount: number;
}

interface DevicePreset {
  id: string;
  category: "mobile" | "tablet" | "desktop";
  label: string;
  width: number;
  description: string;
  icon: string;
  recommended?: boolean;
}

const DEVICE_PRESETS: DevicePreset[] = [
  // Mobile
  {
    id: "mobile-412",
    category: "mobile",
    label: "Android / Pixel",
    width: 412,
    description: "Modern Android & Pixel standard",
    icon: "📱",
    recommended: true,
  },
  {
    id: "mobile-390",
    category: "mobile",
    label: "iPhone 15 / 16",
    width: 390,
    description: "Apple iOS standard viewport",
    icon: "📱",
  },
  {
    id: "mobile-375",
    category: "mobile",
    label: "Compact Mobile",
    width: 375,
    description: "iPhone SE & small screens",
    icon: "📱",
  },
  // Tablet
  {
    id: "tablet-768",
    category: "tablet",
    label: "iPad Portrait",
    width: 768,
    description: "iPad Mini / 10.2\" Portrait",
    icon: "📟",
    recommended: true,
  },
  {
    id: "tablet-834",
    category: "tablet",
    label: "iPad Air / Pro",
    width: 834,
    description: "iPad Air & 11\" Pro",
    icon: "📟",
  },
  // Desktop
  {
    id: "desktop-1280",
    category: "desktop",
    label: "Laptop",
    width: 1280,
    description: "Compact laptop & web baseline",
    icon: "💻",
  },
  {
    id: "desktop-1440",
    category: "desktop",
    label: "Desktop",
    width: 1440,
    description: "Standard 1440px web desktop",
    icon: "💻",
    recommended: true,
  },
  {
    id: "desktop-1920",
    category: "desktop",
    label: "Widescreen",
    width: 1920,
    description: "1080p full HD display",
    icon: "🖥️",
  },
];

export const ResponsiveView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();

  const [selectedFrame, setSelectedFrame] = useState<SelectedFrameInfo | null>(null);
  const [activeCategory, setActiveCategory] = useState<"mobile" | "tablet" | "desktop" | "custom">("mobile");
  const [selectedPresetId, setSelectedPresetId] = useState<string>("mobile-412");
  const [conversionMode, setConversionMode] = useState<"smart" | "direct">("smart");
  const [customWidth, setCustomWidth] = useState<string>("412");
  const [isConverting, setIsConverting] = useState<boolean>(false);
  const [scaleTypography, setScaleTypography] = useState<boolean>(true);
  const [reflowGrids, setReflowGrids] = useState<boolean>(true);
  const [createNewFrame, setCreateNewFrame] = useState<boolean>(true);

  // Result state
  const [conversionResult, setConversionResult] = useState<{
    success: boolean;
    frameId?: string;
    frameName?: string;
    targetWidth?: number;
    width?: number;
    height?: number;
    sectionsAdjusted?: number;
    textNodesScaled?: number;
    gridsReflowed?: number;
    error?: string;
  } | null>(null);

  // Request selection on mount
  useEffect(() => {
    sendMessage({ type: "GET_CANVAS_SELECTION" });
  }, [sendMessage]);

  // Listen for selection changes and conversion results
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;

      if (msg.type === "CANVAS_SELECTION_RESULT") {
        const selection = msg.payload?.selection || [];
        if (selection.length > 0 && selection[0].type === "FRAME") {
          const picked = selection[0];
          setSelectedFrame(picked);
          if (picked.width <= 540) {
            setActiveCategory("desktop");
            setSelectedPresetId("desktop-1440");
          } else if (picked.width >= 900) {
            setActiveCategory("mobile");
            setSelectedPresetId("mobile-412");
          }
        } else {
          setSelectedFrame(null);
        }
      } else if (msg.type === "CONVERT_RESPONSIVE_RESULT") {
        setIsConverting(false);
        setConversionResult(msg.payload);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const parsedCustomWidth = Math.max(300, Math.min(2560, parseInt(customWidth, 10) || 412));
  const currentPreset = DEVICE_PRESETS.find((p) => p.id === selectedPresetId);
  const targetWidth = activeCategory === "custom" ? parsedCustomWidth : currentPreset?.width || 412;

  const handleConvert = () => {
    if (!selectedFrame || isConverting) return;
    if (activeCategory === "custom") {
      setCustomWidth(String(parsedCustomWidth));
    }
    setIsConverting(true);
    setConversionResult(null);

    sendMessage({
      type: "CONVERT_RESPONSIVE_FRAME",
      payload: {
        nodeId: selectedFrame.id,
        targetWidth,
        mode: conversionMode,
        scaleTypography,
        reflowGrids,
        createNewFrame,
      },
    });
  };

  const handleZoomToFrame = (frameId?: string) => {
    if (frameId) {
      sendMessage({ type: "ZOOM_TO_NODE", payload: { nodeId: frameId } });
    }
  };

  return (
    <div
      className="responsive-view fade-in"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        width: "100%",
      }}
    >
      {/* Top Bar: Active Selection Summary + Immediate Convert CTA (No Scroll) */}
      <div
        className="card"
        style={{
          padding: "12px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "14px",
          background: selectedFrame
            ? "linear-gradient(135deg, rgba(99,102,241,0.10) 0%, rgba(139,92,246,0.06) 100%)"
            : "rgba(234, 88, 12, 0.08)",
          border: `1px solid ${selectedFrame ? "rgba(99,102,241,0.28)" : "rgba(234, 88, 12, 0.28)"}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "8px",
              background: selectedFrame ? "rgba(99,102,241,0.16)" : "rgba(234,88,12,0.16)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "18px",
              flexShrink: 0,
            }}
          >
            📱
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
                Responsive Viewport Converter
              </span>
              <span
                style={{
                  fontSize: "9.5px",
                  fontWeight: 700,
                  letterSpacing: "0.4px",
                  padding: "2px 6px",
                  borderRadius: "4px",
                  background: selectedFrame ? "rgba(99,102,241,0.18)" : "rgba(234,88,12,0.18)",
                  color: selectedFrame ? "var(--accent-primary)" : "#ea580c",
                }}
              >
                {selectedFrame ? "READY" : "SELECT A FRAME"}
              </span>
            </div>

            {selectedFrame ? (
              <div
                style={{
                  fontSize: "11.5px",
                  color: "var(--text-secondary)",
                  marginTop: "2px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                <strong style={{ color: "var(--text-primary)" }}>{selectedFrame.name}</strong>
                {" · "}
                {selectedFrame.width} × {selectedFrame.height} px
                {selectedFrame.layoutMode && selectedFrame.layoutMode !== "NONE"
                  ? ` · Auto Layout (${selectedFrame.layoutMode})`
                  : ""}
              </div>
            ) : (
              <div style={{ fontSize: "11.5px", color: "var(--text-secondary)", marginTop: "2px" }}>
                Select any design frame on the Figma canvas, then click Sync.
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
          <button
            onClick={() => sendMessage({ type: "GET_CANVAS_SELECTION" })}
            className="btn btn--secondary btn--sm"
            style={{
              height: "36px",
              padding: "0 10px",
              fontSize: "11.5px",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
            title="Refresh canvas selection"
          >
            🔄 Sync
          </button>

          <button
            id="responsive-convert-btn"
            onClick={handleConvert}
            disabled={!selectedFrame || isConverting}
            className="btn btn--primary"
            style={{
              height: "36px",
              padding: "0 16px",
              fontSize: "12.5px",
              fontWeight: 700,
              whiteSpace: "nowrap",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              opacity: !selectedFrame || isConverting ? 0.55 : 1,
              cursor: !selectedFrame || isConverting ? "not-allowed" : "pointer",
            }}
          >
            {isConverting ? (
              <>
                <span className="spinner" />
                <span>Reflowing {targetWidth}px...</span>
              </>
            ) : (
              <>
                <span>✨</span>
                <span>Convert to {targetWidth}px</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Clean 2-Column Workspace */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.12fr 1fr",
          gap: "12px",
          alignItems: "stretch",
        }}
      >
        {/* Left Card: 1. Target Breakpoint */}
        <div
          className="card"
          style={{
            padding: "14px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="card__title" style={{ margin: 0 }}>
              1. Target Viewport
            </span>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "var(--accent-primary)",
                fontFamily: "var(--font-mono, monospace)",
              }}
            >
              {targetWidth}px
            </span>
          </div>

          {/* Device Category Segmented Control */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              background: "var(--bg-tertiary)",
              borderRadius: "var(--radius-sm)",
              padding: "3px",
              border: "1px solid var(--border-default)",
              gap: "3px",
            }}
          >
            {(["mobile", "tablet", "desktop", "custom"] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setActiveCategory(cat);
                  if (cat !== "custom") {
                    const firstOfCat = DEVICE_PRESETS.find((p) => p.category === cat);
                    if (firstOfCat) setSelectedPresetId(firstOfCat.id);
                  }
                }}
                style={{
                  border: "none",
                  background: activeCategory === cat ? "var(--accent-primary)" : "transparent",
                  color: activeCategory === cat ? "#ffffff" : "var(--text-secondary)",
                  padding: "6px 4px",
                  borderRadius: "var(--radius-xs)",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  whiteSpace: "nowrap",
                }}
              >
                {cat === "mobile"
                  ? "📱 Mobile"
                  : cat === "tablet"
                    ? "📟 Tablet"
                    : cat === "desktop"
                      ? "💻 Desktop"
                      : "⚙️ Custom"}
              </button>
            ))}
          </div>

          {/* Preset List or Custom Width Input */}
          {activeCategory !== "custom" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
              {DEVICE_PRESETS.filter((p) => p.category === activeCategory).map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    onClick={() => setSelectedPresetId(preset.id)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "9px 12px",
                      borderRadius: "var(--radius-sm)",
                      background: isSelected ? "rgba(99, 102, 241, 0.12)" : "var(--bg-tertiary)",
                      border: `1.5px solid ${isSelected ? "var(--accent-primary)" : "var(--border-default)"}`,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                      <span style={{ fontSize: "15px", flexShrink: 0 }}>{preset.icon}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-primary)" }}>
                            {preset.label}
                          </span>
                          {preset.recommended && (
                            <span
                              style={{
                                fontSize: "9px",
                                fontWeight: 700,
                                padding: "1px 5px",
                                borderRadius: "4px",
                                background: "rgba(99, 102, 241, 0.18)",
                                color: "var(--accent-primary)",
                              }}
                            >
                              BEST
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "10.5px", color: "var(--text-tertiary)" }}>
                          {preset.description}
                        </div>
                      </div>
                    </div>

                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 700,
                        color: isSelected ? "var(--accent-primary)" : "var(--text-secondary)",
                        fontFamily: "var(--font-mono, monospace)",
                        flexShrink: 0,
                      }}
                    >
                      {preset.width}px
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              style={{
                background: "var(--bg-tertiary)",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-sm)",
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                flex: 1,
                justifyContent: "center",
              }}
            >
              <label style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)" }}>
                Custom Viewport Width (300px – 2560px)
              </label>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="300–2560"
                  value={customWidth}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, "");
                    setCustomWidth(digitsOnly);
                  }}
                  onBlur={() => {
                    const parsed = parseInt(customWidth, 10);
                    const clamped = isNaN(parsed) ? 412 : Math.max(300, Math.min(2560, parsed));
                    setCustomWidth(String(clamped));
                  }}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--border-default)",
                    background: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                />
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>px</span>
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {[375, 412, 768, 1024, 1280, 1440].map((w) => (
                  <button
                    key={w}
                    onClick={() => setCustomWidth(String(w))}
                    style={{
                      padding: "3px 8px",
                      borderRadius: "4px",
                      border: "1px solid var(--border-default)",
                      background: parsedCustomWidth === w ? "var(--accent-primary)" : "var(--bg-primary)",
                      color: parsedCustomWidth === w ? "#ffffff" : "var(--text-secondary)",
                      fontSize: "10.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {w}px
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Card: 2. Architecture & Conversion Options */}
        <div
          className="card"
          style={{
            padding: "14px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <p className="card__title" style={{ margin: 0 }}>
            2. Layout & Options
          </p>

          {/* Conversion Mode Segmented Switch */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div
              onClick={() => setConversionMode("smart")}
              style={{
                padding: "10px",
                borderRadius: "var(--radius-sm)",
                border: `1.5px solid ${conversionMode === "smart" ? "var(--accent-primary)" : "var(--border-default)"}`,
                background: conversionMode === "smart" ? "rgba(99, 102, 241, 0.12)" : "var(--bg-tertiary)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "5px", fontWeight: 700, fontSize: "11.5px", color: "var(--text-primary)" }}>
                <span>✨</span>
                <span>{targetWidth >= 900 ? "Smart Web" : targetWidth >= 600 ? "Smart Tablet" : "Smart Mobile"}</span>
                <span style={{ fontSize: "8.5px", background: "var(--accent-primary)", color: "#fff", padding: "1px 4px", borderRadius: "3px" }}>
                  PRO
                </span>
              </div>
              <span style={{ fontSize: "10px", color: "var(--text-tertiary)", lineHeight: 1.35 }}>
                {targetWidth >= 900
                  ? "Responsive desktop columns, header & footer."
                  : "Mobile-first stack & grid reflow."}
              </span>
            </div>

            <div
              onClick={() => setConversionMode("direct")}
              style={{
                padding: "10px",
                borderRadius: "var(--radius-sm)",
                border: `1.5px solid ${conversionMode === "direct" ? "var(--accent-primary)" : "var(--border-default)"}`,
                background: conversionMode === "direct" ? "rgba(99, 102, 241, 0.12)" : "var(--bg-tertiary)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "5px", fontWeight: 700, fontSize: "11.5px", color: "var(--text-primary)" }}>
                <span>📐</span>
                <span>Direct Tree</span>
              </div>
              <span style={{ fontSize: "10px", color: "var(--text-tertiary)", lineHeight: 1.35 }}>
                Direct hierarchy clone with clamped widths.
              </span>
            </div>
          </div>

          {/* Clean Toggle Options */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {(
              [
                {
                  checked: reflowGrids,
                  onChange: () => setReflowGrids((v) => !v),
                  label:
                    targetWidth >= 700
                      ? "Expand stacks into multi-column grids"
                      : "Reflow multi-column grids to mobile stack",
                },
                {
                  checked: scaleTypography,
                  onChange: () => setScaleTypography((v) => !v),
                  label: "Scale typography proportionally",
                },
                {
                  checked: createNewFrame,
                  onChange: () => setCreateNewFrame((v) => !v),
                  label: "Create as new frame beside original",
                },
              ] as const
            ).map((opt, idx) => (
              <div
                key={idx}
                onClick={opt.onChange}
                className="toggle"
                style={{
                  cursor: "pointer",
                  padding: "8px 10px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-default)",
                  justifyContent: "space-between",
                }}
              >
                <span style={{ fontSize: "11.5px", fontWeight: 500, color: "var(--text-primary)" }}>
                  {opt.label}
                </span>
                <div className={`toggle__switch ${opt.checked ? "toggle__switch--active" : ""}`} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Conversion Result Banner (compact, bottom) */}
      {conversionResult && (
        <div
          style={{
            background: conversionResult.success ? "rgba(22, 163, 74, 0.1)" : "rgba(220, 38, 38, 0.1)",
            border: `1px solid ${conversionResult.success ? "rgba(22, 163, 74, 0.3)" : "rgba(220, 38, 38, 0.3)"}`,
            borderRadius: "var(--radius-md)",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <span style={{ fontSize: "16px", flexShrink: 0 }}>{conversionResult.success ? "✅" : "❌"}</span>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "12px",
                  color: conversionResult.success ? "var(--color-success, #16a34a)" : "var(--color-error, #dc2626)",
                }}
              >
                {conversionResult.success ? `Converted: ${conversionResult.frameName}` : "Conversion Failed"}
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-secondary)", marginTop: "2px" }}>
                {conversionResult.success
                  ? `${conversionResult.width}px × ${conversionResult.height}px · ${conversionResult.sectionsAdjusted} sections adjusted, ${conversionResult.textNodesScaled} text nodes scaled`
                  : conversionResult.error || "Unknown conversion error"}
              </div>
            </div>
          </div>

          {conversionResult.success && conversionResult.frameId && (
            <button
              onClick={() => handleZoomToFrame(conversionResult.frameId)}
              className="btn btn--secondary btn--sm"
              style={{ padding: "5px 10px", fontSize: "11px", flexShrink: 0 }}
            >
              🔍 Zoom to Frame
            </button>
          )}
        </div>
      )}
    </div>
  );
};
