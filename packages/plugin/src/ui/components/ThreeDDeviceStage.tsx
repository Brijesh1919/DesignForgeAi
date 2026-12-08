/**
 * DesignForge AI — Real-Time 3D WebGL Device Studio Stage
 *
 * Pure local Three.js hardware geometry + PBR studio environment lighting.
 * Supports:
 * - True 3D iPhone 16 Pro, MacBook Pro, and iPad Pro models (buttons, ports, keys, cameras)
 * - Free 360-degree camera orbit + Pitch / Yaw / Roll / Zoom / Screen Open Angle
 * - Device hardware finishes (Natural Titanium, Dark Titanium, Silver, Space Black, Midnight Blue)
 * - Customizable Backgrounds: Transparent, Solid Color, Studio Gradients, 3D Desk Stages, Custom Image
 * - High-resolution PNG export for Figma canvas placement
 */

import React, { useEffect, useRef, useImperativeHandle, forwardRef } from "react";
import * as THREE from "three";

export type DeviceType = "iphone" | "macbook" | "ipad";
export type DeviceFinish = "dark-titanium" | "natural-titanium" | "silver" | "midnight-blue" | "gold";
export type BackgroundMode = "transparent" | "solid" | "gradient" | "scene" | "image";
export type StudioScenePreset = "dark-desk" | "warm-wood" | "studio-sweep" | "terrazzo";

export interface BackgroundConfig {
  mode: BackgroundMode;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  scenePreset: StudioScenePreset;
  showSceneProps?: boolean;
  imageDataUrl?: string | null;
}

export interface ThreeDStudioProps {
  deviceType: DeviceType;
  deviceFinish: DeviceFinish;
  pitch: number; // -60 to 60
  yaw: number; // -180 to 180
  roll: number; // -45 to 45
  zoom: number; // 0.6 to 1.6
  elevation: number; // 0 to 60
  shadowDepth: number; // 0 to 100
  showGlare: boolean;
  laptopLidAngle: number; // 85 to 135
  screenPreviewUrl: string | null;
  sourceDimensions?: { width: number; height: number } | null;
  background: BackgroundConfig;
  onOrbitChange?: (pitch: number, yaw: number) => void;
  onZoomChange?: (zoom: number) => void;
}

export interface ThreeDStageHandle {
  captureHighResPng: (width?: number, height?: number) => Promise<Uint8Array | null>;
}

const FINISH_COLORS: Record<
  DeviceFinish,
  { body: number; rim: number; backGlass: number; metalness: number; roughness: number }
> = {
  "dark-titanium": { body: 0x22252c, rim: 0x626a7a, backGlass: 0x17191f, metalness: 0.9, roughness: 0.24 },
  "natural-titanium": { body: 0xa29c93, rim: 0xdcd7cf, backGlass: 0x827d75, metalness: 0.92, roughness: 0.22 },
  silver: { body: 0xdfe3ea, rim: 0xfafcff, backGlass: 0xcbd1db, metalness: 0.94, roughness: 0.18 },
  "midnight-blue": { body: 0x222c42, rim: 0x667aa6, backGlass: 0x161d2e, metalness: 0.88, roughness: 0.23 },
  gold: { body: 0xcfb48d, rim: 0xf4dec0, backGlass: 0xb09572, metalness: 0.92, roughness: 0.2 },
};

/** Helper for rounded capsule/pill button meshes facing +Z/-Z */
function createPillButtonMesh(
  w: number,
  h: number,
  depth: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = createRoundedRectShape(w, h, Math.min(w, h) * 0.49);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(w, h) * 0.2,
    bevelSize: Math.min(w, h) * 0.14,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.center();
  return new THREE.Mesh(geo, mat);
}

/** Rounded stadium pill button seated cleanly on a +/-X side rail (capsule outline in YZ plane) */
function createSideRailPill(
  protrusionX: number,
  lengthY: number,
  widthZ: number,
  mat: THREE.Material
): THREE.Mesh {
  const mesh = createPillButtonMesh(widthZ, lengthY, protrusionX, mat);
  mesh.rotation.y = Math.PI / 2;
  return mesh;
}

/** Rounded stadium pill button seated cleanly on a +/-Y top/bottom rail (capsule outline in XZ plane) */
function createTopRailPill(
  lengthX: number,
  protrusionY: number,
  widthZ: number,
  mat: THREE.Material
): THREE.Mesh {
  const mesh = createPillButtonMesh(lengthX, widthZ, protrusionY, mat);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/** Builds a flush-recessed rounded USB-C port assembly (metallic collar + dark cavity + silver tongue) */
function createFlushUSBCPortGroup(
  slotWidth: number,
  slotDepth: number,
  rimMat: THREE.Material
): THREE.Group {
  const portGroup = new THREE.Group();

  const collarShape = createRoundedRectShape(
    slotWidth + 0.018,
    slotDepth + 0.016,
    (slotDepth + 0.016) * 0.49
  );
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.002,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 2,
    curveSegments: 16,
  });
  collarGeo.center();
  collarGeo.rotateX(Math.PI / 2);
  portGroup.add(new THREE.Mesh(collarGeo, rimMat));

  const cavityGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(slotWidth, slotDepth, slotDepth * 0.49),
    { depth: 0.0025, bevelEnabled: false, curveSegments: 16 }
  );
  cavityGeo.center();
  cavityGeo.rotateX(Math.PI / 2);
  const cavity = new THREE.Mesh(cavityGeo, new THREE.MeshBasicMaterial({ color: 0x040508 }));
  cavity.position.y = -0.0012;
  portGroup.add(cavity);

  const tongueGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(slotWidth * 0.66, slotDepth * 0.26, slotDepth * 0.12),
    { depth: 0.0018, bevelEnabled: false, curveSegments: 8 }
  );
  tongueGeo.center();
  tongueGeo.rotateX(Math.PI / 2);
  const tongue = new THREE.Mesh(
    tongueGeo,
    new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.85, roughness: 0.25 })
  );
  tongue.position.y = -0.0016;
  portGroup.add(tongue);

  return portGroup;
}

/** Procedural MacBook laser-drilled micro-perforation grille texture matching unibody aluminum tone */
function createSpeakerGrilleTexture(baseHex: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  const c = new THREE.Color(baseHex);
  const r = Math.max(0, Math.round(c.r * 255 * 0.91));
  const g = Math.max(0, Math.round(c.g * 255 * 0.91));
  const b = Math.max(0, Math.round(c.b * 255 * 0.91));
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle recessed inner tone + fine staggered laser micro-perforations
  ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
  const stepX = 8;
  const stepY = 7;
  for (let row = 1; row < Math.floor(512 / stepY); row++) {
    const offset = row % 2 === 0 ? stepX / 2 : 0;
    for (let col = 1; col < Math.floor(256 / stepX); col++) {
      const cx = col * stepX + offset;
      const cy = row * stepY;
      if (cx > 6 && cx < 250 && cy > 6 && cy < 506) {
        ctx.beginPath();
        ctx.arc(cx, cy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.strokeStyle = "rgba(0, 0, 0, 0.12)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 510);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Clean studio silhouette emblem for rear frosted glass */
function createAppleSilhouetteGeometry(scale: number): THREE.ShapeGeometry {
  const body = new THREE.Shape();
  body.moveTo(0, 0.268 * scale);
  body.bezierCurveTo(0.075 * scale, 0.268 * scale, 0.135 * scale, 0.302 * scale, 0.215 * scale, 0.302 * scale);
  body.bezierCurveTo(0.295 * scale, 0.302 * scale, 0.365 * scale, 0.268 * scale, 0.402 * scale, 0.202 * scale);
  body.bezierCurveTo(0.258 * scale, 0.135 * scale, 0.258 * scale, -0.095 * scale, 0.428 * scale, -0.162 * scale);
  body.bezierCurveTo(0.388 * scale, -0.325 * scale, 0.302 * scale, -0.49 * scale, 0.198 * scale, -0.49 * scale);
  body.bezierCurveTo(0.132 * scale, -0.49 * scale, 0.092 * scale, -0.448 * scale, 0, -0.448 * scale);
  body.bezierCurveTo(-0.092 * scale, -0.448 * scale, -0.132 * scale, -0.49 * scale, -0.205 * scale, -0.49 * scale);
  body.bezierCurveTo(-0.335 * scale, -0.49 * scale, -0.448 * scale, -0.235 * scale, -0.448 * scale, -0.015 * scale);
  body.bezierCurveTo(-0.448 * scale, 0.192 * scale, -0.315 * scale, 0.302 * scale, -0.202 * scale, 0.302 * scale);
  body.bezierCurveTo(-0.125 * scale, 0.302 * scale, -0.068 * scale, 0.268 * scale, 0, 0.268 * scale);

  const leaf = new THREE.Shape();
  leaf.moveTo(-0.008 * scale, 0.312 * scale);
  leaf.bezierCurveTo(0.088 * scale, 0.316 * scale, 0.175 * scale, 0.415 * scale, 0.172 * scale, 0.565 * scale);
  leaf.bezierCurveTo(0.055 * scale, 0.555 * scale, -0.016 * scale, 0.435 * scale, -0.008 * scale, 0.312 * scale);

  return new THREE.ShapeGeometry([body, leaf], 24);
}

/** Procedural brushed satin metal roughness map for organic aluminum/titanium micro-grain */
function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b8b8b8";
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = 165 + ((y * 37) % 46);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** Creates a 2D rounded rectangle THREE.Shape centered at (0,0) */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const radius = Math.min(r, hw * 0.95, hh * 0.95);

  shape.moveTo(-hw + radius, -hh);
  shape.lineTo(hw - radius, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + radius);
  shape.lineTo(hw, hh - radius);
  shape.quadraticCurveTo(hw, hh, hw - radius, hh);
  shape.lineTo(-hw + radius, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - radius);
  shape.lineTo(-hw, -hh + radius);
  shape.quadraticCurveTo(-hw, -hh, -hw + radius, -hh);
  return shape;
}

/** Normalizes ShapeGeometry UVs from raw shape space into [0..1] for screen image mapping */
function createNormalizedScreenGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 24);
  const uv = geo.attributes.uv;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i);
      const y = uv.getY(i);
      uv.setXY(i, (x + w / 2) / w, (y + h / 2) / h);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/** Procedural studio softbox environment texture with sharp architectural strip reflections */
function createStudioEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Deep neutral dark studio surround for high metallic contrast
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, "#434c60");
  bg.addColorStop(0.42, "#151922");
  bg.addColorStop(0.55, "#080a0f");
  bg.addColorStop(1, "#161a24");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp overhead key strip light (gives razor-sharp chamfer edge glints)
  ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
  ctx.beginPath();
  ctx.roundRect(140, 34, 420, 48, 12);
  ctx.fill();

  const keyHalo = ctx.createRadialGradient(350, 58, 10, 350, 58, 220);
  keyHalo.addColorStop(0, "rgba(255,255,255,0.65)");
  keyHalo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = keyHalo;
  ctx.fillRect(80, 0, 540, 260);

  // Sharp cool vertical rim strip on right rail
  const rightStrip = ctx.createLinearGradient(730, 0, 820, 0);
  rightStrip.addColorStop(0, "rgba(200,222,255,0)");
  rightStrip.addColorStop(0.35, "rgba(235,244,255,0.95)");
  rightStrip.addColorStop(0.65, "rgba(220,235,255,0.9)");
  rightStrip.addColorStop(1, "rgba(200,222,255,0)");
  ctx.fillStyle = rightStrip;
  ctx.fillRect(720, 30, 110, 390);

  // Subtle left fill rim strip
  const leftStrip = ctx.createLinearGradient(50, 0, 115, 0);
  leftStrip.addColorStop(0, "rgba(255,245,235,0)");
  leftStrip.addColorStop(0.5, "rgba(255,244,230,0.65)");
  leftStrip.addColorStop(1, "rgba(255,245,235,0)");
  ctx.fillStyle = leftStrip;
  ctx.fillRect(45, 70, 80, 340);

  // Soft warm floor bounce bar along lower horizon
  const floorBounce = ctx.createLinearGradient(0, 370, 0, 460);
  floorBounce.addColorStop(0, "rgba(180,195,220,0)");
  floorBounce.addColorStop(0.5, "rgba(180,195,220,0.22)");
  floorBounce.addColorStop(1, "rgba(180,195,220,0)");
  ctx.fillStyle = floorBounce;
  ctx.fillRect(0, 360, 1024, 110);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/** Procedural fallback UI screen texture when no frame is selected */
function createFallbackScreenTexture(deviceType: DeviceType): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const isPhone = deviceType === "iphone";
  const isTablet = deviceType === "ipad";
  canvas.width = isPhone ? 512 : isTablet ? 768 : 1024;
  canvas.height = isPhone ? 1024 : isTablet ? 1024 : 640;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, "#0f172a");
  grad.addColorStop(0.5, "#1e1b4b");
  grad.addColorStop(1, "#090d16");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Decorative glow
  const glow = ctx.createRadialGradient(
    canvas.width * 0.7,
    canvas.height * 0.25,
    10,
    canvas.width * 0.7,
    canvas.height * 0.25,
    canvas.width * 0.65
  );
  glow.addColorStop(0, "rgba(59, 130, 246, 0.35)");
  glow.addColorStop(1, "rgba(59, 130, 246, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Title text
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${isPhone ? 38 : 42}px Inter, system-ui, sans-serif`;
  ctx.fillText(isPhone ? "DesignForge" : "DesignForge Studio 3D", 44, isPhone ? 130 : 96);

  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = `500 ${isPhone ? 20 : 22}px Inter, system-ui, sans-serif`;
  ctx.fillText("Select any Figma frame to map live", 44, isPhone ? 168 : 134);

  // Hero card
  const cardGrad = ctx.createLinearGradient(44, 210, canvas.width - 44, 420);
  cardGrad.addColorStop(0, "#3b82f6");
  cardGrad.addColorStop(1, "#6366f1");
  ctx.fillStyle = cardGrad;
  ctx.beginPath();
  ctx.roundRect(44, isPhone ? 220 : 175, canvas.width - 88, isPhone ? 220 : 210, 24);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = "600 16px Inter, system-ui, sans-serif";
  ctx.fillText("3D HARDWARE ENGINE", 72, isPhone ? 268 : 225);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${isPhone ? 44 : 52}px Inter, system-ui, sans-serif`;
  ctx.fillText("True 3D Perspective", 72, isPhone ? 330 : 292);

  // Mini stat cards
  const subY = isPhone ? 470 : 415;
  const cardW = (canvas.width - 88 - 20) / 2;
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.roundRect(44, subY, cardW, 150, 18);
  ctx.roundRect(44 + cardW + 20, subY, cardW, 150, 18);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Smooth deterministic 2D tileable value noise & FBM for organic wood, stone, and plaster PBR maps */
function hash2d(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, freq, seed);
  const b = hash2d(ix + 1, iy, freq, seed);
  const c = hash2d(ix, iy + 1, freq, seed);
  const d = hash2d(ix + 1, iy + 1, freq, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function tileableFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += tileableValueNoise(u, v, freq, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / Math.max(1e-6, norm);
}

interface DeskPBRMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const DESK_PBR_CACHE: Partial<Record<StudioScenePreset, DeskPBRMaps>> = {};
const WALL_BACKDROP_CACHE: Partial<Record<StudioScenePreset, THREE.CanvasTexture>> = {};
const GOBO_TEX_CACHE: Partial<Record<StudioScenePreset, THREE.CanvasTexture>> = {};

/** Cached photorealistic procedural PBR textures (albedo, bump, roughness) per studio preset */
function getDeskPBRMaps(preset: StudioScenePreset): DeskPBRMaps {
  const existing = DESK_PBR_CACHE[preset];
  if (existing) return existing;

  const size = 512;
  const albedoC = document.createElement("canvas");
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext("2d")!;

  const bumpC = document.createElement("canvas");
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext("2d")!;

  const roughC = document.createElement("canvas");
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext("2d")!;

  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const ad = aImg.data;
  const bd = bImg.data;
  const rd = rImg.data;

  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

  if (preset === "warm-wood") {
    // Multi-plank natural European honey/white oak table with organic cathedral fibers, knots & chamfered seams
    const planks = 4;
    const plankOffsets = [0.0, 0.37, 0.71, 0.19];
    const plankTintR = [204, 194, 211, 188];
    const plankTintG = [154, 144, 162, 138];
    const plankTintB = [104, 95, 110, 91];

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;
        const pFloat = u * planks;
        const pIndex = Math.floor(pFloat) % planks;
        const pFrac = pFloat - Math.floor(pFloat);
        const shiftV = (v + plankOffsets[pIndex]!) % 1;

        // Sharp plank join bevel groove
        const edgeDist = Math.min(pFrac, 1 - pFrac);
        const isSeam = edgeDist < 0.011;
        const seamFactor = isSeam ? 0.38 + (edgeDist / 0.011) * 0.45 : edgeDist < 0.022 ? 1.04 : 1.0;

        // Multi-frequency organic oak rings + elongated longitudinal grain
        const warp = tileableFbm(u * 1.5, shiftV, 4, 3, 17 + pIndex * 11) * 0.16;
        const ringCoord = (pFrac - 0.5) * 4.5 + warp * 8.0 + Math.sin(shiftV * Math.PI * 2 + pIndex) * 0.9;
        const cathedral = 0.5 + 0.5 * Math.sin(ringCoord * 4.2 + tileableFbm(u * 2, shiftV, 8, 2, 41) * 3.0);
        const fineGrain = tileableFbm(u * 24 % 1, shiftV, 6, 3, 93 + pIndex * 7);
        const pores = tileableValueNoise((u * 48) % 1, shiftV, 32, 131 + pIndex);
        const poreDarken = pores < 0.14 ? 0.84 : 1.0;

        const blend = cathedral * 0.55 + fineGrain * 0.45;
        const baseR = plankTintR[pIndex]! * (0.82 + blend * 0.24) * seamFactor * poreDarken;
        const baseG = plankTintG[pIndex]! * (0.8 + blend * 0.24) * seamFactor * poreDarken;
        const baseB = plankTintB[pIndex]! * (0.76 + blend * 0.25) * seamFactor * poreDarken;

        ad[idx] = clampByte(baseR);
        ad[idx + 1] = clampByte(baseG);
        ad[idx + 2] = clampByte(baseB);
        ad[idx + 3] = 255;

        const bumpV = isSeam ? 35 : 138 + blend * 55 - (pores < 0.14 ? 42 : 0);
        bd[idx] = bd[idx + 1] = bd[idx + 2] = clampByte(bumpV);
        bd[idx + 3] = 255;

        const roughV = isSeam ? 230 : 128 + (1 - blend) * 45 + (pores < 0.14 ? 38 : 0);
        rd[idx] = rd[idx + 1] = rd[idx + 2] = clampByte(roughV);
        rd[idx + 3] = 255;
      }
    }
  } else if (preset === "studio-sweep") {
    // Warm architectural limestone / limewash studio plaster (subtle mineral clouding & micro-grit)
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;
        const cloud = tileableFbm(u, v, 4, 4, 211);
        const micro = tileableValueNoise(u, v, 48, 307);
        const tone = 0.88 + cloud * 0.12 - micro * 0.035;

        ad[idx] = clampByte(239 * tone);
        ad[idx + 1] = clampByte(231 * tone);
        ad[idx + 2] = clampByte(220 * tone);
        ad[idx + 3] = 255;

        const bVal = 128 + (cloud - 0.5) * 40 + (micro - 0.5) * 32;
        bd[idx] = bd[idx + 1] = bd[idx + 2] = clampByte(bVal);
        bd[idx + 3] = 255;

        const rVal = 208 + (1 - cloud) * 32 + micro * 12;
        rd[idx] = rd[idx + 1] = rd[idx + 2] = clampByte(rVal);
        rd[idx + 3] = 255;
      }
    }
  } else if (preset === "terrazzo") {
    // Warm bone cement matrix first
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;
        const m = tileableFbm(u, v, 6, 3, 503);
        const grit = tileableValueNoise(u, v, 64, 521);
        const t = 0.91 + m * 0.08 - grit * 0.03;

        ad[idx] = clampByte(238 * t);
        ad[idx + 1] = clampByte(231 * t);
        ad[idx + 2] = clampByte(220 * t);
        ad[idx + 3] = 255;

        bd[idx] = bd[idx + 1] = bd[idx + 2] = clampByte(126 + (grit - 0.5) * 24);
        bd[idx + 3] = 255;

        rd[idx] = rd[idx + 1] = rd[idx + 2] = clampByte(192 + grit * 26);
        rd[idx + 3] = 255;
      }
    }
  } else {
    // Honed volcanic dark architectural slate / basalt slab with natural mineral clouds & hairline quartz veining
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = (y * size + x) * 4;
        const cloud = tileableFbm(u, v, 4, 4, 71);
        const detail = tileableFbm(u, v, 16, 3, 113);
        const veinField = Math.abs(tileableFbm(u + 0.12, v * 0.85, 3, 4, 199) - 0.5);
        const vein = veinField < 0.016 ? (1 - veinField / 0.016) * 0.24 : 0;
        const pit = tileableValueNoise(u, v, 48, 251) < 0.09 ? -0.08 : 0;

        const lumBase = 26 + cloud * 18 + detail * 10 + vein * 65 + pit * 18;
        ad[idx] = clampByte(lumBase * 0.98);
        ad[idx + 1] = clampByte(lumBase * 1.03);
        ad[idx + 2] = clampByte(lumBase * 1.13);
        ad[idx + 3] = 255;

        const bVal = 128 + (detail - 0.5) * 44 + pit * 90 - vein * 18;
        bd[idx] = bd[idx + 1] = bd[idx + 2] = clampByte(bVal);
        bd[idx + 3] = 255;

        const rVal = 158 + (1 - cloud) * 48 - vein * 36;
        rd[idx] = rd[idx + 1] = rd[idx + 2] = clampByte(rVal);
        rd[idx + 3] = 255;
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Add crushed aggregate stone chips across terrazzo slab (+ glossy chip roughness)
  if (preset === "terrazzo") {
    const chipPalette = [
      { color: "#3d3f44", r: 95 },
      { color: "#b67d59", r: 112 },
      { color: "#c9b38f", r: 108 },
      { color: "#7f8d7f", r: 118 },
      { color: "#d7cbb8", r: 105 },
      { color: "#685546", r: 98 },
      { color: "#f6f2eb", r: 85 },
    ];
    for (let i = 0; i < 420; i++) {
      const cx = hash2d(i, 3, 997, 811) * size;
      const cy = hash2d(i, 19, 997, 823) * size;
      const rad = 2.5 + hash2d(i, 37, 997, 839) * 9.5;
      const verts = 4 + (i % 3);
      const chip = chipPalette[i % chipPalette.length]!;
      const rot = hash2d(i, 53, 997, 857) * Math.PI * 2;

      const drawWrapped = (ox: number, oy: number) => {
        for (const [targetCtx, fill] of [
          [aCtx, chip.color],
          [bCtx, "#8f8f8f"],
          [rCtx, `rgb(${chip.r},${chip.r},${chip.r})`],
        ] as [CanvasRenderingContext2D, string][]) {
          targetCtx.save();
          targetCtx.translate(cx + ox, cy + oy);
          targetCtx.rotate(rot);
          targetCtx.fillStyle = fill;
          targetCtx.beginPath();
          for (let v = 0; v < verts; v++) {
            const ang = (v / verts) * Math.PI * 2;
            const vr = rad * (0.58 + hash2d(i * 11 + v, v, 997, 907) * 0.52);
            const px = Math.cos(ang) * vr;
            const py = Math.sin(ang) * vr * 0.78;
            if (v === 0) targetCtx.moveTo(px, py);
            else targetCtx.lineTo(px, py);
          }
          targetCtx.closePath();
          targetCtx.fill();
          targetCtx.restore();
        }
      };

      drawWrapped(0, 0);
      if (cx < rad * 2) drawWrapped(size, 0);
      if (cx > size - rad * 2) drawWrapped(-size, 0);
      if (cy < rad * 2) drawWrapped(0, size);
      if (cy > size - rad * 2) drawWrapped(0, -size);
    }
  }

  const finalize = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const bundle: DeskPBRMaps = {
    map: finalize(albedoC, true),
    bumpMap: finalize(bumpC, false),
    roughnessMap: finalize(roughC, false),
  };
  DESK_PBR_CACHE[preset] = bundle;
  return bundle;
}

/** Cached out-of-focus architectural interior & studio wall backdrop canvas texture */
function getPhotorealWallTexture(preset: StudioScenePreset): THREE.CanvasTexture {
  const existing = WALL_BACKDROP_CACHE[preset];
  if (existing) return existing;

  const w = 1024;
  const h = 768;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  if (preset === "warm-wood") {
    // Sunlit warm linen interior plaster wall + soft bokeh greenery & warm window light shaft
    const base = ctx.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, "#c8beb0");
    base.addColorStop(0.45, "#dfd5c5");
    base.addColorStop(1, "#a89882");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // Subtle sunlit plaster bounce
    const glow = ctx.createRadialGradient(w * 0.62, h * 0.25, 40, w * 0.62, h * 0.25, 580);
    glow.addColorStop(0, "rgba(255, 245, 224, 0.72)");
    glow.addColorStop(0.55, "rgba(245, 228, 200, 0.25)");
    glow.addColorStop(1, "rgba(180, 160, 138, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Out-of-focus indoor room ambiance: botanical leaves + chair/wood bokeh
    ctx.save();
    ctx.filter = "blur(22px)";
    ctx.fillStyle = "rgba(74, 96, 62, 0.42)";
    ctx.beginPath();
    ctx.ellipse(w * 0.56, h * 0.14, 150, 95, -0.35, 0, Math.PI * 2);
    ctx.ellipse(w * 0.64, h * 0.22, 120, 75, 0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(178, 120, 62, 0.34)";
    ctx.beginPath();
    ctx.roundRect(w * 0.18, h * 0.32, 170, 260, 48);
    ctx.fill();

    // Diagonal sunlit window mullion shafts on wall
    ctx.fillStyle = "rgba(255, 244, 218, 0.45)";
    for (let s = 0; s < 3; s++) {
      ctx.beginPath();
      ctx.moveTo(w * (0.28 + s * 0.16), 0);
      ctx.lineTo(w * (0.37 + s * 0.16), 0);
      ctx.lineTo(w * (0.19 + s * 0.16), h);
      ctx.lineTo(w * (0.1 + s * 0.16), h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (preset === "studio-sweep") {
    // Warm sand/linen architectural studio with fluted slat panel on right + warm daylight wash
    const wallGrad = ctx.createLinearGradient(0, 0, w, h);
    wallGrad.addColorStop(0, "#d8cec0");
    wallGrad.addColorStop(0.5, "#e7dfd3");
    wallGrad.addColorStop(1, "#cbbda9");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // Fluted vertical architectural paneling fading in across right 52%
    ctx.save();
    ctx.filter = "blur(2.5px)";
    const startX = Math.round(w * 0.46);
    const ribW = 24;
    for (let x = startX; x < w; x += ribW) {
      const fade = Math.min(1, (x - startX) / 90);
      const rg = ctx.createLinearGradient(x, 0, x + ribW, 0);
      rg.addColorStop(0, `rgba(115, 96, 75, ${0.28 * fade})`);
      rg.addColorStop(0.28, `rgba(222, 210, 194, ${0.38 * fade})`);
      rg.addColorStop(0.75, `rgba(196, 180, 160, ${0.24 * fade})`);
      rg.addColorStop(1, `rgba(98, 80, 62, ${0.34 * fade})`);
      ctx.fillStyle = rg;
      ctx.fillRect(x, 0, ribW, h);
    }
    ctx.restore();

    // Soft window keylight shaft across wall
    ctx.save();
    ctx.filter = "blur(18px)";
    const keyWash = ctx.createRadialGradient(w * 0.34, h * 0.32, 30, w * 0.34, h * 0.32, 460);
    keyWash.addColorStop(0, "rgba(255, 250, 240, 0.65)");
    keyWash.addColorStop(1, "rgba(255, 250, 240, 0)");
    ctx.fillStyle = keyWash;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (preset === "terrazzo") {
    // Warm sunlit gallery plaster backdrop with subtle blurred botanical silhouette
    const wall = ctx.createLinearGradient(0, 0, w, h);
    wall.addColorStop(0, "#e2d9cb");
    wall.addColorStop(0.55, "#ece5da");
    wall.addColorStop(1, "#cfc3b2");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.filter = "blur(20px)";
    const sun = ctx.createRadialGradient(w * 0.3, h * 0.25, 40, w * 0.3, h * 0.25, 520);
    sun.addColorStop(0, "rgba(255, 249, 238, 0.72)");
    sun.addColorStop(1, "rgba(255, 249, 238, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // Subtle shadowed palm/ficus foliage silhouette on left wall
    ctx.fillStyle = "rgba(130, 118, 102, 0.26)";
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.ellipse(w * 0.16 + k * 42, h * (0.28 + (k % 2) * 0.1), 85, 24, -0.5 + k * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Dark Slate Studio: moody charcoal concrete & vertical fluted acoustic slats with keylight glow
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1d222b");
    bg.addColorStop(0.55, "#11141a");
    bg.addColorStop(1, "#090b0f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.filter = "blur(3px)";
    const slatW = 28;
    for (let x = 0; x < w; x += slatW) {
      const sg = ctx.createLinearGradient(x, 0, x + slatW, 0);
      sg.addColorStop(0, "rgba(0,0,0,0.42)");
      sg.addColorStop(0.35, "rgba(56,64,78,0.22)");
      sg.addColorStop(1, "rgba(0,0,0,0.36)");
      ctx.fillStyle = sg;
      ctx.fillRect(x, 0, slatW, h);
    }
    ctx.restore();

    ctx.save();
    ctx.filter = "blur(24px)";
    const rimWash = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.42, 460);
    rimWash.addColorStop(0, "rgba(120, 148, 192, 0.28)");
    rimWash.addColorStop(0.6, "rgba(255, 224, 188, 0.08)");
    rimWash.addColorStop(1, "rgba(10, 12, 16, 0)");
    ctx.fillStyle = rimWash;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Subtle photographic film micro-grain so gradients have zero digital banding
  ctx.fillStyle = "rgba(255, 255, 255, 0.015)";
  for (let i = 0; i < 3200; i++) {
    const px = Math.round(hash2d(i, 7, 1021, 919) * w);
    const py = Math.round(hash2d(i, 23, 1021, 929) * h);
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  WALL_BACKDROP_CACHE[preset] = tex;
  return tex;
}

/** Cached blurred window-frame + botanical leaf gobo SpotLight projection texture */
function getWindowLeafGoboTexture(preset: StudioScenePreset): THREE.CanvasTexture {
  const existing = GOBO_TEX_CACHE[preset];
  if (existing) return existing;

  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.filter = "blur(14px)";

  if (preset === "dark-desk") {
    // Crisp commercial studio softbox beam across desk & backdrop
    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 20, size * 0.5, size * 0.5, size * 0.46);
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.6, "rgba(210, 225, 255, 0.55)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else {
    // Sunlit window opening with angled panes & soft blurred botanical leaves
    const win = ctx.createRadialGradient(size * 0.5, size * 0.5, 40, size * 0.5, size * 0.5, size * 0.48);
    win.addColorStop(0, "rgba(255, 248, 232, 0.96)");
    win.addColorStop(0.75, "rgba(255, 240, 212, 0.72)");
    win.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = win;
    ctx.fillRect(0, 0, size, size);

    // Soft window mullion shadows
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-0.35);
    ctx.fillRect(-size / 2, -10, size, 20);
    ctx.fillRect(-10, -size / 2, 20, size);
    ctx.restore();

    // Organic leaf shadow silhouettes
    ctx.fillStyle = "rgba(0, 0, 0, 0.68)";
    const leafCoords = [
      [145, 165, 62, 22, -0.5],
      [185, 225, 70, 24, 0.25],
      [350, 140, 68, 22, 0.65],
      [365, 215, 58, 20, -0.35],
      [255, 355, 74, 24, 0.15],
    ];
    for (const [lx, ly, rx, ry, rot] of leafCoords) {
      ctx.beginPath();
      ctx.ellipse(lx!, ly!, rx!, ry!, rot!, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  GOBO_TEX_CACHE[preset] = tex;
  return tex;
}

/** Builds understated, non-distracting 3D props around the desk/studio perimeter for realistic scale & warmth */
function addMinimalSceneProps(
  deskGroup: THREE.Group,
  preset: StudioScenePreset,
  deviceType: DeviceType,
  bottomY: number,
  camYawAngle: number
) {
  const propsPivot = new THREE.Group();
  propsPivot.position.set(0, bottomY, 0);
  // Orbit gently with camera so perimeter props always frame outer edges without ever occluding the screen
  propsPivot.rotation.y = camYawAngle * 0.72;

  const sideOffset = deviceType === "macbook" ? 2.95 : deviceType === "ipad" ? 2.45 : 2.15;

  const setShadows = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  };

  if (preset === "warm-wood") {
    // 1. Back-Left: Minimal Matte Stoneware Planter with slender Olive/Eucalyptus sprig
    const potGroup = new THREE.Group();
    const potPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.36, 0.34),
      new THREE.Vector2(0.34, 0.62),
      new THREE.Vector2(0.31, 0.62),
      new THREE.Vector2(0.29, 0.38),
      new THREE.Vector2(0, 0.38),
    ];
    const potMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c5, roughness: 0.78, metalness: 0.02 });
    const potMesh = new THREE.Mesh(new THREE.LatheGeometry(potPts, 32), potMat);
    potGroup.add(potMesh);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.95 })
    );
    soil.position.y = 0.52;
    potGroup.add(soil);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x566446, roughness: 0.72 });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x5f714e,
      roughness: 0.64,
      side: THREE.DoubleSide,
    });
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.11, 0.16, 0, 0.36);
    leafShape.quadraticCurveTo(-0.11, 0.16, 0, 0);
    const leafGeo = new THREE.ShapeGeometry(leafShape, 12);

    const branches = [
      { rx: 0.22, rz: -0.28, h: 0.92, leafY: 0.72, leafScale: 1.0 },
      { rx: -0.18, rz: 0.24, h: 0.76, leafY: 0.6, leafScale: 0.85 },
      { rx: 0.1, rz: 0.32, h: 0.66, leafY: 0.5, leafScale: 0.78 },
    ];
    for (const b of branches) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, b.h, 8), stemMat);
      stem.position.y = 0.5 + b.h / 2;
      stem.rotation.set(b.rx, 0, b.rz);
      potGroup.add(stem);

      for (let li = 0; li < 3; li++) {
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.scale.setScalar(b.leafScale * (1 - li * 0.12));
        leaf.position.set(
          Math.sin(b.rz) * (0.14 + li * 0.07),
          0.56 + b.leafY * (0.45 + li * 0.25),
          Math.sin(b.rx) * (0.12 + li * 0.06)
        );
        leaf.rotation.set(0.55 + li * 0.25, li * 2.1, b.rz * 1.4);
        potGroup.add(leaf);
      }
    }
    potGroup.position.set(-sideOffset - 0.15, 0, -1.95);
    setShadows(potGroup);
    propsPivot.add(potGroup);

    // 2. Right Side: Low Matte Ceramic Espresso Cup & Saucer
    const cupGroup = new THREE.Group();
    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd4, roughness: 0.58, metalness: 0.04 });
    const saucerPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.28, 0.005),
      new THREE.Vector2(0.42, 0.055),
      new THREE.Vector2(0.41, 0.068),
      new THREE.Vector2(0.24, 0.025),
      new THREE.Vector2(0, 0.022),
    ];
    cupGroup.add(new THREE.Mesh(new THREE.LatheGeometry(saucerPts, 32), ceramicMat));

    const mugPts = [
      new THREE.Vector2(0, 0.022),
      new THREE.Vector2(0.18, 0.025),
      new THREE.Vector2(0.23, 0.28),
      new THREE.Vector2(0.21, 0.28),
      new THREE.Vector2(0.16, 0.055),
      new THREE.Vector2(0, 0.055),
    ];
    cupGroup.add(new THREE.Mesh(new THREE.LatheGeometry(mugPts, 32), ceramicMat));

    const coffeeDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.195, 0.015, 24),
      new THREE.MeshStandardMaterial({ color: 0x2d1d12, roughness: 0.25, metalness: 0.08 })
    );
    coffeeDisk.position.y = 0.23;
    cupGroup.add(coffeeDisk);

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 12, 24, Math.PI * 1.15), ceramicMat);
    handle.position.set(0.21, 0.17, 0);
    handle.rotation.z = -Math.PI * 0.55;
    cupGroup.add(handle);

    cupGroup.position.set(sideOffset + 0.12, 0, -0.55);
    setShadows(cupGroup);
    propsPivot.add(cupGroup);
  } else if (preset === "dark-desk") {
    // 1. Left Side: Minimal Charcoal Linen Hardbound Notebook & Dark Anodized Stylus Pen
    const noteGroup = new THREE.Group();
    const coverGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.12, 1.54, 0.04), {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    coverGeo.rotateX(-Math.PI / 2);
    const coverMesh = new THREE.Mesh(
      coverGeo,
      new THREE.MeshStandardMaterial({ color: 0x1b1e25, roughness: 0.88, metalness: 0.05 })
    );
    coverMesh.position.y = 0.008;
    noteGroup.add(coverMesh);

    const pages = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.05, 1.46),
      new THREE.MeshStandardMaterial({ color: 0xcfc9be, roughness: 0.92 })
    );
    pages.position.set(0.03, 0.045, 0);
    noteGroup.add(pages);

    const penBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.96, 16),
      new THREE.MeshStandardMaterial({ color: 0x4b5260, roughness: 0.34, metalness: 0.78 })
    );
    penBody.rotation.z = Math.PI / 2;
    penBody.rotation.y = 1.42;
    penBody.position.set(0.18, 0.105, 0.08);
    noteGroup.add(penBody);

    noteGroup.rotation.y = 0.24;
    noteGroup.position.set(-sideOffset - 0.15, 0, -0.95);
    setShadows(noteGroup);
    propsPivot.add(noteGroup);

    // 2. Back-Right: Sculptural Matte Obsidian Vase with slim dried botanical stems
    const vaseGroup = new THREE.Group();
    const vasePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.24, 0),
      new THREE.Vector2(0.32, 0.26),
      new THREE.Vector2(0.19, 0.72),
      new THREE.Vector2(0.14, 0.88),
      new THREE.Vector2(0.11, 0.88),
      new THREE.Vector2(0.14, 0.68),
      new THREE.Vector2(0, 0.68),
    ];
    const vaseMat = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.56, metalness: 0.18 });
    vaseGroup.add(new THREE.Mesh(new THREE.LatheGeometry(vasePts, 32), vaseMat));

    const twigMat = new THREE.MeshStandardMaterial({ color: 0x463d35, roughness: 0.9 });
    for (const [rx, rz, len] of [
      [0.14, -0.18, 0.72],
      [-0.12, 0.16, 0.58],
    ]) {
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, len!, 8), twigMat);
      twig.position.y = 0.78 + len! / 2;
      twig.rotation.set(rx!, 0, rz!);
      vaseGroup.add(twig);
    }
    vaseGroup.position.set(sideOffset + 0.2, 0, -2.1);
    setShadows(vaseGroup);
    propsPivot.add(vaseGroup);
  } else if (preset === "studio-sweep") {
    // 1. Back-Left: Sculptural Warm Travertine Plaster Arch Monolith (calm architectural balance)
    const archW = 0.88;
    const archH = 1.25;
    const archShape = new THREE.Shape();
    archShape.moveTo(-archW / 2, 0);
    archShape.lineTo(-archW / 2, archH - archW / 2);
    archShape.absarc(0, archH - archW / 2, archW / 2, Math.PI, 0, true);
    archShape.lineTo(archW / 2, 0);
    archShape.closePath();

    const archGeo = new THREE.ExtrudeGeometry(archShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 4,
    });
    const plasterMat = new THREE.MeshStandardMaterial({
      color: 0xe2d9cc,
      roughness: 0.9,
      metalness: 0.0,
    });
    const archMesh = new THREE.Mesh(archGeo, plasterMat);
    archMesh.position.set(-sideOffset - 0.15, 0.02, -1.95);
    archMesh.rotation.y = 0.28;
    setShadows(archMesh);
    propsPivot.add(archMesh);

    // 2. Right Side: Low Minimalist Limestone Ring Tray & Matte Ceramic Sphere Pebble
    const trayPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.42, 0),
      new THREE.Vector2(0.46, 0.08),
      new THREE.Vector2(0.42, 0.08),
      new THREE.Vector2(0.38, 0.028),
      new THREE.Vector2(0, 0.028),
    ];
    const trayMesh = new THREE.Mesh(new THREE.LatheGeometry(trayPts, 36), plasterMat);
    trayMesh.position.set(sideOffset + 0.15, 0, -1.05);
    setShadows(trayMesh);
    propsPivot.add(trayMesh);

    const spherePebble = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xcfc4b4, roughness: 0.82 })
    );
    spherePebble.scale.set(1.15, 0.85, 1.0);
    spherePebble.position.set(sideOffset + 0.06, 0.15, -1.02);
    setShadows(spherePebble);
    propsPivot.add(spherePebble);
  } else {
    // terrazzo: 1. Left Minimal Brushed Brass Cylinder Cup on Warm Terracotta Coaster + 2. Back-Right Matte Porcelain Bud Vase
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.032, 32),
      new THREE.MeshStandardMaterial({ color: 0xb67d59, roughness: 0.86 })
    );
    coaster.position.set(-sideOffset - 0.05, 0.016, -0.95);
    setShadows(coaster);
    propsPivot.add(coaster);

    const brassCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.2, 0.42, 28),
      new THREE.MeshStandardMaterial({ color: 0xc7aa7c, roughness: 0.42, metalness: 0.72 })
    );
    brassCup.position.set(-sideOffset - 0.05, 0.24, -0.95);
    setShadows(brassCup);
    propsPivot.add(brassCup);

    const budPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.21, 0),
      new THREE.Vector2(0.27, 0.24),
      new THREE.Vector2(0.11, 0.62),
      new THREE.Vector2(0.13, 0.76),
      new THREE.Vector2(0.1, 0.76),
      new THREE.Vector2(0.08, 0.56),
      new THREE.Vector2(0, 0.56),
    ];
    const budVase = new THREE.Mesh(
      new THREE.LatheGeometry(budPts, 32),
      new THREE.MeshStandardMaterial({ color: 0xf1ebe1, roughness: 0.62 })
    );
    budVase.position.set(sideOffset + 0.22, 0, -1.9);
    setShadows(budVase);
    propsPivot.add(budVase);
  }

  deskGroup.add(propsPivot);
}

/** Soft radial contact shadow texture */
function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.82)");
  grad.addColorStop(0.45, "rgba(0, 0, 0, 0.42)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/** Crisp studio curved glass reflection catchlight keeping screen UI sharp */
function createGlareSheenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Soft sweeping studio softbox corner glint with clean diagonal feather
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(395, 0);
  ctx.quadraticCurveTo(220, 195, 0, 340);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 260, 260);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.14)");
  grad.addColorStop(0.55, "rgba(255, 255, 255, 0.045)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Applies cover-fit top-center UV crop so screen texture fills screen geometry cleanly */
function fitTextureToScreenAspect(tex: THREE.Texture, imgW: number, imgH: number, screenW: number, screenH: number) {
  const screenAspect = screenW / screenH;
  const imgAspect = imgW / imgH;

  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  if (Math.abs(imgAspect - screenAspect) < 0.02) {
    tex.repeat.set(1, 1);
    tex.offset.set(0, 0);
  } else if (imgAspect > screenAspect) {
    const repX = screenAspect / imgAspect;
    tex.repeat.set(repX, 1);
    tex.offset.set((1 - repX) / 2, 0);
  } else {
    const repY = imgAspect / screenAspect;
    tex.repeat.set(1, repY);
    tex.offset.set(0, 1 - repY);
  }
  tex.needsUpdate = true;
}

/** Builds realistic 3D iPhone 16 Pro mesh group with brushed Grade 5 titanium, rounded pill buttons & coated Pro optics */
function build3DIPhone(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  _screenAspect: number,
  metalRoughTex: THREE.Texture
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  // Canonical fixed iPhone 16 Pro dimensions (never resizes with selected frame)
  const screenW = 1.46;
  const screenH = 3.168; // 1206:2622 ratio (0.4608)

  const bezel = 0.052;
  const bodyW = screenW + bezel * 2;
  const bodyH = screenH + bezel * 2;
  const bodyDepth = 0.148;
  const outerBevelSize = 0.02;
  const outerR = 0.235;
  const screenR = 0.195;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    roughnessMap: metalRoughTex,
    envMapIntensity: 1.55,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.94,
    roughness: 0.16,
    envMapIntensity: 1.7,
  });

  const darkGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050608,
    metalness: 0.08,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35,
  });

  const antennaMat = new THREE.MeshStandardMaterial({
    color: 0x1e222a,
    metalness: 0.15,
    roughness: 0.55,
  });

  // 1. Extruded Micro-Chamfered Titanium Frame
  const bodyShape = createRoundedRectShape(bodyW, bodyH, outerR);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 6,
    curveSegments: 28,
  });
  bodyGeo.translate(0, 0, -bodyDepth / 2);
  group.add(new THREE.Mesh(bodyGeo, metalMat));

  // Antenna inlay bands around left & right rails
  for (const side of [-1, 1]) {
    for (const bandY of [bodyH * 0.34, -bodyH * 0.34]) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.02, bodyDepth + 0.024),
        antennaMat
      );
      band.position.set(side * (bodyW / 2 + 0.006), bandY, 0);
      group.add(band);
    }
  }

  // 2. Front Ceramic Shield Glass Bezel Frame + Fine Micro Metallic Lip
  const bezelGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(bodyW - 0.012, bodyH - 0.012, outerR - 0.008),
    28
  );
  const bezelMesh = new THREE.Mesh(bezelGeo, darkGlassMat);
  bezelMesh.position.z = bodyDepth / 2 + 0.023;
  group.add(bezelMesh);

  // 3. Top Earpiece Speaker Micro-Slit flush in glass edge
  const speakerSlit = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(0.24, 0.018, 0.009), 8),
    new THREE.MeshBasicMaterial({ color: 0x15181e })
  );
  speakerSlit.position.set(0, bodyH / 2 - 0.026, bodyDepth / 2 + 0.024);
  group.add(speakerSlit);

  // 4. Live UI Screen Plane
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, screenR);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.z = bodyDepth / 2 + 0.025;
  group.add(screenMesh);

  // 5. Optional Specular Glass Sheen Overlay
  if (glareMat) {
    const glareMesh = new THREE.Mesh(screenGeo, glareMat);
    glareMesh.position.z = bodyDepth / 2 + 0.027;
    group.add(glareMesh);
  }

  // 6. Dynamic Island Pill + Coated Sapphire Optics
  const islandGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.39, 0.106, 0.053), 16);
  const islandMesh = new THREE.Mesh(islandGeo, new THREE.MeshBasicMaterial({ color: 0x020204 }));
  islandMesh.position.set(0, screenH / 2 - 0.11, bodyDepth / 2 + 0.029);
  group.add(islandMesh);

  const lensRing = new THREE.Mesh(
    new THREE.RingGeometry(0.02, 0.029, 20),
    new THREE.MeshStandardMaterial({ color: 0x1b263b, metalness: 0.8, roughness: 0.25 })
  );
  lensRing.position.set(0.118, screenH / 2 - 0.11, bodyDepth / 2 + 0.03);
  group.add(lensRing);

  const lensMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.02, 20),
    new THREE.MeshStandardMaterial({ color: 0x0f2b66, metalness: 0.9, roughness: 0.08 })
  );
  lensMesh.position.set(0.118, screenH / 2 - 0.11, bodyDepth / 2 + 0.031);
  group.add(lensMesh);

  // 7. Rounded Stadium-Pill Hardware Buttons (Action, Vol+, Vol-, Power, Camera Control)
  const sideRailX = bodyW / 2 + outerBevelSize;
  const addCapsuleButton = (sideSign: -1 | 1, y: number, lengthY: number) => {
    const btn = createSideRailPill(0.018, lengthY, 0.044, rimMat);
    btn.position.set(sideSign * (sideRailX + 0.004), y, 0);
    group.add(btn);
  };
  addCapsuleButton(-1, screenH * 0.27, 0.115); // Action
  addCapsuleButton(-1, screenH * 0.155, 0.205); // Vol +
  addCapsuleButton(-1, screenH * 0.055, 0.205); // Vol -
  addCapsuleButton(1, screenH * 0.14, 0.285); // Power

  // Camera Control recessed capacitive sapphire pill + titanium surround on lower right rail
  const camCtrlCollar = createSideRailPill(0.008, 0.22, 0.046, rimMat);
  camCtrlCollar.position.set(sideRailX - 0.001, -screenH * 0.14, 0);
  group.add(camCtrlCollar);
  const camCtrlGlass = createSideRailPill(0.009, 0.196, 0.032, antennaMat);
  camCtrlGlass.position.set(sideRailX + 0.001, -screenH * 0.14, 0);
  group.add(camCtrlGlass);

  // 8. Flush Rounded Bottom USB-C Port, Pentalobe Screws & Asymmetric Speaker Holes (3 left / 5 right)
  const bottomEdgeY = -bodyH / 2 - outerBevelSize + 0.0015;
  const usbPort = createFlushUSBCPortGroup(0.21, 0.054, rimMat);
  usbPort.position.set(0, bottomEdgeY, 0);
  group.add(usbPort);

  // Tiny pentalobe screws flanking USB-C port
  for (const sDir of [-1, 1]) {
    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.002, 12),
      new THREE.MeshStandardMaterial({ color: 0x3b4252, metalness: 0.9, roughness: 0.25 })
    );
    screw.position.set(sDir * 0.155, bottomEdgeY - 0.0004, 0);
    group.add(screw);
  }

  for (const dir of [-1, 1]) {
    const count = dir === -1 ? 3 : 5;
    for (let k = 0; k < count; k++) {
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0115, 0.0115, 0.0022, 14),
        new THREE.MeshBasicMaterial({ color: 0x040508 })
      );
      hole.position.set(dir * (0.245 + k * 0.044), bottomEdgeY - 0.0005, 0);
      group.add(hole);
    }
  }

  // 9. Frosted Matte Back Glass, Studio Emblem & Multi-Ring Pro Triple Camera Plateau
  const backShape = createRoundedRectShape(bodyW - 0.036, bodyH - 0.036, outerR - 0.018);
  const backMat = new THREE.MeshPhysicalMaterial({
    color: palette.backGlass,
    metalness: 0.12,
    roughness: 0.68,
    clearcoat: 0.28,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.95,
  });
  const backMesh = new THREE.Mesh(new THREE.ShapeGeometry(backShape, 24), backMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -bodyDepth / 2 - 0.023;
  group.add(backMesh);

  // Centered glossy mirror emblem on back glass
  const appleMesh = new THREE.Mesh(
    createAppleSilhouetteGeometry(0.32),
    new THREE.MeshPhysicalMaterial({
      color: palette.rim,
      metalness: 1.0,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.85,
    })
  );
  appleMesh.rotation.y = Math.PI;
  appleMesh.position.set(0, -0.02, -bodyDepth / 2 - 0.025);
  group.add(appleMesh);

  // Frosted Glass Camera Plateau with sculpted chamfer lip
  const camBumpGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.71, 0.71, 0.16), {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 5,
    curveSegments: 20,
  });
  const plateauMat = new THREE.MeshPhysicalMaterial({
    color: palette.backGlass,
    metalness: 0.22,
    roughness: 0.42,
    clearcoat: 0.7,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.25,
  });
  const camBump = new THREE.Mesh(camBumpGeo, plateauMat);
  camBump.rotation.y = Math.PI;
  camBump.position.set(bodyW / 2 - 0.435, bodyH / 2 - 0.435, -bodyDepth / 2 - 0.024);
  group.add(camBump);

  const camOffsets: [number, number][] = [
    [bodyW / 2 - 0.27, bodyH / 2 - 0.27],
    [bodyW / 2 - 0.27, bodyH / 2 - 0.595],
    [bodyW / 2 - 0.585, bodyH / 2 - 0.432],
  ];
  const lensCollarMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.85,
  });
  const darkBarrelMat = new THREE.MeshStandardMaterial({
    color: 0x050609,
    metalness: 0.25,
    roughness: 0.28,
  });
  const sapphireLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x06132b,
    metalness: 0.85,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.9,
  });

  for (const [cx, cy] of camOffsets) {
    // Chamfered metallic outer ring + stepped dark anodized housing + sapphire lens + glint
    const outerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.128, 0.036, 32), lensCollarMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.set(cx, cy, -bodyDepth / 2 - 0.072);
    group.add(outerRing);

    const blackSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.038, 28), darkBarrelMat);
    blackSleeve.rotation.x = Math.PI / 2;
    blackSleeve.position.set(cx, cy, -bodyDepth / 2 - 0.074);
    group.add(blackSleeve);

    const glassLens = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.04, 28), sapphireLensMat);
    glassLens.rotation.x = Math.PI / 2;
    glassLens.position.set(cx, cy, -bodyDepth / 2 - 0.075);
    group.add(glassLens);

    const apertureDot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.041, 20),
      new THREE.MeshBasicMaterial({ color: 0x010204 })
    );
    apertureDot.rotation.x = Math.PI / 2;
    apertureDot.position.set(cx, cy, -bodyDepth / 2 - 0.076);
    group.add(apertureDot);

    const glint = new THREE.Mesh(
      new THREE.CircleGeometry(0.017, 14),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.55 })
    );
    glint.rotation.y = Math.PI;
    glint.position.set(cx - 0.035, cy + 0.035, -bodyDepth / 2 - 0.098);
    group.add(glint);
  }

  // Dual-Tone True Tone Flash + LiDAR Scanner + Rear Mic Pinhole
  const flashCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.022, 20), lensCollarMat);
  flashCollar.rotation.x = Math.PI / 2;
  flashCollar.position.set(bodyW / 2 - 0.585, bodyH / 2 - 0.225, -bodyDepth / 2 - 0.068);
  group.add(flashCollar);

  const flash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.024, 20),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, metalness: 0.1, roughness: 0.3 })
  );
  flash.rotation.x = Math.PI / 2;
  flash.position.set(bodyW / 2 - 0.585, bodyH / 2 - 0.225, -bodyDepth / 2 - 0.069);
  group.add(flash);

  const lidar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.046, 0.022, 20),
    new THREE.MeshPhysicalMaterial({ color: 0x06080d, roughness: 0.15, clearcoat: 0.8 })
  );
  lidar.rotation.x = Math.PI / 2;
  lidar.position.set(bodyW / 2 - 0.585, bodyH / 2 - 0.64, -bodyDepth / 2 - 0.068);
  group.add(lidar);

  const micHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.022, 12),
    new THREE.MeshBasicMaterial({ color: 0x050608 })
  );
  micHole.rotation.x = Math.PI / 2;
  micHole.position.set(bodyW / 2 - 0.45, bodyH / 2 - 0.64, -bodyDepth / 2 - 0.068);
  group.add(micHole);

  return { group, screenW, screenH, bottomY: -bodyH / 2 - 0.026 };
}

/** Builds ultra-detailed 3D MacBook Pro mesh group (sculpted unibody, subtle micro-drilled speaker grilles, keycaps, curved thumb notch) */
function build3DMacBook(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  _screenAspect: number,
  lidOpenDeg: number,
  metalRoughTex: THREE.Texture
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  // Canonical fixed MacBook Pro 16" dimensions (never resizes with selected frame)
  const screenW = 3.2;
  const screenH = 2.069; // 3456:2234 ratio (1.547)

  const sideBezel = 0.046;
  const topBezel = 0.052;
  const bottomBezel = 0.095;
  const lidW = screenW + sideBezel * 2;
  const lidH = screenH + topBezel + bottomBezel;
  const lidThick = 0.036;

  const baseW = lidW + 0.035;
  const baseD = lidH * 0.96;
  const baseH = 0.068;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    roughnessMap: metalRoughTex,
    envMapIntensity: 1.5,
  });

  const blackScreenBezelMat = new THREE.MeshPhysicalMaterial({
    color: 0x050608,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const keyMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    metalness: 0.15,
    roughness: 0.58,
    envMapIntensity: 0.7,
  });

  // 1. Sleek Machined Aluminum Base Deck
  const deckOffsetY = -lidH * 0.35;
  const baseShape = createRoundedRectShape(baseW, baseD, 0.12);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: baseH,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.016,
    bevelSegments: 5,
    curveSegments: 24,
  });
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, metalMat);
  baseMesh.position.set(0, deckOffsetY + baseH / 2, 0);
  group.add(baseMesh);

  // Subtle dark rubber feet on base underside
  const footMat = new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.85 });
  for (const fx of [-baseW * 0.4, baseW * 0.4]) {
    for (const fz of [-baseD * 0.38, baseD * 0.38]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.016, 16), footMat);
      foot.position.set(fx, deckOffsetY - baseH / 2 - 0.012, fz);
      group.add(foot);
    }
  }

  // Recessed Black Keyboard Well
  const kbW = baseW * 0.72;
  const kbD = baseD * 0.42;
  const kbZ = -baseD * 0.15;
  const wellMesh = new THREE.Mesh(
    new THREE.BoxGeometry(kbW + 0.04, 0.012, kbD + 0.04),
    new THREE.MeshStandardMaterial({ color: 0x090b0f, metalness: 0.25, roughness: 0.68 })
  );
  wellMesh.position.set(0, deckOffsetY + baseH / 2 + 0.014, kbZ);
  group.add(wellMesh);

  // Left & Right Laser-Drilled Stereo Speaker Grilles subtly integrated into aluminum deck
  const spkTex = createSpeakerGrilleTexture(palette.body);
  const spkMat = new THREE.MeshStandardMaterial({
    map: spkTex,
    metalness: palette.metalness * 0.72,
    roughness: Math.min(0.65, palette.roughness + 0.16),
    roughnessMap: metalRoughTex,
    envMapIntensity: 1.05,
  });
  for (const side of [-1, 1]) {
    const spkX = side * (kbW / 2 + 0.145);
    const grilleGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.145, kbD * 0.94, 0.014), 8);
    grilleGeo.rotateX(-Math.PI / 2);
    const uvAttr = grilleGeo.attributes.uv;
    if (uvAttr) {
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, (uvAttr.getX(i) + 0.0725) / 0.145, (uvAttr.getY(i) + (kbD * 0.94) / 2) / (kbD * 0.94));
      }
      uvAttr.needsUpdate = true;
    }
    const grille = new THREE.Mesh(grilleGeo, spkMat);
    grille.position.set(spkX, deckOffsetY + baseH / 2 + 0.0156, kbZ);
    group.add(grille);
  }

  // Individual 3D Low-Profile Sculpted Keycaps (6 rows x 14 cols + Touch ID circle on top-right)
  const rows = 6;
  const cols = 14;
  const keyW = kbW / cols - 0.02;
  const keyD = kbD / rows - 0.018;
  const keyShape = createRoundedRectShape(keyW, keyD, 0.012);
  const keyGeo = new THREE.ExtrudeGeometry(keyShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 6,
  });
  keyGeo.center();
  keyGeo.rotateX(Math.PI / 2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === rows - 1 && c >= 4 && c <= 8) {
        if (c === 6) {
          const spaceGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(keyW * 4.9, keyD, 0.012), {
            depth: 0.008,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.003,
            bevelSegments: 2,
            curveSegments: 6,
          });
          spaceGeo.center();
          spaceGeo.rotateX(Math.PI / 2);
          const spaceKey = new THREE.Mesh(spaceGeo, keyMat);
          spaceKey.position.set(0, deckOffsetY + baseH / 2 + 0.02, kbZ - kbD / 2 + (r + 0.5) * (kbD / rows));
          group.add(spaceKey);
        }
        continue;
      }
      const key = new THREE.Mesh(keyGeo, keyMat);
      const kx = -kbW / 2 + (c + 0.5) * (kbW / cols);
      const kz = kbZ - kbD / 2 + (r + 0.5) * (kbD / rows);
      key.position.set(kx, deckOffsetY + baseH / 2 + 0.02, kz);
      group.add(key);

      if (r === 0 && c === cols - 1) {
        const touchRing = new THREE.Mesh(
          new THREE.RingGeometry(Math.min(keyW, keyD) * 0.24, Math.min(keyW, keyD) * 0.34, 18),
          new THREE.MeshStandardMaterial({ color: 0x3b4252, metalness: 0.85, roughness: 0.25 })
        );
        touchRing.rotation.x = -Math.PI / 2;
        touchRing.position.set(kx, deckOffsetY + baseH / 2 + 0.0275, kz);
        group.add(touchRing);
      }
    }
  }

  // Recessed Force Touch Glass Trackpad + Rim Border
  const tpShape = createRoundedRectShape(baseW * 0.4, baseD * 0.32, 0.048);
  const tpRim = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(baseW * 0.4 + 0.014, baseD * 0.32 + 0.014, 0.052), 14),
    new THREE.MeshBasicMaterial({ color: 0x0a0c10 })
  );
  tpRim.rotation.x = -Math.PI / 2;
  tpRim.position.set(0, deckOffsetY + baseH / 2 + 0.015, baseD * 0.26);
  group.add(tpRim);

  const tpGeo = new THREE.ShapeGeometry(tpShape, 14);
  tpGeo.rotateX(-Math.PI / 2);
  const tpMesh = new THREE.Mesh(
    tpGeo,
    new THREE.MeshPhysicalMaterial({
      color: palette.body,
      metalness: 0.78,
      roughness: 0.24,
      clearcoat: 0.45,
      clearcoatRoughness: 0.3,
      envMapIntensity: 1.2,
    })
  );
  tpMesh.position.set(0, deckOffsetY + baseH / 2 + 0.017, baseD * 0.26);
  group.add(tpMesh);

  // Curved Front Lip Thumb Scoop Notch (pill indentation instead of hard cube)
  const thumbNotch = createPillButtonMesh(0.46, 0.024, 0.05, new THREE.MeshBasicMaterial({ color: 0x090b0f }));
  thumbNotch.position.set(0, deckOffsetY + baseH / 2 - 0.002, baseD / 2 + 0.004);
  group.add(thumbNotch);

  // Pill-Shaped Side Thunderbolt / MagSafe / Audio Ports flush on side rails
  const portDarkMat = new THREE.MeshBasicMaterial({ color: 0x040508 });
  for (const side of [-1, 1]) {
    for (let p = 0; p < 3; p++) {
      const port = createSideRailPill(0.004, 0.022, 0.088, portDarkMat);
      port.position.set(side * (baseW / 2 + 0.0145), deckOffsetY + 0.004, -baseD * 0.34 + p * 0.145);
      group.add(port);
    }
  }

  // 2. Hinged Display Lid Pivot
  const hingePivot = new THREE.Group();
  hingePivot.position.set(0, deckOffsetY + baseH / 2, -baseD / 2 + 0.035);
  const openBackRad = ((lidOpenDeg - 90) * Math.PI) / 180;
  hingePivot.rotation.x = -openBackRad;

  // Black Anodized Hinge Vent Bar
  const hingeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, lidW * 0.78, 18),
    new THREE.MeshStandardMaterial({ color: 0x07080b, metalness: 0.4, roughness: 0.55 })
  );
  hingeBar.rotation.z = Math.PI / 2;
  hingePivot.add(hingeBar);

  // Extruded Unibody Display Lid
  const lidShape = createRoundedRectShape(lidW, lidH, 0.11);
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, {
    depth: lidThick,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.012,
    bevelSegments: 4,
    curveSegments: 24,
  });
  lidGeo.translate(0, lidH / 2, -lidThick);
  hingePivot.add(new THREE.Mesh(lidGeo, metalMat));

  // Elastomer Gasket Rim + Glossy Black Display Bezel
  const frontBezelGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(lidW - 0.014, lidH - 0.014, 0.098),
    24
  );
  frontBezelGeo.translate(0, lidH / 2, 0.012);
  hingePivot.add(new THREE.Mesh(frontBezelGeo, blackScreenBezelMat));

  // Liquid Retina XDR Screen Plane
  const scrGeo = createNormalizedScreenGeometry(screenW, screenH, 0.042);
  const scrYOffset = bottomBezel + screenH / 2;
  const screenMesh = new THREE.Mesh(scrGeo, screenMat);
  screenMesh.position.set(0, scrYOffset, 0.014);
  hingePivot.add(screenMesh);

  if (glareMat) {
    const glareMesh = new THREE.Mesh(scrGeo, glareMat);
    glareMesh.position.set(0, scrYOffset, 0.016);
    hingePivot.add(glareMesh);
  }

  // Slim MacBook Notch + Sapphire Webcam Lens
  const notchShape = createRoundedRectShape(0.28, 0.064, 0.018);
  const notchMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(notchShape, 12),
    new THREE.MeshBasicMaterial({ color: 0x040507 })
  );
  notchMesh.position.set(0, bottomBezel + screenH - 0.028, 0.018);
  hingePivot.add(notchMesh);

  const camLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.014, 14),
    new THREE.MeshStandardMaterial({ color: 0x163870, metalness: 0.9, roughness: 0.08 })
  );
  camLens.position.set(0, bottomBezel + screenH - 0.03, 0.019);
  hingePivot.add(camLens);

  // Glossy Back Lid Minimal Emblem
  const emblem = new THREE.Mesh(
    createAppleSilhouetteGeometry(0.42),
    new THREE.MeshPhysicalMaterial({
      color: palette.rim,
      metalness: 1.0,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.8,
    })
  );
  emblem.rotation.y = Math.PI;
  emblem.position.set(0, lidH * 0.54, -lidThick - 0.012);
  hingePivot.add(emblem);

  group.add(hingePivot);

  return { group, screenW, screenH, bottomY: deckOffsetY - baseH / 2 - 0.025 };
}

/** Builds ultra-thin M4 3D iPad Pro mesh group with rounded pill buttons, flush USB-C port & quad speakers */
function build3DIPad(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  _screenAspect: number,
  metalRoughTex: THREE.Texture
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  // Canonical fixed iPad Pro 13" dimensions (never changes size or flips when selecting different frames)
  const screenW = 2.16;
  const screenH = 2.88; // 3:4 ratio (0.75)

  const bezel = 0.072;
  const bodyW = screenW + bezel * 2;
  const bodyH = screenH + bezel * 2;
  const bodyDepth = 0.068;
  const outerBevelSize = 0.015;
  const outerR = 0.155;
  const screenR = 0.098;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    roughnessMap: metalRoughTex,
    envMapIntensity: 1.45,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.94,
    roughness: 0.16,
    envMapIntensity: 1.65,
  });

  const darkGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050608,
    metalness: 0.1,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
  });

  // Razor-thin Machined Aluminum Unibody Frame
  const bodyShape = createRoundedRectShape(bodyW, bodyH, outerR);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.015,
    bevelSegments: 5,
    curveSegments: 24,
  });
  bodyGeo.translate(0, 0, -bodyDepth / 2);
  group.add(new THREE.Mesh(bodyGeo, metalMat));

  // Front Black Glass Bezel
  const bezelMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(bodyW - 0.012, bodyH - 0.012, outerR - 0.008), 24),
    darkGlassMat
  );
  bezelMesh.position.z = bodyDepth / 2 + 0.015;
  group.add(bezelMesh);

  // Tandem OLED Screen Plane
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, screenR);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.z = bodyDepth / 2 + 0.017;
  group.add(screenMesh);

  if (glareMat) {
    const glareMesh = new THREE.Mesh(screenGeo, glareMat);
    glareMesh.position.z = bodyDepth / 2 + 0.019;
    group.add(glareMesh);
  }

  // Front TrueDepth Sensor Cluster (Sapphire Lens + IR Sensor)
  const camY = bodyH / 2 - bezel / 2;
  const camRing = new THREE.Mesh(
    new THREE.RingGeometry(0.018, 0.025, 18),
    new THREE.MeshStandardMaterial({ color: 0x1c2536, metalness: 0.85, roughness: 0.2 })
  );
  camRing.position.set(0, camY, bodyDepth / 2 + 0.018);
  group.add(camRing);

  const camDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.018, 16),
    new THREE.MeshStandardMaterial({ color: 0x123269, metalness: 0.9, roughness: 0.08 })
  );
  camDot.position.set(0, camY, bodyDepth / 2 + 0.019);
  group.add(camDot);

  const irDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.012, 12),
    new THREE.MeshBasicMaterial({ color: 0x0c111a })
  );
  irDot.position.set(-0.075, camY, bodyDepth / 2 + 0.018);
  group.add(irDot);

  // Magnetic Apple Pencil Pro Charging Rail & Rounded Stadium Pill Buttons
  const sideEdgeX = bodyW / 2 + outerBevelSize;
  const strip = createSideRailPill(0.005, 0.72, 0.032, new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.65 }));
  strip.position.set(sideEdgeX, 0, 0);
  group.add(strip);

  for (const offsetY of [bodyH / 2 - 0.3, bodyH / 2 - 0.47]) {
    const btn = createSideRailPill(0.014, 0.115, 0.032, rimMat);
    btn.position.set(sideEdgeX + 0.004, offsetY, 0);
    group.add(btn);
  }
  const topPowerBtn = createTopRailPill(0.14, 0.014, 0.032, rimMat);
  topPowerBtn.position.set(bodyW / 2 - 0.3, bodyH / 2 + outerBevelSize + 0.004, 0);
  group.add(topPowerBtn);

  // Flush Bottom USB-C Port & Quad Speaker Perforations (seated inside edge, zero protrusion)
  const bottomEdgeY = -bodyH / 2 - outerBevelSize + 0.0012;
  const topEdgeY = bodyH / 2 + outerBevelSize - 0.0012;
  const usbPort = createFlushUSBCPortGroup(0.19, 0.034, rimMat);
  usbPort.position.set(0, bottomEdgeY, 0);
  group.add(usbPort);

  for (const edgeY of [bottomEdgeY - 0.0005, topEdgeY + 0.0005]) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const spkHole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.008, 0.002, 12),
          new THREE.MeshBasicMaterial({ color: 0x050609 })
        );
        spkHole.position.set(side * (bodyW * 0.24 + k * 0.034), edgeY, 0);
        group.add(spkHole);
      }
    }
  }

  // Back Matte Aluminum Shell + Dual Camera & LiDAR + Flash + Studio Emblem
  const backPlate = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(bodyW - 0.028, bodyH - 0.028, outerR - 0.014), 20),
    metalMat
  );
  backPlate.rotation.y = Math.PI;
  backPlate.position.z = -bodyDepth / 2 - 0.015;
  group.add(backPlate);

  const ipadEmblem = new THREE.Mesh(
    createAppleSilhouetteGeometry(0.36),
    new THREE.MeshPhysicalMaterial({
      color: palette.rim,
      metalness: 1.0,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.8,
    })
  );
  ipadEmblem.rotation.y = Math.PI;
  ipadEmblem.position.set(0, 0, -bodyDepth / 2 - 0.017);
  group.add(ipadEmblem);

  const camBump = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.42, 0.42, 0.095), {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.009,
      bevelSegments: 4,
    }),
    metalMat
  );
  camBump.rotation.y = Math.PI;
  camBump.position.set(bodyW / 2 - 0.34, bodyH / 2 - 0.34, -bodyDepth / 2 - 0.016);
  group.add(camBump);

  const mainRing = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.098, 0.028, 26), rimMat);
  mainRing.rotation.x = Math.PI / 2;
  mainRing.position.set(bodyW / 2 - 0.24, bodyH / 2 - 0.24, -bodyDepth / 2 - 0.048);
  group.add(mainRing);

  const mainLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.031, 24),
    new THREE.MeshPhysicalMaterial({ color: 0x071530, metalness: 0.88, roughness: 0.06, clearcoat: 1.0 })
  );
  mainLens.rotation.x = Math.PI / 2;
  mainLens.position.set(bodyW / 2 - 0.24, bodyH / 2 - 0.24, -bodyDepth / 2 - 0.05);
  group.add(mainLens);

  const ipadLidar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16),
    new THREE.MeshBasicMaterial({ color: 0x06080c })
  );
  ipadLidar.rotation.x = Math.PI / 2;
  ipadLidar.position.set(bodyW / 2 - 0.24, bodyH / 2 - 0.44, -bodyDepth / 2 - 0.045);
  group.add(ipadLidar);

  const ipadFlash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.02, 16),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3 })
  );
  ipadFlash.rotation.x = Math.PI / 2;
  ipadFlash.position.set(bodyW / 2 - 0.42, bodyH / 2 - 0.24, -bodyDepth / 2 - 0.045);
  group.add(ipadFlash);

  return { group, screenW, screenH, bottomY: -bodyH / 2 - 0.018 };
}

export const ThreeDDeviceStage = forwardRef<ThreeDStageHandle, ThreeDStudioProps>((props, ref) => {
  const {
    deviceType,
    deviceFinish,
    pitch,
    yaw,
    roll,
    zoom,
    elevation,
    shadowDepth,
    showGlare,
    laptopLidAngle,
    screenPreviewUrl,
    sourceDimensions,
    background,
    onOrbitChange,
    onZoomChange,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rootDevicePivotRef = useRef<THREE.Group | null>(null);
  const shadowPlaneRef = useRef<THREE.Mesh | null>(null);
  const deskGroupRef = useRef<THREE.Group | null>(null);
  const goboLightRef = useRef<THREE.SpotLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const screenTexRef = useRef<THREE.Texture | null>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const glareTexRef = useRef<THREE.Texture | null>(null);
  const metalRoughRef = useRef<THREE.Texture | null>(null);
  const screenSizeRef = useRef<{ w: number; h: number }>({ w: 1.48, h: 3.2 });
  const imgDimsRef = useRef<{ w: number; h: number } | null>(null);
  const renderOnceRef = useRef<() => void>(() => { });

  // Drag orbit state
  const isDraggingRef = useRef(false);
  const dragOriginRef = useRef({ x: 0, y: 0, pitch: 0, yaw: 0 });

  // Build Three.js Renderer, Scene & Lighting once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";

    const scene = new THREE.Scene();
    scene.environment = createStudioEnvTexture(renderer);

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 7.2);

    // Four-point commercial hardware studio lighting + directional shadow caster
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x161c26, 0.9);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(4.6, 6.8, 5.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -4.6;
    keyLight.shadow.camera.right = 4.6;
    keyLight.shadow.camera.top = 4.6;
    keyLight.shadow.camera.bottom = -4.6;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.016;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    // Optional sunlit window / botanical leaf gobo SpotLight for realistic Studio / Desk scenes
    const goboLight = new THREE.SpotLight(0xfff3de, 0, 28, Math.PI * 0.36, 0.82, 0.85);
    goboLight.position.set(5.4, 6.4, 4.8);
    goboLight.target.position.set(0, -0.4, -1.4);
    scene.add(goboLight);
    scene.add(goboLight.target);
    goboLightRef.current = goboLight;

    const fillLight = new THREE.DirectionalLight(0xa5c8ff, 0.85);
    fillLight.position.set(-5.2, 2.8, 3.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.35);
    rimLight.position.set(0.5, 4.2, -5.5);
    scene.add(rimLight);

    const edgeKick = new THREE.DirectionalLight(0xfff1e0, 0.65);
    edgeKick.position.set(-4.0, -2.2, 4.2);
    scene.add(edgeKick);

    // Pivot holding the 3D hardware
    const rootPivot = new THREE.Group();
    scene.add(rootPivot);

    // Soft contact shadow below device
    const shadowTex = createSoftShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    scene.add(shadowPlane);

    // Optional 3D Desk Surface group
    const deskGroup = new THREE.Group();
    scene.add(deskGroup);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    rootDevicePivotRef.current = rootPivot;
    shadowPlaneRef.current = shadowPlane;
    deskGroupRef.current = deskGroup;

    const renderNow = () => {
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderNow;

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderNow();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      renderer.dispose();
    };
  }, []);

  // Load / Update Screen Texture whenever preview URL or device changes
  useEffect(() => {
    let cancelled = false;

    const applyTexture = (tex: THREE.Texture, imgW: number, imgH: number) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      if (screenTexRef.current && screenTexRef.current !== tex) {
        screenTexRef.current.dispose();
      }
      const maxAniso = rendererRef.current
        ? Math.min(16, rendererRef.current.capabilities.getMaxAnisotropy() || 8)
        : 8;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;

      screenTexRef.current = tex;
      imgDimsRef.current = { w: imgW, h: imgH };
      fitTextureToScreenAspect(tex, imgW, imgH, screenSizeRef.current.w, screenSizeRef.current.h);

      if (screenMatRef.current) {
        screenMatRef.current.map = tex;
        screenMatRef.current.needsUpdate = true;
      }

      renderOnceRef.current();
    };

    if (screenPreviewUrl) {
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.needsUpdate = true;
        applyTexture(tex, img.naturalWidth || img.width, img.naturalHeight || img.height);
      };
      img.onerror = () => {
        const fallback = createFallbackScreenTexture(deviceType);
        applyTexture(fallback, fallback.image.width, fallback.image.height);
      };
      img.src = screenPreviewUrl;
    } else {
      const fallback = createFallbackScreenTexture(deviceType);
      applyTexture(fallback, fallback.image.width, fallback.image.height);
    }

    return () => {
      cancelled = true;
    };
  }, [screenPreviewUrl, deviceType]);

  // Rebuild 3D Device Model when deviceType, finish, glare, sourceAspect, or laptopLidAngle changes
  useEffect(() => {
    const pivot = rootDevicePivotRef.current;
    if (!pivot) return;

    // Clear old meshes
    while (pivot.children.length > 0) {
      const child = pivot.children[0];
      if (child) pivot.remove(child);
    }

    // Pixel-exact, unwashed sRGB UI rendering (toneMapped: false preserves exact Figma colors & text contrast)
    const screenMat = new THREE.MeshBasicMaterial({
      map: screenTexRef.current,
      color: 0xffffff,
      toneMapped: false,
    });
    screenMatRef.current = screenMat;

    if (showGlare && !glareTexRef.current) {
      glareTexRef.current = createGlareSheenTexture();
    }
    if (!metalRoughRef.current) {
      metalRoughRef.current = createBrushedMetalTexture();
    }

    const glareMat = showGlare
      ? new THREE.MeshBasicMaterial({
        map: glareTexRef.current,
        transparent: true,
        opacity: 1.0,
        depthWrite: false,
        toneMapped: false,
      })
      : null;

    const srcAspect =
      sourceDimensions && sourceDimensions.height > 0
        ? sourceDimensions.width / sourceDimensions.height
        : deviceType === "iphone"
          ? 0.461
          : deviceType === "macbook"
            ? 1.54
            : 0.72;

    let built: { group: THREE.Group; screenW: number; screenH: number; bottomY: number };
    if (deviceType === "iphone") {
      built = build3DIPhone(deviceFinish, screenMat, glareMat, srcAspect, metalRoughRef.current);
    } else if (deviceType === "macbook") {
      built = build3DMacBook(deviceFinish, screenMat, glareMat, srcAspect, laptopLidAngle, metalRoughRef.current);
    } else {
      built = build3DIPad(deviceFinish, screenMat, glareMat, srcAspect, metalRoughRef.current);
    }

    // Enable crisp soft cast shadows for every opaque hardware part across all devices
    built.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material;
        const isTransparent = !Array.isArray(mat) && (mat as THREE.Material).transparent;
        const isScreenOrGlare = mat === screenMat || mat === glareMat || isTransparent;
        mesh.castShadow = !isScreenOrGlare;
        mesh.receiveShadow = !isScreenOrGlare;
      }
    });

    pivot.add(built.group);
    screenSizeRef.current = { w: built.screenW, h: built.screenH };
    pivot.userData.bottomY = built.bottomY;

    if (screenTexRef.current && imgDimsRef.current) {
      fitTextureToScreenAspect(
        screenTexRef.current,
        imgDimsRef.current.w,
        imgDimsRef.current.h,
        built.screenW,
        built.screenH
      );
    }

    renderOnceRef.current();
  }, [deviceType, deviceFinish, showGlare, laptopLidAngle]);

  // Update 3D Background Scene / Desk Floor & Camera Transform
  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const pivot = rootDevicePivotRef.current;
    const shadowPlane = shadowPlaneRef.current;
    const deskGroup = deskGroupRef.current;
    const goboLight = goboLightRef.current;
    const keyLight = keyLightRef.current;
    const hemi = hemiLightRef.current;
    if (!scene || !camera || !pivot || !shadowPlane || !deskGroup) return;

    // 1. Update Orientation, Camera & Elevation
    const yawRad = (yaw * Math.PI) / 180;
    const pitchRad = (pitch * Math.PI) / 180;
    const rollRad = (roll * Math.PI) / 180;

    const elevOffset = (elevation / 60) * 0.45;
    const baseDist = deviceType === "macbook" ? 6.4 : deviceType === "ipad" ? 6.0 : 5.6;
    const dist = baseDist / Math.max(0.5, zoom);

    const rawBottomY = pivot.userData.bottomY ?? -1.6;

    // 2. Desk Scene vs Free-Floating Studio
    while (deskGroup.children.length > 0) {
      const c = deskGroup.children[0];
      if (c) deskGroup.remove(c);
    }

    if (background.mode === "scene") {
      // Device rests cleanly on the 3D surface (MacBook flat, iPhone/iPad slightly leaning back)
      const restPitch = deviceType === "macbook" ? 0 : -0.17;
      pivot.rotation.order = "YXZ";
      pivot.rotation.set(restPitch, 0, rollRad);
      pivot.position.set(0, 0, 0);
      pivot.updateMatrixWorld(true);
      const restingBox = new THREE.Box3().setFromObject(pivot);
      const trueBottomY = Number.isFinite(restingBox.min.y) ? restingBox.min.y : rawBottomY;
      pivot.position.set(0, elevOffset, 0);

      const bottomY = trueBottomY - 0.004;

      // Orbit camera cleanly above the desk surface
      const camElevAngle = Math.max(0.08, Math.min(1.15, 0.24 - pitchRad * 0.75));
      const camYawAngle = -yawRad;
      const horizDist = dist * Math.cos(camElevAngle);
      camera.position.set(
        horizDist * Math.sin(camYawAngle),
        dist * Math.sin(camElevAngle) + elevOffset * 0.4,
        horizDist * Math.cos(camYawAngle)
      );
      camera.lookAt(0, elevOffset * 0.4, 0);

      // Soft contact AO shadow tightly beneath grounded hardware
      const shadowScale = deviceType === "macbook" ? 1.52 : deviceType === "ipad" ? 1.12 : 0.82;
      const elevSpread = 1 + (elevation / 60) * 0.35;
      shadowPlane.position.set(0, bottomY + 0.004, 0);
      shadowPlane.scale.set(shadowScale * elevSpread, shadowScale * elevSpread, 1);
      const sMat = shadowPlane.material as THREE.MeshBasicMaterial;
      sMat.opacity = (shadowDepth / 100) * (1 - (elevation / 60) * 0.3) * 0.65;
      shadowPlane.visible = shadowDepth > 0;

      const preset = background.scenePreset;
      const pbr = getDeskPBRMaps(preset);
      const wallTex = getPhotorealWallTexture(preset);
      const goboTex = getWindowLeafGoboTexture(preset);

      // Configure atmospheric studio lighting, sunbeam gobos, and depth fog per preset
      if (hemi) {
        if (preset === "warm-wood") {
          hemi.color.setHex(0xfff6e8);
          hemi.groundColor.setHex(0x6e4e34);
          hemi.intensity = 1.05;
        } else if (preset === "studio-sweep") {
          hemi.color.setHex(0xfffaf2);
          hemi.groundColor.setHex(0x9d8f7d);
          hemi.intensity = 1.15;
        } else if (preset === "terrazzo") {
          hemi.color.setHex(0xfff9f0);
          hemi.groundColor.setHex(0x8e8273);
          hemi.intensity = 1.12;
        } else {
          hemi.color.setHex(0xd8e2f0);
          hemi.groundColor.setHex(0x10131a);
          hemi.intensity = 0.82;
        }
      }
      if (keyLight) {
        keyLight.color.setHex(preset === "dark-desk" ? 0xf8fafc : 0xfff7ea);
        keyLight.intensity = preset === "dark-desk" ? 1.85 : 1.75;
      }
      if (goboLight) {
        goboLight.map = goboTex;
        goboLight.color.setHex(preset === "dark-desk" ? 0xdce7f8 : 0xfff0d4);
        goboLight.intensity = preset === "dark-desk" ? 18 : preset === "warm-wood" ? 28 : 22;
      }

      if (preset === "studio-sweep") {
        // Seamless curved 3D Studio Cyclorama (smooth flat floor sweeping seamlessly up into vertical backdrop wall)
        const widthSegs = 1;
        const sweepW = 24;
        const floorFront = 7.5;
        const curveStartZ = -2.2;
        const curveR = 2.6;
        const wallTopY = 7.5;

        const profile: Array<{ y: number; z: number; v: number }> = [
          { y: 0, z: floorFront, v: 0 },
          { y: 0, z: curveStartZ, v: 0.42 },
        ];
        for (let s = 1; s <= 12; s++) {
          const ang = (s / 12) * (Math.PI / 2);
          profile.push({
            y: curveR * (1 - Math.cos(ang)),
            z: curveStartZ - curveR * Math.sin(ang),
            v: 0.42 + (s / 12) * 0.2,
          });
        }
        profile.push({ y: wallTopY, z: curveStartZ - curveR, v: 1.0 });

        const positions: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];
        const halfW = sweepW / 2;
        for (let row = 0; row < profile.length; row++) {
          const pt = profile[row]!;
          for (let col = 0; col <= widthSegs; col++) {
            const u = col / widthSegs;
            positions.push(-halfW + u * sweepW, pt.y, pt.z);
            uvs.push(u * 2.2, pt.v * 2.2);
          }
        }
        for (let row = 0; row < profile.length - 1; row++) {
          const r0 = row * (widthSegs + 1);
          const r1 = (row + 1) * (widthSegs + 1);
          indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        }
        const cycGeo = new THREE.BufferGeometry();
        cycGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        cycGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        cycGeo.setIndex(indices);
        cycGeo.computeVertexNormals();

        const cycMat = new THREE.MeshStandardMaterial({
          map: pbr.map,
          bumpMap: pbr.bumpMap,
          bumpScale: 0.008,
          roughnessMap: pbr.roughnessMap,
          roughness: 0.88,
          metalness: 0.02,
          envMapIntensity: 0.35,
        });
        const cycMesh = new THREE.Mesh(cycGeo, cycMat);
        cycMesh.position.set(0, bottomY, 0);
        cycMesh.rotation.y = camYawAngle * 0.65;
        cycMesh.receiveShadow = true;
        deskGroup.add(cycMesh);

        // Soft architectural fluted side accent wall behind sweep
        const backdropMat = new THREE.MeshStandardMaterial({
          map: wallTex,
          roughness: 0.94,
          metalness: 0.0,
          transparent: true,
          opacity: 0.42,
          envMapIntensity: 0.2,
        });
        const accentPlane = new THREE.Mesh(new THREE.PlaneGeometry(24, 10), backdropMat);
        accentPlane.position.set(0, bottomY + 4.4, -4.7);
        accentPlane.rotation.y = camYawAngle * 0.65;
        accentPlane.receiveShadow = true;
        deskGroup.add(accentPlane);

        scene.fog = new THREE.FogExp2(0xddd3c5, 0.025);
        scene.background = wallTex;
      } else {
        // Real thick beveled architectural table slab (never a flat paper-thin disc)
        const slabW = 14;
        const slabD = 9.5;
        const slabThick = 0.22;
        const slabShape = createRoundedRectShape(slabW, slabD, 0.24);
        const deskGeo = new THREE.ExtrudeGeometry(slabShape, {
          depth: slabThick,
          bevelEnabled: true,
          bevelThickness: 0.028,
          bevelSize: 0.028,
          bevelSegments: 4,
          curveSegments: 8,
        });
        deskGeo.rotateX(-Math.PI / 2);
        deskGeo.translate(0, -(slabThick + 0.028), 0);

        // Scale world-unit ExtrudeGeometry UVs cleanly so wood planks / stone / terrazzo tile naturally
        const uvAttr = deskGeo.attributes.uv;
        if (uvAttr) {
          const uvScale = preset === "warm-wood" ? 0.19 : 0.24;
          for (let i = 0; i < uvAttr.count; i++) {
            uvAttr.setXY(i, uvAttr.getX(i) * uvScale, uvAttr.getY(i) * uvScale);
          }
          uvAttr.needsUpdate = true;
        }

        const deskMat = new THREE.MeshStandardMaterial({
          map: pbr.map,
          bumpMap: pbr.bumpMap,
          bumpScale: preset === "warm-wood" ? 0.016 : preset === "terrazzo" ? 0.008 : 0.012,
          roughnessMap: pbr.roughnessMap,
          roughness: preset === "warm-wood" ? 0.62 : preset === "terrazzo" ? 0.68 : 0.74,
          metalness: 0.03,
          envMapIntensity: preset === "dark-desk" ? 0.55 : 0.4,
        });
        const deskMesh = new THREE.Mesh(deskGeo, deskMat);
        deskMesh.position.set(0, bottomY, -1.2);
        deskMesh.rotation.y = camYawAngle * 0.25;
        deskMesh.receiveShadow = true;
        deskGroup.add(deskMesh);

        // Curved out-of-focus architectural room/studio backdrop arc behind desk receiving soft shadows & gobos
        const wallArcGeo = new THREE.CylinderGeometry(
          11.5,
          11.5,
          11,
          48,
          1,
          true,
          Math.PI * 0.55,
          Math.PI * 0.9
        );
        const wallArcMat = new THREE.MeshStandardMaterial({
          map: wallTex,
          roughness: 0.94,
          metalness: 0.0,
          side: THREE.BackSide,
          envMapIntensity: 0.22,
        });
        const wallArcMesh = new THREE.Mesh(wallArcGeo, wallArcMat);
        wallArcMesh.position.set(0, bottomY + 3.4, 0.5);
        wallArcMesh.rotation.y = camYawAngle;
        wallArcMesh.receiveShadow = true;
        deskGroup.add(wallArcMesh);

        const fogHex =
          preset === "warm-wood" ? 0xd2c4b2 : preset === "terrazzo" ? 0xe0d6c8 : 0x0b0e14;
        scene.fog = new THREE.FogExp2(fogHex, preset === "dark-desk" ? 0.044 : 0.028);
        scene.background = wallTex;
      }

      if (background.showSceneProps !== false) {
        addMinimalSceneProps(deskGroup, preset, deviceType, bottomY, camYawAngle);
      }
    } else {
      // Free 360-degree floating 3D object transform
      pivot.rotation.order = "YXZ";
      pivot.rotation.set(pitchRad, yawRad, rollRad);
      pivot.position.set(0, elevOffset, 0);

      camera.position.set(0, 0.12, dist);
      camera.lookAt(0, 0.05, 0);

      const bottomY = rawBottomY - 0.16;
      const shadowScale = deviceType === "macbook" ? 1.45 : deviceType === "ipad" ? 1.05 : 0.78;
      const elevSpread = 1 + (elevation / 60) * 0.35;
      shadowPlane.position.set(0, bottomY, 0);
      shadowPlane.scale.set(shadowScale * elevSpread, shadowScale * elevSpread, 1);
      const sMat = shadowPlane.material as THREE.MeshBasicMaterial;
      sMat.opacity = (shadowDepth / 100) * (1 - (elevation / 60) * 0.35) * 0.85;
      shadowPlane.visible = shadowDepth > 0;

      if (hemi) {
        hemi.color.setHex(0xf8fafc);
        hemi.groundColor.setHex(0x161c26);
        hemi.intensity = 0.9;
      }
      if (keyLight) {
        keyLight.color.setHex(0xffffff);
        keyLight.intensity = 2.05;
      }
      if (goboLight) {
        goboLight.intensity = 0;
      }
      scene.fog = null;
      scene.background = null; // Background CSS / Offscreen canvas draws solid, gradient, image, or alpha
    }

    if (screenMatRef.current && screenTexRef.current && screenMatRef.current.map !== screenTexRef.current) {
      screenMatRef.current.map = screenTexRef.current;
      screenMatRef.current.needsUpdate = true;
    }

    renderOnceRef.current();
  }, [
    deviceType,
    pitch,
    yaw,
    roll,
    zoom,
    elevation,
    shadowDepth,
    background.mode,
    background.scenePreset,
    background.showSceneProps,
  ]);

  // Expose High-Res PNG Export combining Background + 3D WebGL Frame
  useImperativeHandle(ref, () => ({
    captureHighResPng: async (exportW = 1600, exportH = 1200) => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return null;

      const prevSize = new THREE.Vector2();
      renderer.getSize(prevSize);
      const prevPixelRatio = renderer.getPixelRatio();
      const prevAspect = camera.aspect;

      // Render 3D scene at high resolution
      renderer.setPixelRatio(1);
      renderer.setSize(exportW, exportH, false);
      camera.aspect = exportW / exportH;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);

      const glCanvas = renderer.domElement;

      // Composite onto 2D canvas with background (or transparent)
      const compCanvas = document.createElement("canvas");
      compCanvas.width = exportW;
      compCanvas.height = exportH;
      const ctx = compCanvas.getContext("2d")!;

      const drawStudioPaperLighting = () => {
        const keyWash = ctx.createRadialGradient(
          exportW * 0.62,
          exportH * 0.24,
          exportW * 0.04,
          exportW * 0.62,
          exportH * 0.24,
          exportW * 0.72
        );
        keyWash.addColorStop(0, "rgba(255, 250, 242, 0.14)");
        keyWash.addColorStop(0.55, "rgba(255, 255, 255, 0.04)");
        keyWash.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = keyWash;
        ctx.fillRect(0, 0, exportW, exportH);

        const vig = ctx.createRadialGradient(
          exportW * 0.5,
          exportH * 0.48,
          exportW * 0.26,
          exportW * 0.5,
          exportH * 0.48,
          Math.hypot(exportW, exportH) * 0.6
        );
        vig.addColorStop(0, "rgba(0, 0, 0, 0)");
        vig.addColorStop(1, "rgba(0, 0, 0, 0.22)");
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, exportW, exportH);
      };

      if (background.mode === "solid") {
        ctx.fillStyle = background.solidColor || "#0F172A";
        ctx.fillRect(0, 0, exportW, exportH);
        drawStudioPaperLighting();
      } else if (background.mode === "gradient") {
        const angleRad = ((background.gradientAngle || 135) * Math.PI) / 180;
        const cx = exportW / 2;
        const cy = exportH / 2;
        const r = Math.hypot(exportW, exportH) / 2;
        const grad = ctx.createLinearGradient(
          cx - Math.cos(angleRad) * r,
          cy - Math.sin(angleRad) * r,
          cx + Math.cos(angleRad) * r,
          cy + Math.sin(angleRad) * r
        );
        grad.addColorStop(0, background.gradientStart || "#1E1B4B");
        grad.addColorStop(1, background.gradientEnd || "#0F172A");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, exportW, exportH);
        drawStudioPaperLighting();
      } else if (background.mode === "image" && background.imageDataUrl) {
        await new Promise<void>((resolve) => {
          const bgImg = new Image();
          bgImg.onload = () => {
            const scale = Math.max(exportW / bgImg.width, exportH / bgImg.height);
            const dw = bgImg.width * scale;
            const dh = bgImg.height * scale;
            ctx.drawImage(bgImg, (exportW - dw) / 2, (exportH - dh) / 2, dw, dh);
            resolve();
          };
          bgImg.onerror = () => resolve();
          bgImg.src = background.imageDataUrl!;
        });
      }

      // Draw WebGL render on top
      ctx.drawImage(glCanvas, 0, 0, exportW, exportH);

      // Restore live preview viewport
      renderer.setPixelRatio(prevPixelRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);

      const blob = await new Promise<Blob | null>((res) => compCanvas.toBlob(res, "image/png"));
      if (!blob) return null;
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    },
  }));

  // Direct Drag-to-Orbit & Wheel Zoom
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - dragOriginRef.current.x;
      const dy = e.clientY - dragOriginRef.current.y;
      const nextYaw = Math.max(-180, Math.min(180, Math.round(dragOriginRef.current.yaw + dx * 0.45)));
      const nextPitch = Math.max(-60, Math.min(60, Math.round(dragOriginRef.current.pitch + dy * 0.35)));
      onOrbitChange?.(nextPitch, nextYaw);
    };
    const onUp = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [onOrbitChange]);

  const handleMouseDown = (e: React.MouseEvent) => {
    isDraggingRef.current = true;
    dragOriginRef.current = { x: e.clientX, y: e.clientY, pitch, yaw };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = -e.deltaY * 0.001;
    const nextZoom = Math.max(0.6, Math.min(1.6, Number((zoom + delta).toFixed(2))));
    onZoomChange?.(nextZoom);
  };

  // Compute CSS Stage Backdrop matching selected Background Mode
  const getStageBackdropStyle = (): React.CSSProperties => {
    if (background.mode === "transparent") {
      return {
        backgroundColor: "#14161c",
        backgroundImage:
          "linear-gradient(45deg, #1d2029 25%, transparent 25%), linear-gradient(-45deg, #1d2029 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1d2029 75%), linear-gradient(-45deg, transparent 75%, #1d2029 75%)",
        backgroundSize: "20px 20px",
        backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
      };
    }
    if (background.mode === "solid") {
      return {
        backgroundColor: background.solidColor,
        backgroundImage:
          "radial-gradient(circle at 62% 24%, rgba(255,250,242,0.14) 0%, rgba(255,255,255,0.03) 45%, rgba(0,0,0,0.22) 100%)",
      };
    }
    if (background.mode === "gradient") {
      return {
        backgroundImage: `radial-gradient(circle at 62% 24%, rgba(255,250,242,0.12) 0%, rgba(0,0,0,0.2) 100%), linear-gradient(${background.gradientAngle}deg, ${background.gradientStart} 0%, ${background.gradientEnd} 100%)`,
      };
    }
    if (background.mode === "image" && background.imageDataUrl) {
      return {
        backgroundImage: `url(${background.imageDataUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      };
    }
    return { background: "#0b0e14" };
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      style={{
        width: "100%",
        height: "100%",
        cursor: "grab",
        userSelect: "none",
        ...getStageBackdropStyle(),
      }}
      title="Drag to orbit 360° • Scroll to zoom"
    />
  );
});
