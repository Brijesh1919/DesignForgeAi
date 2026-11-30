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

export interface Mockup3DOptions {
  nodeId?: string;
  deviceType: "iphone" | "macbook" | "ipad";
  pitch: number; // degrees: -30 to 30
  yaw: number; // degrees: -45 to 45
  elevation: number; // px: 0 to 60
  shadowDepth: number; // %: 0 to 100
  showGlare?: boolean;
}

export interface Mockup3DResult {
  success: boolean;
  deviceType: string;
  mockupNodeId?: string;
  mockupNodeName?: string;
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

    // 1. Resolve Target Frame from Canvas or create demo screen
    let sourceNode = await resolveTargetNode(options.nodeId);
    if (!sourceNode) {
      sourceNode = await createFallbackScreen(deviceType);
      details.push(`Created sample ${deviceType.toUpperCase()} UI screen on canvas`);
    }

    const parent = sourceNode.parent || figma.currentPage;

    // 2. Build Device Hardware Shell & Screen Container
    let mockupGroup: FrameNode;
    const srcW = sourceNode.width || 1;
    const srcH = sourceNode.height || 1;
    const srcAspect = srcW / srcH;

    let screenWidth = 393;
    let screenHeight = 852;

    if (deviceType === "iphone") {
      screenWidth = 393;
      // Adapt height to match user's mobile frame aspect ratio so all buttons/navigation fit
      if (srcAspect > 0.35 && srcAspect < 0.75) {
        screenHeight = Math.round(screenWidth / srcAspect);
      } else {
        screenHeight = 852;
      }
      mockupGroup = await buildIPhoneMockup(sourceNode, screenWidth, screenHeight, showGlare);
    } else if (deviceType === "macbook") {
      screenWidth = 1040;
      // Adapt height to match user's desktop frame aspect ratio (e.g. 1440x1024 or 1440x900)
      if (srcAspect > 1.1 && srcAspect < 2.2) {
        screenHeight = Math.round(screenWidth / srcAspect);
      } else {
        screenHeight = 650;
      }
      mockupGroup = await buildMacBookMockup(sourceNode, screenWidth, screenHeight, showGlare);
    } else {
      // iPad
      const isLandscape = srcAspect > 1.0;
      if (isLandscape) {
        screenWidth = 1100;
        screenHeight = Math.round(screenWidth / srcAspect);
        screenHeight = Math.max(700, Math.min(880, screenHeight));
      } else {
        screenWidth = 820;
        if (srcAspect > 0.5 && srcAspect < 1.0) {
          screenHeight = Math.round(screenWidth / srcAspect);
        } else {
          screenHeight = 1180;
        }
      }
      mockupGroup = await buildIPadMockup(sourceNode, screenWidth, screenHeight, showGlare);
    }

    // 3. Create Ambient Contact Drop Shadow System
    const shadowGroup = createMockupFloorShadows(
      mockupGroup.width,
      mockupGroup.height,
      pitch,
      yaw,
      elevation,
      shadowDepth
    );

    // 4. Master Wrap Frame
    const masterFrame = figma.createFrame();
    masterFrame.name = `3D Mockup — ${deviceType.toUpperCase()} (${sourceNode.name})`;
    masterFrame.clipsContent = false;
    masterFrame.fills = []; // transparent container

    const margin = 140 + elevation;
    masterFrame.resize(mockupGroup.width + margin * 2, mockupGroup.height + margin * 2);
    masterFrame.x = sourceNode.x + sourceNode.width + 100;
    masterFrame.y = sourceNode.y;

    // Position shadows at base
    shadowGroup.x = margin;
    shadowGroup.y = margin + mockupGroup.height - 40 + elevation;
    masterFrame.appendChild(shadowGroup);

    // Position device with elevation offset
    mockupGroup.x = margin;
    mockupGroup.y = margin - elevation;

    // 5. Apply Affine 3D Matrix Projection to Device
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
      // Fallback: apply rotation degrees
      mockupGroup.rotation = -yaw * 0.4;
    }

    masterFrame.appendChild(mockupGroup);
    parent.appendChild(masterFrame);

    figma.currentPage.selection = [masterFrame];
    figma.viewport.scrollAndZoomIntoView([masterFrame]);

    details.push(`Generated realistic vector ${deviceType.toUpperCase()} hardware chassis`);
    details.push(`Constructed layered soft contact shadows (Elevation: ${elevation}px, Shadow: ${shadowDepth}%)`);
    if (showGlare) details.push("Rendered diagonal specular screen glare highlight");

    return {
      success: true,
      deviceType,
      mockupNodeId: masterFrame.id,
      mockupNodeName: masterFrame.name,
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
  sourceNode: FrameNode | ComponentNode,
  screenWidth: number,
  screenHeight: number,
  showGlare: boolean
): Promise<FrameNode> {
  const bezel = 14;
  const chassisW = screenWidth + bezel * 2;
  const chassisH = screenHeight + bezel * 2;
  const cornerR = 52;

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
  device.strokeWeight = 2;
  device.strokeAlign = "INSIDE";

  // Screen Container
  const screen = figma.createFrame();
  screen.name = "Screen Area";
  screen.resize(screenWidth, screenHeight);
  screen.x = bezel;
  screen.y = bezel;
  screen.cornerRadius = 44;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  // Clone source content into screen
  await embedSourceContent(sourceNode, screen, screenWidth, screenHeight);

  // Dynamic Island
  const dynamicIsland = figma.createFrame();
  dynamicIsland.name = "Dynamic Island";
  dynamicIsland.resize(126, 36);
  dynamicIsland.cornerRadius = 18;
  dynamicIsland.x = (screenWidth - 126) / 2;
  dynamicIsland.y = 12;
  dynamicIsland.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  // Camera lens dot
  const lens = figma.createEllipse();
  lens.name = "Camera Lens";
  lens.resize(12, 12);
  lens.x = 98;
  lens.y = 12;
  lens.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.12, b: 0.22 } }];
  lens.strokes = [{ type: "SOLID", color: { r: 0.15, g: 0.25, b: 0.4 }, opacity: 0.6 }];
  lens.strokeWeight = 1;
  dynamicIsland.appendChild(lens);

  screen.appendChild(dynamicIsland);

  // Glare Reflection Overlay
  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, 44);
    screen.appendChild(glare);
  }

  device.appendChild(screen);
  return device;
}

// ─── MacBook Mockup Builder ──────────────────────────────────

async function buildMacBookMockup(
  sourceNode: FrameNode | ComponentNode,
  screenWidth: number,
  screenHeight: number,
  showGlare: boolean
): Promise<FrameNode> {
  const topBezel = 20;
  const sideBezel = 16;
  const bottomBezel = 28;
  const lidW = screenWidth + sideBezel * 2;
  const lidH = screenHeight + topBezel + bottomBezel;
  const baseH = 90;
  const totalH = lidH + baseH;

  const device = figma.createFrame();
  device.name = "MacBook Pro Chassis";
  device.resize(lidW, totalH);
  device.clipsContent = false;
  device.fills = []; // transparent wrapper

  // 1. Display Lid Frame
  const lid = figma.createFrame();
  lid.name = "Display Lid";
  lid.resize(lidW, lidH);
  lid.cornerRadius = 18;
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
  lid.strokeWeight = 1.5;

  // Display Screen
  const screen = figma.createFrame();
  screen.name = "Display Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = sideBezel;
  screen.y = topBezel;
  screen.cornerRadius = 8;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  await embedSourceContent(sourceNode, screen, screenWidth, screenHeight);

  // Webcam Notch
  const notch = figma.createFrame();
  notch.name = "Webcam Notch";
  notch.resize(140, 24);
  notch.cornerRadius = 6;
  notch.x = (screenWidth - 140) / 2;
  notch.y = 0;
  notch.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  const camDot = figma.createEllipse();
  camDot.resize(8, 8);
  camDot.x = 66;
  camDot.y = 8;
  camDot.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.14, b: 0.25 } }];
  notch.appendChild(camDot);
  screen.appendChild(notch);

  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, 8);
    screen.appendChild(glare);
  }

  lid.appendChild(screen);

  // Debossed MacBook Pro branding on chin
  try {
    const font = await loadFont("Inter", "Regular");
    const logoText = figma.createText();
    logoText.fontName = font;
    logoText.characters = "MacBook Pro";
    logoText.fontSize = 9;
    logoText.fills = [{ type: "SOLID", color: { r: 0.32, g: 0.35, b: 0.4 } }];
    logoText.x = (lidW - 60) / 2;
    logoText.y = lidH - 18;
    lid.appendChild(logoText);
  } catch { }

  device.appendChild(lid);

  // 2. Keyboard Base Deck Frame
  const baseDeck = figma.createFrame();
  baseDeck.name = "Base Deck";
  const deckW = lidW + 36;
  baseDeck.resize(deckW, baseH);
  baseDeck.x = -18;
  baseDeck.y = lidH - 8;
  baseDeck.cornerRadius = 10;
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
  const trackpad = figma.createRectangle();
  trackpad.name = "Force Touch Trackpad";
  trackpad.resize(220, 54);
  trackpad.x = (deckW - 220) / 2;
  trackpad.y = 16;
  trackpad.cornerRadius = 6;
  trackpad.fills = [{ type: "SOLID", color: { r: 0.16, g: 0.17, b: 0.19 } }];
  trackpad.strokes = [{ type: "SOLID", color: { r: 0.25, g: 0.28, b: 0.32 }, opacity: 0.5 }];
  trackpad.strokeWeight = 1;
  baseDeck.appendChild(trackpad);

  // Front thumb notch opener
  const thumbNotch = figma.createRectangle();
  thumbNotch.name = "Thumb Notch";
  thumbNotch.resize(80, 5);
  thumbNotch.x = (deckW - 80) / 2;
  thumbNotch.y = baseH - 5;
  thumbNotch.cornerRadius = 2;
  thumbNotch.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.11 } }];
  baseDeck.appendChild(thumbNotch);

  device.appendChild(baseDeck);

  return device;
}

// ─── iPad Mockup Builder ─────────────────────────────────────

async function buildIPadMockup(
  sourceNode: FrameNode | ComponentNode,
  screenWidth: number,
  screenHeight: number,
  showGlare: boolean
): Promise<FrameNode> {
  const bezel = 22;
  const chassisW = screenWidth + bezel * 2;
  const chassisH = screenHeight + bezel * 2;
  const cornerR = 36;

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
  device.strokeWeight = 1.5;

  // Screen Container
  const screen = figma.createFrame();
  screen.name = "Liquid Retina Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = bezel;
  screen.y = bezel;
  screen.cornerRadius = 24;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  await embedSourceContent(sourceNode, screen, screenWidth, screenHeight);

  // Front camera pinhole on top bezel
  const camDot = figma.createEllipse();
  camDot.name = "Front Camera";
  camDot.resize(8, 8);
  camDot.x = chassisW / 2 - 4;
  camDot.y = bezel / 2 - 4;
  camDot.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.08, b: 0.14 } }];
  camDot.strokes = [{ type: "SOLID", color: { r: 0.2, g: 0.25, b: 0.35 }, opacity: 0.5 }];
  camDot.strokeWeight = 1;
  device.appendChild(camDot);

  if (showGlare) {
    const glare = createGlareSheen(screenWidth, screenHeight, 24);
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

// ─── Content Helpers ─────────────────────────────────────────

async function embedSourceContent(
  sourceNode: FrameNode | ComponentNode,
  screenContainer: FrameNode,
  targetW: number,
  targetH: number
) {
  try {
    // 1. Crystal-clear 2x Retina screen export: captures exact visual layout without clipping
    const bytes = await sourceNode.exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 2 },
    });
    const image = figma.createImage(bytes);
    screenContainer.fills = [
      {
        type: "IMAGE",
        scaleMode: "FILL",
        imageHash: image.hash,
      },
    ];
  } catch (err) {
    console.warn("[embedSourceContent] Image export note:", err);
    // Fallback: clone scaled proportionally via relativeTransform
    const clone = (sourceNode as any).clone();
    clone.name = "Screen Content";
    const sX = targetW / clone.width;
    const sY = targetH / clone.height;
    clone.relativeTransform = [
      [sX, 0, 0],
      [0, sY, 0],
    ];
    screenContainer.appendChild(clone);
  }
}

async function resolveTargetNode(nodeId?: string): Promise<FrameNode | ComponentNode | null> {
  if (nodeId) {
    const node = await figma.getNodeByIdAsync(nodeId);
    if (node && (node.type === "FRAME" || node.type === "COMPONENT")) {
      return node as any;
    }
  }

  const selection = figma.currentPage.selection;
  if (selection.length > 0) {
    const first = selection[0];
    if (first.type === "FRAME" || first.type === "COMPONENT") {
      return first as any;
    }
    let curr: any = first.parent;
    while (curr && curr.type !== "PAGE") {
      if (curr.type === "FRAME" || curr.type === "COMPONENT") {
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
