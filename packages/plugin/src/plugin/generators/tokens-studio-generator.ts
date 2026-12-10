/**
 * DesignForge AI — Design Tokens & Theme Studio Engine (100% Zero-AI Local)
 *
 * 1. Scans any selected Figma node tree to extract deduplicated color,
 *    typography, spacing, radius, and shadow tokens with inferred semantic roles.
 * 2. Reuses variable-generator.ts and style-generator.ts to sync native Figma
 *    Variable Collections and Paint/Text/Effect Styles, with optional node binding.
 * 3. Clones and converts any selected frame between Dark / Light / Accent themes
 *    with parent-background contrast protection.
 */

import type {
  ExtractedDesignTokens,
  TokenColorCategory,
  TokenColorItem,
  TokenScaleItem,
  TokenShadowItem,
  TokenTypographyItem,
} from "../../shared/messages";
import { figmaRGBToHex, hexToFigmaRGB } from "../utils/color-utils";
import {
  buildShadowSignature,
  buildTextStyleSignature,
  generateAndCollectStyles,
} from "./style-generator";
import { generateAndCollectVariables } from "./variable-generator";

// ─── Color Math Helpers ──────────────────────────────────────

function rgbLuminance(rgb: RGB): number {
  return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
}

function srgbToLinear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function wcagRelativeLuminance(rgb: RGB): number {
  return (
    0.2126 * srgbToLinear(rgb.r) +
    0.7152 * srgbToLinear(rgb.g) +
    0.0722 * srgbToLinear(rgb.b)
  );
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = wcagRelativeLuminance(a);
  const lb = wcagRelativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendOver(fg: RGB, alpha: number, bg: RGB): RGB {
  const a = Math.max(0, Math.min(1, alpha));
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

function rgbChroma(rgb: RGB): number {
  return Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
}

function rgbSaturation(rgb: RGB): number {
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

function rgbDistance(a: RGB, b: RGB): number {
  const dr = (a.r - b.r) * 255;
  const dg = (a.g - b.g) * 255;
  const db = (a.b - b.b) * 255;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToFigmaRGB(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  if (s === 0) return { r: l, g: l, b: l };
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: hue2rgb(p, q, h + 1 / 3),
    g: hue2rgb(p, q, h),
    b: hue2rgb(p, q, h - 1 / 3),
  };
}

// ─── Node Resolution & Traversal ─────────────────────────────

async function resolveScanTarget(nodeId?: string): Promise<SceneNode | null> {
  if (nodeId) {
    const byId = await figma.getNodeByIdAsync(nodeId);
    if (byId && byId.type !== "DOCUMENT" && byId.type !== "PAGE") {
      return byId as SceneNode;
    }
  }
  const sel = figma.currentPage.selection;
  if (sel.length > 0 && sel[0]) {
    return sel[0];
  }
  return null;
}

function walkNodeTree(root: SceneNode, visitor: (node: SceneNode, depth: number) => void, depth = 0): void {
  if (root.visible === false) return;
  visitor(root, depth);
  if ("children" in root && Array.isArray((root as any).children)) {
    for (const child of (root as any).children as readonly SceneNode[]) {
      walkNodeTree(child, visitor, depth + 1);
    }
  }
}

// ─── 1. Token Extraction (Canvas Scan) ────────────────────────

interface RawColorBucket {
  hex: string;
  rgb: RGB;
  opacity: number;
  usageCount: number;
  maxArea: number;
  rootHit: boolean;
  sources: Set<"fill" | "stroke" | "text">;
}

export async function scanDesignTokensFromNode(
  nodeId?: string
): Promise<{ success: boolean; tokens?: ExtractedDesignTokens; error?: string }> {
  try {
    const target = await resolveScanTarget(nodeId);
    if (!target) {
      return {
        success: false,
        error: "Select a Frame, Component, or Group on the Figma canvas first.",
      };
    }

    const colorMap = new Map<string, RawColorBucket>();
    const typoMap = new Map<string, TokenTypographyItem>();
    const spacingMap = new Map<number, number>();
    const radiusMap = new Map<number, number>();
    const shadowMap = new Map<string, TokenShadowItem>();
    let nodeCount = 0;

    const recordColor = (
      rgb: RGB,
      opacity: number,
      area: number,
      source: "fill" | "stroke" | "text",
      isRoot: boolean
    ) => {
      const hex = figmaRGBToHex(rgb).toUpperCase();
      const normOpacity = Math.round(Math.max(0, Math.min(1, opacity)) * 100) / 100;
      const existing = colorMap.get(hex);
      if (existing) {
        existing.usageCount++;
        existing.maxArea = Math.max(existing.maxArea, area);
        if (isRoot) existing.rootHit = true;
        existing.sources.add(source);
        if (normOpacity > existing.opacity) existing.opacity = normOpacity;
      } else {
        colorMap.set(hex, {
          hex,
          rgb,
          opacity: normOpacity,
          usageCount: 1,
          maxArea: area,
          rootHit: isRoot,
          sources: new Set([source]),
        });
      }
    };

    const recordPaints = (
      paints: unknown,
      area: number,
      source: "fill" | "stroke" | "text",
      isRoot: boolean
    ) => {
      if (!Array.isArray(paints)) return;
      for (const p of paints as Paint[]) {
        if (!p || p.visible === false) continue;
        if (p.type === "SOLID") {
          recordColor(p.color, p.opacity ?? 1, area, source, isRoot);
        } else if (
          p.type === "GRADIENT_LINEAR" ||
          p.type === "GRADIENT_RADIAL" ||
          p.type === "GRADIENT_ANGULAR" ||
          p.type === "GRADIENT_DIAMOND"
        ) {
          for (const stop of p.gradientStops || []) {
            recordColor(stop.color, stop.color.a ?? 1, area, source, isRoot);
          }
        }
      }
    };

    walkNodeTree(target, (node, depth) => {
      nodeCount++;
      const area = Math.max(1, (node.width || 0) * (node.height || 0));
      const isRoot = depth === 0;

      // 1. Colors from fills & strokes
      if ("fills" in node) {
        recordPaints((node as any).fills, area, node.type === "TEXT" ? "text" : "fill", isRoot);
      }
      if ("strokes" in node && Array.isArray((node as any).strokes) && (node as any).strokes.length > 0) {
        recordPaints((node as any).strokes, area, "stroke", false);
      }

      // 2. Typography from TextNodes
      if (node.type === "TEXT") {
        try {
          const chars = node.characters || "";
          let fontFamily = "Inter";
          let fontWeight = "Regular";
          let fontSize = 14;

          if (node.fontName !== figma.mixed) {
            fontFamily = node.fontName.family || "Inter";
            fontWeight = node.fontName.style || "Regular";
          } else if (chars.length > 0) {
            const rn = node.getRangeFontName(0, 1);
            if (rn !== figma.mixed) {
              fontFamily = rn.family || "Inter";
              fontWeight = rn.style || "Regular";
            }
          }

          if (typeof node.fontSize === "number") {
            fontSize = Math.round(node.fontSize * 10) / 10;
          } else if (chars.length > 0) {
            const rs = node.getRangeFontSize(0, 1);
            if (typeof rs === "number") fontSize = Math.round(rs * 10) / 10;
          }

          let lineHeight: number | undefined;
          const lh = node.lineHeight;
          if (lh !== figma.mixed && lh && typeof lh === "object") {
            if (lh.unit === "PIXELS" && lh.value > 0) {
              lineHeight = Math.round(lh.value * 10) / 10;
            } else if (lh.unit === "PERCENT" && lh.value > 0) {
              lineHeight = Math.round(((fontSize * lh.value) / 100) * 10) / 10;
            }
          }

          let letterSpacing = 0;
          const ls = node.letterSpacing;
          if (ls !== figma.mixed && ls && typeof ls === "object") {
            if (ls.unit === "PIXELS") {
              letterSpacing = Math.round(ls.value * 100) / 100;
            } else if (ls.unit === "PERCENT") {
              letterSpacing = Math.round(((fontSize * ls.value) / 100) * 100) / 100;
            }
          }

          const sig = buildTextStyleSignature({
            fontFamily,
            fontWeight,
            fontSize,
            lineHeight,
            letterSpacing,
          });
          const existing = typoMap.get(sig);
          if (existing) {
            existing.usageCount++;
          } else {
            typoMap.set(sig, {
              id: `typo_${typoMap.size + 1}`,
              name: "",
              fontFamily,
              fontWeight,
              fontSize,
              lineHeight,
              letterSpacing,
              usageCount: 1,
            });
          }
        } catch { }
      }

      // 3. Auto-Layout Spacing & Padding
      if ("layoutMode" in node && (node as any).layoutMode !== "NONE") {
        const vals = [
          (node as any).itemSpacing,
          (node as any).paddingTop,
          (node as any).paddingRight,
          (node as any).paddingBottom,
          (node as any).paddingLeft,
        ];
        for (const v of vals) {
          if (typeof v === "number" && v > 0 && isFinite(v)) {
            const rounded = Math.round(v);
            spacingMap.set(rounded, (spacingMap.get(rounded) || 0) + 1);
          }
        }
      }

      // 4. Corner Radii
      if ("cornerRadius" in node) {
        const cr = (node as any).cornerRadius;
        if (typeof cr === "number" && cr > 0) {
          const rounded = cr >= 9000 ? 9999 : Math.round(cr);
          radiusMap.set(rounded, (radiusMap.get(rounded) || 0) + 1);
        } else if ("topLeftRadius" in node) {
          const corners = [
            (node as any).topLeftRadius,
            (node as any).topRightRadius,
            (node as any).bottomLeftRadius,
            (node as any).bottomRightRadius,
          ];
          for (const c of corners) {
            if (typeof c === "number" && c > 0) {
              const rounded = c >= 9000 ? 9999 : Math.round(c);
              radiusMap.set(rounded, (radiusMap.get(rounded) || 0) + 1);
            }
          }
        }
      }

      // 5. Shadows (DROP_SHADOW / INNER_SHADOW)
      if ("effects" in node && Array.isArray((node as any).effects)) {
        for (const eff of (node as any).effects as readonly Effect[]) {
          if (!eff || eff.visible === false) continue;
          if (eff.type === "DROP_SHADOW" || eff.type === "INNER_SHADOW") {
            const colorHex = figmaRGBToHex(eff.color).toUpperCase();
            const opacity = Math.round((eff.color.a ?? 0.25) * 100) / 100;
            const shadowData = {
              type: eff.type as "DROP_SHADOW" | "INNER_SHADOW",
              color: colorHex,
              offsetX: Math.round(eff.offset?.x ?? 0),
              offsetY: Math.round(eff.offset?.y ?? 0),
              blur: Math.round(eff.radius ?? 0),
              spread: Math.round((eff as DropShadowEffect).spread ?? 0),
              opacity,
            };
            const sig = buildShadowSignature(shadowData);
            const existing = shadowMap.get(sig);
            if (existing) {
              existing.usageCount++;
            } else {
              shadowMap.set(sig, {
                id: `shadow_${shadowMap.size + 1}`,
                name: "",
                usageCount: 1,
                effect: shadowData,
              });
            }
          }
        }
      }
    });

    // Assign Semantic Color Roles & Names
    const colorBuckets = Array.from(colorMap.values()).sort((a, b) => {
      if (a.rootHit !== b.rootHit) return a.rootHit ? -1 : 1;
      return b.usageCount - a.usageCount;
    });

    const roleCounters: Record<TokenColorCategory, number> = {
      primary: 0,
      secondary: 0,
      accent: 0,
      background: 0,
      surface: 0,
      text: 0,
      border: 0,
      neutral: 0,
    };

    const colors: TokenColorItem[] = colorBuckets.map((b, idx) => {
      const lum = rgbLuminance(b.rgb);
      const sat = rgbSaturation(b.rgb);
      const chroma = rgbChroma(b.rgb);
      const hasFill = b.sources.has("fill");
      const hasText = b.sources.has("text");
      const hasStroke = b.sources.has("stroke");

      let category: TokenColorCategory = "neutral";

      if (b.rootHit && !hasText) {
        category = "background";
      } else if (hasText && !hasFill && (sat < 0.22 || lum < 0.28 || lum > 0.78)) {
        category = "text";
      } else if (hasStroke && !hasFill && !hasText) {
        category = "border";
      } else if (sat >= 0.28 && chroma >= 0.14) {
        if (roleCounters.primary === 0) category = "primary";
        else if (roleCounters.secondary === 0) category = "secondary";
        else category = "accent";
      } else if (hasFill && (lum > 0.9 || lum < 0.14)) {
        category = roleCounters.surface < 2 ? "surface" : "neutral";
      } else if (hasText) {
        category = "text";
      } else if (hasStroke) {
        category = "border";
      } else {
        category = "neutral";
      }

      roleCounters[category]++;
      const countInRole = roleCounters[category];
      const name =
        countInRole === 1
          ? category
          : category === "surface" && countInRole === 2
            ? "surface-elevated"
            : category === "text" && countInRole === 2
              ? "text-muted"
              : `${category}-${countInRole}`;

      return {
        id: `color_${idx + 1}`,
        name,
        value: b.hex,
        opacity: b.opacity,
        category,
        usageCount: b.usageCount,
        sources: Array.from(b.sources),
      };
    });

    // Assign Semantic Typography Names (sorted descending by fontSize)
    const sortedTypo = Array.from(typoMap.values()).sort((a, b) => b.fontSize - a.fontSize);
    const typoUsedNames = new Map<string, number>();
    const typography: TokenTypographyItem[] = sortedTypo.map((t) => {
      let baseName = "body-md";
      if (t.fontSize >= 40) baseName = "display-lg";
      else if (t.fontSize >= 32) baseName = "display-sm";
      else if (t.fontSize >= 24) baseName = "heading-lg";
      else if (t.fontSize >= 18) baseName = "heading-md";
      else if (t.fontSize >= 16) baseName = "heading-sm";
      else if (t.fontSize >= 14) baseName = "body-md";
      else if (t.fontSize >= 12) baseName = "body-sm";
      else baseName = "caption";

      const seen = (typoUsedNames.get(baseName) || 0) + 1;
      typoUsedNames.set(baseName, seen);
      return {
        ...t,
        name: seen === 1 ? baseName : `${baseName}-${seen}`,
      };
    });

    // Spacing & Radius Scales
    const spacing: TokenScaleItem[] = Array.from(spacingMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([value, usageCount], idx) => ({
        id: `space_${idx + 1}`,
        name: `space-${value}`,
        value,
        usageCount,
      }));

    const radii: TokenScaleItem[] = Array.from(radiusMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([value, usageCount], idx) => ({
        id: `radius_${idx + 1}`,
        name: value === 9999 ? "radius-full" : `radius-${value}`,
        value,
        usageCount,
      }));

    // Shadow Tokens (sorted by blur ascending)
    const shadowNames = ["shadow-xs", "shadow-sm", "shadow-md", "shadow-lg", "shadow-xl"];
    const shadows: TokenShadowItem[] = Array.from(shadowMap.values())
      .sort((a, b) => a.effect.blur - b.effect.blur)
      .map((s, idx) => ({
        ...s,
        name: shadowNames[idx] || `shadow-${idx + 1}`,
      }));

    return {
      success: true,
      tokens: {
        sourceNode: {
          id: target.id,
          name: target.name,
          type: target.type,
          width: Math.round(target.width),
          height: Math.round(target.height),
          nodeCount,
        },
        colors,
        typography,
        spacing,
        radii,
        shadows,
      },
    };
  } catch (err: any) {
    console.error("[TokensStudio] Scan failed:", err);
    return { success: false, error: err?.message || String(err) };
  }
}

// ─── 2. Native Figma Variables & Styles Sync (+ Optional Binding) ──

export interface SyncTokensOptions {
  nodeId?: string;
  tokens: ExtractedDesignTokens;
  createVariables: boolean;
  createPaintStyles: boolean;
  createTextStyles: boolean;
  createEffectStyles: boolean;
  bindToNodes: boolean;
}

export interface SyncTokensResult {
  success: boolean;
  variablesCreated: number;
  paintStylesCreated: number;
  textStylesCreated: number;
  effectStylesCreated: number;
  nodesBound: number;
  details: string[];
  error?: string;
}

export async function syncTokensToFigma(options: SyncTokensOptions): Promise<SyncTokensResult> {
  const details: string[] = [];
  let variablesCreated = 0;
  let paintStylesCreated = 0;
  let textStylesCreated = 0;
  let effectStylesCreated = 0;
  let nodesBound = 0;

  try {
    const { tokens } = options;
    const colorInputs = tokens.colors.map((c) => ({
      name: c.name || c.value.replace("#", ""),
      value: c.value,
      category: c.category || "neutral",
      opacity: c.opacity,
    }));

    const spacingScale = tokens.spacing.map((s) => s.value);
    const radiusScale = tokens.radii.map((r) => r.value);
    const spacingNames = new Map(tokens.spacing.map((s) => [s.value, s.name]));
    const radiusNames = new Map(tokens.radii.map((r) => [r.value, r.name]));

    let varMaps: Awaited<ReturnType<typeof generateAndCollectVariables>> | null = null;
    if (options.createVariables) {
      varMaps = await generateAndCollectVariables(colorInputs, spacingScale, radiusScale, false, {
        spacingNames,
        radiusNames,
      });
      variablesCreated = varMaps.totalCreated;
      details.push(
        `Synced Figma Variable Collections (${variablesCreated} new variables across Colors, Spacing & Radius)`
      );
    }

    const wantAnyStyles =
      options.createPaintStyles || options.createTextStyles || options.createEffectStyles;
    let styleMaps: Awaited<ReturnType<typeof generateAndCollectStyles>> | null = null;
    if (wantAnyStyles) {
      styleMaps = await generateAndCollectStyles(
        colorInputs,
        tokens.typography,
        tokens.shadows,
        {
          createPaintStyles: options.createPaintStyles,
          createTextStyles: options.createTextStyles,
          createEffectStyles: options.createEffectStyles,
        }
      );
      paintStylesCreated = styleMaps.counts.paintStyles;
      textStylesCreated = styleMaps.counts.textStyles;
      effectStylesCreated = styleMaps.counts.effectStyles;
      details.push(
        `Synced Local Styles (${paintStylesCreated} Paint, ${textStylesCreated} Text, ${effectStylesCreated} Effect)`
      );
    }

    // Link Color Variables inside Paint Styles if both were generated
    if (varMaps && styleMaps && options.createPaintStyles) {
      for (const [hex, paintStyle] of styleMaps.paintStylesByHex.entries()) {
        const colorVar = varMaps.colorVariablesByHex.get(hex);
        if (!colorVar || !paintStyle.paints.length) continue;
        const firstPaint = paintStyle.paints[0];
        if (firstPaint && firstPaint.type === "SOLID") {
          try {
            const boundPaint = figma.variables.setBoundVariableForPaint(
              firstPaint,
              "color",
              colorVar
            );
            paintStyle.paints = [boundPaint, ...paintStyle.paints.slice(1)];
          } catch { }
        }
      }
    }

    // Optional Direct Node Binding onto the selected target frame tree
    if (options.bindToNodes && (varMaps || styleMaps)) {
      const target = await resolveScanTarget(options.nodeId || tokens.sourceNode.id);
      if (target) {
        const nodesToProcess: SceneNode[] = [];
        walkNodeTree(target, (node) => nodesToProcess.push(node));

        for (const node of nodesToProcess) {
          let boundAnyOnNode = false;

          // 1. Paint Styles / Color Variable binding on Fills & Strokes
          // Strictly preserve IMAGE / VIDEO / multi-paint / gradient / translucent fills!
          if ("fills" in node && (node as any).fills !== figma.mixed && Array.isArray((node as any).fills) && (node as any).fills.length > 0) {
            const fills = (node as any).fills as Paint[];
            const hasMediaPaint = fills.some((p) => p && (p.type === "IMAGE" || p.type === "VIDEO"));
            const visiblePaints = fills.filter((p) => p && p.visible !== false);
            const firstVisible = visiblePaints[0];

            if (!hasMediaPaint && visiblePaints.length === 1 && firstVisible && firstVisible.type === "SOLID") {
              const hex = figmaRGBToHex(firstVisible.color).toUpperCase();
              const fillOpacity = Math.round((firstVisible.opacity ?? 1) * 100) / 100;
              const matchedPaintStyle = styleMaps?.paintStylesByHex.get(hex);
              const matchedColorVar = varMaps?.colorVariablesByHex.get(hex);

              const styleMatchesOpacity =
                matchedPaintStyle &&
                matchedPaintStyle.paints.length === 1 &&
                matchedPaintStyle.paints[0]?.type === "SOLID" &&
                Math.abs((matchedPaintStyle.paints[0].opacity ?? 1) - fillOpacity) < 0.02;

              if (fills.length === 1 && matchedPaintStyle && styleMatchesOpacity && typeof (node as any).setFillStyleIdAsync === "function") {
                try {
                  await (node as any).setFillStyleIdAsync(matchedPaintStyle.id);
                  boundAnyOnNode = true;
                } catch { }
              } else if (matchedColorVar) {
                try {
                  const newFills = fills.map((p) => {
                    if (p.type === "SOLID" && p.visible !== false) {
                      const pHex = figmaRGBToHex(p.color).toUpperCase();
                      const v = varMaps?.colorVariablesByHex.get(pHex);
                      if (v) return figma.variables.setBoundVariableForPaint(p, "color", v);
                    }
                    return p;
                  });
                  (node as any).fills = newFills;
                  boundAnyOnNode = true;
                } catch { }
              }
            } else if (!hasMediaPaint && visiblePaints.length > 1 && varMaps?.colorVariablesByHex.size) {
              // Bind variables only on solid paints while leaving gradients untouched
              try {
                let changedSolid = false;
                const newFills = fills.map((p) => {
                  if (p && p.type === "SOLID" && p.visible !== false) {
                    const pHex = figmaRGBToHex(p.color).toUpperCase();
                    const v = varMaps?.colorVariablesByHex.get(pHex);
                    if (v) {
                      changedSolid = true;
                      return figma.variables.setBoundVariableForPaint(p, "color", v);
                    }
                  }
                  return p;
                });
                if (changedSolid) {
                  (node as any).fills = newFills;
                  boundAnyOnNode = true;
                }
              } catch { }
            }
          }

          if ("strokes" in node && Array.isArray((node as any).strokes) && (node as any).strokes.length > 0) {
            const strokes = (node as any).strokes as Paint[];
            const visibleStrokes = strokes.filter((p) => p && p.visible !== false);
            const firstStroke = visibleStrokes[0];
            if (visibleStrokes.length === 1 && firstStroke && firstStroke.type === "SOLID") {
              const hex = figmaRGBToHex(firstStroke.color).toUpperCase();
              const strokeOpacity = Math.round((firstStroke.opacity ?? 1) * 100) / 100;
              const matchedPaintStyle = styleMaps?.paintStylesByHex.get(hex);
              const matchedColorVar = varMaps?.colorVariablesByHex.get(hex);

              const styleMatchesOpacity =
                matchedPaintStyle &&
                matchedPaintStyle.paints.length === 1 &&
                matchedPaintStyle.paints[0]?.type === "SOLID" &&
                Math.abs((matchedPaintStyle.paints[0].opacity ?? 1) - strokeOpacity) < 0.02;

              if (strokes.length === 1 && matchedPaintStyle && styleMatchesOpacity && typeof (node as any).setStrokeStyleIdAsync === "function") {
                try {
                  await (node as any).setStrokeStyleIdAsync(matchedPaintStyle.id);
                  boundAnyOnNode = true;
                } catch { }
              } else if (matchedColorVar) {
                try {
                  const newStrokes = strokes.map((p) => {
                    if (p.type === "SOLID" && p.visible !== false) {
                      const pHex = figmaRGBToHex(p.color).toUpperCase();
                      const v = varMaps?.colorVariablesByHex.get(pHex);
                      if (v) return figma.variables.setBoundVariableForPaint(p, "color", v);
                    }
                    return p;
                  });
                  (node as any).strokes = newStrokes;
                  boundAnyOnNode = true;
                } catch { }
              }
            }
          }

          // 2. Text Style binding (only bind when font family, style, size, lineHeight & letterSpacing match 100%!)
          if (node.type === "TEXT" && styleMaps?.textStylesBySig.size) {
            try {
              if (
                node.fontName !== figma.mixed &&
                typeof node.fontSize === "number" &&
                node.lineHeight !== figma.mixed &&
                node.letterSpacing !== figma.mixed
              ) {
                const lh = node.lineHeight;
                let lineHeight: number | undefined;
                if (lh && typeof lh === "object") {
                  if (lh.unit === "PIXELS" && lh.value > 0) lineHeight = Math.round(lh.value * 10) / 10;
                  else if (lh.unit === "PERCENT" && lh.value > 0)
                    lineHeight = Math.round(((node.fontSize * lh.value) / 100) * 10) / 10;
                }
                let letterSpacing = 0;
                const ls = node.letterSpacing;
                if (ls && typeof ls === "object") {
                  if (ls.unit === "PIXELS") letterSpacing = Math.round(ls.value * 100) / 100;
                  else if (ls.unit === "PERCENT")
                    letterSpacing = Math.round(((node.fontSize * ls.value) / 100) * 100) / 100;
                }
                const sig = buildTextStyleSignature({
                  fontFamily: node.fontName.family,
                  fontWeight: node.fontName.style,
                  fontSize: Math.round(node.fontSize * 10) / 10,
                  lineHeight,
                  letterSpacing,
                });
                const matchedTextStyle = styleMaps.textStylesBySig.get(sig);
                if (
                  matchedTextStyle &&
                  matchedTextStyle.fontName.family === node.fontName.family &&
                  matchedTextStyle.fontName.style === node.fontName.style &&
                  Math.abs(matchedTextStyle.fontSize - node.fontSize) < 0.2 &&
                  typeof node.setTextStyleIdAsync === "function"
                ) {
                  await node.setTextStyleIdAsync(matchedTextStyle.id);
                  boundAnyOnNode = true;
                }
              }
            } catch { }
          }

          // 3. Effect Style binding
          if ("effects" in node && Array.isArray((node as any).effects) && styleMaps?.effectStylesBySig.size) {
            const firstShadow = ((node as any).effects as Effect[]).find(
              (e) => e.visible !== false && (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW")
            );
            if (firstShadow && (firstShadow.type === "DROP_SHADOW" || firstShadow.type === "INNER_SHADOW")) {
              const sig = buildShadowSignature({
                type: firstShadow.type,
                color: figmaRGBToHex(firstShadow.color).toUpperCase(),
                offsetX: Math.round(firstShadow.offset?.x ?? 0),
                offsetY: Math.round(firstShadow.offset?.y ?? 0),
                blur: Math.round(firstShadow.radius ?? 0),
                spread: Math.round((firstShadow as DropShadowEffect).spread ?? 0),
                opacity: Math.round((firstShadow.color.a ?? 0.25) * 100) / 100,
              });
              const matchedEffectStyle = styleMaps.effectStylesBySig.get(sig);
              if (matchedEffectStyle && typeof (node as any).setEffectStyleIdAsync === "function") {
                try {
                  await (node as any).setEffectStyleIdAsync(matchedEffectStyle.id);
                  boundAnyOnNode = true;
                } catch { }
              }
            }
          }

          // 4. Spacing & Radius Variable binding (setBoundVariable)
          if (varMaps && "layoutMode" in node && (node as any).layoutMode !== "NONE") {
            const spacingFields: Array<"itemSpacing" | "paddingTop" | "paddingRight" | "paddingBottom" | "paddingLeft"> = [
              "itemSpacing",
              "paddingTop",
              "paddingRight",
              "paddingBottom",
              "paddingLeft",
            ];
            for (const field of spacingFields) {
              const rawVal = (node as any)[field];
              if (typeof rawVal === "number" && rawVal > 0) {
                const sv = varMaps.spacingVariables.get(Math.round(rawVal));
                if (sv && typeof (node as any).setBoundVariable === "function") {
                  try {
                    (node as any).setBoundVariable(field, sv);
                    boundAnyOnNode = true;
                  } catch { }
                }
              }
            }
          }

          if (varMaps && "cornerRadius" in node) {
            const cr = (node as any).cornerRadius;
            if (typeof cr === "number" && cr > 0) {
              const normCr = cr >= 9000 ? 9999 : Math.round(cr);
              const rv = varMaps.radiusVariables.get(normCr);
              if (rv && typeof (node as any).setBoundVariable === "function") {
                try {
                  if ("topLeftRadius" in node) {
                    (node as any).setBoundVariable("topLeftRadius", rv);
                    (node as any).setBoundVariable("topRightRadius", rv);
                    (node as any).setBoundVariable("bottomLeftRadius", rv);
                    (node as any).setBoundVariable("bottomRightRadius", rv);
                  } else {
                    (node as any).setBoundVariable("cornerRadius", rv);
                  }
                  boundAnyOnNode = true;
                } catch { }
              }
            }
          }

          if (boundAnyOnNode) nodesBound++;
        }

        details.push(`Bound tokens & styles to ${nodesBound} nodes in "${target.name}"`);
      }
    }

    return {
      success: true,
      variablesCreated,
      paintStylesCreated,
      textStylesCreated,
      effectStylesCreated,
      nodesBound,
      details,
    };
  } catch (err: any) {
    console.error("[TokensStudio] Sync failed:", err);
    return {
      success: false,
      variablesCreated,
      paintStylesCreated,
      textStylesCreated,
      effectStylesCreated,
      nodesBound,
      details,
      error: err?.message || String(err),
    };
  }
}

// ─── 3. 1-Click Theme Switcher (Dark / Light / Brand Accent) ──

interface ResolvedBackdrop {
  rgb: RGB | null;
  overImage: boolean;
}

function getEffectiveBackground(node: BaseNode | null, fallbackRootRgb: RGB): ResolvedBackdrop {
  const layers: Array<{ rgb: RGB; opacity: number }> = [];
  let curr: BaseNode | null = node;

  while (curr && curr.type !== "PAGE" && curr.type !== "DOCUMENT") {
    if ("fills" in curr && (curr as any).fills !== figma.mixed && Array.isArray((curr as any).fills)) {
      const fills = (curr as any).fills as Paint[];
      for (let i = fills.length - 1; i >= 0; i--) {
        const p = fills[i];
        if (!p || p.visible === false) continue;
        if (p.type === "IMAGE" || p.type === "VIDEO") {
          if ((p.opacity ?? 1) > 0.4) {
            return { rgb: null, overImage: true };
          }
        } else if (p.type === "SOLID") {
          const op = p.opacity ?? 1;
          if (op > 0.08) {
            layers.push({ rgb: p.color, opacity: op });
            if (op >= 0.94) {
              // Composite accumulated translucent layers over this opaque fill
              let acc = p.color;
              for (let j = layers.length - 2; j >= 0; j--) {
                acc = blendOver(layers[j]!.rgb, layers[j]!.opacity, acc);
              }
              return { rgb: acc, overImage: false };
            }
          }
        } else if (
          (p.type === "GRADIENT_LINEAR" ||
            p.type === "GRADIENT_RADIAL" ||
            p.type === "GRADIENT_ANGULAR" ||
            p.type === "GRADIENT_DIAMOND") &&
          p.gradientStops?.length
        ) {
          // Average stop color
          let r = 0;
          let g = 0;
          let b = 0;
          let a = 0;
          for (const st of p.gradientStops) {
            r += st.color.r;
            g += st.color.g;
            b += st.color.b;
            a += st.color.a ?? 1;
          }
          const n = p.gradientStops.length;
          const avgOp = (a / n) * (p.opacity ?? 1);
          if (avgOp > 0.15) {
            const avgRgb = { r: r / n, g: g / n, b: b / n };
            layers.push({ rgb: avgRgb, opacity: avgOp });
            if (avgOp >= 0.85) {
              let acc = avgRgb;
              for (let j = layers.length - 2; j >= 0; j--) {
                acc = blendOver(layers[j]!.rgb, layers[j]!.opacity, acc);
              }
              return { rgb: acc, overImage: false };
            }
          }
        }
      }
    }
    curr = curr.parent;
  }

  let acc = fallbackRootRgb;
  for (let j = layers.length - 1; j >= 0; j--) {
    acc = blendOver(layers[j]!.rgb, layers[j]!.opacity, acc);
  }
  return { rgb: acc, overImage: false };
}

function getSafeContainerParent(node: SceneNode): BaseNode & ChildrenMixin {
  let curr: BaseNode | null = node.parent;
  while (curr && curr.type !== "PAGE" && curr.type !== "SECTION") {
    curr = curr.parent;
  }
  return (curr && (curr.type === "PAGE" || curr.type === "SECTION")
    ? curr
    : figma.currentPage) as BaseNode & ChildrenMixin;
}

export interface ThemeSwitchOptions {
  nodeId?: string;
  mode: "dark" | "light" | "accent";
  accentHex?: string;
  sourceAccentHex?: string;
  cloneFrame?: boolean;
}

export async function applyTokenThemeSwitch(options: ThemeSwitchOptions): Promise<{
  success: boolean;
  createdFrameId?: string;
  createdFrameName?: string;
  nodesUpdated: number;
  mode: string;
  error?: string;
}> {
  try {
    const source = await resolveScanTarget(options.nodeId);
    if (!source) {
      return {
        success: false,
        nodesUpdated: 0,
        mode: options.mode,
        error: "Select a Frame, Component, or Group to switch themes.",
      };
    }

    const parent = getSafeContainerParent(source);
    const shouldClone = options.cloneFrame !== false;
    let workingNode: SceneNode = source;

    if (shouldClone) {
      const clone =
        source.type === "COMPONENT"
          ? (source as ComponentNode).createInstance()
          : (source.clone() as SceneNode);
      const suffix =
        options.mode === "dark"
          ? "Dark Mode"
          : options.mode === "light"
            ? "Light Mode"
            : `Accent (${options.accentHex || "#6366F1"})`;
      clone.name = `${source.name} — ${suffix}`;
      clone.x = source.x + source.width + 80;
      clone.y = source.y;
      parent.appendChild(clone);
      workingNode = clone;
    }

    // Detect primary accent RGB when running accent swap without explicit sourceAccentHex
    let targetSourceAccent: RGB | null = options.sourceAccentHex
      ? hexToFigmaRGB(options.sourceAccentHex)
      : null;
    const replacementAccentHex = (options.accentHex || "#6366F1").toUpperCase();
    const replacementAccentRgb = hexToFigmaRGB(replacementAccentHex);
    const replacementLum = rgbLuminance(replacementAccentRgb);

    if (options.mode === "accent" && !targetSourceAccent) {
      let bestScore = -1;
      walkNodeTree(workingNode, (n) => {
        if ("fills" in n && Array.isArray((n as any).fills)) {
          for (const p of (n as any).fills as Paint[]) {
            if (p.type === "SOLID" && p.visible !== false) {
              const sat = rgbSaturation(p.color);
              const chroma = rgbChroma(p.color);
              if (sat >= 0.28 && chroma >= 0.14) {
                const areaScore = sat * Math.max(10, Math.sqrt((n.width || 1) * (n.height || 1)));
                if (areaScore > bestScore) {
                  bestScore = areaScore;
                  targetSourceAccent = p.color;
                }
              }
            }
          }
        }
      });
    }

    // True neutral charcoal/zinc palette for Dark Mode (zero blue tint!)
    const mapDarkNeutralSurface = (rgb: RGB, isRoot: boolean): RGB => {
      const lum = rgbLuminance(rgb);
      if (isRoot && lum > 0.45) return { r: 14 / 255, g: 14 / 255, b: 17 / 255 }; // #0E0E11
      if (lum > 0.92) return { r: 24 / 255, g: 24 / 255, b: 27 / 255 }; // #18181B
      if (lum > 0.78) return { r: 34 / 255, g: 34 / 255, b: 38 / 255 }; // #222226
      if (lum > 0.50) return { r: 44 / 255, g: 44 / 255, b: 50 / 255 }; // #2C2C32
      return rgb;
    };

    // Crisp neutral zinc palette for Light Mode
    const mapLightNeutralSurface = (rgb: RGB, isRoot: boolean): RGB => {
      const lum = rgbLuminance(rgb);
      if (isRoot && lum < 0.45) return { r: 1, g: 1, b: 1 }; // #FFFFFF
      if (lum < 0.08) return { r: 248 / 255, g: 248 / 255, b: 250 / 255 }; // #F8F8FA
      if (lum < 0.22) return { r: 1, g: 1, b: 1 }; // #FFFFFF
      if (lum < 0.45) return { r: 241 / 255, g: 241 / 255, b: 244 / 255 }; // #F1F1F4
      return rgb;
    };

    const ensureTextContrast = (
      textRgb: RGB,
      bgRgb: RGB,
      targetMode: "dark" | "light"
    ): { rgb: RGB; changed: boolean } => {
      const ratio = contrastRatio(textRgb, bgRgb);
      const bgLum = wcagRelativeLuminance(bgRgb);
      const textLum = rgbLuminance(textRgb);
      const sat = rgbSaturation(textRgb);
      const chroma = rgbChroma(textRgb);
      const isDarkBg = bgLum < 0.36;

      // Already strong contrast
      if (ratio >= 4.5) {
        return { rgb: textRgb, changed: false };
      }

      const isNeutralOrVeryDarkOrVeryLight =
        sat < 0.28 || chroma < 0.14 || (isDarkBg && textLum < 0.28) || (!isDarkBg && textLum > 0.72);

      if (isDarkBg) {
        if (isNeutralOrVeryDarkOrVeryLight) {
          // Preserve primary vs muted hierarchy: very dark headings become bright #F4F4F5, mid-gray becomes #A1A1AA (if >= 4.5)
          const primaryWhite: RGB = { r: 244 / 255, g: 244 / 255, b: 245 / 255 }; // #F4F4F5
          const mutedGray: RGB = { r: 161 / 255, g: 161 / 255, b: 170 / 255 }; // #A1A1AA
          const wantMuted = textLum >= 0.22 && textLum <= 0.65;
          const candidate =
            wantMuted && contrastRatio(mutedGray, bgRgb) >= 4.5 ? mutedGray : primaryWhite;
          return { rgb: candidate, changed: true };
        }

        // Colored accent text on dark bg: raise HSL lightness along same hue until WCAG AA (>= 4.5)
        const hsl = hexToHsl(figmaRGBToHex(textRgb));
        for (let l = Math.max(hsl.l, 0.56); l <= 0.92; l += 0.04) {
          const cand = hslToRgb(hsl.h, Math.min(1, hsl.s), l);
          if (contrastRatio(cand, bgRgb) >= 4.6) {
            return { rgb: cand, changed: true };
          }
        }
        return { rgb: { r: 244 / 255, g: 244 / 255, b: 245 / 255 }, changed: true };
      }

      // Light background (bgLum >= 0.36)
      if (isNeutralOrVeryDarkOrVeryLight) {
        const primaryBlack: RGB = { r: 9 / 255, g: 9 / 255, b: 11 / 255 }; // #09090B
        const mutedSlate: RGB = { r: 82 / 255, g: 82 / 255, b: 91 / 255 }; // #52525B
        const wantMuted =
          targetMode === "light" && textLum >= 0.35 && textLum <= 0.74;
        const candidate =
          wantMuted && contrastRatio(mutedSlate, bgRgb) >= 4.5 ? mutedSlate : primaryBlack;
        return { rgb: candidate, changed: true };
      }

      // Bright colored accent text on light bg (e.g. neon cyan/mint/lavender from dark mode): darken along same hue until >= 4.5
      const hsl = hexToHsl(figmaRGBToHex(textRgb));
      for (let l = Math.min(hsl.l, 0.46); l >= 0.16; l -= 0.04) {
        const cand = hslToRgb(hsl.h, Math.min(1, hsl.s * 1.05), l);
        if (contrastRatio(cand, bgRgb) >= 4.6) {
          return { rgb: cand, changed: true };
        }
      }
      return { rgb: { r: 9 / 255, g: 9 / 255, b: 11 / 255 }, changed: true };
    };

    const transformColorForTheme = (
      rgb: RGB,
      role: "fill" | "stroke" | "text",
      isRoot: boolean,
      backdrop: ResolvedBackdrop
    ): { rgb: RGB; changed: boolean } => {
      if (options.mode === "accent") {
        if (targetSourceAccent && rgbDistance(rgb, targetSourceAccent) <= 58) {
          return { rgb: replacementAccentRgb, changed: true };
        }
        if (
          role === "text" &&
          !backdrop.overImage &&
          backdrop.rgb &&
          targetSourceAccent &&
          rgbDistance(backdrop.rgb, replacementAccentRgb) <= 45 &&
          contrastRatio(rgb, backdrop.rgb) < 4.5
        ) {
          const textRgb =
            replacementLum > 0.55
              ? { r: 9 / 255, g: 9 / 255, b: 11 / 255 }
              : { r: 1, g: 1, b: 1 };
          return { rgb: textRgb, changed: true };
        }
        return { rgb, changed: false };
      }

      const lum = rgbLuminance(rgb);
      const sat = rgbSaturation(rgb);
      const chroma = rgbChroma(rgb);
      const isNeutral = sat < 0.18 || chroma < 0.13;

      if (options.mode === "dark") {
        if (role === "text") {
          if (backdrop.overImage || !backdrop.rgb) {
            return { rgb, changed: false };
          }
          return ensureTextContrast(rgb, backdrop.rgb, "dark");
        }

        if (role === "stroke") {
          if (figmaRGBToHex(rgb).toUpperCase() === "#000000") {
            return { rgb: { r: 1, g: 1, b: 1 }, changed: true }; // #FFFFFF
          }
          if (isNeutral && lum > 0.5) {
            return { rgb: { r: 51 / 255, g: 51 / 255, b: 58 / 255 }, changed: true }; // #33333A
          }
          return { rgb, changed: false };
        }

        // Fill
        if (isNeutral && lum > 0.45) {
          return { rgb: mapDarkNeutralSurface(rgb, isRoot), changed: true };
        }
        // Very light pastel surface/badge (e.g. #EFF6FF, #DBEAFE, #FDF2F8): map to rich dark tint
        if (!isNeutral && lum > 0.8 && chroma < 0.25) {
          const hsl = hexToHsl(figmaRGBToHex(rgb));
          return { rgb: hslToRgb(hsl.h, Math.min(hsl.s, 0.45), 0.17), changed: true };
        }
        // Keep dark navy/branded containers dark instead of brightening them to mid-blue!
        if (!isNeutral && lum < 0.05) {
          const hsl = hexToHsl(figmaRGBToHex(rgb));
          return { rgb: hslToRgb(hsl.h, Math.min(hsl.s, 0.55), 0.12), changed: true };
        }
        return { rgb, changed: false };
      }

      // Light mode
      if (role === "text") {
        if (backdrop.overImage || !backdrop.rgb) {
          return { rgb, changed: false };
        }
        return ensureTextContrast(rgb, backdrop.rgb, "light");
      }

      if (role === "stroke") {
        if (figmaRGBToHex(rgb).toUpperCase() === "#FFFFFF") {
          return { rgb: { r: 0, g: 0, b: 0 }, changed: true }; // #000000
        }
        if (isNeutral && lum < 0.45) {
          return { rgb: { r: 228 / 255, g: 228 / 255, b: 231 / 255 }, changed: true }; // #E4E4E7
        }
        return { rgb, changed: false };
      }

      // Fill in Light mode
      if (isNeutral && lum < 0.45) {
        return { rgb: mapLightNeutralSurface(rgb, isRoot), changed: true };
      }
      // Very dark tinted surface (e.g. #131B2E, #161828) in dark mode -> crisp soft light tint
      if (!isNeutral && lum < 0.22 && chroma < 0.25) {
        const hsl = hexToHsl(figmaRGBToHex(rgb));
        return { rgb: hslToRgb(hsl.h, Math.min(hsl.s, 0.35), 0.94), changed: true };
      }
      return { rgb, changed: false };
    };

    const recolorPaintList = (
      paints: readonly Paint[],
      role: "fill" | "stroke" | "text",
      isRoot: boolean,
      backdrop: ResolvedBackdrop
    ): { paints: Paint[]; changed: boolean } => {
      let changedAny = false;
      const updated = paints.map((p) => {
        if (!p || p.visible === false) return p;
        if (p.type === "SOLID") {
          const res = transformColorForTheme(p.color, role, isRoot, backdrop);
          if (res.changed) {
            changedAny = true;
            return { type: "SOLID", color: res.rgb, opacity: p.opacity ?? 1, visible: p.visible } as SolidPaint;
          }
          return p;
        }
        if (
          p.type === "GRADIENT_LINEAR" ||
          p.type === "GRADIENT_RADIAL" ||
          p.type === "GRADIENT_ANGULAR" ||
          p.type === "GRADIENT_DIAMOND"
        ) {
          let stopChanged = false;
          const nextStops = p.gradientStops.map((stop) => {
            const res = transformColorForTheme(
              { r: stop.color.r, g: stop.color.g, b: stop.color.b },
              role,
              isRoot,
              backdrop
            );
            if (res.changed) {
              stopChanged = true;
              return { position: stop.position, color: { ...res.rgb, a: stop.color.a } };
            }
            return stop;
          });
          if (stopChanged) {
            changedAny = true;
            return { ...p, gradientStops: nextStops };
          }
        }
        return p;
      });
      return { paints: updated, changed: changedAny };
    };

    // Walk top-down so container backgrounds are transformed BEFORE evaluating child text contrast!
    const nodes: Array<{ node: SceneNode; depth: number }> = [];
    walkNodeTree(workingNode, (node, depth) => nodes.push({ node, depth }));

    const fallbackRootRgb: RGB =
      options.mode === "dark"
        ? { r: 14 / 255, g: 14 / 255, b: 17 / 255 }
        : { r: 1, g: 1, b: 1 };

    let nodesUpdated = 0;
    for (const { node, depth } of nodes) {
      const isRoot = depth === 0;
      const backdrop = getEffectiveBackground(node.parent, fallbackRootRgb);
      let touchedNode = false;

      if (node.type === "TEXT") {
        // Handle both uniform and mixed-fill TextNodes!
        if (node.fills !== figma.mixed && Array.isArray(node.fills) && node.fills.length > 0) {
          const { paints, changed } = recolorPaintList(node.fills, "text", isRoot, backdrop);
          if (changed) {
            try {
              if (typeof node.setFillStyleIdAsync === "function") {
                await node.setFillStyleIdAsync("");
              }
              node.fills = paints;
              touchedNode = true;
            } catch { }
          }
        } else if (node.fills === figma.mixed && typeof node.getStyledTextSegments === "function") {
          try {
            const segments = node.getStyledTextSegments(["fills"]);
            for (const seg of segments) {
              if (Array.isArray(seg.fills) && seg.fills.length > 0) {
                const { paints, changed } = recolorPaintList(seg.fills, "text", isRoot, backdrop);
                if (changed) {
                  node.setRangeFills(seg.start, seg.end, paints);
                  touchedNode = true;
                }
              }
            }
          } catch { }
        }
      } else if ("fills" in node && (node as any).fills !== figma.mixed && Array.isArray((node as any).fills) && (node as any).fills.length > 0) {
        const fills = (node as any).fills as Paint[];
        const { paints, changed } = recolorPaintList(fills, "fill", isRoot, backdrop);
        if (changed) {
          try {
            if (typeof (node as any).setFillStyleIdAsync === "function") {
              await (node as any).setFillStyleIdAsync("");
            }
            (node as any).fills = paints;
            touchedNode = true;
          } catch { }
        }
      }

      if ("strokes" in node && Array.isArray((node as any).strokes) && (node as any).strokes.length > 0) {
        const { paints, changed } = recolorPaintList((node as any).strokes, "stroke", false, backdrop);
        if (changed) {
          try {
            if (typeof (node as any).setStrokeStyleIdAsync === "function") {
              await (node as any).setStrokeStyleIdAsync("");
            }
            (node as any).strokes = paints;
            touchedNode = true;
          } catch { }
        }
      }

      if (touchedNode) nodesUpdated++;
    }

    if (shouldClone) {
      figma.currentPage.selection = [workingNode];
      figma.viewport.scrollAndZoomIntoView([workingNode]);
    }

    return {
      success: true,
      createdFrameId: workingNode.id,
      createdFrameName: workingNode.name,
      nodesUpdated,
      mode: options.mode,
    };
  } catch (err: any) {
    console.error("[TokensStudio] Theme switch failed:", err);
    return {
      success: false,
      nodesUpdated: 0,
      mode: options.mode,
      error: err?.message || String(err),
    };
  }
}
