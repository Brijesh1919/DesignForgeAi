/**
 * DesignForge AI — Interactive 3D Device Mockup Generator
 *
 * 100% deterministic local math & pure vector rendering.
 * Wraps any 2D mobile or desktop frame into a realistic 3D angled device mockup:
 * - Device templates: iPhone (Mobile), MacBook (Laptop), iPad (Tablet)
 * - Controls: Pitch (X-tilt), Yaw (Y-angle), Elevation, Shadow Depth, Glare
 * - Applies affine transformation matrix (`relativeTransform`), realistic screen glare gradients,
 *   hardware bezel styling, and layered ambient contact drop shadows.
 */

import { loadFont } from "../utils/font-loader";

export interface MockupBackgroundConfig {
  mode: "transparent" | "solid" | "gradient" | "scene" | "image";
  solidColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  scenePreset?: "dark-desk" | "warm-wood" | "studio-sweep";
  imageDataUrl?: string | null;
}

export interface Mockup3DOptions {
  nodeId?: string;
  deviceType: "iphone" | "macbook" | "ipad";
  pitch: number; // degrees: -30 to 30
  yaw: number; // degrees: -45 to 45
  elevation: number; // px: 0 to 60
  shadowDepth: number; // %: 0 to 100
  showGlare?: boolean;
  background?: MockupBackgroundConfig;
}

export interface StudioMockupOptions {
  imageBytes: number[];
  deviceType: "iphone" | "macbook" | "ipad";
  sourceNodeId?: string;
  width?: number;
  height?: number;
  existingMockupId?: string;
  studioSettings?: Record<string, any>;
}

export interface Mockup3DResult {
  success: boolean;
  deviceType: string;
  mockupNodeId?: string;
  mockupNodeName?: string;
  componentId?: string;
  componentName?: string;
  width?: number;
  height?: number;
  details: string[];
  error?: string;
}

/**
 * Calculates a valid, non-singular 2D affine transformation matrix
 * that projects a 3D rotated planar frame (pitch on X, yaw on Y).
 */
export function calculateMockupTransform(
  pitchDeg: number,
  yawDeg: number
): { a: number; b: number; c: number; d: number } {
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const yawRad = (yawDeg * Math.PI) / 180;

  // Axonometric weak-perspective affine projection:
  // a = cos(yaw)
  // b = sin(yaw) * sin(pitch)
  // c = -sin(yaw) * 0.10 (perspective isometric compensation)
  // d = cos(pitch)
  const a = Math.cos(yawRad);
  const b = Math.sin(yawRad) * Math.sin(pitchRad);
  const c = -Math.sin(yawRad) * 0.1;
  const d = Math.cos(pitchRad);

  return { a, b, c, d };
}

export async function generateDeviceMockup(
  options: Mockup3DOptions
): Promise<Mockup3DResult> {
  const details: string[] = [];

  try {
    const deviceType = options.deviceType || "iphone";
    const pitch = Math.max(-30, Math.min(30, options.pitch ?? -10));
    const yaw = Math.max(-45, Math.min(45, options.yaw ?? -18));
    const elevation = Math.max(0, Math.min(60, options.elevation ?? 24));
    const shadowDepth = Math.max(0, Math.min(100, options.shadowDepth ?? 60));
    const showGlare = options.showGlare ?? true;

    // 1. Resolve Target Frame / Component from Canvas or create demo screen
    let createdFallback = false;
    let sourceNode = await resolveTargetNode(options.nodeId);
    if (!sourceNode) {
      sourceNode = await createFallbackScreen(deviceType);
      createdFallback = true;
      details.push(`Created sample ${deviceType.toUpperCase()} UI component on canvas`);
    }

    const rawParent = sourceNode.parent;
    const isDirectCanvasParent =
      rawParent && (rawParent.type === "PAGE" || rawParent.type === "SECTION");
    const parent: BaseNode & ChildrenMixin = isDirectCanvasParent
      ? (rawParent as any)
      : figma.currentPage;

    const anchorBaseX = isDirectCanvasParent
      ? sourceNode.x
      : sourceNode.absoluteTransform[0][2];
    const anchorBaseY = isDirectCanvasParent
      ? sourceNode.y
      : sourceNode.absoluteTransform[1][2];

    // 2. Ensure a flat editable Main Component exists on canvas so user edits auto-update the 3D mockup
    const { component: screenComponent, createdComponent } = await ensureScreenComponent(
      sourceNode,
      parent,
      anchorBaseX,
      anchorBaseY,
      createdFallback,
      details
    );

    // 3. Determine exact 1:1 adaptive device screen dimensions & proportional chassis scale
    let mockupGroup: FrameNode;
    const srcW = screenComponent.width || 1;
    const srcH = screenComponent.height || 1;
    const srcAspect = srcW / srcH;

    let screenWidth = 393;
    let screenHeight = 852;
    let hwScale = 1;

    if (deviceType === "iphone") {
      if (srcAspect >= 0.35 && srcAspect <= 0.75) {
        if (srcW >= 260 && srcW <= 650) {
          // Exact 1:1 pixel match — zero instance rescaling needed
          screenWidth = srcW;
          screenHeight = srcH;
        } else {
          screenWidth = 393;
          screenHeight = Math.round(393 / srcAspect);
        }
      } else {
        screenWidth = 393;
        screenHeight = 852;
      }
      hwScale = screenWidth / 393;
      mockupGroup = await buildIPhoneMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare);
    } else if (deviceType === "macbook") {
      if (srcAspect >= 1.1 && srcAspect <= 2.2) {
        if (srcW >= 780 && srcW <= 2400) {
          // Exact 1:1 pixel match — zero instance rescaling needed
          screenWidth = srcW;
          screenHeight = srcH;
        } else {
          screenWidth = 1040;
          screenHeight = Math.round(1040 / srcAspect);
        }
      } else if (srcW >= 780 && srcW <= 2400 && srcAspect >= 0.55 && srcAspect < 1.1) {
        // Tall desktop page: keep 1:1 width and clip cleanly to laptop display height from top
        screenWidth = srcW;
        screenHeight = Math.round(srcW / 1.45);
      } else {
        screenWidth = 1040;
        screenHeight = 650;
      }
      hwScale = screenWidth / 1040;
      mockupGroup = await buildMacBookMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare);
    } else {
      // iPad
      const isLandscape = srcAspect > 1.0;
      const refW = isLandscape ? 1100 : 820;
      if (srcAspect >= 0.5 && srcAspect <= 1.8) {
        if (srcW >= 580 && srcW <= 1650) {
          screenWidth = srcW;
          screenHeight = srcH;
        } else {
          screenWidth = refW;
          screenHeight = Math.round(refW / srcAspect);
        }
      } else {
        screenWidth = refW;
        screenHeight = isLandscape ? 780 : 1180;
      }
      hwScale = screenWidth / refW;
      mockupGroup = await buildIPadMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare);
    }

    // 4. Create Ambient Contact Drop Shadow System
    const shadowGroup = createMockupFloorShadows(
      mockupGroup.width,
      mockupGroup.height,
      pitch,
      yaw,
      elevation,
      shadowDepth
    );

    // 5. Master Wrap Frame (placed cleanly next to the editable Screen Component)
    const masterFrame = figma.createFrame();
    masterFrame.name = `3D Mockup — ${deviceType.toUpperCase()} (${sourceNode.name})`;
    const hasCustomBg = options.background && options.background.mode !== "transparent";
    masterFrame.clipsContent = Boolean(hasCustomBg);
    masterFrame.cornerRadius = hasCustomBg ? 28 : 0;
    applyBackgroundToFrame(masterFrame, options.background);

    const margin = Math.round(Math.max(140, mockupGroup.width * 0.14) + elevation);
    masterFrame.resize(mockupGroup.width + margin * 2, mockupGroup.height + margin * 2);

    if (createdComponent || createdFallback) {
      masterFrame.x = screenComponent.x + screenComponent.width + 80;
      masterFrame.y = screenComponent.y;
    } else {
      masterFrame.x = anchorBaseX + sourceNode.width + 80;
      masterFrame.y = anchorBaseY;
    }

    // Position shadows at base
    shadowGroup.x = margin;
    shadowGroup.y = margin + mockupGroup.height - Math.round(40 * hwScale) + elevation;
    masterFrame.appendChild(shadowGroup);

    // Position device with elevation offset
    mockupGroup.x = margin;
    mockupGroup.y = margin - elevation;

    // 6. Apply Affine 3D Matrix Projection to Device
    const matrix = calculateMockupTransform(pitch, yaw);
    const origX = mockupGroup.x;
    const origY = mockupGroup.y;

    // Apply relativeTransform: [[a, b, tx], [c, d, ty]]
    try {
      mockupGroup.relativeTransform = [
        [matrix.a, matrix.b, origX],
        [matrix.c, matrix.d, origY],
      ];
      details.push(
        `Applied 3D affine projection matrix (Pitch: ${pitch}°, Yaw: ${yaw}°, det: ${(
          matrix.a * matrix.d - matrix.b * matrix.c
        ).toFixed(3)})`
      );
    } catch (err: any) {
      console.warn("[3D Mockup] relativeTransform note:", err);
      mockupGroup.rotation = -yaw * 0.4;
    }

    masterFrame.appendChild(mockupGroup);
    parent.appendChild(masterFrame);

    figma.currentPage.selection = [masterFrame];
    figma.viewport.scrollAndZoomIntoView(
      createdComponent ? [screenComponent, masterFrame] : [masterFrame]
    );

    details.push(`Generated realistic vector ${deviceType.toUpperCase()} hardware chassis`);
    details.push(`Constructed layered soft contact shadows (Elevation: ${elevation}px, Shadow: ${shadowDepth}%)`);
    if (showGlare) details.push("Rendered diagonal specular screen glare highlight");

    return {
      success: true,
      deviceType,
      mockupNodeId: masterFrame.id,
      mockupNodeName: masterFrame.name,
      componentId: screenComponent.id,
      componentName: screenComponent.name,
      width: masterFrame.width,
      height: masterFrame.height,
      details,
    };
  } catch (error: any) {
    console.error("[3D Mockup] Error in generateDeviceMockup:", error);
    return {
      success: false,
      deviceType: options.deviceType || "iphone",
      details,
      error: error.message || String(error),
    };
  }
}

// ─── iPhone Mockup Builder ───────────────────────────────────

async function buildIPhoneMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean
): Promise<FrameNode> {
  const bezel = Math.max(10, Math.round(14 * hwScale));
  const chassisW = screenWidth + bezel * 2;
  const chassisH = screenHeight + bezel * 2;
  const cornerR = Math.round(52 * hwScale);
  const screenCornerR = Math.round(44 * hwScale);

  const device = figma.createFrame();
  device.name = "iPhone 16 Pro Chassis";
  device.resize(chassisW, chassisH);
  device.cornerRadius = cornerR;
  device.clipsContent = true;

  // Titanium unibody dark metal styling
  device.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.7, 0.7, 0],
        [-0.7, 0.7, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.18, g: 0.2, b: 0.24, a: 1 } },
        { position: 0.5, color: { r: 0.1, g: 0.11, b: 0.14, a: 1 } },
        { position: 1, color: { r: 0.06, g: 0.07, b: 0.09, a: 1 } },
      ],
    },
  ];

  // Metallic perimeter stroke
  device.strokes = [
    {
      type: "SOLID",
      color: { r: 0.38, g: 0.42, b: 0.48 },
      opacity: 0.65,
    },
  ];
  device.strokeWeight = Math.max(1.5, Math.round(2 * hwScale * 10) / 10);
  device.strokeAlign = "INSIDE";

  // Screen Container
  const screen = figma.createFrame();
  screen.name = "Screen Area";
  screen.resize(screenWidth, screenHeight);
  screen.x = bezel;
  screen.y = bezel;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  // Embed live Component Instance into screen
  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  // Dynamic Island
  const islandW = Math.round(126 * hwScale);
  const islandH = Math.round(36 * hwScale);
  const dynamicIsland = figma.createFrame();
  dynamicIsland.name = "Dynamic Island";
  dynamicIsland.resize(islandW, islandH);
  dynamicIsland.cornerRadius = Math.round(18 * hwScale);
  dynamicIsland.x = Math.round((screenWidth - islandW) / 2);
  dynamicIsland.y = Math.round(12 * hwScale);
  dynamicIsland.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  // Camera lens dot
  const lensSize = Math.round(12 * hwScale);
  const lens = figma.createEllipse();
  lens.name = "Camera Lens";
  lens.resize(lensSize, lensSize);
  lens.x = Math.round(98 * hwScale);
  lens.y = Math.round((islandH - lensSize) / 2);
  lens.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.12, b: 0.22 } }];
  lens.strokes = [{ type: "SOLID", color: { r: 0.15, g: 0.25, b: 0.4 }, opacity: 0.6 }];
  lens.strokeWeight = 1;
  dynamicIsland.appendChild(lens);

  screen.appendChild(dynamicIsland);

  // Glare Reflection Overlay
  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, screenCornerR);
    screen.appendChild(glare);
  }

  device.appendChild(screen);
  return device;
}

// ─── MacBook Mockup Builder ──────────────────────────────────

async function buildMacBookMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean
): Promise<FrameNode> {
  const topBezel = Math.round(20 * hwScale);
  const sideBezel = Math.round(16 * hwScale);
  const bottomBezel = Math.round(28 * hwScale);
  const lidW = screenWidth + sideBezel * 2;
  const lidH = screenHeight + topBezel + bottomBezel;
  const baseH = Math.round(90 * hwScale);
  const totalH = lidH + baseH;
  const screenCornerR = Math.round(8 * hwScale);

  const device = figma.createFrame();
  device.name = "MacBook Pro Chassis";
  device.resize(lidW, totalH);
  device.clipsContent = false;
  device.fills = []; // transparent wrapper

  // 1. Display Lid Frame
  const lid = figma.createFrame();
  lid.name = "Display Lid";
  lid.resize(lidW, lidH);
  lid.cornerRadius = Math.round(18 * hwScale);
  lid.clipsContent = true;

  // Space gray anodized aluminum
  lid.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [1, 0, 0],
        [0, 1, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.15, g: 0.16, b: 0.18, a: 1 } },
        { position: 1, color: { r: 0.08, g: 0.09, b: 0.11, a: 1 } },
      ],
    },
  ];

  lid.strokes = [
    {
      type: "SOLID",
      color: { r: 0.35, g: 0.38, b: 0.44 },
      opacity: 0.5,
    },
  ];
  lid.strokeWeight = Math.max(1.5, Math.round(1.5 * hwScale * 10) / 10);

  // Display Screen
  const screen = figma.createFrame();
  screen.name = "Display Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = sideBezel;
  screen.y = topBezel;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  // Webcam Notch
  const notchW = Math.round(140 * hwScale);
  const notchH = Math.round(24 * hwScale);
  const notch = figma.createFrame();
  notch.name = "Webcam Notch";
  notch.resize(notchW, notchH);
  notch.cornerRadius = Math.round(6 * hwScale);
  notch.x = Math.round((screenWidth - notchW) / 2);
  notch.y = 0;
  notch.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  const camSize = Math.round(8 * hwScale);
  const camDot = figma.createEllipse();
  camDot.resize(camSize, camSize);
  camDot.x = Math.round((notchW - camSize) / 2);
  camDot.y = Math.round((notchH - camSize) / 2);
  camDot.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.14, b: 0.25 } }];
  notch.appendChild(camDot);
  screen.appendChild(notch);

  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, screenCornerR);
    screen.appendChild(glare);
  }

  lid.appendChild(screen);

  // Debossed MacBook Pro branding on chin
  try {
    const font = await loadFont("Inter", "Regular");
    const logoText = figma.createText();
    logoText.fontName = font;
    logoText.characters = "MacBook Pro";
    logoText.fontSize = Math.max(8, Math.round(9 * hwScale));
    logoText.fills = [{ type: "SOLID", color: { r: 0.32, g: 0.35, b: 0.4 } }];
    logoText.x = Math.round((lidW - logoText.width) / 2);
    logoText.y = lidH - Math.round(18 * hwScale);
    lid.appendChild(logoText);
  } catch { }

  device.appendChild(lid);

  // 2. Keyboard Base Deck Frame
  const baseDeck = figma.createFrame();
  baseDeck.name = "Base Deck";
  const deckExtra = Math.round(36 * hwScale);
  const deckW = lidW + deckExtra;
  baseDeck.resize(deckW, baseH);
  baseDeck.x = -Math.round(deckExtra / 2);
  baseDeck.y = lidH - Math.round(8 * hwScale);
  baseDeck.cornerRadius = Math.round(10 * hwScale);
  baseDeck.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0, 1, 0],
        [-1, 0, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.18, g: 0.19, b: 0.22, a: 1 } },
        { position: 1, color: { r: 0.12, g: 0.13, b: 0.15, a: 1 } },
      ],
    },
  ];

  baseDeck.strokes = [
    {
      type: "SOLID",
      color: { r: 0.35, g: 0.38, b: 0.42 },
      opacity: 0.4,
    },
  ];
  baseDeck.strokeWeight = 1;

  // Trackpad indentation
  const tpW = Math.round(220 * hwScale);
  const tpH = Math.round(54 * hwScale);
  const trackpad = figma.createRectangle();
  trackpad.name = "Force Touch Trackpad";
  trackpad.resize(tpW, tpH);
  trackpad.x = Math.round((deckW - tpW) / 2);
  trackpad.y = Math.round(16 * hwScale);
  trackpad.cornerRadius = Math.round(6 * hwScale);
  trackpad.fills = [{ type: "SOLID", color: { r: 0.16, g: 0.17, b: 0.19 } }];
  trackpad.strokes = [{ type: "SOLID", color: { r: 0.25, g: 0.28, b: 0.32 }, opacity: 0.5 }];
  trackpad.strokeWeight = 1;
  baseDeck.appendChild(trackpad);

  // Front thumb notch opener
  const tnW = Math.round(80 * hwScale);
  const tnH = Math.max(4, Math.round(5 * hwScale));
  const thumbNotch = figma.createRectangle();
  thumbNotch.name = "Thumb Notch";
  thumbNotch.resize(tnW, tnH);
  thumbNotch.x = Math.round((deckW - tnW) / 2);
  thumbNotch.y = baseH - tnH;
  thumbNotch.cornerRadius = 2;
  thumbNotch.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.11 } }];
  baseDeck.appendChild(thumbNotch);

  device.appendChild(baseDeck);

  return device;
}

// ─── iPad Mockup Builder ─────────────────────────────────────

async function buildIPadMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean
): Promise<FrameNode> {
  const bezel = Math.max(16, Math.round(22 * hwScale));
  const chassisW = screenWidth + bezel * 2;
  const chassisH = screenHeight + bezel * 2;
  const cornerR = Math.round(36 * hwScale);
  const screenCornerR = Math.round(24 * hwScale);

  const device = figma.createFrame();
  device.name = "iPad Pro Chassis";
  device.resize(chassisW, chassisH);
  device.cornerRadius = cornerR;
  device.clipsContent = true;

  // Space Gray unibody
  device.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.8, 0.6, 0],
        [-0.6, 0.8, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.16, g: 0.17, b: 0.2, a: 1 } },
        { position: 1, color: { r: 0.07, g: 0.08, b: 0.1, a: 1 } },
      ],
    },
  ];

  device.strokes = [
    {
      type: "SOLID",
      color: { r: 0.35, g: 0.38, b: 0.44 },
      opacity: 0.6,
    },
  ];
  device.strokeWeight = Math.max(1.5, Math.round(1.5 * hwScale * 10) / 10);

  // Screen Container
  const screen = figma.createFrame();
  screen.name = "Liquid Retina Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = bezel;
  screen.y = bezel;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  // Front camera pinhole on top bezel
  const camSize = Math.round(8 * hwScale);
  const camDot = figma.createEllipse();
  camDot.name = "Front Camera";
  camDot.resize(camSize, camSize);
  camDot.x = Math.round(chassisW / 2 - camSize / 2);
  camDot.y = Math.round(bezel / 2 - camSize / 2);
  camDot.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.08, b: 0.14 } }];
  camDot.strokes = [{ type: "SOLID", color: { r: 0.2, g: 0.25, b: 0.35 }, opacity: 0.5 }];
  camDot.strokeWeight = 1;
  device.appendChild(camDot);

  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, screenCornerR);
    screen.appendChild(glare);
  }

  device.appendChild(screen);
  return device;
}

// ─── Screen Glare Generator ──────────────────────────────────

function createGlareSheen(w: number, h: number, cornerR: number): RectangleNode {
  const glare = figma.createRectangle();
  glare.name = "3D Specular Glare";
  glare.resize(w, h);
  glare.cornerRadius = cornerR;
  glare.locked = true;

  // Diagonal studio light reflection gradient
  glare.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.8, 0.6, 0],
        [-0.6, 0.8, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 1, g: 1, b: 1, a: 0.22 } },
        { position: 0.35, color: { r: 1, g: 1, b: 1, a: 0.06 } },
        { position: 0.7, color: { r: 1, g: 1, b: 1, a: 0 } },
      ],
    },
  ];

  return glare;
}

// ─── Contact Drop Shadow Generator ───────────────────────────

function createMockupFloorShadows(
  w: number,
  h: number,
  pitch: number,
  yaw: number,
  elevation: number,
  shadowDepth: number
): FrameNode {
  const container = figma.createFrame();
  container.name = "Ambient Floor Shadows";
  container.resize(w, 80);
  container.fills = [];
  container.clipsContent = false;

  const alphaFactor = (shadowDepth / 100);
  const yawFactor = Math.sin((yaw * Math.PI) / 180);

  // 1. Occlusion Shadow (tight, crisp, ground contact)
  const occlusion = figma.createEllipse();
  occlusion.name = "Contact Occlusion";
  const occW = w * 0.82;
  const occH = 18 + elevation * 0.3;
  occlusion.resize(occW, occH);
  occlusion.x = (w - occW) / 2 - yawFactor * 15;
  occlusion.y = 0;
  occlusion.fills = [{ type: "SOLID", color: { r: 0.02, g: 0.03, b: 0.06 } }];
  occlusion.opacity = 0.55 * alphaFactor;
  occlusion.effects = [
    {
      type: "LAYER_BLUR",
      radius: 12 + elevation * 0.25,
      visible: true,
    },
  ];
  container.appendChild(occlusion);

  // 2. Diffuse Ambient Shadow (broad, soft, floating floor presence)
  const ambient = figma.createEllipse();
  ambient.name = "Diffuse Ambient";
  const ambW = w * 1.15;
  const ambH = 46 + elevation * 0.9;
  ambient.resize(ambW, ambH);
  ambient.x = (w - ambW) / 2 - yawFactor * (30 + elevation * 0.6);
  ambient.y = 8 + elevation * 0.4;
  ambient.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.18 } }];
  ambient.opacity = 0.4 * alphaFactor;
  ambient.effects = [
    {
      type: "LAYER_BLUR",
      radius: 36 + elevation * 1.1,
      visible: true,
    },
  ];
  container.appendChild(ambient);

  return container;
}

// ─── Component & Content Helpers ─────────────────────────────

async function ensureScreenComponent(
  sourceNode: FrameNode | ComponentNode | InstanceNode,
  parent: BaseNode & ChildrenMixin,
  anchorBaseX: number,
  anchorBaseY: number,
  createdFallback: boolean,
  details: string[]
): Promise<{ component: ComponentNode; createdComponent: boolean }> {
  // If user already selected a Main Component, link directly so editing it auto-updates mockups
  if (sourceNode.type === "COMPONENT") {
    details.push(`Linked live screen instance to Component "${sourceNode.name}" — edits auto-sync to 3D mockup`);
    return { component: sourceNode, createdComponent: false };
  }

  let workingFrame: FrameNode;

  if (sourceNode.type === "INSTANCE") {
    const clonedInstance = sourceNode.clone();
    parent.appendChild(clonedInstance);
    workingFrame = clonedInstance.detachInstance();
  } else if (createdFallback) {
    workingFrame = sourceNode;
  } else {
    workingFrame = sourceNode.clone();
    parent.appendChild(workingFrame);
  }

  let component: ComponentNode;
  if (typeof (figma as any).createComponentFromNode === "function") {
    try {
      component = (figma as any).createComponentFromNode(workingFrame) as ComponentNode;
    } catch (err) {
      console.warn("[3D Mockup] createComponentFromNode fallback:", err);
      component = convertFrameToComponentFallback(workingFrame, parent);
    }
  } else {
    component = convertFrameToComponentFallback(workingFrame, parent);
  }

  component.name = createdFallback
    ? `❖ ${sourceNode.name}`
    : `❖ ${sourceNode.name} (Mockup Screen)`;

  if (!createdFallback) {
    component.x = anchorBaseX + sourceNode.width + 80;
    component.y = anchorBaseY;
  }

  details.push(
    `Generated editable Component "${component.name}" — edit this flat component to auto-update the 3D mockup`
  );
  return { component, createdComponent: true };
}

function convertFrameToComponentFallback(
  frame: FrameNode,
  parent: BaseNode & ChildrenMixin
): ComponentNode {
  const comp = figma.createComponent();
  comp.name = frame.name;
  comp.resize(Math.max(1, frame.width), Math.max(1, frame.height));
  comp.x = frame.x;
  comp.y = frame.y;

  try {
    comp.fills = frame.fills;
    comp.strokes = frame.strokes;
    comp.strokeWeight = frame.strokeWeight;
    comp.strokeAlign = frame.strokeAlign;
    comp.effects = frame.effects;
    comp.clipsContent = frame.clipsContent;
    if (typeof frame.cornerRadius === "number") {
      comp.cornerRadius = frame.cornerRadius;
    }
    if (frame.layoutMode !== "NONE") {
      comp.layoutMode = frame.layoutMode;
      comp.primaryAxisSizingMode = frame.primaryAxisSizingMode;
      comp.counterAxisSizingMode = frame.counterAxisSizingMode;
      comp.primaryAxisAlignItems = frame.primaryAxisAlignItems;
      comp.counterAxisAlignItems = frame.counterAxisAlignItems;
      comp.paddingTop = frame.paddingTop;
      comp.paddingRight = frame.paddingRight;
      comp.paddingBottom = frame.paddingBottom;
      comp.paddingLeft = frame.paddingLeft;
      comp.itemSpacing = frame.itemSpacing;
    }
  } catch {}

  for (const child of [...frame.children]) {
    comp.appendChild(child);
  }

  parent.appendChild(comp);
  frame.remove();
  return comp;
}

function embedSourceContent(
  screenComponent: ComponentNode,
  screenContainer: FrameNode,
  targetW: number,
  targetH: number
) {
  const instance = screenComponent.createInstance();
  instance.name = `${screenComponent.name} (Live Screen)`;

  const compW = instance.width || targetW;
  const compH = instance.height || targetH;

  // Match UI preview behavior (objectFit: cover, top center); when aspect matches, scale === 1 (zero rescale!)
  const scale = Math.max(targetW / compW, targetH / compH);
  if (Math.abs(scale - 1) > 0.01) {
    instance.rescale(scale);
  }

  instance.x = Math.round((targetW - instance.width) / 2);
  instance.y = 0;

  screenContainer.appendChild(instance);
}

async function resolveTargetNode(
  nodeId?: string
): Promise<FrameNode | ComponentNode | InstanceNode | null> {
  if (nodeId) {
    const node = await figma.getNodeByIdAsync(nodeId);
    if (node && (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE")) {
      return node as any;
    }
  }

  const selection = figma.currentPage.selection;
  const first = selection[0];
  if (first) {
    if (first.type === "FRAME" || first.type === "COMPONENT" || first.type === "INSTANCE") {
      return first as any;
    }
    let curr: any = first.parent;
    while (curr && curr.type !== "PAGE") {
      if (curr.type === "FRAME" || curr.type === "COMPONENT" || curr.type === "INSTANCE") {
        return curr;
      }
      curr = curr.parent;
    }
  }

  return null;
}

async function createFallbackScreen(deviceType: "iphone" | "macbook" | "ipad"): Promise<FrameNode> {
  const isMobile = deviceType === "iphone";
  const isTablet = deviceType === "ipad";
  const w = isMobile ? 393 : isTablet ? 820 : 1040;
  const h = isMobile ? 852 : isTablet ? 1180 : 650;

  const frame = figma.createFrame();
  frame.name = isMobile ? "Mobile App Dashboard" : "Desktop Analytics Dashboard";
  frame.resize(w, h);
  frame.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.8, 0.6, 0],
        [-0.6, 0.8, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.07, g: 0.1, b: 0.17, a: 1 } },
        { position: 1, color: { r: 0.03, g: 0.04, b: 0.08, a: 1 } },
      ],
    },
  ];

  try {
    const fontBold = await loadFont("Inter", "Bold");
    const fontRegular = await loadFont("Inter", "Regular");

    // Top Header
    const title = figma.createText();
    title.fontName = fontBold;
    title.characters = isMobile ? "Finance Hub" : "Enterprise Insights Dashboard";
    title.fontSize = isMobile ? 22 : 28;
    title.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    title.x = 28;
    title.y = isMobile ? 70 : 44;
    frame.appendChild(title);

    // Hero Metric Card
    const heroCard = figma.createFrame();
    heroCard.name = "Metric Card";
    heroCard.resize(w - 56, isMobile ? 180 : 220);
    heroCard.x = 28;
    heroCard.y = title.y + (isMobile ? 48 : 56);
    heroCard.cornerRadius = 20;
    heroCard.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [1, 0.4, 0],
          [-0.4, 1, 0],
        ],
        gradientStops: [
          { position: 0, color: { r: 0.2, g: 0.45, b: 1, a: 1 } },
          { position: 1, color: { r: 0.12, g: 0.28, b: 0.75, a: 1 } },
        ],
      },
    ];

    const cardLabel = figma.createText();
    cardLabel.fontName = fontRegular;
    cardLabel.characters = "TOTAL REVENUE";
    cardLabel.fontSize = 11;
    cardLabel.fills = [{ type: "SOLID", color: { r: 0.85, g: 0.92, b: 1 } }];
    cardLabel.x = 24;
    cardLabel.y = 24;
    heroCard.appendChild(cardLabel);

    const cardVal = figma.createText();
    cardVal.fontName = fontBold;
    cardVal.characters = "$284,950.00";
    cardVal.fontSize = isMobile ? 28 : 36;
    cardVal.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    cardVal.x = 24;
    cardVal.y = 48;
    heroCard.appendChild(cardVal);

    frame.appendChild(heroCard);
  } catch (err) {
    console.warn("[createFallbackScreen] Font note:", err);
  }

  figma.currentPage.appendChild(frame);
  return frame;
}

// ─── WebGL 3D Studio Placement & Background Helpers ──────────

export async function placeStudio3DMockup(
  options: StudioMockupOptions
): Promise<Mockup3DResult> {
  const details: string[] = [];
  try {
    const deviceType = options.deviceType || "iphone";
    const bytes = new Uint8Array(options.imageBytes);
    const image = figma.createImage(bytes);

    let frame: FrameNode | null = null;
    if (options.existingMockupId) {
      const existing = await figma.getNodeByIdAsync(options.existingMockupId);
      if (existing && existing.type === "FRAME") {
        frame = existing;
      }
    }

    const sourceNode = await resolveTargetNode(options.sourceNodeId);
    const sourceName = sourceNode ? sourceNode.name : "Design";

    const frameW = options.width || 1000;
    const frameH = options.height || 750;
    const bgMode = options.studioSettings?.background?.mode || "transparent";

    if (!frame) {
      frame = figma.createFrame();
      frame.name = `3D Studio Mockup — ${deviceType.toUpperCase()} (${sourceName})`;
      frame.resize(frameW, frameH);
      frame.clipsContent = true;

      if (sourceNode) {
        const rawParent = sourceNode.parent;
        const isDirect = rawParent && (rawParent.type === "PAGE" || rawParent.type === "SECTION");
        const parent: BaseNode & ChildrenMixin = isDirect ? (rawParent as any) : figma.currentPage;
        const baseX = isDirect ? sourceNode.x : sourceNode.absoluteTransform[0][2];
        const baseY = isDirect ? sourceNode.y : sourceNode.absoluteTransform[1][2];
        frame.x = baseX + sourceNode.width + 100;
        frame.y = baseY;
        parent.appendChild(frame);
      } else {
        figma.currentPage.appendChild(frame);
      }
      details.push(`Placed true 3D WebGL ${deviceType.toUpperCase()} Studio render on canvas`);
    } else {
      details.push(`Synced updated screen texture into existing 3D Studio Mockup`);
    }

    frame.cornerRadius = bgMode === "transparent" ? 0 : 24;
    frame.fills = [
      {
        type: "IMAGE",
        scaleMode: "FILL",
        imageHash: image.hash,
      },
    ];

    try {
      frame.setPluginData(
        "designforge_3d_studio",
        JSON.stringify({
          sourceNodeId: sourceNode?.id || options.sourceNodeId || null,
          deviceType,
          studioSettings: options.studioSettings || {},
          updatedAt: Date.now(),
        })
      );
    } catch {}

    figma.currentPage.selection = [frame];
    figma.viewport.scrollAndZoomIntoView([frame]);

    if (sourceNode) {
      details.push(`Linked screen source "${sourceNode.name}" (select mockup & click Sync Screen after edits)`);
    }

    return {
      success: true,
      deviceType,
      mockupNodeId: frame.id,
      mockupNodeName: frame.name,
      componentId: sourceNode?.id,
      componentName: sourceNode?.name,
      width: frame.width,
      height: frame.height,
      details,
    };
  } catch (error: any) {
    console.error("[3D Studio] Error placing mockup:", error);
    return {
      success: false,
      deviceType: options.deviceType || "iphone",
      details,
      error: error.message || String(error),
    };
  }
}

function applyBackgroundToFrame(frame: FrameNode, background?: MockupBackgroundConfig) {
  if (!background || background.mode === "transparent") {
    frame.fills = [];
    return;
  }

  if (background.mode === "solid") {
    frame.fills = [{ type: "SOLID", color: hexToRgb(background.solidColor || "#0F172A") }];
    return;
  }

  if (background.mode === "gradient" || background.mode === "scene") {
    let startHex = background.gradientStart || "#1E1B4B";
    let endHex = background.gradientEnd || "#0F172A";
    let angleDeg = background.gradientAngle ?? 135;

    if (background.mode === "scene") {
      if (background.scenePreset === "warm-wood") {
        startHex = "#4A3423";
        endHex = "#24170F";
        angleDeg = 180;
      } else if (background.scenePreset === "studio-sweep") {
        startHex = "#F1F5F9";
        endHex = "#CBD5E1";
        angleDeg = 180;
      } else {
        startHex = "#1E222B";
        endHex = "#090B10";
        angleDeg = 180;
      }
    }

    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    frame.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [cos, sin, 0.5 - cos * 0.5 - sin * 0.5],
          [-sin, cos, 0.5 + sin * 0.5 - cos * 0.5],
        ],
        gradientStops: [
          { position: 0, color: { ...hexToRgb(startHex), a: 1 } },
          { position: 1, color: { ...hexToRgb(endHex), a: 1 } },
        ],
      },
    ];
    return;
  }

  if (background.mode === "image" && background.imageDataUrl) {
    try {
      const bytes = decodeDataUrlToBytes(background.imageDataUrl);
      if (bytes) {
        const img = figma.createImage(bytes);
        frame.fills = [{ type: "IMAGE", scaleMode: "FILL", imageHash: img.hash }];
        return;
      }
    } catch (err) {
      console.warn("[applyBackgroundToFrame] Failed to decode image background:", err);
    }
    frame.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.08, b: 0.12 } }];
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0.06, g: 0.09, b: 0.16 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (typeof (figma as any).base64Decode === "function") {
    return (figma as any).base64Decode(base64);
  }
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const enc1 = chars.indexOf(clean[i] || "=");
    const enc2 = chars.indexOf(clean[i + 1] || "=");
    const enc3 = chars.indexOf(clean[i + 2] || "=");
    const enc4 = chars.indexOf(clean[i + 3] || "=");
    const chr1 = (enc1 << 2) | (enc2 >> 4);
    const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
    const chr3 = ((enc3 & 3) << 6) | enc4;
    bytes.push(chr1);
    if (enc3 !== 64 && enc3 !== -1) bytes.push(chr2);
    if (enc4 !== 64 && enc4 !== -1) bytes.push(chr3);
  }
  return new Uint8Array(bytes);
}
