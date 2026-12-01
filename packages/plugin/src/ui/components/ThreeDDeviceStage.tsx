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

const FINISH_COLORS: Record<DeviceFinish, { body: number; rim: number; metalness: number; roughness: number }> = {
  "dark-titanium": { body: 0x252830, rim: 0x525866, metalness: 0.86, roughness: 0.26 },
  "natural-titanium": { body: 0x9b968e, rim: 0xd0cbc2, metalness: 0.88, roughness: 0.24 },
  silver: { body: 0xd8dce3, rim: 0xf4f6f9, metalness: 0.9, roughness: 0.2 },
  "midnight-blue": { body: 0x2a334a, rim: 0x627299, metalness: 0.84, roughness: 0.25 },
  gold: { body: 0xcab08a, rim: 0xedd6b5, metalness: 0.88, roughness: 0.22 },
};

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

/** Procedural studio softbox environment texture so metallic titanium/aluminum edges shine realistically */
function createStudioEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Base dark studio ambient
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, "#3b4254");
  bg.addColorStop(0.5, "#171c26");
  bg.addColorStop(1, "#090b10");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Key overhead softbox
  const soft1 = ctx.createRadialGradient(140, 60, 8, 140, 60, 120);
  soft1.addColorStop(0, "rgba(255,255,255,0.95)");
  soft1.addColorStop(0.4, "rgba(225,235,255,0.4)");
  soft1.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = soft1;
  ctx.fillRect(0, 0, 512, 256);

  // Cool rim strip on right edge
  const soft2 = ctx.createLinearGradient(350, 0, 440, 256);
  soft2.addColorStop(0, "rgba(180,210,255,0)");
  soft2.addColorStop(0.5, "rgba(210,230,255,0.85)");
  soft2.addColorStop(1, "rgba(180,210,255,0)");
  ctx.fillStyle = soft2;
  ctx.fillRect(340, 20, 110, 210);

  // Warm rim accent on left bottom
  const soft3 = ctx.createRadialGradient(60, 190, 6, 60, 190, 90);
  soft3.addColorStop(0, "rgba(255,240,220,0.55)");
  soft3.addColorStop(1, "rgba(255,240,220,0)");
  ctx.fillStyle = soft3;
  ctx.fillRect(0, 80, 180, 176);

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

/** Crisp diagonal glass sheen gradient that keeps the UI below 100% sharp and readable */
function createGlareSheenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 360, 360);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.18)");
  grad.addColorStop(0.28, "rgba(255, 255, 255, 0.06)");
  grad.addColorStop(0.55, "rgba(255, 255, 255, 0)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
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

/** Builds realistic 3D iPhone 16 Pro mesh group */
function build3DIPhone(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  screenAspect: number
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  const screenW = 1.48;
  const clampedAspect = Math.max(0.4, Math.min(0.6, screenAspect || 0.461));
  const screenH = screenW / clampedAspect; // ~3.20

  const bezel = 0.068;
  const bodyW = screenW + bezel * 2;
  const bodyH = screenH + bezel * 2;
  const bodyDepth = 0.165;
  const outerR = 0.24;
  const screenR = 0.19;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    envMapIntensity: 1.35,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.92,
    roughness: 0.18,
    envMapIntensity: 1.5,
  });

  const darkGlassMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    metalness: 0.15,
    roughness: 0.12,
    envMapIntensity: 1.0,
  });

  // 1. Extruded Chamfered Titanium Chassis
  const bodyShape = createRoundedRectShape(bodyW, bodyH, outerR);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 5,
    curveSegments: 24,
  });
  bodyGeo.translate(0, 0, -bodyDepth / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, metalMat);
  group.add(bodyMesh);

  // 2. Front Glass Bezel Frame
  const bezelShape = createRoundedRectShape(bodyW - 0.015, bodyH - 0.015, outerR - 0.01);
  const bezelGeo = new THREE.ShapeGeometry(bezelShape, 24);
  const bezelMesh = new THREE.Mesh(bezelGeo, darkGlassMat);
  bezelMesh.position.z = bodyDepth / 2 + 0.026;
  group.add(bezelMesh);

  // 3. Live UI Screen Plane
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, screenR);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.z = bodyDepth / 2 + 0.028;
  group.add(screenMesh);

  // 4. Optional Specular Glass Sheen Overlay
  if (glareMat) {
    const glareMesh = new THREE.Mesh(screenGeo, glareMat);
    glareMesh.position.z = bodyDepth / 2 + 0.03;
    group.add(glareMesh);
  }

  // 5. Dynamic Island Pill + Lens
  const islandShape = createRoundedRectShape(0.42, 0.115, 0.057);
  const islandGeo = new THREE.ShapeGeometry(islandShape, 16);
  const islandMesh = new THREE.Mesh(islandGeo, new THREE.MeshBasicMaterial({ color: 0x020204 }));
  islandMesh.position.set(0, screenH / 2 - 0.12, bodyDepth / 2 + 0.032);
  group.add(islandMesh);

  const lensGeo = new THREE.CircleGeometry(0.026, 20);
  const lensMesh = new THREE.Mesh(
    lensGeo,
    new THREE.MeshStandardMaterial({ color: 0x0f2550, metalness: 0.8, roughness: 0.1 })
  );
  lensMesh.position.set(0.125, screenH / 2 - 0.12, bodyDepth / 2 + 0.033);
  group.add(lensMesh);

  // 6. Side Hardware Buttons (Left & Right titanium rails)
  const addSideButton = (x: number, y: number, h: number) => {
    const btnGeo = new THREE.BoxGeometry(0.035, h, 0.052);
    const btn = new THREE.Mesh(btnGeo, rimMat);
    btn.position.set(x, y, 0);
    group.add(btn);
  };
  addSideButton(-bodyW / 2 - 0.022, screenH * 0.27, 0.12); // Action button
  addSideButton(-bodyW / 2 - 0.022, screenH * 0.15, 0.22); // Vol +
  addSideButton(-bodyW / 2 - 0.022, screenH * 0.04, 0.22); // Vol -
  addSideButton(bodyW / 2 + 0.022, screenH * 0.14, 0.3); // Power button

  // 7. Bottom USB-C Port & Speaker Grilles
  const portGeo = new THREE.BoxGeometry(0.24, 0.02, 0.075);
  const portMesh = new THREE.Mesh(portGeo, new THREE.MeshBasicMaterial({ color: 0x080a0e }));
  portMesh.position.set(0, -bodyH / 2 - 0.02, 0);
  group.add(portMesh);

  for (const dir of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.013, 0.02, 10),
        new THREE.MeshBasicMaterial({ color: 0x090b10 })
      );
      hole.position.set(dir * (0.28 + k * 0.052), -bodyH / 2 - 0.02, 0);
      group.add(hole);
    }
  }

  // 8. Back Matte Glass + Triple Pro Camera Module (looks great even when rotated 180°)
  const backShape = createRoundedRectShape(bodyW - 0.04, bodyH - 0.04, outerR - 0.02);
  const backMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(backShape, 20),
    new THREE.MeshStandardMaterial({
      color: palette.body,
      metalness: 0.35,
      roughness: 0.65,
      envMapIntensity: 0.8,
    })
  );
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -bodyDepth / 2 - 0.026;
  group.add(backMesh);

  const camBumpShape = createRoundedRectShape(0.68, 0.68, 0.14);
  const camBumpGeo = new THREE.ExtrudeGeometry(camBumpShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 3,
  });
  const camBump = new THREE.Mesh(camBumpGeo, metalMat);
  camBump.rotation.y = Math.PI;
  camBump.position.set(bodyW / 2 - 0.44, bodyH / 2 - 0.44, -bodyDepth / 2 - 0.028);
  group.add(camBump);

  const camOffsets: [number, number][] = [
    [bodyW / 2 - 0.28, bodyH / 2 - 0.28],
    [bodyW / 2 - 0.28, bodyH / 2 - 0.58],
    [bodyW / 2 - 0.57, bodyH / 2 - 0.43],
  ];
  for (const [cx, cy] of camOffsets) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 24), rimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(cx, cy, -bodyDepth / 2 - 0.075);
    group.add(ring);

    const glassLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.032, 24),
      new THREE.MeshStandardMaterial({ color: 0x091326, metalness: 0.9, roughness: 0.08 })
    );
    glassLens.rotation.x = Math.PI / 2;
    glassLens.position.set(cx, cy, -bodyDepth / 2 - 0.078);
    group.add(glassLens);
  }

  return { group, screenW, screenH, bottomY: -bodyH / 2 - 0.03 };
}

/** Builds realistic 3D MacBook Pro mesh group with hinged lid, keyboard rows, trackpad, ports */
function build3DMacBook(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  screenAspect: number,
  lidOpenDeg: number
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  const screenW = 3.2;
  const clampedAspect = Math.max(1.25, Math.min(1.85, screenAspect || 1.54));
  const screenH = screenW / clampedAspect;

  const sideBezel = 0.075;
  const topBezel = 0.085;
  const bottomBezel = 0.135;
  const lidW = screenW + sideBezel * 2;
  const lidH = screenH + topBezel + bottomBezel;
  const lidThick = 0.048;

  const baseW = lidW + 0.03;
  const baseD = lidH * 0.96;
  const baseH = 0.115;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    envMapIntensity: 1.4,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.92,
    roughness: 0.2,
    envMapIntensity: 1.4,
  });

  const blackScreenBezelMat = new THREE.MeshStandardMaterial({
    color: 0x060709,
    metalness: 0.15,
    roughness: 0.12,
  });

  const keyMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    metalness: 0.2,
    roughness: 0.65,
  });

  // 1. Aluminum Base Deck (flat on XZ plane, centered vertically slightly low so laptop balances cleanly)
  const deckOffsetY = -lidH * 0.35;
  const baseShape = createRoundedRectShape(baseW, baseD, 0.12);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: baseH,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 4,
    curveSegments: 20,
  });
  // Extrude is along Z; rotate so deck lies flat on XZ plane
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, metalMat);
  baseMesh.position.set(0, deckOffsetY + baseH / 2, 0);
  group.add(baseMesh);

  // Recessed Keyboard Well
  const wellGeo = new THREE.BoxGeometry(baseW * 0.84, 0.012, baseD * 0.44);
  const wellMesh = new THREE.Mesh(
    wellGeo,
    new THREE.MeshStandardMaterial({ color: 0x0c0e12, metalness: 0.3, roughness: 0.7 })
  );
  wellMesh.position.set(0, deckOffsetY + baseH / 2 + 0.018, -baseD * 0.15);
  group.add(wellMesh);

  // Individual 3D Keycap Rows (6 rows x 14 cols)
  const rows = 6;
  const cols = 14;
  const wellW = baseW * 0.8;
  const wellD = baseD * 0.4;
  const keyW = wellW / cols - 0.025;
  const keyD = wellD / rows - 0.022;
  const keyGeo = new THREE.BoxGeometry(keyW, 0.014, keyD);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Spacebar wider on bottom row
      if (r === rows - 1 && c >= 4 && c <= 8) {
        if (c === 6) {
          const spaceGeo = new THREE.BoxGeometry(keyW * 4.9, 0.014, keyD);
          const spaceKey = new THREE.Mesh(spaceGeo, keyMat);
          spaceKey.position.set(
            0,
            deckOffsetY + baseH / 2 + 0.025,
            -baseD * 0.15 - wellD / 2 + (r + 0.5) * (wellD / rows)
          );
          group.add(spaceKey);
        }
        continue;
      }
      const key = new THREE.Mesh(keyGeo, keyMat);
      const kx = -wellW / 2 + (c + 0.5) * (wellW / cols);
      const kz = -baseD * 0.15 - wellD / 2 + (r + 0.5) * (wellD / rows);
      key.position.set(kx, deckOffsetY + baseH / 2 + 0.025, kz);
      group.add(key);
    }
  }

  // Force Touch Trackpad
  const tpShape = createRoundedRectShape(baseW * 0.42, baseD * 0.33, 0.05);
  const tpGeo = new THREE.ShapeGeometry(tpShape, 12);
  tpGeo.rotateX(-Math.PI / 2);
  const tpMesh = new THREE.Mesh(
    tpGeo,
    new THREE.MeshStandardMaterial({
      color: palette.body,
      metalness: 0.72,
      roughness: 0.35,
      envMapIntensity: 1.1,
    })
  );
  tpMesh.position.set(0, deckOffsetY + baseH / 2 + 0.02, baseD * 0.25);
  group.add(tpMesh);

  // Thumb Notch at Front Lip
  const notchScoop = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.032, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x0a0c10 })
  );
  notchScoop.position.set(0, deckOffsetY + baseH / 2 - 0.005, baseD / 2 + 0.006);
  group.add(notchScoop);

  // Side Thunderbolt / MagSafe / HDMI Ports
  for (const side of [-1, 1]) {
    for (let p = 0; p < 3; p++) {
      const port = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.024, 0.095),
        new THREE.MeshBasicMaterial({ color: 0x050608 })
      );
      port.position.set(side * (baseW / 2 + 0.015), deckOffsetY, -baseD * 0.32 + p * 0.16);
      group.add(port);
    }
  }

  // 2. Hinged Display Lid Pivot
  const hingePivot = new THREE.Group();
  hingePivot.position.set(0, deckOffsetY + baseH / 2, -baseD / 2 + 0.03);
  // Rotate lid back from upright: 90° = vertical, 110° = tilted back 20°
  const openBackRad = ((lidOpenDeg - 90) * Math.PI) / 180;
  hingePivot.rotation.x = -openBackRad;

  // Hinge Cylinder Bar
  const hingeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, lidW * 0.78, 16),
    new THREE.MeshStandardMaterial({ color: 0x0b0d11, metalness: 0.4, roughness: 0.5 })
  );
  hingeBar.rotation.z = Math.PI / 2;
  hingePivot.add(hingeBar);

  // Extruded Lid Aluminum Shell
  const lidShape = createRoundedRectShape(lidW, lidH, 0.11);
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, {
    depth: lidThick,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 20,
  });
  lidGeo.translate(0, lidH / 2, -lidThick);
  const lidMesh = new THREE.Mesh(lidGeo, metalMat);
  hingePivot.add(lidMesh);

  // Front Black Glass Display Bezel
  const frontBezelGeo = new THREE.ShapeGeometry(createRoundedRectShape(lidW - 0.015, lidH - 0.015, 0.095), 20);
  frontBezelGeo.translate(0, lidH / 2, 0.014);
  const frontBezelMesh = new THREE.Mesh(frontBezelGeo, blackScreenBezelMat);
  hingePivot.add(frontBezelMesh);

  // Live Screen Plane
  const scrGeo = createNormalizedScreenGeometry(screenW, screenH, 0.045);
  const scrYOffset = bottomBezel + screenH / 2;
  const screenMesh = new THREE.Mesh(scrGeo, screenMat);
  screenMesh.position.set(0, scrYOffset, 0.016);
  hingePivot.add(screenMesh);

  if (glareMat) {
    const glareMesh = new THREE.Mesh(scrGeo, glareMat);
    glareMesh.position.set(0, scrYOffset, 0.018);
    hingePivot.add(glareMesh);
  }

  // MacBook Webcam Notch at Top Edge of Display
  const notchShape = createRoundedRectShape(0.32, 0.072, 0.022);
  const notchGeo = new THREE.ShapeGeometry(notchShape, 12);
  const notchMesh = new THREE.Mesh(notchGeo, new THREE.MeshBasicMaterial({ color: 0x050608 }));
  notchMesh.position.set(0, bottomBezel + screenH - 0.032, 0.02);
  hingePivot.add(notchMesh);

  // Back Lid Emblem Accent
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), rimMat);
  emblem.rotation.y = Math.PI;
  emblem.position.set(0, lidH * 0.52, -lidThick - 0.014);
  hingePivot.add(emblem);

  group.add(hingePivot);

  return { group, screenW, screenH, bottomY: deckOffsetY - baseH / 2 - 0.02 };
}

/** Builds realistic 3D iPad Pro mesh group */
function build3DIPad(
  finish: DeviceFinish,
  screenMat: THREE.Material,
  glareMat: THREE.Material | null,
  screenAspect: number
): { group: THREE.Group; screenW: number; screenH: number; bottomY: number } {
  const group = new THREE.Group();
  const palette = FINISH_COLORS[finish];

  const isLandscape = (screenAspect || 0.72) > 1.0;
  const screenW = isLandscape ? 2.85 : 2.15;
  const clampedAspect = isLandscape
    ? Math.max(1.15, Math.min(1.65, screenAspect))
    : Math.max(0.62, Math.min(0.95, screenAspect || 0.72));
  const screenH = screenW / clampedAspect;

  const bezel = 0.095;
  const bodyW = screenW + bezel * 2;
  const bodyH = screenH + bezel * 2;
  const bodyDepth = 0.115;
  const outerR = 0.16;
  const screenR = 0.095;

  const metalMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    metalness: palette.metalness,
    roughness: palette.roughness,
    envMapIntensity: 1.35,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: palette.rim,
    metalness: 0.92,
    roughness: 0.2,
    envMapIntensity: 1.4,
  });

  const darkGlassMat = new THREE.MeshStandardMaterial({
    color: 0x050608,
    metalness: 0.15,
    roughness: 0.12,
  });

  // Extruded Unibody Aluminum Frame
  const bodyShape = createRoundedRectShape(bodyW, bodyH, outerR);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 4,
    curveSegments: 22,
  });
  bodyGeo.translate(0, 0, -bodyDepth / 2);
  group.add(new THREE.Mesh(bodyGeo, metalMat));

  // Front Glass Bezel
  const bezelMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(bodyW - 0.015, bodyH - 0.015, outerR - 0.01), 22),
    darkGlassMat
  );
  bezelMesh.position.z = bodyDepth / 2 + 0.019;
  group.add(bezelMesh);

  // Screen Plane
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, screenR);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.z = bodyDepth / 2 + 0.021;
  group.add(screenMesh);

  if (glareMat) {
    const glareMesh = new THREE.Mesh(screenGeo, glareMat);
    glareMesh.position.z = bodyDepth / 2 + 0.023;
    group.add(glareMesh);
  }

  // Top Front Camera Dot
  const camDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.022, 16),
    new THREE.MeshStandardMaterial({ color: 0x142b52, metalness: 0.85, roughness: 0.1 })
  );
  camDot.position.set(0, bodyH / 2 - bezel / 2, bodyDepth / 2 + 0.022);
  group.add(camDot);

  // Magnetic Pencil Strip & Volume Buttons
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.72, 0.045),
    new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.8 })
  );
  strip.position.set(bodyW / 2 + 0.016, 0, 0);
  group.add(strip);

  for (const offsetY of [bodyH / 2 - 0.3, bodyH / 2 - 0.48]) {
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.04), rimMat);
    btn.position.set(bodyW / 2 + 0.016, offsetY, 0);
    group.add(btn);
  }

  // USB-C Port on Bottom Edge
  const port = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.055), new THREE.MeshBasicMaterial({ color: 0x050608 }));
  port.position.set(0, -bodyH / 2 - 0.015, 0);
  group.add(port);

  // Back Camera Bump
  const camBump = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.42, 0.42, 0.09), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01 }),
    metalMat
  );
  camBump.rotation.y = Math.PI;
  camBump.position.set(bodyW / 2 - 0.34, bodyH / 2 - 0.34, -bodyDepth / 2 - 0.02);
  group.add(camBump);

  return { group, screenW, screenH, bottomY: -bodyH / 2 - 0.02 };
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

    // Three-point studio lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(4.5, 6.5, 5.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    fillLight.position.set(-5.0, 2.5, 3.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.15);
    rimLight.position.set(0, 4.0, -5.5);
    scene.add(rimLight);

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
      built = build3DIPhone(deviceFinish, screenMat, glareMat, srcAspect);
    } else if (deviceType === "macbook") {
      built = build3DMacBook(deviceFinish, screenMat, glareMat, srcAspect, laptopLidAngle);
    } else {
      built = build3DIPad(deviceFinish, screenMat, glareMat, srcAspect);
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
  }, [deviceType, deviceFinish, showGlare, laptopLidAngle, sourceDimensions?.width, sourceDimensions?.height]);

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
