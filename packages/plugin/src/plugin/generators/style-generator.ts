/**
 * DesignForge AI — Style Generator
 *
 * Creates Figma local styles from extracted design tokens:
 * - Paint styles (colors)
 * - Text styles (typography)
 * - Effect styles (shadows)
 */

import { hexToFigmaRGB, createSolidPaint } from "../utils/color-utils";
import { loadFont } from "../utils/font-loader";

interface ColorToken {
  name: string;
  value: string;
  category: string;
  opacity?: number;
}

interface TextStyleToken {
  name: string;
  fontFamily: string;
  fontWeight: string;
  fontSize: number;
  lineHeight?: number;
  letterSpacing: number;
}

interface ShadowToken {
  name: string;
  effect: {
    type: string;
    color: string;
    offsetX: number;
    offsetY: number;
    blur: number;
    spread: number;
    opacity: number;
  };
}

interface StyleCounts {
  paintStyles: number;
  textStyles: number;
  effectStyles: number;
}

export interface GeneratedStyleMaps {
  counts: StyleCounts;
  paintStylesByHex: Map<string, PaintStyle>;
  textStylesBySig: Map<string, TextStyle>;
  effectStylesBySig: Map<string, EffectStyle>;
}

export function buildTextStyleSignature(t: {
  fontFamily: string;
  fontWeight: string;
  fontSize: number;
  lineHeight?: number;
  letterSpacing: number;
}): string {
  return `${(t.fontFamily || "Inter").toLowerCase()}::${(t.fontWeight || "Regular").toLowerCase()}::${Math.round(t.fontSize * 10) / 10}::${t.lineHeight ? Math.round(t.lineHeight * 10) / 10 : 0}::${Math.round((t.letterSpacing || 0) * 100) / 100}`;
}

export function buildShadowSignature(e: {
  type: string;
  color: string;
  offsetX: number;
  offsetY: number;
  blur: number;
  spread: number;
  opacity: number;
}): string {
  return `${e.type}::${e.color.toUpperCase()}::${Math.round(e.offsetX)}::${Math.round(e.offsetY)}::${Math.round(e.blur)}::${Math.round(e.spread)}::${Math.round((e.opacity ?? 0.25) * 100)}`;
}

/**
 * Generate or reuse local styles and return lookup maps for node binding.
 */
export async function generateAndCollectStyles(
  colorTokens: ColorToken[],
  textStyles: TextStyleToken[],
  shadowTokens: ShadowToken[],
  settings: {
    createPaintStyles: boolean;
    createTextStyles: boolean;
    createEffectStyles?: boolean;
    debugMode?: boolean;
  }
): Promise<GeneratedStyleMaps> {
  let paintStyleCount = 0;
  let textStyleCount = 0;
  let effectStyleCount = 0;

  const debugMode = settings.debugMode;
  const shouldCreateEffects = settings.createEffectStyles ?? settings.createPaintStyles;

  const existingPaintStyles = await figma.getLocalPaintStylesAsync();
  const existingPaintMap = new Map(existingPaintStyles.map((s) => [s.name, s]));
  const existingPaintByHex = new Map<string, PaintStyle>();
  for (const s of existingPaintStyles) {
    if (s.paints.length === 1 && s.paints[0]?.type === "SOLID") {
      const p = s.paints[0] as SolidPaint;
      const op = Math.round((p.opacity ?? 1) * 100);
      const key = `${Math.round(p.color.r * 255)},${Math.round(p.color.g * 255)},${Math.round(p.color.b * 255)}::${op}`;
      if (!existingPaintByHex.has(key)) existingPaintByHex.set(key, s);
    }
  }

  const existingTextStyles = await figma.getLocalTextStylesAsync();
  const existingTextMap = new Map(existingTextStyles.map((s) => [s.name, s]));
  const existingTextBySig = new Map<string, TextStyle>();
  for (const s of existingTextStyles) {
    try {
      const lh =
        s.lineHeight && typeof s.lineHeight === "object" && s.lineHeight.unit === "PIXELS"
          ? Math.round(s.lineHeight.value * 10) / 10
          : s.lineHeight && typeof s.lineHeight === "object" && s.lineHeight.unit === "PERCENT"
            ? Math.round(((s.fontSize * s.lineHeight.value) / 100) * 10) / 10
            : undefined;
      const ls =
        s.letterSpacing && typeof s.letterSpacing === "object" && s.letterSpacing.unit === "PIXELS"
          ? Math.round(s.letterSpacing.value * 100) / 100
          : s.letterSpacing && typeof s.letterSpacing === "object" && s.letterSpacing.unit === "PERCENT"
            ? Math.round(((s.fontSize * s.letterSpacing.value) / 100) * 100) / 100
            : 0;
      const sSig = buildTextStyleSignature({
        fontFamily: s.fontName.family,
        fontWeight: s.fontName.style,
        fontSize: Math.round(s.fontSize * 10) / 10,
        lineHeight: lh,
        letterSpacing: ls,
      });
      if (!existingTextBySig.has(sSig)) existingTextBySig.set(sSig, s);
    } catch {}
  }

  const existingEffectStyles = await figma.getLocalEffectStylesAsync();
  const existingEffectMap = new Map(existingEffectStyles.map((s) => [s.name, s]));

  const paintStylesByHex = new Map<string, PaintStyle>();
  const textStylesBySig = new Map<string, TextStyle>();
  const effectStylesBySig = new Map<string, EffectStyle>();

  // ─── Paint Styles (Colors) ──────────────────────────────────
  if (settings.createPaintStyles) {
    for (const token of colorTokens) {
      const rgb = hexToFigmaRGB(token.value);
      const op = Math.round((token.opacity ?? 1) * 100);
      const colorKey = `${Math.round(rgb.r * 255)},${Math.round(rgb.g * 255)},${Math.round(rgb.b * 255)}::${op}`;
      const matchedByColor = existingPaintByHex.get(colorKey);
      if (matchedByColor) {
        paintStylesByHex.set(token.value.toUpperCase(), matchedByColor);
        continue;
      }

      let styleName = `DesignForge/${capitalize(token.category)}/${token.name}`;
      if (existingPaintMap.has(styleName)) {
        styleName = `${styleName} (${token.value.toUpperCase()})`;
        if (existingPaintMap.has(styleName)) {
          const reused = existingPaintMap.get(styleName)!;
          paintStylesByHex.set(token.value.toUpperCase(), reused);
          continue;
        }
      }

      try {
        const style = figma.createPaintStyle();
        style.name = styleName;
        style.paints = [createSolidPaint(token.value, token.opacity ?? 1)];
        existingPaintMap.set(styleName, style);
        existingPaintByHex.set(colorKey, style);
        paintStylesByHex.set(token.value.toUpperCase(), style);
        paintStyleCount++;
        if (debugMode) {
          console.log(`Creating Paint Style "${styleName}"... ✓`);
        }
      } catch (err) {
        console.error(`Failed to create paint style "${styleName}": ${err}`);
      }
    }
  }

  // ─── Text Styles (Typography) ──────────────────────────────
  if (settings.createTextStyles) {
    for (const token of textStyles) {
      const sig = buildTextStyleSignature(token);
      const category = getTypographyCategory(token);
      let styleName = `DesignForge/${category}/${token.name}`;
      if (existingTextMap.has(styleName)) {
        const existingAtTarget = existingTextMap.get(styleName)!;
        const existingSig = (() => {
          try {
            return buildTextStyleSignature({
              fontFamily: existingAtTarget.fontName.family,
              fontWeight: existingAtTarget.fontName.style,
              fontSize: Math.round(existingAtTarget.fontSize * 10) / 10,
              lineHeight:
                existingAtTarget.lineHeight &&
                typeof existingAtTarget.lineHeight === "object" &&
                existingAtTarget.lineHeight.unit === "PIXELS"
                  ? Math.round(existingAtTarget.lineHeight.value * 10) / 10
                  : undefined,
              letterSpacing:
                existingAtTarget.letterSpacing &&
                typeof existingAtTarget.letterSpacing === "object" &&
                existingAtTarget.letterSpacing.unit === "PIXELS"
                  ? Math.round(existingAtTarget.letterSpacing.value * 100) / 100
                  : 0,
            });
          } catch {
            return "";
          }
        })();
        if (existingSig !== sig) {
          styleName = `${styleName} (${token.fontFamily} ${token.fontWeight} ${token.fontSize})`;
        }
      }

      const exactExisting = existingTextBySig.get(sig);
      if (exactExisting) {
        // Migrate legacy flat "DesignForge/Typography/..." styles into subcategories in-place
        if (
          exactExisting.name.startsWith("DesignForge/Typography/") &&
          !existingTextMap.has(styleName)
        ) {
          try {
            existingTextMap.delete(exactExisting.name);
            exactExisting.name = styleName;
            existingTextMap.set(styleName, exactExisting);
          } catch {}
        }
        textStylesBySig.set(sig, exactExisting);
        continue;
      }

      if (existingTextMap.has(styleName)) {
        continue;
      }

      try {
        const requestedFamily = token.fontFamily || "Inter";
        const requestedStyle = token.fontWeight || "Regular";
        const fontName = await loadFont(requestedFamily, requestedStyle);

        const style = figma.createTextStyle();
        style.name = styleName;
        style.fontName = fontName;
        style.fontSize = token.fontSize;

        if (token.lineHeight && token.lineHeight > 0) {
          style.lineHeight = { value: token.lineHeight, unit: "PIXELS" };
        }

        if (token.letterSpacing && token.letterSpacing !== 0) {
          style.letterSpacing = { value: token.letterSpacing, unit: "PIXELS" };
        }

        existingTextMap.set(styleName, style);
        // Only register for node binding under the original signature if the exact font & style matched!
        if (
          fontName.family.toLowerCase() === requestedFamily.toLowerCase() &&
          fontName.style.toLowerCase() === requestedStyle.toLowerCase()
        ) {
          existingTextBySig.set(sig, style);
          textStylesBySig.set(sig, style);
        }
        textStyleCount++;
        if (debugMode) {
          console.log(`Creating Text Style "${styleName}"... ✓`);
        }
      } catch (err) {
        console.error(`Failed to create text style "${styleName}": ${err}`);
      }
    }
  }

  // ─── Effect Styles (Shadows) ────────────────────────────────
  if (shouldCreateEffects) {
    for (const token of shadowTokens) {
      const styleName = `DesignForge/Shadows/${token.name}`;
      const sig = buildShadowSignature(token.effect);
      const existing = existingEffectMap.get(styleName);

      if (existing) {
        effectStylesBySig.set(sig, existing);
        continue;
      }

      try {
        const style = figma.createEffectStyle();
        style.name = styleName;
        style.effects = [
          {
            type: (token.effect.type || "DROP_SHADOW") as "DROP_SHADOW" | "INNER_SHADOW",
            color: {
              ...hexToFigmaRGB(token.effect.color),
              a: token.effect.opacity ?? 0.25,
            },
            offset: {
              x: token.effect.offsetX || 0,
              y: token.effect.offsetY || 0,
            },
            radius: token.effect.blur || 0,
            spread: token.effect.spread || 0,
            visible: true,
            blendMode: "NORMAL" as BlendMode,
          },
        ];

        existingEffectMap.set(styleName, style);
        effectStylesBySig.set(sig, style);
        effectStyleCount++;
        if (debugMode) {
          console.log(`Creating Effect Style "${styleName}"... ✓`);
        }
      } catch (err) {
        console.error(`Failed to create effect style "${styleName}": ${err}`);
      }
    }
  }

  console.log(
    `[Styles] Created ${paintStyleCount} paint, ${textStyleCount} text, ${effectStyleCount} effect styles`
  );

  return {
    counts: {
      paintStyles: paintStyleCount,
      textStyles: textStyleCount,
      effectStyles: effectStyleCount,
    },
    paintStylesByHex,
    textStylesBySig,
    effectStylesBySig,
  };
}

/**
 * Generate all local styles from design tokens.
 */
export async function generateStyles(
  colorTokens: ColorToken[],
  textStyles: TextStyleToken[],
  shadowTokens: ShadowToken[],
  settings: { createPaintStyles: boolean; createTextStyles: boolean; createEffectStyles?: boolean; debugMode?: boolean }
): Promise<StyleCounts> {
  const res = await generateAndCollectStyles(colorTokens, textStyles, shadowTokens, settings);
  return res.counts;
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getTypographyCategory(token: TextStyleToken): string {
  const n = (token.name || "").toLowerCase();
  if (n.includes("display") || n.includes("hero")) return "Display";
  if (n.includes("heading") || n.includes("title") || /\bh[1-6]\b/.test(n)) return "Heading";
  if (n.includes("body") || n.includes("paragraph") || n.includes("text")) return "Body";
  if (
    n.includes("caption") ||
    n.includes("label") ||
    n.includes("overline") ||
    n.includes("micro") ||
    n.includes("badge")
  ) {
    return "Caption";
  }
  if (token.fontSize >= 32) return "Display";
  if (token.fontSize >= 16) return "Heading";
  if (token.fontSize >= 12) return "Body";
  return "Caption";
}
