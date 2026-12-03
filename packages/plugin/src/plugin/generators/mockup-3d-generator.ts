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
import { calculateMockupTransform } from "../../shared/mockup-transform";
export { calculateMockupTransform };

export interface MockupBackgroundConfig {
  mode: "transparent" | "solid" | "gradient" | "scene" | "image";
  solidColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  gradientAngle?: number;
  scenePreset?: "dark-desk" | "warm-wood" | "studio-sweep" | "terrazzo";
  showSceneProps?: boolean;
  imageDataUrl?: string | null;
}

export type VectorDeviceFinish = "dark-titanium" | "natural-titanium" | "silver" | "midnight-blue" | "gold";

interface VectorFinishPalette {
  top: RGB;
  mid: RGB;
  bot: RGB;
  rim: RGB;
  button: RGB;
  deckTop: RGB;
  deckBot: RGB;
  textChin: RGB;
}

const VECTOR_FINISH_PALETTES: Record<VectorDeviceFinish, VectorFinishPalette> = {
  "dark-titanium": {
    top: { r: 0.2, g: 0.22, b: 0.26 },
    mid: { r: 0.11, g: 0.12, b: 0.15 },
    bot: { r: 0.06, g: 0.07, b: 0.09 },
    rim: { r: 0.44, g: 0.48, b: 0.56 },
    button: { r: 0.28, g: 0.31, b: 0.37 },
    deckTop: { r: 0.22, g: 0.24, b: 0.28 },
    deckBot: { r: 0.12, g: 0.13, b: 0.16 },
    textChin: { r: 0.42, g: 0.46, b: 0.52 },
  },
  "natural-titanium": {
    top: { r: 0.68, g: 0.65, b: 0.61 },
    mid: { r: 0.53, g: 0.5, b: 0.47 },
    bot: { r: 0.4, g: 0.38, b: 0.35 },
    rim: { r: 0.86, g: 0.84, b: 0.8 },
    button: { r: 0.72, g: 0.69, b: 0.65 },
    deckTop: { r: 0.66, g: 0.63, b: 0.6 },
    deckBot: { r: 0.48, g: 0.46, b: 0.43 },
    textChin: { r: 0.52, g: 0.5, b: 0.47 },
  },
  silver: {
    top: { r: 0.9, g: 0.92, b: 0.95 },
    mid: { r: 0.78, g: 0.8, b: 0.84 },
    bot: { r: 0.65, g: 0.68, b: 0.73 },
    rim: { r: 0.98, g: 0.99, b: 1 },
    button: { r: 0.88, g: 0.9, b: 0.93 },
    deckTop: { r: 0.87, g: 0.89, b: 0.92 },
    deckBot: { r: 0.72, g: 0.75, b: 0.79 },
    textChin: { r: 0.55, g: 0.58, b: 0.64 },
  },
  "midnight-blue": {
    top: { r: 0.19, g: 0.24, b: 0.35 },
    mid: { r: 0.11, g: 0.14, b: 0.22 },
    bot: { r: 0.06, g: 0.08, b: 0.13 },
    rim: { r: 0.42, g: 0.5, b: 0.68 },
    button: { r: 0.26, g: 0.32, b: 0.46 },
    deckTop: { r: 0.18, g: 0.22, b: 0.32 },
    deckBot: { r: 0.1, g: 0.13, b: 0.2 },
    textChin: { r: 0.44, g: 0.5, b: 0.62 },
  },
  gold: {
    top: { r: 0.84, g: 0.74, b: 0.59 },
    mid: { r: 0.72, g: 0.61, b: 0.46 },
    bot: { r: 0.56, g: 0.46, b: 0.34 },
    rim: { r: 0.96, g: 0.88, b: 0.76 },
    button: { r: 0.86, g: 0.77, b: 0.62 },
    deckTop: { r: 0.82, g: 0.72, b: 0.57 },
    deckBot: { r: 0.64, g: 0.54, b: 0.41 },
    textChin: { r: 0.56, g: 0.48, b: 0.38 },
  },
};

export interface Mockup3DOptions {
  nodeId?: string;
  deviceType: "iphone" | "macbook" | "ipad";
  deviceFinish?: VectorDeviceFinish;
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

// Shared transform is re-exported from @shared/mockup-transform above.

export async function generateDeviceMockup(
  options: Mockup3DOptions
): Promise<Mockup3DResult> {
  const details: string[] = [];

  try {
    const deviceType = options.deviceType || "iphone";
    const finishPalette = VECTOR_FINISH_PALETTES[options.deviceFinish || "dark-titanium"] || VECTOR_FINISH_PALETTES["dark-titanium"];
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

    // 3. Canonical fixed hardware dimensions per device (device size never shifts across frames)
    let mockupGroup: FrameNode;
    let screenWidth = 393;
    let screenHeight = 852;
    const hwScale = 1;

    if (deviceType === "iphone") {
      screenWidth = 393;
      screenHeight = 852;
      mockupGroup = await buildIPhoneMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare, finishPalette);
    } else if (deviceType === "macbook") {
      screenWidth = 1040;
      screenHeight = 672;
      mockupGroup = await buildMacBookMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare, finishPalette);
    } else {
      screenWidth = 820;
      screenHeight = 1094;
      mockupGroup = await buildIPadMockup(screenComponent, screenWidth, screenHeight, hwScale, showGlare, finishPalette);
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

    const margin = Math.round(Math.max(140, mockupGroup.width * 0.14) + elevation);
    masterFrame.resize(mockupGroup.width + margin * 2, mockupGroup.height + margin * 2);
    applyBackgroundToFrame(masterFrame, options.background);

    if (createdComponent || createdFallback) {
      masterFrame.x = screenComponent.x + screenComponent.width + 80;
      masterFrame.y = screenComponent.y;
    } else {
      masterFrame.x = anchorBaseX + sourceNode.width + 80;
      masterFrame.y = anchorBaseY;
    }

    // Position shadows at base
    shadowGroup.x = margin;
    shadowGroup.y = margin + mockupGroup.height - Math.round(24 * hwScale) + Math.round(elevation * 0.25);
    masterFrame.appendChild(shadowGroup);

    // 6. Apply Center-Pivoted Affine 3D Matrix Projection to Device
    const matrix = calculateMockupTransform(pitch, yaw);
    const devW = mockupGroup.width;
    const devH = mockupGroup.height;
    const cx = masterFrame.width / 2;
    const cy = masterFrame.height / 2 - elevation;
    const tx = cx - (matrix.a * (devW / 2) + matrix.b * (devH / 2));
    const ty = cy - (matrix.c * (devW / 2) + matrix.d * (devH / 2));

    // Apply relativeTransform: [[a, b, tx], [c, d, ty]] centered identically to UI preview
    try {
      mockupGroup.relativeTransform = [
        [matrix.a, matrix.b, tx],
        [matrix.c, matrix.d, ty],
      ];
      details.push(
        `Applied center-pivoted 3D affine matrix (Pitch: ${pitch}°, Yaw: ${yaw}°, det: ${(
          matrix.a * matrix.d - matrix.b * matrix.c
        ).toFixed(3)})`
      );
    } catch (err: any) {
      console.warn("[3D Mockup] relativeTransform note:", err);
      mockupGroup.x = margin;
      mockupGroup.y = margin - elevation;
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

// ─── Realistic Vector Hardware Builders ──────────────────────

function addMetallicButton(
  parent: FrameNode,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: VectorFinishPalette,
  cornerR: number
) {
  const btn = figma.createRectangle();
  btn.name = name;
  btn.resize(w, h);
  btn.x = x;
  btn.y = y;
  btn.cornerRadius = Math.max(cornerR, Math.min(w, h));
  const isHorizontal = w > h;
  btn.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: isHorizontal
        ? [
            [1, 0, 0],
            [0, 1, 0],
          ]
        : [
            [0, 1, 0],
            [-1, 0, 0],
          ],
      gradientStops: [
        { position: 0, color: { ...palette.rim, a: 1 } },
        { position: 0.45, color: { ...palette.button, a: 1 } },
        { position: 1, color: { ...palette.bot, a: 1 } },
      ],
    },
  ];
  btn.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.62 }];
  btn.strokeWeight = 0.75;
  parent.appendChild(btn);
}

/** Flush rounded USB-C port & speaker perforations cleanly inset inside bottom rail (never protruding) */
function addFlushBottomPortAndSpeakers(
  shell: FrameNode,
  chassisW: number,
  chassisH: number,
  railThickness: number,
  hwScale: number,
  palette: VectorFinishPalette,
  leftCount: number,
  rightCount: number
) {
  const barY = chassisH - Math.max(2.5, Math.round(railThickness * 0.65));
  const usbW = Math.round(22 * hwScale);
  const usbH = Math.max(2.5, Math.round(3 * hwScale));

  const usb = figma.createRectangle();
  usb.name = "USB-C Charging Port";
  usb.resize(usbW, usbH);
  usb.x = Math.round((chassisW - usbW) / 2);
  usb.y = Math.round(barY - usbH / 2);
  usb.cornerRadius = usbH;
  usb.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.05, b: 0.07 } }];
  usb.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.55 }];
  usb.strokeWeight = 0.65;
  shell.appendChild(usb);

  const holeSz = Math.max(1.8, Math.round(2.2 * hwScale));
  const gap = Math.round(4.5 * hwScale);
  const startOff = Math.round(24 * hwScale);

  for (let i = 0; i < leftCount; i++) {
    const dot = figma.createEllipse();
    dot.name = "Speaker Hole L";
    dot.resize(holeSz, holeSz);
    dot.x = Math.round(chassisW / 2 - startOff - i * gap - holeSz);
    dot.y = Math.round(barY - holeSz / 2);
    dot.fills = [{ type: "SOLID", color: { r: 0.05, g: 0.06, b: 0.08 }, opacity: 0.75 }];
    shell.appendChild(dot);
  }
  for (let i = 0; i < rightCount; i++) {
    const dot = figma.createEllipse();
    dot.name = "Speaker Hole R";
    dot.resize(holeSz, holeSz);
    dot.x = Math.round(chassisW / 2 + startOff + i * gap);
    dot.y = Math.round(barY - holeSz / 2);
    dot.fills = [{ type: "SOLID", color: { r: 0.05, g: 0.06, b: 0.08 }, opacity: 0.75 }];
    shell.appendChild(dot);
  }
}

// ─── iPhone Mockup Builder ───────────────────────────────────

async function buildIPhoneMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean,
  palette: VectorFinishPalette
): Promise<FrameNode> {
  const metalRail = Math.max(4, Math.round(5.5 * hwScale));
  const glassBezel = Math.max(8, Math.round(10.5 * hwScale));
  const totalBezel = metalRail + glassBezel;
  const chassisW = screenWidth + totalBezel * 2;
  const chassisH = screenHeight + totalBezel * 2;
  const cornerR = Math.round(56 * hwScale);
  const glassCornerR = Math.round(50 * hwScale);
  const screenCornerR = Math.round(42 * hwScale);

  const device = figma.createFrame();
  device.name = "iPhone 16 Pro Chassis";
  device.resize(chassisW, chassisH);
  device.cornerRadius = cornerR;
  device.clipsContent = false;
  device.fills = [];

  // 1. Protruding Titanium Side Hardware Buttons (behind frame edge cleanly)
  const btnW = Math.max(3, Math.round(4.5 * hwScale));
  addMetallicButton(device, "Action Button", -btnW + 1, Math.round(chassisH * 0.165), btnW, Math.round(30 * hwScale), palette, btnW);
  addMetallicButton(device, "Volume Up", -btnW + 1, Math.round(chassisH * 0.235), btnW, Math.round(56 * hwScale), palette, btnW);
  addMetallicButton(device, "Volume Down", -btnW + 1, Math.round(chassisH * 0.32), btnW, Math.round(56 * hwScale), palette, btnW);
  addMetallicButton(device, "Power Button", chassisW - 1, Math.round(chassisH * 0.25), btnW, Math.round(78 * hwScale), palette, btnW);

  // Camera Control recessed button strip on lower right
  const camCtrl = figma.createRectangle();
  camCtrl.name = "Camera Control Button";
  camCtrl.resize(Math.max(2, Math.round(3 * hwScale)), Math.round(52 * hwScale));
  camCtrl.x = chassisW - Math.max(1.5, Math.round(2 * hwScale));
  camCtrl.y = Math.round(chassisH * 0.57);
  camCtrl.cornerRadius = btnW;
  camCtrl.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.12 } }];
  camCtrl.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.45 }];
  camCtrl.strokeWeight = 0.75;
  device.appendChild(camCtrl);

  // 2. Machined Grade 5 Titanium Housing Shell
  const shell = figma.createFrame();
  shell.name = "Titanium Unibody Frame";
  shell.resize(chassisW, chassisH);
  shell.cornerRadius = cornerR;
  shell.clipsContent = true;
  shell.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.75, 0.65, 0],
        [-0.65, 0.75, 0],
      ],
      gradientStops: [
        { position: 0, color: { ...palette.top, a: 1 } },
        { position: 0.48, color: { ...palette.mid, a: 1 } },
        { position: 1, color: { ...palette.bot, a: 1 } },
      ],
    },
  ];
  shell.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.72 }];
  shell.strokeWeight = Math.max(1.5, Math.round(2 * hwScale * 10) / 10);
  shell.strokeAlign = "INSIDE";

  // Antenna bands inset subtly into rail
  const antH = Math.max(3, Math.round(4 * hwScale));
  for (const ay of [Math.round(chassisH * 0.11), Math.round(chassisH * 0.89)]) {
    const antL = figma.createRectangle();
    antL.name = "Antenna Band Left";
    antL.resize(metalRail, antH);
    antL.x = 0;
    antL.y = ay;
    antL.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.11 }, opacity: 0.45 }];
    shell.appendChild(antL);

    const antR = figma.createRectangle();
    antR.name = "Antenna Band Right";
    antR.resize(metalRail, antH);
    antR.x = chassisW - metalRail;
    antR.y = ay;
    antR.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.11 }, opacity: 0.45 }];
    shell.appendChild(antR);
  }

  // 3. Front Ceramic Shield Black Glass Surround
  const glassW = chassisW - metalRail * 2;
  const glassH = chassisH - metalRail * 2;
  const frontGlass = figma.createFrame();
  frontGlass.name = "Ceramic Shield Glass Bezel";
  frontGlass.resize(glassW, glassH);
  frontGlass.x = metalRail;
  frontGlass.y = metalRail;
  frontGlass.cornerRadius = glassCornerR;
  frontGlass.clipsContent = true;
  frontGlass.fills = [{ type: "SOLID", color: { r: 0.02, g: 0.024, b: 0.032 } }];
  frontGlass.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.25 }];
  frontGlass.strokeWeight = 1;

  // Flush Earpiece Speaker Grille Micro-Slit at top glass rim
  const spkW = Math.round(54 * hwScale);
  const spkH = Math.max(3, Math.round(3.5 * hwScale));
  const speakerSlit = figma.createRectangle();
  speakerSlit.name = "Earpiece Speaker";
  speakerSlit.resize(spkW, spkH);
  speakerSlit.x = Math.round((glassW - spkW) / 2);
  speakerSlit.y = Math.round(3 * hwScale);
  speakerSlit.cornerRadius = Math.round(2 * hwScale);
  speakerSlit.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.11, b: 0.14 } }];
  frontGlass.appendChild(speakerSlit);

  // 4. Live UI OLED Display Area
  const screen = figma.createFrame();
  screen.name = "Super Retina OLED Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = glassBezel;
  screen.y = glassBezel;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  // 5. Realistic Dynamic Island + Multi-Ring Coated Selfie Lens
  const islandW = Math.round(120 * hwScale);
  const islandH = Math.round(34 * hwScale);
  const dynamicIsland = figma.createFrame();
  dynamicIsland.name = "Dynamic Island";
  dynamicIsland.resize(islandW, islandH);
  dynamicIsland.cornerRadius = Math.round(17 * hwScale);
  dynamicIsland.x = Math.round((screenWidth - islandW) / 2);
  dynamicIsland.y = Math.round(11 * hwScale);
  dynamicIsland.fills = [{ type: "SOLID", color: { r: 0.01, g: 0.01, b: 0.015 } }];
  dynamicIsland.strokes = [{ type: "SOLID", color: { r: 0.16, g: 0.18, b: 0.22 }, opacity: 0.35 }];
  dynamicIsland.strokeWeight = 0.75;

  // FaceID IR emitter dark recess
  const irSize = Math.round(10 * hwScale);
  const irDot = figma.createEllipse();
  irDot.name = "FaceID Sensor";
  irDot.resize(irSize, irSize);
  irDot.x = Math.round(14 * hwScale);
  irDot.y = Math.round((islandH - irSize) / 2);
  irDot.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.05, b: 0.08 } }];
  dynamicIsland.appendChild(irDot);

  // Outer camera ring + deep sapphire lens + specular glint
  const ringSize = Math.round(15 * hwScale);
  const camRing = figma.createEllipse();
  camRing.name = "Camera Outer Ring";
  camRing.resize(ringSize, ringSize);
  camRing.x = Math.round(islandW - ringSize - 10 * hwScale);
  camRing.y = Math.round((islandH - ringSize) / 2);
  camRing.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.08, b: 0.13 } }];
  camRing.strokes = [{ type: "SOLID", color: { r: 0.2, g: 0.28, b: 0.42 }, opacity: 0.6 }];
  camRing.strokeWeight = 1;
  dynamicIsland.appendChild(camRing);

  const lensSize = Math.round(9 * hwScale);
  const lens = figma.createEllipse();
  lens.name = "Sapphire Lens";
  lens.resize(lensSize, lensSize);
  lens.x = camRing.x + Math.round((ringSize - lensSize) / 2);
  lens.y = camRing.y + Math.round((ringSize - lensSize) / 2);
  lens.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.19, b: 0.42 } }];
  dynamicIsland.appendChild(lens);

  const glintDot = figma.createEllipse();
  glintDot.name = "Lens Glint";
  const glintSz = Math.max(2, Math.round(3 * hwScale));
  glintDot.resize(glintSz, glintSz);
  glintDot.x = lens.x + Math.round(2 * hwScale);
  glintDot.y = lens.y + Math.round(1.5 * hwScale);
  glintDot.fills = [{ type: "SOLID", color: { r: 0.75, g: 0.88, b: 1 }, opacity: 0.75 }];
  dynamicIsland.appendChild(glintDot);

  screen.appendChild(dynamicIsland);

  if (showGlare) {
    screen.appendChild(createGlareSheen(screenWidth, screenHeight, screenCornerR));
  }

  frontGlass.appendChild(screen);
  shell.appendChild(frontGlass);
  addFlushBottomPortAndSpeakers(shell, chassisW, chassisH, metalRail, hwScale, palette, 3, 5);
  device.appendChild(shell);
  return device;
}

// ─── MacBook Pro Mockup Builder ──────────────────────────────

async function buildMacBookMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean,
  palette: VectorFinishPalette
): Promise<FrameNode> {
  const topBezel = Math.round(16 * hwScale);
  const sideBezel = Math.round(12 * hwScale);
  const bottomBezel = Math.round(26 * hwScale);
  const lidW = screenWidth + sideBezel * 2;
  const lidH = screenHeight + topBezel + bottomBezel;
  const baseH = Math.round(148 * hwScale);
  const lipH = Math.max(8, Math.round(11 * hwScale));
  const totalH = lidH + baseH + lipH - Math.round(6 * hwScale);
  const screenCornerR = Math.round(8 * hwScale);

  const device = figma.createFrame();
  device.name = "MacBook Pro Chassis";
  device.resize(lidW, totalH);
  device.clipsContent = false;
  device.fills = [];

  // 1. Machined Anodized Display Lid
  const lid = figma.createFrame();
  lid.name = "Display Lid";
  lid.resize(lidW, lidH);
  lid.cornerRadius = Math.round(18 * hwScale);
  lid.clipsContent = true;
  lid.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.85, 0.5, 0],
        [-0.5, 0.85, 0],
      ],
      gradientStops: [
        { position: 0, color: { ...palette.top, a: 1 } },
        { position: 0.55, color: { ...palette.mid, a: 1 } },
        { position: 1, color: { ...palette.bot, a: 1 } },
      ],
    },
  ];
  lid.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.7 }];
  lid.strokeWeight = Math.max(1.5, Math.round(1.8 * hwScale * 10) / 10);

  // Inner Elastomer Gasket & Black Display Glass Surround
  const gasketPad = Math.max(3, Math.round(4 * hwScale));
  const bezelGlass = figma.createFrame();
  bezelGlass.name = "Display Glass Bezel";
  bezelGlass.resize(lidW - gasketPad * 2, lidH - gasketPad * 2);
  bezelGlass.x = gasketPad;
  bezelGlass.y = gasketPad;
  bezelGlass.cornerRadius = Math.round(14 * hwScale);
  bezelGlass.clipsContent = true;
  bezelGlass.fills = [{ type: "SOLID", color: { r: 0.025, g: 0.028, b: 0.036 } }];
  bezelGlass.strokes = [{ type: "SOLID", color: { r: 0.14, g: 0.16, b: 0.2 }, opacity: 0.55 }];
  bezelGlass.strokeWeight = 1;

  // Display Screen
  const screen = figma.createFrame();
  screen.name = "Liquid Retina XDR Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = sideBezel - gasketPad;
  screen.y = topBezel - gasketPad;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  // Webcam Notch + Sapphire FaceTime Lens
  const notchW = Math.round(126 * hwScale);
  const notchH = Math.round(22 * hwScale);
  const notch = figma.createFrame();
  notch.name = "FaceTime Notch";
  notch.resize(notchW, notchH);
  notch.cornerRadius = Math.round(6 * hwScale);
  notch.x = Math.round((screenWidth - notchW) / 2);
  notch.y = -Math.round(4 * hwScale);
  notch.fills = [{ type: "SOLID", color: { r: 0.015, g: 0.018, b: 0.024 } }];

  const camSize = Math.round(9 * hwScale);
  const camDot = figma.createEllipse();
  camDot.name = "FaceTime HD Lens";
  camDot.resize(camSize, camSize);
  camDot.x = Math.round((notchW - camSize) / 2);
  camDot.y = Math.round((notchH - camSize) / 2 + 2 * hwScale);
  camDot.fills = [{ type: "SOLID", color: { r: 0.09, g: 0.2, b: 0.42 } }];
  camDot.strokes = [{ type: "SOLID", color: { r: 0.25, g: 0.35, b: 0.5 }, opacity: 0.5 }];
  camDot.strokeWeight = 0.75;
  notch.appendChild(camDot);
  screen.appendChild(notch);

  if (showGlare) {
    screen.appendChild(createGlareSheen(screenWidth, screenHeight, screenCornerR));
  }

  bezelGlass.appendChild(screen);

  // Subtle debossed MacBook Pro branding on bottom glass chin
  try {
    const font = await loadFont("Inter", "Medium");
    const logoText = figma.createText();
    logoText.fontName = font;
    logoText.characters = "MacBook Pro";
    logoText.fontSize = Math.max(8, Math.round(9.5 * hwScale));
    logoText.fills = [{ type: "SOLID", color: palette.textChin, opacity: 0.75 }];
    logoText.x = Math.round((bezelGlass.width - logoText.width) / 2);
    logoText.y = bezelGlass.height - Math.round(15 * hwScale);
    bezelGlass.appendChild(logoText);
  } catch { }

  lid.appendChild(bezelGlass);
  device.appendChild(lid);

  // 2. Full Realistic Machined Unibody Keyboard Deck
  const deckExtra = Math.round(46 * hwScale);
  const deckW = lidW + deckExtra;
  const deckX = -Math.round(deckExtra / 2);
  const deckY = lidH - Math.round(6 * hwScale);

  // Black Anodized Hinge Clutch Bar
  const hingeW = Math.round(lidW * 0.76);
  const hingeH = Math.max(6, Math.round(9 * hwScale));
  const hingeBar = figma.createRectangle();
  hingeBar.name = "Display Hinge Clutch";
  hingeBar.resize(hingeW, hingeH);
  hingeBar.x = Math.round((lidW - hingeW) / 2);
  hingeBar.y = deckY - Math.round(2 * hwScale);
  hingeBar.cornerRadius = Math.round(3 * hwScale);
  hingeBar.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.045, b: 0.06 } }];
  device.appendChild(hingeBar);

  // Front Aluminum Side Edge Lip + Dark Rubber Feet
  const baseLip = figma.createFrame();
  baseLip.name = "Unibody Edge Lip";
  baseLip.resize(deckW, lipH + Math.round(8 * hwScale));
  baseLip.x = deckX;
  baseLip.y = deckY + baseH - Math.round(8 * hwScale);
  baseLip.cornerRadius = Math.round(10 * hwScale);
  baseLip.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [1, 0, 0],
        [0, 1, 0],
      ],
      gradientStops: [
        { position: 0, color: { ...palette.bot, a: 1 } },
        { position: 0.2, color: { ...palette.mid, a: 1 } },
        { position: 0.8, color: { ...palette.mid, a: 1 } },
        { position: 1, color: { ...palette.bot, a: 1 } },
      ],
    },
  ];
  baseLip.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.45 }];
  baseLip.strokeWeight = 1;
  device.appendChild(baseLip);

  for (const fx of [deckX + Math.round(deckW * 0.08), deckX + Math.round(deckW * 0.85)]) {
    const foot = figma.createRectangle();
    foot.name = "Rubber Foot Pad";
    foot.resize(Math.round(34 * hwScale), Math.max(3, Math.round(4 * hwScale)));
    foot.x = fx;
    foot.y = baseLip.y + baseLip.height - Math.max(2, Math.round(2 * hwScale));
    foot.cornerRadius = 2;
    foot.fills = [{ type: "SOLID", color: { r: 0.05, g: 0.05, b: 0.07 } }];
    device.appendChild(foot);
  }

  // Top Deck Surface Frame
  const baseDeck = figma.createFrame();
  baseDeck.name = "Unibody Keyboard Deck";
  baseDeck.resize(deckW, baseH);
  baseDeck.x = deckX;
  baseDeck.y = deckY;
  baseDeck.cornerRadius = Math.round(12 * hwScale);
  baseDeck.clipsContent = true;
  baseDeck.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0, 1, 0],
        [-1, 0, 0],
      ],
      gradientStops: [
        { position: 0, color: { ...palette.deckTop, a: 1 } },
        { position: 1, color: { ...palette.deckBot, a: 1 } },
      ],
    },
  ];
  baseDeck.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.65 }];
  baseDeck.strokeWeight = 1.25;

  // Recessed Black Anodized Keyboard Well
  const kbW = Math.round(deckW * 0.68);
  const kbH = Math.round(baseH * 0.56);
  const kbX = Math.round((deckW - kbW) / 2);
  const kbY = Math.round(12 * hwScale);

  const kbWell = figma.createFrame();
  kbWell.name = "Keyboard Well";
  kbWell.resize(kbW, kbH);
  kbWell.x = kbX;
  kbWell.y = kbY;
  kbWell.cornerRadius = Math.round(6 * hwScale);
  kbWell.clipsContent = true;
  kbWell.fills = [{ type: "SOLID", color: { r: 0.055, g: 0.06, b: 0.075 } }];
  kbWell.strokes = [{ type: "SOLID", color: palette.bot, opacity: 0.85 }];
  kbWell.strokeWeight = 1;

  // 6 Rows × 14 Cols Sculpted Chiclet Keycaps + Full Spacebar
  const kbRows = 6;
  const kbCols = 14;
  const padX = Math.round(5 * hwScale);
  const padY = Math.round(4 * hwScale);
  const gapX = Math.max(2, Math.round(3 * hwScale));
  const gapY = Math.max(1.5, Math.round(2.5 * hwScale));
  const cellW = (kbW - padX * 2 - gapX * (kbCols - 1)) / kbCols;
  const cellH = (kbH - padY * 2 - gapY * (kbRows - 1)) / kbRows;

  for (let r = 0; r < kbRows; r++) {
    const rowH = r === 0 ? Math.max(4, Math.round(cellH * 0.72)) : cellH;
    const rowY = padY + r * (cellH + gapY);
    for (let c = 0; c < kbCols; c++) {
      if (r === kbRows - 1 && c >= 4 && c <= 8) {
        if (c === 6) {
          const spKey = figma.createRectangle();
          spKey.name = "Spacebar Key";
          spKey.resize(cellW * 5 + gapX * 4, rowH);
          spKey.x = padX + 4 * (cellW + gapX);
          spKey.y = rowY;
          spKey.cornerRadius = Math.max(1.5, Math.round(2 * hwScale));
          spKey.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.11, b: 0.135 } }];
          spKey.strokes = [{ type: "SOLID", color: { r: 0.24, g: 0.26, b: 0.31 }, opacity: 0.4 }];
          spKey.strokeWeight = 0.5;
          kbWell.appendChild(spKey);
        }
        continue;
      }
      const key = figma.createRectangle();
      key.name = "Keycap";
      key.resize(cellW, rowH);
      key.x = padX + c * (cellW + gapX);
      key.y = rowY;
      key.cornerRadius = Math.max(1.5, Math.round(2 * hwScale));
      key.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.11, b: 0.135 } }];
      key.strokes = [{ type: "SOLID", color: { r: 0.24, g: 0.26, b: 0.31 }, opacity: 0.4 }];
      key.strokeWeight = 0.5;
      kbWell.appendChild(key);
    }
  }
  baseDeck.appendChild(kbWell);

  // Left & Right Laser-Drilled Stereo Speaker Grilles subtly integrated into aluminum deck
  const spkW = Math.round(deckW * 0.085);
  const spkGap = Math.max(8, Math.round(12 * hwScale));
  for (const spkX of [kbX - spkW - spkGap, kbX + kbW + spkGap]) {
    const grille = figma.createFrame();
    grille.name = "Stereo Speaker Grille";
    grille.resize(spkW, kbH);
    grille.x = spkX;
    grille.y = kbY;
    grille.cornerRadius = Math.round(4 * hwScale);
    grille.clipsContent = true;
    grille.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.05, b: 0.07 }, opacity: 0.14 }];
    grille.strokes = [{ type: "SOLID", color: palette.bot, opacity: 0.16 }];
    grille.strokeWeight = 0.5;

    // Subtle micro-perforation dot lines matching unibody tone
    const dotSize = Math.max(1.2, Math.round(1.5 * hwScale));
    const colStep = Math.max(4, Math.round(5 * hwScale));
    const rowStep = Math.max(4, Math.round(5 * hwScale));
    const gCols = Math.floor((spkW - 8) / colStep);
    const gRows = Math.floor((kbH - 8) / rowStep);
    for (let gr = 0; gr < gRows; gr++) {
      for (let gc = 0; gc < gCols; gc++) {
        const dot = figma.createEllipse();
        dot.name = "Perforation";
        dot.resize(dotSize, dotSize);
        dot.x = 4 + gc * colStep + (gr % 2 === 0 ? 1.5 : 0);
        dot.y = 4 + gr * rowStep;
        dot.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.05, b: 0.07 }, opacity: 0.24 }];
        grille.appendChild(dot);
      }
    }
    baseDeck.appendChild(grille);
  }

  // Recessed Force Touch Glass Trackpad
  const tpW = Math.round(deckW * 0.34);
  const tpH = Math.round(baseH * 0.28);
  const trackpad = figma.createRectangle();
  trackpad.name = "Force Touch Trackpad";
  trackpad.resize(tpW, tpH);
  trackpad.x = Math.round((deckW - tpW) / 2);
  trackpad.y = kbY + kbH + Math.round(8 * hwScale);
  trackpad.cornerRadius = Math.round(7 * hwScale);
  trackpad.fills = [{ type: "SOLID", color: palette.deckBot, opacity: 0.7 }];
  trackpad.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.4 }];
  trackpad.strokeWeight = 1;
  baseDeck.appendChild(trackpad);

  // Curved Front Thumb Scoop Notch
  const tnW = Math.round(118 * hwScale);
  const tnH = Math.max(5, Math.round(7 * hwScale));
  const thumbNotch = figma.createRectangle();
  thumbNotch.name = "Thumb Scoop Notch";
  thumbNotch.resize(tnW, tnH);
  thumbNotch.x = Math.round((deckW - tnW) / 2);
  thumbNotch.y = baseH - tnH;
  thumbNotch.cornerRadius = Math.round(4 * hwScale);
  thumbNotch.fills = [{ type: "SOLID", color: { r: 0.05, g: 0.06, b: 0.08 } }];
  baseDeck.appendChild(thumbNotch);

  device.appendChild(baseDeck);
  return device;
}

// ─── iPad Pro Mockup Builder ─────────────────────────────────

async function buildIPadMockup(
  screenComponent: ComponentNode,
  screenWidth: number,
  screenHeight: number,
  hwScale: number,
  showGlare: boolean,
  palette: VectorFinishPalette
): Promise<FrameNode> {
  const metalRail = Math.max(4, Math.round(5.5 * hwScale));
  const glassBezel = Math.max(12, Math.round(16 * hwScale));
  const totalBezel = metalRail + glassBezel;
  const chassisW = screenWidth + totalBezel * 2;
  const chassisH = screenHeight + totalBezel * 2;
  const cornerR = Math.round(36 * hwScale);
  const glassCornerR = Math.round(31 * hwScale);
  const screenCornerR = Math.round(22 * hwScale);

  const device = figma.createFrame();
  device.name = "iPad Pro Chassis";
  device.resize(chassisW, chassisH);
  device.cornerRadius = cornerR;
  device.clipsContent = false;
  device.fills = [];

  // 1. Top Power Button, Side Volume Buttons & Magnetic Pencil Strip
  const btnT = Math.max(3, Math.round(4 * hwScale));
  addMetallicButton(device, "Top Power Button", Math.round(chassisW * 0.8), -btnT + 1, Math.round(44 * hwScale), btnT, palette, btnT);
  addMetallicButton(device, "Volume Up", chassisW - 1, Math.round(chassisH * 0.1), btnT, Math.round(38 * hwScale), palette, btnT);
  addMetallicButton(device, "Volume Down", chassisW - 1, Math.round(chassisH * 0.165), btnT, Math.round(38 * hwScale), palette, btnT);

  const pencilStrip = figma.createRectangle();
  pencilStrip.name = "Apple Pencil Pro Connector";
  pencilStrip.resize(Math.max(2.5, Math.round(3 * hwScale)), Math.round(chassisH * 0.24));
  pencilStrip.x = chassisW - Math.max(1.5, Math.round(2 * hwScale));
  pencilStrip.y = Math.round(chassisH * 0.38);
  pencilStrip.cornerRadius = btnT;
  pencilStrip.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.09, b: 0.12 } }];
  device.appendChild(pencilStrip);

  // 2. Machined Aluminum Unibody Frame
  const shell = figma.createFrame();
  shell.name = "Unibody Aluminum Shell";
  shell.resize(chassisW, chassisH);
  shell.cornerRadius = cornerR;
  shell.clipsContent = true;
  shell.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.8, 0.6, 0],
        [-0.6, 0.8, 0],
      ],
      gradientStops: [
        { position: 0, color: { ...palette.top, a: 1 } },
        { position: 0.5, color: { ...palette.mid, a: 1 } },
        { position: 1, color: { ...palette.bot, a: 1 } },
      ],
    },
  ];
  shell.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.7 }];
  shell.strokeWeight = Math.max(1.5, Math.round(1.8 * hwScale * 10) / 10);
  shell.strokeAlign = "INSIDE";

  // 3. Front Black Glass Display Bezel
  const frontGlass = figma.createFrame();
  frontGlass.name = "Black Glass Bezel";
  frontGlass.resize(chassisW - metalRail * 2, chassisH - metalRail * 2);
  frontGlass.x = metalRail;
  frontGlass.y = metalRail;
  frontGlass.cornerRadius = glassCornerR;
  frontGlass.clipsContent = true;
  frontGlass.fills = [{ type: "SOLID", color: { r: 0.02, g: 0.024, b: 0.032 } }];
  frontGlass.strokes = [{ type: "SOLID", color: palette.rim, opacity: 0.25 }];
  frontGlass.strokeWeight = 1;

  // Tandem OLED Screen
  const screen = figma.createFrame();
  screen.name = "Tandem OLED Screen";
  screen.resize(screenWidth, screenHeight);
  screen.x = glassBezel;
  screen.y = glassBezel;
  screen.cornerRadius = screenCornerR;
  screen.clipsContent = true;
  screen.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];

  embedSourceContent(screenComponent, screen, screenWidth, screenHeight);

  if (showGlare) {
    screen.appendChild(createGlareSheen(screenWidth, screenHeight, screenCornerR));
  }

  frontGlass.appendChild(screen);

  // TrueDepth Sensor Cluster on Top Glass Bezel (Sapphire Camera + IR Sensor)
  const camOuter = Math.round(11 * hwScale);
  const camY = Math.round(glassBezel / 2 - camOuter / 2);
  const camRing = figma.createEllipse();
  camRing.name = "TrueDepth Camera Ring";
  camRing.resize(camOuter, camOuter);
  camRing.x = Math.round(frontGlass.width / 2 - camOuter / 2);
  camRing.y = camY;
  camRing.fills = [{ type: "SOLID", color: { r: 0.04, g: 0.1, b: 0.22 } }];
  camRing.strokes = [{ type: "SOLID", color: { r: 0.22, g: 0.3, b: 0.44 }, opacity: 0.6 }];
  camRing.strokeWeight = 1;
  frontGlass.appendChild(camRing);

  const irSz = Math.round(6 * hwScale);
  const irSensor = figma.createEllipse();
  irSensor.name = "IR Flood Sensor";
  irSensor.resize(irSz, irSz);
  irSensor.x = camRing.x - Math.round(18 * hwScale);
  irSensor.y = Math.round(glassBezel / 2 - irSz / 2);
  irSensor.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.07, b: 0.1 } }];
  frontGlass.appendChild(irSensor);

  shell.appendChild(frontGlass);
  addFlushBottomPortAndSpeakers(shell, chassisW, chassisH, metalRail, hwScale, palette, 5, 5);
  device.appendChild(shell);
  return device;
}

// ─── Screen Glare Generator ──────────────────────────────────

function createGlareSheen(w: number, h: number, cornerR: number): RectangleNode {
  const glare = figma.createRectangle();
  glare.name = "3D Specular Glare";
  glare.resize(w, h);
  glare.cornerRadius = cornerR;
  glare.locked = true;

  // Refined curved studio window light highlight (subtle top-left sheen without washing out UI)
  glare.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.82, 0.58, 0],
        [-0.58, 0.82, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 1, g: 1, b: 1, a: 0.16 } },
        { position: 0.32, color: { r: 1, g: 1, b: 1, a: 0.045 } },
        { position: 0.62, color: { r: 1, g: 1, b: 1, a: 0 } },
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

  const fw = Math.max(400, Math.round(frame.width));
  const fh = Math.max(400, Math.round(frame.height));

  const addStudioLightingOverlay = (backdropGroup: FrameNode, lightStrength: number = 0.14) => {
    const keyGlow = figma.createEllipse();
    keyGlow.name = "Studio Keylight Glow";
    keyGlow.resize(Math.round(fw * 0.9), Math.round(fh * 0.85));
    keyGlow.x = Math.round(fw * 0.18);
    keyGlow.y = -Math.round(fh * 0.22);
    keyGlow.fills = [
      {
        type: "GRADIENT_RADIAL",
        gradientTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        gradientStops: [
          { position: 0, color: { r: 1, g: 0.98, b: 0.94, a: lightStrength } },
          { position: 0.6, color: { r: 1, g: 0.98, b: 0.94, a: lightStrength * 0.25 } },
          { position: 1, color: { r: 1, g: 0.98, b: 0.94, a: 0 } },
        ],
      },
    ];
    backdropGroup.appendChild(keyGlow);

    const vignette = figma.createRectangle();
    vignette.name = "Studio Vignette";
    vignette.resize(fw, fh);
    vignette.fills = [
      {
        type: "GRADIENT_RADIAL",
        gradientTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        gradientStops: [
          { position: 0, color: { r: 0, g: 0, b: 0, a: 0 } },
          { position: 0.65, color: { r: 0, g: 0, b: 0, a: 0.04 } },
          { position: 1, color: { r: 0, g: 0, b: 0, a: 0.24 } },
        ],
      },
    ];
    backdropGroup.appendChild(vignette);
  };

  if (background.mode === "solid") {
    frame.fills = [{ type: "SOLID", color: hexToRgb(background.solidColor || "#0F172A") }];
    const bgGroup = figma.createFrame();
    bgGroup.name = "Studio Backdrop Lighting";
    bgGroup.resize(fw, fh);
    bgGroup.fills = [];
    bgGroup.clipsContent = true;
    bgGroup.locked = true;
    addStudioLightingOverlay(bgGroup, 0.14);
    frame.insertChild(0, bgGroup);
    return;
  }

  if (background.mode === "gradient") {
    const startHex = background.gradientStart || "#1E1B4B";
    const endHex = background.gradientEnd || "#0F172A";
    const angleDeg = background.gradientAngle ?? 135;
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
    const bgGroup = figma.createFrame();
    bgGroup.name = "Studio Backdrop Lighting";
    bgGroup.resize(fw, fh);
    bgGroup.fills = [];
    bgGroup.clipsContent = true;
    bgGroup.locked = true;
    addStudioLightingOverlay(bgGroup, 0.12);
    frame.insertChild(0, bgGroup);
    return;
  }

  if (background.mode === "scene") {
    const preset = background.scenePreset || "dark-desk";
    const horizonY = Math.round(fh * 0.65);

    const wallStart =
      preset === "warm-wood"
        ? "#DDD2C2"
        : preset === "studio-sweep"
          ? "#E9E1D5"
          : preset === "terrazzo"
            ? "#E8DFD3"
            : "#1D222B";
    const wallEnd =
      preset === "warm-wood"
        ? "#BEB09C"
        : preset === "studio-sweep"
          ? "#D0C3B1"
          : preset === "terrazzo"
            ? "#CEC2B0"
            : "#0C0E13";

    frame.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [0, 1, 0],
          [-1, 0, 1],
        ],
        gradientStops: [
          { position: 0, color: { ...hexToRgb(wallStart), a: 1 } },
          { position: 1, color: { ...hexToRgb(wallEnd), a: 1 } },
        ],
      },
    ];

    const sceneGroup = figma.createFrame();
    sceneGroup.name = `Studio Scene (${preset})`;
    sceneGroup.resize(fw, fh);
    sceneGroup.fills = [];
    sceneGroup.clipsContent = true;
    sceneGroup.locked = true;

    // 1. Wall architectural depth details (fluted ribs or sunlit window & botanical bokeh)
    if (preset === "studio-sweep" || preset === "dark-desk") {
      const slatStartX = preset === "studio-sweep" ? Math.round(fw * 0.45) : 0;
      const slatW = preset === "studio-sweep" ? 22 : 28;
      for (let sx = slatStartX; sx < fw; sx += slatW) {
        const rib = figma.createRectangle();
        rib.resize(Math.max(4, slatW - 6), horizonY + 12);
        rib.x = sx;
        rib.y = 0;
        const opacity = preset === "studio-sweep" ? 0.12 : 0.2;
        rib.fills = [
          {
            type: "GRADIENT_LINEAR",
            gradientTransform: [
              [1, 0, 0],
              [0, 1, 0],
            ],
            gradientStops: [
              { position: 0, color: { r: 0, g: 0, b: 0, a: opacity } },
              { position: 0.4, color: { r: 1, g: 0.98, b: 0.95, a: opacity * 0.45 } },
              { position: 1, color: { r: 0, g: 0, b: 0, a: opacity * 1.1 } },
            ],
          },
        ];
        sceneGroup.appendChild(rib);
      }
    }

    if (preset === "warm-wood" || preset === "studio-sweep" || preset === "terrazzo") {
      // Soft out-of-focus sunlight shaft & botanical bokeh on backdrop wall
      const sunShaft = figma.createRectangle();
      sunShaft.name = "Sunlit Window Shaft";
      sunShaft.resize(Math.round(fw * 0.36), Math.round(fh * 1.1));
      sunShaft.x = Math.round(fw * 0.16);
      sunShaft.y = -Math.round(fh * 0.1);
      sunShaft.rotation = 22;
      sunShaft.fills = [{ type: "SOLID", color: { r: 1, g: 0.96, b: 0.87 }, opacity: 0.32 }];
      sunShaft.effects = [{ type: "LAYER_BLUR", blurType: "NORMAL", radius: 46, visible: true } as BlurEffect];
      sceneGroup.appendChild(sunShaft);

      const leafShadow = figma.createEllipse();
      leafShadow.name = "Botanical Soft Shadow";
      leafShadow.resize(Math.round(fw * 0.32), Math.round(fh * 0.24));
      leafShadow.x = preset === "warm-wood" ? Math.round(fw * 0.54) : Math.round(fw * 0.08);
      leafShadow.y = Math.round(fh * 0.08);
      leafShadow.fills = [
        {
          type: "SOLID",
          color: preset === "warm-wood" ? { r: 0.28, g: 0.36, b: 0.23 } : { r: 0.45, g: 0.4, b: 0.34 },
          opacity: 0.22,
        },
      ];
      leafShadow.effects = [{ type: "LAYER_BLUR", blurType: "NORMAL", radius: 40, visible: true } as BlurEffect];
      sceneGroup.appendChild(leafShadow);
    }

    // 2. Grounded Architectural Desk / Cyclorama Surface Plane (lower 35%)
    const deskTopHex =
      preset === "warm-wood"
        ? "#C59463"
        : preset === "studio-sweep"
          ? "#ECE4D8"
          : preset === "terrazzo"
            ? "#EDE6DB"
            : "#222730";
    const deskBotHex =
      preset === "warm-wood"
        ? "#8B5C34"
        : preset === "studio-sweep"
          ? "#D6C9B8"
          : preset === "terrazzo"
            ? "#D8CCBC"
            : "#0F1218";

    const deskRect = figma.createRectangle();
    deskRect.name = "Tabletop Surface";
    deskRect.resize(fw, fh - horizonY);
    deskRect.x = 0;
    deskRect.y = horizonY;
    deskRect.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [0, 1, 0],
          [-1, 0, 1],
        ],
        gradientStops: [
          { position: 0, color: { ...hexToRgb(deskTopHex), a: 1 } },
          { position: 1, color: { ...hexToRgb(deskBotHex), a: 1 } },
        ],
      },
    ];
    sceneGroup.appendChild(deskRect);

    // Subtle oak plank joints or terrazzo stone flecks on the tabletop
    if (preset === "warm-wood") {
      const plankCols = 4;
      for (let p = 1; p < plankCols; p++) {
        const seam = figma.createRectangle();
        seam.resize(2, fh - horizonY);
        seam.x = Math.round((fw / plankCols) * p);
        seam.y = horizonY;
        seam.fills = [{ type: "SOLID", color: { r: 0.32, g: 0.19, b: 0.08 }, opacity: 0.24 }];
        sceneGroup.appendChild(seam);
      }
    } else if (preset === "terrazzo") {
      const chipHexes = ["#3D3F44", "#B67D59", "#C9B38F", "#7F8D7F", "#685546"];
      for (let c = 0; c < 48; c++) {
        const chip = figma.createEllipse();
        const sz = 5 + (c % 4) * 2;
        chip.resize(sz + (c % 3), sz);
        chip.x = ((c * 137 + 29) % Math.max(40, fw - 24)) + 8;
        chip.y = horizonY + 14 + ((c * 73 + 17) % Math.max(30, fh - horizonY - 24));
        chip.fills = [{ type: "SOLID", color: hexToRgb(chipHexes[c % chipHexes.length]!), opacity: 0.62 }];
        sceneGroup.appendChild(chip);
      }
    }

    // Horizon ambient depth falloff + crisp tabletop front bevel highlight
    if (preset !== "studio-sweep") {
      const lip = figma.createRectangle();
      lip.name = "Surface Horizon Lip";
      lip.resize(fw, 2);
      lip.x = 0;
      lip.y = horizonY;
      lip.fills = [{ type: "SOLID", color: { r: 1, g: 0.98, b: 0.94 }, opacity: preset === "dark-desk" ? 0.1 : 0.35 }];
      sceneGroup.appendChild(lip);
    }

    const horizonAO = figma.createRectangle();
    horizonAO.name = "Horizon Depth Shadow";
    horizonAO.resize(fw, 44);
    horizonAO.x = 0;
    horizonAO.y = horizonY - 22;
    horizonAO.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [0, 1, 0],
          [-1, 0, 1],
        ],
        gradientStops: [
          { position: 0, color: { r: 0, g: 0, b: 0, a: 0 } },
          { position: 0.5, color: { r: 0, g: 0, b: 0, a: preset === "dark-desk" ? 0.42 : 0.14 } },
          { position: 1, color: { r: 0, g: 0, b: 0, a: 0 } },
        ],
      },
    ];
    sceneGroup.appendChild(horizonAO);

    // 3. Subtle side-perimeter minimalist props (kept muted and tucked toward outer margins)
    if (background.showSceneProps !== false) {
      if (preset === "warm-wood") {
        // Left minimalist ceramic planter + soft eucalyptus leaf accent
        const pot = figma.createRectangle();
        pot.resize(Math.round(fw * 0.085), Math.round(fh * 0.11));
        pot.x = Math.round(fw * 0.055);
        pot.y = horizonY - Math.round(fh * 0.085);
        pot.cornerRadius = 10;
        pot.fills = [{ type: "SOLID", color: hexToRgb("#D5CCC0") }];
        pot.opacity = 0.72;
        sceneGroup.appendChild(pot);

        const sprig = figma.createEllipse();
        sprig.resize(Math.round(fw * 0.1), Math.round(fh * 0.14));
        sprig.x = Math.round(fw * 0.045);
        sprig.y = horizonY - Math.round(fh * 0.19);
        sprig.fills = [{ type: "SOLID", color: hexToRgb("#5B6E4B"), opacity: 0.48 }];
        sprig.effects = [{ type: "LAYER_BLUR", blurType: "NORMAL", radius: 6, visible: true } as BlurEffect];
        sceneGroup.appendChild(sprig);

        // Right low ceramic espresso cup & saucer
        const saucer = figma.createEllipse();
        saucer.resize(Math.round(fw * 0.095), 16);
        saucer.x = Math.round(fw * 0.85);
        saucer.y = horizonY + Math.round(fh * 0.14);
        saucer.fills = [{ type: "SOLID", color: hexToRgb("#E5DED3"), opacity: 0.85 }];
        sceneGroup.appendChild(saucer);
      } else if (preset === "dark-desk") {
        // Left subtle charcoal linen notebook edge
        const note = figma.createRectangle();
        note.resize(Math.round(fw * 0.13), Math.round(fh * 0.14));
        note.x = Math.round(fw * 0.04);
        note.y = horizonY + Math.round(fh * 0.09);
        note.cornerRadius = 6;
        note.rotation = -8;
        note.fills = [{ type: "SOLID", color: hexToRgb("#1E222A") }];
        note.strokes = [{ type: "SOLID", color: hexToRgb("#CFC9BE"), opacity: 0.25 }];
        note.strokeWeight = 1.5;
        sceneGroup.appendChild(note);
      } else if (preset === "studio-sweep") {
        // Subtle architectural plaster arch plinth behind left edge
        const arch = figma.createRectangle();
        arch.resize(Math.round(fw * 0.09), Math.round(fh * 0.22));
        arch.x = Math.round(fw * 0.055);
        arch.y = horizonY - Math.round(fh * 0.19);
        arch.topLeftRadius = 999;
        arch.topRightRadius = 999;
        arch.fills = [{ type: "SOLID", color: hexToRgb("#DDD3C5"), opacity: 0.65 }];
        arch.effects = [{ type: "LAYER_BLUR", blurType: "NORMAL", radius: 3, visible: true } as BlurEffect];
        sceneGroup.appendChild(arch);
      } else if (preset === "terrazzo") {
        // Subtle warm matte terracotta coaster + porcelain vessel silhouette
        const coaster = figma.createEllipse();
        coaster.resize(Math.round(fw * 0.095), 16);
        coaster.x = Math.round(fw * 0.055);
        coaster.y = horizonY + Math.round(fh * 0.13);
        coaster.fills = [{ type: "SOLID", color: hexToRgb("#B67D59"), opacity: 0.72 }];
        sceneGroup.appendChild(coaster);

        const vessel = figma.createRectangle();
        vessel.resize(Math.round(fw * 0.055), Math.round(fh * 0.12));
        vessel.x = Math.round(fw * 0.88);
        vessel.y = horizonY - Math.round(fh * 0.095);
        vessel.cornerRadius = 18;
        vessel.fills = [{ type: "SOLID", color: hexToRgb("#F0EAE0"), opacity: 0.78 }];
        sceneGroup.appendChild(vessel);
      }
    }

    addStudioLightingOverlay(sceneGroup, preset === "dark-desk" ? 0.12 : 0.18);
    frame.insertChild(0, sceneGroup);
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
