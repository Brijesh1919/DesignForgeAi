/**
 * DesignForge AI — Website URL → Figma: Input Mode Component
 *
 * Isolated component for the new Website URL input mode.
 * Uses existing theme.css design system classes throughout.
 * Does NOT modify any existing UI components.
 */

import React, { useState, useCallback } from "react";
import { useWebsiteConversion, type WebsiteConversionOptions } from "../hooks/useWebsiteConversion";

// ─── Viewport Presets ─────────────────────────────────────────────────────────

const VIEWPORT_PRESETS = [
  { label: "Desktop 1440\u00d7900",  width: 1440, height: 900  },
  { label: "Laptop 1280\u00d7800",   width: 1280, height: 800  },
  { label: "Tablet 768\u00d71024",   width: 768,  height: 1024 },
  { label: "Mobile 390\u00d7844",    width: 390,  height: 844  },
];

// ─── Progress Steps ───────────────────────────────────────────────────────────

const PROGRESS_STEPS = [
  { id: "opening",         label: "Opening website..." },
  { id: "rendering",       label: "Rendering page..." },
  { id: "waiting-fonts",   label: "Loading fonts & images..." },
  { id: "analyzing",       label: "Analyzing layout..." },
  { id: "extracting",      label: "Extracting styles..." },
  { id: "importing-assets",label: "Importing assets..." },
  { id: "creating-layers", label: "Creating Figma layers..." },
  { id: "finalizing",      label: "Finalizing design..." },
];

// ─── Component ────────────────────────────────────────────────────────────────

export const WebsiteUrlView: React.FC = () => {
  const [url, setUrl]                   = useState("");
  const [viewportIndex, setViewportIndex] = useState(0);
  const [options, setOptions]           = useState<WebsiteConversionOptions>({
    editableText:    true,
    autoLayout:      true,
    importImages:    true,
    preserveFonts:   true,
    preserveShadows: true,
    preserveBorders: true,
  });

  const { convertWebsiteToFigma, conversionState } = useWebsiteConversion();

  const viewport = VIEWPORT_PRESETS[viewportIndex] ?? VIEWPORT_PRESETS[0];

  const handleConvert = useCallback(async () => {
    if (conversionState.isConverting) return;
    await convertWebsiteToFigma(url, viewport, options);
  }, [url, viewport, options, convertWebsiteToFigma, conversionState.isConverting]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleConvert();
  }, [handleConvert]);

  const toggleOption = useCallback((key: keyof WebsiteConversionOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const isConverting = conversionState.isConverting;
  const currentStepIndex = PROGRESS_STEPS.findIndex((s) => s.id === conversionState.step);

  // ─── Conversion Overlay ────────────────────────────────────
  if (isConverting) {
    return (
      <div className="website-conversion fade-in">
        <div className="processing__spinner" style={{ marginBottom: "var(--space-4)" }}>
          <div className="processing__spinner-inner">🌐</div>
        </div>
        <h3 className="processing__title" style={{ fontSize: "14px" }}>Converting Website</h3>
        <p className="processing__message">{conversionState.stepMessage || "Processing..."}</p>
        <div className="processing__progress-bar">
          <div className="processing__progress-fill" style={{ width: `${conversionState.progress}%` }} />
        </div>
        <div className="processing__steps" style={{ marginTop: "var(--space-4)" }}>
          {PROGRESS_STEPS.map((step, i) => {
            let icon = "\u26aa";
            let className = "processing__step processing__step--pending";
            if (i < currentStepIndex)     { icon = "\u2705"; className = "processing__step processing__step--done"; }
            else if (i === currentStepIndex) { icon = "\u26a1"; className = "processing__step processing__step--active"; }
            return (
              <div key={step.id} className={className}>
                <span className="processing__step-icon">{icon}</span>
                <span>{step.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ─── Input Form (Compact No-Scroll Studio Layout) ─────────
  return (
    <div
      className="website-url-view fade-in"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        width: "100%",
      }}
    >
      {/* Compact Hero Header */}
      <div
        className="website-url-view__hero card"
        style={{
          background: "linear-gradient(135deg, rgba(99,102,241,0.12) 0%, rgba(139,92,246,0.08) 100%)",
          border: "1px solid rgba(99,102,241,0.22)",
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <span style={{ fontSize: "24px", flexShrink: 0 }}>🌐</span>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
            Website URL → Editable Figma
          </p>
          <p style={{ fontSize: "11px", color: "var(--text-secondary)", marginTop: "2px", lineHeight: 1.4 }}>
            Enter any public URL to convert the rendered page into editable Figma layers with Auto Layout, fonts, colors, and images.
          </p>
        </div>
      </div>

      {/* URL Input + Immediate Convert CTA Row (no scroll needed) */}
      <div
        className="card"
        style={{
          padding: "12px 14px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        <label className="label" htmlFor="website-url-input" style={{ marginBottom: 0 }}>
          Website URL
        </label>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <span
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                fontSize: "14px",
                pointerEvents: "none",
                zIndex: 1,
              }}
            >
              🔗
            </span>
            <input
              id="website-url-input"
              type="url"
              className="input"
              placeholder="https://example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={handleKeyDown}
              style={{ paddingLeft: "36px", width: "100%" }}
              autoComplete="url"
              spellCheck={false}
            />
          </div>
          <button
            id="website-convert-btn"
            className="btn btn--primary"
            onClick={handleConvert}
            disabled={!url.trim() || isConverting}
            style={{
              height: "38px",
              padding: "0 18px",
              fontWeight: 700,
              fontSize: "12.5px",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            🌐 Convert to Figma
          </button>
        </div>
        {conversionState.error && (
          <div
            style={{
              padding: "6px 10px",
              background: "var(--error-bg)",
              borderRadius: "var(--radius-md)",
              border: "1px solid rgba(239,68,68,0.25)",
            }}
          >
            <p style={{ fontSize: "11px", color: "var(--error)", lineHeight: 1.4, margin: 0 }}>
              ⚠️ {conversionState.error}
            </p>
          </div>
        )}
      </div>

      {/* Target Viewport — Single Horizontal Row */}
      <div className="card" style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
        <p className="card__title" style={{ margin: 0 }}>Target Viewport</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px" }}>
          {VIEWPORT_PRESETS.map((preset, i) => {
            const isSelected = viewportIndex === i;
            const icon = i === 0 ? "🖥️" : i === 1 ? "💻" : i === 2 ? "📱" : "📱";
            return (
              <button
                key={preset.label}
                id={`viewport-btn-${i}`}
                className={`btn ${isSelected ? "btn--primary" : "btn--secondary"} btn--sm`}
                onClick={() => setViewportIndex(i)}
                style={{
                  flexDirection: "row",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: "6px",
                  padding: "9px 8px",
                  height: "auto",
                  fontSize: "11.5px",
                  whiteSpace: "nowrap",
                }}
                title={`${preset.width}×${preset.height}`}
              >
                <span style={{ fontSize: "15px" }}>{icon}</span>
                <span style={{ fontWeight: 600 }}>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversion Options — Full-width Below Viewport */}
      <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
        <p className="card__title" style={{ margin: 0 }}>Conversion Options</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
          {(
            [
              { key: "editableText",    icon: "📝", label: "Editable Text",    desc: "Editable Figma text layers" },
              { key: "autoLayout",      icon: "📐", label: "Auto Layout",      desc: "Flex/grid → Auto Layout" },
              { key: "importImages",    icon: "🖼️",  label: "Import Images",    desc: "Embed images as fills" },
              { key: "preserveFonts",   icon: "🔤", label: "Preserve Fonts",   desc: "Match Google Fonts" },
              { key: "preserveShadows", icon: "🌗", label: "Preserve Shadows", desc: "CSS shadows → effects" },
              { key: "preserveBorders", icon: "🔲", label: "Preserve Borders", desc: "CSS borders → strokes" },
            ] as const
          ).map(({ key, icon, label, desc }) => {
            const enabled = options[key as keyof WebsiteConversionOptions];
            return (
              <div
                key={key}
                id={`option-${key}`}
                className="toggle"
                onClick={() => toggleOption(key as keyof WebsiteConversionOptions)}
                style={{
                  cursor: "pointer",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 10px",
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-default)",
                  transition: "background var(--transition-fast)",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
                title={desc}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                  <span style={{ fontSize: "14px", width: "18px", textAlign: "center", flexShrink: 0 }}>{icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>{label}</p>
                    <p style={{ fontSize: "10px", color: "var(--text-tertiary)", marginTop: "1px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{desc}</p>
                  </div>
                </div>
                <div className={`toggle__switch ${enabled ? "toggle__switch--active" : ""}`} style={{ flexShrink: 0 }} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Info Note */}
      <div
        style={{
          padding: "8px 12px",
          background: "var(--info-bg)",
          borderRadius: "var(--radius-md)",
          border: "1px solid rgba(59,130,246,0.18)",
        }}
      >
        <p style={{ fontSize: "10.5px", color: "var(--info)", lineHeight: 1.45, margin: 0 }}>
          💡 Works best with public websites. The page is rendered at the selected viewport using a real browser engine (typically 10–30s).
        </p>
      </div>
    </div>
  );
};
