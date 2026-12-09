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
interface WNodeFill { type: string; color?: string; opacity?: number; rawGradient?: string; gradientStops?: any[]; }
interface WNodeStroke { color: string; opacity: number; weight: number; weights?: any; position: string; }
interface WNodeEffect { type: string; color?: string; offsetX?: number; offsetY?: number; blur?: number; spread?: number; opacity?: number; radius?: number; visible: boolean; }
interface WNodeText { content: string; fontFamily: string; fontWeight: string; fontSize: number; lineHeight?: number; letterSpacing: number; textAlign: string; textCase: string; textDecoration: string; color: string; opacity: number; width: number; height: number; }
interface WNodeLayout { display: string; direction: string; flexDirection: string; justifyContent: string; alignItems: string; flexWrap: string; gap: number; rowGap: number; columnGap: number; paddingTop: number; paddingRight: number; paddingBottom: number; paddingLeft: number; marginTop: number; marginRight: number; marginBottom: number; marginLeft: number; flexGrow: number; flexShrink: number; alignSelf: string; gridTemplateColumns?: string; }
interface WNodeStyle { fills: WNodeFill[]; strokes: WNodeStroke[]; effects: WNodeEffect[]; cornerRadius: number | { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number }; opacity: number; clipsContent: boolean; visible: boolean; position: string; zIndex: number; overflow: string; objectFit?: string; transform?: string; rotation?: number; }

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
  if (repMatch && repMatch[1]) return Math.max(1, parseInt(repMatch[1], 10));
  // Split top-level spaces ignoring spaces inside parentheses like minmax(0px, 1fr)
  let count = 0;
  let depth = 0;
  let inToken = false;
  for (let i = 0; i < cols.length; i++) {
    const ch = cols.charAt(i);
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

/**
 * Checks whether a set of flow nodes forms clean, non-overlapping visual rows
 * (returns row buckets top-to-bottom, each sorted left-to-right; or null if 2D overlapping / masonry).
 */
function groupNodesIntoCleanRows<T extends { bounds: WNodeBounds; style?: any }>(
  flowNodes: T[]
): T[][] | null {
  if (!flowNodes || flowNodes.length === 0) return [];
  const sorted = [...flowNodes].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
  const rows: Array<{ items: T[]; minY: number; maxY: number }> = [];

  for (const item of sorted) {
    if ((item.style as any)?.rotation && Math.abs((item.style as any).rotation) >= 1) {
      return null;
    }
    const iTop = item.bounds.y;
    const iBot = item.bounds.y + item.bounds.height;
    const iH = Math.max(1, item.bounds.height);
    let placed = false;

    for (const row of rows) {
      const overlap = Math.min(row.maxY, iBot) - Math.max(row.minY, iTop);
      const rowH = Math.max(1, row.maxY - row.minY);
      if (overlap >= Math.min(iH, rowH) * 0.35) {
        row.items.push(item);
        row.minY = Math.min(row.minY, iTop);
        row.maxY = Math.max(row.maxY, iBot);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push({ items: [item], minY: iTop, maxY: iBot });
    }
  }

  // Verify no vertical overlap between consecutive rows (e.g. masonry grid-row span)
  for (let r = 0; r < rows.length - 1; r++) {
    const curr = rows[r]!;
    const next = rows[r + 1]!;
    if (next.minY < curr.maxY - 8) {
      return null;
    }
  }

  // Sort items within each row left-to-right and check no horizontal collisions
  const result: T[][] = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.bounds.x - b.bounds.x);
    for (let i = 0; i < row.items.length - 1; i++) {
      const a = row.items[i]!;
      const b = row.items[i + 1]!;
      if (b.bounds.x < a.bounds.x + a.bounds.width - 8) {
        return null;
      }
    }
    result.push(row.items);
  }
  return result;
}

function isCleanLinearAxis<T extends { bounds: WNodeBounds; style?: any }>(
  flowNodes: T[],
  axis: "HORIZONTAL" | "VERTICAL"
): boolean {
  if (flowNodes.length <= 1) {
    return !flowNodes.some((n) => (n.style as any)?.rotation && Math.abs((n.style as any).rotation) >= 1);
  }
  const sorted = [...flowNodes].sort((a, b) =>
    axis === "HORIZONTAL" ? a.bounds.x - b.bounds.x : a.bounds.y - b.bounds.y
  );
  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i]!;
    if ((curr.style as any)?.rotation && Math.abs((curr.style as any).rotation) >= 1) {
      return false;
    }
    if (i < sorted.length - 1) {
      const next = sorted[i + 1]!;
      if (axis === "HORIZONTAL") {
        if (next.bounds.x < curr.bounds.x + curr.bounds.width - 8) return false;
      } else {
        if (next.bounds.y < curr.bounds.y + curr.bounds.height - 8) return false;
      }
    }
  }
  return true;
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
  let useNestedGridRows = false;
  let effectiveJc = l.justifyContent;

  if (tagLower === "body" || tagLower === "html" || tagLower === "main") {
    // Root block containers in HTML flow are strictly VERTICAL when non-overlapping
    const rootFlow = (node.children || []).filter(
      (c) => c?.style?.position !== "absolute" && c?.style?.position !== "fixed"
    );
    if ((!isFlex || (l.flexDirection || "").includes("column")) && isCleanLinearAxis(rootFlow, "VERTICAL")) {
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

    const hasRotatedSelf = Boolean(node.style?.rotation && Math.abs(node.style.rotation) >= 1);

    if (isCollapsedStub || isCarouselOrSlider || hasInlineWrapProse || hasRotatedSelf || flowRawChildren.length === 0) {
      direction = "NONE";
    } else if (isGrid) {
      const cleanRows = groupNodesIntoCleanRows(flowRawChildren);
      if (!cleanRows) {
        // Overlapping / masonry grid with row spans -> keep exact coordinates!
        direction = "NONE";
      } else if (cleanRows.length >= 2 && cleanRows.some((r) => r.length >= 2)) {
        // Multi-row grid: build VERTICAL container with nested HORIZONTAL Row frames (zero WRAP drift!)
        direction = "VERTICAL";
        useNestedGridRows = true;
        itemSpacing = clampNum(l.rowGap || l.gap, 0, 1000, 0);
        alignment = mapAlignment("flex-start", l.alignItems || "flex-start");
      } else if (cleanRows.length === 1 && (cleanRows[0]?.length || 0) >= 2) {
        direction = "HORIZONTAL";
        itemSpacing = clampNum(l.columnGap || l.gap, 0, 1000, 0);
        alignment = mapAlignment(l.justifyContent || "flex-start", l.alignItems || "flex-start");
      } else {
        direction = "VERTICAL";
        itemSpacing = clampNum(l.rowGap || l.gap, 0, 1000, 0);
        alignment = mapAlignment(l.justifyContent || "flex-start", l.alignItems || "flex-start");
      }
    } else if (isFlex) {
      const cleanRows = groupNodesIntoCleanRows(flowRawChildren);
      const isCol = (l.flexDirection || "").includes("column");
      if (isCol) {
        direction = isCleanLinearAxis(flowRawChildren, "VERTICAL") ? "VERTICAL" : "NONE";
      } else if ((l.flexWrap || "").includes("wrap") && cleanRows && cleanRows.length >= 2 && cleanRows.some((r) => r.length >= 2)) {
        // Wrapped flex rows -> convert cleanly to VERTICAL stack of HORIZONTAL Row frames
        direction = "VERTICAL";
        useNestedGridRows = true;
        itemSpacing = clampNum(l.rowGap || l.gap, 0, 1000, 0);
      } else if (cleanRows && cleanRows.length === 1) {
        direction = "HORIZONTAL";
      } else if (isCleanLinearAxis(flowRawChildren, "VERTICAL")) {
        direction = "VERTICAL";
      } else if (isCleanLinearAxis(flowRawChildren, "HORIZONTAL")) {
        direction = "HORIZONTAL";
      } else {
        direction = "NONE";
      }
      if (direction !== "NONE" && !useNestedGridRows) {
        itemSpacing = direction === "HORIZONTAL" ? clampNum(l.columnGap || l.gap, 0, 1000, 0) : clampNum(l.rowGap || l.gap, 0, 1000, 0);
        alignment = mapAlignment(l.justifyContent || "flex-start", l.alignItems || "flex-start");
      }
    } else if (type === "FRAME" && flowRawChildren.length > 0) {
      // Selective Auto Layout for block containers: ONLY enable if children form clean non-overlapping rows/stacks!
      const cleanRows = groupNodesIntoCleanRows(flowRawChildren);
      if (!cleanRows) {
        direction = "NONE";
      } else if (cleanRows.length === 1 && (cleanRows[0]?.length || 0) >= 2) {
        direction = "HORIZONTAL";
      } else if (cleanRows.length >= 2 && cleanRows.some((r) => r.length >= 2)) {
        direction = "VERTICAL";
        useNestedGridRows = true;
      } else if (isCleanLinearAxis(flowRawChildren, "VERTICAL")) {
        direction = "VERTICAL";
      } else {
        direction = "NONE";
      }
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
  const shouldWrap = false; // Multi-row grids & wrapped rows now use clean nested Row frames instead of fragile WRAP!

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

    // 2. Group multi-row grids / wrapped rows / side-by-side inline rows into clean HORIZONTAL Row frames inside VERTICAL containers
    if (direction === "VERTICAL" && (useNestedGridRows || (!isFlex && !isGrid))) {
      const groupedChildren: UINode[] = [];
      const rowGroups = groupNodesIntoCleanRows(
        children.filter((c) => (c.style as any)?.position !== "absolute" && (c.style as any)?.position !== "fixed")
      );
      const absChildren = children.filter(
        (c) => (c.style as any)?.position === "absolute" || (c.style as any)?.position === "fixed"
      );

      if (rowGroups && (useNestedGridRows || rowGroups.some((r) => r.length >= 2 && r.length < children.length))) {
        const colSpacingHint = clampNum(l.columnGap || l.gap, 0, 500, 0);
        for (const rowRun of rowGroups) {
          if (rowRun.length >= 2) {
            const minX = Math.min(...rowRun.map((r) => r.bounds.x));
            const minY = Math.min(...rowRun.map((r) => r.bounds.y));
            const maxR = Math.max(...rowRun.map((r) => r.bounds.x + r.bounds.width));
            const maxB = Math.max(...rowRun.map((r) => r.bounds.y + r.bounds.height));
            const rowGaps: number[] = [];
            for (let k = 0; k < rowRun.length - 1; k++) {
              rowGaps.push(Math.max(0, Math.round(rowRun[k + 1]!.bounds.x - (rowRun[k]!.bounds.x + rowRun[k]!.bounds.width))));
            }
            const minRowG = rowGaps.length > 0 ? Math.min(...rowGaps) : 0;
            const maxRowG = rowGaps.length > 0 ? Math.max(...rowGaps) : 0;
            const avgRowGap = rowGaps.length > 0 ? Math.round(rowGaps.reduce((s, v) => s + v, 0) / rowGaps.length) : colSpacingHint;
            const useUniformRowGap = colSpacingHint > 0 ? colSpacingHint : (maxRowG - minRowG <= 8 ? avgRowGap : 0);

            let rowNodes: UINode[] = rowRun;
            if (useUniformRowGap === 0 && rowGaps.some((g) => g > 0)) {
              const spacedRow: UINode[] = [];
              for (let k = 0; k < rowRun.length; k++) {
                spacedRow.push(rowRun[k]!);
                if (k < rowGaps.length && (rowGaps[k] || 0) >= 2) {
                  spacedRow.push(createSpacerNode("HORIZONTAL", rowGaps[k]!, rowRun[k]!.bounds.x + rowRun[k]!.bounds.width, rowRun[k]!.bounds.y, 0));
                }
              }
              rowNodes = spacedRow;
            }

            groupedChildren.push({
              type: "FRAME",
              name: "Row",
              role: "div",
              bounds: { x: minX, y: minY, width: Math.max(1, maxR - minX), height: Math.max(1, maxB - minY) },
              layout: {
                direction: "HORIZONTAL",
                primaryAxisSizing: "FIXED",
                counterAxisSizing: "AUTO",
                paddingTop: 0,
                paddingRight: 0,
                paddingBottom: 0,
                paddingLeft: 0,
                itemSpacing: clampNum(useUniformRowGap, 0, 500, 0),
                counterAxisSpacing: 0,
                alignment: "TOP_LEFT",
                wrap: false,
                justifyContent: "flex-start",
                alignItems: l.alignItems || "stretch",
                isWebsiteNode: true,
              } as any,
              childLayout: { layoutAlign: "INHERIT", layoutGrow: 0 },
              constraints: { horizontal: "LEFT", vertical: "TOP" },
              style: { fills: [], strokes: [], effects: [], cornerRadius: 0, opacity: 1, clipsContent: false, visible: true, position: "static", zIndex: 0 } as any,
              children: rowNodes,
            } as any);
          } else if (rowRun[0]) {
            groupedChildren.push(rowRun[0]);
          }
        }
        children = [...absChildren, ...groupedChildren];
      }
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
      objectFit: node.style.objectFit,
      rotation: node.style.rotation,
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
    return {
      type: fill.type,
      ...(fill.rawGradient ? { rawGradient: fill.rawGradient } : {}),
      gradientStops: fill.gradientStops,
    };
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
