/**
 * DesignForge AI — Design Tokens & Theme Studio (100% Zero-AI Local)
 *
 * 1. Scans selected Figma frame tree for deduplicated colors, typography, spacing, radii & shadows.
 * 2. Lets users inspect previews, rename semantic tokens/roles, and 1-click sync + bind native
 *    Figma Variable Collections and Paint/Text/Effect Styles.
 * 3. Includes 1-click Dark/Light/Accent theme switching and client-side CSS / Tailwind / W3C JSON export.
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useFigmaMessages } from "../hooks/useFigmaMessages";
import type {
  ExtractedDesignTokens,
  TokenColorCategory,
  TokenColorItem,
} from "../../shared/messages";

type TokenInspectorTab = "colors" | "typography" | "scale" | "shadows";
type TokensPanelSection = "inspect" | "sync" | "export";
type ExportFormat = "css" | "tailwind" | "w3c";

const COLOR_ROLES: TokenColorCategory[] = [
  "primary",
  "secondary",
  "accent",
  "background",
  "surface",
  "text",
  "border",
  "neutral",
];

const ACCENT_PRESETS = [
  "#6366F1",
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#EC4899",
  "#EF4444",
  "#8B5CF6",
  "#0EA5E9",
];

function sanitizeSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

function hexToRgbaCss(hex: string, opacity: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = Math.round(opacity * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function buildCssVariablesCode(tokens: ExtractedDesignTokens): string {
  const lines: string[] = [
    `/* Design Tokens extracted from "${tokens.sourceNode.name}" */`,
    `:root {`,
  ];

  if (tokens.colors.length > 0) {
    lines.push(`  /* Colors */`);
    for (const c of tokens.colors) {
      const slug = sanitizeSlug(c.name, c.id);
      const val = c.opacity < 0.99 ? hexToRgbaCss(c.value, c.opacity) : c.value;
      lines.push(`  --color-${slug}: ${val};`);
    }
  }

  if (tokens.typography.length > 0) {
    lines.push(``);
    lines.push(`  /* Typography */`);
    const families = Array.from(new Set(tokens.typography.map((t) => t.fontFamily)));
    families.forEach((fam, idx) => {
      lines.push(`  --font-${idx === 0 ? "sans" : `alt-${idx}`}: '${fam}', sans-serif;`);
    });
    for (const t of tokens.typography) {
      const slug = sanitizeSlug(t.name, t.id);
      lines.push(`  --text-${slug}-size: ${t.fontSize}px;`);
      if (t.lineHeight) {
        lines.push(`  --text-${slug}-line-height: ${t.lineHeight}px;`);
      }
      if (t.letterSpacing !== 0) {
        lines.push(`  --text-${slug}-letter-spacing: ${t.letterSpacing}px;`);
      }
    }
  }

  if (tokens.spacing.length > 0) {
    lines.push(``);
    lines.push(`  /* Spacing Scale */`);
    for (const s of tokens.spacing) {
      lines.push(`  --${sanitizeSlug(s.name, s.id)}: ${s.value}px;`);
    }
  }

  if (tokens.radii.length > 0) {
    lines.push(``);
    lines.push(`  /* Border Radius */`);
    for (const r of tokens.radii) {
      lines.push(`  --${sanitizeSlug(r.name, r.id)}: ${r.value === 9999 ? "9999px" : `${r.value}px`};`);
    }
  }

  if (tokens.shadows.length > 0) {
    lines.push(``);
    lines.push(`  /* Elevation & Shadows */`);
    for (const sh of tokens.shadows) {
      const e = sh.effect;
      const inset = e.type === "INNER_SHADOW" ? "inset " : "";
      lines.push(
        `  --${sanitizeSlug(sh.name, sh.id)}: ${inset}${e.offsetX}px ${e.offsetY}px ${e.blur}px ${e.spread}px ${hexToRgbaCss(e.color, e.opacity)};`
      );
    }
  }

  lines.push(`}`);
  return lines.join("\n");
}

function buildTailwindConfigCode(tokens: ExtractedDesignTokens): string {
  const colors: Record<string, string> = {};
  for (const c of tokens.colors) {
    colors[sanitizeSlug(c.name, c.id)] =
      c.opacity < 0.99 ? hexToRgbaCss(c.value, c.opacity) : c.value;
  }

  const fontFamilies = Array.from(new Set(tokens.typography.map((t) => t.fontFamily)));
  const fontFamily: Record<string, string[]> = {};
  fontFamilies.forEach((fam, idx) => {
    fontFamily[idx === 0 ? "sans" : `display-${idx}`] = [fam, "sans-serif"];
  });

  const fontSize: Record<string, [string, Record<string, string>]> = {};
  for (const t of tokens.typography) {
    const meta: Record<string, string> = {};
    if (t.lineHeight) meta.lineHeight = `${t.lineHeight}px`;
    if (t.letterSpacing !== 0) meta.letterSpacing = `${t.letterSpacing}px`;
    fontSize[sanitizeSlug(t.name, t.id)] = [`${t.fontSize}px`, meta];
  }

  const spacing: Record<string, string> = {};
  for (const s of tokens.spacing) {
    spacing[sanitizeSlug(s.name, s.id)] = `${s.value}px`;
  }

  const borderRadius: Record<string, string> = {};
  for (const r of tokens.radii) {
    borderRadius[sanitizeSlug(r.name, r.id)] = r.value === 9999 ? "9999px" : `${r.value}px`;
  }

  const boxShadow: Record<string, string> = {};
  for (const sh of tokens.shadows) {
    const e = sh.effect;
    const inset = e.type === "INNER_SHADOW" ? "inset " : "";
    boxShadow[sanitizeSlug(sh.name, sh.id)] =
      `${inset}${e.offsetX}px ${e.offsetY}px ${e.blur}px ${e.spread}px ${hexToRgbaCss(e.color, e.opacity)}`;
  }

  const config = {
    theme: {
      extend: {
        colors,
        fontFamily,
        fontSize,
        spacing,
        borderRadius,
        boxShadow,
      },
    },
  };

  return `// Tailwind CSS Tokens — "${tokens.sourceNode.name}"\nmodule.exports = ${JSON.stringify(config, null, 2)};`;
}

function buildW3CJsonCode(tokens: ExtractedDesignTokens): string {
  const colorGroup: Record<string, any> = {};
  for (const c of tokens.colors) {
    colorGroup[sanitizeSlug(c.name, c.id)] = {
      $type: "color",
      $value: c.opacity < 0.99 ? hexToRgbaCss(c.value, c.opacity) : c.value,
      $description: `Role: ${c.category} (${c.usageCount} usages)`,
    };
  }

  const typographyGroup: Record<string, any> = {};
  for (const t of tokens.typography) {
    typographyGroup[sanitizeSlug(t.name, t.id)] = {
      $type: "typography",
      $value: {
        fontFamily: t.fontFamily,
        fontSize: `${t.fontSize}px`,
        fontWeight: t.fontWeight,
        ...(t.lineHeight ? { lineHeight: `${t.lineHeight}px` } : {}),
        ...(t.letterSpacing !== 0 ? { letterSpacing: `${t.letterSpacing}px` } : {}),
      },
    };
  }

  const spacingGroup: Record<string, any> = {};
  for (const s of tokens.spacing) {
    spacingGroup[sanitizeSlug(s.name, s.id)] = {
      $type: "dimension",
      $value: `${s.value}px`,
    };
  }

  const radiusGroup: Record<string, any> = {};
  for (const r of tokens.radii) {
    radiusGroup[sanitizeSlug(r.name, r.id)] = {
      $type: "dimension",
      $value: `${r.value}px`,
    };
  }

  const shadowGroup: Record<string, any> = {};
  for (const sh of tokens.shadows) {
    const e = sh.effect;
    shadowGroup[sanitizeSlug(sh.name, sh.id)] = {
      $type: "shadow",
      $value: {
        color: hexToRgbaCss(e.color, e.opacity),
        offsetX: `${e.offsetX}px`,
        offsetY: `${e.offsetY}px`,
        blur: `${e.blur}px`,
        spread: `${e.spread}px`,
      },
    };
  }

  return JSON.stringify(
    {
      $schema: "https://tr.designtokens.org/format/",
      color: colorGroup,
      typography: typographyGroup,
      spacing: spacingGroup,
      radius: radiusGroup,
      shadow: shadowGroup,
    },
    null,
    2
  );
}

export const TokensView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();

  const [tokens, setTokens] = useState<ExtractedDesignTokens | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<TokenInspectorTab>("colors");
  const [tokensSection, setTokensSection] = useState<TokensPanelSection>("inspect");

  // Sync & Binding options
  const [createVariables, setCreateVariables] = useState<boolean>(true);
  const [createPaintStyles, setCreatePaintStyles] = useState<boolean>(true);
  const [createTextStyles, setCreateTextStyles] = useState<boolean>(true);
  const [createEffectStyles, setCreateEffectStyles] = useState<boolean>(true);
  const [bindToNodes, setBindToNodes] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncResult, setSyncResult] = useState<{
    success: boolean;
    variablesCreated: number;
    paintStylesCreated: number;
    textStylesCreated: number;
    effectStylesCreated: number;
    nodesBound: number;
    details: string[];
    error?: string;
  } | null>(null);

  // Theme Switcher state
  const [cloneOnSwitch, setCloneOnSwitch] = useState<boolean>(true);
  const [accentHex, setAccentHex] = useState<string>("#6366F1");
  const [sourceAccentHex, setSourceAccentHex] = useState<string>("");
  const [isSwitchingTheme, setIsSwitchingTheme] = useState<boolean>(false);
  const [themeResult, setThemeResult] = useState<{
    success: boolean;
    createdFrameId?: string;
    createdFrameName?: string;
    nodesUpdated: number;
    mode: string;
    error?: string;
  } | null>(null);

  // Token Code Export state
  const [exportFormat, setExportFormat] = useState<ExportFormat>("css");
  const [copiedFlag, setCopiedFlag] = useState<boolean>(false);

  const triggerScan = useCallback(
    (explicitNodeId?: string) => {
      setIsScanning(true);
      setScanError(null);
      sendMessage({
        type: "SCAN_DESIGN_TOKENS",
        payload: explicitNodeId ? { nodeId: explicitNodeId } : {},
      });
    },
    [sendMessage]
  );

  // Initial scan on mount + listen for selection changes & plugin responses
  useEffect(() => {
    triggerScan();

    const handleMessage = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;

      if (msg.type === "DESIGN_TOKENS_SCANNED") {
        setIsScanning(false);
        if (msg.payload?.success && msg.payload.tokens) {
          const scanned = msg.payload.tokens as ExtractedDesignTokens;
          setTokens(scanned);
          setScanError(null);
          const primaryColor = scanned.colors.find(
            (c) => c.category === "primary" || c.category === "accent"
          );
          setSourceAccentHex(primaryColor ? primaryColor.value : "");
        } else {
          setScanError(msg.payload?.error || "Select a frame on the canvas to scan.");
        }
      } else if (msg.type === "CANVAS_SELECTION_RESULT") {
        const firstId = msg.payload?.selection?.[0]?.id;
        if (firstId) {
          triggerScan(firstId);
        }
      } else if (msg.type === "TOKENS_SYNC_RESULT") {
        setIsSyncing(false);
        setSyncResult(msg.payload);
      } else if (msg.type === "TOKEN_THEME_SWITCH_RESULT") {
        setIsSwitchingTheme(false);
        setThemeResult(msg.payload);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [triggerScan]);

  // Inline token renaming handlers
  const updateColorToken = (id: string, patch: Partial<TokenColorItem>) => {
    setTokens((prev) =>
      prev
        ? {
            ...prev,
            colors: prev.colors.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          }
        : prev
    );
  };

  const updateTypoName = (id: string, name: string) => {
    setTokens((prev) =>
      prev
        ? {
            ...prev,
            typography: prev.typography.map((t) => (t.id === id ? { ...t, name } : t)),
          }
        : prev
    );
  };

  const updateScaleName = (kind: "spacing" | "radii", id: string, name: string) => {
    setTokens((prev) =>
      prev
        ? {
            ...prev,
            [kind]: prev[kind].map((item) => (item.id === id ? { ...item, name } : item)),
          }
        : prev
    );
  };

  const updateShadowName = (id: string, name: string) => {
    setTokens((prev) =>
      prev
        ? {
            ...prev,
            shadows: prev.shadows.map((s) => (s.id === id ? { ...s, name } : s)),
          }
        : prev
    );
  };

  const handleSyncToFigma = () => {
    if (!tokens) return;
    setIsSyncing(true);
    setSyncResult(null);
    sendMessage({
      type: "SYNC_TOKENS_TO_FIGMA",
      payload: {
        nodeId: tokens.sourceNode.id,
        tokens,
        createVariables,
        createPaintStyles,
        createTextStyles,
        createEffectStyles,
        bindToNodes,
      },
    });
  };

  const handleThemeSwitch = (mode: "dark" | "light" | "accent") => {
    if (!tokens) return;
    setIsSwitchingTheme(true);
    setThemeResult(null);
    sendMessage({
      type: "APPLY_TOKEN_THEME_SWITCH",
      payload: {
        nodeId: tokens.sourceNode.id,
        mode,
        accentHex,
        sourceAccentHex: sourceAccentHex || undefined,
        cloneFrame: cloneOnSwitch,
      },
    });
  };

  const exportedCode = useMemo(() => {
    if (!tokens) return "";
    if (exportFormat === "css") return buildCssVariablesCode(tokens);
    if (exportFormat === "tailwind") return buildTailwindConfigCode(tokens);
    return buildW3CJsonCode(tokens);
  }, [tokens, exportFormat]);

  const handleCopyCode = async () => {
    if (!exportedCode) return;
    try {
      await navigator.clipboard.writeText(exportedCode);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1800);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = exportedCode;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1800);
    }
  };

  const handleDownloadCode = () => {
    if (!exportedCode || !tokens) return;
    const ext =
      exportFormat === "css"
        ? "tokens.css"
        : exportFormat === "tailwind"
          ? "tailwind.tokens.js"
          : "design-tokens.json";
    const base = sanitizeSlug(tokens.sourceNode.name, "designforge");
    const blob = new Blob([exportedCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputFieldStyle: React.CSSProperties = {
    background: "rgba(255, 255, 255, 0.03)",
    border: "1px solid rgba(255, 255, 255, 0.09)",
    color: "var(--text-primary)",
    borderRadius: "5px",
    padding: "3px 7px",
    fontSize: "11px",
    fontWeight: 600,
    width: "100%",
    outline: "none",
  };

  const totalTokenCount = tokens
    ? tokens.colors.length +
      tokens.typography.length +
      tokens.spacing.length +
      tokens.radii.length +
      tokens.shadows.length
    : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        flex: 1,
        width: "100%",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {/* ─── TOP SHARED TARGET BAR ─── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          padding: "8px 12px",
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-md)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
          <span
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "7px",
              background: "linear-gradient(135deg, rgba(99, 102, 241, 0.22), rgba(168, 85, 247, 0.22))",
              border: "1px solid rgba(99, 102, 241, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "14px",
              flexShrink: 0,
            }}
          >
            🎯
          </span>
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color: "var(--text-primary)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {tokens ? tokens.sourceNode.name : "No Figma Frame Selected"}
            </span>
            <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
              {tokens
                ? `${tokens.sourceNode.type} • ${tokens.sourceNode.width}×${tokens.sourceNode.height}px • ${tokens.sourceNode.nodeCount} layers`
                : scanError || "Select any frame on the Figma canvas and click Scan Frame"}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
          <span
            style={{
              fontSize: "9.5px",
              padding: "3px 8px",
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(16, 185, 129, 0.28)",
              color: "#34D399",
              borderRadius: "999px",
              fontWeight: 700,
            }}
          >
            Zero-AI Local
          </span>
          <button
            onClick={() => triggerScan()}
            disabled={isScanning}
            style={{
              padding: "6px 12px",
              borderRadius: "6px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: isScanning ? "wait" : "pointer",
              background: "#6366F1",
              color: "#FFFFFF",
              border: "none",
            }}
          >
            {isScanning ? "Scanning..." : "🔍 Scan Frame"}
          </button>
        </div>
      </div>

      {/* ─── SPLIT WORKSPACE: LEFT = TOKENS | RIGHT = THEME STUDIO ─── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.08fr) minmax(0, 0.92fr)",
          gridTemplateRows: "minmax(0, 1fr)",
          gap: "12px",
          flex: 1,
          width: "100%",
          minWidth: 0,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {/* ═══════════════════════════════════════════════════════════
            LEFT PANE: DESIGN TOKENS (Inspect + Sync Figma + Export)
           ═══════════════════════════════════════════════════════════ */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
            minWidth: 0,
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            overflow: "hidden",
          }}
        >
          {/* Left Panel Header */}
          <div
            style={{
              padding: "9px 12px",
              background: "linear-gradient(90deg, rgba(99, 102, 241, 0.14) 0%, rgba(99, 102, 241, 0.03) 100%)",
              borderBottom: "1px solid var(--border-default)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
              <span style={{ fontSize: "13px" }}>🎨</span>
              <span style={{ fontSize: "11.5px", fontWeight: 700, letterSpacing: "0.03em", color: "var(--text-primary)" }}>
                DESIGN TOKENS
              </span>
              {tokens && (
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 600,
                    padding: "1px 6px",
                    borderRadius: "999px",
                    background: "rgba(99, 102, 241, 0.2)",
                    color: "#A5B4FC",
                  }}
                >
                  {totalTokenCount}
                </span>
              )}
            </div>

            {/* Tokens Section Switcher: Inspect / Sync / Export */}
            <div
              style={{
                display: "flex",
                gap: "3px",
                padding: "2px",
                background: "var(--bg-primary)",
                border: "1px solid var(--border-default)",
                borderRadius: "6px",
              }}
            >
              {(
                [
                  { id: "inspect", label: "Inspect" },
                  { id: "sync", label: "Sync Figma" },
                  { id: "export", label: "Export Code" },
                ] as const
              ).map((sec) => {
                const active = tokensSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    onClick={() => setTokensSection(sec.id)}
                    style={{
                      padding: "4px 8px",
                      borderRadius: "4px",
                      fontSize: "10px",
                      fontWeight: 600,
                      cursor: "pointer",
                      background: active ? "#6366F1" : "transparent",
                      color: active ? "#FFFFFF" : "var(--text-secondary)",
                      border: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Left Section 1: Inspect Tokens */}
          {tokensSection === "inspect" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "10px",
                flex: 1,
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              {/* Token Category Sub-Tabs */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: "4px",
                  padding: "3px",
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border-default)",
                  borderRadius: "6px",
                  flexShrink: 0,
                }}
              >
                {(
                  [
                    { id: "colors", label: `Colors (${tokens?.colors.length ?? 0})` },
                    { id: "typography", label: `Type (${tokens?.typography.length ?? 0})` },
                    {
                      id: "scale",
                      label: `Scale (${(tokens?.spacing.length ?? 0) + (tokens?.radii.length ?? 0)})`,
                    },
                    { id: "shadows", label: `Shadow (${tokens?.shadows.length ?? 0})` },
                  ] as const
                ).map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setActiveTab(t.id)}
                      style={{
                        padding: "5px 4px",
                        borderRadius: "4px",
                        fontSize: "10px",
                        fontWeight: 600,
                        cursor: "pointer",
                        background: active ? "rgba(99, 102, 241, 0.25)" : "transparent",
                        color: active ? "#E0E7FF" : "var(--text-secondary)",
                        border: active ? "1px solid rgba(99, 102, 241, 0.45)" : "1px solid transparent",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Scrollable Token List */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  paddingRight: "2px",
                }}
              >
                {!tokens && (
                  <div
                    style={{
                      padding: "28px 16px",
                      textAlign: "center",
                      background: "var(--bg-primary)",
                      border: "1px dashed var(--border-default)",
                      borderRadius: "6px",
                      color: "var(--text-secondary)",
                      fontSize: "11.5px",
                      lineHeight: 1.5,
                    }}
                  >
                    {scanError
                      ? `ℹ️ ${scanError}`
                      : "Select any frame on your Figma canvas and click Scan Frame to extract Colors, Typography, Spacing, Radii, and Shadows."}
                  </div>
                )}

                {/* Colors List */}
                {tokens && activeTab === "colors" && (
                  <>
                    {tokens.colors.length === 0 ? (
                      <div style={{ fontSize: "11px", color: "var(--text-secondary)", padding: "12px" }}>
                        No solid/gradient colors found in selected frame.
                      </div>
                    ) : (
                      tokens.colors.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "30px 1fr 94px",
                            gap: "8px",
                            alignItems: "center",
                            padding: "6px 8px",
                            background: "var(--bg-primary)",
                            border: "1px solid var(--border-light)",
                            borderRadius: "6px",
                          }}
                        >
                          <div
                            title={`${c.value} (${Math.round(c.opacity * 100)}%)`}
                            style={{
                              width: "30px",
                              height: "30px",
                              borderRadius: "6px",
                              background: c.opacity < 0.99 ? hexToRgbaCss(c.value, c.opacity) : c.value,
                              border: "1px solid rgba(255,255,255,0.22)",
                              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.25)",
                            }}
                          />
                          <div style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0 }}>
                            <input
                              type="text"
                              value={c.name}
                              onChange={(e) => updateColorToken(c.id, { name: e.target.value })}
                              style={inputFieldStyle}
                              aria-label="Color token name"
                            />
                            <div style={{ display: "flex", gap: "6px", fontSize: "9.5px", color: "var(--text-secondary)" }}>
                              <span style={{ fontFamily: "var(--font-mono)" }}>{c.value}</span>
                              <span>• {c.usageCount}×</span>
                              <span>• {c.sources.join("/")}</span>
                            </div>
                          </div>
                          <select
                            value={c.category}
                            onChange={(e) =>
                              updateColorToken(c.id, { category: e.target.value as TokenColorCategory })
                            }
                            style={{
                              background: "var(--bg-tertiary)",
                              color: "var(--text-primary)",
                              border: "1px solid var(--border-default)",
                              borderRadius: "5px",
                              padding: "4px 6px",
                              fontSize: "10px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {COLOR_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    )}
                  </>
                )}

                {/* Typography List */}
                {tokens && activeTab === "typography" && (
                  <>
                    {tokens.typography.length === 0 ? (
                      <div style={{ fontSize: "11px", color: "var(--text-secondary)", padding: "12px" }}>
                        No text layers found in selected frame.
                      </div>
                    ) : (
                      tokens.typography.map((t) => (
                        <div
                          key={t.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "38px 1fr",
                            gap: "8px",
                            alignItems: "center",
                            padding: "7px 8px",
                            background: "var(--bg-primary)",
                            border: "1px solid var(--border-light)",
                            borderRadius: "6px",
                          }}
                        >
                          <div
                            style={{
                              width: "38px",
                              height: "38px",
                              borderRadius: "6px",
                              background: "var(--bg-tertiary)",
                              border: "1px solid var(--border-default)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontFamily: t.fontFamily,
                              fontSize: `${Math.min(18, Math.max(11, Math.round(t.fontSize * 0.52)))}px`,
                              fontWeight: t.fontWeight.toLowerCase().includes("bold") ? 700 : 500,
                              color: "var(--text-primary)",
                            }}
                          >
                            Aa
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0 }}>
                            <input
                              type="text"
                              value={t.name}
                              onChange={(e) => updateTypoName(t.id, e.target.value)}
                              style={inputFieldStyle}
                            />
                            <div style={{ fontSize: "9.5px", color: "var(--text-secondary)", display: "flex", gap: "6px", flexWrap: "wrap" }}>
                              <span>{t.fontFamily}</span>
                              <span>• {t.fontWeight}</span>
                              <span>• {t.fontSize}px</span>
                              {t.lineHeight && <span>/ {t.lineHeight}px</span>}
                              <span>• {t.usageCount}×</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}

                {/* Spacing & Radii Scales */}
                {tokens && activeTab === "scale" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
                    <div style={{ fontSize: "10px", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>
                      Spacing Scale ({tokens.spacing.length})
                    </div>
                    {tokens.spacing.length === 0 ? (
                      <div style={{ fontSize: "11px", color: "var(--text-muted)", padding: "4px 2px" }}>
                        No Auto-Layout gap/padding tokens found.
                      </div>
                    ) : (
                      tokens.spacing.map((s) => (
                        <div
                          key={s.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "60px 1fr 48px",
                            gap: "8px",
                            alignItems: "center",
                            padding: "6px 8px",
                            background: "var(--bg-primary)",
                            border: "1px solid var(--border-light)",
                            borderRadius: "6px",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center" }}>
                            <div
                              style={{
                                height: "8px",
                                width: `${Math.min(54, Math.max(4, s.value))}px`,
                                background: "linear-gradient(90deg, #6366F1, #818CF8)",
                                borderRadius: "3px",
                              }}
                            />
                          </div>
                          <input
                            type="text"
                            value={s.name}
                            onChange={(e) => updateScaleName("spacing", s.id, e.target.value)}
                            style={inputFieldStyle}
                          />
                          <span style={{ fontSize: "10px", fontFamily: "var(--font-mono)", color: "var(--text-secondary)", textAlign: "right" }}>
                            {s.value}px
                          </span>
                        </div>
                      ))
                    )}

                    <div style={{ fontSize: "10px", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", marginTop: "4px" }}>
                      Corner Radii ({tokens.radii.length})
                    </div>
                    {tokens.radii.length === 0 ? (
                      <div style={{ fontSize: "11px", color: "var(--text-muted)", padding: "4px 2px" }}>
                        No non-zero corner radius tokens found.
                      </div>
                    ) : (
                      tokens.radii.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "34px 1fr 54px",
                            gap: "8px",
                            alignItems: "center",
                            padding: "6px 8px",
                            background: "var(--bg-primary)",
                            border: "1px solid var(--border-light)",
                            borderRadius: "6px",
                          }}
                        >
                          <div
                            style={{
                              width: "26px",
                              height: "26px",
                              background: "rgba(99, 102, 241, 0.25)",
                              border: "1.5px solid #818CF8",
                              borderRadius: `${Math.min(13, r.value)}px`,
                            }}
                          />
                          <input
                            type="text"
                            value={r.name}
                            onChange={(e) => updateScaleName("radii", r.id, e.target.value)}
                            style={inputFieldStyle}
                          />
                          <span style={{ fontSize: "10px", fontFamily: "var(--font-mono)", color: "var(--text-secondary)", textAlign: "right" }}>
                            {r.value === 9999 ? "full" : `${r.value}px`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Shadows List */}
                {tokens && activeTab === "shadows" && (
                  <>
                    {tokens.shadows.length === 0 ? (
                      <div style={{ fontSize: "11px", color: "var(--text-secondary)", padding: "12px" }}>
                        No drop or inner shadows found in selected frame.
                      </div>
                    ) : (
                      tokens.shadows.map((sh) => {
                        const e = sh.effect;
                        const cssShadow = `${e.type === "INNER_SHADOW" ? "inset " : ""}${e.offsetX}px ${e.offsetY}px ${Math.min(18, e.blur)}px ${e.spread}px ${hexToRgbaCss(e.color, Math.max(0.35, e.opacity))}`;
                        return (
                          <div
                            key={sh.id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "42px 1fr",
                              gap: "10px",
                              alignItems: "center",
                              padding: "8px",
                              background: "var(--bg-primary)",
                              border: "1px solid var(--border-light)",
                              borderRadius: "6px",
                            }}
                          >
                            <div
                              style={{
                                width: "34px",
                                height: "34px",
                                borderRadius: "6px",
                                background: "#E2E8F0",
                                boxShadow: cssShadow,
                                margin: "4px",
                              }}
                            />
                            <div style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0 }}>
                              <input
                                type="text"
                                value={sh.name}
                                onChange={(e) => updateShadowName(sh.id, e.target.value)}
                                style={inputFieldStyle}
                              />
                              <span style={{ fontSize: "9.5px", color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>
                                {e.offsetX},{e.offsetY} blur {e.blur}px • {e.color} ({Math.round(e.opacity * 100)}%)
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Left Section 2: Native Figma Variables & Styles Sync */}
          {tokensSection === "sync" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: "12px",
                flex: 1,
                minHeight: 0,
                overflowY: "auto",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--text-primary)" }}>
                  ⚡ Native Figma Variables & Local Styles
                </span>
                <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
                  DesignForge Collections
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "8px",
                  padding: "10px",
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border-light)",
                  borderRadius: "6px",
                  fontSize: "11px",
                  color: "var(--text-primary)",
                }}
              >
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={createVariables}
                    onChange={(e) => setCreateVariables(e.target.checked)}
                    style={{ accentColor: "#6366F1" }}
                  />
                  <span>Variable Collections (Colors/Scale)</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={createPaintStyles}
                    onChange={(e) => setCreatePaintStyles(e.target.checked)}
                    style={{ accentColor: "#6366F1" }}
                  />
                  <span>Local Paint Styles</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={createTextStyles}
                    onChange={(e) => setCreateTextStyles(e.target.checked)}
                    style={{ accentColor: "#6366F1" }}
                  />
                  <span>Local Text Styles</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={createEffectStyles}
                    onChange={(e) => setCreateEffectStyles(e.target.checked)}
                    style={{ accentColor: "#6366F1" }}
                  />
                  <span>Local Effect Styles (Shadows)</span>
                </label>
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#C7D2FE",
                  background: "rgba(99, 102, 241, 0.12)",
                  padding: "9px 10px",
                  borderRadius: "6px",
                  border: "1px solid rgba(99, 102, 241, 0.28)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={bindToNodes}
                  onChange={(e) => setBindToNodes(e.target.checked)}
                  style={{ accentColor: "#6366F1" }}
                />
                <span>Bind created Variables & Styles directly to layers in selected frame</span>
              </label>

              <button
                onClick={handleSyncToFigma}
                disabled={!tokens || isSyncing}
                style={{
                  padding: "10px 14px",
                  fontSize: "11.5px",
                  fontWeight: 700,
                  borderRadius: "6px",
                  background: !tokens
                    ? "var(--bg-tertiary)"
                    : "linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)",
                  color: !tokens ? "var(--text-disabled)" : "#FFFFFF",
                  border: "none",
                  cursor: !tokens || isSyncing ? "not-allowed" : "pointer",
                }}
              >
                {isSyncing
                  ? "⏳ Creating Variables & Binding Layers..."
                  : "✨ Sync Variables & Styles to Figma (1-Click)"}
              </button>

              {syncResult && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    fontSize: "11px",
                    background: syncResult.success ? "rgba(16, 185, 129, 0.10)" : "rgba(239, 68, 68, 0.10)",
                    border: `1px solid ${syncResult.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                    color: syncResult.success ? "#34D399" : "#F87171",
                  }}
                >
                  {syncResult.success
                    ? `✅ Created ${syncResult.variablesCreated} vars, ${syncResult.paintStylesCreated} paint, ${syncResult.textStylesCreated} text, ${syncResult.effectStylesCreated} effect styles${syncResult.nodesBound > 0 ? ` • Bound ${syncResult.nodesBound} layers` : ""}`
                    : `❌ ${syncResult.error || "Sync failed"}`}
                </div>
              )}

              <div
                style={{
                  marginTop: "auto",
                  padding: "8px 10px",
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border-light)",
                  borderRadius: "6px",
                  fontSize: "10.5px",
                  color: "var(--text-secondary)",
                  lineHeight: 1.45,
                }}
              >
                💡 Rename tokens in <b>Inspect</b> first—syncing uses your exact names and links layers so changing a Figma Variable updates the whole design.
              </div>
            </div>
          )}

          {/* Left Section 3: Client-Side Token Code Export */}
          {tokensSection === "export" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "10px",
                flex: 1,
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px", flexShrink: 0 }}>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(
                    [
                      { id: "css", label: "CSS Variables" },
                      { id: "tailwind", label: "Tailwind Config" },
                      { id: "w3c", label: "W3C JSON" },
                    ] as const
                  ).map((fmt) => {
                    const active = exportFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        onClick={() => setExportFormat(fmt.id)}
                        style={{
                          padding: "4px 8px",
                          borderRadius: "5px",
                          fontSize: "10.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                          background: active ? "#6366F1" : "var(--bg-tertiary)",
                          color: active ? "#FFFFFF" : "var(--text-secondary)",
                          border: "1px solid var(--border-default)",
                        }}
                      >
                        {fmt.label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", gap: "5px" }}>
                  <button
                    onClick={handleCopyCode}
                    disabled={!tokens}
                    style={{
                      padding: "4px 9px",
                      borderRadius: "5px",
                      fontSize: "10.5px",
                      fontWeight: 600,
                      background: copiedFlag ? "rgba(16, 185, 129, 0.25)" : "var(--bg-tertiary)",
                      color: copiedFlag ? "#34D399" : "var(--text-primary)",
                      border: "1px solid var(--border-default)",
                      cursor: !tokens ? "not-allowed" : "pointer",
                    }}
                  >
                    {copiedFlag ? "✅ Copied" : "📋 Copy"}
                  </button>
                  <button
                    onClick={handleDownloadCode}
                    disabled={!tokens}
                    style={{
                      padding: "4px 9px",
                      borderRadius: "5px",
                      fontSize: "10.5px",
                      fontWeight: 600,
                      background: "var(--bg-tertiary)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-default)",
                      cursor: !tokens ? "not-allowed" : "pointer",
                    }}
                  >
                    ⬇ Download
                  </button>
                </div>
              </div>

              <pre
                style={{
                  flex: 1,
                  minHeight: 0,
                  minWidth: 0,
                  width: "100%",
                  margin: 0,
                  padding: "10px",
                  borderRadius: "6px",
                  background: "#090B10",
                  border: "1px solid var(--border-default)",
                  color: "#E2E8F0",
                  fontFamily: "var(--font-mono)",
                  fontSize: "10.5px",
                  lineHeight: 1.5,
                  overflow: "auto",
                  whiteSpace: "pre",
                }}
              >
                {exportedCode || "/* Scan a Figma frame to generate CSS Variables, Tailwind config, or W3C Design Tokens JSON */"}
              </pre>
            </div>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════
            RIGHT PANE: THEME STUDIO ONLY (Modes + Accent + Palette)
           ═══════════════════════════════════════════════════════════ */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
            minWidth: 0,
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            overflow: "hidden",
          }}
        >
          {/* Right Panel Header */}
          <div
            style={{
              padding: "9px 12px",
              background: "linear-gradient(90deg, rgba(168, 85, 247, 0.14) 0%, rgba(236, 72, 153, 0.05) 100%)",
              borderBottom: "1px solid var(--border-default)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
              <span style={{ fontSize: "13px" }}>🌗</span>
              <span style={{ fontSize: "11.5px", fontWeight: 700, letterSpacing: "0.03em", color: "var(--text-primary)" }}>
                THEME STUDIO
              </span>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "10.5px",
                fontWeight: 600,
                color: "var(--text-secondary)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={cloneOnSwitch}
                onChange={(e) => setCloneOnSwitch(e.target.checked)}
                style={{ accentColor: "#A855F7" }}
              />
              <span>Clone Side-by-Side</span>
            </label>
          </div>

          {/* Theme Studio Body */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              padding: "12px",
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
            }}
          >
            {/* 1. Theme Mode (Dark / Light) */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  color: "var(--text-secondary)",
                  textTransform: "uppercase",
                }}
              >
                Theme Mode
              </span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <button
                  onClick={() => handleThemeSwitch("dark")}
                  disabled={!tokens || isSwitchingTheme}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: "3px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "linear-gradient(135deg, #161B2E 0%, #0F1320 100%)",
                    border: "1px solid rgba(99, 102, 241, 0.35)",
                    color: "#F8FAFC",
                    cursor: !tokens || isSwitchingTheme ? "not-allowed" : "pointer",
                    opacity: !tokens || isSwitchingTheme ? 0.55 : 1,
                    textAlign: "left",
                  }}
                >
                  <span style={{ fontSize: "11.5px", fontWeight: 700 }}>🌙 Dark Mode</span>
                  <span style={{ fontSize: "9.5px", color: "#94A3B8" }}>
                    Dark surfaces & light text
                  </span>
                </button>

                <button
                  onClick={() => handleThemeSwitch("light")}
                  disabled={!tokens || isSwitchingTheme}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: "3px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "linear-gradient(135deg, rgba(251, 191, 36, 0.14) 0%, rgba(248, 250, 252, 0.08) 100%)",
                    border: "1px solid rgba(251, 191, 36, 0.35)",
                    color: "#F8FAFC",
                    cursor: !tokens || isSwitchingTheme ? "not-allowed" : "pointer",
                    opacity: !tokens || isSwitchingTheme ? 0.55 : 1,
                    textAlign: "left",
                  }}
                >
                  <span style={{ fontSize: "11.5px", fontWeight: 700 }}>☀️ Light Mode</span>
                  <span style={{ fontSize: "9.5px", color: "#CBD5E1" }}>
                    Crisp white & dark text
                  </span>
                </button>
              </div>
            </div>

            {/* 2. Brand Accent Swapper */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "10px",
                background: "var(--bg-primary)",
                border: "1px solid var(--border-light)",
                borderRadius: "8px",
              }}
            >
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  color: "var(--text-secondary)",
                  textTransform: "uppercase",
                }}
              >
                Brand Accent Swap
              </span>

              {/* Source Color -> Target Color */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 18px 1fr", gap: "6px", alignItems: "end" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                  <span style={{ fontSize: "9.5px", color: "var(--text-secondary)" }}>Replace From</span>
                  <select
                    value={sourceAccentHex}
                    onChange={(e) => setSourceAccentHex(e.target.value)}
                    style={{
                      background: "var(--bg-tertiary)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "5px",
                      padding: "5px 6px",
                      fontSize: "10.5px",
                      fontWeight: 600,
                      width: "100%",
                      cursor: "pointer",
                    }}
                  >
                    <option value="">✨ Auto-detect accent</option>
                    {tokens?.colors.map((c) => (
                      <option key={c.id} value={c.value}>
                        {c.value} ({c.name})
                      </option>
                    ))}
                  </select>
                </div>

                <span style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", paddingBottom: "4px" }}>
                  →
                </span>

                <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                  <span style={{ fontSize: "9.5px", color: "var(--text-secondary)" }}>New Accent</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                    <input
                      type="color"
                      value={accentHex}
                      onChange={(e) => setAccentHex(e.target.value.toUpperCase())}
                      style={{
                        width: "26px",
                        height: "26px",
                        padding: 0,
                        border: "1px solid var(--border-default)",
                        borderRadius: "5px",
                        background: "transparent",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    />
                    <input
                      type="text"
                      value={accentHex}
                      onChange={(e) => setAccentHex(e.target.value.toUpperCase())}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: "5px 6px",
                        fontSize: "10.5px",
                        fontFamily: "var(--font-mono)",
                        background: "var(--bg-tertiary)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-default)",
                        borderRadius: "5px",
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Preset Swatches */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                <span style={{ fontSize: "9.5px", color: "var(--text-secondary)" }}>Presets:</span>
                <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      onClick={() => setAccentHex(preset)}
                      title={preset}
                      style={{
                        width: "18px",
                        height: "18px",
                        borderRadius: "5px",
                        background: preset,
                        border: accentHex === preset ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.2)",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
              </div>

              <button
                onClick={() => handleThemeSwitch("accent")}
                disabled={!tokens || isSwitchingTheme}
                style={{
                  padding: "8px 12px",
                  borderRadius: "6px",
                  fontSize: "11px",
                  fontWeight: 700,
                  background: !tokens ? "var(--bg-tertiary)" : accentHex,
                  color: !tokens ? "var(--text-disabled)" : "#FFFFFF",
                  border: "none",
                  cursor: !tokens || isSwitchingTheme ? "not-allowed" : "pointer",
                  textShadow: tokens ? "0 1px 2px rgba(0,0,0,0.45)" : "none",
                }}
              >
                {isSwitchingTheme ? "⏳ Applying Brand Accent..." : "🎨 Swap Brand Accent"}
              </button>
            </div>

            {/* 3. Detected Frame Palette Snapshot */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                padding: "10px",
                background: "var(--bg-primary)",
                border: "1px solid var(--border-light)",
                borderRadius: "8px",
              }}
            >
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  color: "var(--text-secondary)",
                  textTransform: "uppercase",
                }}
              >
                Current Frame Palette ({tokens?.colors.length ?? 0} colors)
              </span>
              {!tokens || tokens.colors.length === 0 ? (
                <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>
                  Scan a frame to preview its active palette here.
                </span>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
                  {tokens.colors.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSourceAccentHex(c.value)}
                      title={`Click to use ${c.value} as Replace From color`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "5px 6px",
                        borderRadius: "5px",
                        background: "var(--bg-secondary)",
                        border:
                          sourceAccentHex === c.value
                            ? "1px solid #A855F7"
                            : "1px solid var(--border-light)",
                        cursor: "pointer",
                        textAlign: "left",
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: "16px",
                          height: "16px",
                          borderRadius: "4px",
                          background: c.opacity < 0.99 ? hexToRgbaCss(c.value, c.opacity) : c.value,
                          border: "1px solid rgba(255,255,255,0.2)",
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: "9.5px",
                            fontWeight: 600,
                            color: "var(--text-primary)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {c.category}
                        </span>
                        <span style={{ fontSize: "8.5px", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                          {c.value}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Theme Result Banner */}
            {themeResult && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  fontSize: "10.5px",
                  background: themeResult.success ? "rgba(16, 185, 129, 0.10)" : "rgba(239, 68, 68, 0.10)",
                  border: `1px solid ${themeResult.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                  color: themeResult.success ? "#34D399" : "#F87171",
                }}
              >
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {themeResult.success
                    ? `✅ ${cloneOnSwitch ? "Created" : "Updated"} "${themeResult.createdFrameName}" (${themeResult.nodesUpdated} layers)`
                    : `❌ ${themeResult.error || "Theme switch failed"}`}
                </span>
                {themeResult.createdFrameId && (
                  <button
                    onClick={() =>
                      sendMessage({
                        type: "ZOOM_TO_NODE",
                        payload: { nodeId: themeResult.createdFrameId! },
                      })
                    }
                    style={{
                      background: "rgba(99, 102, 241, 0.25)",
                      color: "#A5B4FC",
                      border: "none",
                      borderRadius: "4px",
                      padding: "3px 8px",
                      fontSize: "10px",
                      fontWeight: 600,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    🔍 Focus
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
