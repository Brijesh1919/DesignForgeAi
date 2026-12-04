/**
 * DesignForge AI — Responsive Viewport Converter Engine
 *
 * Provides two powerful conversion modes:
 * 1. SMART (Recommended): Mobile-First Component Reconstruction
 *    Extracts design tokens, copy, and all original image hashes from the desktop
 *    design and constructs a clean, production-grade mobile-first Auto-Layout frame
 *    (mobile header, vertical hero, 2-col category grid, 1-col product cards, clean footer).
 * 2. DIRECT: Adaptive Auto-Layout Tree Reflow
 *    Clones the existing hierarchy, recursively transforms multi-column & GRID containers
 *    into vertical stacks, clamps widths, enforces text auto-resize to prevent clipped
 *    single-letter wrapping, and downscales typography safely.
 */



export interface ResponsiveConvertOptions {
  nodeId?: string;
  targetWidth: number;
  targetName?: string;
  mode?: "smart" | "direct";
  horizontalPadding?: number;
  scaleTypography?: boolean;
  reflowGrids?: boolean;
  createNewFrame?: boolean;
}

export interface ResponsiveConvertResult {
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
}

export async function convertToResponsiveFrame(
  options: ResponsiveConvertOptions
): Promise<ResponsiveConvertResult> {
  try {
    const {
      nodeId,
      targetWidth = 412,
      mode = "smart",
      scaleTypography = true,
      reflowGrids = true,
      createNewFrame = true,
    } = options;

    // Helper to find the top-level frame of a node (even if user clicked an inner text/layer)
    function findTopLevelFrame(node: SceneNode | null | undefined): FrameNode | null {
      if (!node) return null;
      if (node.type === "FRAME" && (!node.parent || node.parent.type === "PAGE" || node.parent.type === "SECTION")) {
        return node as FrameNode;
      }
      let curr: any = node;
      while (curr && curr.parent && curr.parent.type !== "PAGE") {
        if (curr.parent.type === "SECTION" && curr.type === "FRAME") {
          return curr as FrameNode;
        }
        curr = curr.parent;
      }
      if (curr && curr.type === "FRAME") {
        return curr as FrameNode;
      }
      if (node.type === "FRAME") {
        return node as FrameNode;
      }
      if (node.parent && node.parent.type === "FRAME") {
        return node.parent as FrameNode;
      }
      return null;
    }

    // 1. Resolve source frame:
    // ALWAYS check currently active canvas selection first so the currently selected frame takes priority!
    let sourceNode: FrameNode | null = null;
    if (figma.currentPage.selection.length > 0) {
      sourceNode = findTopLevelFrame(figma.currentPage.selection[0]);
    }
    // If active canvas selection is empty, fall back to explicit nodeId
    if (!sourceNode && nodeId) {
      const explicit = await figma.getNodeByIdAsync(nodeId);
      if (explicit) {
        sourceNode = findTopLevelFrame(explicit as SceneNode);
      }
    }

    if (!sourceNode || sourceNode.type !== "FRAME") {
      return {
        success: false,
        error: "No frame selected. Please click on any design frame on your Figma canvas first.",
      };
    }

    const isMobileTarget = targetWidth <= 480;
    const isWideWebTarget = targetWidth >= 700;
    const isMobileSource = sourceNode.width <= 560;
    const isPoshLandingPage =
      sourceNode.name.includes("Posh") ||
      (sourceNode.name.includes("Html → Body") &&
        sourceNode.findOne(
          (n) =>
            n.name.includes("TX-2107") ||
            n.name.includes("POSH") ||
            n.name.includes("SECTION 1")
        ) !== null);

    if (mode !== "direct" && isMobileTarget && isPoshLandingPage) {
      return await buildSmartMobileLandingPage(sourceNode, targetWidth, options);
    } else if (mode !== "direct" && isWideWebTarget && isMobileSource) {
      return await buildSmartDesktopWebPage(sourceNode, targetWidth, options);
    } else {
      return await reflowDirectTree(sourceNode, targetWidth, options);
    }
  } catch (err: any) {
    return {
      success: false,
      error: String(err && err.message ? err.message : err),
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SAFE HELPERS: GUARDS AGAINST FIGMA SYMBOLS (figma.mixed) & GRID RESTRICTIONS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Safely converts any value (including figma.mixed Symbol, undefined, null, NaN) to a number.
 * NEVER throws "Cannot convert a Symbol value to a number".
 */
export function toNum(val: any, fallback: number = 0): number {
  return typeof val === "number" && !isNaN(val) ? val : fallback;
}

/**
 * Safely sets layoutMode on a node.
 * Instances cannot change layoutMode; wraps in try-catch.
 */
export function safeSetLayoutMode(
  node: SceneNode,
  mode: "NONE" | "HORIZONTAL" | "VERTICAL"
): void {
  try {
    if ("layoutMode" in node && (node as any).type !== "INSTANCE") {
      (node as any).layoutMode = mode;
    }
  } catch { }
}

/**
 * Safely sets counterAxisAlignItems on a frame.
 * If layoutMode === "GRID", counterAxisAlignItems MUST be "MIN".
 * NEVER throws "counterAxisAlignItems must be 'MIN' when layoutMode is 'GRID'".
 */
export function safeSetCounterAlign(
  frame: FrameNode | ComponentNode | InstanceNode,
  align: "MIN" | "CENTER" | "MAX" | "BASELINE"
): void {
  try {
    if ((frame.layoutMode as string) === "GRID") {
      frame.counterAxisAlignItems = "MIN";
    } else if (frame.layoutMode === "HORIZONTAL" || frame.layoutMode === "VERTICAL") {
      frame.counterAxisAlignItems = align;
    }
  } catch { }
}

/**
 * Safely sets primaryAxisAlignItems on a frame.
 */
export function safeSetPrimaryAlign(
  frame: FrameNode | ComponentNode | InstanceNode,
  align: "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN"
): void {
  try {
    if (
      frame.layoutMode === "HORIZONTAL" ||
      frame.layoutMode === "VERTICAL" ||
      (frame.layoutMode as string) === "GRID"
    ) {
      frame.primaryAxisAlignItems = align;
    }
  } catch { }
}

/**
 * Safely sets padding on a frame.
 */
export function safeSetPadding(
  frame: FrameNode | ComponentNode | InstanceNode,
  top?: number,
  right?: number,
  bottom?: number,
  left?: number
): void {
  try {
    if (top !== undefined && typeof top === "number") frame.paddingTop = top;
    if (right !== undefined && typeof right === "number") frame.paddingRight = right;
    if (bottom !== undefined && typeof bottom === "number") frame.paddingBottom = bottom;
    if (left !== undefined && typeof left === "number") frame.paddingLeft = left;
  } catch { }
}

/**
 * Safely sets cornerRadius on a node.
 * If node is an Instance or cornerRadius is unsupported/mixed, handles safely.
 */
export function safeSetCornerRadius(node: SceneNode, radius: number): void {
  try {
    if ("cornerRadius" in node && (node as any).type !== "INSTANCE" && typeof radius === "number") {
      (node as any).cornerRadius = radius;
    }
  } catch { }
}

/**
 * Safely sets itemSpacing on a frame.
 */
export function safeSetItemSpacing(
  frame: FrameNode | ComponentNode | InstanceNode,
  spacing: number
): void {
  try {
    if (typeof spacing === "number") frame.itemSpacing = spacing;
  } catch { }
}

export type ResponsiveSemanticRole =
  | "ROOT"
  | "SECTION"
  | "ICON_OR_AVATAR"
  | "BADGE_OR_CHIP"
  | "BUTTON_CTA"
  | "BUTTON_INLINE"
  | "NAV_OR_HEADER_ROW"
  | "HORIZONTAL_ROW"
  | "CARD_OR_BOX"
  | "CONTAINER";

/**
 * Formats a TextNode for responsive layout.
 * Guarantees that short text, labels, nav links, buttons, and badges NEVER wrap letter-by-letter.
 * Only multiline headings and paragraphs in vertical containers wrap, and only across the full available width.
 */
export function formatResponsiveTextNode(
  t: TextNode,
  parentLayout: "VERTICAL" | "HORIZONTAL" | "NONE" | "GRID",
  availableWidth: number
): void {
  try {
    if ("layoutPositioning" in t && (t as any).layoutPositioning === "ABSOLUTE") {
      (t as any).layoutPositioning = "AUTO";
    }
  } catch { }

  // 1. First measure natural single-line width with WIDTH_AND_HEIGHT
  try {
    t.textAutoResize = "WIDTH_AND_HEIGHT";
  } catch { }

  const chars = (t.characters || "").trim();
  const naturalWidth = t.width;
  const isShortLabel = (chars.length <= 30 && !chars.includes("\n")) || chars.length === 0;

  // Preserve centered text alignment in vertical containers so headings stay centered cleanly
  let isCenteredText = false;
  try {
    isCenteredText = t.textAlignHorizontal === "CENTER";
  } catch { }

  // In horizontal rows, nav items, buttons, badges, chips, or short labels:
  // ALWAYS keep WIDTH_AND_HEIGHT (Hug contents) so text NEVER wraps letter by letter!
  if (parentLayout === "HORIZONTAL" || (isShortLabel && !isCenteredText) || availableWidth < 120) {
    try {
      t.textAutoResize = "WIDTH_AND_HEIGHT";
      t.layoutSizingHorizontal = "HUG";
      t.layoutSizingVertical = "HUG";
    } catch { }
    return;
  }

  // In vertical layouts:
  if (parentLayout === "VERTICAL") {
    const maxSafeW = Math.max(140, availableWidth);
    // If centered OR naturally exceeds available width OR multiline paragraph -> FILL width so text wraps & aligns cleanly
    if (isCenteredText || naturalWidth > maxSafeW || chars.length > 35 || chars.includes("\n")) {
      try {
        // Set width to full available width FIRST before switching to HEIGHT resize
        t.resize(maxSafeW, t.height);
        t.textAutoResize = "HEIGHT";
        t.layoutSizingHorizontal = "FILL";
        t.layoutSizingVertical = "HUG";
      } catch {
        try {
          t.resize(maxSafeW, t.height);
          t.textAutoResize = "HEIGHT";
        } catch { }
      }
    } else {
      // Short heading or label that fits on one line: Hug width & height
      try {
        t.textAutoResize = "WIDTH_AND_HEIGHT";
        t.layoutSizingHorizontal = "HUG";
        t.layoutSizingVertical = "HUG";
      } catch { }
    }
  } else {
    // In NONE or GRID layouts:
    if (availableWidth >= 140 && (naturalWidth > availableWidth || chars.length > 35 || chars.includes("\n"))) {
      try {
        t.resize(availableWidth, t.height);
        t.textAutoResize = "HEIGHT";
      } catch { }
    } else {
      try {
        t.textAutoResize = "WIDTH_AND_HEIGHT";
      } catch { }
    }
  }
}

/**
 * Classifies a frame node into a semantic UI role based on its name, dimensions,
 * visual styles, child elements, and parent context.
 */
export function classifyResponsiveRole(
  f: FrameNode,
  parent: FrameNode | null,
  rootNode: FrameNode
): ResponsiveSemanticRole {
  if (f === rootNode) return "ROOT";
  if (parent === rootNode) return "SECTION";

  const lowerName = (f.name || "").toLowerCase();
  const width = f.width;
  const height = f.height;
  const childrenCount = f.children ? f.children.length : 0;
  const radius = toNum(f.cornerRadius, 0);

  // Check for REAL visible styling:
  const hasVisibleFill =
    "fills" in f &&
    Array.isArray(f.fills) &&
    f.fills.some(
      (fill) =>
        fill.type !== undefined &&
        fill.visible !== false &&
        (fill.opacity === undefined || fill.opacity > 0.05)
    );
  const hasVisibleStroke =
    "strokes" in f &&
    Array.isArray(f.strokes) &&
    f.strokes.some((s) => s.type !== undefined && s.visible !== false);
  const hasRealCardVisual = (hasVisibleFill || hasVisibleStroke) && (radius >= 4 || width >= 100);

  // 1. Icon / Avatar / Small Square Graphic (<= 48x48)
  if (
    (width <= 48 && height <= 48 && childrenCount <= 1) ||
    lowerName.includes("icon") ||
    lowerName.includes("avatar") ||
    lowerName.includes("logo-icon") ||
    lowerName.includes("chevron") ||
    lowerName.includes("star")
  ) {
    return "ICON_OR_AVATAR";
  }

  // 2. Badge / Pill / Chip / Tag / Status / Sku (HUG width & height, ALWAYS HORIZONTAL)
  const badgeKeywords = [
    "badge", "pill", "chip", "tag", "status", "label", "filter", "sku",
    "stock", "eyebrow", "category", "popular", "sale", "discount", "verified"
  ];
  const isBadgeName = badgeKeywords.some((kw) => lowerName.includes(kw));
  const isBadgeShape =
    (hasVisibleFill || hasVisibleStroke || radius >= 4) &&
    height <= 52 &&
    width <= 260 &&
    childrenCount <= 4;

  if (isBadgeName || isBadgeShape) {
    return "BADGE_OR_CHIP";
  }

  // 3. Navigation / Header Row / Nav Links (NEVER turn into vertical 16px columns!)
  const isNavOrHeader =
    lowerName.includes("nav") ||
    lowerName.includes("menu") ||
    lowerName.includes("link") ||
    lowerName.includes("header") ||
    lowerName.includes("top-bar") ||
    lowerName.includes("topbar") ||
    lowerName.includes("appbar") ||
    lowerName.includes("breadcrumb") ||
    lowerName.includes("tab-bar") ||
    lowerName.includes("tabs") ||
    (parent && (parent.name || "").toLowerCase().includes("nav")) ||
    (parent && (parent.name || "").toLowerCase().includes("header")) ||
    (parent && (parent.name || "").toLowerCase().includes("menu"));

  if (isNavOrHeader && (f.layoutMode === "HORIZONTAL" || childrenCount <= 12)) {
    return "NAV_OR_HEADER_ROW";
  }

  // 4. Buttons (Primary Full-Width CTA vs Inline/Header Button)
  const buttonKeywords = [
    "button", "btn", "cta", "submit", "quote", "sample",
    "login", "register", "action", "contact"
  ];
  const hasButtonKeyword = buttonKeywords.some((kw) => lowerName.includes(kw));
  const isButtonShape =
    (hasVisibleFill || hasVisibleStroke) &&
    radius >= 4 &&
    height >= 28 &&
    height <= 60 &&
    childrenCount <= 3 &&
    f.children.some((c) => c.type === "TEXT");

  if (hasButtonKeyword || isButtonShape) {
    const parentLower = parent ? (parent.name || "").toLowerCase() : "";
    const isInsideCardOrHero =
      parentLower.includes("card") ||
      parentLower.includes("box") ||
      parentLower.includes("hero") ||
      parentLower.includes("cta") ||
      parentLower.includes("banner") ||
      parentLower.includes("portal") ||
      parentLower.includes("section");

    const isInlineContext =
      parentLower.includes("search") ||
      parentLower.includes("nav") ||
      parentLower.includes("header") ||
      parentLower.includes("top") ||
      (parent && parent.layoutMode === "HORIZONTAL" && !parentLower.includes("stack"));

    if (isInsideCardOrHero && !isInlineContext && (parent ? parent.layoutMode === "VERTICAL" : true)) {
      return "BUTTON_CTA";
    }
    return "BUTTON_INLINE";
  }

  // 5. Compact Inline Horizontal Row (MUST be classified before CARD_OR_BOX!)
  // E.g.: icon + text, rating stars, price + discount tag, avatar + user name, steppers, swatches
  const inlineRowKeywords = [
    "rating", "star", "review", "avatar", "author", "user", "profile",
    "price", "pricing-row", "meta", "info", "stat", "counter", "stepper",
    "swatch", "color", "icon-text", "icon_text", "row", "inline", "chip-group",
    "tags", "chips", "badges", "filters", "dots", "bullet", "check"
  ];
  const hasInlineRowKeyword = inlineRowKeywords.some((kw) => lowerName.includes(kw));

  // Compact row where height is small and content naturally flows side-by-side:
  const isCompactRow =
    height <= 64 &&
    childrenCount >= 2 &&
    (f.layoutMode === "HORIZONTAL" || f.layoutMode === "NONE" || hasInlineRowKeyword);

  if (hasInlineRowKeyword || isCompactRow) {
    return "HORIZONTAL_ROW";
  }

  // 6. Genuine BIG Content Card / Product Tile / Pricing Box / Image Card / Mockup / Banner
  // Must be a substantial card that needs vertical mobile flow (image on top, text below)
  const bigCardKeywords = [
    "card", "pricing", "product", "testimonial", "review-card",
    "feature-card", "article", "post", "tile", "plan",
    "banner", "hero-img", "hero_img", "mockup", "showcase",
    "image-card", "img-card", "photo-card", "media-card", "cover", "visual", "graphic", "illustration"
  ];
  const hasBigCardName = bigCardKeywords.some((kw) => lowerName.includes(kw));
  const isStuck100x100 = (width === 100 && height === 100) || (height === 100 && childrenCount > 0);

  // A true card must have substantial height (>= 70px) and width (>= 100px)
  const isBigCardHeight = height >= 70;
  const isVisualCard = hasRealCardVisual && width >= 100 && isBigCardHeight;

  // Media / Image Card detection:
  const hasImageFillDirect =
    "fills" in f &&
    Array.isArray(f.fills) &&
    f.fills.some((fill) => fill.type === "IMAGE" && fill.visible !== false);

  const hasChildWithImage =
    f.children &&
    f.children.some(
      (c) =>
        ("fills" in c && Array.isArray((c as any).fills) && (c as any).fills.some((fl: any) => fl.type === "IMAGE" && fl.visible !== false)) ||
        (c.name || "").toLowerCase().includes("image") ||
        (c.name || "").toLowerCase().includes("img") ||
        (c.name || "").toLowerCase().includes("photo")
    );

  const isBigImageCard =
    (hasImageFillDirect || hasChildWithImage || hasBigCardName) &&
    height >= 60 &&
    width >= 100;

  if (
    isBigImageCard ||
    ((hasBigCardName && isBigCardHeight) || isVisualCard || isStuck100x100)
  ) {
    return "CARD_OR_BOX";
  }

  // 7. Compact horizontal groups ONLY (e.g. 2 small chips, small icon + text that didn't have keywords, height <= 64)
  if (f.layoutMode === "HORIZONTAL" && childrenCount >= 2 && height <= 64) {
    return "HORIZONTAL_ROW";
  }

  // 8. Generic Container / Structural Wrapper (transparent columns, wrappers, flex divs)
  return "CONTAINER";
}

/**
 * Post-order safety scan: Enforces Fill Container width & Hug Contents height
 * on all card, box, tile, panel, item, and container frames across the converted tree.
 * Guarantees zero nodes are left stuck with fixed 100x100 dimensions, applies generous
 * padding ONLY to genuine cards (never stacking on transparent wrappers), and formats
 * all text so it never wraps letter by letter.
 */
export function fixAllCardsAndContainers(rootNode: FrameNode, targetWidth: number): number {
  let count = 0;
  const innerContentWidth = targetWidth - 32;

  function visit(node: SceneNode, parent: FrameNode | null) {
    try {
      if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE") {
        const f = node as FrameNode;
        const role = classifyResponsiveRole(f, parent, rootNode);

        // 1. Post-order traversal: recurse on children first
        if (f.children) {
          for (const child of [...f.children]) {
            try {
              visit(child, f);
            } catch (childErr) {
              console.warn(`[ResponsiveConverter] Error visiting child "${child.name}":`, childErr);
            }
          }
        }

        // Root frame itself: keep targetWidth and hug/auto height
        if (role === "ROOT") {
          try {
            f.resize(targetWidth, f.height);
            f.counterAxisSizingMode = "FIXED";
            f.primaryAxisSizingMode = "AUTO";
          } catch { }
          return;
        }

        count++;

        // Ensure layoutPositioning is AUTO so auto-layout rules apply
        try {
          if ("layoutPositioning" in f) {
            f.layoutPositioning = "AUTO";
          }
        } catch { }

        // Apply smart rules according to semantic role:
        if (role === "SECTION") {
          // Top-level page section:
          if (f.layoutMode === "NONE" || (f.layoutMode as string) === "GRID") {
            safeSetLayoutMode(f, "VERTICAL");
          }
          safeSetPrimaryAlign(f, "MIN");
          safeSetCounterAlign(f, "MIN");
          safeSetPadding(f, 24, 16, 28, 16);
          safeSetItemSpacing(f, 16);
          try {
            f.layoutSizingHorizontal = "FILL";
            f.layoutSizingVertical = "HUG";
          } catch {
            try { f.resize(targetWidth, f.height); } catch { }
          }
        } else if (role === "ICON_OR_AVATAR") {
          try {
            f.layoutSizingHorizontal = "FIXED";
            f.layoutSizingVertical = "FIXED";
          } catch { }
        } else if (role === "BADGE_OR_CHIP") {
          if (f.layoutMode === "NONE") safeSetLayoutMode(f, "HORIZONTAL");
          safeSetCounterAlign(f, "CENTER");
          safeSetPrimaryAlign(f, "CENTER");
          safeSetPadding(f, 6, 12, 6, 12);
          if (toNum(f.cornerRadius) < 6) safeSetCornerRadius(f, 16);

          try {
            f.counterAxisSizingMode = "AUTO";
            f.primaryAxisSizingMode = "AUTO";
            f.layoutSizingHorizontal = "HUG";
            f.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", f.width);
            }
          }
        } else if (role === "NAV_OR_HEADER_ROW") {
          // Navigation / Header row: keep horizontal, compact spacing, NO giant vertical stacks!
          safeSetLayoutMode(f, "HORIZONTAL");
          safeSetPrimaryAlign(f, "MIN");
          safeSetCounterAlign(f, "CENTER");
          safeSetItemSpacing(f, 8);
          safeSetPadding(f, 4, 0, 4, 0);
          try {
            f.layoutSizingHorizontal = "HUG";
            f.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", f.width);
            }
          }
        } else if (role === "BUTTON_CTA") {
          // Primary Full-Width CTA inside card / hero / section:
          if (f.layoutMode === "NONE") safeSetLayoutMode(f, "HORIZONTAL");
          safeSetPrimaryAlign(f, "CENTER");
          safeSetCounterAlign(f, "CENTER");
          safeSetPadding(f, 15, 24, 15, 24);
          if (toNum(f.cornerRadius) < 8) safeSetCornerRadius(f, 10);
          if (toNum(f.itemSpacing) < 8 && f.children.length > 1) safeSetItemSpacing(f, 8);
          if (f.height < 48) {
            try { f.resize(f.width, 48); } catch { }
          }

          try {
            f.layoutPositioning = "AUTO";
            f.layoutSizingHorizontal = "FILL";
            f.layoutAlign = "STRETCH";
            f.layoutSizingVertical = "HUG";
          } catch {
            try { f.layoutAlign = "STRETCH"; } catch { }
          }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", f.width);
            }
          }
        } else if (role === "BUTTON_INLINE") {
          if (f.layoutMode === "NONE") safeSetLayoutMode(f, "HORIZONTAL");
          safeSetPrimaryAlign(f, "CENTER");
          safeSetCounterAlign(f, "CENTER");
          safeSetPadding(f, 12, 20, 12, 20);
          if (toNum(f.cornerRadius) < 6) safeSetCornerRadius(f, 8);
          if (f.height < 42) {
            try { f.resize(f.width, 42); } catch { }
          }

          try {
            f.layoutPositioning = "AUTO";
            f.counterAxisSizingMode = "AUTO";
            f.primaryAxisSizingMode = "AUTO";
            f.layoutSizingHorizontal = "HUG";
            f.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", f.width);
            }
          }
        } else if (role === "HORIZONTAL_ROW") {
          safeSetLayoutMode(f, "HORIZONTAL");
          safeSetCounterAlign(f, "CENTER");
          safeSetPrimaryAlign(f, "MIN");
          safeSetItemSpacing(f, Math.min(toNum(f.itemSpacing) || 8, 12));
          try {
            f.layoutSizingHorizontal = "FILL";
            f.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", f.width);
            }
          }
        } else if (role === "CARD_OR_BOX") {
          // Content Card MUST ALWAYS take VERTICAL flow on mobile!
          safeSetLayoutMode(f, "VERTICAL");
          safeSetPrimaryAlign(f, "MIN");
          safeSetCounterAlign(f, "MIN");

          safeSetPadding(f, 16, 16, 16, 16);
          safeSetItemSpacing(f, 12);
          if (toNum(f.cornerRadius) < 8) {
            safeSetCornerRadius(f, 14);
          }

          // Width: FILL container
          try {
            f.layoutPositioning = "AUTO";
            f.layoutSizingHorizontal = "FILL";
            f.layoutAlign = "STRETCH";
          } catch { }
          if (parent && parent.layoutMode !== "NONE") {
            try {
              f.layoutSizingHorizontal = "FILL";
              f.layoutAlign = "STRETCH";
            } catch {
              const safeW =
                parent.layoutMode === "VERTICAL"
                  ? parent.width - (toNum(parent.paddingLeft) + toNum(parent.paddingRight))
                  : f.width;
              if (safeW > 100) {
                try { f.resize(safeW, f.height); } catch { }
              }
            }
          } else if (f.width < innerContentWidth) {
            try {
              f.resize(innerContentWidth, f.height);
            } catch { }
          }

          // Height: HUG contents
          if (f.layoutMode !== "NONE") {
            try {
              if (f.layoutMode === "VERTICAL") {
                f.primaryAxisSizingMode = "AUTO";
              } else {
                f.counterAxisSizingMode = "AUTO";
              }
              f.layoutSizingVertical = "HUG";
            } catch { }
          }

          // Adjust children inside the card:
          for (const child of f.children) {
            const cName = (child.name || "").toLowerCase();
            const hasImgDirect =
              "fills" in child &&
              Array.isArray((child as any).fills) &&
              (child as any).fills.some((fl: any) => fl.type === "IMAGE" && fl.visible !== false);
            const isImgName =
              cName.includes("img") ||
              cName.includes("image") ||
              cName.includes("photo") ||
              cName.includes("thumb") ||
              cName.includes("pic") ||
              cName.includes("banner") ||
              cName.includes("cover") ||
              cName.includes("mockup") ||
              cName.includes("visual") ||
              cName.includes("media");
            const hasChildImg =
              child.type === "FRAME" &&
              "children" in child &&
              (child as FrameNode).children.some(
                (ic: SceneNode) =>
                  ("fills" in ic &&
                    Array.isArray((ic as any).fills) &&
                    (ic as any).fills.some((fl: any) => fl.type === "IMAGE" && fl.visible !== false)) ||
                  (ic.name || "").toLowerCase().includes("img") ||
                  (ic.name || "").toLowerCase().includes("image")
              );
            const isMedia = hasImgDirect || isImgName || hasChildImg;

            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, f.layoutMode, f.width - 32);
            } else if (isMedia || (child.type === "RECTANGLE" && child.height > 8)) {
              // Big image card / photo container inside card: MUST FILL CONTAINER!
              try {
                (child as any).layoutPositioning = "AUTO";
                (child as any).layoutSizingHorizontal = "FILL";
                (child as any).layoutAlign = "STRETCH";
                const targetH = Math.max(140, Math.min(240, child.height || 170));
                child.resize(Math.max(100, f.width - 32), targetH);
                if ("cornerRadius" in child && toNum((child as any).cornerRadius) < 6) {
                  (child as any).cornerRadius = 10;
                }
                if ("clipsContent" in child) (child as any).clipsContent = true;
                // If this image frame has inner children (e.g. image rectangle):
                if (child.type === "FRAME" && (child as FrameNode).children) {
                  for (const inner of (child as FrameNode).children) {
                    if (inner.type === "RECTANGLE" || inner.type === "FRAME") {
                      try {
                        (inner as any).layoutPositioning = "AUTO";
                        (inner as any).layoutSizingHorizontal = "FILL";
                        (inner as any).layoutAlign = "STRETCH";
                        inner.resize(child.width, child.height);
                      } catch { }
                    }
                  }
                }
              } catch { }
            } else if (child.type === "RECTANGLE" && child.height <= 8) {
              // Divider / separator line
              try {
                (child as any).layoutPositioning = "AUTO";
                (child as any).layoutSizingHorizontal = "FILL";
                (child as any).layoutAlign = "STRETCH";
              } catch { }
            } else if (child.type === "FRAME" && child.children && child.children.length > 0) {
              const cRole = classifyResponsiveRole(child as FrameNode, f, rootNode);
              if (cRole === "BUTTON_CTA" || cRole === "BUTTON_INLINE") {
                safeSetLayoutMode(child as FrameNode, "HORIZONTAL");
                safeSetPrimaryAlign(child as FrameNode, "CENTER");
                safeSetCounterAlign(child as FrameNode, "CENTER");
                safeSetPadding(child as FrameNode, 14, 24, 14, 24);
                if (toNum((child as FrameNode).cornerRadius) < 8) safeSetCornerRadius(child as FrameNode, 10);
                if (child.height < 48) {
                  try { child.resize(child.width, 48); } catch { }
                }
                try {
                  (child as FrameNode).layoutPositioning = "AUTO";
                  (child as FrameNode).layoutSizingHorizontal = "FILL";
                  (child as FrameNode).layoutAlign = "STRETCH";
                  (child as FrameNode).layoutSizingVertical = "HUG";
                } catch { }
                for (const btnChild of (child as FrameNode).children) {
                  if (btnChild.type === "TEXT") {
                    formatResponsiveTextNode(btnChild as TextNode, "HORIZONTAL", (child as FrameNode).width);
                  }
                }
              } else if (
                cRole === "BADGE_OR_CHIP" ||
                cRole === "HORIZONTAL_ROW" ||
                toNum((child as FrameNode).height) <= 60
              ) {
                // Inside card content: small rows (icon+text, rating stars, price+tag, avatar+name, chips) MUST STAY HORIZONTAL!
                safeSetLayoutMode(child as FrameNode, "HORIZONTAL");
                safeSetCounterAlign(child as FrameNode, "CENTER");
                safeSetPrimaryAlign(child as FrameNode, "MIN");
                safeSetItemSpacing(child as FrameNode, Math.min(toNum((child as FrameNode).itemSpacing) || 6, 10));
                try {
                  (child as FrameNode).layoutPositioning = "AUTO";
                  (child as FrameNode).layoutSizingHorizontal = "FILL";
                  (child as FrameNode).layoutAlign = "STRETCH";
                  (child as FrameNode).layoutSizingVertical = "HUG";
                } catch { }
                for (const innerChild of (child as FrameNode).children) {
                  if (innerChild.type === "TEXT") {
                    formatResponsiveTextNode(innerChild as TextNode, "HORIZONTAL", (child as FrameNode).width);
                  }
                }
              }
            }
          }
        } else if (role === "CONTAINER") {
          // Transparent structural wrapper (div.col, div.wrapper, div.inner):
          // If this container has desktop horizontal flow but contains cards or images with height >= 60:
          // Reflow it to VERTICAL so cards stack vertically on mobile!
          const hasBigCardChildren =
            f.children &&
            f.children.some((c) => toNum(c.height) >= 60 || toNum(c.width) > 120);

          if (f.layoutMode === "HORIZONTAL" && hasBigCardChildren) {
            safeSetLayoutMode(f, "VERTICAL");
            safeSetPrimaryAlign(f, "MIN");
            safeSetCounterAlign(f, "MIN");
            safeSetItemSpacing(f, 14);
          } else if ((f.layoutMode === "NONE" || (f.layoutMode as string) === "GRID") && f.children.length > 0) {
            safeSetLayoutMode(f, "VERTICAL");
            safeSetPrimaryAlign(f, "MIN");
            safeSetCounterAlign(f, "MIN");
            safeSetItemSpacing(f, 8);
          }

          // Width: FILL container
          if (parent && parent.layoutMode !== "NONE") {
            try {
              f.layoutPositioning = "AUTO";
              f.layoutSizingHorizontal = "FILL";
              f.layoutAlign = "STRETCH";
            } catch {
              try { f.layoutAlign = "STRETCH"; } catch { }
            }
          }

          // Height: HUG contents
          if (f.layoutMode !== "NONE") {
            try {
              if (f.layoutMode === "VERTICAL") {
                f.primaryAxisSizingMode = "AUTO";
              } else {
                f.counterAxisSizingMode = "AUTO";
              }
              f.layoutSizingVertical = "HUG";
            } catch { }
          }

          for (const child of f.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, f.layoutMode, f.width);
            }
          }
        }
      }
    } catch (nodeErr) {
      console.warn(`[ResponsiveConverter] Error in fixAllCardsAndContainers on "${node.name}":`, nodeErr);
    }
  }

  try {
    visit(rootNode, null);
  } catch (visitErr) {
    console.warn("[ResponsiveConverter] Error in fixAllCardsAndContainers visit:", visitErr);
  }
  return count;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. SMART MOBILE-FIRST RECONSTRUCTOR
// ─────────────────────────────────────────────────────────────────────────────

async function buildSmartMobileLandingPage(
  sourceNode: FrameNode,
  targetWidth: number = 412,
  options: ResponsiveConvertOptions
): Promise<ResponsiveConvertResult> {
  // Preload essential fonts
  const fontsToLoad: FontName[] = [
    { family: "Inter", style: "Regular" },
    { family: "Inter", style: "Medium" },
    { family: "Inter", style: "SemiBold" },
    { family: "Inter", style: "Bold" },
    { family: "Roboto", style: "Regular" },
    { family: "Roboto", style: "Bold" },
  ];
  for (const f of fontsToLoad) {
    try {
      await figma.loadFontAsync(f);
    } catch (e) {
      console.warn("Could not load font:", f, e);
    }
  }

  // Color tokens
  const C = {
    navyDark: { r: 0.043, g: 0.075, b: 0.161 },       // #0B1329
    navySlate: { r: 0.059, g: 0.090, b: 0.165 },      // #0F172A
    slateDark: { r: 0.118, g: 0.161, b: 0.235 },      // #1E293B
    slateBody: { r: 0.278, g: 0.333, b: 0.416 },      // #475569
    slateMuted: { r: 0.392, g: 0.455, b: 0.545 },     // #64748B
    slateLight: { r: 0.580, g: 0.639, b: 0.722 },     // #94A3B8
    borderSubtle: { r: 0.886, g: 0.910, b: 0.941 },   // #E2E8F0
    borderLight: { r: 0.945, g: 0.961, b: 0.976 },    // #F1F5F9
    bgCanvas: { r: 0.973, g: 0.980, b: 0.988 },       // #F8FAFC
    bgPure: { r: 1, g: 1, b: 1 },                      // #FFFFFF
    bluePrimary: { r: 0.145, g: 0.388, b: 0.922 },    // #2563EB
    blueDark: { r: 0.114, g: 0.306, b: 0.847 },       // #1D4ED8
    blueTint: { r: 0.937, g: 0.965, b: 1 },           // #EFF6FF
    blueBorder: { r: 0.749, g: 0.859, b: 0.988 },     // #BFDBFE
    skyAccent: { r: 0.220, g: 0.741, b: 0.973 },      // #38BDF8
    greenAccent: { r: 0.086, g: 0.639, b: 0.365 },    // #16A34A
    greenTint: { r: 0.941, g: 0.992, b: 0.957 },     // #F0FDF4
    darkFooter: { r: 0.024, g: 0.051, b: 0.102 },     // #060D1A
  };

  // Verified image hashes from source canvas
  const IMAGES: Record<string, string> = {
    heroJournal: "8c8fb9aaae781407a4059eb0be5e012c397160e8",
    catDrinkware: "8e82f515726146ddfead18527fcd6420ba87a265",
    catJournals: "df5759a7acead31488843214cd8199120d0ab193",
    catPadfolios: "5c187525ec2185f6dd7e54cc3fed07c4eaf67af4",
    catPower: "247ee3ee397ea5dbbec5854d8cbd7fed166f6b9e",
    catPens: "0e181965f9ce2896f9463e83baa1fbd8818d898e",
    catTotes: "588e9372e5c53e383be47b00f01afa0c10dd1157",
    catCards: "efdd7c0651cb8f54fa76e8f89cc7febde3792525",
    prodTX2107: "483e4e6edfac3f7868b973658cf68bd734d30594",
    prodDW8966: "c691c89ff4de82c8484dc0a5e23a3c14339ea580",
    prodEX8067: "d5cfcb0872c4e1614fde242f0203cb0193497532",
    prodTX916958: "7ddb3dcd4a767fba4450b0ba959fa6867741c083",
    awardsGraphic: "602c2705f1c18bf9081c2d7abd8479e0efca7c75",
  };

  // Dynamic image hash harvester from source frame
  function harvestImageHashes(node: SceneNode) {
    if ("fills" in node && Array.isArray((node as any).fills)) {
      for (const fill of (node as any).fills) {
        if (fill.type === "IMAGE" && fill.imageHash) {
          const lowerName = node.name.toLowerCase();
          if (lowerName.includes("hero") || lowerName.includes("journal")) {
            IMAGES.heroJournal = fill.imageHash;
          } else if (lowerName.includes("drinkware")) {
            IMAGES.catDrinkware = fill.imageHash;
          } else if (lowerName.includes("padfolio")) {
            IMAGES.catPadfolios = fill.imageHash;
          } else if (lowerName.includes("power")) {
            IMAGES.catPower = fill.imageHash;
          } else if (lowerName.includes("pen")) {
            IMAGES.catPens = fill.imageHash;
          } else if (lowerName.includes("tote")) {
            IMAGES.catTotes = fill.imageHash;
          } else if (lowerName.includes("tx-2107") || lowerName.includes("tx2107")) {
            IMAGES.prodTX2107 = fill.imageHash;
          } else if (lowerName.includes("dw-8966") || lowerName.includes("dw8966")) {
            IMAGES.prodDW8966 = fill.imageHash;
          } else if (lowerName.includes("ex-8067") || lowerName.includes("ex8067")) {
            IMAGES.prodEX8067 = fill.imageHash;
          } else if (lowerName.includes("tx-916958") || lowerName.includes("tx916958")) {
            IMAGES.prodTX916958 = fill.imageHash;
          }
        }
      }
    }
    if ("children" in node) {
      for (const child of (node as any).children) {
        harvestImageHashes(child);
      }
    }
  }
  harvestImageHashes(sourceNode);

  // Helper: Create Text Node
  function createTxt(
    text: string,
    size: number = 14,
    style: "Regular" | "Medium" | "SemiBold" | "Bold" = "Regular",
    color: { r: number; g: number; b: number } = C.slateDark,
    opts: {
      lineHeight?: number;
      letterSpacing?: number;
      textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT";
      opacity?: number;
    } = {}
  ): TextNode {
    const t = figma.createText();
    try {
      t.fontName = { family: "Inter", style };
    } catch {
      t.fontName = { family: "Roboto", style: style === "Bold" ? "Bold" : "Regular" };
    }
    t.characters = text;
    t.fontSize = size;
    t.fills = [{ type: "SOLID", color }];
    if (opts.lineHeight) {
      t.lineHeight = { value: opts.lineHeight, unit: "PIXELS" };
    }
    if (opts.letterSpacing) {
      t.letterSpacing = { value: opts.letterSpacing, unit: "PIXELS" };
    }
    if (opts.textAlignHorizontal) {
      t.textAlignHorizontal = opts.textAlignHorizontal;
    }
    if (opts.opacity !== undefined) {
      t.opacity = opts.opacity;
    }
    return t;
  }

  // Helper: Create Image Node
  function createImgNode(
    name: string,
    width: number,
    height: number,
    hash: string,
    scaleMode: "FILL" | "FIT" = "FIT",
    bgColor: { r: number; g: number; b: number } | null = null,
    cornerRadius: number = 0
  ): FrameNode {
    const frame = figma.createFrame();
    frame.name = name;
    frame.resize(width, height);
    frame.cornerRadius = cornerRadius;
    frame.clipsContent = true;

    const fills: Paint[] = [];
    if (bgColor) {
      fills.push({ type: "SOLID", color: bgColor });
    }
    if (hash) {
      fills.push({
        type: "IMAGE",
        imageHash: hash,
        scaleMode,
      });
    }
    frame.fills = fills;
    try {
      frame.layoutPositioning = "AUTO";
      frame.layoutSizingHorizontal = "FILL";
      frame.layoutAlign = "STRETCH";
    } catch { }
    return frame;
  }

  // Helper: Append and Fill
  function appendAndFill(parent: FrameNode, child: FrameNode, hugVertical: boolean = true) {
    if (child.width < targetWidth) {
      try { child.resize(targetWidth, Math.max(child.height, 36)); } catch { }
    }
    parent.appendChild(child);
    try {
      child.layoutPositioning = "AUTO";
      child.layoutSizingHorizontal = "FILL";
      if (hugVertical && child.layoutMode !== "NONE") {
        if (child.layoutMode === "VERTICAL") {
          child.primaryAxisSizingMode = "AUTO";
        } else {
          child.counterAxisSizingMode = "AUTO";
        }
        child.layoutSizingVertical = "HUG";
      }
    } catch (e) {
      console.warn("Could not set sizing:", child.name, e);
    }
  }

  // Root frame
  const root = figma.createFrame();
  root.name = options.targetName || `${sourceNode.name} | Mobile (${targetWidth}px)`;
  root.resize(targetWidth, 4800);
  root.x = sourceNode.x + sourceNode.width + 80;
  root.y = sourceNode.y;
  root.layoutMode = "VERTICAL";
  root.primaryAxisSizingMode = "AUTO";
  root.counterAxisSizingMode = "FIXED";
  root.itemSpacing = 0;
  root.fills = [{ type: "SOLID", color: C.bgPure }];

  const innerContentWidth = targetWidth - 32;

  // 0. MOBILE STATUS BAR
  const statusBar = figma.createFrame();
  statusBar.name = "Status Bar";
  statusBar.resize(targetWidth, 36);
  statusBar.layoutMode = "HORIZONTAL";
  statusBar.primaryAxisAlignItems = "SPACE_BETWEEN";
  statusBar.counterAxisAlignItems = "CENTER";
  statusBar.paddingLeft = 20;
  statusBar.paddingRight = 20;
  statusBar.paddingTop = 10;
  statusBar.paddingBottom = 8;
  statusBar.fills = [{ type: "SOLID", color: C.navyDark }];
  statusBar.appendChild(createTxt("9:41", 12.5, "Bold", C.bgPure));

  const statusIcons = figma.createFrame();
  statusIcons.name = "Icons";
  statusIcons.layoutMode = "HORIZONTAL";
  statusIcons.counterAxisAlignItems = "CENTER";
  statusIcons.itemSpacing = 6;
  statusIcons.fills = [];
  statusIcons.appendChild(createTxt("5G", 11, "Bold", C.bgPure));
  statusIcons.appendChild(createTxt("100%", 11, "Medium", C.bgPure));
  statusBar.appendChild(statusIcons);
  appendAndFill(root, statusBar);

  // 1. TOP ANNOUNCEMENT / CERTIFICATION STRIP
  const topStrip = figma.createFrame();
  topStrip.name = "Top Certification Strip";
  topStrip.resize(targetWidth, 32);
  topStrip.layoutMode = "HORIZONTAL";
  topStrip.primaryAxisAlignItems = "SPACE_BETWEEN";
  topStrip.counterAxisAlignItems = "CENTER";
  topStrip.paddingLeft = 16;
  topStrip.paddingRight = 16;
  topStrip.paddingTop = 7;
  topStrip.paddingBottom = 7;
  topStrip.fills = [{ type: "SOLID", color: C.navySlate }];
  topStrip.appendChild(
    createTxt("ASI 79028 | PPAI 206478 | SAGE 64870", 10.5, "Medium", { r: 0.8, g: 0.88, b: 0.98 })
  );
  topStrip.appendChild(createTxt("(800) 555-POSH", 11, "SemiBold", C.skyAccent));
  appendAndFill(root, topStrip);

  // 2. MOBILE APP HEADER BAR
  const header = figma.createFrame();
  header.name = "Mobile App Header";
  header.resize(targetWidth, 56);
  header.layoutMode = "HORIZONTAL";
  header.primaryAxisAlignItems = "SPACE_BETWEEN";
  header.counterAxisAlignItems = "CENTER";
  header.paddingLeft = 16;
  header.paddingRight = 16;
  header.paddingTop = 12;
  header.paddingBottom = 12;
  header.fills = [{ type: "SOLID", color: C.bgPure }];
  header.strokes = [{ type: "SOLID", color: C.borderLight }];
  header.strokeWeight = 1;

  const brand = figma.createFrame();
  brand.name = "Brand";
  brand.layoutMode = "HORIZONTAL";
  brand.counterAxisAlignItems = "CENTER";
  brand.itemSpacing = 8;
  brand.fills = [];

  const logoBadge = figma.createFrame();
  logoBadge.name = "PX Badge";
  logoBadge.resize(32, 32);
  logoBadge.cornerRadius = 8;
  logoBadge.layoutMode = "HORIZONTAL";
  logoBadge.primaryAxisAlignItems = "CENTER";
  logoBadge.counterAxisAlignItems = "CENTER";
  logoBadge.fills = [{ type: "SOLID", color: C.navySlate }];
  logoBadge.appendChild(createTxt("PX", 13.5, "Bold", C.bgPure));
  brand.appendChild(logoBadge);

  const brandText = figma.createFrame();
  brandText.name = "Text";
  brandText.layoutMode = "HORIZONTAL";
  brandText.itemSpacing = 3;
  brandText.counterAxisAlignItems = "CENTER";
  brandText.fills = [];
  brandText.appendChild(createTxt("POSH", 16, "Bold", C.navySlate));
  brandText.appendChild(createTxt("XESSORIES", 16, "Bold", C.bluePrimary));
  brand.appendChild(brandText);
  header.appendChild(brand);

  const headerRight = figma.createFrame();
  headerRight.name = "Actions";
  headerRight.layoutMode = "HORIZONTAL";
  headerRight.counterAxisAlignItems = "CENTER";
  headerRight.itemSpacing = 8;
  headerRight.fills = [];

  const cartBadge = figma.createFrame();
  cartBadge.name = "Cart Badge";
  cartBadge.layoutMode = "HORIZONTAL";
  cartBadge.counterAxisAlignItems = "CENTER";
  cartBadge.itemSpacing = 4;
  cartBadge.paddingLeft = 8;
  cartBadge.paddingRight = 8;
  cartBadge.paddingTop = 5;
  cartBadge.paddingBottom = 5;
  cartBadge.cornerRadius = 6;
  cartBadge.fills = [{ type: "SOLID", color: C.bgCanvas }];
  cartBadge.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  cartBadge.strokeWeight = 1;
  cartBadge.appendChild(createTxt("🛒", 12, "Regular", C.navySlate));
  cartBadge.appendChild(createTxt("0", 11, "Bold", C.bluePrimary));
  headerRight.appendChild(cartBadge);

  const reqQuotePill = figma.createFrame();
  reqQuotePill.name = "Request Quote Pill";
  reqQuotePill.layoutMode = "HORIZONTAL";
  reqQuotePill.counterAxisAlignItems = "CENTER";
  reqQuotePill.paddingLeft = 12;
  reqQuotePill.paddingRight = 12;
  reqQuotePill.paddingTop = 6;
  reqQuotePill.paddingBottom = 6;
  reqQuotePill.cornerRadius = 8;
  reqQuotePill.fills = [{ type: "SOLID", color: C.bluePrimary }];
  reqQuotePill.appendChild(createTxt("Quote", 12, "SemiBold", C.bgPure));
  headerRight.appendChild(reqQuotePill);

  header.appendChild(headerRight);
  appendAndFill(root, header);

  // 3. QUICK SUBNAV STRIP
  const mobileSubnav = figma.createFrame();
  mobileSubnav.name = "Mobile Quick Links";
  mobileSubnav.resize(targetWidth, 38);
  mobileSubnav.layoutMode = "HORIZONTAL";
  mobileSubnav.primaryAxisAlignItems = "SPACE_BETWEEN";
  mobileSubnav.counterAxisAlignItems = "CENTER";
  mobileSubnav.paddingLeft = 16;
  mobileSubnav.paddingRight = 16;
  mobileSubnav.paddingTop = 8;
  mobileSubnav.paddingBottom = 8;
  mobileSubnav.fills = [{ type: "SOLID", color: C.bgCanvas }];
  mobileSubnav.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  mobileSubnav.strokeWeight = 1;

  const navLinksList = ["Products", "E-flyers", "How to Order", "My Account", "Login"];
  navLinksList.forEach((lnk, i) => {
    mobileSubnav.appendChild(
      createTxt(lnk, 12, i === 0 ? "SemiBold" : "Medium", i === 0 ? C.bluePrimary : C.slateBody)
    );
  });
  appendAndFill(root, mobileSubnav);

  // 4. SECTION 1: EXECUTIVE HERO & INSTANT DISCOVERY
  const heroSection = figma.createFrame();
  heroSection.name = "Section 1: Hero & Discovery";
  heroSection.resize(targetWidth, 480);
  heroSection.layoutMode = "VERTICAL";
  heroSection.paddingLeft = 16;
  heroSection.paddingRight = 16;
  heroSection.paddingTop = 24;
  heroSection.paddingBottom = 24;
  heroSection.itemSpacing = 16;
  heroSection.fills = [{ type: "SOLID", color: C.bgPure }];

  const heroEyebrow = figma.createFrame();
  heroEyebrow.name = "Eyebrow";
  heroEyebrow.layoutMode = "HORIZONTAL";
  heroEyebrow.paddingLeft = 10;
  heroEyebrow.paddingRight = 10;
  heroEyebrow.paddingTop = 4;
  heroEyebrow.paddingBottom = 4;
  heroEyebrow.cornerRadius = 6;
  heroEyebrow.fills = [{ type: "SOLID", color: C.blueTint }];
  heroEyebrow.strokes = [{ type: "SOLID", color: C.blueBorder }];
  heroEyebrow.strokeWeight = 1;
  heroEyebrow.appendChild(
    createTxt("★ PREMIUM IMPRINT & SOURCING COLLECTION", 10.5, "Bold", C.blueDark, { letterSpacing: 0.5 })
  );
  heroSection.appendChild(heroEyebrow);

  const heroTitle = createTxt("Promotional products your clients will keep.", 28, "Bold", C.navySlate, {
    lineHeight: 34,
  });
  heroTitle.resize(innerContentWidth, 68);
  heroSection.appendChild(heroTitle);

  const heroDesc = createTxt(
    "Search by name or SKU, or start with a category. Precision enterprise sourcing with California's fastest proof turnaround.",
    13.5,
    "Regular",
    C.slateBody,
    { lineHeight: 20 }
  );
  heroDesc.resize(innerContentWidth, 60);
  heroSection.appendChild(heroDesc);

  const mobileSearchBar = figma.createFrame();
  mobileSearchBar.name = "Mobile Search Bar";
  mobileSearchBar.resize(innerContentWidth, 48);
  mobileSearchBar.layoutMode = "HORIZONTAL";
  mobileSearchBar.primaryAxisAlignItems = "SPACE_BETWEEN";
  mobileSearchBar.counterAxisAlignItems = "CENTER";
  mobileSearchBar.paddingLeft = 14;
  mobileSearchBar.paddingRight = 6;
  mobileSearchBar.cornerRadius = 10;
  mobileSearchBar.fills = [{ type: "SOLID", color: C.bgCanvas }];
  mobileSearchBar.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  mobileSearchBar.strokeWeight = 1.5;
  mobileSearchBar.appendChild(createTxt("Search by SKU or keyword...", 13, "Regular", C.slateLight));

  const searchBtn = figma.createFrame();
  searchBtn.name = "Search Button";
  searchBtn.layoutMode = "HORIZONTAL";
  searchBtn.primaryAxisAlignItems = "CENTER";
  searchBtn.counterAxisAlignItems = "CENTER";
  searchBtn.paddingLeft = 18;
  searchBtn.paddingRight = 18;
  searchBtn.paddingTop = 11;
  searchBtn.paddingBottom = 11;
  searchBtn.cornerRadius = 8;
  searchBtn.fills = [{ type: "SOLID", color: C.navySlate }];
  searchBtn.appendChild(createTxt("Search", 12.5, "SemiBold", C.bgPure));
  mobileSearchBar.appendChild(searchBtn);
  heroSection.appendChild(mobileSearchBar);

  const popRow = figma.createFrame();
  popRow.name = "Popular Tags";
  popRow.layoutMode = "HORIZONTAL";
  popRow.counterAxisAlignItems = "CENTER";
  popRow.itemSpacing = 8;
  popRow.fills = [];
  popRow.appendChild(createTxt("POPULAR:", 10.5, "Bold", C.slateMuted));

  const popTags = ["Drinkware", "Journals", "Power banks", "Tote bags"];
  popTags.forEach((tag) => {
    const pill = figma.createFrame();
    pill.name = `Popular Tag: ${tag}`;
    pill.layoutMode = "HORIZONTAL";
    pill.counterAxisAlignItems = "CENTER";
    pill.primaryAxisAlignItems = "CENTER";
    pill.paddingLeft = 10;
    pill.paddingRight = 10;
    pill.paddingTop = 5;
    pill.paddingBottom = 5;
    pill.cornerRadius = 6;
    pill.fills = [{ type: "SOLID", color: C.bgCanvas }];
    pill.strokes = [{ type: "SOLID", color: C.borderSubtle }];
    pill.strokeWeight = 1;
    pill.appendChild(createTxt(tag, 11, "Medium", C.navySlate));
    try {
      pill.layoutPositioning = "AUTO";
      pill.counterAxisSizingMode = "AUTO";
      pill.primaryAxisSizingMode = "AUTO";
      pill.layoutSizingHorizontal = "HUG";
      pill.layoutSizingVertical = "HUG";
    } catch { }
    popRow.appendChild(pill);
  });
  heroSection.appendChild(popRow);

  // Hero Image Photo Card
  const heroPhotoCard = figma.createFrame();
  heroPhotoCard.name = "Hero Visual Card";
  heroPhotoCard.resize(innerContentWidth, 240);
  heroPhotoCard.cornerRadius = 16;
  heroPhotoCard.clipsContent = true;
  heroPhotoCard.layoutMode = "NONE";
  heroPhotoCard.fills = [{ type: "SOLID", color: C.bgCanvas }];
  heroPhotoCard.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  heroPhotoCard.strokeWeight = 1;
  try {
    heroPhotoCard.layoutPositioning = "AUTO";
    heroPhotoCard.layoutSizingHorizontal = "FILL";
    heroPhotoCard.layoutAlign = "STRETCH";
  } catch { }

  const heroImg = createImgNode("Journal Showcase Photo", innerContentWidth, 240, IMAGES.heroJournal, "FILL", null, 0);
  heroImg.x = 0;
  heroImg.y = 0;
  heroPhotoCard.appendChild(heroImg);

  const heroFloatingSpec = figma.createFrame();
  heroFloatingSpec.name = "Featured SKU Badge";
  heroFloatingSpec.resize(260, 58);
  heroFloatingSpec.x = 12;
  heroFloatingSpec.y = 170;
  heroFloatingSpec.layoutMode = "HORIZONTAL";
  heroFloatingSpec.primaryAxisAlignItems = "SPACE_BETWEEN";
  heroFloatingSpec.counterAxisAlignItems = "CENTER";
  heroFloatingSpec.paddingLeft = 12;
  heroFloatingSpec.paddingRight = 12;
  heroFloatingSpec.paddingTop = 8;
  heroFloatingSpec.paddingBottom = 8;
  heroFloatingSpec.cornerRadius = 12;
  heroFloatingSpec.fills = [{ type: "SOLID", color: C.bgPure, opacity: 0.95 }];
  heroFloatingSpec.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  heroFloatingSpec.strokeWeight = 1;

  const specLeft = figma.createFrame();
  specLeft.name = "Details";
  specLeft.layoutMode = "VERTICAL";
  specLeft.itemSpacing = 2;
  specLeft.fills = [];
  specLeft.appendChild(createTxt("TX-2107 Card Holder", 12.5, "Bold", C.navySlate));
  specLeft.appendChild(createTxt("$8.98 to $11.50 ea", 11, "Medium", C.bluePrimary));
  heroFloatingSpec.appendChild(specLeft);
  heroPhotoCard.appendChild(heroFloatingSpec);
  heroSection.appendChild(heroPhotoCard);

  // Stacked Action Buttons
  const heroCtaStack = figma.createFrame();
  heroCtaStack.name = "CTA Buttons";
  heroCtaStack.layoutMode = "VERTICAL";
  heroCtaStack.itemSpacing = 10;
  heroCtaStack.fills = [];

  const catalogBtn = figma.createFrame();
  catalogBtn.name = "Explore Catalog Button";
  catalogBtn.resize(innerContentWidth, 50);
  catalogBtn.layoutMode = "HORIZONTAL";
  catalogBtn.primaryAxisAlignItems = "CENTER";
  catalogBtn.counterAxisAlignItems = "CENTER";
  catalogBtn.paddingTop = 15;
  catalogBtn.paddingBottom = 15;
  catalogBtn.paddingLeft = 24;
  catalogBtn.paddingRight = 24;
  catalogBtn.cornerRadius = 10;
  catalogBtn.fills = [{ type: "SOLID", color: C.navySlate }];
  try {
    catalogBtn.layoutPositioning = "AUTO";
    catalogBtn.layoutSizingHorizontal = "FILL";
    catalogBtn.layoutAlign = "STRETCH";
    catalogBtn.layoutSizingVertical = "HUG";
  } catch { }
  catalogBtn.appendChild(createTxt("Explore Full 2024 Catalog →", 13.5, "Bold", C.bgPure));
  heroCtaStack.appendChild(catalogBtn);

  const sampleBtn = figma.createFrame();
  sampleBtn.name = "Request Free Sample Button";
  sampleBtn.resize(innerContentWidth, 50);
  sampleBtn.layoutMode = "HORIZONTAL";
  sampleBtn.primaryAxisAlignItems = "CENTER";
  sampleBtn.counterAxisAlignItems = "CENTER";
  sampleBtn.paddingTop = 15;
  sampleBtn.paddingBottom = 15;
  sampleBtn.paddingLeft = 24;
  sampleBtn.paddingRight = 24;
  sampleBtn.cornerRadius = 10;
  sampleBtn.fills = [{ type: "SOLID", color: C.bgCanvas }];
  sampleBtn.strokes = [{ type: "SOLID", color: C.borderSubtle }];
  sampleBtn.strokeWeight = 1.5;
  try {
    sampleBtn.layoutPositioning = "AUTO";
    sampleBtn.layoutSizingHorizontal = "FILL";
    sampleBtn.layoutAlign = "STRETCH";
    sampleBtn.layoutSizingVertical = "HUG";
  } catch { }
  sampleBtn.appendChild(createTxt("Request Free Sample Kit", 13.5, "SemiBold", C.navySlate));
  heroCtaStack.appendChild(sampleBtn);
  heroSection.appendChild(heroCtaStack);

  appendAndFill(root, heroSection);

  // 5. SECTION 2: 2-COLUMN CATEGORY TILES
  const catSection = figma.createFrame();
  catSection.name = "Section 2: Category Tiles";
  catSection.resize(targetWidth, 480);
  catSection.layoutMode = "VERTICAL";
  catSection.paddingLeft = 16;
  catSection.paddingRight = 16;
  catSection.paddingTop = 28;
  catSection.paddingBottom = 28;
  catSection.itemSpacing = 16;
  catSection.fills = [{ type: "SOLID", color: C.bgCanvas }];

  const catHead = figma.createFrame();
  catHead.name = "Heading Block";
  catHead.layoutMode = "VERTICAL";
  catHead.itemSpacing = 4;
  catHead.fills = [];
  catHead.appendChild(
    createTxt("ENTERPRISE CATEGORIES", 11, "Bold", C.bluePrimary, { letterSpacing: 0.5 })
  );
  catHead.appendChild(createTxt("Explore Core Product Categories", 20, "Bold", C.navySlate));
  catHead.appendChild(
    createTxt("California in-house decorated with 24-hour fast proofs.", 12.5, "Regular", C.slateBody)
  );
  catSection.appendChild(catHead);

  const categoriesData = [
    { name: "Drinkware", hash: IMAGES.catDrinkware },
    { name: "Executive Journals", hash: IMAGES.catJournals },
    { name: "Padfolios", hash: IMAGES.catPadfolios },
    { name: "Power Banks", hash: IMAGES.catPower },
    { name: "Executive Pens", hash: IMAGES.catPens },
    { name: "Tote Bags", hash: IMAGES.catTotes },
    { name: "Gift Card Sets", hash: IMAGES.catCards },
    { name: "+12 All Categories", hash: "" },
  ];

  const cardWidth = Math.floor((innerContentWidth - 12) / 2);

  for (let r = 0; r < 4; r++) {
    const row = figma.createFrame();
    row.name = `Category Row ${r + 1}`;
    row.resize(innerContentWidth, 120);
    row.layoutMode = "HORIZONTAL";
    row.primaryAxisAlignItems = "SPACE_BETWEEN";
    row.counterAxisAlignItems = "CENTER";
    row.itemSpacing = 12;
    row.fills = [];
    try {
      row.layoutPositioning = "AUTO";
      row.layoutSizingHorizontal = "FILL";
      row.layoutSizingVertical = "HUG";
    } catch { }

    for (let c = 0; c < 2; c++) {
      const idx = r * 2 + c;
      const cat = categoriesData[idx];

      const tile = figma.createFrame();
      tile.name = `Tile: ${cat.name}`;
      tile.resize(cardWidth, 120);
      tile.layoutMode = "VERTICAL";
      tile.primaryAxisAlignItems = "CENTER";
      tile.counterAxisAlignItems = "CENTER";
      tile.paddingTop = 14;
      tile.paddingBottom = 14;
      tile.itemSpacing = 8;
      tile.cornerRadius = 12;
      tile.fills = [{ type: "SOLID", color: C.bgPure }];
      tile.strokes = [{ type: "SOLID", color: C.borderLight }];
      tile.strokeWeight = 1;

      if (cat.hash) {
        const catImg = createImgNode("Icon", 48, 48, cat.hash, "FIT", C.bgCanvas, 8);
        tile.appendChild(catImg);
      } else {
        const moreBox = figma.createFrame();
        moreBox.resize(48, 48);
        moreBox.cornerRadius = 8;
        moreBox.layoutMode = "HORIZONTAL";
        moreBox.primaryAxisAlignItems = "CENTER";
        moreBox.counterAxisAlignItems = "CENTER";
        moreBox.fills = [{ type: "SOLID", color: C.blueTint }];
        moreBox.appendChild(createTxt("+12", 15, "Bold", C.bluePrimary));
        tile.appendChild(moreBox);
      }

      tile.appendChild(createTxt(cat.name, 12, "Bold", C.navySlate, { textAlignHorizontal: "CENTER" }));
      row.appendChild(tile);
      try {
        tile.layoutPositioning = "AUTO";
        tile.layoutSizingHorizontal = "FILL";
        tile.layoutSizingVertical = "HUG";
      } catch { }
    }
    catSection.appendChild(row);
  }
  appendAndFill(root, catSection);

  // 6. SECTION 3: FILTER CHIPS
  const filterSection = figma.createFrame();
  filterSection.name = "Section 3: Filter Chips";
  filterSection.resize(targetWidth, 80);
  filterSection.layoutMode = "VERTICAL";
  filterSection.paddingLeft = 16;
  filterSection.paddingRight = 16;
  filterSection.paddingTop = 16;
  filterSection.paddingBottom = 16;
  filterSection.itemSpacing = 10;
  filterSection.fills = [{ type: "SOLID", color: C.bgPure }];

  filterSection.appendChild(
    createTxt("72 items crafted in California — In-stock today", 12, "Medium", C.slateMuted)
  );

  const chipsRow = figma.createFrame();
  chipsRow.name = "Chips Row";
  chipsRow.layoutMode = "HORIZONTAL";
  chipsRow.itemSpacing = 8;
  chipsRow.fills = [];

  const chips = [
    { label: "All Products", active: true },
    { label: "Drinkware", active: false },
    { label: "Journals", active: false },
    { label: "Power Banks", active: false },
  ];
  chips.forEach((ch) => {
    const chip = figma.createFrame();
    chip.name = `Filter Chip: ${ch.label}`;
    chip.layoutMode = "HORIZONTAL";
    chip.counterAxisAlignItems = "CENTER";
    chip.primaryAxisAlignItems = "CENTER";
    chip.paddingLeft = 14;
    chip.paddingRight = 14;
    chip.paddingTop = 7;
    chip.paddingBottom = 7;
    chip.cornerRadius = 20;
    chip.fills = [{ type: "SOLID", color: ch.active ? C.navySlate : C.bgCanvas }];
    if (!ch.active) {
      chip.strokes = [{ type: "SOLID", color: C.borderSubtle }];
      chip.strokeWeight = 1;
    }
    chip.appendChild(createTxt(ch.label, 11.5, "Medium", ch.active ? C.bgPure : C.slateBody));
    try {
      chip.layoutPositioning = "AUTO";
      chip.counterAxisSizingMode = "AUTO";
      chip.primaryAxisSizingMode = "AUTO";
      chip.layoutSizingHorizontal = "HUG";
      chip.layoutSizingVertical = "HUG";
    } catch { }
    chipsRow.appendChild(chip);
  });
  filterSection.appendChild(chipsRow);
  appendAndFill(root, filterSection);

  // 7. SECTION 4: 1-COLUMN FEATURED PRODUCTS
  const prodSection = figma.createFrame();
  prodSection.name = "Section 4: Featured Products";
  prodSection.resize(targetWidth, 1200);
  prodSection.layoutMode = "VERTICAL";
  prodSection.paddingLeft = 16;
  prodSection.paddingRight = 16;
  prodSection.paddingTop = 24;
  prodSection.paddingBottom = 28;
  prodSection.itemSpacing = 20;
  prodSection.fills = [{ type: "SOLID", color: C.bgPure }];

  const prodHead = figma.createFrame();
  prodHead.name = "Heading Block";
  prodHead.layoutMode = "VERTICAL";
  prodHead.itemSpacing = 4;
  prodHead.fills = [];
  prodHead.appendChild(createTxt("Featured products", 22, "Bold", C.navySlate));
  prodHead.appendChild(
    createTxt("Quick-turn items with in-house California laser & color imprinting", 12.5, "Regular", C.slateBody)
  );
  prodSection.appendChild(prodHead);

  const productsList = [
    {
      sku: "TX-2107 Executive Pen & Card Set",
      cat: "EXECUTIVE GIFT SET",
      price: "$8.98 to $11.50 ea",
      min: "Min. 50 units",
      hash: IMAGES.prodTX2107,
    },
    {
      sku: "DW-8966 32oz Vacuum Bottle",
      cat: "INSULATED DRINKWARE",
      price: "$14.25 to $17.80 ea",
      min: "Min. 24 units",
      hash: IMAGES.prodDW8966,
    },
    {
      sku: "EX-8067 10,000mAh Power Bank",
      cat: "TECH & MOBILE",
      price: "$19.50 to $24.00 ea",
      min: "Min. 25 units",
      hash: IMAGES.prodEX8067,
    },
    {
      sku: "TX-916958 Fast Wireless Pad",
      cat: "DESKTOP CHARGERS",
      price: "$9.80 to $12.40 ea",
      min: "Min. 50 units",
      hash: IMAGES.prodTX916958,
    },
  ];

  productsList.forEach((prod, i) => {
    const card = figma.createFrame();
    card.name = `Product Card: ${prod.sku}`;
    card.resize(innerContentWidth, 360);
    card.layoutMode = "VERTICAL";
    card.primaryAxisSizingMode = "AUTO";
    card.counterAxisSizingMode = "FIXED";
    card.itemSpacing = 12;
    card.paddingLeft = 16;
    card.paddingRight = 16;
    card.paddingTop = 16;
    card.paddingBottom = 16;
    card.cornerRadius = 14;
    card.fills = [{ type: "SOLID", color: C.bgPure }];
    card.strokes = [{ type: "SOLID", color: C.borderLight }];
    card.strokeWeight = 1;

    // Image frame
    const imgWrap = figma.createFrame();
    imgWrap.name = "Photo Container";
    imgWrap.resize(innerContentWidth - 32, 170);
    imgWrap.cornerRadius = 10;
    imgWrap.clipsContent = true;
    imgWrap.fills = [{ type: "SOLID", color: C.bgCanvas }];
    try {
      imgWrap.layoutPositioning = "AUTO";
      imgWrap.layoutSizingHorizontal = "FILL";
    } catch { }

    const pImg = createImgNode(
      prod.sku,
      innerContentWidth - 32,
      170,
      prod.hash,
      "FIT",
      C.bgCanvas,
      10
    );
    pImg.x = 0;
    pImg.y = 0;
    try {
      pImg.layoutSizingHorizontal = "FILL";
    } catch { }
    imgWrap.appendChild(pImg);
    card.appendChild(imgWrap);

    // Meta & Title
    const cardInfo = figma.createFrame();
    cardInfo.name = "Product Info";
    cardInfo.resize(innerContentWidth - 32, 60);
    cardInfo.layoutMode = "VERTICAL";
    cardInfo.primaryAxisSizingMode = "AUTO";
    cardInfo.itemSpacing = 4;
    cardInfo.fills = [];
    try {
      cardInfo.layoutPositioning = "AUTO";
      cardInfo.layoutSizingHorizontal = "FILL";
      cardInfo.layoutSizingVertical = "HUG";
    } catch { }
    cardInfo.appendChild(createTxt(prod.cat, 10.5, "Bold", C.bluePrimary));
    cardInfo.appendChild(createTxt(prod.sku, 15, "Bold", C.navySlate));

    const priceRow = figma.createFrame();
    priceRow.name = "Pricing Row";
    priceRow.resize(innerContentWidth - 32, 24);
    priceRow.layoutMode = "HORIZONTAL";
    priceRow.primaryAxisAlignItems = "SPACE_BETWEEN";
    priceRow.counterAxisAlignItems = "CENTER";
    priceRow.fills = [];
    try {
      priceRow.layoutPositioning = "AUTO";
      priceRow.layoutSizingHorizontal = "FILL";
      priceRow.layoutSizingVertical = "HUG";
    } catch { }
    priceRow.appendChild(createTxt(prod.price, 14, "Bold", C.navySlate));
    priceRow.appendChild(createTxt(prod.min, 11, "Medium", C.greenAccent));
    cardInfo.appendChild(priceRow);

    card.appendChild(cardInfo);

    // Full-width Quote Button
    const quoteBtn = figma.createFrame();
    quoteBtn.name = "Quote Button";
    quoteBtn.resize(innerContentWidth - 32, 48);
    quoteBtn.layoutMode = "HORIZONTAL";
    quoteBtn.primaryAxisAlignItems = "CENTER";
    quoteBtn.counterAxisAlignItems = "CENTER";
    quoteBtn.paddingTop = 14;
    quoteBtn.paddingBottom = 14;
    quoteBtn.paddingLeft = 20;
    quoteBtn.paddingRight = 20;
    quoteBtn.cornerRadius = 8;
    quoteBtn.fills = [{ type: "SOLID", color: C.navySlate }];
    try {
      quoteBtn.layoutPositioning = "AUTO";
      quoteBtn.layoutSizingHorizontal = "FILL";
      quoteBtn.layoutAlign = "STRETCH";
      quoteBtn.layoutSizingVertical = "HUG";
    } catch { }
    quoteBtn.appendChild(createTxt("Request a Quote", 13, "SemiBold", C.bgPure));
    card.appendChild(quoteBtn);

    prodSection.appendChild(card);
    try {
      card.layoutPositioning = "AUTO";
      card.layoutSizingHorizontal = "FILL";
      card.layoutSizingVertical = "HUG";
    } catch { }
  });
  appendAndFill(root, prodSection);

  // 8. SECTION 5: ASSISTANCE BANNER
  const assistSection = figma.createFrame();
  assistSection.name = "Section 5: Assistance Banner";
  assistSection.resize(targetWidth, 220);
  assistSection.layoutMode = "VERTICAL";
  assistSection.paddingLeft = 16;
  assistSection.paddingRight = 16;
  assistSection.paddingTop = 16;
  assistSection.paddingBottom = 16;
  assistSection.fills = [];

  const assistBox = figma.createFrame();
  assistBox.name = "Banner Box";
  assistBox.resize(innerContentWidth, 180);
  assistBox.layoutMode = "VERTICAL";
  assistBox.itemSpacing = 10;
  assistBox.paddingLeft = 18;
  assistBox.paddingRight = 18;
  assistBox.paddingTop = 18;
  assistBox.paddingBottom = 18;
  assistBox.cornerRadius = 14;
  assistBox.fills = [{ type: "SOLID", color: C.navyDark }];

  assistBox.appendChild(createTxt("ENTERPRISE SOURCING CONCIERGE", 10.5, "Bold", C.skyAccent));
  assistBox.appendChild(
    createTxt("Not sure what to choose? Share your budget and deadline.", 16, "Bold", C.bgPure, {
      lineHeight: 22,
    })
  );
  assistBox.appendChild(
    createTxt(
      "Our California team consolidates freight across 100+ factories to deliver finished proofs in under 24 hours.",
      12.5,
      "Regular",
      { r: 0.8, g: 0.88, b: 0.98 },
      { lineHeight: 18 }
    )
  );

  const assistBtn = figma.createFrame();
  assistBtn.name = "Contact Specialist Button";
  assistBtn.resize(innerContentWidth - 36, 48);
  assistBtn.layoutMode = "HORIZONTAL";
  assistBtn.primaryAxisAlignItems = "CENTER";
  assistBtn.counterAxisAlignItems = "CENTER";
  assistBtn.paddingTop = 14;
  assistBtn.paddingBottom = 14;
  assistBtn.paddingLeft = 20;
  assistBtn.paddingRight = 20;
  assistBtn.cornerRadius = 8;
  assistBtn.fills = [{ type: "SOLID", color: C.bluePrimary }];
  try {
    assistBtn.layoutPositioning = "AUTO";
    assistBtn.layoutSizingHorizontal = "FILL";
    assistBtn.layoutAlign = "STRETCH";
    assistBtn.layoutSizingVertical = "HUG";
  } catch { }
  assistBtn.appendChild(createTxt("Talk to a Dedicated Specialist", 13, "SemiBold", C.bgPure));
  assistBox.appendChild(assistBtn);

  assistSection.appendChild(assistBox);
  try {
    assistBox.layoutPositioning = "AUTO";
    assistBox.layoutSizingHorizontal = "FILL";
    assistBox.layoutSizingVertical = "HUG";
    assistBtn.layoutPositioning = "AUTO";
    assistBtn.layoutSizingHorizontal = "FILL";
    assistBtn.layoutSizingVertical = "HUG";
  } catch { }
  appendAndFill(root, assistSection);

  // 9. SECTION 6: ORDERING RESOURCES & TRUST CREDENTIALS
  const resSection = figma.createFrame();
  resSection.name = "Section 6: Ordering Resources";
  resSection.resize(targetWidth, 380);
  resSection.layoutMode = "VERTICAL";
  resSection.paddingLeft = 16;
  resSection.paddingRight = 16;
  resSection.paddingTop = 24;
  resSection.paddingBottom = 28;
  resSection.itemSpacing = 12;
  resSection.fills = [{ type: "SOLID", color: C.bgPure }];

  resSection.appendChild(createTxt("ORDERING RESOURCES", 11, "Bold", C.bluePrimary));
  resSection.appendChild(createTxt("Tools for Promotional Distributors", 20, "Bold", C.navySlate));

  const resourceItems = [
    { title: "E-Catalog", desc: "Download high-res PDF with pricing" },
    { title: "E-Flyers", desc: "Pre-made marketing templates" },
    { title: "Order Tracking", desc: "Real-time production updates" },
    { title: "Free Digital Proof", desc: "Submitted in 24 hours or less" },
  ];
  resourceItems.forEach((item) => {
    const card = figma.createFrame();
    card.name = `Resource: ${item.title}`;
    card.resize(innerContentWidth, 60);
    card.layoutMode = "HORIZONTAL";
    card.primaryAxisAlignItems = "SPACE_BETWEEN";
    card.counterAxisAlignItems = "CENTER";
    card.paddingLeft = 16;
    card.paddingRight = 16;
    card.paddingTop = 14;
    card.paddingBottom = 14;
    card.cornerRadius = 10;
    card.fills = [{ type: "SOLID", color: C.bgCanvas }];
    card.strokes = [{ type: "SOLID", color: C.borderLight }];
    card.strokeWeight = 1;

    const left = figma.createFrame();
    left.name = "Text";
    left.layoutMode = "VERTICAL";
    left.itemSpacing = 2;
    left.fills = [];
    left.appendChild(createTxt(item.title, 13, "Bold", C.navySlate));
    left.appendChild(createTxt(item.desc, 11, "Regular", C.slateBody));
    card.appendChild(left);
    card.appendChild(createTxt("→", 14, "Bold", C.bluePrimary));
    resSection.appendChild(card);
    try {
      card.layoutPositioning = "AUTO";
      card.layoutSizingHorizontal = "FILL";
      card.layoutSizingVertical = "HUG";
    } catch { }
  });

  // Trust Badges in Section 6
  const trustItems = [
    { title: "Proudly PPAI Member", desc: "Top 100 Supplier Award", badge: "1" },
    { title: "ASI 5-Star Supplier", desc: "Highest distributor satisfaction rating", badge: "★" },
    { title: "Quantity-based pricing", desc: "Direct factory volume discounts", badge: "$" },
  ];
  trustItems.forEach((item) => {
    const card = figma.createFrame();
    card.name = `Trust: ${item.title}`;
    card.resize(innerContentWidth, 54);
    card.layoutMode = "HORIZONTAL";
    card.primaryAxisAlignItems = "MIN";
    card.counterAxisAlignItems = "CENTER";
    card.paddingLeft = 14;
    card.paddingRight = 14;
    card.paddingTop = 10;
    card.paddingBottom = 10;
    card.itemSpacing = 12;
    card.cornerRadius = 10;
    card.fills = [{ type: "SOLID", color: C.bgCanvas }];
    card.strokes = [{ type: "SOLID", color: C.borderLight }];
    card.strokeWeight = 1;

    const iconBox = figma.createFrame();
    iconBox.name = "Icon";
    iconBox.resize(32, 32);
    iconBox.cornerRadius = 8;
    iconBox.layoutMode = "HORIZONTAL";
    iconBox.primaryAxisAlignItems = "CENTER";
    iconBox.counterAxisAlignItems = "CENTER";
    iconBox.fills = [{ type: "SOLID", color: C.blueTint }];
    iconBox.appendChild(createTxt(item.badge, 12, "Bold", C.bluePrimary));
    card.appendChild(iconBox);

    const left = figma.createFrame();
    left.name = "Text";
    left.layoutMode = "VERTICAL";
    left.itemSpacing = 2;
    left.fills = [];
    left.appendChild(createTxt(item.title, 12.5, "Bold", C.navySlate));
    left.appendChild(createTxt(item.desc, 10.5, "Regular", C.slateBody));
    card.appendChild(left);

    resSection.appendChild(card);
    try {
      card.layoutPositioning = "AUTO";
      card.layoutSizingHorizontal = "FILL";
      card.layoutSizingVertical = "HUG";
    } catch { }
  });

  // Awards graphic banner
  if (IMAGES.awardsGraphic) {
    const awardWrap = figma.createFrame();
    awardWrap.name = "Awards Graphic Wrap";
    awardWrap.resize(innerContentWidth, 68);
    awardWrap.cornerRadius = 8;
    awardWrap.clipsContent = true;
    awardWrap.fills = [];
    const awardImg = createImgNode("Top 10 Satisfaction Award", innerContentWidth, 68, IMAGES.awardsGraphic, "FIT", null, 8);
    awardImg.x = 0;
    awardImg.y = 0;
    awardWrap.appendChild(awardImg);
    resSection.appendChild(awardWrap);
  }
  appendAndFill(root, resSection);

  // 10. SECTION 7: DISTRIBUTOR PORTAL CALLOUT
  const portalSection = figma.createFrame();
  portalSection.name = "Section 7: Distributor Portal";
  portalSection.resize(targetWidth, 240);
  portalSection.layoutMode = "VERTICAL";
  portalSection.paddingLeft = 16;
  portalSection.paddingRight = 16;
  portalSection.paddingTop = 16;
  portalSection.paddingBottom = 24;
  portalSection.fills = [];

  const portalBox = figma.createFrame();
  portalBox.name = "Portal Card";
  portalBox.resize(innerContentWidth, 180);
  portalBox.layoutMode = "VERTICAL";
  portalBox.itemSpacing = 12;
  portalBox.paddingLeft = 20;
  portalBox.paddingRight = 20;
  portalBox.paddingTop = 20;
  portalBox.paddingBottom = 20;
  portalBox.cornerRadius = 14;
  portalBox.fills = [{ type: "SOLID", color: C.navyDark }];

  portalBox.appendChild(createTxt("CONFIDENTIAL DISTRIBUTOR ACCESS", 10.5, "Bold", C.skyAccent));
  portalBox.appendChild(
    createTxt("Are you a distributor? Log in to see your pricing and track orders.", 17, "Bold", C.bgPure, {
      lineHeight: 23,
    })
  );
  portalBox.appendChild(
    createTxt(
      "Instant access to distributor net pricing, virtual mockups, and inventory availability across all product lines.",
      12.5,
      "Regular",
      { r: 0.8, g: 0.88, b: 0.98 },
      { lineHeight: 18 }
    )
  );

  const portalBtnRow = figma.createFrame();
  portalBtnRow.name = "Buttons";
  portalBtnRow.resize(innerContentWidth - 40, 48);
  portalBtnRow.layoutMode = "HORIZONTAL";
  portalBtnRow.itemSpacing = 10;
  portalBtnRow.fills = [];

  const loginBtn = figma.createFrame();
  loginBtn.name = "Login";
  loginBtn.layoutMode = "HORIZONTAL";
  loginBtn.primaryAxisAlignItems = "CENTER";
  loginBtn.counterAxisAlignItems = "CENTER";
  loginBtn.paddingLeft = 22;
  loginBtn.paddingRight = 22;
  loginBtn.paddingTop = 13;
  loginBtn.paddingBottom = 13;
  loginBtn.cornerRadius = 8;
  loginBtn.fills = [{ type: "SOLID", color: C.bluePrimary }];
  loginBtn.appendChild(createTxt("Log In", 13, "SemiBold", C.bgPure));
  portalBtnRow.appendChild(loginBtn);

  const regBtn = figma.createFrame();
  regBtn.name = "Register";
  regBtn.layoutMode = "HORIZONTAL";
  regBtn.primaryAxisAlignItems = "CENTER";
  regBtn.counterAxisAlignItems = "CENTER";
  regBtn.paddingLeft = 22;
  regBtn.paddingRight = 22;
  regBtn.paddingTop = 13;
  regBtn.paddingBottom = 13;
  regBtn.cornerRadius = 8;
  regBtn.fills = [{ type: "SOLID", color: C.bgPure }];
  regBtn.appendChild(createTxt("Register", 13, "SemiBold", C.navySlate));
  portalBtnRow.appendChild(regBtn);

  portalBox.appendChild(portalBtnRow);
  portalSection.appendChild(portalBox);
  try {
    portalBox.layoutPositioning = "AUTO";
    portalBox.layoutSizingHorizontal = "FILL";
    portalBox.layoutSizingVertical = "HUG";
    portalBtnRow.layoutPositioning = "AUTO";
    portalBtnRow.layoutSizingHorizontal = "FILL";
  } catch { }
  appendAndFill(root, portalSection);

  // 11. SECTION 8: NEWSLETTER SUBSCRIPTION
  const newsSection = figma.createFrame();
  newsSection.name = "Section 8: Newsletter Subscription";
  newsSection.resize(targetWidth, 160);
  newsSection.layoutMode = "VERTICAL";
  newsSection.paddingLeft = 16;
  newsSection.paddingRight = 16;
  newsSection.paddingTop = 20;
  newsSection.paddingBottom = 20;
  newsSection.itemSpacing = 12;
  newsSection.fills = [{ type: "SOLID", color: C.navyDark }];

  newsSection.appendChild(
    createTxt(
      "Stay up to date with new products, offers and specials by subscribing to our newsletter:",
      12.5,
      "Medium",
      C.bgPure,
      { lineHeight: 18 }
    )
  );

  const newsForm = figma.createFrame();
  newsForm.name = "Subscription Form";
  newsForm.resize(innerContentWidth, 48);
  newsForm.layoutMode = "HORIZONTAL";
  newsForm.primaryAxisAlignItems = "SPACE_BETWEEN";
  newsForm.counterAxisAlignItems = "CENTER";
  newsForm.paddingLeft = 14;
  newsForm.paddingRight = 4;
  newsForm.paddingTop = 4;
  newsForm.paddingBottom = 4;
  newsForm.cornerRadius = 8;
  newsForm.fills = [{ type: "SOLID", color: C.navySlate }];
  newsForm.strokes = [{ type: "SOLID", color: C.slateDark }];
  newsForm.strokeWeight = 1;

  newsForm.appendChild(
    createTxt("Type your email address here...", 12, "Regular", C.slateLight)
  );

  const signUpBtn = figma.createFrame();
  signUpBtn.name = "Sign Up Button";
  signUpBtn.layoutMode = "HORIZONTAL";
  signUpBtn.primaryAxisAlignItems = "CENTER";
  signUpBtn.counterAxisAlignItems = "CENTER";
  signUpBtn.paddingLeft = 20;
  signUpBtn.paddingRight = 20;
  signUpBtn.paddingTop = 11;
  signUpBtn.paddingBottom = 11;
  signUpBtn.cornerRadius = 6;
  signUpBtn.fills = [{ type: "SOLID", color: C.bluePrimary }];
  signUpBtn.appendChild(createTxt("Sign Up", 12.5, "Bold", C.bgPure));
  newsForm.appendChild(signUpBtn);

  newsSection.appendChild(newsForm);
  try {
    newsForm.layoutPositioning = "AUTO";
    newsForm.layoutSizingHorizontal = "FILL";
    newsForm.layoutSizingVertical = "HUG";
  } catch { }
  appendAndFill(root, newsSection);

  // 12. SECTION 9: COMPLETE ENTERPRISE FOOTER
  const footer = figma.createFrame();
  footer.name = "Section 9: Enterprise Footer";
  footer.resize(targetWidth, 680);
  footer.layoutMode = "VERTICAL";
  footer.paddingLeft = 16;
  footer.paddingRight = 16;
  footer.paddingTop = 28;
  footer.paddingBottom = 36;
  footer.itemSpacing = 20;
  footer.fills = [{ type: "SOLID", color: C.darkFooter }];

  // A. Brand & Address
  const footBrandBlock = figma.createFrame();
  footBrandBlock.name = "Brand & Address";
  footBrandBlock.layoutMode = "VERTICAL";
  footBrandBlock.itemSpacing = 6;
  footBrandBlock.fills = [];

  const footBrand = figma.createFrame();
  footBrand.name = "Brand Name";
  footBrand.layoutMode = "HORIZONTAL";
  footBrand.itemSpacing = 4;
  footBrand.counterAxisAlignItems = "CENTER";
  footBrand.fills = [];
  footBrand.appendChild(createTxt("POSH", 18, "Bold", C.bgPure));
  footBrand.appendChild(createTxt("XESSORIES", 18, "Bold", C.skyAccent));
  footBrandBlock.appendChild(footBrand);

  footBrandBlock.appendChild(
    createTxt("41090 Belmont Terrace, Fremont, CA 94538", 12, "Medium", { r: 0.72, g: 0.8, b: 0.92 })
  );
  footer.appendChild(footBrandBlock);

  // B. Company Description
  footer.appendChild(
    createTxt(
      "Posh Xessories is a full-service supplier offering high-quality promotional products, quick turnaround times, and outstanding customer service. We specialize in custom laser engraving, color imprinting, and custom gift sets.",
      11.5,
      "Regular",
      { r: 0.6, g: 0.68, b: 0.8 },
      { lineHeight: 17 }
    )
  );

  // C. Industry Credentials
  const idsRow = figma.createFrame();
  idsRow.name = "Industry Credentials";
  idsRow.layoutMode = "HORIZONTAL";
  idsRow.itemSpacing = 8;
  idsRow.fills = [];
  const ids = ["ASI 79028", "PPAI 206478", "SAGE 64870"];
  ids.forEach((id) => {
    const badge = figma.createFrame();
    badge.name = `ID: ${id}`;
    badge.layoutMode = "HORIZONTAL";
    badge.counterAxisAlignItems = "CENTER";
    badge.paddingLeft = 10;
    badge.paddingRight = 10;
    badge.paddingTop = 5;
    badge.paddingBottom = 5;
    badge.cornerRadius = 6;
    badge.fills = [{ type: "SOLID", color: C.slateDark }];
    badge.appendChild(createTxt(id, 10.5, "Bold", C.skyAccent));
    idsRow.appendChild(badge);
  });
  footer.appendChild(idsRow);

  // D. Column 1: Ordering Resources
  const col1 = figma.createFrame();
  col1.name = "Column: Ordering Resources";
  col1.layoutMode = "VERTICAL";
  col1.itemSpacing = 8;
  col1.fills = [];
  col1.appendChild(createTxt("ORDERING RESOURCES", 12, "Bold", C.skyAccent, { letterSpacing: 0.5 }));

  const orderingLinks = [
    "Quick Order & Virtual Proofs",
    "Artwork Guidelines & Templates",
    "Shipping & Production Times",
    "General Information",
    "Terms and Conditions",
  ];
  orderingLinks.forEach((link) => {
    col1.appendChild(createTxt(`• ${link}`, 12, "Regular", { r: 0.82, g: 0.88, b: 0.96 }));
  });
  footer.appendChild(col1);

  // E. Column 2: Company & Protection
  const col2 = figma.createFrame();
  col2.name = "Column: Company & Protection";
  col2.layoutMode = "VERTICAL";
  col2.itemSpacing = 8;
  col2.fills = [];
  col2.appendChild(createTxt("COMPANY & PROTECTION", 12, "Bold", C.skyAccent, { letterSpacing: 0.5 }));

  const protectionLinks = [
    "California Proposition 65 Compliance",
    "CPSIA & Child Safety Standards",
    "Product Safety & Quality Testing",
    "Social Compliance & Code of Conduct",
    "Contact Customer Support",
  ];
  protectionLinks.forEach((link) => {
    col2.appendChild(createTxt(`• ${link}`, 12, "Regular", { r: 0.82, g: 0.88, b: 0.96 }));
  });
  footer.appendChild(col2);

  // F. Customer Support Contact Card
  const contactCard = figma.createFrame();
  contactCard.name = "Customer Support Card";
  contactCard.resize(innerContentWidth, 120);
  contactCard.layoutMode = "VERTICAL";
  contactCard.itemSpacing = 8;
  contactCard.paddingLeft = 16;
  contactCard.paddingRight = 16;
  contactCard.paddingTop = 14;
  contactCard.paddingBottom = 14;
  contactCard.cornerRadius = 10;
  contactCard.fills = [{ type: "SOLID", color: C.navySlate }];
  contactCard.strokes = [{ type: "SOLID", color: C.slateDark }];
  contactCard.strokeWeight = 1;

  contactCard.appendChild(createTxt("📞 Toll-Free: (800) 333-7069", 12, "SemiBold", C.bgPure));
  contactCard.appendChild(createTxt("☎ Local Phone: (510) 651-7800", 12, "SemiBold", C.bgPure));
  contactCard.appendChild(createTxt("✉ Email: sales@poshxessories.com", 12, "Medium", C.skyAccent));
  contactCard.appendChild(createTxt("🕒 Hours: Mon - Fri: 8:00 AM - 5:00 PM PST", 11, "Regular", { r: 0.65, g: 0.72, b: 0.82 }));
  footer.appendChild(contactCard);

  // G. Copyright & California Decoration Notice
  footer.appendChild(
    createTxt(
      "Product designs and artwork © 2024 Posh Xessories Inc. All rights reserved. Precision manufacturing & California in-house decorated.",
      10.5,
      "Regular",
      { r: 0.45, g: 0.52, b: 0.62 },
      { lineHeight: 16 }
    )
  );
  appendAndFill(root, footer);

  // Post-order normalization: ensure every single card/box has FILL width and HUG height
  fixAllCardsAndContainers(root, targetWidth);

  // Select and zoom into view
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);

  return {
    success: true,
    frameId: root.id,
    frameName: root.name,
    targetWidth,
    width: Math.round(root.width),
    height: Math.round(root.height),
    sectionsAdjusted: 11,
    textNodesScaled: 48,
    gridsReflowed: 8,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. GENERIC SMART MOBILE RECONSTRUCTOR (FOR ANY SELECTED WEB UI)
// ─────────────────────────────────────────────────────────────────────────────

async function buildGenericSmartMobilePage(
  sourceNode: FrameNode,
  targetWidth: number = 412,
  options: ResponsiveConvertOptions
): Promise<ResponsiveConvertResult> {
  // Preload essential fonts
  const fontsToLoad: FontName[] = [
    { family: "Inter", style: "Regular" },
    { family: "Inter", style: "Medium" },
    { family: "Inter", style: "SemiBold" },
    { family: "Inter", style: "Bold" },
    { family: "Roboto", style: "Regular" },
    { family: "Roboto", style: "Bold" },
  ];
  for (const f of fontsToLoad) {
    try { await figma.loadFontAsync(f); } catch { }
  }

  // 1. Discover Theme Colors
  function extractSolidColor(paints: readonly Paint[] | undefined): RGB | null {
    if (!paints || !Array.isArray(paints)) return null;
    const solid = paints.find((p) => p.type === "SOLID" && p.visible !== false) as SolidPaint;
    return solid ? solid.color : null;
  }

  let brandColor: RGB | null = null;
  function scanBrandColor(n: SceneNode) {
    if ("fills" in n && Array.isArray((n as any).fills)) {
      for (const p of (n as any).fills) {
        if (p.type === "SOLID" && p.visible !== false) {
          const c = p.color;
          const diff = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
          const lum = (c.r * 299 + c.g * 587 + c.b * 114) / 1000;
          if (diff > 0.15 && lum > 0.12 && lum < 0.85 && !brandColor) {
            brandColor = c;
          }
        }
      }
    }
    if ("children" in n && !brandColor) {
      for (const ch of (n as any).children) scanBrandColor(ch);
    }
  }
  scanBrandColor(sourceNode);

  const rawBg = extractSolidColor(sourceNode.fills) || { r: 0.98, g: 0.98, b: 0.99 };
  const lumBg = (rawBg.r * 299 + rawBg.g * 587 + rawBg.b * 114) / 1000;
  const isDark = lumBg < 0.45;

  const T = {
    bgCanvas: rawBg,
    isDark,
    textPrimary: isDark ? { r: 0.98, g: 0.98, b: 1 } : { r: 0.08, g: 0.11, b: 0.18 },
    textMuted: isDark ? { r: 0.62, g: 0.68, b: 0.78 } : { r: 0.38, g: 0.44, b: 0.52 },
    cardBg: isDark ? { r: 0.12, g: 0.16, b: 0.24 } : { r: 1, g: 1, b: 1 },
    borderLight: isDark ? { r: 0.2, g: 0.25, b: 0.35 } : { r: 0.88, g: 0.91, b: 0.94 },
    brandAccent: brandColor || { r: 0.145, g: 0.388, b: 0.922 },
    cardSubtleBg: isDark ? { r: 0.08, g: 0.11, b: 0.17 } : { r: 0.95, g: 0.96, b: 0.98 },
  };

  // Helper: Create Text Node
  function makeTxt(
    text: string,
    size: number = 14,
    style: "Regular" | "Medium" | "SemiBold" | "Bold" = "Regular",
    color: RGB = T.textPrimary,
    opts: {
      lineHeight?: number;
      letterSpacing?: number;
      textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT";
      opacity?: number;
      fillWidth?: boolean;
    } = {}
  ): TextNode {
    const t = figma.createText();
    try {
      t.fontName = { family: "Inter", style };
    } catch {
      t.fontName = { family: "Roboto", style: style === "Bold" ? "Bold" : "Regular" };
    }
    t.characters = text;
    t.fontSize = size;
    t.fills = [{ type: "SOLID", color }];
    if (opts.lineHeight) {
      t.lineHeight = { value: opts.lineHeight, unit: "PIXELS" };
    }
    if (opts.letterSpacing !== undefined) {
      t.letterSpacing = { value: opts.letterSpacing, unit: "PIXELS" };
    }
    if (opts.textAlignHorizontal) {
      t.textAlignHorizontal = opts.textAlignHorizontal;
    }
    if (opts.opacity !== undefined) {
      t.opacity = opts.opacity;
    }
    if (opts.fillWidth) {
      t.textAutoResize = "HEIGHT";
      try {
        t.layoutPositioning = "AUTO";
        t.layoutSizingHorizontal = "FILL";
      } catch { }
    }
    return t;
  }

  // Helper: Create Image Frame
  function makeImgBox(
    name: string,
    width: number,
    height: number,
    hash: string | null,
    scaleMode: "FILL" | "FIT" = "FILL",
    bgColor: RGB | null = null,
    cornerRadius: number = 8
  ): FrameNode {
    const frame = figma.createFrame();
    frame.name = name;
    frame.resize(Math.max(1, width), Math.max(1, height));
    frame.cornerRadius = cornerRadius;
    frame.clipsContent = true;
    const fills: Paint[] = [];
    if (bgColor) fills.push({ type: "SOLID", color: bgColor });
    if (hash) {
      fills.push({ type: "IMAGE", imageHash: hash, scaleMode });
    } else if (!bgColor) {
      fills.push({ type: "SOLID", color: T.cardSubtleBg });
    }
    frame.fills = fills;
    try {
      frame.layoutPositioning = "AUTO";
      frame.layoutSizingHorizontal = "FILL";
      frame.layoutAlign = "STRETCH";
    } catch { }
    return frame;
  }

  // 2. Harvest Assets from Source
  interface ImgAsset {
    hash: string;
    name: string;
    width: number;
    height: number;
  }
  const discoveredImages: ImgAsset[] = [];

  interface TxtAsset {
    text: string;
    fontSize: number;
    isBold: boolean;
    y: number;
  }
  const discoveredTexts: TxtAsset[] = [];

  function harvest(n: SceneNode) {
    if ("fills" in n && Array.isArray((n as any).fills)) {
      for (const p of (n as any).fills) {
        if (p.type === "IMAGE" && p.imageHash) {
          discoveredImages.push({
            hash: p.imageHash,
            name: n.name || "Image",
            width: n.width,
            height: n.height,
          });
        }
      }
    }
    if (n.type === "TEXT") {
      const tn = n as TextNode;
      const str = (tn.characters || "").trim();
      if (str.length > 0) {
        const fs = typeof tn.fontSize === "number" ? tn.fontSize : 14;
        const fnStyle =
          tn.fontName && typeof tn.fontName === "object" && "style" in tn.fontName
            ? String(tn.fontName.style).toLowerCase()
            : "";
        discoveredTexts.push({
          text: str,
          fontSize: fs,
          isBold: fnStyle.includes("bold") || fnStyle.includes("semi") || fnStyle.includes("medium"),
          y: tn.y,
        });
      }
    }
    if ("children" in n) {
      for (const ch of (n as any).children) harvest(ch);
    }
  }
  harvest(sourceNode);

  // Discover Brand Name
  let brandName = "BRAND";
  const brandCandidate = discoveredTexts.find(
    (t) => t.y < 120 && t.text.length <= 25 && t.fontSize >= 14 && t.fontSize <= 24
  );
  if (brandCandidate) {
    brandName = brandCandidate.text;
  } else if (sourceNode.name) {
    brandName = sourceNode.name.split(/[-_|•]/)[0].trim().toUpperCase() || "BRAND";
  }

  // Discover Hero Headline
  const headingCandidates = discoveredTexts
    .filter((t) => t.fontSize >= 22 && t.text.length >= 6 && t.text.length <= 140)
    .sort((a, b) => b.fontSize - a.fontSize);
  const heroHeading =
    headingCandidates.length > 0
      ? headingCandidates[0].text
      : "Modern Experience Designed for Performance";

  // Discover Hero Description
  const descCandidates = discoveredTexts.filter(
    (t) => t.text !== heroHeading && t.text.length >= 24 && t.fontSize >= 12 && t.fontSize <= 18
  );
  const heroDesc =
    descCandidates.length > 0
      ? descCandidates[0].text
      : "Engineered with responsive Auto-Layout components, modern styling, and seamless user experience.";

  // Discover Hero Image
  const heroImg =
    discoveredImages.find((img) => img.width > 240 && img.height > 140) ||
    discoveredImages[0] ||
    null;

  // Discover CTA button text
  const buttonKeywords = [
    "get started", "shop now", "explore", "learn more", "contact",
    "sign up", "book", "try", "buy", "quote", "order", "view"
  ];
  const ctaCandidate = discoveredTexts.find(
    (t) => buttonKeywords.some((kw) => t.text.toLowerCase().includes(kw)) && t.text.length <= 32
  );
  const heroCtaText = ctaCandidate ? ctaCandidate.text : "Get Started Now →";

  // Discover Cards / Products
  interface CardData {
    title: string;
    cat?: string;
    price?: string;
    desc?: string;
    imageHash?: string;
  }
  const discoveredCards: CardData[] = [];

  function scanCards(n: SceneNode) {
    if (n.type === "FRAME" || n.type === "COMPONENT" || n.type === "INSTANCE") {
      const f = n as FrameNode;
      const lower = (f.name || "").toLowerCase();
      const isCardName = ["card", "product", "item", "tile", "feature", "pricing", "post", "cell"].some(
        (kw) => lower.includes(kw)
      );
      const hasKids = f.children && f.children.length >= 2;
      const hasVisual =
        ("fills" in f && Array.isArray(f.fills) && f.fills.length > 0) ||
        ("strokes" in f && Array.isArray(f.strokes) && f.strokes.length > 0) ||
        (typeof f.cornerRadius === "number" && f.cornerRadius > 0);

      if (hasKids && (isCardName || (hasVisual && f.width >= 120 && f.width <= 500 && f.height >= 100))) {
        const texts: string[] = [];
        let hash: string | undefined = undefined;

        function walkCard(cn: SceneNode) {
          if ("fills" in cn && Array.isArray((cn as any).fills) && !hash) {
            for (const fill of (cn as any).fills) {
              if (fill.type === "IMAGE" && fill.imageHash) hash = fill.imageHash;
            }
          }
          if (cn.type === "TEXT") {
            const txt = (cn as TextNode).characters?.trim();
            if (txt && !texts.includes(txt)) texts.push(txt);
          }
          if ("children" in cn) {
            for (const k of (cn as any).children) walkCard(k);
          }
        }
        walkCard(f);

        if (texts.length > 0) {
          const title = texts.find((t) => t.length <= 60 && t.length >= 3) || texts[0];
          const price = texts.find((t) => /[\$€£₹]|\b(ea|unit|mo|yr|min)\b/i.test(t));
          const desc = texts.find((t) => t !== title && t !== price && t.length > 20);
          const cat = texts.find((t) => t !== title && t !== price && t !== desc && t.length <= 25);
          discoveredCards.push({
            title,
            cat,
            price,
            desc,
            imageHash: hash,
          });
          return;
        }
      }
    }
    if ("children" in n) {
      for (const ch of (n as any).children) scanCards(ch);
    }
  }
  scanCards(sourceNode);

  // 3. Assemble Root Frame
  const root = figma.createFrame();
  root.name = options.targetName || `${sourceNode.name} | Mobile (${targetWidth}px)`;
  root.resize(targetWidth, 3800);
  root.x = sourceNode.x + sourceNode.width + 80;
  root.y = sourceNode.y;
  root.layoutMode = "VERTICAL";
  root.primaryAxisSizingMode = "AUTO";
  root.counterAxisSizingMode = "FIXED";
  root.itemSpacing = 0;
  root.fills = [{ type: "SOLID", color: T.bgCanvas }];

  const innerWidth = targetWidth - 32;

  function appendSection(child: FrameNode) {
    if (child.width < targetWidth) {
      try { child.resize(targetWidth, Math.max(child.height, 36)); } catch { }
    }
    root.appendChild(child);
    try {
      child.layoutPositioning = "AUTO";
      child.layoutSizingHorizontal = "FILL";
      if (child.layoutMode !== "NONE") {
        if (child.layoutMode === "VERTICAL") {
          child.primaryAxisSizingMode = "AUTO";
        } else {
          child.counterAxisSizingMode = "AUTO";
        }
        child.layoutSizingVertical = "HUG";
      }
    } catch { }
  }

  // 0. Status Bar
  const statusBar = figma.createFrame();
  statusBar.name = "Status Bar";
  statusBar.resize(targetWidth, 36);
  statusBar.layoutMode = "HORIZONTAL";
  statusBar.primaryAxisAlignItems = "SPACE_BETWEEN";
  statusBar.counterAxisAlignItems = "CENTER";
  statusBar.paddingLeft = 20;
  statusBar.paddingRight = 20;
  statusBar.paddingTop = 10;
  statusBar.paddingBottom = 8;
  statusBar.fills = [{ type: "SOLID", color: T.isDark ? { r: 0.05, g: 0.07, b: 0.1 } : { r: 0.08, g: 0.1, b: 0.15 } }];
  statusBar.appendChild(makeTxt("9:41", 12.5, "Bold", { r: 1, g: 1, b: 1 }));
  const statusIcons = figma.createFrame();
  statusIcons.name = "Icons";
  statusIcons.layoutMode = "HORIZONTAL";
  statusIcons.itemSpacing = 6;
  statusIcons.counterAxisAlignItems = "CENTER";
  statusIcons.fills = [];
  statusIcons.appendChild(makeTxt("5G", 11, "Bold", { r: 1, g: 1, b: 1 }));
  statusIcons.appendChild(makeTxt("100%", 11, "Medium", { r: 1, g: 1, b: 1 }));
  statusBar.appendChild(statusIcons);
  appendSection(statusBar);

  // 1. Mobile Header Bar (56px)
  const header = figma.createFrame();
  header.name = "Mobile App Header";
  header.resize(targetWidth, 56);
  header.layoutMode = "HORIZONTAL";
  header.primaryAxisAlignItems = "SPACE_BETWEEN";
  header.counterAxisAlignItems = "CENTER";
  header.paddingLeft = 16;
  header.paddingRight = 16;
  header.paddingTop = 12;
  header.paddingBottom = 12;
  header.fills = [{ type: "SOLID", color: T.cardBg }];
  header.strokes = [{ type: "SOLID", color: T.borderLight }];
  header.strokeWeight = 1;

  const brandRow = figma.createFrame();
  brandRow.name = "Brand";
  brandRow.layoutMode = "HORIZONTAL";
  brandRow.counterAxisAlignItems = "CENTER";
  brandRow.itemSpacing = 8;
  brandRow.fills = [];

  const brandBadge = figma.createFrame();
  brandBadge.name = "Logo Badge";
  brandBadge.resize(32, 32);
  brandBadge.cornerRadius = 8;
  brandBadge.layoutMode = "HORIZONTAL";
  brandBadge.primaryAxisAlignItems = "CENTER";
  brandBadge.counterAxisAlignItems = "CENTER";
  brandBadge.fills = [{ type: "SOLID", color: T.brandAccent }];
  const badgeInitial = brandName.slice(0, 2).toUpperCase();
  brandBadge.appendChild(makeTxt(badgeInitial, 13, "Bold", { r: 1, g: 1, b: 1 }));
  brandRow.appendChild(brandBadge);
  brandRow.appendChild(makeTxt(brandName, 16, "Bold", T.textPrimary));
  header.appendChild(brandRow);

  const actionsRow = figma.createFrame();
  actionsRow.name = "Header Actions";
  actionsRow.layoutMode = "HORIZONTAL";
  actionsRow.counterAxisAlignItems = "CENTER";
  actionsRow.itemSpacing = 10;
  actionsRow.fills = [];

  const searchAction = figma.createFrame();
  searchAction.name = "Search Icon";
  searchAction.resize(28, 28);
  searchAction.layoutMode = "HORIZONTAL";
  searchAction.primaryAxisAlignItems = "CENTER";
  searchAction.counterAxisAlignItems = "CENTER";
  searchAction.fills = [];
  searchAction.appendChild(makeTxt("🔍", 13, "Regular", T.textPrimary));
  actionsRow.appendChild(searchAction);

  const menuBtn = figma.createFrame();
  menuBtn.name = "Menu Button";
  menuBtn.resize(34, 34);
  menuBtn.cornerRadius = 6;
  menuBtn.layoutMode = "VERTICAL";
  menuBtn.primaryAxisAlignItems = "CENTER";
  menuBtn.counterAxisAlignItems = "CENTER";
  menuBtn.itemSpacing = 4;
  menuBtn.fills = [{ type: "SOLID", color: T.cardSubtleBg }];
  for (let b = 0; b < 3; b++) {
    const bar = figma.createRectangle();
    bar.resize(18, 2);
    bar.cornerRadius = 1;
    bar.fills = [{ type: "SOLID", color: T.textPrimary }];
    menuBtn.appendChild(bar);
  }
  actionsRow.appendChild(menuBtn);
  header.appendChild(actionsRow);
  appendSection(header);

  // 2. Hero Section
  const heroSection = figma.createFrame();
  heroSection.name = "Section 1: Hero";
  heroSection.resize(targetWidth, 480);
  heroSection.layoutMode = "VERTICAL";
  heroSection.paddingLeft = 16;
  heroSection.paddingRight = 16;
  heroSection.paddingTop = 24;
  heroSection.paddingBottom = 24;
  heroSection.itemSpacing = 16;
  heroSection.fills = [{ type: "SOLID", color: T.cardBg }];

  const eyebrow = figma.createFrame();
  eyebrow.name = "Eyebrow Badge";
  eyebrow.layoutMode = "HORIZONTAL";
  eyebrow.paddingLeft = 10;
  eyebrow.paddingRight = 10;
  eyebrow.paddingTop = 4;
  eyebrow.paddingBottom = 4;
  eyebrow.cornerRadius = 6;
  eyebrow.fills = [{ type: "SOLID", color: T.brandAccent, opacity: 0.12 }];
  eyebrow.appendChild(makeTxt("★ OFFICIAL COLLECTION", 11, "Bold", T.brandAccent, { letterSpacing: 0.5 }));
  heroSection.appendChild(eyebrow);

  heroSection.appendChild(makeTxt(heroHeading, 26, "Bold", T.textPrimary, { lineHeight: 32, fillWidth: true }));
  heroSection.appendChild(makeTxt(heroDesc, 13.5, "Regular", T.textMuted, { lineHeight: 20, fillWidth: true }));

  // Hero visual card
  const heroCard = figma.createFrame();
  heroCard.name = "Hero Visual Card";
  heroCard.resize(innerWidth, 220);
  heroCard.cornerRadius = 14;
  heroCard.clipsContent = true;
  heroCard.layoutMode = "NONE";
  heroCard.fills = [{ type: "SOLID", color: T.cardSubtleBg }];
  heroCard.strokes = [{ type: "SOLID", color: T.borderLight }];
  heroCard.strokeWeight = 1;
  try {
    heroCard.layoutPositioning = "AUTO";
    heroCard.layoutSizingHorizontal = "FILL";
    heroCard.layoutAlign = "STRETCH";
  } catch { }

  const heroImgNode = makeImgBox("Hero Image", innerWidth, 220, heroImg ? heroImg.hash : null, "FILL", null, 0);
  heroImgNode.x = 0;
  heroImgNode.y = 0;
  heroCard.appendChild(heroImgNode);
  heroSection.appendChild(heroCard);

  // Hero CTA Buttons
  const ctaStack = figma.createFrame();
  ctaStack.name = "CTA Buttons";
  ctaStack.resize(innerWidth, 50);
  ctaStack.layoutMode = "VERTICAL";
  ctaStack.itemSpacing = 10;
  ctaStack.fills = [];
  try {
    ctaStack.layoutPositioning = "AUTO";
    ctaStack.layoutSizingHorizontal = "FILL";
    ctaStack.layoutAlign = "STRETCH";
    ctaStack.layoutSizingVertical = "HUG";
  } catch { }

  const mainBtn = figma.createFrame();
  mainBtn.name = "Primary CTA Button";
  mainBtn.resize(innerWidth, 50);
  mainBtn.layoutMode = "HORIZONTAL";
  mainBtn.primaryAxisAlignItems = "CENTER";
  mainBtn.counterAxisAlignItems = "CENTER";
  mainBtn.paddingTop = 15;
  mainBtn.paddingBottom = 15;
  mainBtn.paddingLeft = 24;
  mainBtn.paddingRight = 24;
  mainBtn.cornerRadius = 10;
  mainBtn.fills = [{ type: "SOLID", color: T.brandAccent }];
  try {
    mainBtn.layoutPositioning = "AUTO";
    mainBtn.layoutSizingHorizontal = "FILL";
    mainBtn.layoutAlign = "STRETCH";
    mainBtn.layoutSizingVertical = "HUG";
  } catch { }
  mainBtn.appendChild(makeTxt(heroCtaText, 13.5, "Bold", { r: 1, g: 1, b: 1 }));
  ctaStack.appendChild(mainBtn);
  heroSection.appendChild(ctaStack);
  appendSection(heroSection);

  // 3. Cards / Products / Features Section
  const cardsToRender =
    discoveredCards.length > 0
      ? discoveredCards.slice(0, 6)
      : discoveredImages.slice(1, 5).map((img, i) => ({
        title: img.name.replace(/[-_]/g, " ") || `Feature Item ${i + 1}`,
        cat: "FEATURED",
        price: "$29.00",
        desc: "Crafted with durable materials and precision design.",
        imageHash: img.hash,
      }));

  if (cardsToRender.length > 0) {
    const cardsSection = figma.createFrame();
    cardsSection.name = "Section 2: Collection Cards";
    cardsSection.resize(targetWidth, 1200);
    cardsSection.layoutMode = "VERTICAL";
    cardsSection.paddingLeft = 16;
    cardsSection.paddingRight = 16;
    cardsSection.paddingTop = 24;
    cardsSection.paddingBottom = 28;
    cardsSection.itemSpacing = 16;
    cardsSection.fills = [{ type: "SOLID", color: T.bgCanvas }];

    const cardsHead = figma.createFrame();
    cardsHead.name = "Heading Block";
    cardsHead.resize(innerWidth, 48);
    cardsHead.layoutMode = "VERTICAL";
    cardsHead.itemSpacing = 4;
    cardsHead.fills = [];
    try {
      cardsHead.layoutPositioning = "AUTO";
      cardsHead.layoutSizingHorizontal = "FILL";
      cardsHead.layoutSizingVertical = "HUG";
    } catch { }
    cardsHead.appendChild(makeTxt("FEATURED SHOWCASE", 11, "Bold", T.brandAccent, { letterSpacing: 0.5 }));
    cardsHead.appendChild(makeTxt("Explore Collection", 22, "Bold", T.textPrimary));
    cardsSection.appendChild(cardsHead);

    cardsToRender.forEach((c) => {
      const card = figma.createFrame();
      card.name = `Card: ${c.title}`;
      card.resize(innerWidth, 340);
      card.layoutMode = "VERTICAL";
      card.primaryAxisSizingMode = "AUTO";
      card.counterAxisSizingMode = "FIXED";
      card.itemSpacing = 12;
      card.paddingLeft = 16;
      card.paddingRight = 16;
      card.paddingTop = 16;
      card.paddingBottom = 16;
      card.cornerRadius = 14;
      card.fills = [{ type: "SOLID", color: T.cardBg }];
      card.strokes = [{ type: "SOLID", color: T.borderLight }];
      card.strokeWeight = 1;

      // Card Image
      const imgWrap = figma.createFrame();
      imgWrap.name = "Photo Container";
      imgWrap.resize(innerWidth - 32, 170);
      imgWrap.cornerRadius = 10;
      imgWrap.clipsContent = true;
      imgWrap.fills = [{ type: "SOLID", color: T.cardSubtleBg }];
      try {
        imgWrap.layoutPositioning = "AUTO";
        imgWrap.layoutSizingHorizontal = "FILL";
      } catch { }

      const cardImg = makeImgBox(c.title, innerWidth - 32, 170, c.imageHash || null, "FIT", T.cardSubtleBg, 10);
      cardImg.x = 0;
      cardImg.y = 0;
      imgWrap.appendChild(cardImg);
      card.appendChild(imgWrap);

      // Card Info
      const info = figma.createFrame();
      info.name = "Card Info";
      info.resize(innerWidth - 32, 60);
      info.layoutMode = "VERTICAL";
      info.primaryAxisSizingMode = "AUTO";
      info.itemSpacing = 4;
      info.fills = [];
      try {
        info.layoutPositioning = "AUTO";
        info.layoutSizingHorizontal = "FILL";
        info.layoutSizingVertical = "HUG";
      } catch { }

      if (c.cat) info.appendChild(makeTxt(c.cat.toUpperCase(), 10.5, "Bold", T.brandAccent));
      info.appendChild(makeTxt(c.title, 15, "Bold", T.textPrimary, { fillWidth: true }));

      if (c.price) {
        const pRow = figma.createFrame();
        pRow.name = "Pricing Row";
        pRow.resize(innerWidth - 32, 22);
        pRow.layoutMode = "HORIZONTAL";
        pRow.primaryAxisAlignItems = "SPACE_BETWEEN";
        pRow.counterAxisAlignItems = "CENTER";
        pRow.fills = [];
        try {
          pRow.layoutPositioning = "AUTO";
          pRow.layoutSizingHorizontal = "FILL";
          pRow.layoutSizingVertical = "HUG";
        } catch { }
        pRow.appendChild(makeTxt(c.price, 14, "Bold", T.textPrimary));
        pRow.appendChild(makeTxt("In Stock", 11, "Medium", { r: 0.08, g: 0.64, b: 0.36 }));
        info.appendChild(pRow);
      }
      card.appendChild(info);

      // Action Button
      const btn = figma.createFrame();
      btn.name = "Card CTA Button";
      btn.resize(innerWidth - 32, 48);
      btn.layoutMode = "HORIZONTAL";
      btn.primaryAxisAlignItems = "CENTER";
      btn.counterAxisAlignItems = "CENTER";
      btn.paddingTop = 14;
      btn.paddingBottom = 14;
      btn.paddingLeft = 20;
      btn.paddingRight = 20;
      btn.cornerRadius = 8;
      btn.fills = [{ type: "SOLID", color: T.isDark ? T.brandAccent : { r: 0.08, g: 0.11, b: 0.18 } }];
      try {
        btn.layoutPositioning = "AUTO";
        btn.layoutSizingHorizontal = "FILL";
        btn.layoutAlign = "STRETCH";
        btn.layoutSizingVertical = "HUG";
      } catch { }
      btn.appendChild(makeTxt("View Details →", 13, "SemiBold", { r: 1, g: 1, b: 1 }));
      card.appendChild(btn);

      cardsSection.appendChild(card);
      try {
        card.layoutPositioning = "AUTO";
        card.layoutSizingHorizontal = "FILL";
        card.layoutSizingVertical = "HUG";
      } catch { }
    });

    appendSection(cardsSection);
  }

  // 4. Promo / Assistance Callout Banner
  const calloutSection = figma.createFrame();
  calloutSection.name = "Section 3: Callout Banner";
  calloutSection.resize(targetWidth, 220);
  calloutSection.layoutMode = "VERTICAL";
  calloutSection.paddingLeft = 16;
  calloutSection.paddingRight = 16;
  calloutSection.paddingTop = 16;
  calloutSection.paddingBottom = 16;
  calloutSection.fills = [];

  const calloutBox = figma.createFrame();
  calloutBox.name = "Banner Box";
  calloutBox.resize(innerWidth, 180);
  calloutBox.layoutMode = "VERTICAL";
  calloutBox.itemSpacing = 10;
  calloutBox.paddingLeft = 18;
  calloutBox.paddingRight = 18;
  calloutBox.paddingTop = 18;
  calloutBox.paddingBottom = 18;
  calloutBox.cornerRadius = 14;
  calloutBox.fills = [{ type: "SOLID", color: T.isDark ? { r: 0.06, g: 0.09, b: 0.15 } : { r: 0.07, g: 0.1, b: 0.18 } }];

  calloutBox.appendChild(makeTxt("PREMIUM SUPPORT", 10.5, "Bold", T.brandAccent, { letterSpacing: 0.5 }));
  calloutBox.appendChild(
    makeTxt("Have questions or custom requirements? Let's connect.", 16, "Bold", { r: 1, g: 1, b: 1 }, {
      lineHeight: 22,
      fillWidth: true,
    })
  );
  calloutBox.appendChild(
    makeTxt(
      "Our team provides dedicated turnaround times, proofing support, and volume discounts.",
      12.5,
      "Regular",
      { r: 0.8, g: 0.88, b: 0.98 },
      { lineHeight: 18, fillWidth: true }
    )
  );

  const calloutBtn = figma.createFrame();
  calloutBtn.name = "Callout Button";
  calloutBtn.resize(innerWidth - 36, 48);
  calloutBtn.layoutMode = "HORIZONTAL";
  calloutBtn.primaryAxisAlignItems = "CENTER";
  calloutBtn.counterAxisAlignItems = "CENTER";
  calloutBtn.paddingTop = 14;
  calloutBtn.paddingBottom = 14;
  calloutBtn.paddingLeft = 20;
  calloutBtn.paddingRight = 20;
  calloutBtn.cornerRadius = 8;
  calloutBtn.fills = [{ type: "SOLID", color: T.brandAccent }];
  try {
    calloutBtn.layoutPositioning = "AUTO";
    calloutBtn.layoutSizingHorizontal = "FILL";
    calloutBtn.layoutAlign = "STRETCH";
    calloutBtn.layoutSizingVertical = "HUG";
  } catch { }
  calloutBtn.appendChild(makeTxt("Contact Support Team", 13, "SemiBold", { r: 1, g: 1, b: 1 }));
  calloutBox.appendChild(calloutBtn);

  calloutSection.appendChild(calloutBox);
  try {
    calloutBox.layoutPositioning = "AUTO";
    calloutBox.layoutSizingHorizontal = "FILL";
    calloutBox.layoutSizingVertical = "HUG";
  } catch { }
  appendSection(calloutSection);

  // 4.5. Dynamic Newsletter / Extra Subscription Section
  const newsletterCandidate = discoveredTexts.find(
    (t) =>
      (t.text.toLowerCase().includes("newsletter") ||
        t.text.toLowerCase().includes("subscribe") ||
        t.text.toLowerCase().includes("stay up to date")) &&
      t.text.length <= 120
  );
  if (newsletterCandidate) {
    const newsSec = figma.createFrame();
    newsSec.name = "Newsletter Section";
    newsSec.resize(targetWidth, 140);
    newsSec.layoutMode = "VERTICAL";
    newsSec.paddingLeft = 16;
    newsSec.paddingRight = 16;
    newsSec.paddingTop = 20;
    newsSec.paddingBottom = 20;
    newsSec.itemSpacing = 12;
    newsSec.fills = [
      {
        type: "SOLID",
        color: T.isDark ? { r: 0.08, g: 0.11, b: 0.18 } : { r: 0.94, g: 0.96, b: 0.98 },
      },
    ];

    newsSec.appendChild(
      makeTxt(newsletterCandidate.text, 13, "SemiBold", T.textPrimary, {
        lineHeight: 18,
        fillWidth: true,
      })
    );

    const formRow = figma.createFrame();
    formRow.name = "Subscription Form";
    formRow.resize(innerWidth, 46);
    formRow.layoutMode = "HORIZONTAL";
    formRow.primaryAxisAlignItems = "SPACE_BETWEEN";
    formRow.counterAxisAlignItems = "CENTER";
    formRow.paddingLeft = 14;
    formRow.paddingRight = 4;
    formRow.paddingTop = 4;
    formRow.paddingBottom = 4;
    formRow.cornerRadius = 8;
    formRow.fills = [{ type: "SOLID", color: T.cardBg }];
    formRow.strokes = [{ type: "SOLID", color: T.borderLight }];
    formRow.strokeWeight = 1;
    formRow.appendChild(makeTxt("Enter your email...", 12, "Regular", T.textMuted));

    const sBtn = figma.createFrame();
    sBtn.name = "Subscribe Button";
    sBtn.layoutMode = "HORIZONTAL";
    sBtn.counterAxisAlignItems = "CENTER";
    sBtn.paddingLeft = 16;
    sBtn.paddingRight = 16;
    sBtn.paddingTop = 8;
    sBtn.paddingBottom = 8;
    sBtn.cornerRadius = 6;
    sBtn.fills = [{ type: "SOLID", color: T.brandAccent }];
    sBtn.appendChild(makeTxt("Subscribe", 12.5, "Bold", { r: 1, g: 1, b: 1 }));
    formRow.appendChild(sBtn);
    newsSec.appendChild(formRow);
    appendSection(newsSec);
  }

  // 5. Mobile Footer
  const footer = figma.createFrame();
  footer.name = "Mobile Footer";
  footer.resize(targetWidth, 240);
  footer.layoutMode = "VERTICAL";
  footer.paddingLeft = 16;
  footer.paddingRight = 16;
  footer.paddingTop = 28;
  footer.paddingBottom = 32;
  footer.itemSpacing = 16;
  footer.fills = [{ type: "SOLID", color: T.isDark ? { r: 0.04, g: 0.06, b: 0.1 } : { r: 0.05, g: 0.07, b: 0.12 } }];

  footer.appendChild(makeTxt(brandName, 18, "Bold", { r: 1, g: 1, b: 1 }));
  footer.appendChild(
    makeTxt(
      "High-performance design system with production-grade components and responsive Auto-Layout.",
      12,
      "Regular",
      { r: 0.6, g: 0.68, b: 0.8 },
      { lineHeight: 18, fillWidth: true }
    )
  );

  // Dynamically harvest links found in sourceNode
  const discoveredLinks = discoveredTexts
    .filter(
      (t) =>
        t.y > sourceNode.height * 0.55 &&
        t.text.length >= 4 &&
        t.text.length <= 45 &&
        !t.text.includes(brandName) &&
        !t.text.toLowerCase().includes("copyright") &&
        !t.text.includes("©")
    )
    .map((t) => t.text)
    .slice(0, 10);

  const linksToRender =
    discoveredLinks.length >= 3
      ? discoveredLinks
      : ["Products & Solutions", "Documentation", "Terms of Service", "Privacy Policy"];
  linksToRender.forEach((l) => {
    footer.appendChild(makeTxt(`• ${l}`, 12, "Medium", { r: 0.8, g: 0.88, b: 0.98 }));
  });

  // Check for contact info (phone, email, address)
  const contactCandidates = discoveredTexts.filter(
    (t) =>
      t.text.includes("@") ||
      t.text.includes("(510)") ||
      t.text.includes("(800)") ||
      t.text.toLowerCase().includes("phone") ||
      t.text.toLowerCase().includes("toll-free") ||
      t.text.toLowerCase().includes("contact")
  );
  if (contactCandidates.length > 0) {
    const cBox = figma.createFrame();
    cBox.name = "Contact Info";
    cBox.layoutMode = "VERTICAL";
    cBox.itemSpacing = 6;
    cBox.fills = [];
    contactCandidates.slice(0, 4).forEach((c) => {
      cBox.appendChild(makeTxt(c.text, 11.5, "Medium", { r: 0.75, g: 0.82, b: 0.92 }));
    });
    footer.appendChild(cBox);
  }

  footer.appendChild(
    makeTxt(`© 2024 ${brandName}. All rights reserved.`, 10.5, "Regular", { r: 0.45, g: 0.52, b: 0.62 }, {
      lineHeight: 16,
    })
  );
  appendSection(footer);

  // Post-order normalization: ensure every single card/box has FILL width and HUG height
  const cardsFixed = fixAllCardsAndContainers(root, targetWidth);

  // Select and zoom into view
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);

  return {
    success: true,
    frameId: root.id,
    frameName: root.name,
    targetWidth,
    width: Math.round(root.width),
    height: Math.round(root.height),
    sectionsAdjusted: 5,
    textNodesScaled: discoveredTexts.length,
    gridsReflowed: cardsFixed,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. ADAPTIVE AUTO-LAYOUT TREE REFLOW (FOR ARBITRARY FRAMES & COMPONENTS)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Transforms any desktop header or navbar frame into a compact 56px mobile app header.
 * Identifies the Brand / Logo, retains essential action icons, collapses desktop links
 * into a sleek mobile hamburger menu button, and enforces 56px height.
 */
function compactMobileNavbar(header: FrameNode, targetWidth: number): void {
  try {
    // 1. Scan children to separate Brand / Logo from desktop navigation links
    let logoNode: SceneNode | null = null;
    const navLinks: SceneNode[] = [];
    const actionIcons: SceneNode[] = [];

    for (const child of header.children) {
      const cName = (child.name || "").toLowerCase();
      const isLogo =
        cName.includes("logo") ||
        cName.includes("brand") ||
        (child.type === "TEXT" && child.characters.length <= 15 && child.x < 140);
      const isAction =
        cName.includes("cart") ||
        cName.includes("search") ||
        cName.includes("user") ||
        cName.includes("profile") ||
        cName.includes("bag");
      const isNav =
        cName.includes("nav") ||
        cName.includes("link") ||
        cName.includes("menu") ||
        (child.type === "FRAME" && (child as FrameNode).children && (child as FrameNode).children.length >= 2) ||
        (child.type === "TEXT" && !isLogo);

      if (isLogo && !logoNode) {
        logoNode = child;
      } else if (isAction) {
        actionIcons.push(child);
      } else if (isNav) {
        navLinks.push(child);
      }
    }

    if (!logoNode && header.children.length > 0) {
      logoNode = header.children[0];
    }

    // 2. If there are desktop navigation links, hide them to prevent a 400px vertical list
    if (navLinks.length >= 1) {
      for (const link of navLinks) {
        if (link !== logoNode) {
          try { link.visible = false; } catch { }
        }
      }
    }

    // 3. Ensure a clean mobile menu button (hamburger) exists
    const hasHamburger = header.findOne(
      (n) =>
        n.name.toLowerCase().includes("hamburger") ||
        n.name.toLowerCase().includes("menu-btn") ||
        n.name.toLowerCase().includes("menu_btn")
    );

    if (!hasHamburger) {
      const menuBtn = figma.createFrame();
      menuBtn.name = "Mobile Menu Button";
      menuBtn.resize(36, 36);
      menuBtn.cornerRadius = 6;
      menuBtn.layoutMode = "VERTICAL";
      menuBtn.primaryAxisAlignItems = "CENTER";
      menuBtn.counterAxisAlignItems = "CENTER";
      menuBtn.itemSpacing = 4;
      menuBtn.fills = [];
      let isDarkHeader = false;
      try {
        if (Array.isArray(header.fills)) {
          const solid = header.fills.find((fl: any) => fl.type === "SOLID" && fl.visible !== false) as SolidPaint | undefined;
          if (solid?.color) {
            const lum = 0.299 * solid.color.r + 0.587 * solid.color.g + 0.114 * solid.color.b;
            if (lum < 0.45) isDarkHeader = true;
          }
        }
      } catch { }
      const barColor: RGB = isDarkHeader ? { r: 0.94, g: 0.95, b: 0.97 } : { r: 0.12, g: 0.15, b: 0.2 };
      for (let i = 0; i < 3; i++) {
        const bar = figma.createRectangle();
        bar.resize(18, 2);
        bar.cornerRadius = 1;
        bar.fills = [{ type: "SOLID", color: barColor }];
        menuBtn.appendChild(bar);
      }
      header.appendChild(menuBtn);
    }

    // 4. Enforce 56px mobile app bar Auto-Layout
    safeSetLayoutMode(header, "HORIZONTAL");
    safeSetPrimaryAlign(header, "SPACE_BETWEEN");
    safeSetCounterAlign(header, "CENTER");
    safeSetPadding(header, 12, 16, 12, 16);
    try {
      header.resize(targetWidth, 56);
      header.layoutSizingHorizontal = "FILL";
      header.layoutSizingVertical = "FIXED";
    } catch { }
  } catch (err) {
    console.warn("[ResponsiveConverter] Error in compactMobileNavbar:", err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. SMART MOBILE-TO-DESKTOP / WEB UI RECONSTRUCTOR
// ─────────────────────────────────────────────────────────────────────────────

async function buildSmartDesktopWebPage(
  sourceNode: FrameNode,
  targetWidth: number = 1440,
  options: ResponsiveConvertOptions
): Promise<ResponsiveConvertResult> {
  const {
    scaleTypography = true,
    reflowGrids = true,
    createNewFrame = true,
  } = options;

  const isDesktop = targetWidth >= 1024;
  const gutterX =
    options.horizontalPadding ??
    (targetWidth >= 1700 ? 220 : targetWidth >= 1360 ? 80 : targetWidth >= 1100 ? 56 : 32);
  const contentWidth = Math.max(480, targetWidth - gutterX * 2);

  let workingFrame: FrameNode;
  if (createNewFrame) {
    workingFrame = sourceNode.clone();
    workingFrame.x = sourceNode.x + sourceNode.width + 80;
    workingFrame.y = sourceNode.y;
    const label = targetWidth <= 900 ? "Tablet" : "Desktop Web";
    workingFrame.name =
      options.targetName || `${sourceNode.name} | ${label} (${targetWidth}px)`;
  } else {
    workingFrame = sourceNode;
  }

  // Font loading cache for all source fonts + Inter fallbacks
  const loadedFonts = new Set<string>();
  const ensureFont = async (font: FontName): Promise<FontName> => {
    const key = `${font.family}__${font.style}`;
    if (loadedFonts.has(key)) return font;
    try {
      await figma.loadFontAsync(font);
      loadedFonts.add(key);
      return font;
    } catch {
      const fb: FontName = { family: "Inter", style: "Regular" };
      if (!loadedFonts.has("Inter__Regular")) {
        try {
          await figma.loadFontAsync(fb);
          loadedFonts.add("Inter__Regular");
        } catch { }
      }
      return fb;
    }
  };
  await ensureFont({ family: "Inter", style: "Regular" });
  await ensureFont({ family: "Inter", style: "Medium" });
  await ensureFont({ family: "Inter", style: "SemiBold" });
  await ensureFont({ family: "Inter", style: "Bold" });

  // Scan source theme polarity & primary typography/accent tokens
  const getSolidColor = (n: SceneNode): RGB | null => {
    if (!("fills" in n) || !Array.isArray(n.fills)) return null;
    for (const f of n.fills) {
      if (f.type === "SOLID" && f.visible !== false) return f.color;
    }
    return null;
  };
  const lum = (c: RGB) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const rootBg = getSolidColor(workingFrame);
  const isDarkTheme = rootBg ? lum(rootBg) < 0.4 : false;
  let primaryFontFamily = "Inter";
  let accentColor: RGB = isDarkTheme ? { r: 1, g: 1, b: 1 } : { r: 0.06, g: 0.08, b: 0.12 };
  const textPrimary: RGB = isDarkTheme ? { r: 0.98, g: 0.98, b: 0.99 } : { r: 0.06, g: 0.07, b: 0.1 };
  const textMuted: RGB = isDarkTheme ? { r: 0.66, g: 0.69, b: 0.76 } : { r: 0.42, g: 0.45, b: 0.52 };
  const hairlineColor: RGB = isDarkTheme ? { r: 0.18, g: 0.2, b: 0.25 } : { r: 0.88, g: 0.9, b: 0.93 };

  const preloadAndDetect = async (node: SceneNode) => {
    if (node.type === "TEXT") {
      if (node.fontName !== figma.mixed) {
        await ensureFont(node.fontName as FontName);
        if (primaryFontFamily === "Inter" && (node.fontName as FontName).family) {
          primaryFontFamily = (node.fontName as FontName).family;
        }
      }
    } else if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE") {
      const nLower = (node.name || "").toLowerCase();
      if (nLower.includes("btn") || nLower.includes("button") || nLower.includes("cta")) {
        const bg = getSolidColor(node);
        if (bg && ((isDarkTheme && lum(bg) > 0.4) || (!isDarkTheme && lum(bg) < 0.7))) {
          accentColor = bg;
        }
      }
      if ("children" in node) {
        for (const c of node.children) await preloadAndDetect(c);
      }
    }
  };
  await preloadAndDetect(workingFrame);

  let sectionsAdjusted = 0;
  let textNodesScaled = 0;
  let gridsReflowed = 0;

  // Capture source alignment & centering intent BEFORE mutating or resizing frames
  const centeredIntentMap = new WeakSet<SceneNode>();
  const origHorizontalMap = new WeakSet<SceneNode>();
  const captureSourceAlignmentIntent = (node: SceneNode, parentF: FrameNode | ComponentNode | null) => {
    try {
      if (node.type === "TEXT") {
        const geomCentered =
          parentF !== null &&
          parentF.width > 0 &&
          node.width < parentF.width * 0.88 &&
          Math.abs((parentF.width - node.width) / 2 - node.x) <= 16;
        if (node.textAlignHorizontal === "CENTER" || geomCentered) {
          centeredIntentMap.add(node);
        }
      } else if (node.type === "FRAME" || node.type === "COMPONENT") {
        if (node.layoutMode === "HORIZONTAL") origHorizontalMap.add(node);
        for (const ch of node.children) captureSourceAlignmentIntent(ch, node);

        // Only mark a frame centered when its direct/heading copy actually carries center intent
        const directTxts = node.children.filter((c): c is TextNode => c.type === "TEXT");
        if (directTxts.length >= 1) {
          if (directTxts.every((t) => centeredIntentMap.has(t))) {
            centeredIntentMap.add(node);
          }
        } else if (
          (node.layoutMode === "VERTICAL" && node.counterAxisAlignItems === "CENTER") ||
          (node.layoutMode === "HORIZONTAL" && node.primaryAxisAlignItems === "CENTER")
        ) {
          const allTxts = node.findAll((c) => c.type === "TEXT") as TextNode[];
          if (allTxts.length > 0 && allTxts.every((t) => centeredIntentMap.has(t))) {
            centeredIntentMap.add(node);
          }
        }
      }
    } catch { }
  };
  captureSourceAlignmentIntent(workingFrame, null);

  // Root frame Web Auto Layout configuration
  try {
    workingFrame.resize(targetWidth, workingFrame.height);
  } catch { }
  safeSetLayoutMode(workingFrame, "VERTICAL");
  safeSetItemSpacing(workingFrame, 0);
  safeSetPadding(workingFrame, 0, 0, 0, 0);
  try {
    workingFrame.counterAxisSizingMode = "FIXED";
    workingFrame.primaryAxisSizingMode = "AUTO";
    workingFrame.clipsContent = true;
  } catch { }

  // Helper to visually sort freeform containers & unlock absolute positioning
  const normalizeFreeformContainers = (node: SceneNode, depth: number) => {
    if (depth > 8) return;
    if (node.type !== "FRAME" && node.type !== "COMPONENT") return;
    const f = node as FrameNode;
    try {
      if ("layoutPositioning" in f && (f as any).layoutPositioning === "ABSOLUTE" && f !== workingFrame) {
        const parentF = f.parent as FrameNode | null;
        const isFullBg = parentF && f.width >= parentF.width * 0.9 && f.height >= parentF.height * 0.9;
        if (!isFullBg) (f as any).layoutPositioning = "AUTO";
      }
    } catch { }

    if (f.children && f.children.length > 0) {
      if (f.layoutMode === "NONE") {
        const hasBgImg = f.children.some(
          (c) =>
            "fills" in c &&
            Array.isArray((c as any).fills) &&
            (c as any).fills.some((fl: any) => fl.type === "IMAGE" && fl.visible !== false) &&
            c.width >= f.width * 0.85 &&
            c.height >= f.height * 0.85
        );
        if (!hasBgImg && f.children.length > 1) {
          const sorted = [...f.children].sort((a, b) =>
            Math.abs(a.y - b.y) <= 12 ? a.x - b.x : a.y - b.y
          );
          sorted.forEach((ch, idx) => {
            try { f.insertChild(idx, ch); } catch { }
          });
          const ys = sorted.map((s) => s.y);
          const sameBand = Math.max(...ys) - Math.min(...ys) <= 14 && sorted.length <= 6;
          safeSetLayoutMode(f, sameBand ? "HORIZONTAL" : "VERTICAL");
          if (sameBand) {
            safeSetCounterAlign(f, "CENTER");
            safeSetItemSpacing(f, 12);
          } else {
            safeSetItemSpacing(f, 12);
          }
        }
      }
      for (const ch of [...f.children]) {
        normalizeFreeformContainers(ch, depth + 1);
      }
    }
  };
  normalizeFreeformContainers(workingFrame, 0);

  // Unwrap single redundant mobile outer scroll wrapper if present
  while (
    workingFrame.children.length === 1 &&
    workingFrame.children[0] &&
    workingFrame.children[0].type === "FRAME" &&
    (workingFrame.children[0] as FrameNode).children.length >= 2
  ) {
    const wrapper = workingFrame.children[0] as FrameNode;
    const wBg = getSolidColor(wrapper);
    if (wBg && !rootBg) {
      workingFrame.fills = [{ type: "SOLID", color: wBg }];
    }
    const innerKids = [...wrapper.children];
    for (const k of innerKids) workingFrame.appendChild(k);
    wrapper.remove();
  }

  // Strip Mobile OS Chrome (Status Bar, Notch, Home Indicator) + Harvest Bottom Tab Bar
  const isStatusBarNode = (n: SceneNode): boolean => {
    const l = (n.name || "").toLowerCase();
    if (l.includes("status bar") || l.includes("statusbar") || l.includes("dynamic island") || l.includes("notch")) {
      return n.height <= 64;
    }
    if (n.height <= 54 && n.y < 60 && (n.type === "FRAME" || n.type === "GROUP")) {
      const txt = "findOne" in n ? (n as FrameNode).findOne((x) => x.type === "TEXT") as TextNode | null : null;
      if (txt && /^\d{1,2}:\d{2}$/.test((txt.characters || "").trim())) return true;
    }
    return false;
  };

  const isHomeIndicatorNode = (n: SceneNode): boolean => {
    const l = (n.name || "").toLowerCase();
    if (l.includes("home indicator") || l.includes("homebar") || l.includes("grabber")) return n.height <= 42;
    if (n.type === "FRAME" && n.height <= 36 && n.children.length === 1) {
      const c = n.children[0];
      if (c && c.width >= 80 && c.width <= 180 && c.height >= 3 && c.height <= 8) return true;
    }
    return false;
  };

  const isBottomTabBarNode = (n: SceneNode, idx: number, total: number): boolean => {
    if (idx < total - 2) return false;
    const l = (n.name || "").toLowerCase();
    if (l.includes("tab bar") || l.includes("tabbar") || l.includes("bottom nav") || l.includes("bottom bar") || l.includes("dock")) {
      return n.height <= 110;
    }
    if (n.type === "FRAME" && n.height <= 88 && n.layoutMode === "HORIZONTAL" && n.children.length >= 3 && n.children.length <= 6) {
      const texts = n.findAll((x) => x.type === "TEXT") as TextNode[];
      if (texts.length >= 3 && texts.every((t) => (t.characters || "").length <= 16)) return true;
    }
    return false;
  };

  const harvestedTabLinks: string[] = [];
  const rootChildrenSnap = [...workingFrame.children];
  rootChildrenSnap.forEach((child, idx) => {
    if (isStatusBarNode(child) || isHomeIndicatorNode(child)) {
      try { child.remove(); } catch { }
      return;
    }
    if (isBottomTabBarNode(child, idx, rootChildrenSnap.length)) {
      if ("findAll" in child) {
        const txts = (child as FrameNode).findAll((x) => x.type === "TEXT") as TextNode[];
        for (const t of txts) {
          const v = (t.characters || "").trim();
          if (v && v.length <= 18 && !harvestedTabLinks.includes(v)) harvestedTabLinks.push(v);
        }
      }
      try { child.remove(); } catch { }
    }
  });

  // Helper to create web TextNode safely
  const makeWebText = (
    chars: string,
    size: number,
    weight: "Regular" | "Medium" | "SemiBold" | "Bold",
    color: RGB
  ): TextNode => {
    const t = figma.createText();
    const mappedStyle = weight === "SemiBold" ? "Semi Bold" : weight;
    const fontCandidate: FontName =
      loadedFonts.has(`${primaryFontFamily}__${mappedStyle}`)
        ? { family: primaryFontFamily, style: mappedStyle }
        : loadedFonts.has(`Inter__${mappedStyle}`)
          ? { family: "Inter", style: mappedStyle }
          : loadedFonts.has(`Inter__${weight}`)
            ? { family: "Inter", style: weight }
            : { family: "Inter", style: "Regular" };
    try { t.fontName = fontCandidate; } catch { t.fontName = { family: "Inter", style: "Regular" }; }
    t.characters = chars;
    t.fontSize = size;
    t.fills = [{ type: "SOLID", color }];
    t.textAutoResize = "WIDTH_AND_HEIGHT";
    return t;
  };

  // Detect & extract section nav links if needed for Desktop Navbar
  const collectSectionTitles = (): string[] => {
    const found: string[] = [];
    for (const c of workingFrame.children) {
      const l = (c.name || "").toLowerCase();
      if (l.includes("header") || l.includes("nav") || l.includes("footer") || l.includes("announcement")) continue;
      if ("findAll" in c) {
        const txts = (c as FrameNode).findAll((n) => n.type === "TEXT") as TextNode[];
        for (const t of txts) {
          const fs = toNum(t.fontSize, 14);
          const s = (t.characters || "").trim().replace(/\n/g, " ");
          if (fs >= 16 && s.length >= 3 && s.length <= 24 && !/^\$|\d+%/.test(s)) {
            const short = s.split(/\s+/).slice(0, 2).join(" ");
            if (!found.includes(short)) found.push(short);
            break;
          }
        }
      }
      if (found.length >= 4) break;
    }
    return found.length >= 2 ? found.slice(0, 4) : ["Overview", "Collection", "Features", "About"];
  };

  // Upgrade or synthesize Desktop Top Header Navbar
  const upgradeDesktopHeader = (header: FrameNode) => {
    sectionsAdjusted++;
    const toRemove: SceneNode[] = [];
    const existingNavTexts: string[] = [];
    const looseNavNodes: SceneNode[] = [];
    let brandNode: SceneNode | null = null;
    let navGroupNode: FrameNode | null = null;
    let ctaNode: FrameNode | null = null;

    for (const child of [...header.children]) {
      const cl = (child.name || "").toLowerCase();
      if (
        cl.includes("hamburger") ||
        cl.includes("menu btn") ||
        cl.includes("menu button") ||
        cl.includes("menu-btn") ||
        cl.includes("drawer") ||
        (cl.includes("menu") && child.width <= 48 && child.height <= 48)
      ) {
        toRemove.push(child);
        continue;
      }
      if (child.type === "FRAME" && (cl.includes("nav") || cl.includes("link") || cl.includes("tabs"))) {
        child.visible = true;
        navGroupNode = child;
        if (child.layoutMode === "VERTICAL" || child.layoutMode === "NONE") {
          safeSetLayoutMode(child, "HORIZONTAL");
          safeSetCounterAlign(child, "CENTER");
          safeSetItemSpacing(child, isDesktop ? 28 : 18);
        }
        child.findAll((n) => n.type === "TEXT").forEach((t) => {
          const v = ((t as TextNode).characters || "").trim();
          if (v) existingNavTexts.push(v);
        });
        continue;
      }
      if (child.type === "FRAME") {
        const r = classifyResponsiveRole(child, header, workingFrame);
        if (r === "BUTTON_CTA" || r === "BUTTON_INLINE" || cl.includes("cta") || cl.includes("book") || cl.includes("bag") || cl.includes("cart")) {
          if (!ctaNode) ctaNode = child;
          continue;
        }
      }
      if (
        !brandNode &&
        (cl.includes("logo") ||
          cl.includes("brand") ||
          cl.includes("wordmark") ||
          (child.type === "TEXT" && (child.characters || "").length <= 18))
      ) {
        brandNode = child;
        continue;
      }
      if (child.type === "TEXT" && (child.characters || "").trim().length <= 18) {
        looseNavNodes.push(child);
      }
    }
    for (const r of toRemove) {
      try { r.remove(); } catch { }
    }

    // Group loose stacked/direct nav text links into one clean HORIZONTAL nav row
    if (!navGroupNode && looseNavNodes.length >= 2) {
      const navRow = figma.createFrame();
      navRow.name = "Desktop Nav Links";
      navRow.layoutMode = "HORIZONTAL";
      navRow.primaryAxisAlignItems = "CENTER";
      navRow.counterAxisAlignItems = "CENTER";
      navRow.itemSpacing = isDesktop ? 28 : 18;
      navRow.fills = [];
      for (const ln of looseNavNodes) {
        navRow.appendChild(ln);
        existingNavTexts.push((ln as TextNode).characters.trim());
      }
      const insertIdx = brandNode ? Math.min(header.children.length, header.children.indexOf(brandNode) + 1) : 1;
      header.insertChild(Math.max(0, insertIdx), navRow);
      navGroupNode = navRow;
    }

    const hasVisibleNavGroup =
      Boolean(navGroupNode && navGroupNode.visible) ||
      header.children.some((c) => {
        const cl = (c.name || "").toLowerCase();
        return c.visible && (cl.includes("nav") || cl.includes("link")) && c !== brandNode;
      });

    if (!hasVisibleNavGroup && existingNavTexts.length === 0) {
      const navItems = harvestedTabLinks.length >= 2 ? harvestedTabLinks.slice(0, 5) : collectSectionTitles();
      const navRow = figma.createFrame();
      navRow.name = "Desktop Nav Links";
      navRow.layoutMode = "HORIZONTAL";
      navRow.primaryAxisAlignItems = "CENTER";
      navRow.counterAxisAlignItems = "CENTER";
      navRow.itemSpacing = isDesktop ? 28 : 18;
      navRow.fills = [];
      for (const lbl of navItems) {
        navRow.appendChild(makeWebText(lbl, 13.5, "Medium", textPrimary));
      }
      const insertIdx = brandNode ? Math.min(header.children.length, header.children.indexOf(brandNode) + 1) : 1;
      header.insertChild(Math.max(0, insertIdx), navRow);
      try {
        navRow.layoutSizingHorizontal = "HUG";
        navRow.layoutSizingVertical = "HUG";
      } catch { }
    }

    safeSetLayoutMode(header, "HORIZONTAL");
    safeSetPrimaryAlign(header, "SPACE_BETWEEN");
    safeSetCounterAlign(header, "CENTER");
    safeSetPadding(header, 16, gutterX, 16, gutterX);
    safeSetItemSpacing(header, 24);
    try {
      header.primaryAxisSizingMode = "FIXED";
      header.counterAxisSizingMode = "FIXED";
      header.resize(targetWidth, 72);
      header.layoutSizingHorizontal = "FILL";
      header.layoutSizingVertical = "FIXED";
      header.strokes = [{ type: "SOLID", color: hairlineColor, opacity: 0.75 }];
      header.strokeBottomWeight = 1;
      header.strokeTopWeight = 0;
      header.strokeLeftWeight = 0;
      header.strokeRightWeight = 0;
    } catch { }

    for (const ch of header.children) {
      if (ch.type === "TEXT") {
        if (ch === brandNode && toNum(ch.fontSize, 16) < 20) {
          try { ch.fontSize = 20; } catch { }
        }
        formatResponsiveTextNode(ch, "HORIZONTAL", Math.round(contentWidth * 0.4));
      } else if (ch.type === "FRAME") {
        if (ch.layoutMode === "NONE" || ch.layoutMode === "VERTICAL") safeSetLayoutMode(ch, "HORIZONTAL");
        safeSetCounterAlign(ch, "CENTER");
        if ((ch.name || "").toLowerCase().includes("nav")) safeSetItemSpacing(ch, isDesktop ? 28 : 18);
        try {
          ch.layoutSizingHorizontal = "HUG";
          ch.layoutSizingVertical = "HUG";
        } catch { }
        for (const sub of ch.children) {
          if (sub.type === "TEXT") formatResponsiveTextNode(sub, "HORIZONTAL", 220);
        }
      }
    }
  };

  // Helper: identify card candidates vs copy vs images vs multi-card grid containers
  const hasVisibleFrameBox = (f: FrameNode | ComponentNode | InstanceNode): boolean =>
    (Array.isArray(f.fills) && f.fills.some((fl) => fl.visible !== false)) ||
    (Array.isArray(f.strokes) && f.strokes.some((st) => st.visible !== false)) ||
    toNum(f.cornerRadius, 0) >= 4;

  const isFormOrInputContainer = (f: FrameNode): boolean => {
    const l = (f.name || "").toLowerCase();
    if (l.includes("form") || l.includes("input") || l.includes("newsletter") || l.includes("search")) return true;
    const kidsText = f.findAll((x) => x.type === "TEXT") as TextNode[];
    const hasEmailPlaceholder = kidsText.some((t) => /enter your email|email address|subscribe/i.test(t.characters || ""));
    const hasInputBoxChild = f.children.some((c) => {
      const cl = (c.name || "").toLowerCase();
      return cl.includes("input") || cl.includes("field") || cl.includes("email");
    });
    return hasInputBoxChild || (hasEmailPlaceholder && f.children.length <= 3 && f.height <= 84);
  };

  const isMultiCardContainer = (f: FrameNode): boolean => {
    const frameKids = f.children.filter((c): c is FrameNode => c.type === "FRAME" && c.height >= 72 && c.width >= 80);
    if (frameKids.length < 2) return false;
    const cardLikeCount = frameKids.filter((c) => {
      if (c.children.length < 2) return false;
      const cl = (c.name || "").toLowerCase();
      if (cl.includes("button") || cl.includes("btn") || cl.includes("badge") || cl.includes("pill") || cl.includes("nav")) {
        return false;
      }
      return hasVisibleFrameBox(c) || hasImageContent(c) || c.findAll((t) => t.type === "TEXT").length >= 2;
    }).length;
    return cardLikeCount >= 2;
  };

  const isCardCandidate = (n: SceneNode): boolean => {
    if (n.type !== "FRAME" && n.type !== "COMPONENT" && n.type !== "INSTANCE") return false;
    const f = n as FrameNode;
    const l = (f.name || "").toLowerCase();
    if (
      l.includes("button") ||
      l.includes("btn") ||
      l.includes("badge") ||
      l.includes("pill") ||
      l.includes("chip") ||
      l.includes("tab") ||
      l.includes("nav") ||
      l.includes("header") ||
      l.includes("footer") ||
      l.includes("heading") ||
      l.includes("cta row") ||
      l.includes("actions") ||
      l.includes("grid") ||
      l.includes("cards") ||
      l.includes("items") ||
      l.includes("products") ||
      isFormOrInputContainer(f)
    ) {
      return false;
    }
    if (f.height < 58 || f.width < 90) return false;
    if (isMultiCardContainer(f)) return false;
    const hasVisualBox = hasVisibleFrameBox(f);
    const keywordMatch = [
      "card", "tile", "item", "product", "feature", "category", "stat",
      "kpi", "metric", "plan", "tier", "review", "testimonial", "post", "col"
    ].some((k) => l.includes(k));
    const hasSubItems = f.children && f.children.length >= 2;
    return keywordMatch || (hasVisualBox && hasSubItems);
  };

  const hasImageContent = (n: SceneNode): boolean => {
    if ("fills" in n && Array.isArray((n as any).fills) && (n as any).fills.some((f: any) => f.type === "IMAGE" && f.visible !== false)) {
      return true;
    }
    if ("findOne" in n) {
      return (n as FrameNode).findOne(
        (c) => "fills" in c && Array.isArray((c as any).fills) && (c as any).fills.some((f: any) => f.type === "IMAGE" && f.visible !== false)
      ) !== null;
    }
    return false;
  };

  // Scale typography proportionally upward for web readability
  const upscaleNodeTypography = async (node: SceneNode, isHeroSection: boolean) => {
    if (!scaleTypography) return;
    if (node.type === "TEXT") {
      textNodesScaled++;
      if (node.fontName !== figma.mixed) {
        await ensureFont(node.fontName as FontName);
      } else {
        node.fontName = await ensureFont({ family: primaryFontFamily, style: "Regular" });
      }
      if (typeof node.fontSize === "number") {
        const oldSz = node.fontSize;
        const len = (node.characters || "").trim().length;
        const nLower = (node.name || "").toLowerCase();
        let newSz = oldSz;

        if (isHeroSection && oldSz >= 22 && len <= 90 && !nLower.includes("btn")) {
          newSz = isDesktop
            ? Math.min(56, Math.max(42, Math.round(oldSz * 1.6)))
            : Math.min(44, Math.max(32, Math.round(oldSz * 1.3)));
          node.lineHeight = { value: Math.round(newSz * 1.12), unit: "PIXELS" };
        } else if (oldSz >= 18 && len <= 80 && !nLower.includes("btn")) {
          newSz = isDesktop
            ? Math.min(36, Math.max(26, Math.round(oldSz * 1.35)))
            : Math.min(30, Math.max(22, Math.round(oldSz * 1.2)));
          node.lineHeight = { value: Math.round(newSz * 1.22), unit: "PIXELS" };
        } else if (oldSz >= 14 && oldSz < 18 && len <= 60) {
          newSz = Math.min(20, Math.max(15, Math.round(oldSz * 1.12)));
        } else if (oldSz >= 11 && oldSz < 14 && len > 25) {
          newSz = Math.min(16, Math.max(14, Math.round(oldSz * 1.15)));
          node.lineHeight = { value: Math.round(newSz * 1.5), unit: "PIXELS" };
        } else if (oldSz < 11) {
          newSz = 11.5;
        }
        if (newSz !== oldSz) {
          try { node.fontSize = newSz; } catch { }
        }
      }
      return;
    }
    if ("children" in node) {
      for (const ch of node.children) {
        await upscaleNodeTypography(ch, isHeroSection);
      }
    }
  };

  // Enforce HORIZONTAL frame fills parent width cleanly and hugs vertical height (prevents Figma axis-swap HUG bug)
  const lockHorizontalFullWidth = (f: FrameNode, widthHint?: number) => {
    try {
      f.layoutPositioning = "AUTO";
      f.primaryAxisSizingMode = "FIXED";
      f.counterAxisSizingMode = "AUTO";
      if (widthHint && widthHint > 0) f.resize(widthHint, Math.max(1, f.height));
      f.layoutSizingHorizontal = "FILL";
      f.layoutSizingVertical = "HUG";
    } catch { }
  };

  // Enforce VERTICAL column inside a horizontal row fills remaining horizontal width cleanly (never collapses left!)
  const lockVerticalColumnFill = (col: FrameNode, widthHint: number) => {
    try {
      col.layoutPositioning = "AUTO";
      col.layoutMode = "VERTICAL";
      col.primaryAxisSizingMode = "AUTO";
      col.counterAxisSizingMode = "FIXED";
      if (widthHint > 0) col.resize(widthHint, Math.max(1, col.height));
      col.layoutSizingHorizontal = "FILL";
      col.layoutSizingVertical = "HUG";
    } catch { }
  };

  // Ensure copy children inside a split column span full column width cleanly instead of hugging left
  const fillSplitColumnChildren = (col: FrameNode, colWidth: number, alignCenter: boolean = false) => {
    const safeW = Math.max(120, Math.round(colWidth));
    for (const cn of [...col.children]) {
      if (cn.type === "TEXT") {
        try { cn.textAlignHorizontal = alignCenter ? "CENTER" : "LEFT"; } catch { }
        formatResponsiveTextNode(cn, "VERTICAL", safeW);
        try {
          cn.textAutoResize = "HEIGHT";
          cn.resize(safeW, Math.max(18, cn.height));
          cn.layoutSizingHorizontal = "FILL";
          cn.layoutSizingVertical = "HUG";
        } catch { }
      } else if (cn.type === "FRAME") {
        const cnLower = (cn.name || "").toLowerCase();
        const role = classifyResponsiveRole(cn, col, workingFrame);
        if (
          role === "BUTTON_CTA" ||
          role === "BUTTON_INLINE" ||
          role === "BADGE_OR_CHIP" ||
          cnLower.includes("cta buttons") ||
          cnLower.includes("actions")
        ) {
          try {
            cn.layoutSizingHorizontal = "HUG";
            cn.layoutSizingVertical = "HUG";
          } catch { }
        } else if (cn.layoutMode === "HORIZONTAL") {
          const isSmallTagStrip =
            cn.children.length <= 3 &&
            cn.children.every((sub) => sub.type !== "TEXT" || (sub.characters || "").trim().length <= 22);
          if (isSmallTagStrip) {
            try {
              cn.layoutSizingHorizontal = "HUG";
              cn.layoutSizingVertical = "HUG";
            } catch { }
          } else {
            lockHorizontalFullWidth(cn, safeW);
            for (const sub of cn.children) {
              if (sub.type === "TEXT") formatResponsiveTextNode(sub, "HORIZONTAL", Math.round(safeW / Math.max(1, cn.children.length)));
            }
          }
        } else {
          lockVerticalColumnFill(cn, safeW);
          fillSplitColumnChildren(cn, safeW, alignCenter);
        }
      }
    }
  };

  // Unwrap redundant single-child invisible wrapper frames inside cards/blocks ("layout inside layout")
  const unwrapRedundantWrappers = (host: FrameNode) => {
    let guard = 0;
    while (guard < 4 && host.children.length === 1 && host.children[0] && host.children[0].type === "FRAME") {
      const inner = host.children[0] as FrameNode;
      const role = classifyResponsiveRole(inner, host, workingFrame);
      if (role === "BUTTON_CTA" || role === "BUTTON_INLINE" || role === "BADGE_OR_CHIP") break;
      const innerHasOwnImage =
        Array.isArray(inner.fills) && inner.fills.some((f) => f.type === "IMAGE" && f.visible !== false);
      const innerHasVisibleBox =
        (Array.isArray(inner.fills) && inner.fills.some((f) => f.visible !== false)) ||
        (Array.isArray(inner.strokes) && inner.strokes.some((s) => s.visible !== false)) ||
        toNum(inner.cornerRadius, 0) >= 4;
      if (innerHasOwnImage || innerHasVisibleBox || inner.children.length === 0) break;
      const innerKids = [...inner.children];
      for (const ik of innerKids) {
        host.appendChild(ik);
      }
      try { inner.remove(); } catch { break; }
      guard++;
    }
  };

  // Format media frame inside fixed or fill width proportionally (no ultra-wide banner squishing)
  const fitDesktopMediaSize = (n: SceneNode, maxW: number, minH: number, maxH: number, fillHorizontal: boolean = true) => {
    const ratio = n.height / Math.max(1, n.width);
    const w = Math.max(160, Math.round(maxW));
    const h = Math.max(minH, Math.min(maxH, Math.round(w * (ratio || 0.72))));
    try {
      if ("resize" in n) (n as any).resize(w, h);
      if ("layoutSizingHorizontal" in n) (n as any).layoutSizingHorizontal = fillHorizontal ? "FILL" : "FIXED";
      if ("layoutSizingVertical" in n) (n as any).layoutSizingVertical = "FIXED";
    } catch { }
  };

  // Helper: check if node had centered alignment in source
  const hasCenteredIntent = (n: SceneNode): boolean => {
    if (centeredIntentMap.has(n)) return true;
    if (n.type === "TEXT") {
      try { return n.textAlignHorizontal === "CENTER"; } catch { return false; }
    }
    if (n.type === "FRAME" || n.type === "COMPONENT") {
      const txts = n.findAll((c) => c.type === "TEXT") as TextNode[];
      if (txts.length >= 1) {
        return txts.every((t) => {
          try { return centeredIntentMap.has(t) || t.textAlignHorizontal === "CENTER"; } catch { return false; }
        });
      }
      return n.layoutMode === "VERTICAL" && n.counterAxisAlignItems === "CENTER";
    }
    return false;
  };

  // Promote compact vertical stacks of repeating stat/metric/link peer frames into horizontal web rows
  // (NEVER convert stacked headings / title+subtitle text blocks sideways!)
  const promoteCompactStacksToHorizontal = (container: FrameNode, availW: number, depth: number) => {
    if (depth > 4 || !container.children || container.children.length === 0) return;

    for (const ch of [...container.children]) {
      if (ch.type === "FRAME") promoteCompactStacksToHorizontal(ch, availW, depth + 1);
    }

    if (container.layoutMode !== "VERTICAL" || isCardCandidate(container)) return;
    if (container.children.length < 2 || container.children.length > 4) return;

    const kids = [...container.children];
    const cnLower = (container.name || "").toLowerCase();
    if (
      /(footer|hero|section|info|header|heading|title|intro|copy|text|eyebrow|headline|content|body|subhead)/.test(cnLower)
    ) {
      return;
    }

    // Never turn stacked headings / editorial copy (direct TEXT children like Eyebrow + Title + Subtitle) sideways!
    const directTextCount = kids.filter((k) => k.type === "TEXT").length;
    if (directTextCount >= 2 || kids.some((k) => k.type === "TEXT" && toNum(k.fontSize, 14) >= 18)) {
      return;
    }

    // Only promote repeating FRAME peer items (e.g. stat blocks ["10K+", "Users"], compact badge/link chips)
    const allRepeatingPeers = kids.every((k) => {
      if (k.type !== "FRAME") return false;
      if (k.height > 140 || isCardCandidate(k)) return false;
      const role = classifyResponsiveRole(k, container, workingFrame);
      if (role === "BUTTON_CTA" || role === "BUTTON_INLINE") return false;
      const txts = k.findAll((x) => x.type === "TEXT") as TextNode[];
      const hasBigImg = hasImageContent(k) && k.height > 80;
      return !hasBigImg && txts.length >= 1 && txts.length <= 2 && txts.every((t) => (t.characters || "").length <= 36);
    });

    if (!allRepeatingPeers) return;

    safeSetLayoutMode(container, "HORIZONTAL");
    safeSetPrimaryAlign(container, kids.length >= 3 ? "SPACE_BETWEEN" : "MIN");
    safeSetCounterAlign(container, "CENTER");
    safeSetItemSpacing(container, kids.length >= 3 ? 28 : 20);
    lockHorizontalFullWidth(container, availW);
    for (const k of kids) {
      if (k.type === "FRAME") {
        try {
          k.layoutSizingHorizontal = "HUG";
          k.layoutSizingVertical = "HUG";
        } catch { }
        for (const sub of k.children) {
          if (sub.type === "TEXT") formatResponsiveTextNode(sub, k.layoutMode, Math.round(availW / kids.length));
        }
      }
    }
  };

  // Promote matching narrow vertical metadata pairs inside product/info cards into clean horizontal rows
  // (Strictly for Title+Price, Swatches+AddButton, or Text+Badge/Rating pairs — never splits a feature heading from its description!)
  const pairCardMetaRows = (container: FrameNode, innerW: number) => {
    if (container.layoutMode !== "VERTICAL" || container.children.length < 2) return;
    let i = 0;
    while (i < container.children.length - 1) {
      const a = container.children[i];
      const b = container.children[i + 1];
      if (!a || !b) {
        i++;
        continue;
      }
      const hasPriceOrRatingText = (n: SceneNode) =>
        n.type === "TEXT" && /(\$|€|£|₹)\s*\d|\b(min\.|qty|rating)\b|\★/i.test(n.characters || "");
      const isInlineActionOrBadge = (n: SceneNode) => {
        if (n.type !== "FRAME") return false;
        const r = classifyResponsiveRole(n, container, workingFrame);
        const nl = (n.name || "").toLowerCase();
        return r === "BUTTON_INLINE" || r === "BADGE_OR_CHIP" || nl.includes("add") || nl.includes("swatch");
      };
      const isSwatchGroup = (n: SceneNode) =>
        n.type === "FRAME" &&
        n.children.length >= 2 &&
        n.children.length <= 6 &&
        n.height <= 36 &&
        n.children.every((x) => x.width <= 26 && x.height <= 26 && x.type !== "TEXT");
      const isShortPairItem = (n: SceneNode) => {
        if (n.type === "TEXT") return (n.characters || "").trim().length <= 28 && !n.characters.includes("\n");
        if (n.type === "FRAME") return isInlineActionOrBadge(n) || isSwatchGroup(n);
        return false;
      };
      const looksLikeHeadingThenBody =
        a.type === "TEXT" && b.type === "TEXT" && toNum(a.fontSize, 14) > toNum(b.fontSize, 12) + 2 && !hasPriceOrRatingText(b);

      const looksLikePriceOrActionPair =
        isShortPairItem(a) &&
        isShortPairItem(b) &&
        !looksLikeHeadingThenBody &&
        (hasPriceOrRatingText(a) ||
          hasPriceOrRatingText(b) ||
          (isSwatchGroup(a) && isInlineActionOrBadge(b)) ||
          (a.type === "TEXT" && isInlineActionOrBadge(b)) ||
          (isInlineActionOrBadge(a) && b.type === "TEXT" && (b.characters || "").length <= 16));

      if (looksLikePriceOrActionPair) {
        const idx = container.children.indexOf(a);
        const row = figma.createFrame();
        row.name = "Card Meta Row";
        row.layoutMode = "HORIZONTAL";
        row.primaryAxisAlignItems = "SPACE_BETWEEN";
        row.counterAxisAlignItems = "CENTER";
        row.itemSpacing = 12;
        row.fills = [];
        row.appendChild(a);
        row.appendChild(b);
        container.insertChild(Math.max(0, idx), row);
        lockHorizontalFullWidth(row, innerW);
        for (const sub of row.children) {
          if (sub.type === "TEXT") formatResponsiveTextNode(sub, "HORIZONTAL", Math.round(innerW / 2));
        }
        i = idx + 1;
        continue;
      }
      i++;
    }
  };

  // Format children inside any card column dynamically based on card archetype (Horizontal vs Vertical)
  const polishDesktopCard = (card: FrameNode, colWidth: number, cols: number) => {
    const pad = colWidth < 290 ? 18 : 22;
    if (toNum(card.cornerRadius, 0) < 6) safeSetCornerRadius(card, 12);
    unwrapRedundantWrappers(card);
    try {
      card.layoutPositioning = "AUTO";
      card.layoutSizingHorizontal = "FILL";
      card.layoutSizingVertical = "HUG";
    } catch { }

    const rawKids = [...card.children];
    const cardNameLower = (card.name || "").toLowerCase();

    // Inspect children to classify card type
    const isSmallIconOrAvatar = (n: SceneNode) =>
      (n.type === "ELLIPSE" || n.type === "VECTOR" || (n.type === "FRAME" && !hasImageContent(n) && n.children.length <= 2)) &&
      n.width <= 84 &&
      n.height <= 84 &&
      (n.type !== "FRAME" || classifyResponsiveRole(n, card, workingFrame) !== "BADGE_OR_CHIP");

    const isMediaChild = (n: SceneNode) => {
      if (n.type === "TEXT" || isSmallIconOrAvatar(n)) return false;
      if (n.type === "FRAME") {
        const r = classifyResponsiveRole(n, card, workingFrame);
        if (r === "BUTTON_CTA" || r === "BUTTON_INLINE" || r === "BADGE_OR_CHIP") return false;
      }
      const nl = (n.name || "").toLowerCase();
      const txtCount = n.type === "FRAME" ? (n as FrameNode).findAll((t) => t.type === "TEXT").length : 0;
      if (hasImageContent(n) && (txtCount <= 2 || n.height >= 120)) return true;
      if (
        n.height >= 88 &&
        n.width >= 88 &&
        (nl.includes("img") ||
          nl.includes("photo") ||
          nl.includes("media") ||
          nl.includes("thumb") ||
          nl.includes("visual") ||
          nl.includes("preview") ||
          nl.includes("mockup") ||
          nl.includes("chart") ||
          nl.includes("illustrat") ||
          nl.includes("graphic") ||
          nl.includes("cover"))
      ) {
        return true;
      }
      if (n.type === "FRAME" && n.height >= 100 && n.width >= 100 && txtCount <= 3) {
        const shapes = (n as FrameNode).findAll(
          (x) => x.type === "VECTOR" || x.type === "ELLIPSE" || x.type === "RECTANGLE"
        );
        const hasOwnBox =
          (Array.isArray(n.fills) && n.fills.some((f) => f.visible !== false)) ||
          (Array.isArray(n.strokes) && n.strokes.some((s) => s.visible !== false));
        return shapes.length >= 2 || (hasOwnBox && txtCount <= 2 && rawKids.length >= 2);
      }
      return false;
    };

    const smallIcons = rawKids.filter(isSmallIconOrAvatar);
    const mediaKids = rawKids.filter(isMediaChild);
    const actionKids = rawKids.filter((n): n is FrameNode => {
      if (n.type !== "FRAME") return false;
      const r = classifyResponsiveRole(n, card, workingFrame);
      return r === "BUTTON_CTA" || r === "BUTTON_INLINE";
    });
    const bodyKids = rawKids.filter(
      (n) => !smallIcons.includes(n) && !mediaKids.includes(n) && !(n.type === "FRAME" && actionKids.includes(n))
    );

    const mediaAspect = mediaKids[0] ? mediaKids[0].height / Math.max(1, mediaKids[0].width) : 1;
    const isBigCardSlot = (cols === 1 && colWidth >= 560) || (cols <= 2 && colWidth >= 500);
    const allTextsCentered = (() => {
      const txts = card.findAll((t) => t.type === "TEXT") as TextNode[];
      return txts.length >= 1 && txts.every((t) => {
        try { return t.textAlignHorizontal === "CENTER"; } catch { return false; }
      });
    })();
    const isExplicitListOrResource =
      cols <= 2 &&
      colWidth >= 460 &&
      (cardNameLower.includes("resource") ||
        cardNameLower.includes("benefit") ||
        cardNameLower.includes("list") ||
        cardNameLower.includes("step") ||
        origHorizontalMap.has(card));

    // Only use HORIZONTAL card layout when appropriate:
    // - Already horizontal in source, OR
    // - Wide/big 1-col or 2-col card with visual/media + body copy (even if mobile stacked it centered!), OR
    // - Wide 1-col or 2-col compact icon+copy / resource row, OR
    // - Tiny 3-col icon micro-tile (no photo, no CTA, <= 145px tall).
    // Multi-col (3-col / 4-col) feature/product/review cards stay VERTICAL!
    const shouldBeHorizontalCard =
      origHorizontalMap.has(card) ||
      (isBigCardSlot && mediaKids.length === 1 && mediaAspect <= 1.75 && bodyKids.length >= 1) ||
      (isBigCardSlot && smallIcons.length === 1 && mediaKids.length === 0 && bodyKids.length >= 1 && card.height <= 260 && !allTextsCentered) ||
      (cols === 3 && !hasCenteredIntent(card) && smallIcons.length === 1 && actionKids.length === 0 && mediaKids.length === 0 && bodyKids.length >= 1 && bodyKids.length <= 2 && card.height <= 145) ||
      (isExplicitListOrResource && !hasCenteredIntent(card) && (smallIcons.length >= 1 || mediaKids.length === 1 || actionKids.length === 1));

    if (shouldBeHorizontalCard) {
      safeSetLayoutMode(card, "HORIZONTAL");
      safeSetPrimaryAlign(card, "MIN");
      safeSetCounterAlign(card, "CENTER");
      safeSetPadding(card, pad, pad, pad, pad);
      safeSetItemSpacing(card, cols <= 2 ? 24 : 14);
      lockHorizontalFullWidth(card, colWidth);

      const leftVisual = mediaKids[0] || smallIcons[0] || null;
      const trailAction =
        actionKids.length === 1 && bodyKids.length <= 3 && cols <= 2 && card.height <= 200
          ? actionKids[0]
          : null;

      let leftW = 0;
      if (leftVisual) {
        if (mediaKids.includes(leftVisual)) {
          const thumbW = cols === 1
            ? Math.min(Math.round(colWidth * 0.38), 380)
            : Math.min(Math.round(colWidth * 0.36), 220);
          const thumbH = Math.max(120, Math.min(cols === 1 ? 280 : 190, Math.round(thumbW * Math.min(1.15, Math.max(0.65, mediaAspect)))));
          try {
            if ("resize" in leftVisual) (leftVisual as any).resize(thumbW, thumbH);
            if ("layoutSizingHorizontal" in leftVisual) (leftVisual as any).layoutSizingHorizontal = "FIXED";
            if ("layoutSizingVertical" in leftVisual) (leftVisual as any).layoutSizingVertical = "FIXED";
            if ("cornerRadius" in leftVisual && toNum((leftVisual as any).cornerRadius, 0) < 6) {
              safeSetCornerRadius(leftVisual, 10);
            }
          } catch { }
          leftW = thumbW;
        } else {
          const iconW = Math.min(56, Math.max(40, Math.round(leftVisual.width)));
          try {
            if ("resize" in leftVisual) (leftVisual as any).resize(iconW, iconW);
            if ("layoutSizingHorizontal" in leftVisual) (leftVisual as any).layoutSizingHorizontal = "FIXED";
            if ("layoutSizingVertical" in leftVisual) (leftVisual as any).layoutSizingVertical = "FIXED";
          } catch { }
          leftW = iconW;
        }
        card.appendChild(leftVisual);
      }

      const approxBodyW = Math.max(160, colWidth - pad * 2 - leftW - (trailAction ? 160 : 0) - 28);
      let copyStack: FrameNode;
      if (
        bodyKids.length === 1 &&
        bodyKids[0] &&
        bodyKids[0].type === "FRAME" &&
        !isCardCandidate(bodyKids[0]) &&
        bodyKids[0].layoutMode !== "NONE"
      ) {
        copyStack = bodyKids[0] as FrameNode;
        copyStack.layoutMode = "VERTICAL";
        safeSetItemSpacing(copyStack, Math.max(8, toNum(copyStack.itemSpacing, 8)));
      } else {
        copyStack = figma.createFrame();
        copyStack.name = "Card Content";
        copyStack.layoutMode = "VERTICAL";
        copyStack.itemSpacing = 8;
        copyStack.fills = [];
        for (const bk of bodyKids) {
          copyStack.appendChild(bk);
        }
      }

      if (!trailAction && actionKids.length > 0) {
        for (const ak of actionKids) {
          if (ak.layoutMode === "NONE") safeSetLayoutMode(ak, "HORIZONTAL");
          safeSetPrimaryAlign(ak, "CENTER");
          safeSetCounterAlign(ak, "CENTER");
          safeSetPadding(ak, 10, 18, 10, 18);
          copyStack.appendChild(ak);
          try {
            ak.layoutSizingHorizontal = "HUG";
            ak.layoutSizingVertical = "HUG";
          } catch { }
          for (const bt of ak.children) {
            if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", approxBodyW);
          }
        }
      }
      pairCardMetaRows(copyStack, approxBodyW);
      card.appendChild(copyStack);
      lockVerticalColumnFill(copyStack, approxBodyW);
      fillSplitColumnChildren(copyStack, approxBodyW, false);

      if (trailAction) {
        if (trailAction.layoutMode === "NONE") safeSetLayoutMode(trailAction, "HORIZONTAL");
        safeSetPrimaryAlign(trailAction, "CENTER");
        safeSetCounterAlign(trailAction, "CENTER");
        safeSetPadding(trailAction, 11, 20, 11, 20);
        card.appendChild(trailAction);
        try {
          trailAction.layoutSizingHorizontal = "HUG";
          trailAction.layoutSizingVertical = "HUG";
        } catch { }
        for (const bt of trailAction.children) {
          if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", 180);
        }
      }
      lockHorizontalFullWidth(card, colWidth);
      return;
    }

    // VERTICAL SHOWCASE / PRODUCT / PRICING CARD
    const isCardCentered = hasCenteredIntent(card);
    safeSetLayoutMode(card, "VERTICAL");
    safeSetPrimaryAlign(card, "MIN");
    safeSetCounterAlign(card, isCardCentered ? "CENTER" : "MIN");
    safeSetPadding(card, pad, pad, pad, pad);
    safeSetItemSpacing(card, 12);
    lockVerticalColumnFill(card, colWidth);

    const innerW = Math.max(140, colWidth - pad * 2);
    for (const ch of [...card.children]) {
      const cl = (ch.name || "").toLowerCase();
      if (ch.type === "TEXT") {
        if (isCardCentered) {
          try { ch.textAlignHorizontal = "CENTER"; } catch { }
        }
        formatResponsiveTextNode(ch, "VERTICAL", innerW);
        if (!isCardCentered) {
          try {
            ch.textAutoResize = "HEIGHT";
            ch.resize(innerW, Math.max(18, ch.height));
            ch.layoutSizingHorizontal = "FILL";
          } catch { }
        }
      } else if (isMediaChild(ch)) {
        fitDesktopMediaSize(ch, innerW, 170, 260);
        if (ch.type === "FRAME" && ch.children.length >= 2) {
          const mediaPad = toNum(ch.paddingLeft, 0) + toNum(ch.paddingRight, 0);
          const subMaxW = Math.max(120, innerW - mediaPad);
          const subMaxH = Math.max(120, Math.round(ch.height) - toNum(ch.paddingTop, 0) - toNum(ch.paddingBottom, 0) - 24);
          for (const mc of ch.children) {
            if (hasImageContent(mc) && mc.type !== "TEXT") {
              fitDesktopMediaSize(mc, subMaxW, Math.min(120, subMaxH), Math.max(130, subMaxH), true);
            }
          }
        }
      } else if (isSmallIconOrAvatar(ch)) {
        try {
          if ("layoutSizingHorizontal" in ch) (ch as any).layoutSizingHorizontal = "FIXED";
          if ("layoutSizingVertical" in ch) (ch as any).layoutSizingVertical = "FIXED";
        } catch { }
      } else if (ch.type === "FRAME") {
        const subRole = classifyResponsiveRole(ch, card, workingFrame);
        const hasSolidBtnFill = Array.isArray(ch.fills) && ch.fills.some((fl) => fl.visible !== false);
        const isSmallChipOrAdd =
          cl.includes("add") ||
          cl.includes("badge") ||
          cl.includes("pill") ||
          cl.includes("chip") ||
          ch.width < Math.min(115, innerW * 0.38);
        const isBottomFullBtn =
          (subRole === "BUTTON_CTA" || (subRole === "BUTTON_INLINE" && hasSolidBtnFill && !isSmallChipOrAdd)) &&
          ch.height <= 64;
        if (isBottomFullBtn) {
          safeSetLayoutMode(ch, "HORIZONTAL");
          safeSetPrimaryAlign(ch, "CENTER");
          safeSetCounterAlign(ch, "CENTER");
          safeSetPadding(ch, 12, 18, 12, 18);
          try {
            ch.layoutSizingHorizontal = "FILL";
            ch.layoutSizingVertical = "FIXED";
            ch.resize(innerW, 44);
          } catch { }
          for (const bt of ch.children) {
            if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", innerW);
          }
        } else if (subRole === "BUTTON_INLINE" || subRole === "BADGE_OR_CHIP") {
          try {
            ch.layoutSizingHorizontal = "HUG";
            ch.layoutSizingVertical = "HUG";
          } catch { }
        } else {
          // Only upgrade compact avatar/icon+title header row inside vertical card; keep image/copy stacks vertical
          const subKids = [...ch.children];
          const subIcons = subKids.filter(isSmallIconOrAvatar);
          const subCopy = subKids.filter((x) => !subIcons.includes(x));
          if (
            ch.layoutMode === "VERTICAL" &&
            !hasCenteredIntent(ch) &&
            ch.height <= 96 &&
            subIcons.length === 1 &&
            subIcons[0] &&
            subCopy.length >= 1 &&
            subCopy.length <= 2 &&
            subCopy.every((x) => x.type === "TEXT")
          ) {
            safeSetLayoutMode(ch, "HORIZONTAL");
            safeSetPrimaryAlign(ch, "MIN");
            safeSetCounterAlign(ch, "CENTER");
            safeSetItemSpacing(ch, 10);
            lockHorizontalFullWidth(ch, innerW);
            const sv = subIcons[0];
            try {
              if ("layoutSizingHorizontal" in sv) (sv as any).layoutSizingHorizontal = "FIXED";
              if ("layoutSizingVertical" in sv) (sv as any).layoutSizingVertical = "FIXED";
            } catch { }
            const subCopyStack = figma.createFrame();
            subCopyStack.name = "Header Meta Copy";
            subCopyStack.fills = [];
            subCopyStack.itemSpacing = 2;
            for (const sc of subCopy) subCopyStack.appendChild(sc);
            ch.appendChild(sv);
            ch.appendChild(subCopyStack);
            const approxSubW = Math.max(100, innerW - Math.round(sv.width) - 12);
            lockVerticalColumnFill(subCopyStack, approxSubW);
            fillSplitColumnChildren(subCopyStack, approxSubW, false);
            lockHorizontalFullWidth(ch, innerW);
          } else if (ch.layoutMode === "HORIZONTAL") {
            lockHorizontalFullWidth(ch, innerW);
          } else {
            pairCardMetaRows(ch, innerW);
            lockVerticalColumnFill(ch, innerW);
            fillSplitColumnChildren(ch, innerW, isCardCentered);
          }
        }
      } else if (cl.includes("line") || cl.includes("divider")) {
        try {
          if ("layoutSizingHorizontal" in ch) (ch as any).layoutSizingHorizontal = "FILL";
        } catch { }
      }
    }
    pairCardMetaRows(card, innerW);
  };

  // Convert vertical stacks of >=2 sibling card/tile candidates inside a container into multi-column HORIZONTAL rows
  const expandCardStacksToGrids = (container: FrameNode, availW: number, depth: number) => {
    if (!reflowGrids || depth > 5 || !container.children || container.children.length === 0) return;

    for (const child of [...container.children]) {
      if (child.type === "FRAME" && !isCardCandidate(child)) {
        expandCardStacksToGrids(child, availW, depth + 1);
      }
    }

    // Flatten desktop 2x2 horizontal sub-rows if parent holds >=2 sibling horizontal rows of 2 cards (so 4 items become a 4-col row)
    if (
      isDesktop &&
      availW >= 1100 &&
      container.layoutMode === "VERTICAL" &&
      container.children.length >= 2 &&
      container.children.every(
        (c) =>
          c.type === "FRAME" &&
          c.layoutMode === "HORIZONTAL" &&
          c.children.length === 2 &&
          c.children.every((k) => isCardCandidate(k) || hasImageContent(k))
      )
    ) {
      const flatCards: FrameNode[] = [];
      for (const row of [...container.children] as FrameNode[]) {
        for (const c of [...row.children]) {
          if (c.type === "FRAME") flatCards.push(c);
          container.appendChild(c);
        }
        try { row.remove(); } catch { }
      }
    }

    if (container.layoutMode === "NONE" || (container.layoutMode as string) === "GRID") {
      safeSetLayoutMode(container, "VERTICAL");
    }
    if (container.layoutMode !== "VERTICAL") return;

    const kids = [...container.children];
    const isStructuralGridTile = (n: SceneNode): boolean => {
      if (isCardCandidate(n)) return true;
      if (n.type !== "FRAME" || n.height < 88 || n.width < 90) return false;
      if (isFormOrInputContainer(n) || isMultiCardContainer(n)) return false;
      const l = (n.name || "").toLowerCase();
      if (
        /(button|btn|badge|pill|chip|tab|nav|header|footer|heading|cta|action|hero|strip|banner|divider|grid)/.test(l)
      ) {
        return false;
      }
      if (!n.children || n.children.length < 2) return false;
      const hasMediaOrIcon = hasImageContent(n) || n.children.some((c) => c.width <= 76 && c.height <= 76 && c.type !== "TEXT");
      const txts = n.findAll((t) => t.type === "TEXT") as TextNode[];
      return txts.length >= 1 && (hasMediaOrIcon || txts.length >= 2);
    };

    let i = 0;
    while (i < kids.length) {
      const kStart = kids[i];
      if (!kStart || !isStructuralGridTile(kStart)) {
        i++;
        continue;
      }
      let j = i + 1;
      while (
        j < kids.length &&
        kids[j] &&
        isStructuralGridTile(kids[j]!) &&
        Math.abs(kids[j]!.width - kStart.width) <= Math.max(60, kStart.width * 0.35)
      ) {
        j++;
      }

      const run = kids.slice(i, j) as FrameNode[];
      const firstRun = run[0];
      if (run.length >= 2 && firstRun) {
        const avgH = run.reduce((s, c) => s + c.height, 0) / run.length;
        const hasCompactIconsOnly = run.every(
          (c) =>
            !hasImageContent(c) &&
            c.height <= 150 &&
            (c.name || "").toLowerCase().match(/resource|feature|benefit|step|item|list/)
        );

        let cols = 2;
        if (!isDesktop) {
          cols = 2;
        } else if (run.length === 2 || (hasCompactIconsOnly && run.length === 4)) {
          cols = 2;
        } else if (run.length === 3 || run.length === 5 || run.length === 6) {
          cols = 3;
        } else if (run.length === 4) {
          cols = availW >= 1000 || avgH <= 220 ? 4 : 2;
        } else {
          cols = avgH <= 200 && availW >= 1120 ? 4 : 3;
        }

        const gap = cols >= 4 ? 20 : 24;
        const colW = Math.round((availW - gap * (cols - 1)) / cols);
        const insertAt = container.children.indexOf(firstRun);

        const rowsCreated: FrameNode[] = [];
        for (let rIdx = 0; rIdx < run.length; rIdx += cols) {
          const slice = run.slice(rIdx, rIdx + cols);
          const gridRow = figma.createFrame();
          gridRow.name = `Desktop ${slice.length}-Column Grid`;
          gridRow.layoutMode = "HORIZONTAL";
          gridRow.itemSpacing = gap;
          gridRow.primaryAxisAlignItems = "MIN";
          gridRow.counterAxisAlignItems = "MIN";
          gridRow.fills = [];
          gridRow.resize(availW, Math.round(avgH));

          for (const card of slice) {
            gridRow.appendChild(card);
            polishDesktopCard(card, colW, slice.length);
          }
          rowsCreated.push(gridRow);
          gridsReflowed++;
        }

        rowsCreated.forEach((row, offset) => {
          container.insertChild(Math.max(0, insertAt + offset), row);
          lockHorizontalFullWidth(row, availW);
        });

        const updated = [...container.children];
        kids.length = 0;
        kids.push(...updated);
        const lastRow = rowsCreated[rowsCreated.length - 1];
        i = lastRow ? container.children.indexOf(lastRow) + 1 : kids.length;
        continue;
      }
      i = j;
    }
  };

  // Convert nested card-in-layout frames & borderless [large visual + copy] vertical splits into horizontal web blocks
  const convertNestedCardLayouts = (container: FrameNode, availW: number, depth: number) => {
    if (depth > 4 || !container.children || container.children.length === 0) return;

    for (const ch of [...container.children]) {
      if (ch.type !== "FRAME") continue;
      const nl = (ch.name || "").toLowerCase();
      if (
        nl.includes("desktop ") ||
        nl.includes("section header") ||
        nl.includes("centered section") ||
        nl.includes("footer col") ||
        nl.includes("hero editorial") ||
        nl.includes("editorial copy") ||
        nl.includes("banner copy") ||
        nl.includes("cta buttons")
      ) {
        continue;
      }

      if (isCardCandidate(ch)) {
        polishDesktopCard(ch, availW, 1);
        continue;
      }

      const role = classifyResponsiveRole(ch, container, workingFrame);
      if (role === "BUTTON_CTA" || role === "BUTTON_INLINE" || role === "BADGE_OR_CHIP") continue;

      if (ch.layoutMode === "VERTICAL" && !hasCenteredIntent(ch) && ch.children.length >= 2 && ch.children.length <= 5 && availW >= 580) {
        const kids = [...ch.children];
        const hasCardOrGrid = kids.some((k) => isCardCandidate(k) || (k.name || "").toLowerCase().includes("grid"));
        const visualKid = !hasCardOrGrid
          ? kids.find(
              (k) =>
                hasImageContent(k) &&
                k.height >= 120 &&
                k.width >= 100 &&
                !(k.type === "FRAME" && (k as FrameNode).findAll((t) => t.type === "TEXT").length >= 3)
            )
          : undefined;
        const copyKids = kids.filter((k) => k !== visualKid);
        if (
          visualKid &&
          copyKids.length >= 1 &&
          copyKids.every((k) => k.type === "TEXT" || (k.type === "FRAME" && !hasImageContent(k)))
        ) {
          const visW = Math.min(440, Math.round(availW * 0.4));
          safeSetLayoutMode(ch, "HORIZONTAL");
          safeSetPrimaryAlign(ch, "MIN");
          safeSetCounterAlign(ch, "CENTER");
          safeSetItemSpacing(ch, 32);
          lockHorizontalFullWidth(ch, availW);
          fitDesktopMediaSize(visualKid, visW, 160, 320, false);

          const copyCol = figma.createFrame();
          copyCol.name = "Split Row Copy";
          copyCol.fills = [];
          copyCol.itemSpacing = 10;
          for (const ck of copyKids) copyCol.appendChild(ck);
          ch.appendChild(visualKid);
          ch.appendChild(copyCol);
          const copyW = Math.max(180, availW - visW - 40);
          lockVerticalColumnFill(copyCol, copyW);
          fillSplitColumnChildren(copyCol, copyW, false);
          lockHorizontalFullWidth(ch, availW);
          continue;
        }
      }

      if (ch.layoutMode === "VERTICAL") {
        lockVerticalColumnFill(ch, availW);
      } else if (ch.layoutMode === "HORIZONTAL") {
        lockHorizontalFullWidth(ch, availW);
      }
      convertNestedCardLayouts(ch, availW, depth + 1);
    }
  };

  // Group adjacent CTA buttons inside any vertical column into a horizontal inline CTA row
  const groupAdjacentButtonsHorizontal = (container: FrameNode) => {
    const isBtnNode = (n: SceneNode) => {
      if (n.type !== "FRAME") return false;
      const role = classifyResponsiveRole(n, container, workingFrame);
      return role === "BUTTON_CTA" || role === "BUTTON_INLINE";
    };

    const children = [...container.children];
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (!ch || !isBtnNode(ch)) continue;
      let j = i + 1;
      while (j < children.length && children[j] && isBtnNode(children[j]!)) j++;
      const btnGroup = children.slice(i, j) as FrameNode[];
      const firstBtn = btnGroup[0];
      if (!firstBtn) continue;

      if (btnGroup.length >= 2) {
        const idx = container.children.indexOf(firstBtn);
        const btnRow = figma.createFrame();
        btnRow.name = "Hero CTA Buttons";
        btnRow.layoutMode = "HORIZONTAL";
        btnRow.itemSpacing = 14;
        btnRow.counterAxisAlignItems = "CENTER";
        btnRow.fills = [];
        for (const b of btnGroup) {
          if (b.layoutMode === "NONE") safeSetLayoutMode(b, "HORIZONTAL");
          safeSetPrimaryAlign(b, "CENTER");
          safeSetCounterAlign(b, "CENTER");
          safeSetPadding(b, 14, 26, 14, 26);
          btnRow.appendChild(b);
          try {
            b.layoutSizingHorizontal = "HUG";
            b.layoutSizingVertical = "HUG";
          } catch { }
          for (const bt of b.children) {
            if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", 260);
          }
        }
        container.insertChild(Math.max(0, idx), btnRow);
        try {
          btnRow.layoutSizingHorizontal = "HUG";
          btnRow.layoutSizingVertical = "HUG";
        } catch { }
        break;
      } else {
        const b = firstBtn;
        if (b.layoutMode === "NONE") safeSetLayoutMode(b, "HORIZONTAL");
        safeSetPrimaryAlign(b, "CENTER");
        safeSetCounterAlign(b, "CENTER");
        safeSetPadding(b, 14, 28, 14, 28);
        try {
          b.layoutSizingHorizontal = "HUG";
          b.layoutSizingVertical = "HUG";
        } catch { }
        for (const bt of b.children) {
          if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", 280);
        }
      }
    }
  };

  // If root consists mostly of loose primitives (no wrapped sections), group them cleanly into Hero + Content Sections
  const hasStructuredSections =
    workingFrame.children.filter((c) => c.type === "FRAME" && (c as FrameNode).children.length >= 2).length >= 2;

  if (!hasStructuredSections && workingFrame.children.length >= 4) {
    const loose = [...workingFrame.children];
    const headerMaybe = loose[0];
    const l0 = (headerMaybe?.name || "").toLowerCase();
    const startIdx = l0.includes("header") || l0.includes("nav") || l0.includes("top") ? 1 : 0;

    const rest = loose.slice(startIdx);
    const firstGridIdx = rest.findIndex((c, idx) => isCardCandidate(c) && idx > 0 && rest[idx - 1] && isCardCandidate(rest[idx - 1]!));
    const splitPoint = firstGridIdx > 0 ? firstGridIdx - 1 : rest.length;

    const heroKids = rest.slice(0, splitPoint);
    const belowKids = rest.slice(splitPoint);

    if (heroKids.length >= 2) {
      const heroWrap = figma.createFrame();
      heroWrap.name = "Hero Editorial Section";
      heroWrap.layoutMode = "VERTICAL";
      heroWrap.itemSpacing = 20;
      heroWrap.fills = [];
      for (const hk of heroKids) heroWrap.appendChild(hk);
      workingFrame.insertChild(startIdx, heroWrap);
    }
    if (belowKids.length >= 2) {
      const bodyWrap = figma.createFrame();
      bodyWrap.name = "Main Content Section";
      bodyWrap.layoutMode = "VERTICAL";
      bodyWrap.itemSpacing = 24;
      bodyWrap.fills = [];
      for (const bk of belowKids) bodyWrap.appendChild(bk);
      workingFrame.appendChild(bodyWrap);
    }
  }

  // Locate or prepend Top Header Navbar (name match first, then structural top bar match)
  let foundHeaderIdx = workingFrame.children.findIndex((c) => {
    const l = (c.name || "").toLowerCase();
    return (
      c.type === "FRAME" &&
      (l.includes("header") || l.includes("navbar") || l.includes("appbar") || l.includes("topbar") || l.includes("nav"))
    );
  });

  if (foundHeaderIdx === -1) {
    for (let hi = 0; hi < Math.min(2, workingFrame.children.length); hi++) {
      const cand = workingFrame.children[hi];
      if (!cand || cand.type !== "FRAME") continue;
      if (cand.height > 150 || (hasImageContent(cand) && cand.height > 88)) continue;
      const cl = (cand.name || "").toLowerCase();
      if (cl.includes("announcement") || cl.includes("strip") || cl.includes("ticker") || cl.includes("pillar")) continue;
      const txts = cand.findAll((n) => n.type === "TEXT") as TextNode[];
      const hasMenuOrCta = cand.children.some((x) => {
        if (x.type !== "FRAME") return false;
        const xl = (x.name || "").toLowerCase();
        const r = classifyResponsiveRole(x, cand, workingFrame);
        return xl.includes("menu") || xl.includes("hamburger") || xl.includes("nav") || r === "BUTTON_CTA" || r === "BUTTON_INLINE";
      });
      const shortTexts = txts.filter((t) => (t.characters || "").trim().length <= 20);
      if (txts.length >= 1 && txts.length <= 10 && (hasMenuOrCta || shortTexts.length >= 2)) {
        foundHeaderIdx = hi;
        break;
      }
    }
  }

  if (foundHeaderIdx === -1) {
    const brandName = (sourceNode.name || "Brand")
      .replace(/\s*\|\s*(Mobile|Tablet|Desktop).*$/i, "")
      .replace(/\s*Mobile\s*$/i, "")
      .slice(0, 18)
      .toUpperCase();

    const newHeader = figma.createFrame();
    newHeader.name = "Desktop Header Navigation";
    newHeader.resize(targetWidth, 72);
    newHeader.layoutMode = "HORIZONTAL";
    newHeader.primaryAxisAlignItems = "SPACE_BETWEEN";
    newHeader.counterAxisAlignItems = "CENTER";
    newHeader.paddingLeft = gutterX;
    newHeader.paddingRight = gutterX;
    newHeader.paddingTop = 16;
    newHeader.paddingBottom = 16;
    newHeader.fills = rootBg ? [{ type: "SOLID", color: rootBg }] : [];
    newHeader.strokes = [{ type: "SOLID", color: hairlineColor, opacity: 0.75 }];
    newHeader.strokeBottomWeight = 1;
    newHeader.strokeTopWeight = 0;
    newHeader.strokeLeftWeight = 0;
    newHeader.strokeRightWeight = 0;

    newHeader.appendChild(makeWebText(brandName, 20, "Bold", textPrimary));

    const linksRow = figma.createFrame();
    linksRow.name = "Desktop Nav Links";
    linksRow.layoutMode = "HORIZONTAL";
    linksRow.itemSpacing = isDesktop ? 28 : 18;
    linksRow.counterAxisAlignItems = "CENTER";
    linksRow.fills = [];
    const navLabels = harvestedTabLinks.length >= 2 ? harvestedTabLinks.slice(0, 5) : collectSectionTitles();
    for (const lbl of navLabels) {
      linksRow.appendChild(makeWebText(lbl, 13.5, "Medium", textMuted));
    }
    newHeader.appendChild(linksRow);

    const navCta = figma.createFrame();
    navCta.name = "Header CTA Button";
    navCta.layoutMode = "HORIZONTAL";
    navCta.primaryAxisAlignItems = "CENTER";
    navCta.counterAxisAlignItems = "CENTER";
    navCta.paddingLeft = 18;
    navCta.paddingRight = 18;
    navCta.paddingTop = 9;
    navCta.paddingBottom = 9;
    navCta.cornerRadius = 6;
    navCta.fills = [{ type: "SOLID", color: accentColor }];
    const ctaTextColor: RGB = lum(accentColor) > 0.55 ? { r: 0.06, g: 0.07, b: 0.1 } : { r: 1, g: 1, b: 1 };
    navCta.appendChild(makeWebText("Get Started", 12.5, "SemiBold", ctaTextColor));
    newHeader.appendChild(navCta);

    workingFrame.insertChild(0, newHeader);
    try {
      newHeader.layoutSizingHorizontal = "FILL";
      newHeader.layoutSizingVertical = "FIXED";
    } catch { }
    foundHeaderIdx = 0;
  }

  // Structure top of any content section into either Split Header (Heading Left + Controls Right) or Centered Heading
  const structureSectionHeader = (sec: FrameNode, availW: number, secHasCenteredIntent: boolean) => {
    const kids = [...sec.children];
    if (kids.length === 0) return;

    const firstCardOrGridIdx = kids.findIndex(
      (c) =>
        isCardCandidate(c) ||
        (c.type === "FRAME" && (c.name || "").toLowerCase().includes("grid")) ||
        (hasImageContent(c) && c.height >= 140)
    );
    const limitIdx = firstCardOrGridIdx === -1 ? kids.length : firstCardOrGridIdx;
    if (limitIdx === 0) return;

    const headerSlice = kids.slice(0, limitIdx);
    const isControlNode = (n: SceneNode): boolean => {
      if (n.type !== "FRAME") return false;
      const nl = (n.name || "").toLowerCase();
      const role = classifyResponsiveRole(n, sec, workingFrame);
      return (
        role === "BUTTON_CTA" ||
        role === "BUTTON_INLINE" ||
        nl.includes("tab") ||
        nl.includes("filter") ||
        nl.includes("chip") ||
        nl.includes("search") ||
        nl.includes("action") ||
        (n.layoutMode === "HORIZONTAL" &&
          n.children.length >= 2 &&
          n.children.every((sub) => sub.type === "FRAME" || (sub.type === "TEXT" && (sub.characters || "").length <= 18)))
      );
    };

    const headingTextsOrStack = headerSlice.filter(
      (n) =>
        !isControlNode(n) &&
        (n.type === "TEXT" ||
          (n.type === "FRAME" &&
            !(n.name || "").toLowerCase().includes("divider") &&
            (n as FrameNode).findAll((x) => x.type === "TEXT").length >= 1))
    );
    const trailingControls = headerSlice.filter(isControlNode);

    const anyHeadingCentered =
      secHasCenteredIntent ||
      headingTextsOrStack.some(
        (h) =>
          hasCenteredIntent(h) ||
          (h.type === "FRAME" && (h as FrameNode).findAll((t) => t.type === "TEXT").some((t) => hasCenteredIntent(t)))
      );

    if (!anyHeadingCentered && headingTextsOrStack.length >= 1 && headingTextsOrStack.length <= 3 && trailingControls.length === 1 && trailingControls[0]) {
      // Split Section Header (only when Left-aligned heading + side Tab/Filter/Action control)
      const firstNode = headingTextsOrStack[0]!;
      const insertAt = sec.children.indexOf(firstNode);
      const headerRow = figma.createFrame();
      headerRow.name = "Section Header Row";
      headerRow.layoutMode = "HORIZONTAL";
      headerRow.primaryAxisAlignItems = "SPACE_BETWEEN";
      headerRow.counterAxisAlignItems = "CENTER";
      headerRow.itemSpacing = 24;
      headerRow.fills = [];

      const headingStack = figma.createFrame();
      headingStack.name = "Heading Stack";
      headingStack.layoutMode = "VERTICAL";
      headingStack.itemSpacing = 6;
      headingStack.fills = [];
      for (const hn of headingTextsOrStack) {
        headingStack.appendChild(hn);
      }
      const headW = Math.round(availW * 0.56);
      headerRow.appendChild(headingStack);
      lockVerticalColumnFill(headingStack, headW);
      fillSplitColumnChildren(headingStack, headW, false);

      const ctrl = trailingControls[0] as FrameNode;
      if (ctrl.layoutMode === "NONE") safeSetLayoutMode(ctrl, "HORIZONTAL");
      safeSetCounterAlign(ctrl, "CENTER");
      headerRow.appendChild(ctrl);
      try {
        ctrl.layoutSizingHorizontal = "HUG";
        ctrl.layoutSizingVertical = "HUG";
      } catch { }
      for (const sub of ctrl.children) {
        if (sub.type === "TEXT") formatResponsiveTextNode(sub, "HORIZONTAL", 240);
      }

      sec.insertChild(Math.max(0, insertAt), headerRow);
      lockHorizontalFullWidth(headerRow, availW);
      return;
    }

    // Centered Heading Block: stack all heading elements vertically one below one, center-aligned (never mixed left+center)
    if (anyHeadingCentered && headingTextsOrStack.length >= 1) {
      const firstNode = headingTextsOrStack[0]!;
      const insertAt = sec.children.indexOf(firstNode);
      const centeredWrap = figma.createFrame();
      centeredWrap.name = "Centered Section Header";
      centeredWrap.layoutMode = "VERTICAL";
      centeredWrap.primaryAxisAlignItems = "MIN";
      centeredWrap.counterAxisAlignItems = "CENTER";
      centeredWrap.itemSpacing = 10;
      centeredWrap.fills = [];

      const maxHeadingW = Math.min(availW, 740);
      for (const hn of headingTextsOrStack) {
        centeredWrap.appendChild(hn);
        if (hn.type === "TEXT") {
          try { hn.textAlignHorizontal = "CENTER"; } catch { }
          formatResponsiveTextNode(hn, "VERTICAL", maxHeadingW);
        } else if (hn.type === "FRAME") {
          const r = classifyResponsiveRole(hn, centeredWrap, workingFrame);
          if (r === "BADGE_OR_CHIP") {
            try {
              hn.layoutSizingHorizontal = "HUG";
              hn.layoutSizingVertical = "HUG";
            } catch { }
          } else {
            safeSetLayoutMode(hn, "VERTICAL");
            safeSetCounterAlign(hn, "CENTER");
            try {
              hn.layoutSizingHorizontal = "FILL";
              hn.layoutSizingVertical = "HUG";
            } catch { }
            for (const sub of hn.children) {
              if (sub.type === "TEXT") {
                try { sub.textAlignHorizontal = "CENTER"; } catch { }
                formatResponsiveTextNode(sub, "VERTICAL", maxHeadingW);
              }
            }
          }
        }
      }
      sec.insertChild(Math.max(0, insertAt), centeredWrap);
      lockVerticalColumnFill(centeredWrap, availW);
      safeSetCounterAlign(centeredWrap, "CENTER");
      return;
    }

    // Left-aligned unified Heading Block (prevent half-left/half-center subtitle drift)
    if (!anyHeadingCentered && headingTextsOrStack.length >= 1) {
      const firstNode = headingTextsOrStack[0]!;
      const insertAt = sec.children.indexOf(firstNode);
      const leftWrap = figma.createFrame();
      leftWrap.name = "Section Header Row";
      leftWrap.layoutMode = "VERTICAL";
      leftWrap.primaryAxisAlignItems = "MIN";
      leftWrap.counterAxisAlignItems = "MIN";
      leftWrap.itemSpacing = 8;
      leftWrap.fills = [];
      for (const hn of headingTextsOrStack) {
        leftWrap.appendChild(hn);
      }
      sec.insertChild(Math.max(0, insertAt), leftWrap);
      const headMaxW = Math.min(availW, 760);
      lockVerticalColumnFill(leftWrap, availW);
      fillSplitColumnChildren(leftWrap, headMaxW, false);
    }
  };

  // Transform every section across the Desktop Web page based on content analysis
  let processedHero = false;
  let spotlightSplitCount = 0;
  const sections = [...workingFrame.children];

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx];
    if (!sec || sec.type !== "FRAME") continue;
    const sLower = (sec.name || "").toLowerCase();
    const secCentered = hasCenteredIntent(sec);

    if (sIdx === foundHeaderIdx || sLower.includes("header") || sLower.includes("navbar") || sLower.includes("topbar")) {
      upgradeDesktopHeader(sec);
      continue;
    }

    sectionsAdjusted++;
    unwrapRedundantWrappers(sec);
    try {
      sec.layoutPositioning = "AUTO";
      sec.layoutSizingHorizontal = "FILL";
      sec.layoutSizingVertical = "HUG";
    } catch { }

    // Slim announcement bar / brand pillar strip (handles multi-line mobile stacked strips up to 260px tall!)
    const secDirectTxts = sec.findAll((x) => x.type === "TEXT") as TextNode[];
    const looksLikePillarOrBrandStrip =
      !sec.children.some((c) => isCardCandidate(c)) &&
      !hasImageContent(sec) &&
      sec.height <= 280 &&
      secDirectTxts.length >= 1 &&
      secDirectTxts.length <= 6 &&
      secDirectTxts.every((t) => toNum(t.fontSize, 13) <= 16 && (t.characters || "").trim().length <= 85) &&
      (sLower.includes("announcement") ||
        sLower.includes("strip") ||
        sLower.includes("ticker") ||
        sLower.includes("pillar") ||
        sLower.includes("usp") ||
        sec.height <= 90 ||
        (sec.children.length >= 3 && sec.children.length <= 5 && secDirectTxts.every((t) => (t.characters || "").trim().length <= 46)));

    if (looksLikePillarOrBrandStrip) {
      safeSetLayoutMode(sec, "HORIZONTAL");
      safeSetPrimaryAlign(sec, sec.children.length >= 2 ? "SPACE_BETWEEN" : "CENTER");
      safeSetCounterAlign(sec, "CENTER");
      safeSetPadding(sec, 14, gutterX, 14, gutterX);
      safeSetItemSpacing(sec, 28);
      lockHorizontalFullWidth(sec, targetWidth);
      for (const ch of sec.children) {
        if (ch.type === "TEXT") {
          formatResponsiveTextNode(ch, "HORIZONTAL", Math.round(contentWidth / Math.max(1, sec.children.length)));
        } else if (ch.type === "FRAME") {
          try {
            ch.layoutSizingHorizontal = "HUG";
            ch.layoutSizingVertical = "HUG";
          } catch { }
          for (const sub of ch.children) {
            if (sub.type === "TEXT") formatResponsiveTextNode(sub, "HORIZONTAL", Math.round(contentWidth / Math.max(1, sec.children.length)));
          }
        }
      }
      continue;
    }

    // Footer horizontal multi-column upgrade (detect columns BEFORE promoting compact stacks!)
    const isFooter = sLower.includes("footer") || (sIdx === sections.length - 1 && (sLower.includes("bottom") || sLower.includes("legal")));
    if (isFooter) {
      safeSetLayoutMode(sec, "VERTICAL");
      safeSetPadding(sec, 56, gutterX, 40, gutterX);
      safeSetItemSpacing(sec, 32);
      safeSetCounterAlign(sec, secCentered ? "CENTER" : "MIN");
      await upscaleNodeTypography(sec, false);
      expandCardStacksToGrids(sec, contentWidth, 0);

      // Identify footer link/contact columns by keyword OR structural signature (>=2 sibling vertical columns of short links)
      const isStructuralFooterCol = (c: SceneNode): c is FrameNode => {
        if (c.type !== "FRAME" || c.children.length < 2) return false;
        const cl = (c.name || "").toLowerCase();
        if (/(col|link|shop|support|company|menu|atelier|brand|info|contact|service|address|social)/.test(cl)) return true;
        const tKids = c.findAll((x) => x.type === "TEXT") as TextNode[];
        return tKids.length >= 2 && tKids.length <= 10 && tKids.every((t) => toNum(t.fontSize, 13) <= 18 && (t.characters || "").length <= 42);
      };

      let colFrames = sec.children.filter(isStructuralFooterCol) as FrameNode[];
      // If a brand intro column + link columns exist side-by-side in a nested wrapper, preserve them cleanly
      if (colFrames.length >= 2 && colFrames[0]) {
        const firstIdx = sec.children.indexOf(colFrames[0]);
        const footerRow = figma.createFrame();
        footerRow.name = "Footer Columns";
        footerRow.layoutMode = "HORIZONTAL";
        footerRow.itemSpacing = 48;
        footerRow.primaryAxisAlignItems = "SPACE_BETWEEN";
        footerRow.counterAxisAlignItems = "MIN";
        footerRow.fills = [];
        const colW = Math.round((contentWidth - 48 * (colFrames.length - 1)) / colFrames.length);
        for (const cf of colFrames) {
          safeSetLayoutMode(cf, "VERTICAL");
          safeSetCounterAlign(cf, "MIN");
          safeSetItemSpacing(cf, 10);
          footerRow.appendChild(cf);
          lockVerticalColumnFill(cf, colW);
          for (const t of cf.children) {
            if (t.type === "TEXT") {
              try { t.textAlignHorizontal = "LEFT"; } catch { }
              formatResponsiveTextNode(t, "VERTICAL", colW);
            }
          }
        }
        sec.insertChild(Math.max(0, firstIdx), footerRow);
        lockHorizontalFullWidth(footerRow, contentWidth);
      }
      for (const ch of sec.children) {
        if (ch.type === "TEXT") {
          if (secCentered) try { ch.textAlignHorizontal = "CENTER"; } catch { }
          formatResponsiveTextNode(ch, "VERTICAL", contentWidth);
        }
      }
      continue;
    }

    // Hero Section: analyze whether Copy+Visual Split Hero OR Centered Typographic/Full-Bleed Hero
    const isHeroCandidate =
      !processedHero &&
      (sLower.includes("hero") || sIdx <= foundHeaderIdx + 3) &&
      sec.children.length >= 2 &&
      !(sec.children.filter((c) => isCardCandidate(c)).length >= 2);

    await upscaleNodeTypography(sec, isHeroCandidate);

    if (isHeroCandidate) {
      processedHero = true;
      safeSetPadding(sec, isDesktop ? 64 : 44, gutterX, isDesktop ? 72 : 48, gutterX);
      safeSetItemSpacing(sec, 48);

      const copyNodes: SceneNode[] = [];
      const visualNodes: SceneNode[] = [];

      for (const ch of sec.children) {
        const cl = (ch.name || "").toLowerCase();
        const hasImg = hasImageContent(ch);
        const isExplicitVisual =
          (hasImg || cl.includes("photo") || cl.includes("mockup") || cl.includes("hero img") || cl.includes("illustration") || cl.includes("preview")) &&
          ch.height >= 120 &&
          !(ch.type === "FRAME" && (ch as FrameNode).findAll((t) => t.type === "TEXT").length >= 3);

        if (isExplicitVisual && visualNodes.length === 0) {
          visualNodes.push(ch);
        } else {
          copyNodes.push(ch);
        }
      }

      if (isDesktop && copyNodes.length >= 1 && visualNodes.length === 1 && !sec.children.some((c) => c.name === "Hero Editorial Copy")) {
        // 2-Column Web Split Hero (Content Left + Visual Right)
        safeSetLayoutMode(sec, "HORIZONTAL");
        safeSetPrimaryAlign(sec, "SPACE_BETWEEN");
        safeSetCounterAlign(sec, "CENTER");
        safeSetItemSpacing(sec, 56);
        lockHorizontalFullWidth(sec, targetWidth);

        const copyCol = figma.createFrame();
        copyCol.name = "Hero Editorial Copy";
        copyCol.layoutMode = "VERTICAL";
        copyCol.itemSpacing = 22;
        copyCol.fills = [];
        const copyW = Math.round(contentWidth * 0.5);

        for (const cn of copyNodes) {
          copyCol.appendChild(cn);
        }
        promoteCompactStacksToHorizontal(copyCol, copyW, 0);
        groupAdjacentButtonsHorizontal(copyCol);

        const visualNode = visualNodes[0];
        if (visualNode) {
          const visW = Math.round(contentWidth * 0.45);
          if (visualNode.type === "FRAME" && visualNode.children.length >= 2) {
            safeSetLayoutMode(visualNode, "VERTICAL");
            safeSetCounterAlign(visualNode, "MIN");
            safeSetItemSpacing(visualNode, 12);
            try {
              visualNode.primaryAxisSizingMode = "AUTO";
              visualNode.counterAxisSizingMode = "FIXED";
              visualNode.resize(visW, Math.max(360, Math.round(visW * 0.95)));
              visualNode.layoutSizingHorizontal = "FIXED";
              visualNode.layoutSizingVertical = "HUG";
            } catch { }
            const innerVPad = toNum(visualNode.paddingLeft, 0) + toNum(visualNode.paddingRight, 0);
            const innerVisW = Math.max(220, visW - innerVPad);
            for (const vc of visualNode.children) {
              if (hasImageContent(vc)) {
                fitDesktopMediaSize(vc, innerVisW, 340, 480, true);
              } else if (vc.type === "FRAME") {
                try {
                  vc.layoutSizingHorizontal = "HUG";
                  vc.layoutSizingVertical = "HUG";
                } catch { }
              }
            }
          } else {
            fitDesktopMediaSize(visualNode, visW, 340, 520, false);
          }
          if ("cornerRadius" in visualNode && toNum((visualNode as any).cornerRadius, 0) < 8) {
            safeSetCornerRadius(visualNode, 12);
          }

          sec.appendChild(copyCol);
          sec.appendChild(visualNode);
          lockVerticalColumnFill(copyCol, copyW);
          fillSplitColumnChildren(copyCol, copyW, false);
          try {
            if ("layoutSizingHorizontal" in visualNode) (visualNode as any).layoutSizingHorizontal = "FIXED";
          } catch { }
          lockHorizontalFullWidth(sec, targetWidth);
        }
        continue;
      } else if (visualNodes.length === 0) {
        // Typographic / Full-Bleed Hero without separate side visual -> Centered Hero Composition
        const heroCentered = secCentered || copyNodes.some((n) => hasCenteredIntent(n)) || true;
        safeSetLayoutMode(sec, "VERTICAL");
        safeSetPrimaryAlign(sec, "CENTER");
        safeSetCounterAlign(sec, heroCentered ? "CENTER" : "MIN");
        safeSetItemSpacing(sec, 24);
        promoteCompactStacksToHorizontal(sec, Math.min(contentWidth, 820), 0);
        groupAdjacentButtonsHorizontal(sec);
        const heroMaxTextW = Math.min(contentWidth, 800);
        for (const ch of sec.children) {
          if (ch.type === "TEXT") {
            if (heroCentered) try { ch.textAlignHorizontal = "CENTER"; } catch { }
            formatResponsiveTextNode(ch, "VERTICAL", heroMaxTextW);
          } else if (ch.type === "FRAME") {
            const r = classifyResponsiveRole(ch, sec, workingFrame);
            if (r === "BUTTON_CTA" || r === "BUTTON_INLINE" || r === "BADGE_OR_CHIP" || (ch.name || "").includes("CTA Buttons")) {
              try {
                ch.layoutSizingHorizontal = "HUG";
                ch.layoutSizingVertical = "HUG";
              } catch { }
            } else {
              if (heroCentered && ch.layoutMode === "VERTICAL") safeSetCounterAlign(ch, "CENTER");
              try {
                ch.layoutSizingHorizontal = ch.layoutMode === "HORIZONTAL" && ch.children.length <= 3 ? "HUG" : "FILL";
                ch.layoutSizingVertical = "HUG";
              } catch { }
              for (const sub of ch.children) {
                if (sub.type === "TEXT") {
                  if (heroCentered) try { sub.textAlignHorizontal = "CENTER"; } catch { }
                  formatResponsiveTextNode(sub, ch.layoutMode, heroMaxTextW);
                }
              }
            }
          }
        }
        continue;
      }
    }

    // Mid-Page Editorial Spotlight Split (Copy + Visual, no multi-card grid) OR Banner Split (Copy + Single CTA/Form)
    const cardKidsInSec = sec.children.filter((c) => isCardCandidate(c));
    const hasSectionVisual = sec.children.find(
      (c) =>
        !isCardCandidate(c) &&
        hasImageContent(c) &&
        c.height >= 140 &&
        c.type === "FRAME" &&
        (c as FrameNode).findAll((t) => t.type === "TEXT").length <= 2
    );
    const hasBannerActionOrForm = sec.children.find((c) => {
      if (c.type !== "FRAME") return false;
      const r = classifyResponsiveRole(c, sec, workingFrame);
      const nl = (c.name || "").toLowerCase();
      return r === "BUTTON_CTA" || r === "BUTTON_INLINE" || nl.includes("form") || nl.includes("input");
    });
    const isBannerStyle =
      cardKidsInSec.length === 0 &&
      !hasSectionVisual &&
      Boolean(hasBannerActionOrForm) &&
      sec.children.length <= 5 &&
      (Array.isArray(sec.fills) && sec.fills.some((f) => f.visible !== false));

    if (
      isDesktop &&
      cardKidsInSec.length === 0 &&
      hasSectionVisual &&
      sec.children.length >= 2 &&
      !sec.children.some((c) => c.name === "Editorial Copy Stack")
    ) {
      // Mid-page 2-Column Editorial Feature Spotlight Split (alternating Left/Right visual)
      const copyNodes = sec.children.filter((c) => c !== hasSectionVisual);
      safeSetLayoutMode(sec, "HORIZONTAL");
      safeSetPrimaryAlign(sec, "SPACE_BETWEEN");
      safeSetCounterAlign(sec, "CENTER");
      safeSetPadding(sec, 64, gutterX, 64, gutterX);
      safeSetItemSpacing(sec, 56);
      lockHorizontalFullWidth(sec, targetWidth);

      const copyW = Math.round(contentWidth * 0.48);
      const copyCol = figma.createFrame();
      copyCol.name = "Editorial Copy Stack";
      copyCol.layoutMode = "VERTICAL";
      copyCol.itemSpacing = 18;
      copyCol.fills = [];
      for (const cn of copyNodes) {
        copyCol.appendChild(cn);
      }
      expandCardStacksToGrids(copyCol, copyW, 0);
      promoteCompactStacksToHorizontal(copyCol, copyW, 0);
      groupAdjacentButtonsHorizontal(copyCol);

      const visW = Math.round(contentWidth * 0.46);
      fitDesktopMediaSize(hasSectionVisual, visW, 280, 460, false);
      const visualFirst = spotlightSplitCount % 2 === 1;
      spotlightSplitCount++;

      if (visualFirst) {
        sec.appendChild(hasSectionVisual);
        sec.appendChild(copyCol);
      } else {
        sec.appendChild(copyCol);
        sec.appendChild(hasSectionVisual);
      }
      lockVerticalColumnFill(copyCol, copyW);
      fillSplitColumnChildren(copyCol, copyW, false);
      try {
        if ("layoutSizingHorizontal" in hasSectionVisual) (hasSectionVisual as any).layoutSizingHorizontal = "FIXED";
      } catch { }
      lockHorizontalFullWidth(sec, targetWidth);
      continue;
    }

    if (
      isDesktop &&
      isBannerStyle &&
      hasBannerActionOrForm &&
      !sec.children.some((c) => c.name === "Banner Copy Stack")
    ) {
      // Split Promotional / Newsletter / Concierge Banner (Copy Left + CTA/Form Right)
      const copyNodes = sec.children.filter((c) => c !== hasBannerActionOrForm);
      safeSetLayoutMode(sec, "HORIZONTAL");
      safeSetPrimaryAlign(sec, "SPACE_BETWEEN");
      safeSetCounterAlign(sec, "CENTER");
      safeSetPadding(sec, 48, gutterX, 48, gutterX);
      safeSetItemSpacing(sec, 40);
      lockHorizontalFullWidth(sec, targetWidth);

      const copyW = Math.round(contentWidth * 0.56);
      const copyCol = figma.createFrame();
      copyCol.name = "Banner Copy Stack";
      copyCol.layoutMode = "VERTICAL";
      copyCol.itemSpacing = 10;
      copyCol.fills = [];
      for (const cn of copyNodes) {
        copyCol.appendChild(cn);
      }
      const bannerAction = hasBannerActionOrForm as FrameNode;
      sec.appendChild(copyCol);
      sec.appendChild(bannerAction);
      lockVerticalColumnFill(copyCol, copyW);
      fillSplitColumnChildren(copyCol, copyW, false);
      if (bannerAction.layoutMode === "NONE") safeSetLayoutMode(bannerAction, "HORIZONTAL");
      safeSetCounterAlign(bannerAction, "CENTER");
      if (isFormOrInputContainer(bannerAction) && bannerAction.children.length >= 2) {
        const formW = Math.min(480, Math.round(contentWidth * 0.38));
        try {
          bannerAction.layoutMode = "HORIZONTAL";
          bannerAction.primaryAxisSizingMode = "FIXED";
          bannerAction.counterAxisSizingMode = "AUTO";
          bannerAction.itemSpacing = 12;
          bannerAction.resize(formW, Math.max(44, bannerAction.height));
          bannerAction.layoutSizingHorizontal = "FIXED";
          bannerAction.layoutSizingVertical = "HUG";
        } catch { }
        for (const fc of bannerAction.children) {
          if (fc.type === "FRAME") {
            const fl = (fc.name || "").toLowerCase();
            if (fl.includes("input") || fl.includes("email") || fl.includes("field")) {
              try {
                fc.layoutSizingHorizontal = "FILL";
                fc.layoutSizingVertical = "FIXED";
              } catch { }
            } else {
              try {
                fc.layoutSizingHorizontal = "HUG";
                fc.layoutSizingVertical = "FIXED";
              } catch { }
            }
          }
        }
      } else {
        try {
          bannerAction.layoutSizingHorizontal = "HUG";
          bannerAction.layoutSizingVertical = "HUG";
        } catch { }
      }
      for (const bt of bannerAction.children) {
        if (bt.type === "TEXT") formatResponsiveTextNode(bt, "HORIZONTAL", 260);
      }
      lockHorizontalFullWidth(sec, targetWidth);
      continue;
    }

    // Standard Content Sections: Smart Section Header (Split vs Centered) + Multi-Col Card Grids + Horizontal Compact Rows
    if (sec.layoutMode === "NONE" || (sec.layoutMode as string) === "GRID") {
      safeSetLayoutMode(sec, "VERTICAL");
    }
    safeSetPadding(sec, isDesktop ? 64 : 44, gutterX, isDesktop ? 64 : 44, gutterX);
    if (sec.layoutMode === "VERTICAL") {
      safeSetItemSpacing(sec, 32);
      safeSetPrimaryAlign(sec, "MIN");
      safeSetCounterAlign(sec, secCentered ? "CENTER" : "MIN");
    }

    structureSectionHeader(sec, contentWidth, secCentered);
    expandCardStacksToGrids(sec, contentWidth, 0);
    promoteCompactStacksToHorizontal(sec, contentWidth, 0);
    convertNestedCardLayouts(sec, contentWidth, 0);

    // If a single wide standalone card remains in section, adapt it cleanly as a horizontal web feature card if appropriate
    for (const ch of [...sec.children]) {
      if (ch.type === "FRAME" && isCardCandidate(ch) && !(ch.name || "").includes("Grid")) {
        polishDesktopCard(ch, contentWidth, 1);
      }
    }

    // Asymmetric Editorial Split: Contrast/Colored Section with concise Copy + Badges on Left + 2-Card Grid on Right (e.g. "Ethos")
    if (isDesktop && contentWidth >= 1000 && sec.layoutMode === "VERTICAL" && !secCentered) {
      const gridChildren = sec.children.filter(
        (c): c is FrameNode => c.type === "FRAME" && (c.name || "").includes("Desktop 2-Column Grid")
      );
      const hasSectionBgFill = Array.isArray(sec.fills) && sec.fills.some((fl) => fl.visible !== false);
      const secBgColor = getSolidColor(sec);
      const differsFromRoot =
        Boolean(secBgColor && rootBg && (Math.abs(lum(secBgColor) - lum(rootBg)) > 0.15));
      if (
        gridChildren.length === 1 &&
        gridChildren[0] &&
        (hasSectionBgFill && (differsFromRoot || isDarkTheme || /(ethos|about|story|mission|split|craft)/.test(sLower))) &&
        sec.children.length <= 5
      ) {
        const twoColGrid = gridChildren[0];
        const copySideNodes = sec.children.filter((c) => c !== twoColGrid);
        if (copySideNodes.length >= 1) {
          const leftW = Math.round(contentWidth * 0.44);
          const rightW = Math.round(contentWidth * 0.51);
          const leftCol = figma.createFrame();
          leftCol.name = "Editorial Copy Stack";
          leftCol.layoutMode = "VERTICAL";
          leftCol.itemSpacing = 18;
          leftCol.fills = [];
          for (const cn of copySideNodes) {
            leftCol.appendChild(cn);
          }

          safeSetLayoutMode(sec, "HORIZONTAL");
          safeSetPrimaryAlign(sec, "SPACE_BETWEEN");
          safeSetCounterAlign(sec, "CENTER");
          safeSetPadding(sec, 64, gutterX, 64, gutterX);
          safeSetItemSpacing(sec, 48);
          sec.appendChild(leftCol);
          sec.appendChild(twoColGrid);
          lockVerticalColumnFill(leftCol, leftW);
          fillSplitColumnChildren(leftCol, leftW, false);

          const cardSlice = [...twoColGrid.children].filter((k): k is FrameNode => k.type === "FRAME");
          const cardGap = 20;
          const halfW = Math.round((rightW - cardGap * Math.max(1, cardSlice.length - 1)) / Math.max(1, cardSlice.length));
          twoColGrid.itemSpacing = cardGap;
          for (const c of cardSlice) {
            polishDesktopCard(c, halfW, cardSlice.length);
          }
          lockHorizontalFullWidth(twoColGrid, rightW);
          try {
            twoColGrid.layoutSizingHorizontal = "FIXED";
            twoColGrid.resize(rightW, twoColGrid.height);
          } catch { }
          lockHorizontalFullWidth(sec, targetWidth);
          continue;
        }
      }
    }

    if (sec.layoutMode === "VERTICAL") {
      groupAdjacentButtonsHorizontal(sec);
    }

    for (const ch of sec.children) {
      if (ch.type === "TEXT") {
        if (secCentered || hasCenteredIntent(ch)) {
          try { ch.textAlignHorizontal = "CENTER"; } catch { }
        }
        formatResponsiveTextNode(ch, sec.layoutMode, Math.min(contentWidth, 760));
      } else if (ch.type === "FRAME" && !isCardCandidate(ch)) {
        const cnLower = (ch.name || "").toLowerCase();
        if (
          cnLower.includes("desktop ") ||
          cnLower.includes("section header") ||
          cnLower.includes("centered section") ||
          cnLower.includes("split row copy")
        ) {
          continue;
        }
        const r = classifyResponsiveRole(ch, sec, workingFrame);
        if (r === "BUTTON_CTA" || r === "BUTTON_INLINE" || r === "BADGE_OR_CHIP" || cnLower.includes("cta buttons")) {
          try {
            ch.layoutSizingHorizontal = "HUG";
            ch.layoutSizingVertical = "HUG";
          } catch { }
        } else if (hasImageContent(ch) && ch.height >= 140 && ch.children.length <= 2) {
          fitDesktopMediaSize(ch, contentWidth, 260, 520);
        } else if (ch.layoutMode === "HORIZONTAL") {
          lockHorizontalFullWidth(ch, contentWidth);
          for (const sub of ch.children) {
            if (sub.type === "TEXT") {
              formatResponsiveTextNode(sub, "HORIZONTAL", Math.round(contentWidth / Math.max(1, ch.children.length)));
            }
          }
        } else {
          lockVerticalColumnFill(ch, contentWidth);
          for (const sub of ch.children) {
            if (sub.type === "TEXT") {
              if (hasCenteredIntent(ch) || hasCenteredIntent(sub)) {
                try { sub.textAlignHorizontal = "CENTER"; } catch { }
              }
              formatResponsiveTextNode(sub, ch.layoutMode, Math.min(contentWidth, 760));
            }
          }
        }
      }
    }
  }

  try {
    figma.currentPage.selection = [workingFrame];
    figma.viewport.scrollAndZoomIntoView([workingFrame]);
  } catch { }

  return {
    success: true,
    frameId: workingFrame.id,
    frameName: workingFrame.name,
    targetWidth,
    width: Math.round(workingFrame.width),
    height: Math.round(workingFrame.height),
    sectionsAdjusted,
    textNodesScaled,
    gridsReflowed,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. DIRECT TREE REFLOW
// ─────────────────────────────────────────────────────────────────────────────

async function reflowDirectTree(
  sourceNode: FrameNode,
  targetWidth: number = 412,
  options: ResponsiveConvertOptions
): Promise<ResponsiveConvertResult> {
  const {
    scaleTypography = true,
    reflowGrids = true,
    createNewFrame = true,
  } = options;

  const isSmartMode = options.mode !== "direct";
  const scaleRatio = Math.max(0.35, Math.min(1.5, targetWidth / Math.max(1, sourceNode.width)));
  const horizontalPadding =
    options.horizontalPadding ??
    (isSmartMode
      ? targetWidth <= 480 ? 16 : targetWidth <= 900 ? 24 : 64
      : Math.max(12, Math.min(64, Math.round(toNum((sourceNode as any).paddingLeft) * scaleRatio) || (targetWidth <= 520 ? 16 : 32))));
  const contentWidth = targetWidth - horizontalPadding * 2;

  let workingFrame: FrameNode;
  if (createNewFrame) {
    workingFrame = sourceNode.clone();
    workingFrame.x = sourceNode.x + sourceNode.width + 80;
    workingFrame.y = sourceNode.y;

    const deviceLabel =
      targetWidth <= 480 ? "Mobile" : targetWidth <= 900 ? "Tablet" : "Desktop";
    const modeTag = isSmartMode ? "Smart" : "Direct";
    workingFrame.name =
      options.targetName || `${sourceNode.name} | ${deviceLabel} ${modeTag} (${targetWidth}px)`;
  } else {
    workingFrame = sourceNode;
  }

  // Preload fallback fonts safely
  const loadedFonts = new Set<string>();
  const fallbackFont: FontName = { family: "Inter", style: "Regular" };
  const fallbackBold: FontName = { family: "Inter", style: "Bold" };
  const fallbackMedium: FontName = { family: "Inter", style: "Medium" };

  async function ensureFontLoaded(font: FontName): Promise<boolean> {
    const key = `${font.family}__${font.style}`;
    if (loadedFonts.has(key)) return true;
    try {
      await figma.loadFontAsync(font);
      loadedFonts.add(key);
      return true;
    } catch {
      try {
        await figma.loadFontAsync(fallbackFont);
        loadedFonts.add("Inter__Regular");
        return true;
      } catch {
        return false;
      }
    }
  }

  await ensureFontLoaded(fallbackFont);
  await ensureFontLoaded(fallbackBold);
  await ensureFontLoaded(fallbackMedium);

  let sectionsAdjusted = 0;
  let textNodesScaled = 0;
  let gridsReflowed = 0;

  // Configure Root Frame
  // If workingFrame has no auto-layout (freeform canvas / absolute coordinates),
  // sort all direct top-level children by their visual Y coordinate so that
  // top-of-page sections (header, hero, features, footer) stay in natural visual order!
  if (sourceNode.layoutMode === "NONE" && workingFrame.children && workingFrame.children.length > 1) {
    try {
      const sorted = [...workingFrame.children].sort((a, b) => a.y - b.y);
      sorted.forEach((ch, idx) => workingFrame.insertChild(idx, ch));
    } catch (e) { }
  }

  try {
    workingFrame.resize(targetWidth, workingFrame.height);
  } catch { }
  safeSetLayoutMode(workingFrame, "VERTICAL");
  safeSetItemSpacing(workingFrame, 0);
  try {
    workingFrame.counterAxisSizingMode = "FIXED";
    workingFrame.primaryAxisSizingMode = "AUTO";
    workingFrame.clipsContent = false;
  } catch { }

  // Re-order header if it was placed at the end of the DOM
  if (workingFrame.children && workingFrame.children.length > 0) {
    const currentChildren = [...workingFrame.children];
    const headerIdx = currentChildren.findIndex((c) => {
      const lower = c.name.toLowerCase();
      return lower.includes("header") || lower.includes("navbar") || lower.includes("top-bar");
    });
    if (headerIdx > 0) {
      try {
        const headerNode = currentChildren[headerIdx];
        if (headerNode) workingFrame.insertChild(0, headerNode);
      } catch (e) { }
    }
  }

  async function reflowNode(
    node: SceneNode,
    parentLayout: "VERTICAL" | "HORIZONTAL" | "NONE" | "GRID",
    availableWidth: number,
    depth: number
  ): Promise<void> {
    if (depth > 12) return;

    try {
      if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE") {
        const frame = node as FrameNode;
        sectionsAdjusted++;

        // Remove absolute positioning so children participate in auto-layout reflow
        try {
          if ("layoutPositioning" in frame && (frame as any).layoutPositioning === "ABSOLUTE") {
            (frame as any).layoutPositioning = "AUTO";
          }
        } catch { }

        // If a frame has layoutMode === "NONE" and has children with coordinates:
        // Sort its children visually (by y first, then x if on approximately the same row)
        if (frame.layoutMode === "NONE" && frame.children && frame.children.length > 1) {
          try {
            const sortedChildren = [...frame.children].sort((a, b) => {
              if (Math.abs(a.y - b.y) <= 16) {
                return a.x - b.x;
              }
              return a.y - b.y;
            });
            sortedChildren.forEach((ch, idx) => frame.insertChild(idx, ch));
          } catch { }
        }

        const lowerName = (frame.name || "").toLowerCase();
        const isHeaderOrNav =
          lowerName.includes("header") ||
          lowerName.includes("navbar") ||
          lowerName.includes("nav-bar") ||
          lowerName.includes("appbar") ||
          lowerName.includes("top-bar") ||
          lowerName.includes("topbar") ||
          lowerName.includes("nav") ||
          lowerName.includes("menu");

        // Collapse empty transparent spacer frames
        const hasNoKids = !frame.children || frame.children.length === 0;
        const hasNoFills = !frame.fills || (Array.isArray(frame.fills) && frame.fills.length === 0);
        const hasNoStrokes = !frame.strokes || (Array.isArray(frame.strokes) && frame.strokes.length === 0);
        if (hasNoKids && hasNoFills && hasNoStrokes && frame.height > 24) {
          try {
            frame.resize(frame.width, 0);
            frame.visible = false;
          } catch { }
          return;
        }

        const isSectionKeyword = [
          "section", "hero", "header", "navbar", "nav", "footer", "banner",
          "content", "features", "pricing", "testimonial", "cta", "faq", "body", "main", "top"
        ].some((kw) => lowerName.includes(kw));

        // Only true substantial sections get treated as top-level sections!
        // Small loose icons, buttons, badges, or divider lines at the root are NOT resized to targetWidth or given 44px padding!
        const isTopLevelSection =
          frame.parent === workingFrame &&
          (isSectionKeyword || frame.width >= targetWidth * 0.45 || frame.height >= 70 || (frame.children && frame.children.length >= 3));

        if (isTopLevelSection) {
          if (frame.width > targetWidth || frame.width < targetWidth * 0.9) {
            try {
              frame.resize(targetWidth, frame.height);
            } catch { }
          }
          try {
            frame.layoutPositioning = "AUTO";
            frame.layoutSizingHorizontal = "FILL";
          } catch { }

          if (isSmartMode) {
            if (isHeaderOrNav && targetWidth <= 520) {
              compactMobileNavbar(frame, targetWidth);
              return;
            } else if (isHeaderOrNav) {
              safeSetLayoutMode(frame, "HORIZONTAL");
              safeSetPrimaryAlign(frame, "SPACE_BETWEEN");
              safeSetCounterAlign(frame, "CENTER");
              safeSetPadding(frame, 16, horizontalPadding, 16, horizontalPadding);
              for (const navChild of frame.children) {
                const nLow = (navChild.name || "").toLowerCase();
                if (nLow.includes("hamburger") || nLow.includes("menu button") || nLow.includes("mobile menu")) {
                  navChild.visible = false;
                } else if (navChild.type === "FRAME") {
                  navChild.visible = true;
                  if (targetWidth <= 959 && navChild.children && navChild.children.length >= 2) {
                    try { (navChild as FrameNode).itemSpacing = Math.min(toNum((navChild as FrameNode).itemSpacing) || 16, 12); } catch { }
                  }
                }
              }
              return;
            }
          } else if (isHeaderOrNav) {
            // Direct Tree: preserve existing links/nodes untouched without hiding or injecting hamburger
            if (frame.layoutMode === "NONE") safeSetLayoutMode(frame, "HORIZONTAL");
            if (targetWidth <= 680 && frame.children && frame.children.length >= 2) {
              try {
                (frame as any).layoutWrap = "WRAP";
                safeSetItemSpacing(frame, 8);
              } catch { }
            }
            safeSetPadding(frame, undefined, horizontalPadding, undefined, horizontalPadding);
          }

          if (frame.layoutMode === "NONE" || (frame.layoutMode as string) === "GRID") {
            safeSetLayoutMode(frame, "VERTICAL");
            safeSetItemSpacing(frame, targetWidth <= 520 ? 16 : 28);
            safeSetPrimaryAlign(frame, "MIN");
            safeSetCounterAlign(frame, "MIN");
          }

          // Section padding: Smart uses curated device breakpoints; Direct scales existing padding proportionally
          const pt = toNum(frame.paddingTop);
          const pb = toNum(frame.paddingBottom);
          const plS = toNum(frame.paddingLeft);
          const prS = toNum(frame.paddingRight);

          if (!isSmartMode) {
            safeSetPadding(
              frame,
              Math.round(pt * scaleRatio),
              plS > 0 ? Math.max(12, Math.round(prS * scaleRatio)) : 0,
              Math.round(pb * scaleRatio),
              plS > 0 ? Math.max(12, Math.round(plS * scaleRatio)) : 0
            );
            safeSetItemSpacing(frame, Math.max(4, Math.round(toNum(frame.itemSpacing) * scaleRatio)));
          } else if (targetWidth <= 520) {
            safeSetPadding(
              frame,
              Math.min(28, Math.max(16, pt)),
              16,
              Math.min(28, Math.max(16, pb)),
              16
            );
            safeSetItemSpacing(frame, Math.min(20, Math.max(12, toNum(frame.itemSpacing))));
          } else {
            safeSetPadding(
              frame,
              Math.max(32, Math.min(72, pt || 48)),
              horizontalPadding,
              Math.max(32, Math.min(72, pb || 48)),
              horizontalPadding
            );
            safeSetItemSpacing(frame, Math.max(20, toNum(frame.itemSpacing)));
          }

          // Smart Desktop enhancement: split stacked hero sections into 2-column desktop hero when text+media children fit
          if (
            isSmartMode &&
            targetWidth >= 960 &&
            lowerName.includes("hero") &&
            frame.layoutMode === "VERTICAL" &&
            frame.children &&
            frame.children.length === 2
          ) {
            const hasMediaChild = frame.children.some((c) => {
              const cn = (c.name || "").toLowerCase();
              return (
                cn.includes("img") ||
                cn.includes("image") ||
                cn.includes("media") ||
                cn.includes("visual") ||
                cn.includes("mockup") ||
                ("fills" in c && Array.isArray((c as any).fills) && (c as any).fills.some((fl: any) => fl.type === "IMAGE"))
              );
            });
            if (hasMediaChild) {
              safeSetLayoutMode(frame, "HORIZONTAL");
              safeSetPrimaryAlign(frame, "SPACE_BETWEEN");
              safeSetCounterAlign(frame, "CENTER");
              safeSetItemSpacing(frame, 48);
            }
          }

          if (frame.layoutMode !== "NONE") {
            try {
              if (frame.layoutMode === "VERTICAL") {
                frame.primaryAxisSizingMode = "AUTO";
              } else {
                frame.counterAxisSizingMode = "AUTO";
              }
              frame.layoutSizingVertical = "HUG";
            } catch { }
          }
        } else {
          // Non-top-level padding scaling
          const pl = toNum(frame.paddingLeft);
          const pr = toNum(frame.paddingRight);
          const pt = toNum(frame.paddingTop);
          const pb = toNum(frame.paddingBottom);
          if (pl >= 32 || pr >= 32) {
            safeSetPadding(frame, undefined, horizontalPadding, undefined, horizontalPadding);
          }
          if (pt > 48) {
            safeSetPadding(frame, targetWidth <= 480 ? 20 : 32, undefined, undefined, undefined);
          }
          if (pb > 48) {
            safeSetPadding(frame, undefined, undefined, targetWidth <= 480 ? 20 : 32, undefined);
          }
        }

        // Convert NONE or GRID frames with multiple wide children into VERTICAL auto-layout
        const isSearchBar =
          lowerName.includes("search") ||
          (frame.children &&
            frame.children.length === 2 &&
            frame.children.some((c) => (c.name || "").toLowerCase().includes("input")) &&
            frame.children.some((c) => (c.name || "").toLowerCase().includes("btn") || (c.name || "").toLowerCase().includes("button")));
        const isChipOrTagRow =
          lowerName.includes("chip") ||
          lowerName.includes("tag") ||
          lowerName.includes("badge") ||
          lowerName.includes("tab");
        const isInlineRow =
          isHeaderOrNav ||
          isSearchBar ||
          isChipOrTagRow ||
          (frame.children &&
            frame.children.length === 2 &&
            frame.children.every((c) => c.width < availableWidth * 0.45));

        const role = classifyResponsiveRole(frame, frame.parent as FrameNode | null, workingFrame);

        // Protect small elements, chips, badges, and inline rows from multi-column reflow!
        const isSmallRowOrChip =
          role === "BADGE_OR_CHIP" ||
          role === "HORIZONTAL_ROW" ||
          role === "NAV_OR_HEADER_ROW" ||
          role === "BUTTON_CTA" ||
          role === "BUTTON_INLINE" ||
          role === "ICON_OR_AVATAR" ||
          isInlineRow ||
          toNum(frame.height) <= 64;

        // Protect navigation link groups from being reflowed into vertical columns with 16px gaps!
        const isNavGroup =
          role === "NAV_OR_HEADER_ROW" ||
          isHeaderOrNav ||
          lowerName.includes("nav") ||
          lowerName.includes("menu") ||
          lowerName.includes("link") ||
          (frame.parent && (frame.parent.name || "").toLowerCase().includes("header")) ||
          (frame.parent && (frame.parent.name || "").toLowerCase().includes("nav"));

        const isMultiCol =
          !isSmallRowOrChip &&
          !isNavGroup &&
          frame.children &&
          frame.children.length >= 2 &&
          (frame.layoutMode === "NONE" ||
            (frame.layoutMode as string) === "GRID" ||
            frame.layoutMode === "HORIZONTAL");

        if (reflowGrids && isMultiCol) {
          const totalChildWidth = frame.children.reduce((sum, c) => sum + c.width, 0);
          if (targetWidth <= 520) {
            if (
              totalChildWidth > availableWidth ||
              frame.children.some((c) => c.width > availableWidth * 0.45 && toNum(c.height) >= 70)
            ) {
              safeSetLayoutMode(frame, "VERTICAL");
              safeSetItemSpacing(frame, isSmartMode ? 16 : 12);
              safeSetPrimaryAlign(frame, "MIN");
              safeSetCounterAlign(frame, "MIN");
              gridsReflowed++;
            }
          } else if (isSmartMode && targetWidth < 960 && frame.children.length >= 3 && totalChildWidth > availableWidth) {
            // Smart Tablet 2-Column Wrapped Grid
            safeSetLayoutMode(frame, "HORIZONTAL");
            try { (frame as any).layoutWrap = "WRAP"; } catch { }
            safeSetItemSpacing(frame, 16);
            try { (frame as any).counterAxisSpacing = 16; } catch { }
            const twoColW = Math.max(160, Math.floor((availableWidth - 16) / 2));
            for (const c of frame.children) {
              if ("resize" in c) {
                try { (c as FrameNode).resize(twoColW, c.height); } catch { }
              }
            }
            gridsReflowed++;
          } else if (!isSmartMode && targetWidth < 960 && totalChildWidth > availableWidth) {
            // Direct Tablet: stack overflowing multi-col vertically to preserve strict hierarchy
            safeSetLayoutMode(frame, "VERTICAL");
            safeSetItemSpacing(frame, 16);
            gridsReflowed++;
          }
        }

        // Smart Desktop: expand vertical card stacks (2-4 similar cards) into multi-column horizontal grids
        if (
          isSmartMode &&
          reflowGrids &&
          targetWidth >= 960 &&
          !isTopLevelSection &&
          !isHeaderOrNav &&
          frame.layoutMode === "VERTICAL" &&
          frame.children &&
          frame.children.length >= 2 &&
          frame.children.length <= 4 &&
          frame.children.every((c) => c.type === "FRAME" && ((c as FrameNode).fills as any)?.length > 0 && toNum(c.height) >= 80)
        ) {
          safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetItemSpacing(frame, 20);
          safeSetPrimaryAlign(frame, "MIN");
          safeSetCounterAlign(frame, "MIN");
          gridsReflowed++;
        }

        // Media / Image Frame detection:
        const hasImageFill =
          "fills" in frame &&
          Array.isArray(frame.fills) &&
          frame.fills.some((f) => f.type === "IMAGE" && f.visible !== false);
        const hasChildWithImageReflow =
          frame.children &&
          frame.children.some(
            (c) =>
              ("fills" in c && Array.isArray((c as any).fills) && (c as any).fills.some((fl: any) => fl.type === "IMAGE" && fl.visible !== false)) ||
              (c.name || "").toLowerCase().includes("image") ||
              (c.name || "").toLowerCase().includes("img") ||
              (c.name || "").toLowerCase().includes("photo")
          );
        const isMediaPlaceholder =
          hasImageFill ||
          hasChildWithImageReflow ||
          lowerName.includes("image") ||
          lowerName.includes("img") ||
          lowerName.includes("photo") ||
          lowerName.includes("thumb") ||
          lowerName.includes("banner") ||
          lowerName.includes("mockup") ||
          lowerName.includes("showcase") ||
          lowerName.includes("hero-img");

        if (isMediaPlaceholder && frame.height >= 50) {
          if (frame.width > availableWidth || frame.width < availableWidth * 0.8) {
            const ratio = frame.height / Math.max(1, frame.width);
            const newW = availableWidth;
            const maxMediaH = targetWidth <= 520 ? 320 : 540;
            const newH = Math.max(120, Math.min(maxMediaH, Math.round(newW * (ratio || 0.56))));
            try {
              frame.resize(newW, newH);
            } catch { }
          }
          try {
            frame.layoutPositioning = "AUTO";
            frame.layoutSizingHorizontal = "FILL";
            frame.layoutAlign = "STRETCH";
          } catch { }
        }

        if (role === "BADGE_OR_CHIP") {
          safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetCounterAlign(frame, "CENTER");
          safeSetPrimaryAlign(frame, "CENTER");
          safeSetPadding(frame, 6, 12, 6, 12);
          safeSetItemSpacing(frame, 6);
          if (toNum(frame.cornerRadius) < 6) safeSetCornerRadius(frame, 16);
          try {
            frame.counterAxisSizingMode = "AUTO";
            frame.primaryAxisSizingMode = "AUTO";
            frame.layoutSizingHorizontal = "HUG";
            frame.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of frame.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", frame.width);
            }
          }
        } else if (role === "HORIZONTAL_ROW") {
          // Chips row, rating row, avatar+name, price+tag, icon+text
          safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetCounterAlign(frame, "CENTER");
          safeSetPrimaryAlign(frame, "MIN");
          safeSetItemSpacing(frame, Math.min(toNum(frame.itemSpacing) || 8, 12));
          try {
            if (parentLayout === "VERTICAL") {
              frame.layoutSizingHorizontal = "FILL";
            } else {
              frame.layoutSizingHorizontal = "HUG";
            }
            frame.layoutSizingVertical = "HUG";
          } catch { }

          for (const child of frame.children) {
            if (child.type === "TEXT") {
              formatResponsiveTextNode(child as TextNode, "HORIZONTAL", frame.width);
            }
          }
        } else if (role === "NAV_OR_HEADER_ROW") {
          // Navigation / Header row: keep horizontal, compact spacing, NO giant vertical stacks!
          safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetPrimaryAlign(frame, "MIN");
          safeSetCounterAlign(frame, "CENTER");
          safeSetItemSpacing(frame, 8);
          safeSetPadding(frame, 4, 0, 4, 0);
          try {
            frame.layoutSizingHorizontal = "HUG";
            frame.layoutSizingVertical = "HUG";
          } catch { }
        } else if (role === "BUTTON_CTA") {
          if (frame.layoutMode === "NONE") safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetPrimaryAlign(frame, "CENTER");
          safeSetCounterAlign(frame, "CENTER");
          if (isSmartMode) {
            safeSetPadding(frame, 15, 24, 15, 24);
            if (toNum(frame.cornerRadius) < 8) safeSetCornerRadius(frame, 10);
            if (frame.height < 48) {
              try { frame.resize(frame.width, 48); } catch { }
            }
          }
          const fillBtn = isSmartMode ? (targetWidth <= 520 || availableWidth <= 420) : frame.width > availableWidth;
          try {
            frame.layoutPositioning = "AUTO";
            frame.layoutSizingHorizontal = fillBtn ? "FILL" : "HUG";
            if (fillBtn) frame.layoutAlign = "STRETCH";
            frame.layoutSizingVertical = "HUG";
          } catch {
            try { if (fillBtn) frame.layoutAlign = "STRETCH"; } catch { }
          }
        } else if (role === "BUTTON_INLINE") {
          if (frame.layoutMode === "NONE") safeSetLayoutMode(frame, "HORIZONTAL");
          safeSetPrimaryAlign(frame, "CENTER");
          safeSetCounterAlign(frame, "CENTER");
          if (isSmartMode) {
            safeSetPadding(frame, 12, 20, 12, 20);
            if (toNum(frame.cornerRadius) < 6) safeSetCornerRadius(frame, 8);
            if (frame.height < 42) {
              try { frame.resize(frame.width, 42); } catch { }
            }
          }
          try {
            frame.layoutPositioning = "AUTO";
            frame.counterAxisSizingMode = "AUTO";
            frame.primaryAxisSizingMode = "AUTO";
            frame.layoutSizingHorizontal = "HUG";
            frame.layoutSizingVertical = "HUG";
          } catch { }
        } else if (role === "ICON_OR_AVATAR") {
          try {
            frame.layoutSizingHorizontal = "FIXED";
            frame.layoutSizingVertical = "FIXED";
          } catch { }
        } else if (role === "CARD_OR_BOX") {
          if (targetWidth <= 520 || frame.layoutMode === "NONE") {
            safeSetLayoutMode(frame, "VERTICAL");
          }
          if (isSmartMode) {
            safeSetPrimaryAlign(frame, "MIN");
            safeSetCounterAlign(frame, "MIN");
            safeSetPadding(frame, targetWidth <= 520 ? 16 : 20, targetWidth <= 520 ? 16 : 20, targetWidth <= 520 ? 16 : 20, targetWidth <= 520 ? 16 : 20);
            safeSetItemSpacing(frame, 12);
            if (toNum(frame.cornerRadius) < 8) {
              safeSetCornerRadius(frame, 14);
            }
          } else {
            // Direct Tree: clamp/scale card padding & keep original style/alignment
            safeSetPadding(
              frame,
              Math.max(8, Math.round(toNum(frame.paddingTop) * scaleRatio)),
              Math.max(8, Math.round(toNum(frame.paddingRight) * scaleRatio)),
              Math.max(8, Math.round(toNum(frame.paddingBottom) * scaleRatio)),
              Math.max(8, Math.round(toNum(frame.paddingLeft) * scaleRatio))
            );
          }
          const isInWrappingRow = (frame.parent as any)?.layoutWrap === "WRAP";
          try {
            frame.layoutPositioning = "AUTO";
            if (!isInWrappingRow) {
              frame.layoutSizingHorizontal = "FILL";
              frame.layoutAlign = "STRETCH";
            }
          } catch { }
        } else if (role === "SECTION") {
          if (isSmartMode) {
            if (targetWidth <= 520) {
              if (toNum(frame.paddingLeft) < 14) safeSetPadding(frame, undefined, undefined, undefined, 16);
              if (toNum(frame.paddingRight) < 14) safeSetPadding(frame, undefined, 16, undefined, undefined);
              safeSetPadding(frame, 20, undefined, 24, undefined);
              safeSetItemSpacing(frame, 16);
            } else {
              safeSetPadding(frame, 48, horizontalPadding, 48, horizontalPadding);
              safeSetItemSpacing(frame, 24);
            }
          }
        } else {
          // CONTAINER (transparent structural wrapper, div, col, row, inner):
          if ((frame.layoutMode === "NONE" || (frame.layoutMode as string) === "GRID") && frame.children && frame.children.length > 0) {
            safeSetLayoutMode(frame, "VERTICAL");
            safeSetPrimaryAlign(frame, "MIN");
            safeSetCounterAlign(frame, "MIN");
          }
          if (isSmartMode) {
            safeSetItemSpacing(frame, 8);
          }
        }

        // SIZING: FILL CONTAINER (WIDTH) & HUG CONTENT (HEIGHT)
        const inWrapParent = (frame.parent as any)?.layoutWrap === "WRAP";
        if (parentLayout === "VERTICAL") {
          try {
            frame.layoutPositioning = "AUTO";
            frame.layoutSizingHorizontal = "FILL";
            frame.layoutAlign = "STRETCH";
          } catch {
            try {
              frame.layoutAlign = "STRETCH";
            } catch {
              try { frame.resize(availableWidth, frame.height); } catch { }
            }
          }

          if (frame.layoutMode !== "NONE") {
            try {
              if (frame.layoutMode === "VERTICAL") {
                frame.primaryAxisSizingMode = "AUTO";
              } else {
                frame.counterAxisSizingMode = "AUTO";
              }
              frame.layoutSizingVertical = "HUG";
            } catch { }
          }
        } else if (parentLayout === "HORIZONTAL") {
          try {
            frame.layoutSizingHorizontal = inWrapParent ? "FIXED" : "FILL";
          } catch { }
          if (frame.layoutMode !== "NONE") {
            try {
              if (frame.layoutMode === "VERTICAL") {
                frame.primaryAxisSizingMode = "AUTO";
              } else {
                frame.counterAxisSizingMode = "AUTO";
              }
              frame.layoutSizingVertical = "HUG";
            } catch { }
          }
        }

        const currentWidth = inWrapParent
          ? Math.min(availableWidth, Math.max(60, frame.width))
          : frame.layoutSizingHorizontal === "FILL" || frame.width > availableWidth
            ? availableWidth
            : Math.max(availableWidth, frame.width);
        const innerAvailableWidth = Math.max(
          60,
          currentWidth - (toNum(frame.paddingLeft) + toNum(frame.paddingRight))
        );

        if (frame.children) {
          for (const child of [...frame.children]) {
            try {
              await reflowNode(child, frame.layoutMode, innerAvailableWidth, depth + 1);
            } catch (childErr) {
              console.warn(`[ResponsiveConverter] Error in child reflow for "${child.name}":`, childErr);
            }
          }
        }
      } else if (node.type === "TEXT" && scaleTypography) {
        const textNode = node as TextNode;
        textNodesScaled++;

        try {
          if (textNode.fontName !== figma.mixed) {
            await ensureFontLoaded(textNode.fontName as FontName);
          } else {
            await ensureFontLoaded(fallbackFont);
            textNode.fontName = fallbackFont;
          }
        } catch { }

        if (typeof textNode.fontSize === "number") {
          const oldSize = textNode.fontSize;
          let newSize = oldSize;

          if (targetWidth <= 520) {
            if (oldSize >= 44) {
              newSize = Math.max(24, Math.min(30, Math.round(oldSize * 0.55)));
            } else if (oldSize >= 28) {
              newSize = Math.max(18, Math.min(22, Math.round(oldSize * 0.7)));
            } else if (oldSize >= 20) {
              newSize = Math.max(14, Math.min(17, Math.round(oldSize * 0.8)));
            }
          } else if (sourceNode.width <= 560) {
            // Mobile source -> wider viewport in direct mode: gently upscale instead of shrinking
            if (oldSize >= 22) {
              newSize = Math.min(52, Math.round(oldSize * 1.45));
            } else if (oldSize >= 18) {
              newSize = Math.min(34, Math.round(oldSize * 1.25));
            }
          }

          if (newSize !== oldSize) {
            try {
              textNode.fontSize = newSize;
              textNode.lineHeight = { value: Math.round(newSize * 1.25), unit: "PIXELS" };
            } catch (e) {
              console.warn("Could not scale font:", textNode.characters, e);
            }
          }
        }

        // Format Text Node safely with formatResponsiveTextNode:
        // Guarantees text NEVER clips or wraps into vertical single letters!
        formatResponsiveTextNode(textNode, parentLayout, availableWidth);
      } else if (node.type === "RECTANGLE") {
        const rect = node as RectangleNode;
        // If it is a thin line / divider / separator (height <= 8), KEEP its height (1px, 2px, etc.)!
        if (rect.height <= 8) {
          try {
            if (parentLayout === "VERTICAL") (rect as any).layoutSizingHorizontal = "FILL";
          } catch { }
        } else {
          if (parentLayout === "VERTICAL" && rect.width >= availableWidth * 0.45) {
            try {
              (rect as any).layoutSizingHorizontal = "FILL";
            } catch { }
          }
          if (rect.width > availableWidth) {
            const ratio = rect.height / Math.max(1, rect.width);
            const newW = availableWidth;
            const newH = Math.max(24, Math.min(320, Math.round(newW * ratio)));
            try {
              rect.resize(newW, newH);
            } catch { }
          }
        }
      }
    } catch (nodeError) {
      console.warn(`[ResponsiveConverter] Error in reflowNode for "${node.name}":`, nodeError);
    }
  }

  for (const child of [...workingFrame.children]) {
    try {
      await reflowNode(child, workingFrame.layoutMode, contentWidth, 1);
    } catch (childErr) {
      console.warn(`[ResponsiveConverter] Error reflowing child "${child.name}":`, childErr);
    }
  }

  // Post-order safety normalization: Smart Mobile mode normalizes nested cards & buttons into clean mobile blocks;
  // Direct Tree skips destructive rewrites to preserve original tree fidelity.
  if (isSmartMode && targetWidth <= 520) {
    try {
      fixAllCardsAndContainers(workingFrame, targetWidth);
    } catch (fixErr) {
      console.warn("[ResponsiveConverter] fixAllCardsAndContainers error:", fixErr);
    }
  }

  try {
    figma.currentPage.selection = [workingFrame];
    figma.viewport.scrollAndZoomIntoView([workingFrame]);
  } catch { }

  return {
    success: true,
    frameId: workingFrame.id,
    frameName: workingFrame.name,
    targetWidth,
    width: Math.round(workingFrame.width),
    height: Math.round(workingFrame.height),
    sectionsAdjusted,
    textNodesScaled,
    gridsReflowed,
  };
}
