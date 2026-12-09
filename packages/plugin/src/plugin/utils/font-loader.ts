/**
 * DesignForge AI — Font Loader
 *
 * Manages loading and caching fonts for the Figma plugin.
 * Maps detected font names to available Figma fonts with fallbacks.
 */

const loadedFonts = new Set<string>();

/**
 * Font weight name to Figma font style mapping.
 */
const WEIGHT_MAP: Record<string, string> = {
  Thin: "Thin",
  ExtraLight: "ExtraLight",
  Light: "Light",
  Regular: "Regular",
  Medium: "Medium",
  SemiBold: "SemiBold",
  Bold: "Bold",
  ExtraBold: "ExtraBold",
  Black: "Black",
};

/**
 * Common Figma font style names for different weights.
 * Some fonts use different naming conventions.
 */
const WEIGHT_ALTERNATIVES: Record<string, string[]> = {
  Thin: ["Thin", "Hairline", "100"],
  ExtraLight: ["ExtraLight", "Extra Light", "UltraLight", "Ultra Light", "200"],
  "Extra Light": ["Extra Light", "ExtraLight", "UltraLight", "200"],
  Light: ["Light", "300"],
  Regular: ["Regular", "Normal", "400", "Book"],
  Medium: ["Medium", "500"],
  SemiBold: ["SemiBold", "Semi Bold", "DemiBold", "Demi Bold", "600"],
  "Semi Bold": ["Semi Bold", "SemiBold", "DemiBold", "Demi Bold", "600"],
  Bold: ["Bold", "700"],
  ExtraBold: ["ExtraBold", "Extra Bold", "UltraBold", "Ultra Bold", "800"],
  "Extra Bold": ["Extra Bold", "ExtraBold", "UltraBold", "800"],
  Black: ["Black", "Heavy", "900"],
};

/**
 * Load a font, with fallback logic.
 * Preserves exact Figma style names like "Semi Bold" or "Bold Italic" first.
 */
export async function loadFont(
  family: string,
  weight: string = "Regular"
): Promise<FontName> {
  const safeFamily = (family && family.trim()) ? family.trim() : "Inter";
  const safeWeight = (weight && weight.trim()) ? weight.trim() : "Regular";
  const style = WEIGHT_MAP[safeWeight] || safeWeight;
  const cacheKey = `${safeFamily}:${style}`;

  // Check cache
  if (loadedFonts.has(cacheKey)) {
    return { family: safeFamily, style };
  }

  // Try exact match
  try {
    await figma.loadFontAsync({ family: safeFamily, style });
    loadedFonts.add(cacheKey);
    return { family: safeFamily, style };
  } catch {
    // Try weight alternatives
    const alternatives = WEIGHT_ALTERNATIVES[safeWeight] || [style];
    for (const altStyle of alternatives) {
      try {
        await figma.loadFontAsync({ family: safeFamily, style: altStyle });
        const altKey = `${safeFamily}:${altStyle}`;
        loadedFonts.add(altKey);
        return { family: safeFamily, style: altStyle };
      } catch {
        continue;
      }
    }

    // Fall back to Inter
    const fallbackFamily = "Inter";
    try {
      await figma.loadFontAsync({ family: fallbackFamily, style });
      const fallbackKey = `${fallbackFamily}:${style}`;
      loadedFonts.add(fallbackKey);
      return { family: fallbackFamily, style };
    } catch {
      // Last resort: Inter Regular
      await figma.loadFontAsync({ family: "Inter", style: "Regular" });
      loadedFonts.add("Inter:Regular");
      return { family: "Inter", style: "Regular" };
    }
  }
}

/**
 * Pre-load a set of commonly used fonts.
 */
export async function preloadCommonFonts(): Promise<void> {
  const commonFonts: FontName[] = [
    { family: "Inter", style: "Regular" },
    { family: "Inter", style: "Medium" },
    { family: "Inter", style: "SemiBold" },
    { family: "Inter", style: "Bold" },
  ];

  for (const font of commonFonts) {
    try {
      await figma.loadFontAsync(font);
      loadedFonts.add(`${font.family}:${font.style}`);
    } catch {
      // Silently skip unavailable fonts
    }
  }
}
