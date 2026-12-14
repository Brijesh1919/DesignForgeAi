/**
 * DesignForge AI — Figma to HTML & CSS Code Generator
 *
 * Converts any Figma frame or node tree directly into clean, semantic,
 * modern HTML and CSS without any AI API keys or network dependencies.
 * Full image extraction support into assets/ folder and live preview base64.
 */

export interface ExportedAsset {
  filename: string;
  relativePath: string;
  base64: string;
  mimeType: string;
}

export interface FigmaToCodeResult {
  html: string;
  css: string;
  combinedHtml: string;
  json?: string;
  frameName: string;
  nodeId: string;
  width: number;
  height: number;
  nodeCount: number;
  assets: ExportedAsset[];
}

interface CssRule {
  selector: string;
  declarations: Record<string, string>;
}

class CodeGeneratorContext {
  private classCount = new Map<string, number>();
  private usedClasses = new Set<string>();
  private assetCount = new Map<string, number>();
  private rules: CssRule[] = [];
  public nodeCount = 0;
  public assets: ExportedAsset[] = [];

  public getUniqueClassName(name: string, fallback: string): string {
    let clean = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    if (!clean || /^\d+$/.test(clean) || clean.length < 2) {
      clean = fallback;
    } else if (/^(?:\d|-\d)/.test(clean)) {
      clean = `${fallback}-${clean}`;
    }

    if (!this.classCount.has(clean)) {
      this.classCount.set(clean, 1);
      this.usedClasses.add(clean);
      return clean;
    }

    const count = this.classCount.get(clean)! + 1;
    this.classCount.set(clean, count);
    const unique = `${clean}-${count}`;
    this.usedClasses.add(unique);
    return unique;
  }

  public registerAsset(suggestedName: string, base64: string, mimeType = "image/png"): ExportedAsset {
    let clean = suggestedName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    if (!clean || clean.length < 2) {
      clean = "asset";
    }

    let filename = `${clean}.png`;
    if (this.assetCount.has(clean)) {
      const count = this.assetCount.get(clean)! + 1;
      this.assetCount.set(clean, count);
      filename = `${clean}-${count}.png`;
    } else {
      this.assetCount.set(clean, 1);
    }

    const asset: ExportedAsset = {
      filename,
      relativePath: `assets/${filename}`,
      base64,
      mimeType,
    };
    this.assets.push(asset);
    return asset;
  }

  public addRule(selector: string, declarations: Record<string, string>) {
    const filtered: Record<string, string> = {};
    for (const [key, val] of Object.entries(declarations)) {
      if (val !== undefined && val !== null && val !== "") {
        filtered[key] = val;
      }
    }
    if (Object.keys(filtered).length > 0) {
      this.rules.push({ selector, declarations: filtered });
    }
  }

  public formatCss(): string {
    const lines: string[] = [];

    // CSS Reset & Base styling
    lines.push(`/* DesignForge AI — Generated Stylesheet */`);
    lines.push(`* {`);
    lines.push(`  box-sizing: border-box;`);
    lines.push(`  margin: 0;`);
    lines.push(`  padding: 0;`);
    lines.push(`}`);
    lines.push(``);
    lines.push(`body {`);
    lines.push(`  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;`);
    lines.push(`  -webkit-font-smoothing: antialiased;`);
    lines.push(`  -moz-osx-font-smoothing: grayscale;`);
    lines.push(`  overflow-x: hidden;`);
    lines.push(`  background-color: transparent;`);
    lines.push(`}`);
    lines.push(``);
    lines.push(`img {`);
    lines.push(`  display: block;`);
    lines.push(`  max-width: 100%;`);
    lines.push(`  height: auto;`);
    lines.push(`}`);
    lines.push(``);

    for (const rule of this.rules) {
      lines.push(`${rule.selector} {`);
      for (const [prop, val] of Object.entries(rule.declarations)) {
        lines.push(`  ${prop}: ${val};`);
      }
      lines.push(`}`);
      lines.push(``);
    }

    return lines.join("\n");
  }
}

// ─── Color & Paint Helpers ─────────────────────────────────────

function colorToCssRgba(color: RGB | RGBA, alphaMultiplier = 1): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const a = "a" in color ? color.a * alphaMultiplier : alphaMultiplier;

  if (a >= 0.99) {
    const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
    return hex.toUpperCase();
  }
  return `rgba(${r}, ${g}, ${b}, ${+a.toFixed(2)})`;
}

const IMAGE_LAYER_TOKEN = "__DESIGNFORGE_IMAGE_LAYER__";

function paintGradientToCss(gradient: GradientPaint): string | undefined {
  try {
    const paintOpacity = gradient.opacity ?? 1;
    const stops = gradient.gradientStops
      .map((s) => `${colorToCssRgba(s.color, paintOpacity)} ${+(s.position * 100).toFixed(1)}%`)
      .join(", ");

    const T = gradient.gradientTransform;
    const a = T?.[0]?.[0] ?? 1;
    const b = T?.[0]?.[1] ?? 0;
    const tx = T?.[0]?.[2] ?? 0;
    const c = T?.[1]?.[0] ?? 0;
    const d = T?.[1]?.[1] ?? 1;
    const ty = T?.[1]?.[2] ?? 0;
    const det = a * d - b * c;

    if (gradient.type === "GRADIENT_LINEAR") {
      // gradientTransform maps UV [0..1]^2 -> gradient space where (0,0.5)->(1,0.5) is the axis.
      const dx = Math.abs(det) > 1e-6 ? d / det : a;
      const dy = Math.abs(det) > 1e-6 ? -c / det : c;
      const angleRad = Math.atan2(dy, dx);
      let angleDeg = Math.round((angleRad * 180) / Math.PI + 90);
      if (angleDeg < 0) angleDeg += 360;
      if (angleDeg >= 360) angleDeg -= 360;
      return `linear-gradient(${angleDeg}deg, ${stops})`;
    }

    if (gradient.type === "GRADIENT_RADIAL" || gradient.type === "GRADIENT_DIAMOND") {
      if (Math.abs(det) > 1e-6) {
        const cx = (d * (0.5 - tx) - b * (0.5 - ty)) / det;
        const cy = (-c * (0.5 - tx) + a * (0.5 - ty)) / det;
        const rx = Math.hypot((0.5 * d) / det, (-0.5 * c) / det);
        const ry = Math.hypot((-0.5 * b) / det, (0.5 * a) / det);
        if (Number.isFinite(cx) && Number.isFinite(cy) && rx > 0.001 && ry > 0.001) {
          return `radial-gradient(${+(rx * 100).toFixed(1)}% ${+(ry * 100).toFixed(1)}% at ${+(cx * 100).toFixed(1)}% ${+(cy * 100).toFixed(1)}%, ${stops})`;
        }
      }
      return `radial-gradient(circle, ${stops})`;
    }

    if (gradient.type === "GRADIENT_ANGULAR") {
      if (Math.abs(det) > 1e-6) {
        const cx = (d * (0.5 - tx) - b * (0.5 - ty)) / det;
        const cy = (-c * (0.5 - tx) + a * (0.5 - ty)) / det;
        return `conic-gradient(from 0deg at ${+(cx * 100).toFixed(1)}% ${+(cy * 100).toFixed(1)}%, ${stops})`;
      }
      return `conic-gradient(${stops})`;
    }
  } catch {
    // Fallback below
  }
  return undefined;
}

function parseFillsToCss(fills: readonly Paint[] | PluginAPI["mixed"]): {
  backgroundColor?: string;
  backgroundLayers?: string[];
  imageFill?: ImagePaint;
} {
  if (!Array.isArray(fills) || fills.length === 0) {
    return {};
  }

  const visibleFills = fills.filter((f) => f && f.visible !== false);
  if (visibleFills.length === 0) {
    return {};
  }

  // Figma stacks paints bottom-to-top: index 0 is bottommost, last is topmost.
  // CSS background-image stacks topmost-first, with background-color painted behind all layers.
  let backgroundColor: string | undefined;
  let imageFill: ImagePaint | undefined;
  const backgroundLayers: string[] = [];

  for (let i = visibleFills.length - 1; i >= 0; i--) {
    const fill = visibleFills[i]!;
    if (fill.type === "SOLID") {
      const rgba = colorToCssRgba(fill.color, fill.opacity ?? 1);
      if (i === 0) {
        backgroundColor = rgba;
      } else {
        backgroundLayers.push(`linear-gradient(${rgba}, ${rgba})`);
      }
    } else if (
      fill.type === "GRADIENT_LINEAR" ||
      fill.type === "GRADIENT_RADIAL" ||
      fill.type === "GRADIENT_ANGULAR" ||
      fill.type === "GRADIENT_DIAMOND"
    ) {
      const gradCss = paintGradientToCss(fill as GradientPaint);
      if (gradCss) {
        backgroundLayers.push(gradCss);
      }
    } else if (fill.type === "IMAGE") {
      if (!imageFill) {
        imageFill = fill as ImagePaint;
        backgroundLayers.push(IMAGE_LAYER_TOKEN);
      }
    }
  }

  return {
    backgroundColor,
    backgroundLayers: backgroundLayers.length > 0 ? backgroundLayers : undefined,
    imageFill,
  };
}

function parseStrokesToCss(node: MinimalStrokesMixin): Record<string, string> {
  if (!("strokes" in node) || !Array.isArray(node.strokes) || node.strokes.length === 0) {
    return {};
  }
  const stroke = node.strokes.find((s) => s.visible !== false && s.type === "SOLID") as SolidPaint | undefined;
  if (!stroke) return {};

  const color = colorToCssRgba(stroke.color, stroke.opacity ?? 1);
  const anyNode = node as any;
  const res: Record<string, string> = {};

  if (typeof anyNode.strokeWeight === "number") {
    const weight = Math.max(1, Math.round(anyNode.strokeWeight));
    if (weight > 0) {
      res["border"] = `${weight}px solid ${color}`;
    }
    return res;
  }

  // Individual per-side borders when Figma strokeWeight is figma.mixed
  const sides: Array<[string, any]> = [
    ["border-top", anyNode.strokeTopWeight],
    ["border-right", anyNode.strokeRightWeight],
    ["border-bottom", anyNode.strokeBottomWeight],
    ["border-left", anyNode.strokeLeftWeight],
  ];
  let matchedSide = false;
  for (const [prop, w] of sides) {
    if (typeof w === "number" && w > 0) {
      res[prop] = `${Math.max(1, Math.round(w))}px solid ${color}`;
      matchedSide = true;
    }
  }
  if (!matchedSide) {
    res["border"] = `1px solid ${color}`;
  }
  return res;
}

function parseEffectsToCss(effects: readonly Effect[]): { boxShadow?: string; filter?: string; backdropFilter?: string } {
  if (!Array.isArray(effects) || effects.length === 0) return {};

  const shadows: string[] = [];
  let filterBlur = 0;
  let backdropBlur = 0;

  for (const eff of effects) {
    if (eff.visible === false) continue;

    if (eff.type === "DROP_SHADOW" || eff.type === "INNER_SHADOW") {
      const inset = eff.type === "INNER_SHADOW" ? "inset " : "";
      const x = Math.round(eff.offset.x);
      const y = Math.round(eff.offset.y);
      const radius = Math.round(eff.radius);
      const spread = Math.round(eff.spread || 0);
      const color = colorToCssRgba(eff.color);
      shadows.push(`${inset}${x}px ${y}px ${radius}px ${spread}px ${color}`);
    } else if (eff.type === "LAYER_BLUR") {
      filterBlur = Math.round(eff.radius);
    } else if (eff.type === "BACKGROUND_BLUR") {
      backdropBlur = Math.round(eff.radius);
    }
  }

  const res: { boxShadow?: string; filter?: string; backdropFilter?: string } = {};
  if (shadows.length > 0) res.boxShadow = shadows.join(", ");
  if (filterBlur > 0) res.filter = `blur(${filterBlur}px)`;
  if (backdropBlur > 0) res.backdropFilter = `blur(${backdropBlur}px)`;
  return res;
}

function parseCornerRadiusToCss(node: any): { borderRadius?: string } {
  if (typeof node.cornerRadius === "number" && node.cornerRadius > 0) {
    return { borderRadius: `${Math.round(node.cornerRadius)}px` };
  }
  if (
    typeof node.topLeftRadius === "number" ||
    typeof node.topRightRadius === "number" ||
    typeof node.bottomRightRadius === "number" ||
    typeof node.bottomLeftRadius === "number"
  ) {
    const tl = Math.round(node.topLeftRadius || 0);
    const tr = Math.round(node.topRightRadius || 0);
    const br = Math.round(node.bottomRightRadius || 0);
    const bl = Math.round(node.bottomLeftRadius || 0);
    if (tl || tr || br || bl) {
      return { borderRadius: `${tl}px ${tr}px ${br}px ${bl}px` };
    }
  }
  return {};
}

function parseFontWeight(style: string): string {
  const s = style.toLowerCase();
  if (s.includes("black") || s.includes("heavy")) return "900";
  if (s.includes("extra bold") || s.includes("extrabold")) return "800";
  if (s.includes("bold")) return "700";
  if (s.includes("semi bold") || s.includes("semibold")) return "600";
  if (s.includes("medium")) return "500";
  if (s.includes("light")) return "300";
  if (s.includes("thin")) return "200";
  return "400";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof (figma as any).base64Encode === "function") {
    return (figma as any).base64Encode(bytes);
  }
  let binary = "";
  const len = bytes.byteLength;
  const chunkSize = 8192;
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len));
    binary += String.fromCharCode.apply(null, chunk as any);
  }
  return btoa(binary);
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8").decode(bytes);
  }
  let str = "";
  const len = bytes.byteLength;
  const chunk = 8192;
  for (let i = 0; i < len; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, len));
    str += String.fromCharCode.apply(null, slice as any);
  }
  return decodeURIComponent(escape(str));
}

// ─── Image Exporter (Direct Hash or Node Export) ───────────────

async function exportNodeOrPaintImage(
  node: SceneNode,
  imagePaint?: ImagePaint
): Promise<string | null> {
  // 1. Try figma.getImageByHash (pristine original asset, no overlays)
  if (imagePaint && imagePaint.imageHash && typeof (figma as any).getImageByHash === "function") {
    try {
      const img = (figma as any).getImageByHash(imagePaint.imageHash);
      if (img && typeof img.getBytesAsync === "function") {
        const bytes = await img.getBytesAsync();
        if (bytes && bytes.byteLength > 0) {
          return bytesToBase64(bytes);
        }
      }
    } catch (hashErr) {
      console.warn(`[FigmaToCode] getImageByHash failed for ${node.name}:`, hashErr);
    }
  }

  // 2. Fallback: exportAsync directly on the node
  try {
    const maxDim = Math.max(node.width, node.height);
    const scale = Math.min(2, Math.max(1, 1200 / Math.max(1, maxDim)));
    const bytes = await node.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: scale },
    });
    if (bytes && bytes.byteLength > 0) {
      return bytesToBase64(bytes);
    }
  } catch (err) {
    console.warn(`[FigmaToCode] exportAsync failed for ${node.name}:`, err);
  }

  return null;
}

// ─── Recursive Node Tree Converter ─────────────────────────────

type ExportTextSegment = Pick<
  StyledTextSegment,
  "characters" | "start" | "end" | "fontName" | "fontSize" | "fills" | "textDecoration"
>;

function buildTextSegmentInlineStyle(seg: ExportTextSegment): string {
  const parts: string[] = [];
  if (seg.fontName) {
    parts.push(`font-family: '${seg.fontName.family}', sans-serif`);
    parts.push(`font-weight: ${parseFontWeight(seg.fontName.style)}`);
  }
  if (typeof seg.fontSize === "number") {
    parts.push(`font-size: ${Math.round(seg.fontSize)}px`);
  }
  if (Array.isArray(seg.fills)) {
    const solid = seg.fills.find((f) => f.visible !== false && f.type === "SOLID") as SolidPaint | undefined;
    if (solid) {
      parts.push(`color: ${colorToCssRgba(solid.color, solid.opacity ?? 1)}`);
    }
  }
  if (seg.textDecoration === "UNDERLINE") {
    parts.push("text-decoration: underline");
  } else if (seg.textDecoration === "STRIKETHROUGH") {
    parts.push("text-decoration: line-through");
  }
  return parts.join("; ");
}

type LayoutModeType = "NONE" | "HORIZONTAL" | "VERTICAL" | "GRID";

function computeLocalTransformMatrix(
  node: SceneNode,
  parentNode: SceneNode | null,
  parentOrigin: { x: number; y: number }
): { a: number; b: number; c: number; d: number; tx: number; ty: number; hasLinear: boolean } {
  const N = (node as any).absoluteTransform as Transform | undefined;
  const P = parentNode ? ((parentNode as any).absoluteTransform as Transform | undefined) : undefined;
  let a = 1;
  let b = 0;
  let c = 0;
  let d = 1;
  let tx = node.x - parentOrigin.x;
  let ty = node.y - parentOrigin.y;

  if (P && N) {
    const p00 = P[0][0], p01 = P[0][1], px = P[0][2];
    const p10 = P[1][0], p11 = P[1][1], py = P[1][2];
    const det = p00 * p11 - p01 * p10;
    if (Math.abs(det) > 1e-6) {
      const inv00 = p11 / det;
      const inv01 = -p01 / det;
      const inv02 = (p01 * py - p11 * px) / det;
      const inv10 = -p10 / det;
      const inv11 = p00 / det;
      const inv12 = (p10 * px - p00 * py) / det;
      const n00 = N[0][0], n01 = N[0][1], nx = N[0][2];
      const n10 = N[1][0], n11 = N[1][1], ny = N[1][2];
      a = inv00 * n00 + inv01 * n10;
      b = inv00 * n01 + inv01 * n11;
      tx = inv00 * nx + inv01 * ny + inv02;
      c = inv10 * n00 + inv11 * n10;
      d = inv10 * n01 + inv11 * n11;
      ty = inv10 * nx + inv11 * ny + inv12;
    }
  } else if ((node as any).relativeTransform) {
    const R = (node as any).relativeTransform as Transform;
    a = R[0][0];
    b = R[0][1];
    tx = R[0][2] - parentOrigin.x;
    c = R[1][0];
    d = R[1][1];
    ty = R[1][2] - parentOrigin.y;
  }

  const hasLinear =
    Math.abs(a - 1) > 0.005 ||
    Math.abs(b) > 0.005 ||
    Math.abs(c) > 0.005 ||
    Math.abs(d - 1) > 0.005;

  return { a, b, c, d, tx, ty, hasLinear };
}

function formatPx(val: number): string {
  const rounded = +val.toFixed(2);
  return `${rounded}px`;
}

async function convertNode(
  node: SceneNode,
  ctx: CodeGeneratorContext,
  parentLayoutMode: LayoutModeType | null,
  isRoot: boolean,
  indent = "  ",
  parentOrigin: { x: number; y: number } = { x: 0, y: 0 },
  parentNode: SceneNode | null = null,
  parentHasLinear = false,
  parentWidthHugging = false
): Promise<string> {
  if (!node.visible) return "";
  ctx.nodeCount++;

  const decls: Record<string, string> = {};
  const isSvgNode =
    node.type === "VECTOR" ||
    node.type === "BOOLEAN_OPERATION" ||
    node.type === "STAR" ||
    node.type === "POLYGON" ||
    node.type === "LINE";

  const currentLayoutMode: LayoutModeType =
    "layoutMode" in node && typeof (node as any).layoutMode === "string"
      ? ((node as any).layoutMode as LayoutModeType)
      : "NONE";
  const selfIsWrappedHorizontal =
    currentLayoutMode === "HORIZONTAL" && (node as any).layoutWrap === "WRAP";

  // Sizing & Positioning
  const isAutoLayoutChild =
    parentLayoutMode === "HORIZONTAL" ||
    parentLayoutMode === "VERTICAL" ||
    parentLayoutMode === "GRID";
  const isAbsoluteChild = !isRoot && (!isAutoLayoutChild || (node as any).layoutPositioning === "ABSOLUTE");

  const localTf = isRoot
    ? { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0, hasLinear: false }
    : computeLocalTransformMatrix(node, parentNode, parentOrigin);

  const nodeW = Math.round(node.width);
  const nodeWExact = +node.width.toFixed(2);
  const nodeH =
    node.type === "LINE"
      ? Math.max(typeof (node as any).strokeWeight === "number" ? Math.round((node as any).strokeWeight) : 1, Math.round(node.height))
      : Math.round(node.height);
  const nodeHExact =
    node.type === "LINE" ? nodeH : +node.height.toFixed(2);

  if (isRoot) {
    decls["width"] = "100%";
    decls["max-width"] = `${nodeW}px`;
    decls["min-height"] = `${nodeH}px`;
    decls["margin"] = "0 auto";
    decls["position"] = "relative";
  } else if (isAbsoluteChild) {
    decls["position"] = "absolute";
    const nodeAbsBox = (node as any).absoluteBoundingBox;
    const parentAbsBox = parentNode ? (parentNode as any).absoluteBoundingBox : null;

    if (isSvgNode && !parentHasLinear && localTf.hasLinear && nodeAbsBox && parentAbsBox) {
      // Figma SVG exports already bake in rotation/skew into the bounding SVG box
      decls["left"] = formatPx(nodeAbsBox.x - parentAbsBox.x);
      decls["top"] = formatPx(nodeAbsBox.y - parentAbsBox.y);
      decls["width"] = `${Math.max(1, Math.round(nodeAbsBox.width))}px`;
      decls["height"] = `${Math.max(1, Math.round(nodeAbsBox.height))}px`;
    } else if (!isSvgNode && localTf.hasLinear) {
      decls["left"] = "0px";
      decls["top"] = "0px";
      decls["width"] = formatPx(nodeWExact);
      if (nodeHExact > 0) {
        decls["height"] = formatPx(nodeHExact);
      }
      decls["transform-origin"] = "0 0";
      decls["transform"] = `matrix(${+localTf.a.toFixed(4)}, ${+localTf.c.toFixed(4)}, ${+localTf.b.toFixed(4)}, ${+localTf.d.toFixed(4)}, ${+localTf.tx.toFixed(2)}, ${+localTf.ty.toFixed(2)})`;
    } else {
      decls["left"] = `${Math.round(localTf.tx)}px`;
      decls["top"] = `${Math.round(localTf.ty)}px`;
      decls["width"] = formatPx(nodeWExact);
      if (!isSvgNode || nodeH > 0) {
        decls["height"] = formatPx(nodeHExact);
      }
    }
  } else {
    // In Auto Layout parent (HORIZONTAL, VERTICAL, or GRID)
    const layoutSizingH = (node as any).layoutSizingHorizontal;
    const layoutSizingV = (node as any).layoutSizingVertical;
    const layoutGrow = (node as any).layoutGrow;
    const layoutAlign = (node as any).layoutAlign;

    if (parentLayoutMode === "GRID") {
      const colAnchor = (node as any).gridColumnAnchorIndex;
      const rowAnchor = (node as any).gridRowAnchorIndex;
      const colSpan = typeof (node as any).gridColumnSpan === "number" ? (node as any).gridColumnSpan : 1;
      const rowSpan = typeof (node as any).gridRowSpan === "number" ? (node as any).gridRowSpan : 1;
      if (typeof colAnchor === "number") {
        decls["grid-column"] = colSpan > 1 ? `${colAnchor + 1} / span ${colSpan}` : `${colAnchor + 1}`;
      }
      if (typeof rowAnchor === "number") {
        decls["grid-row"] = rowSpan > 1 ? `${rowAnchor + 1} / span ${rowSpan}` : `${rowAnchor + 1}`;
      }

      if (layoutSizingH === "FILL") {
        decls["width"] = "100%";
        decls["min-width"] = "0";
      } else if (layoutSizingH === "HUG") {
        decls["width"] = selfIsWrappedHorizontal ? "100%" : "fit-content";
      } else {
        decls["width"] = formatPx(nodeWExact);
      }

      if (layoutSizingV === "FILL") {
        decls["height"] = "100%";
      } else if (layoutSizingV === "HUG") {
        decls["height"] = "fit-content";
      } else if (node.type !== "TEXT" && (!isSvgNode || nodeH > 0)) {
        decls["height"] = formatPx(nodeHExact);
      }
    } else if (parentLayoutMode === "HORIZONTAL") {
      if (layoutSizingH === "FILL" || layoutGrow === 1) {
        if (parentWidthHugging) {
          decls["flex"] = "1 1 auto";
        } else {
          decls["flex"] = "1 1 0%";
          decls["min-width"] = "0";
        }
      } else if (layoutSizingH === "HUG") {
        decls["width"] = selfIsWrappedHorizontal ? formatPx(nodeWExact) : "fit-content";
        decls["flex-shrink"] = "0";
      } else {
        decls["width"] = formatPx(nodeWExact);
        decls["flex-shrink"] = "0";
      }

      if (layoutSizingV === "FILL" || layoutAlign === "STRETCH") {
        decls["align-self"] = "stretch";
      } else if (layoutSizingV === "HUG") {
        decls["height"] = "fit-content";
      } else if (node.type !== "TEXT" && (!isSvgNode || nodeH > 0)) {
        decls["height"] = formatPx(nodeHExact);
      }
    } else {
      // Parent is VERTICAL Auto Layout
      if (layoutSizingH === "FILL" || layoutAlign === "STRETCH") {
        decls["width"] = "100%";
        decls["align-self"] = "stretch";
      } else if (layoutSizingH === "HUG") {
        decls["width"] = selfIsWrappedHorizontal ? "100%" : "fit-content";
        if (selfIsWrappedHorizontal && nodeW > 0) {
          decls["max-width"] = `${nodeW}px`;
        }
      } else {
        decls["width"] = formatPx(nodeWExact);
      }

      if (layoutSizingV === "FILL" || layoutGrow === 1) {
        // Use auto flex-basis so a FILL child never collapses to 0px inside min-height/HUG parents
        decls["flex"] = "1 1 auto";
      } else if (layoutSizingV === "HUG") {
        decls["height"] = "fit-content";
        decls["flex-shrink"] = "0";
      } else if (node.type !== "TEXT" && (!isSvgNode || nodeH > 0)) {
        decls["height"] = formatPx(nodeHExact);
        decls["flex-shrink"] = "0";
      }
    }

    if (!isSvgNode && localTf.hasLinear) {
      decls["transform-origin"] = "center center";
      decls["transform"] = `matrix(${+localTf.a.toFixed(4)}, ${+localTf.c.toFixed(4)}, ${+localTf.b.toFixed(4)}, ${+localTf.d.toFixed(4)}, 0, 0)`;
    }
  }

  // Opacity
  if (typeof (node as any).opacity === "number" && (node as any).opacity < 1) {
    decls["opacity"] = `${+(node as any).opacity.toFixed(2)}`;
  }

  // Corner Radius, Strokes & Effects (skip box-level border/radius on SVG-exported vectors, since SVG embeds exact strokes)
  if (!isSvgNode && ("cornerRadius" in node || "topLeftRadius" in node)) {
    const cr = parseCornerRadiusToCss(node);
    if (cr.borderRadius) decls["border-radius"] = cr.borderRadius;
  }
  if (!isSvgNode && "strokes" in node) {
    const strokes = parseStrokesToCss(node as any);
    for (const [k, v] of Object.entries(strokes)) {
      decls[k] = v;
    }
  }
  if ("effects" in node && Array.isArray((node as any).effects)) {
    const fx = parseEffectsToCss((node as any).effects);
    if (fx.boxShadow) decls["box-shadow"] = fx.boxShadow;
    if (fx.filter) decls["filter"] = fx.filter;
    if (fx.backdropFilter) decls["backdrop-filter"] = fx.backdropFilter;
  }

  // ─── 1. TEXT NODES ───────────────────────────────────────────
  if (node.type === "TEXT") {
    const textNode = node as TextNode;
    const characters = textNode.characters || "";
    if (!characters.trim()) return "";

    const className = ctx.getUniqueClassName(node.name, "text");

    let resolvedFontName: FontName | null = textNode.fontName !== figma.mixed ? textNode.fontName : null;
    let resolvedFontSize: number | null = typeof textNode.fontSize === "number" ? textNode.fontSize : null;
    let resolvedFills: readonly Paint[] | null = Array.isArray(textNode.fills) ? textNode.fills : null;

    let segments: ExportTextSegment[] = [];
    if (typeof textNode.getStyledTextSegments === "function") {
      try {
        segments = textNode.getStyledTextSegments([
          "fontName",
          "fontSize",
          "fills",
          "textDecoration",
        ]);
      } catch { }
    }

    if (!resolvedFontName && segments[0]?.fontName) {
      resolvedFontName = segments[0].fontName;
    }
    if (resolvedFontSize === null && typeof segments[0]?.fontSize === "number") {
      resolvedFontSize = segments[0].fontSize;
    }
    if (!resolvedFills && Array.isArray(segments[0]?.fills)) {
      resolvedFills = segments[0].fills;
    }

    if (resolvedFontName) {
      decls["font-family"] = `"${resolvedFontName.family}", sans-serif`;
      decls["font-weight"] = parseFontWeight(resolvedFontName.style);
    }
    if (resolvedFontSize !== null) {
      decls["font-size"] = `${Math.round(resolvedFontSize)}px`;
    }
    if (textNode.lineHeight !== figma.mixed) {
      const lh = textNode.lineHeight;
      if (lh.unit === "PIXELS") {
        decls["line-height"] = `${Math.round(lh.value)}px`;
      } else if (lh.unit === "PERCENT") {
        decls["line-height"] = `${+(lh.value / 100).toFixed(2)}`;
      }
    }
    if (textNode.letterSpacing !== figma.mixed) {
      const ls = textNode.letterSpacing;
      if (ls.unit === "PIXELS" && Math.abs(ls.value) > 0.1) {
        decls["letter-spacing"] = `${+ls.value.toFixed(2)}px`;
      } else if (ls.unit === "PERCENT" && Math.abs(ls.value) > 0.1) {
        decls["letter-spacing"] = `${+(ls.value / 100).toFixed(3)}em`;
      }
    }
    if (textNode.textAlignHorizontal) {
      const alignMap: Record<string, string> = {
        LEFT: "left",
        CENTER: "center",
        RIGHT: "right",
        JUSTIFIED: "justify",
      };
      const val = alignMap[textNode.textAlignHorizontal];
      if (val) {
        decls["text-align"] = val;
      }
    }
    if (textNode.textCase === "UPPER") {
      decls["text-transform"] = "uppercase";
    } else if (textNode.textCase === "LOWER") {
      decls["text-transform"] = "lowercase";
    } else if (textNode.textCase === "TITLE") {
      decls["text-transform"] = "capitalize";
    }
    if (textNode.textDecoration === "UNDERLINE") {
      decls["text-decoration"] = "underline";
    } else if (textNode.textDecoration === "STRIKETHROUGH") {
      decls["text-decoration"] = "line-through";
    }
    if (textNode.textAutoResize === "WIDTH_AND_HEIGHT") {
      decls["white-space"] = "pre";
    } else {
      decls["white-space"] = "pre-wrap";
      decls["word-break"] = "break-word";
    }

    // Text fill (solid or multi-layer gradient)
    if (resolvedFills && resolvedFills.length > 0) {
      const textFill = parseFillsToCss(resolvedFills);
      const gradLayers = (textFill.backgroundLayers || []).filter((l) => l !== IMAGE_LAYER_TOKEN);
      if (gradLayers.length > 0) {
        decls["background-image"] = gradLayers.join(", ");
        if (textFill.backgroundColor) {
          decls["background-color"] = textFill.backgroundColor;
        }
        decls["-webkit-background-clip"] = "text";
        decls["background-clip"] = "text";
        decls["-webkit-text-fill-color"] = "transparent";
      } else if (textFill.backgroundColor) {
        decls["color"] = textFill.backgroundColor;
      }
    }

    ctx.addRule(`.${className}`, decls);

    // Semantic tag choice
    const fontSize = resolvedFontSize ?? 16;
    const nameLower = node.name.toLowerCase();
    let tag = "p";

    if (fontSize >= 32 || nameLower.includes("h1") || nameLower.includes("headline")) {
      tag = "h1";
    } else if (fontSize >= 24 || nameLower.includes("h2")) {
      tag = "h2";
    } else if (fontSize >= 20 || nameLower.includes("h3")) {
      tag = "h3";
    } else if (fontSize >= 16 && (decls["font-weight"] === "600" || decls["font-weight"] === "700")) {
      tag = "h4";
    } else if (nameLower.includes("badge") || nameLower.includes("tag") || nameLower.includes("label")) {
      tag = "span";
    }

    let formattedContent = "";
    if (segments.length > 1) {
      formattedContent = segments
        .map((seg) => {
          const normalized = seg.characters.replace(/\r\n|\r|\u2028|\u2029/g, "\n");
          const textHtml = escapeHtml(normalized).replace(/\n/g, "<br />");
          const segStyle = buildTextSegmentInlineStyle(seg);
          return segStyle ? `<span style="${segStyle}">${textHtml}</span>` : textHtml;
        })
        .join("");
    } else {
      const normalized = characters.replace(/\r\n|\r|\u2028|\u2029/g, "\n");
      formattedContent = escapeHtml(normalized).replace(/\n/g, "<br />");
    }
    return `${indent}<${tag} class="${className}">${formattedContent}</${tag}>\n`;
  }

  // ─── 2. VECTOR / ICON / LINE NODES ───────────────────────────
  if (isSvgNode) {
    try {
      const svgBytes = await node.exportAsync({ format: "SVG" });
      let svgContent = bytesToUtf8(svgBytes);

      // Clean up SVG tag
      svgContent = svgContent.replace(/<\?xml[^>]*\?>/gi, "").trim();
      const className = ctx.getUniqueClassName(node.name, node.type === "LINE" ? "divider" : "icon");
      decls["display"] = "block";
      decls["overflow"] = "visible";
      ctx.addRule(`.${className}`, decls);

      // Add class to SVG root
      svgContent = svgContent.replace(/<svg\b([^>]*)>/i, `<svg class="${className}"$1>`);
      return `${indent}${svgContent}\n`;
    } catch {
      const className = ctx.getUniqueClassName(node.name, "vector");
      decls["background-color"] = "currentColor";
      ctx.addRule(`.${className}`, decls);
      return `${indent}<div class="${className}"></div>\n`;
    }
  }

  // ─── 3. SHAPES & IMAGES (RECTANGLE, ELLIPSE, LEAF FRAMES) ─────
  if (node.type === "ELLIPSE") {
    decls["border-radius"] = "50%";
  }

  // Check fills (preserve base background-color separately from layered background-image!)
  const fills = "fills" in node && Array.isArray((node as any).fills) ? (node as any).fills : [];
  const fillResult = parseFillsToCss(fills);
  if (fillResult.backgroundColor) {
    decls["background-color"] = fillResult.backgroundColor;
  }

  const isContainer = "children" in node;
  const visibleChildren = isContainer
    ? (((node as any).children as SceneNode[]) || []).filter((c) => c.visible !== false)
    : [];
  const childCount = visibleChildren.length;
  const imageFill = fillResult.imageFill;

  const isNamedAsImage =
    node.name.toLowerCase().includes("image") ||
    node.name.toLowerCase().includes("photo") ||
    node.name.toLowerCase().includes("avatar") ||
    node.name.toLowerCase().includes("picture") ||
    node.name.toLowerCase().includes("img");

  // CASE A: Leaf image element (only when NOT a container with visible children!)
  if ((!isContainer || childCount === 0) && (imageFill || isNamedAsImage)) {
    const base64 = await exportNodeOrPaintImage(node, imageFill);
    if (base64) {
      const asset = ctx.registerAsset(node.name, base64);
      const className = ctx.getUniqueClassName(node.name, "image");
      decls["object-fit"] = "cover";
      ctx.addRule(`.${className}`, decls);
      return `${indent}<img src="${asset.relativePath}" alt="${escapeHtml(node.name)}" class="${className}" />\n`;
    }
  }

  // Apply non-leaf/non-img background layers (gradients + optional container background photo)
  if (fillResult.backgroundLayers && fillResult.backgroundLayers.length > 0) {
    let imageCssUrl: string | null = null;
    if (imageFill && isContainer) {
      const base64 = await exportNodeOrPaintImage(node, imageFill);
      if (base64) {
        const asset = ctx.registerAsset(`${node.name}-bg`, base64);
        imageCssUrl = `url('${asset.relativePath}')`;
      }
    }
    const resolvedLayers = fillResult.backgroundLayers
      .map((layer) => (layer === IMAGE_LAYER_TOKEN ? imageCssUrl : layer))
      .filter((layer): layer is string => Boolean(layer));

    if (resolvedLayers.length > 0) {
      decls["background-image"] = resolvedLayers.join(", ");
      if (imageCssUrl) {
        decls["background-size"] = resolvedLayers.map((l) => (l.startsWith("url(") ? "cover" : "100% 100%")).join(", ");
        decls["background-position"] = resolvedLayers.map((l) => (l.startsWith("url(") ? "center" : "0 0")).join(", ");
        decls["background-repeat"] = "no-repeat";
      }
    }
  }

  // ─── 4. FRAMES / GROUPS / CONTAINERS ─────────────────────────
  if (isContainer) {
    if ((node as any).clipsContent) {
      decls["overflow"] = "hidden";
    }

    if (currentLayoutMode === "GRID") {
      decls["display"] = "grid";

      const colSizes = (node as any).gridColumnSizes as Array<{ type: string; value?: number }> | undefined;
      const colCount = (node as any).gridColumnCount as number | undefined;
      if (Array.isArray(colSizes) && colSizes.length > 0) {
        decls["grid-template-columns"] = colSizes
          .map((t) => (t.type === "FIXED" && typeof t.value === "number" ? `${Math.round(t.value)}px` : "minmax(0, 1fr)"))
          .join(" ");
      } else if (typeof colCount === "number" && colCount > 0) {
        decls["grid-template-columns"] = `repeat(${colCount}, minmax(0, 1fr))`;
      }

      const rowSizes = (node as any).gridRowSizes as Array<{ type: string; value?: number }> | undefined;
      if (Array.isArray(rowSizes) && rowSizes.some((t) => t.type === "FIXED")) {
        decls["grid-template-rows"] = rowSizes
          .map((t) => (t.type === "FIXED" && typeof t.value === "number" ? `${Math.round(t.value)}px` : "auto"))
          .join(" ");
      }

      const colGap = (node as any).gridColumnGap;
      const rowGap = (node as any).gridRowGap;
      if (typeof colGap === "number" && colGap > 0) decls["column-gap"] = `${Math.round(colGap)}px`;
      if (typeof rowGap === "number" && rowGap > 0) decls["row-gap"] = `${Math.round(rowGap)}px`;

      const pt = Math.round((node as any).paddingTop || 0);
      const pr = Math.round((node as any).paddingRight || 0);
      const pb = Math.round((node as any).paddingBottom || 0);
      const pl = Math.round((node as any).paddingLeft || 0);
      if (pt || pr || pb || pl) {
        if (pt === pr && pr === pb && pb === pl) decls["padding"] = `${pt}px`;
        else if (pt === pb && pr === pl) decls["padding"] = `${pt}px ${pr}px`;
        else decls["padding"] = `${pt}px ${pr}px ${pb}px ${pl}px`;
      }
    } else if (currentLayoutMode === "HORIZONTAL" || currentLayoutMode === "VERTICAL") {
      decls["display"] = "flex";
      decls["flex-direction"] = currentLayoutMode === "VERTICAL" ? "column" : "row";

      const isWrapped = currentLayoutMode === "HORIZONTAL" && (node as any).layoutWrap === "WRAP";
      if (isWrapped) {
        decls["flex-wrap"] = "wrap";
      }

      // Gap
      const itemSpacing = (node as any).itemSpacing;
      const counterSpacing = (node as any).counterAxisSpacing;
      if (isWrapped && typeof counterSpacing === "number" && counterSpacing !== itemSpacing) {
        if (typeof itemSpacing === "number" && itemSpacing > 0) {
          decls["column-gap"] = `${Math.round(itemSpacing)}px`;
        }
        if (counterSpacing > 0) {
          decls["row-gap"] = `${Math.round(counterSpacing)}px`;
        }
      } else if (typeof itemSpacing === "number" && itemSpacing > 0) {
        decls["gap"] = `${Math.round(itemSpacing)}px`;
      }

      // Justify Content
      const primaryAlign = (node as any).primaryAxisAlignItems;
      if (primaryAlign === "CENTER") decls["justify-content"] = "center";
      else if (primaryAlign === "MAX") decls["justify-content"] = "flex-end";
      else if (primaryAlign === "SPACE_BETWEEN") decls["justify-content"] = "space-between";
      else decls["justify-content"] = "flex-start";

      // Align Items
      const counterAlign = (node as any).counterAxisAlignItems;
      if (counterAlign === "CENTER") decls["align-items"] = "center";
      else if (counterAlign === "MAX") decls["align-items"] = "flex-end";
      else if (counterAlign === "BASELINE") decls["align-items"] = "baseline";
      else decls["align-items"] = "flex-start";

      if (isWrapped && (node as any).counterAxisAlignContent === "SPACE_BETWEEN") {
        decls["align-content"] = "space-between";
      } else if (isWrapped) {
        decls["align-content"] = "flex-start";
      }

      // Padding
      const pt = Math.round((node as any).paddingTop || 0);
      const pr = Math.round((node as any).paddingRight || 0);
      const pb = Math.round((node as any).paddingBottom || 0);
      const pl = Math.round((node as any).paddingLeft || 0);

      if (pt || pr || pb || pl) {
        if (pt === pr && pr === pb && pb === pl) {
          decls["padding"] = `${pt}px`;
        } else if (pt === pb && pr === pl) {
          decls["padding"] = `${pt}px ${pr}px`;
        } else {
          decls["padding"] = `${pt}px ${pr}px ${pb}px ${pl}px`;
        }
      }
    } else if (!isRoot && childCount > 0) {
      decls["position"] = isAbsoluteChild ? "absolute" : "relative";
    }
  }

  // Tag heuristic for containers
  const nameLower = node.name.toLowerCase();
  let tag = "div";
  if (nameLower.includes("header") || nameLower.includes("nav")) {
    tag = nameLower.includes("nav") ? "nav" : "header";
  } else if (nameLower.includes("footer")) {
    tag = "footer";
  } else if (nameLower.includes("section") || nameLower.includes("hero")) {
    tag = "section";
  } else if (
    (nameLower.includes("button") || nameLower.includes("btn") || nameLower.includes("cta")) &&
    (!isContainer || (nodeW <= 360 && nodeH <= 90))
  ) {
    tag = "button";
    decls["cursor"] = "pointer";
    decls["border"] = decls["border"] || "none";
    if (!decls["background-color"] && !decls["background-image"]) {
      decls["background-color"] = "transparent";
    }
    decls["color"] = decls["color"] || "inherit";
    decls["font-family"] = decls["font-family"] || "inherit";
  } else if (nameLower.includes("card") || nameLower.includes("article")) {
    tag = "article";
  }

  const className = ctx.getUniqueClassName(node.name, isContainer ? "container" : "shape");
  ctx.addRule(`.${className}`, decls);

  // Recurse children
  let childrenHtml = "";
  if (isContainer) {
    const childOrigin =
      node.type === "GROUP"
        ? { x: node.x, y: node.y }
        : { x: 0, y: 0 };
    const selfIsWidthHugging =
      currentLayoutMode === "HORIZONTAL" &&
      (node as any).layoutSizingHorizontal === "HUG" &&
      !selfIsWrappedHorizontal;
    const selfHasLinear = parentHasLinear || localTf.hasLinear;
    const children = (node as any).children as SceneNode[];
    for (const child of children) {
      childrenHtml += await convertNode(
        child,
        ctx,
        currentLayoutMode,
        false,
        indent + "  ",
        childOrigin,
        node,
        selfHasLinear,
        selfIsWidthHugging
      );
    }
  }

  if (childrenHtml.trim()) {
    return `${indent}<${tag} class="${className}">\n${childrenHtml}${indent}</${tag}>\n`;
  }
  return `${indent}<${tag} class="${className}"></${tag}>\n`;
}

function serializeNodeToJson(node: SceneNode, maxDepth = 12, depth = 0): any {
  if (!node || depth > maxDepth) return null;
  const jsonNode: any = {
    id: node.id,
    name: node.name,
    type: node.type,
    width: Math.round(node.width),
    height: Math.round(node.height),
    x: Math.round(node.x),
    y: Math.round(node.y),
    visible: node.visible,
    opacity: "opacity" in node ? +((node as any).opacity ?? 1).toFixed(2) : 1,
  };

  if ("layoutMode" in node && (node as any).layoutMode && (node as any).layoutMode !== "NONE") {
    jsonNode.layout = {
      mode: (node as any).layoutMode,
      wrap: (node as any).layoutWrap,
      primaryAxisAlignItems: (node as any).primaryAxisAlignItems,
      counterAxisAlignItems: (node as any).counterAxisAlignItems,
      itemSpacing: (node as any).itemSpacing,
      counterAxisSpacing: (node as any).counterAxisSpacing,
      ...((node as any).layoutMode === "GRID"
        ? {
            gridColumnCount: (node as any).gridColumnCount,
            gridColumnGap: (node as any).gridColumnGap,
            gridRowGap: (node as any).gridRowGap,
          }
        : {}),
      padding: {
        top: (node as any).paddingTop || 0,
        right: (node as any).paddingRight || 0,
        bottom: (node as any).paddingBottom || 0,
        left: (node as any).paddingLeft || 0,
      },
    };
  }

  if ("cornerRadius" in node && typeof (node as any).cornerRadius === "number" && (node as any).cornerRadius > 0) {
    jsonNode.cornerRadius = (node as any).cornerRadius;
  }

  if ("fills" in node && Array.isArray((node as any).fills) && (node as any).fills.length > 0) {
    jsonNode.fills = (node as any).fills.map((f: any) => ({
      type: f.type,
      visible: f.visible !== false,
      color: f.color ? colorToCssRgba(f.color, f.opacity ?? 1) : undefined,
    }));
  }

  if ("strokes" in node && Array.isArray((node as any).strokes) && (node as any).strokes.length > 0) {
    jsonNode.strokes = (node as any).strokes.map((s: any) => ({
      type: s.type,
      visible: s.visible !== false,
      color: s.color ? colorToCssRgba(s.color, s.opacity ?? 1) : undefined,
    }));
    jsonNode.strokeWeight = (node as any).strokeWeight;
  }

  if (node.type === "TEXT" && "characters" in node) {
    jsonNode.text = {
      characters: (node as any).characters,
      fontSize: typeof (node as any).fontSize === "number" ? Math.round((node as any).fontSize) : undefined,
      fontFamily: typeof (node as any).fontName === "object" ? (node as any).fontName?.family : undefined,
      fontWeight: typeof (node as any).fontName === "object" ? (node as any).fontName?.style : undefined,
      textAlign: (node as any).textAlignHorizontal,
    };
  }

  if ("children" in node && Array.isArray((node as any).children) && (node as any).children.length > 0) {
    jsonNode.children = (node as any).children
      .map((child: SceneNode) => serializeNodeToJson(child, maxDepth, depth + 1))
      .filter(Boolean);
  }

  return jsonNode;
}

// ─── Main Export Function ──────────────────────────────────────

export async function generateCodeFromFigmaNode(targetNode: SceneNode): Promise<FigmaToCodeResult> {
  const ctx = new CodeGeneratorContext();

  const bodyHtml = await convertNode(
    targetNode,
    ctx,
    null,
    true, // isRoot
    "    "
  );

  const css = ctx.formatCss();
  const title = escapeHtml(targetNode.name);

  // Standard index.html with linked style.css (for ZIP export with assets/)
  const standaloneHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
${bodyHtml}
</body>
</html>`;

  // For live preview iframe & single file: replace assets/ with data URLs so all images render!
  let previewBodyHtml = bodyHtml;
  let previewCss = css;

  for (const asset of ctx.assets) {
    const dataUrl = `data:${asset.mimeType};base64,${asset.base64}`;
    previewBodyHtml = previewBodyHtml.split(asset.relativePath).join(dataUrl);
    previewCss = previewCss.split(asset.relativePath).join(dataUrl);
  }

  const combinedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — DesignForge AI</title>
  <style>
${previewCss}
  </style>
</head>
<body>
${previewBodyHtml}
</body>
</html>`;

  const jsonTree = serializeNodeToJson(targetNode);
  const json = JSON.stringify(jsonTree, null, 2);

  return {
    html: standaloneHtml,
    css,
    combinedHtml,
    json,
    frameName: targetNode.name,
    nodeId: targetNode.id,
    width: Math.round(targetNode.width),
    height: Math.round(targetNode.height),
    nodeCount: ctx.nodeCount,
    assets: ctx.assets,
  };
}
