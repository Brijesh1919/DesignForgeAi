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
export type StudioScenePreset = "dark-desk" | "warm-wood" | "studio-sweep";

export interface BackgroundConfig {
  mode: BackgroundMode;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  scenePreset: StudioScenePreset;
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
  body.moveTo(0, 0.34 * scale);
  body.bezierCurveTo(0.18 * scale, 0.38 * scale, 0.42 * scale, 0.25 * scale, 0.43 * scale, 0.02 * scale);
  body.bezierCurveTo(0.32 * scale, -0.02 * scale, 0.28 * scale, -0.18 * scale, 0.41 * scale, -0.27 * scale);
  body.bezierCurveTo(0.36 * scale, -0.44 * scale, 0.22 * scale, -0.56 * scale, 0.12 * scale, -0.55 * scale);
  body.bezierCurveTo(0.05 * scale, -0.54 * scale, 0.02 * scale, -0.51 * scale, 0, -0.51 * scale);
  body.bezierCurveTo(-0.02 * scale, -0.51 * scale, -0.06 * scale, -0.55 * scale, -0.13 * scale, -0.55 * scale);
  body.bezierCurveTo(-0.26 * scale, -0.55 * scale, -0.44 * scale, -0.34 * scale, -0.44 * scale, -0.02 * scale);
  body.bezierCurveTo(-0.44 * scale, 0.27 * scale, -0.23 * scale, 0.38 * scale, 0, 0.34 * scale);

  const leaf = new THREE.Shape();
  leaf.moveTo(0.01 * scale, 0.39 * scale);
  leaf.bezierCurveTo(0.01 * scale, 0.52 * scale, 0.12 * scale, 0.62 * scale, 0.22 * scale, 0.63 * scale);
  leaf.bezierCurveTo(0.22 * scale, 0.5 * scale, 0.12 * scale, 0.4 * scale, 0.01 * scale, 0.39 * scale);

  return new THREE.ShapeGeometry([body, leaf], 20);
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

/** Procedural wood or dark slate texture for 3D Desk Scenes */
function createDeskSurfaceTexture(preset: StudioScenePreset): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  if (preset === "warm-wood") {
    ctx.fillStyle = "#8a5a3b";
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 3) {
      const shade = Math.sin(y * 0.08) * 14 + Math.cos(y * 0.23) * 8;
      ctx.fillStyle = `rgba(${shade > 0 ? 255 : 30}, ${shade > 0 ? 220 : 15}, 10, ${Math.abs(shade) / 140})`;
      ctx.fillRect(0, y, 512, 2);
    }
  } else if (preset === "studio-sweep") {
    const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 340);
    g.addColorStop(0, "#eef2f6");
    g.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    // Dark concrete / matte slate desk (like reference MacBook screenshot)
    ctx.fillStyle = "#181b20";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4500; i++) {
      const x = (i * 73) % 512;
      const y = (i * 139) % 512;
      const alpha = (i % 7) * 0.008;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
    renderer.toneMappingExposure = 1.05;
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

    // Four-point commercial hardware studio lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x161c26, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.05);
    keyLight.position.set(4.5, 6.8, 5.8);
    scene.add(keyLight);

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
      // Device rests cleanly on the 3D desk (MacBook flat, iPhone/iPad slightly leaning back)
      const restPitch = deviceType === "macbook" ? 0 : -0.18;
      pivot.rotation.order = "YXZ";
      pivot.rotation.set(restPitch, 0, rollRad);
      pivot.position.set(0, elevOffset, 0);

      const bottomY = rawBottomY - 0.04;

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

      const shadowScale = deviceType === "macbook" ? 1.55 : deviceType === "ipad" ? 1.15 : 0.85;
      const elevSpread = 1 + (elevation / 60) * 0.35;
      shadowPlane.position.set(0, bottomY + 0.01, 0);
      shadowPlane.scale.set(shadowScale * elevSpread, shadowScale * elevSpread, 1);
      const sMat = shadowPlane.material as THREE.MeshBasicMaterial;
      sMat.opacity = (shadowDepth / 100) * (1 - (elevation / 60) * 0.3) * 0.9;
      shadowPlane.visible = shadowDepth > 0;

      // 3D Desk Surface plane
      const deskTex = createDeskSurfaceTexture(background.scenePreset);
      deskTex.repeat.set(3, 3);
      const deskGeo = new THREE.CircleGeometry(18, 48);
      deskGeo.rotateX(-Math.PI / 2);
      const deskMat = new THREE.MeshStandardMaterial({
        map: deskTex,
        roughness: background.scenePreset === "studio-sweep" ? 0.9 : 0.72,
        metalness: 0.06,
      });
      const deskMesh = new THREE.Mesh(deskGeo, deskMat);
      deskMesh.position.set(0, bottomY, 0);
      deskGroup.add(deskMesh);

      const wallColor =
        background.scenePreset === "warm-wood"
          ? 0x2c221c
          : background.scenePreset === "studio-sweep"
            ? 0xe2e8f0
            : 0x090b10;
      scene.background = new THREE.Color(wallColor);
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

      if (background.mode === "solid") {
        ctx.fillStyle = background.solidColor || "#0F172A";
        ctx.fillRect(0, 0, exportW, exportH);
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
      return { background: background.solidColor };
    }
    if (background.mode === "gradient") {
      return {
        background: `linear-gradient(${background.gradientAngle}deg, ${background.gradientStart} 0%, ${background.gradientEnd} 100%)`,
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
