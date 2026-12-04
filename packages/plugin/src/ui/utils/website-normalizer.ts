/**
 * DesignForge AI — Website URL → Figma: Client-Side Normalizer
 *
 * Converts a WebsiteExtractionResult (from the backend Playwright renderer)
 * into a DesignAnalysis object compatible with the existing START_GENERATION
 * pipeline (buildNodeTree in controller.ts).
 *
 * This module is ISOLATED from dom-extractor.ts.
 * It does not share code with the existing HTML/CSS extraction pipeline.
 */

import type { DesignAnalysis, UINode, LayoutDirection, Alignment } from "../../shared/types";

// ─── Shared Type Definitions (mirrors backend WebsiteTypes) ───────────────────
// We intentionally re-define these locally rather than creating a shared package
// dependency, to keep the new feature fully isolated.

interface WNodeBounds { x: number; y: number; width: number; height: number; }
interface WNodeFill { type: string; color?: string; opacity?: number; gradientStops?: any[]; }
interface WNodeStroke { color: string; opacity: number; weight: number; weights?: any; position: string; }
interface WNodeEffect { type: string; color?: string; offsetX?: number; offsetY?: number; blur?: number; spread?: number; opacity?: number; radius?: number; visible: boolean; }
interface WNodeText { content: string; fontFamily: string; fontWeight: string; fontSize: number; lineHeight?: number; letterSpacing: number; textAlign: string; textCase: string; textDecoration: string; color: string; opacity: number; width: number; height: number; }
interface WNodeLayout { display: string; direction: string; flexDirection: string; justifyContent: string; alignItems: string; flexWrap: string; gap: number; rowGap: number; columnGap: number; paddingTop: number; paddingRight: number; paddingBottom: number; paddingLeft: number; marginTop: number; marginRight: number; marginBottom: number; marginLeft: number; flexGrow: number; flexShrink: number; alignSelf: string; gridTemplateColumns?: string; }
interface WNodeStyle { fills: WNodeFill[]; strokes: WNodeStroke[]; effects: WNodeEffect[]; cornerRadius: number | { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number }; opacity: number; clipsContent: boolean; visible: boolean; position: string; zIndex: number; overflow: string; objectFit?: string; transform?: string; }

interface WebsiteNode {
  id: string; type: string; tagName: string; name: string;
  bounds: WNodeBounds; layout: WNodeLayout; style: WNodeStyle;
  text?: WNodeText; imageRef?: string; svgContent?: string;
  isPseudo?: boolean; pseudoType?: string; children: WebsiteNode[];
}

interface WebsiteAsset { id: string; src: string; base64?: string; mimeType?: string; width: number; height: number; bounds: WNodeBounds; }
interface WebsiteFont { family: string; weight: string; style: string; }

export interface WebsiteExtractionResult {
  url: string; title: string; viewport: { width: number; height: number };
  pageWidth: number; pageHeight: number;
  rootNode: WebsiteNode; assets: WebsiteAsset[]; fonts: WebsiteFont[];
  extractedAt: number;
}

export interface WebsiteNormalizationOptions {
  createAutoLayout: boolean;
  importImages: boolean;
  preserveShadows: boolean;
  preserveBorders: boolean;
}

// ─── Alignment Mapping ────────────────────────────────────────────────────────

function mapAlignment(jc: string, ai: string): Alignment {
  if (ai === "center" && jc === "center") return "CENTER";
  if (ai === "center" && jc === "flex-end") return "CENTER_RIGHT";
  if (ai === "center") return "CENTER_LEFT";
  if (ai === "flex-end" && jc === "center") return "BOTTOM_CENTER";
  if (ai === "flex-end" && jc === "flex-end") return "BOTTOM_RIGHT";
  if (ai === "flex-end") return "BOTTOM_LEFT";
  if (jc === "center") return "TOP_CENTER";
  if (jc === "flex-end") return "TOP_RIGHT";
  return "TOP_LEFT";
}

function clampNum(v: any, min: number, max: number, fallback = 0): number {
  const n = typeof v === "number" ? v : parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function countGridColumns(colsStr?: string): number {
  const cols = (colsStr || "").trim();
  if (!cols || cols === "none") return 0;
  // Match repeat(N, ...)
  const repMatch = cols.match(/^repeat\(\s*(\d+)\s*,/i);
  if (repMatch) return Math.max(1, parseInt(repMatch[1], 10));
  // Split top-level spaces ignoring spaces inside parentheses like minmax(0px, 1fr)
  let count = 0;
  let depth = 0;
  let inToken = false;
  for (let i = 0; i < cols.length; i++) {
    const ch = cols[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && /\s/.test(ch)) {
      inToken = false;
    } else if (!inToken) {
      inToken = true;
      count++;
    }
  }
  return count;
}

function createSpacerNode(axis: "VERTICAL" | "HORIZONTAL", size: number, xPos = 0, yPos = 0, grow = 0): UINode {
  const w = axis === "VERTICAL" ? 1 : Math.max(1, Math.round(size));
  const h = axis === "VERTICAL" ? Math.max(1, Math.round(size)) : 1;
  return {
    type: "FRAME",
    name: "Spacer",
    role: "div",
    bounds: { x: Math.round(xPos), y: Math.round(yPos), width: w, height: h },
    layout: {
      direction: "NONE",
      primaryAxisSizing: "FIXED",
      counterAxisSizing: "FIXED",
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      itemSpacing: 0,
      alignment: "TOP_LEFT",
      isWebsiteNode: true,
    } as any,
    childLayout: {
      layoutAlign: axis === "VERTICAL" ? "STRETCH" : "INHERIT",
      layoutGrow: grow,
    },
    constraints: { horizontal: "LEFT", vertical: "TOP" },
    style: {
      fills: [],
      strokes: [],
      effects: [],
      cornerRadius: 0,
      opacity: 1,
      clipsContent: false,
      visible: true,
      position: "static",
      zIndex: 0,
    } as any,
    children: [],
  } as any;
}

// ─── Counter for asset IDs ────────────────────────────────────────────────────
let assetCounter = 0;

// ─── Main Conversion ──────────────────────────────────────────────────────────

/**
 * Converts a WebsiteExtractionResult into a DesignAnalysis suitable for
 * the existing START_GENERATION → buildNodeTree pipeline.
 */
export function normalizeWebsiteToDesignAnalysis(
  result: WebsiteExtractionResult,
  options: WebsiteNormalizationOptions
): DesignAnalysis {
  console.log(`[WebsiteToFigma] Normalizing design tree...`);
  assetCounter = 0;

  const assets: any[] = [];
  const rootUINode = convertNode(result.rootNode, null, options, assets, result.assets || [], 0);

  console.log(`[WebsiteToFigma] Auto Layout frames: ${countAutoLayout(rootUINode)}`);
  console.log(`[WebsiteToFigma] Absolute positioned nodes: ${countAbsolute(rootUINode)}`);
  console.log(`[WebsiteToFigma] Text nodes: ${countByType(rootUINode, "TEXT")}`);
  console.log(`[WebsiteToFigma] Images: ${assets.length}`);
  console.log(`[WebsiteToFigma] Conversion complete`);

  // Build a minimal DesignAnalysis matching the existing schema
  const analysis: DesignAnalysis = {
    rootFrame: rootUINode,
    assets,
    components: [],
    colorTokens: [],
    textStyles: [],
    shadowTokens: [],
    metadata: {
      pageName: result.title || "Website Import",
      deviceType: result.viewport.width >= 1024 ? "desktop" : result.viewport.width >= 768 ? "tablet" : "mobile",
      timestamp: result.extractedAt,
      isWebsite: true,
    },
  } as any;

  return analysis;
}

// ─── Node Converter ───────────────────────────────────────────────────────────

function convertNode(
  node: WebsiteNode,
  parentNode: WebsiteNode | null,
  options: WebsiteNormalizationOptions,
  assets: any[],
  resultAssets: any[],
  depth: number
): UINode {
  const rawBounds = node.bounds || { x: 0, y: 0, width: 100, height: 100 };
  const x = Number.isFinite(rawBounds.x) ? Math.round(rawBounds.x) : 0;
  const y = Number.isFinite(rawBounds.y) ? Math.round(rawBounds.y) : 0;
  const width = clampNum(rawBounds.width, 1, 16000, 1);
  const height = clampNum(rawBounds.height, 1, 30000, 1);

  // ─── Filter out invisible stubs / tracking anchors ──────────────────
  const isOffscreenSrOnly = (rawBounds.x < 0 && rawBounds.y < 0 && rawBounds.width <= 10) ||
    (rawBounds.width <= 1 && rawBounds.height <= 1);
  const isZeroSize = rawBounds.width <= 0 || rawBounds.height <= 0;
  const isTrackingStub = (node.name || "").includes("hs-web-interactives") || (node.name || "").includes("didomi");
  if ((isOffscreenSrOnly || isZeroSize || isTrackingStub) && (!node.children || node.children.length === 0) && node.tagName !== "body" && node.tagName !== "html") {
    return null as any;
  }

  // ─── Type ──────────────────────────────────────────────────
  let type: UINode["type"] = "FRAME";
  if (node.type === "TEXT") type = "TEXT";
  if (node.type === "IMAGE") type = "IMAGE";
  if (node.type === "VECTOR") type = "VECTOR";

  // ─── Fills ─────────────────────────────────────────────────
  const fills: any[] = options.importImages
    ? node.style.fills.map(mapFill).filter(Boolean)
    : node.style.fills.filter(f => f.type !== "GRADIENT_LINEAR" && f.type !== "GRADIENT_RADIAL").map(mapFill).filter(Boolean);

  // ─── Strokes ────────────────────────────────────────────────
  const strokes: any[] = options.preserveBorders
    ? node.style.strokes.map(mapStroke).filter(Boolean)
    : [];

  // ─── Effects ────────────────────────────────────────────────
  const effects: any[] = options.preserveShadows
    ? node.style.effects.map(mapEffect).filter(Boolean)
    : node.style.effects.filter(e => e.type === "LAYER_BLUR" || e.type === "BACKGROUND_BLUR").map(mapEffect).filter(Boolean);

  // ─── Corner Radius ──────────────────────────────────────────
  let cornerRadius: any = 0;
  if (typeof node.style.cornerRadius === "number") {
    cornerRadius = clampNum(node.style.cornerRadius, 0, 9999, 0);
  } else if (node.style.cornerRadius && typeof node.style.cornerRadius === "object") {
    const cr = node.style.cornerRadius as any;
    cornerRadius = {
      topLeft: clampNum(cr.topLeft, 0, 9999, 0),
      topRight: clampNum(cr.topRight, 0, 9999, 0),
      bottomRight: clampNum(cr.bottomRight, 0, 9999, 0),
      bottomLeft: clampNum(cr.bottomLeft, 0, 9999, 0),
    };
  }

  // ─── Layout ─────────────────────────────────────────────────
  const l = node.layout;
  const isFlex = l.display === "flex" || l.display === "inline-flex";
  const isGrid = l.display === "grid" || l.display === "inline-grid";
  const tagLower = (node.tagName || "").toLowerCase();

  let direction: LayoutDirection = "NONE";
  let itemSpacing = 0;
  let alignment: Alignment = "TOP_LEFT";

  let forcedMultiRowWrap = false;
  let effectiveJc = l.justifyContent;

  if (tagLower === "body" || tagLower === "html" || tagLower === "main") {
    // Root block containers in HTML flow are strictly VERTICAL
    if (!isFlex || (l.flexDirection || "").includes("column")) {
      direction = "VERTICAL";
    }
  } else if (options.createAutoLayout) {
    // Only disable Auto Layout for truly mixed multi-line inline prose runs (<p>/<li>/etc with wrapping inline spans)
    const isProseTag = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "li"].includes(tagLower);
    const hasOnlyInlinePhrasing =
      node.children &&
      node.children.length >= 2 &&
      node.children.every((c) => {
        const ct = (c.tagName || "").toLowerCase();
        return ct === "#text" || ct === "span" || ct === "strong" || ct === "em" || ct === "b" || ct === "i" || ct === "a";
      });

    // Collapsed/hidden accordion or zero-height elements should not be Auto Layout
    const isCollapsedStub = height <= 4 && (node.style.clipsContent || (node.style.overflow || "").includes("hidden"));

    // Inspect ONLY in-flow children when analyzing grid/flex layout
    const flowRawChildren = (node.children || []).filter(
      (c) => c?.style?.position !== "absolute" && c?.style?.position !== "fixed"
    );

    // Inline multi-row grid detection: if block container arranges multiple rows of side-by-side cards, wrap horizontally instead of dropping to NONE
    let isMultiColumn = false;
    if (!isFlex && !isGrid && flowRawChildren.length >= 3) {
      const r0 = flowRawChildren[0];
      const r1 = flowRawChildren[1];
      const firstRowHorizontal =
        r0 && r1 && (r1.bounds.x >= r0.bounds.x + r0.bounds.width - 6) && Math.abs(r1.bounds.y - r0.bounds.y) < Math.max(r0.bounds.height, r1.bounds.height) * 0.7;
      if (firstRowHorizontal) {
        const yBuckets = new Set<number>();
        for (const c of flowRawChildren) yBuckets.add(Math.round((c.bounds?.y || 0) / 25) * 25);
        if (yBuckets.size >= 2) {
          isMultiColumn = true;
        }
      }
    }

    // Carousel / slider track detection (e.g. slick, swiper, negative-offset marquee sliders)
    const nameLower = (node.name || "").toLowerCase();
    const isCarouselOrSlider =
      nameLower.includes("slider") ||
      nameLower.includes("carousel") ||
      nameLower.includes("slick") ||
      nameLower.includes("swiper") ||
      nameLower.includes("splide") ||
      nameLower.includes("marquee");

    const hasInlineWrapProse =
      isProseTag &&
      hasOnlyInlinePhrasing &&
      !isFlex &&
      flowRawChildren.some((c, idx) => idx > 0 && c.bounds.y > (flowRawChildren[idx - 1]?.bounds.y || 0) + 6 && c.bounds.x < (flowRawChildren[idx - 1]?.bounds.x || 0));

    if (isCollapsedStub || isCarouselOrSlider || hasInlineWrapProse) {
      direction = "NONE";
    } else if (isMultiColumn) {
      direction = "HORIZONTAL";
      forcedMultiRowWrap = true;
    } else if (isGrid) {
      // Determine CSS Grid direction by analyzing columns and in-flow child positions
      const numCols = countGridColumns(l.gridTemplateColumns);
      let isVisuallyVertical = numCols === 1;

      if (flowRawChildren.length >= 2) {
        const c0 = flowRawChildren[0];
        const c1 = flowRawChildren[1];
        if (c0 && c1) {
          const dx = Math.abs(c1.bounds.x - c0.bounds.x);
          const dy = Math.abs(c1.bounds.y - c0.bounds.y);
          if (dy > 15 && dx < 25) {
            isVisuallyVertical = true;
          } else if (dx > 15 && dy < 25) {
            isVisuallyVertical = false;
          }
        }
      }

      direction = isVisuallyVertical ? "VERTICAL" : "HORIZONTAL";
      itemSpacing = direction === "HORIZONTAL" ? clampNum(l.columnGap || l.gap, 0, 1000, 0) : clampNum(l.rowGap || l.gap, 0, 1000, 0);
      alignment = mapAlignment(l.justifyContent || "flex-start", l.alignItems || "flex-start");
    } else if (isFlex) {
      if ((l.flexDirection || "").includes("column")) {
        direction = "VERTICAL";
      } else if ((l.flexDirection || "").includes("row")) {
        direction = "HORIZONTAL";
      } else if (flowRawChildren.length >= 2) {
        const c0 = flowRawChildren[0];
        const c1 = flowRawChildren[1];
        if (c0 && c1 && Math.abs(c1.bounds.y - c0.bounds.y) > 15 && Math.abs(c1.bounds.x - c0.bounds.x) < 25) {
          direction = "VERTICAL";
        } else {
          direction = "HORIZONTAL";
        }
      } else {
        direction = "HORIZONTAL";
      }
      itemSpacing = direction === "HORIZONTAL" ? clampNum(l.columnGap || l.gap, 0, 1000, 0) : clampNum(l.rowGap || l.gap, 0, 1000, 0);
      alignment = mapAlignment(l.justifyContent || "flex-start", l.alignItems || "flex-start");
    } else if (l.direction !== "NONE") {
      direction = l.direction as LayoutDirection;
    } else if (type === "FRAME" && node.children && node.children.length > 0) {
      // Ensure non-empty container frames get Auto Layout so no normal frames sit mid-tree breaking structure
      direction =
        l.display === "inline" || l.display === "inline-block" || tagLower === "a" || tagLower === "button" || tagLower === "label"
          ? "HORIZONTAL"
          : "VERTICAL";
    }
  }

  // ─── Image Ref ──────────────────────────────────────────────
  let imageRef: string | undefined = undefined;
  if ((type === "IMAGE" || node.imageRef) && node.imageRef && options.importImages) {
    const assetId = `website_asset_${++assetCounter}`;
    imageRef = assetId;
    const matched = resultAssets.find((a: any) => a.src === node.imageRef || a.id === node.imageRef);
    assets.push({
      id: assetId,
      src: node.imageRef,
      bounds: { x, y, width, height },
      base64: matched?.base64,
      isSvg: matched?.isSvg,
      svgText: matched?.svgText,
    });
    if (node.imageRef.toLowerCase().includes(".svg") || node.imageRef.startsWith("data:image/svg+xml") || matched?.isSvg) {
      type = "VECTOR";
      if (matched?.svgText && !node.svgContent) {
        node.svgContent = matched.svgText;
      }
    }
  }

  // ─── Text ───────────────────────────────────────────────────
  let text: any = undefined;
  if (type === "TEXT" && node.text) {
    const t = node.text;
    const safeFontSize = Math.max(4, Math.min(400, Number(t.fontSize) || 14));
    text = {
      content: t.content || "",
      fontFamily: t.fontFamily || "Inter",
      fontWeight: t.fontWeight || "Regular",
      fontSize: safeFontSize,
      lineHeight: t.lineHeight,
      letterSpacing: Number(t.letterSpacing) || 0,
      textAlign: (t.textAlign || "LEFT") as any,
      textCase: (t.textCase || "ORIGINAL") as any,
      textDecoration: (t.textDecoration || "NONE") as any,
      color: t.color || "#000000",
      opacity: t.opacity ?? 1.0,
      width,
      height,
    };
  }

  // ─── Layout Align & Sizing ──────────────────────────────────
  let layoutAlign = "INHERIT";
  let layoutGrow = l.flexGrow || 0;
  let primaryAxisSizing: "FIXED" | "AUTO" = "FIXED";
  let counterAxisSizing: "FIXED" | "AUTO" = "FIXED";

  // Multi-row grid & flex wrap detection computed upfront using flow children
  const flowInputChildren = (node.children || []).filter(
    (c) => c?.style?.position !== "absolute" && c?.style?.position !== "fixed"
  );
  const colsCount = countGridColumns(l.gridTemplateColumns);
  const numFlowChildren = flowInputChildren.length;
  const isMultiRowGrid = isGrid && colsCount > 1 && numFlowChildren > colsCount;
  let doesFlexActuallyWrap = false;
  if (l.flexWrap === "wrap" && direction === "HORIZONTAL" && flowInputChildren.length >= 2) {
    for (let i = 1; i < flowInputChildren.length; i++) {
      const prev = flowInputChildren[i - 1];
      const curr = flowInputChildren[i];
      if (curr?.bounds && prev?.bounds && curr.bounds.y > prev.bounds.y + 15 && curr.bounds.x < prev.bounds.x) {
        doesFlexActuallyWrap = true;
        break;
      }
    }
  }
  const shouldWrap = (doesFlexActuallyWrap || isMultiRowGrid || forcedMultiRowWrap) && direction === "HORIZONTAL";

  if (options.createAutoLayout && direction !== "NONE") {
    if (depth === 0) {
      primaryAxisSizing = "FIXED";
      counterAxisSizing = "FIXED";
    } else if (direction === "VERTICAL") {
      const jcLower = (l.justifyContent || "").toLowerCase();
      const needsFixedHeight =
        jcLower === "center" ||
        jcLower === "flex-end" ||
        jcLower === "end" ||
        jcLower.includes("space-");
      primaryAxisSizing = needsFixedHeight ? "FIXED" : "AUTO";
      counterAxisSizing =
        l.alignSelf === "stretch" ||
          parentNode?.layout?.direction === "HORIZONTAL" ||
          width >= 160 ||
          (parentNode && Math.abs(width - parentNode.bounds.width) < 24)
          ? "FIXED"
          : "AUTO";
    } else {
      // Horizontal containers: keep FIXED width for navbars (space-between/center), grids, wrapped rows, or full-width bands
      const jc = (l.justifyContent || "").toLowerCase();
      const needsFixedWidth =
        layoutGrow > 0 ||
        isGrid ||
        shouldWrap ||
        jc.includes("space-") ||
        jc === "center" ||
        l.alignSelf === "stretch" ||
        width >= 300 ||
        (parentNode !== null && Math.abs(width - (parentNode.bounds?.width || 0)) < 32);
      primaryAxisSizing = needsFixedWidth ? "FIXED" : "AUTO";
      // Keep FIXED height when CSS height/min-height is taller than children + padding (e.g. h-20 centered navbars)
      const flowHList = flowInputChildren.map((c) => c.bounds?.height || 0);
      const maxChildH = flowHList.length > 0 ? Math.max(...flowHList) : 0;
      const explicitHorizHeight = !shouldWrap && height > maxChildH + (l.paddingTop || 0) + (l.paddingBottom || 0) + 6;
      counterAxisSizing = explicitHorizHeight ? "FIXED" : "AUTO";
    }
  }

  if (options.createAutoLayout && parentNode) {
    const parentDir = parentNode.layout?.direction;
    const isParentFlexOrGrid = parentNode.layout?.display === "flex" ||
      parentNode.layout?.display === "inline-flex" ||
      parentNode.layout?.display === "grid" ||
      parentNode.layout?.display === "inline-grid";

    if (parentDir === "VERTICAL") {
      const parentInnerW = Math.max(
        1,
        (parentNode.bounds?.width || width) - (parentNode.layout?.paddingLeft || 0) - (parentNode.layout?.paddingRight || 0)
      );
      const isCompactControl = tagLower === "button" || tagLower === "a" || type === "IMAGE" || type === "VECTOR";
      const fillsParentWidth = width >= parentInnerW - 28;
      if (!isCompactControl && (l.alignSelf === "stretch" && fillsParentWidth || fillsParentWidth)) {
        layoutAlign = "STRETCH";
      }
    } else if (parentDir === "HORIZONTAL") {
      if (l.alignSelf === "stretch") {
        layoutAlign = "STRETCH";
      }
      const parentFlowChildren = (parentNode.children || []).filter(
        (c) => c?.style?.position !== "absolute" && c?.style?.position !== "fixed"
      );
      const siblingsCount = parentFlowChildren.length || 1;
      const parentJc = (parentNode.layout?.justifyContent || "").toLowerCase();

      // Check if parent actually wrapped across multiple rows in the browser
      let isParentActuallyWrapping = false;
      if (parentNode.layout?.display === "grid" || parentNode.layout?.display === "inline-grid") {
        const pCols = countGridColumns(parentNode.layout?.gridTemplateColumns);
        isParentActuallyWrapping = pCols > 1 && parentFlowChildren.length > pCols;
      } else if (parentNode.layout?.flexWrap === "wrap" && parentFlowChildren.length >= 2) {
        for (let i = 1; i < parentFlowChildren.length; i++) {
          const prev = parentFlowChildren[i - 1];
          const curr = parentFlowChildren[i];
          if (curr?.bounds && prev?.bounds && curr.bounds.y > prev.bounds.y + 15 && curr.bounds.x < prev.bounds.x) {
            isParentActuallyWrapping = true;
            break;
          }
        }
      }

      // Only expand siblings cleanly if flex-grow > 0 or single-row equal grid (never distort space-between navbars!)
      if (siblingsCount >= 2 && isParentFlexOrGrid && !isParentActuallyWrapping && !parentJc.includes("space-") && parentJc !== "center") {
        const nodeNameLower = (node.name || "").toLowerCase();
        const isSmallOrIcon = (width <= 80 && height <= 80) || nodeNameLower.includes("icon");
        if (layoutGrow === 0 && !isSmallOrIcon && ((l.flexGrow || 0) > 0 || (parentNode.layout?.display === "grid" && width > 150))) {
          layoutGrow = 1;
        }
      }
    }
  }

  // ─── Children ───────────────────────────────────────────────
  let children: UINode[] = node.children
    .map((child) => convertNode(child, node, options, assets, resultAssets, depth + 1))
    .filter(Boolean) as UINode[];

  // ─── Preserve CSS Margin Spacing & Padding in Auto Layout Mode ──────
  let padTop = clampNum(l.paddingTop, 0, 1000, 0);
  let padRight = clampNum(l.paddingRight, 0, 1000, 0);
  let padBottom = clampNum(l.paddingBottom, 0, 1000, 0);
  let padLeft = clampNum(l.paddingLeft, 0, 1000, 0);
  let counterAxisSpacing = clampNum(l.rowGap || l.gap, 0, 1000, 0);
  let counterAlignCenter = false;
  let hasExplicitVerticalHeight = false;

  if (options.createAutoLayout && direction !== "NONE") {
    // 1. Handle overlapping background/overlay layers inside an Auto Layout container by marking the earlier/backdrop layer ABSOLUTE
    const preFlow = children.filter(
      (c) => (c.style as any)?.position !== "absolute" && (c.style as any)?.position !== "fixed"
    );
    if (preFlow.length >= 2) {
      for (let i = 0; i < preFlow.length - 1; i++) {
        const a = preFlow[i];
        const b = preFlow[i + 1];
        if (!a || !b) continue;
        const ix1 = Math.max(a.bounds.x, b.bounds.x);
        const iy1 = Math.max(a.bounds.y, b.bounds.y);
        const ix2 = Math.min(a.bounds.x + a.bounds.width, b.bounds.x + b.bounds.width);
        const iy2 = Math.min(a.bounds.y + a.bounds.height, b.bounds.y + b.bounds.height);
        if (ix2 > ix1 && iy2 > iy1) {
          const interArea = (ix2 - ix1) * (iy2 - iy1);
          const minArea = Math.max(1, Math.min(a.bounds.width * a.bounds.height, b.bounds.width * b.bounds.height));
          if (interArea / minArea >= 0.45) {
            // Keep larger or text-bearing content in flow; mark backdrop/decoration layer ABSOLUTE
            const aIsBackdrop = a.type === "IMAGE" || a.type === "VECTOR" || a.bounds.width * a.bounds.height >= b.bounds.width * b.bounds.height * 1.1;
            const targetAbs = aIsBackdrop ? a : b;
            (targetAbs.style as any).position = "absolute";
          }
        }
      }
    }

    // 2. Group mixed side-by-side inline rows inside VERTICAL non-flex/non-grid containers so buttons/badges don't stack vertically
    if (direction === "VERTICAL" && !shouldWrap && !isFlex && !isGrid) {
      const groupedChildren: UINode[] = [];
      let idx = 0;
      while (idx < children.length) {
        const curr = children[idx]!;
        const currAbs = (curr.style as any)?.position === "absolute" || (curr.style as any)?.position === "fixed";
        if (currAbs) {
          groupedChildren.push(curr);
          idx++;
          continue;
        }
        const rowRun: UINode[] = [curr];
        let j = idx + 1;
        while (j < children.length) {
          const nxt = children[j]!;
          const nxtAbs = (nxt.style as any)?.position === "absolute" || (nxt.style as any)?.position === "fixed";
          if (nxtAbs) break;
          const prevInRow = rowRun[rowRun.length - 1]!;
          const overlapY =
            Math.min(prevInRow.bounds.y + prevInRow.bounds.height, nxt.bounds.y + nxt.bounds.height) -
            Math.max(prevInRow.bounds.y, nxt.bounds.y);
          const minH = Math.max(1, Math.min(prevInRow.bounds.height, nxt.bounds.height));
          const sideBySide = nxt.bounds.x >= prevInRow.bounds.x + prevInRow.bounds.width - 6;
          if (overlapY >= minH * 0.35 && sideBySide) {
            rowRun.push(nxt);
            j++;
          } else {
            break;
          }
        }
        if (rowRun.length >= 2 && rowRun.length < children.length) {
          const minX = Math.min(...rowRun.map((r) => r.bounds.x));
          const minY = Math.min(...rowRun.map((r) => r.bounds.y));
          const maxR = Math.max(...rowRun.map((r) => r.bounds.x + r.bounds.width));
          const maxB = Math.max(...rowRun.map((r) => r.bounds.y + r.bounds.height));
          const rowGaps: number[] = [];
          for (let k = 0; k < rowRun.length - 1; k++) {
            rowGaps.push(Math.max(0, Math.round(rowRun[k + 1]!.bounds.x - (rowRun[k]!.bounds.x + rowRun[k]!.bounds.width))));
          }
          const avgRowGap = rowGaps.length > 0 ? Math.round(rowGaps.reduce((s, v) => s + v, 0) / rowGaps.length) : 8;
          groupedChildren.push({
            type: "FRAME",
            name: "Row",
            role: "div",
            bounds: { x: minX, y: minY, width: Math.max(1, maxR - minX), height: Math.max(1, maxB - minY) },
            layout: {
              direction: "HORIZONTAL",
              primaryAxisSizing: "AUTO",
              counterAxisSizing: "AUTO",
              paddingTop: 0,
              paddingRight: 0,
              paddingBottom: 0,
              paddingLeft: 0,
              itemSpacing: clampNum(avgRowGap, 0, 500, 0),
              counterAxisSpacing: 0,
              alignment: "CENTER_LEFT",
              wrap: false,
              justifyContent: "flex-start",
              alignItems: "center",
              isWebsiteNode: true,
            } as any,
            childLayout: { layoutAlign: "INHERIT", layoutGrow: 0 },
            constraints: { horizontal: "LEFT", vertical: "TOP" },
            style: { fills: [], strokes: [], effects: [], cornerRadius: 0, opacity: 1, clipsContent: false, visible: true, position: "static", zIndex: 0 } as any,
            children: rowRun,
          } as any);
          idx = j;
        } else {
          groupedChildren.push(curr);
          idx++;
        }
      }
      children = groupedChildren;
    }

    const flowChildren = children.filter(
      (c) => (c.style as any)?.position !== "absolute" && (c.style as any)?.position !== "fixed"
    );
    const jc = (l.justifyContent || "").toLowerCase();
    const isMainAxisCenteredOrSpaced =
      jc === "center" || jc === "flex-end" || jc === "end" || jc.includes("space-");

    if (flowChildren.length > 0 && !shouldWrap) {
      const firstChild = flowChildren[0];
      const lastC = flowChildren[flowChildren.length - 1];
      if (direction === "VERTICAL" && firstChild && lastC) {
        if (!isMainAxisCenteredOrSpaced) {
          const firstY = Math.max(0, Math.round(firstChild.bounds.y));
          if (firstY > padTop && firstY <= 200) {
            padTop = firstY;
          }
          const tailGap = Math.max(0, Math.round(height - (lastC.bounds.y + lastC.bounds.height)));
          if (tagLower !== "body" && tagLower !== "html" && tailGap > padBottom && tailGap <= 200) {
            padBottom = tailGap;
          }
        }
        hasExplicitVerticalHeight =
          primaryAxisSizing === "AUTO" &&
          height >= 160 &&
          height > lastC.bounds.y + lastC.bounds.height + padBottom + 12;
        // Check if narrower children are horizontally centered inside this VERTICAL frame (mx-auto / text-center wrapper)
        const narrowerFlow = flowChildren.filter((c) => c.bounds.width < width - 24);
        const areNarrowerCentered =
          narrowerFlow.length > 0 &&
          narrowerFlow.every((c) => Math.abs((c.bounds.x + c.bounds.width / 2) - width / 2) <= 18);

        if (areNarrowerCentered) {
          counterAlignCenter = true;
          alignment = jc === "center" ? "CENTER" : "TOP_CENTER";
        } else if (alignment === "TOP_LEFT" || alignment === "CENTER_LEFT" || alignment === "BOTTOM_LEFT") {
          const minX = Math.max(0, Math.round(Math.min(...flowChildren.map((c) => c.bounds.x))));
          const minRight = Math.max(0, Math.round(Math.min(...flowChildren.map((c) => width - (c.bounds.x + c.bounds.width)))));
          if (minX > padLeft + 4 && minX <= 400) {
            padLeft = minX;
          }
          if (Math.abs(minX - minRight) <= 16 && minRight > padRight + 4 && minRight <= 400) {
            padRight = minRight;
          }
        }
      } else if (direction === "HORIZONTAL" && firstChild) {
        const firstX = Math.max(0, Math.round(firstChild.bounds.x));
        if (!isMainAxisCenteredOrSpaced && firstX > padLeft && firstX <= 240) {
          padLeft = firstX;
        }
      }

      // Measure actual rendered gaps between consecutive flow siblings (captures CSS margin-bottom / ml-auto / mt-auto)
      if (flowChildren.length >= 2) {
        const measuredGaps: number[] = [];
        for (let i = 0; i < flowChildren.length - 1; i++) {
          const a = flowChildren[i];
          const b = flowChildren[i + 1];
          if (!a || !b) continue;
          const g =
            direction === "VERTICAL"
              ? Math.round(b.bounds.y - (a.bounds.y + a.bounds.height))
              : Math.round(b.bounds.x - (a.bounds.x + a.bounds.width));
          measuredGaps.push(Math.max(0, g));
        }

        const positiveValid = measuredGaps.filter((g) => g >= 0 && g <= 1200);
        if (positiveValid.length === measuredGaps.length && measuredGaps.length > 0 && !jc.includes("space-")) {
          const minG = Math.min(...measuredGaps);
          const maxG = Math.max(...measuredGaps);
          const avgG = Math.round(measuredGaps.reduce((s, g) => s + g, 0) / measuredGaps.length);

          if (direction === "HORIZONTAL" && flowChildren.length === 2 && (measuredGaps[0] ?? 0) >= 60 && itemSpacing === 0) {
            // Classic 2-group flex bar pushed apart via margin-left: auto
            effectiveJc = "space-between";
            primaryAxisSizing = "FIXED";
          } else if (maxG - minG <= 10) {
            if (itemSpacing === 0) itemSpacing = avgG;
          } else if (flowChildren.length <= 16) {
            // Uneven gaps (e.g. mixed vertical margins or navbar with ml-auto): insert coordinate-accurate Spacer nodes
            const canUseMin = minG >= 4 && measuredGaps.every((g) => g === minG || g >= 2 * minG + 2);
            itemSpacing = canUseMin ? minG : 0;
            const rebuilt: UINode[] = [];
            let flowIdx = 0;
            for (let cIdx = 0; cIdx < children.length; cIdx++) {
              const ch = children[cIdx];
              if (!ch) continue;
              rebuilt.push(ch);
              const isAbs = (ch.style as any)?.position === "absolute" || (ch.style as any)?.position === "fixed";
              if (!isAbs) {
                if (flowIdx < measuredGaps.length) {
                  const g = measuredGaps[flowIdx] ?? 0;
                  const spacerSize = itemSpacing === 0 ? g : g - 2 * itemSpacing;
                  if (spacerSize >= 2 && (itemSpacing === 0 ? g > 0 : g > itemSpacing)) {
                    const growSpacer = direction === "HORIZONTAL" && g >= 80 && primaryAxisSizing === "FIXED" ? 1 : 0;
                    rebuilt.push(
                      direction === "VERTICAL"
                        ? createSpacerNode("VERTICAL", spacerSize, ch.bounds.x, ch.bounds.y + ch.bounds.height, 0)
                        : createSpacerNode("HORIZONTAL", spacerSize, ch.bounds.x + ch.bounds.width, ch.bounds.y, growSpacer)
                    );
                  }
                }
                flowIdx++;
              }
            }
            children = rebuilt;
          } else if (itemSpacing === 0) {
            itemSpacing = avgG;
          }
        }
      }
    } else if (shouldWrap && flowChildren.length >= 2) {
      // Measure actual column/row gaps on wrapped rows/grids if CSS omitted explicit rowGap/columnGap
      const firstWrapChild = flowChildren[0];
      const firstRowY = firstWrapChild ? firstWrapChild.bounds.y : 0;
      const sameRow = flowChildren.filter((c) => Math.abs(c.bounds.y - firstRowY) < 16);
      const r0 = sameRow[0];
      const r1 = sameRow[1];
      if (itemSpacing === 0 && r0 && r1) {
        const colG = Math.max(0, Math.round(r1.bounds.x - (r0.bounds.x + r0.bounds.width)));
        if (colG <= 300) itemSpacing = colG;
      }
      if (counterAxisSpacing === 0) {
        const firstRowBottom = Math.max(...sameRow.map((c) => c.bounds.y + c.bounds.height));
        const nextRowItem = flowChildren.find((c) => c.bounds.y >= firstRowBottom - 2);
        if (nextRowItem) {
          const rGap = Math.max(0, Math.round(nextRowItem.bounds.y - firstRowBottom));
          if (rGap <= 300) counterAxisSpacing = rGap;
        }
      }
      // Prevent 1..4px Chrome subpixel rounding overflow from forcing the last card onto a new row in Figma WRAP
      const innerW = width - padLeft - padRight;
      if (sameRow.length >= 2 && innerW > 0) {
        const totalRowW =
          sameRow.reduce((sum, c) => sum + c.bounds.width, 0) + Math.max(0, sameRow.length - 1) * itemSpacing;
        const overflow = totalRowW - innerW;
        if (overflow > 0 && overflow <= sameRow.length + 4) {
          itemSpacing = Math.max(0, itemSpacing - Math.ceil(overflow / Math.max(1, sameRow.length - 1)));
        }
      }
    }
  }

  // ─── Assemble UINode ─────────────────────────────────────────
  const uiNode: UINode = {
    type,
    name: node.name || node.tagName || "Layer",
    role: node.tagName || "div",
    bounds: { x, y, width, height },
    layout: {
      direction,
      primaryAxisSizing,
      counterAxisSizing,
      paddingTop: padTop,
      paddingRight: padRight,
      paddingBottom: padBottom,
      paddingLeft: padLeft,
      itemSpacing: clampNum(itemSpacing, 0, 1000, 0),
      counterAxisSpacing,
      alignment,
      wrap: shouldWrap,
      justifyContent: effectiveJc,
      alignItems: counterAlignCenter ? "center" : l.alignItems,
      marginTop: clampNum(l.marginTop, 0, 1000, 0),
      marginRight: clampNum(l.marginRight, 0, 1000, 0),
      marginBottom: clampNum(l.marginBottom, 0, 1000, 0),
      marginLeft: clampNum(l.marginLeft, 0, 1000, 0),
      gridTemplateColumns: l.gridTemplateColumns,
      isWebsiteNode: true,
      hasExplicitVerticalHeight,
    } as any,
    childLayout: {
      layoutAlign,
      layoutGrow,
    },
    constraints: { horizontal: "LEFT", vertical: "TOP" },
    style: {
      fills,
      strokes,
      effects,
      cornerRadius,
      opacity: node.style.opacity ?? 1.0,
      clipsContent: Boolean(node.style.clipsContent || (node.style.overflow || "").includes("hidden") || (node.style.overflow || "").includes("clip")),
      visible: node.style.visible !== false && !(height <= 4 && (node.style.clipsContent || (node.style.overflow || "").includes("hidden"))),
      position: node.style.position || "static",
      zIndex: node.style.zIndex || 0,
      textAlign: (node.style as any).textAlign,
    } as any,
    text,
    imageRef,
    svgContent: node.svgContent,
    children,
  } as any;

  return uiNode;
}

// ─── Fill Mapper ─────────────────────────────────────────────────────────────

function mapFill(fill: WNodeFill): any {
  if (!fill) return null;
  if (fill.type === "SOLID") {
    return { type: "SOLID", color: fill.color || "#000000", opacity: fill.opacity ?? 1.0 };
  }
  if (fill.type === "GRADIENT_LINEAR" || fill.type === "GRADIENT_RADIAL") {
    if (!fill.gradientStops || fill.gradientStops.length < 2) return null;
    return { type: fill.type, gradientStops: fill.gradientStops };
  }
  return null;
}

// ─── Stroke Mapper ────────────────────────────────────────────────────────────

function mapStroke(stroke: WNodeStroke): any {
  if (!stroke) return null;
  return {
    color: stroke.color || "#000000",
    weight: stroke.weight || 1,
    opacity: stroke.opacity ?? 1.0,
    position: stroke.position || "INSIDE",
    weights: stroke.weights,
  };
}

// ─── Effect Mapper ────────────────────────────────────────────────────────────

function mapEffect(effect: WNodeEffect): any {
  if (!effect) return null;
  if (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") {
    return {
      type: effect.type,
      color: effect.color || "#000000",
      offsetX: effect.offsetX ?? 0,
      offsetY: effect.offsetY ?? 0,
      blur: effect.blur ?? 4,
      spread: effect.spread ?? 0,
      opacity: effect.opacity ?? 0.25,
      source: "box-shadow",
      value: "",
    };
  }
  if (effect.type === "LAYER_BLUR") {
    return { type: "LAYER_BLUR", radius: effect.radius ?? 4, visible: true, source: "filter", value: "" };
  }
  if (effect.type === "BACKGROUND_BLUR") {
    return { type: "BACKGROUND_BLUR", radius: effect.radius ?? 4, visible: true, source: "backdrop-filter", value: "" };
  }
  return null;
}

// ─── Debug Counters ───────────────────────────────────────────────────────────

function countAutoLayout(node: UINode): number {
  let count = (node as any).layout?.direction !== "NONE" ? 1 : 0;
  for (const child of (node.children || [])) count += countAutoLayout(child);
  return count;
}

function countAbsolute(node: UINode): number {
  let count = (node as any).style?.position === "absolute" || (node as any).style?.position === "fixed" ? 1 : 0;
  for (const child of (node.children || [])) count += countAbsolute(child);
  return count;
}

function countByType(node: UINode, type: string): number {
  let count = node.type === type ? 1 : 0;
  for (const child of (node.children || [])) count += countByType(child, type);
  return count;
}
