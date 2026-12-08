/**
 * DesignForge AI — 3D Presets Generator
 *
 * 100% deterministic local math & native Figma Prototyping.
 * Generates:
 * 1. 3D Hover Tilt: Real affine 3D perspective projection matrix (pitch, yaw, foreshortening)
 * 2. 3D Card Flip: True 3D horizontal squish-to-center Smart Animate flip
 * 3. 3D Cylindrical Carousel: Horizontal 3D perspective cylinder matching UI preview
 */

import { loadFont } from "../utils/font-loader";

export type Preset3DType =
  | "hover-tilt"
  | "card-flip"
  | "cylindrical-carousel"
  | "coverflow"
  | "card-deck"
  | "floating-levitate"
  | "isometric-wall";

export interface Preset3DOptions {
  nodeId?: string;
  backNodeId?: string;
  backStyle?: "custom" | "clean" | "credit-card";
  cardNodeIds?: string[];
  unpackContainerChildren?: boolean;
  tiltDirection?: "left" | "right" | "forward" | "center";
  tiltAngle?: number;
  trigger?: "hover" | "click" | "auto";
  duration?: number;
  easing?: string;
  radiusX?: number;
  radiusY?: number;
  cardCount?: number;
  autoRotate?: boolean;
  rotationSpeed?: number;
  deckStyle?: "fan" | "wallet";
  floatHeight?: number;
  wallDirection?: "left" | "right";
  gridGap?: number;
  hoverLift?: number;
  autoPlay?: boolean;
}

export interface Preset3DResult {
  success: boolean;
  presetType: string;
  componentSetId?: string;
  componentSetName?: string;
  instanceId?: string;
  playgroundId?: string;
  variantsCount?: number;
  details: string[];
  error?: string;
}

// ─── Preset 1: 3D Hover Tilt (True Affine 3D Perspective) ────

export async function apply3DHoverTilt(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    let sourceNode = await resolveTargetNode(options.nodeId);
    if (!sourceNode) {
      sourceNode = await createFallbackCard("Feature Card", 340, 220);
      details.push("Created sample feature card on canvas for 3D Tilt preset");
    }

    const cardWidth = sourceNode.width;
    const cardHeight = sourceNode.height;
    const tiltAngle = options.tiltAngle ?? 8;
    const direction = options.tiltDirection ?? "left";
    const duration = options.duration ?? 0.35;
    const cornerRadius = typeof (sourceNode as any).cornerRadius === "number" ? (sourceNode as any).cornerRadius : 16;

    // Outer variant size with safety padding so 3D tilted edges never clip
    const padding = 44;
    const variantWidth = cardWidth + padding * 2;
    const variantHeight = cardHeight + padding * 2;

    // 1. Calculate true 3D affine matrix for Hover Tilt
    const tiltMatrix = compute3DTiltMatrix(direction, tiltAngle, cardWidth, cardHeight, padding);

    // 2. Default Variant (Component)
    const defaultComponent = figma.createComponent();
    defaultComponent.name = "State=Default";
    defaultComponent.resize(variantWidth, variantHeight);
    defaultComponent.fills = []; // transparent container
    defaultComponent.clipsContent = false;

    // Inner Card Container for Default (Identity transform, centered)
    const defaultCard = figma.createFrame();
    defaultCard.name = "Tilt Card Surface";
    defaultCard.resize(cardWidth, cardHeight);
    defaultCard.clipsContent = false;
    cloneVisuals(sourceNode, defaultCard);

    // Apply centered identity transform [[1, 0, padding], [0, 1, padding]]
    defaultCard.relativeTransform = [
      [1, 0, padding],
      [0, 1, padding],
    ];

    // Default resting shadow
    defaultCard.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.12 },
        offset: { x: 0, y: 6 },
        radius: 14,
        spread: 0,
        visible: true,
        blendMode: "NORMAL",
      },
    ];

    // Specular sheen (invisible in default state)
    const defaultSheen = createSpecularSheen(cardWidth, cardHeight, cornerRadius, direction);
    defaultSheen.opacity = 0;
    defaultCard.appendChild(defaultSheen);
    defaultComponent.appendChild(defaultCard);

    // 3. Hover Variant (Component)
    const hoverComponent = figma.createComponent();
    hoverComponent.name = "State=Hover";
    hoverComponent.resize(variantWidth, variantHeight);
    hoverComponent.fills = [];
    hoverComponent.clipsContent = false;

    // Inner Card Container for Hover (Tilted via 3D affine matrix)
    const hoverCard = figma.createFrame();
    hoverCard.name = "Tilt Card Surface";
    hoverCard.resize(cardWidth, cardHeight);
    hoverCard.clipsContent = false;
    cloneVisuals(sourceNode, hoverCard);

    // Apply true 3D affine perspective transform!
    hoverCard.relativeTransform = [
      [tiltMatrix.a, tiltMatrix.b, tiltMatrix.tx],
      [tiltMatrix.c, tiltMatrix.d, tiltMatrix.ty],
    ];

    // Directional 3D elevated drop shadows reacting to tilt angle
    const isForward = direction === "forward";
    const shadowOffsetX = direction === "right" ? -14 : direction === "left" ? 14 : 0;
    const shadowOffsetY = isForward ? 30 : 24;
    const shadowRadius = isForward ? 46 : 38;

    hoverCard.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: isForward ? 0.38 : 0.3 },
        offset: { x: shadowOffsetX, y: shadowOffsetY },
        radius: shadowRadius,
        spread: -2,
        visible: true,
        blendMode: "NORMAL",
      },
      {
        type: "DROP_SHADOW",
        color: isForward
          ? { r: 0.1, g: 0.25, b: 0.5, a: 0.22 }
          : { r: 0.25, g: 0.45, b: 1.0, a: 0.18 },
        offset: { x: shadowOffsetX * 0.4, y: isForward ? 8 : 10 },
        radius: isForward ? 14 : 20,
        spread: 0,
        visible: true,
        blendMode: "NORMAL",
      },
    ];

    // Specular sheen (active in hover state)
    const hoverSheen = createSpecularSheen(cardWidth, cardHeight, cornerRadius, direction);
    hoverSheen.opacity = 1;
    hoverCard.appendChild(hoverSheen);
    hoverComponent.appendChild(hoverCard);

    // Position variants side-by-side
    const parent = sourceNode.parent || figma.currentPage;
    defaultComponent.x = sourceNode.x + cardWidth + 80;
    defaultComponent.y = sourceNode.y;
    hoverComponent.x = defaultComponent.x + variantWidth + 40;
    hoverComponent.y = sourceNode.y;

    // Combine as Component Set
    const compSet = figma.combineAsVariants([defaultComponent, hoverComponent], parent);
    compSet.name = `3D Tilt Card — ${sourceNode.name}`;
    compSet.x = sourceNode.x + cardWidth + 80;
    compSet.y = sourceNode.y;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    // Wire prototyping reaction with Figma's official 'WHILE_HOVERING' trigger
    try {
      const hoverReaction = {
        trigger: { type: "WHILE_HOVERING" },
        actions: [
          {
            type: "NODE",
            destinationId: hoverComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration,
              easing: { type: "EASE_OUT" },
            },
          },
        ],
      };
      await (defaultComponent as any).setReactionsAsync([hoverReaction]);
      details.push(`Wired WHILE_HOVERING -> CHANGE_TO State=Hover (SMART_ANIMATE ${duration}s EASE_OUT)`);
    } catch (err: any) {
      try {
        const fallbackReaction = {
          trigger: { type: "ON_HOVER" },
          actions: [
            {
              type: "NODE",
              destinationId: hoverComponent.id,
              navigation: "CHANGE_TO",
              transition: {
                type: "SMART_ANIMATE",
                duration,
                easing: { type: "EASE_OUT" },
              },
            },
          ],
        };
        await (defaultComponent as any).setReactionsAsync([fallbackReaction]);
        details.push(`Wired ON_HOVER -> CHANGE_TO State=Hover (SMART_ANIMATE ${duration}s EASE_OUT)`);
      } catch (err2: any) {
        console.warn("[3D Presets] setReactionsAsync warning:", err2);
      }
    }

    // 4. Create Interactive Playground Frame with Flow Starting Point
    const playgroundW = variantWidth + 80;
    const playgroundH = variantHeight + 110;
    const playground = figma.createFrame();
    playground.name = `🎮 3D Tilt Playground — ${sourceNode.name}`;
    playground.resize(playgroundW, playgroundH);
    playground.x = compSet.x;
    playground.y = compSet.y + compSet.height + 60;
    playground.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.15 } }];
    playground.cornerRadius = 20;
    playground.clipsContent = true;

    try {
      const fontBold = await loadFont("Inter", "Bold");
      const fontRegular = await loadFont("Inter", "Regular");

      const badge = figma.createText();
      badge.fontName = fontBold;
      badge.characters = "3D TILT PROTOTYPE PLAYGROUND";
      badge.fontSize = 10;
      badge.fills = [{ type: "SOLID", color: { r: 0.4, g: 0.65, b: 1 } }];
      badge.x = 24;
      badge.y = 20;
      playground.appendChild(badge);

      const hint = figma.createText();
      hint.fontName = fontRegular;
      hint.characters = `Hover over card below to see realistic 3D ${direction} tilt`;
      hint.fontSize = 11;
      hint.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
      hint.x = 24;
      hint.y = 36;
      playground.appendChild(hint);
    } catch { }

    const liveInstance = defaultComponent.createInstance();
    liveInstance.name = `${sourceNode.name} (Interactive Instance)`;
    liveInstance.x = 40;
    liveInstance.y = 65;
    playground.appendChild(liveInstance);

    parent.appendChild(playground);

    try {
      const existingFlows = figma.currentPage.flowStartingPoints || [];
      figma.currentPage.flowStartingPoints = [
        ...existingFlows.filter((f) => f.nodeId !== playground.id),
        { nodeId: playground.id, name: `3D Tilt — ${sourceNode.name}` },
      ];
    } catch { }

    figma.currentPage.selection = [liveInstance];
    figma.viewport.scrollAndZoomIntoView([compSet, playground]);

    details.push(`Applied true 3D perspective affine transform (${direction} ${tiltAngle}°)`);
    details.push(`Created Component Set with Default and Hover variants`);
    details.push(`Interactive instance ready in playground frame for testing`);

    return {
      success: true,
      presetType: "hover-tilt",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: 2,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DHoverTilt:", error);
    return {
      success: false,
      presetType: "hover-tilt",
      details,
      error: error.message || String(error),
    };
  }
}

// ─── Preset 2: 3D Card Flip (True Center-Axis 3D Flip) ─────────

export async function apply3DCardFlip(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    let sourceNode = await resolveTargetNode(options.nodeId);
    if (!sourceNode) {
      sourceNode = await createFallbackCard("Feature Card", 360, 220);
      details.push("Created sample card on canvas for 3D Flip preset");
    }

    // Resolve optional custom back node (from explicit backNodeId or 2nd canvas selection)
    let customBackNode: SceneNode | null = null;
    if (options.backNodeId && options.backNodeId !== sourceNode.id) {
      customBackNode = await resolveTargetNode(options.backNodeId);
    } else if (!options.backNodeId && figma.currentPage.selection.length >= 2) {
      const second = figma.currentPage.selection[1];
      if (second && second.id !== sourceNode.id && isPresetCardNode(second)) {
        customBackNode = second;
      }
    }

    const backStyle =
      options.backStyle || (customBackNode ? "custom" : "clean");

    const cardWidth = sourceNode.width;
    const cardHeight = sourceNode.height;
    const cornerRadius = typeof (sourceNode as any).cornerRadius === "number" ? (sourceNode as any).cornerRadius : 16;
    const trigger = options.trigger ?? "click";
    const duration = options.duration ?? 0.45;
    const halfDuration = Math.max(0.12, duration * 0.5);

    // Padding for variant frame containers so elevated drop shadows never clip
    const pad = 36;
    const variantWidth = cardWidth + pad * 2;
    const variantHeight = cardHeight + pad * 2;
    const cx = variantWidth / 2;
    const cy = variantHeight / 2;

    // Edge-on state: 6px centered vertical spine with metallic bevel
    const edgeWidth = 6;
    const edgeHeight = Math.round(cardHeight * 1.05); // slight 3D perspective expansion as card turns

    const createEdgeSpine = (h: number): RectangleNode => {
      const spine = figma.createRectangle();
      spine.name = "Metallic Edge Spine";
      spine.resize(edgeWidth, h);
      spine.x = 0;
      spine.y = 0;
      spine.cornerRadius = 2;
      spine.fills = [
        {
          type: "GRADIENT_LINEAR",
          gradientTransform: [
            [0, 1, 0],
            [-1, 0, 0],
          ],
          gradientStops: [
            { position: 0, color: { r: 1, g: 1, b: 1, a: 0.95 } },
            { position: 0.25, color: { r: 0.75, g: 0.8, b: 0.9, a: 0.95 } },
            { position: 0.5, color: { r: 0.95, g: 0.97, b: 1, a: 0.95 } },
            { position: 0.75, color: { r: 0.65, g: 0.7, b: 0.8, a: 0.95 } },
            { position: 1, color: { r: 1, g: 1, b: 1, a: 0.95 } },
          ],
        },
      ];
      spine.strokes = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.6 }];
      spine.strokeWeight = 0.5;
      return spine;
    };

    // ─────────────────────────────────────────────────────────────
    // VARIANT 1: State=Front (Full width front face, centered)
    // ─────────────────────────────────────────────────────────────
    const frontComponent = figma.createComponent();
    frontComponent.name = "State=Front";
    frontComponent.resize(variantWidth, variantHeight);
    frontComponent.fills = [];
    frontComponent.clipsContent = false;

    const frontSurfaceV1 = figma.createFrame();
    frontSurfaceV1.name = "Card Surface";
    frontSurfaceV1.resize(cardWidth, cardHeight);
    frontSurfaceV1.x = pad;
    frontSurfaceV1.y = pad;
    frontSurfaceV1.clipsContent = true;
    cloneVisuals(sourceNode, frontSurfaceV1);
    frontSurfaceV1.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.16 },
        offset: { x: 0, y: 8 },
        radius: 20,
        spread: 0,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    frontComponent.appendChild(frontSurfaceV1);

    // ─────────────────────────────────────────────────────────────
    // VARIANT 2: State=Edge (To Back)
    // Front face collapses symmetrically into 6px center spine
    // ─────────────────────────────────────────────────────────────
    const edgeToBackComponent = figma.createComponent();
    edgeToBackComponent.name = "State=Edge (To Back)";
    edgeToBackComponent.resize(variantWidth, variantHeight);
    edgeToBackComponent.fills = [];
    edgeToBackComponent.clipsContent = false;

    const edgeSurfaceV2 = figma.createFrame();
    edgeSurfaceV2.name = "Card Surface";
    edgeSurfaceV2.resize(edgeWidth, edgeHeight);
    edgeSurfaceV2.x = cx - edgeWidth / 2;
    edgeSurfaceV2.y = cy - edgeHeight / 2;
    edgeSurfaceV2.cornerRadius = 2;
    edgeSurfaceV2.clipsContent = true;
    cloneVisuals(sourceNode, edgeSurfaceV2);
    edgeSurfaceV2.appendChild(createEdgeSpine(edgeHeight));
    edgeSurfaceV2.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.42 },
        offset: { x: 0, y: 22 },
        radius: 36,
        spread: -2,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    edgeToBackComponent.appendChild(edgeSurfaceV2);

    // ─────────────────────────────────────────────────────────────
    // VARIANT 3: State=Back (Full width back face, centered)
    // ─────────────────────────────────────────────────────────────
    const backComponent = figma.createComponent();
    backComponent.name = "State=Back";
    backComponent.resize(variantWidth, variantHeight);
    backComponent.fills = [];
    backComponent.clipsContent = false;

    let backSurfaceV3: FrameNode;
    if (backStyle === "custom" && customBackNode) {
      backSurfaceV3 = buildCustomBackSurface(customBackNode, cardWidth, cardHeight, cornerRadius);
      details.push(`Used "${customBackNode.name}" as custom Back face`);
    } else if (backStyle === "credit-card") {
      backSurfaceV3 = await buildCardBackFace(cardWidth, cardHeight, cornerRadius);
      details.push("Generated Credit Card (Stripe & CVV) back face");
    } else {
      backSurfaceV3 = await buildCleanBackFace(cardWidth, cardHeight, cornerRadius, sourceNode);
      details.push("Generated clean editable Back face matching card style");
    }

    backSurfaceV3.name = "Card Surface";
    backSurfaceV3.x = pad;
    backSurfaceV3.y = pad;
    backSurfaceV3.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.22 },
        offset: { x: 0, y: 14 },
        radius: 26,
        spread: -2,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    backComponent.appendChild(backSurfaceV3);

    // ─────────────────────────────────────────────────────────────
    // VARIANT 4: State=Edge (To Front)
    // Back face collapses symmetrically into 6px center spine
    // ─────────────────────────────────────────────────────────────
    const edgeToFrontComponent = figma.createComponent();
    edgeToFrontComponent.name = "State=Edge (To Front)";
    edgeToFrontComponent.resize(variantWidth, variantHeight);
    edgeToFrontComponent.fills = [];
    edgeToFrontComponent.clipsContent = false;

    const edgeSurfaceV4 = figma.createFrame();
    edgeSurfaceV4.name = "Card Surface";
    edgeSurfaceV4.resize(edgeWidth, edgeHeight);
    edgeSurfaceV4.x = cx - edgeWidth / 2;
    edgeSurfaceV4.y = cy - edgeHeight / 2;
    edgeSurfaceV4.cornerRadius = 2;
    edgeSurfaceV4.clipsContent = true;
    cloneVisuals(backSurfaceV3, edgeSurfaceV4);
    edgeSurfaceV4.appendChild(createEdgeSpine(edgeHeight));
    edgeSurfaceV4.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.42 },
        offset: { x: 0, y: 22 },
        radius: 36,
        spread: -2,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    edgeToFrontComponent.appendChild(edgeSurfaceV4);

    // Position variants side-by-side
    const rawParent = sourceNode.parent;
    const parent: BaseNode & ChildrenMixin =
      rawParent && (rawParent.type === "PAGE" || rawParent.type === "SECTION" || rawParent.type === "FRAME")
        ? (rawParent as any)
        : figma.currentPage;
    const spacing = 40;
    frontComponent.x = sourceNode.x + cardWidth + 80;
    frontComponent.y = sourceNode.y;
    edgeToBackComponent.x = frontComponent.x + variantWidth + spacing;
    edgeToBackComponent.y = sourceNode.y;
    backComponent.x = edgeToBackComponent.x + variantWidth + spacing;
    backComponent.y = sourceNode.y;
    edgeToFrontComponent.x = backComponent.x + variantWidth + spacing;
    edgeToFrontComponent.y = sourceNode.y;

    const compSet = figma.combineAsVariants(
      [frontComponent, edgeToBackComponent, backComponent, edgeToFrontComponent],
      parent
    );
    compSet.name = `3D Flip Card — ${sourceNode.name}`;
    compSet.x = sourceNode.x + cardWidth + 60;
    compSet.y = sourceNode.y;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    // Wire prototyping: Front -> Edge -> Back -> Edge -> Front
    try {
      const frontTriggerType = trigger === "hover" ? "ON_HOVER" : "ON_CLICK";

      // 1. Front -> Edge (To Back)
      const toEdgeBackReaction = {
        trigger: { type: frontTriggerType },
        actions: [
          {
            type: "NODE",
            destinationId: edgeToBackComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration: halfDuration,
              easing: { type: "EASE_IN" },
            },
          },
        ],
      };

      // 2. Edge (To Back) -> Back (chained via AFTER_TIMEOUT)
      const toBackReaction = {
        trigger: {
          type: "AFTER_TIMEOUT",
          timeout: 0.001,
        },
        actions: [
          {
            type: "NODE",
            destinationId: backComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration: halfDuration,
              easing: { type: "EASE_OUT" },
            },
          },
        ],
      };

      // 3. Back -> Edge (To Front)
      const backTriggerType = trigger === "hover" ? "MOUSE_LEAVE" : "ON_CLICK";
      const toEdgeFrontReaction = {
        trigger: { type: backTriggerType },
        actions: [
          {
            type: "NODE",
            destinationId: edgeToFrontComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration: halfDuration,
              easing: { type: "EASE_IN" },
            },
          },
        ],
      };

      const backClickReaction = {
        trigger: { type: "ON_CLICK" },
        actions: [
          {
            type: "NODE",
            destinationId: edgeToFrontComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration: halfDuration,
              easing: { type: "EASE_IN" },
            },
          },
        ],
      };

      // 4. Edge (To Front) -> Front (chained via AFTER_TIMEOUT)
      const toFrontReaction = {
        trigger: {
          type: "AFTER_TIMEOUT",
          timeout: 0.001,
        },
        actions: [
          {
            type: "NODE",
            destinationId: frontComponent.id,
            navigation: "CHANGE_TO",
            transition: {
              type: "SMART_ANIMATE",
              duration: halfDuration,
              easing: { type: "EASE_OUT" },
            },
          },
        ],
      };

      await (frontComponent as any).setReactionsAsync([toEdgeBackReaction]);
      await (edgeToBackComponent as any).setReactionsAsync([toBackReaction]);
      await (backComponent as any).setReactionsAsync(
        trigger === "hover" ? [toEdgeFrontReaction, backClickReaction] : [toEdgeFrontReaction]
      );
      await (edgeToFrontComponent as any).setReactionsAsync([toFrontReaction]);

      details.push(`Wired 4-stage 3D Center Flip: Front -> Edge -> Back -> Edge -> Front (Total ${duration}s)`);
    } catch (err: any) {
      console.warn("[3D Presets] setReactionsAsync flip warning:", err);
    }

    // Interactive Playground Frame
    const playground = figma.createFrame();
    playground.name = `🎮 3D Flip Playground — ${sourceNode.name}`;
    playground.resize(variantWidth + 80, variantHeight + 110);
    playground.x = compSet.x;
    playground.y = compSet.y + compSet.height + 60;
    playground.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.15 } }];
    playground.cornerRadius = 20;
    playground.clipsContent = true;

    try {
      const fontBold = await loadFont("Inter", "Bold");
      const fontRegular = await loadFont("Inter", "Regular");

      const badge = figma.createText();
      badge.fontName = fontBold;
      badge.characters = "3D FLIP PROTOTYPE PLAYGROUND";
      badge.fontSize = 10;
      badge.fills = [{ type: "SOLID", color: { r: 0.4, g: 0.65, b: 1 } }];
      badge.x = 24;
      badge.y = 20;
      playground.appendChild(badge);

      const hint = figma.createText();
      hint.fontName = fontRegular;
      hint.characters = trigger === "hover" ? "Hover cursor over card to watch it flip in 3D" : "Click / tap card to watch it flip in 3D";
      hint.fontSize = 11;
      hint.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
      hint.x = 24;
      hint.y = 36;
      playground.appendChild(hint);
    } catch { }

    const liveInstance = frontComponent.createInstance();
    liveInstance.name = `${sourceNode.name} (Interactive Flip)`;
    liveInstance.x = 40;
    liveInstance.y = 65;
    playground.appendChild(liveInstance);

    parent.appendChild(playground);

    try {
      const existingFlows = figma.currentPage.flowStartingPoints || [];
      figma.currentPage.flowStartingPoints = [
        ...existingFlows.filter((f) => f.nodeId !== playground.id),
        { nodeId: playground.id, name: `3D Flip — ${sourceNode.name}` },
      ];
    } catch { }

    figma.currentPage.selection = [liveInstance];
    figma.viewport.scrollAndZoomIntoView([compSet, playground]);

    details.push(`Constructed matching 4-stage center-axis 3D flip with metallic edge spine`);
    details.push(`Interactive playground ready for 1-click test`);

    return {
      success: true,
      presetType: "card-flip",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: 4,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DCardFlip:", error);
    return {
      success: false,
      presetType: "card-flip",
      details,
      error: error.message || String(error),
    };
  }
}

// ─── Preset 3: 3D Cylindrical Ring Carousel ──────────────────
// Horizontal 3D Perspective Cylinder matching preview exactly:
// Preserves exact card aspect ratio and rotates around visual center along level baseline!

export async function apply3DCylindricalCarousel(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    let sourceNode = await resolveTargetNode(options.nodeId);
    let sampleCards: SceneNode[] = [];

    const sel = figma.currentPage.selection;
    if (sel.length >= 3) {
      sampleCards = [...sel].slice(0, 6);
      details.push(`Arranging ${sampleCards.length} selected cards into horizontal 3D Carousel`);
    } else if (sourceNode) {
      // Use selected card as base and create 6 items
      sampleCards = [sourceNode];
      for (let i = 1; i < 6; i++) {
        const clone = (sourceNode as any).clone();
        clone.name = `${sourceNode.name} (Slide ${i + 1})`;
        sampleCards.push(clone);
      }
      details.push(`Duplicated selected card into 6 radial items for 3D Carousel`);
    } else {
      sampleCards = await createPolaroidCards(6);
      details.push("Generated 6 high-fidelity cards for 3D Cylindrical Ring Carousel");
    }

    const N = 6;
    while (sampleCards.length < N) {
      const clone = (sampleCards[0] as any).clone();
      sampleCards.push(clone);
    }

    // Card dimensions: preserve exact original dimensions and aspect ratio!
    const cardBaseW = sampleCards[0].width || 280;
    const cardBaseH = sampleCards[0].height || 180;

    // Horizontal cylinder radii:
    const rx = options.radiusX ? Math.min(500, Math.max(260, options.radiusX)) : 340;
    const tiltLift = options.radiusY ? Math.round((options.radiusY / 110) * 18) : 18;

    // Stage dimensions dynamically accommodating card width & radius
    const stageWidth = Math.max(980, rx * 2 + cardBaseW + 160);
    const stageHeight = Math.max(380, cardBaseH + 180);
    const cx = stageWidth / 2;
    const cy = stageHeight / 2 + 10;

    const parent = (sampleCards[0].parent as any) || figma.currentPage;
    const baseX = sampleCards[0].x;
    const baseY = sampleCards[0].y + (sampleCards[0].height || 300) + 80;

    const stepCount = 6;
    const variants: ComponentNode[] = [];

    for (let k = 0; k < stepCount; k++) {
      const variant = figma.createComponent();
      variant.name = `State=Step ${k + 1}`;
      variant.resize(stageWidth, stageHeight);
      variant.x = baseX + k * (stageWidth + 40);
      variant.y = baseY;
      variant.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.96, b: 0.98 } }];
      variant.cornerRadius = 24;
      variant.clipsContent = false;

      // Rotation offset for step k
      const offsetTheta = (k * 2 * Math.PI) / stepCount;

      const cardPlacementList: Array<{
        cardNode: SceneNode;
        z: number;
      }> = [];

      for (let i = 0; i < N; i++) {
        const theta = (i * 2 * Math.PI) / N + offsetTheta;
        const z = Math.cos(theta); // -1 (back of cylinder) to +1 (front center)

        // Depth perspective scale: 0.74x in back to 1.0x in front
        const scale = 0.74 + 0.26 * ((z + 1) / 2);

        // Center coordinates on the stage:
        // In screen coordinates (+Y is down), front cards (z > 0) are lower down on the elliptical arc
        const cxPos = cx + rx * Math.sin(theta);
        const cyPos = cy + z * tiltLift;

        // Upright cylinder cards (0 deg sideways rotation keeps all cards level and clean)
        // Subtle cylindrical yaw foreshortening on horizontal axis
        const yawDeg = -Math.sin(theta) * 14;
        const yawRad = (yawDeg * Math.PI) / 180;
        const cosYaw = Math.abs(Math.cos(yawRad));

        const scaleX = scale * cosYaw;
        const scaleY = scale;

        // Guarantees the card stays perfectly upright and centered at (cxPos, cyPos)
        const tx = cxPos - (cardBaseW * scaleX) / 2;
        const ty = cyPos - (cardBaseH * scaleY) / 2;

        // Depth opacity: back cards gently dimmed
        const opacity = z < 0 ? 0.70 + 0.30 * (z + 1) : 1.0;

        // Drop shadow reacting to depth
        const shadowBlur = 8 + 26 * ((z + 1) / 2);
        const shadowY = 4 + 16 * ((z + 1) / 2);
        const shadowAlpha = 0.08 + 0.22 * ((z + 1) / 2);

        // Persistent name "Card {i + 1}" across all variants for Smart Animate!
        const cardClone = (sampleCards[i] as any).clone();
        cardClone.name = `Card ${i + 1}`;
        cardClone.resize(cardBaseW, cardBaseH);
        cardClone.relativeTransform = [
          [scaleX, 0, tx],
          [0, scaleY, ty],
        ];
        cardClone.opacity = opacity;
        cardClone.effects = [
          {
            type: "DROP_SHADOW",
            color: { r: 0, g: 0, b: 0, a: shadowAlpha },
            offset: { x: 0, y: shadowY },
            radius: shadowBlur,
            spread: -2,
            visible: true,
            blendMode: "NORMAL",
          },
        ];

        cardPlacementList.push({
          cardNode: cardClone,
          z,
        });
      }

      // Sort by Z ascending (-1 to +1) so back cards are drawn first,
      // and front cards sit ON TOP in Figma's child stack order!
      cardPlacementList.sort((a, b) => a.z - b.z);

      for (const item of cardPlacementList) {
        variant.appendChild(item.cardNode);
      }

      parent.appendChild(variant);
      variants.push(variant);
    }

    // Combine all 6 variants into an interactive Component Set
    const compSet = figma.combineAsVariants(variants, parent);
    compSet.name = `3D Cylindrical Carousel — Interactive`;
    compSet.x = baseX;
    compSet.y = baseY;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    // Wire continuous Smart Animate loop: Step 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 1
    const autoDuration = options.duration ?? 0.85;
    for (let k = 0; k < stepCount; k++) {
      const currentVariant = variants[k];
      const nextVariant = variants[(k + 1) % stepCount];

      try {
        const autoReaction = {
          trigger: {
            type: "AFTER_TIMEOUT",
            timeout: 0.9,
          },
          actions: [
            {
              type: "NODE",
              destinationId: nextVariant.id,
              navigation: "CHANGE_TO",
              transition: {
                type: "SMART_ANIMATE",
                duration: autoDuration,
                easing: { type: "EASE_IN_AND_OUT" },
              },
            },
          ],
        };
        await (currentVariant as any).setReactionsAsync([autoReaction]);
      } catch (err: any) {
        console.warn("[3D Carousel] setReactionsAsync warning:", err);
      }
    }

    // Presentation Playground Frame with Flow Starting Point
    const playground = figma.createFrame();
    playground.name = `🎡 3D Carousel Playground — Live Preview`;
    playground.resize(stageWidth + 60, stageHeight + 110);
    playground.x = compSet.x;
    playground.y = compSet.y + compSet.height + 60;
    playground.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.15 } }];
    playground.cornerRadius = 24;
    playground.clipsContent = true;

    try {
      const fontBold = await loadFont("Inter", "Bold");
      const fontRegular = await loadFont("Inter", "Regular");

      const badge = figma.createText();
      badge.fontName = fontBold;
      badge.characters = "HORIZONTAL 3D CAROUSEL PROTOTYPE";
      badge.fontSize = 11;
      badge.fills = [{ type: "SOLID", color: { r: 0.4, g: 0.65, b: 1 } }];
      badge.x = 28;
      badge.y = 22;
      playground.appendChild(badge);

      const hint = figma.createText();
      hint.fontName = fontRegular;
      hint.characters = "Cards stand upright along horizontal baseline • Auto-rotating in 3D";
      hint.fontSize = 11;
      hint.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
      hint.x = 28;
      hint.y = 40;
      playground.appendChild(hint);
    } catch { }

    const liveInstance = variants[0].createInstance();
    liveInstance.name = "3D Carousel (Auto-Rotating Instance)";
    liveInstance.x = 30;
    liveInstance.y = 70;
    playground.appendChild(liveInstance);

    parent.appendChild(playground);

    try {
      const existingFlows = figma.currentPage.flowStartingPoints || [];
      figma.currentPage.flowStartingPoints = [
        ...existingFlows.filter((f) => f.nodeId !== playground.id),
        { nodeId: playground.id, name: "3D Carousel — Auto-Rotate" },
      ];
    } catch { }

    figma.currentPage.selection = [liveInstance];
    figma.viewport.scrollAndZoomIntoView([compSet, playground]);

    details.push(`Preserved card's exact aspect ratio (${cardBaseW} × ${cardBaseH}px)`);
    details.push(`Aligned all cards along level horizontal baseline using center-pivot affine matrix`);
    details.push(`Wired 6-step loop with AFTER_TIMEOUT -> SMART_ANIMATE (${autoDuration}s)`);
    details.push(`Playground frame ready for 1-click prototype presentation`);

    return {
      success: true,
      presetType: "cylindrical-carousel",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: stepCount,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DCylindricalCarousel:", error);
    return {
      success: false,
      presetType: "cylindrical-carousel",
      details,
      error: error.message || String(error),
    };
  }
}

// ─── Preset 4: 3D Coverflow Showcase ─────────────────────────

export async function apply3DCoverflow(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    const N = 5;
    const { cards: sampleCards, tempClones } = await collectDeckCardsWithCleanup(
      options.nodeId,
      N,
      details,
      "3D Coverflow",
      options
    );
    const cardBaseW = sampleCards[0]?.width || 280;
    const cardBaseH = sampleCards[0]?.height || 180;

    const spreadFactor = options.radiusX ? options.radiusX / 360 : 1.0;
    const spreadX = Math.round(cardBaseW * 0.62 * spreadFactor);
    const duration = options.duration ?? 0.45;
    const autoPlay = options.autoPlay ?? false;

    const stageWidth = Math.max(880, spreadX * 3 + cardBaseW + 180);
    const stageHeight = Math.max(360, cardBaseH + 160);
    const cx = stageWidth / 2;
    const cy = stageHeight / 2 + 12;

    const firstCard = sampleCards[0]!;
    const parent = getSafeCanvasParent(firstCard);
    const anchor = getSafeCanvasAnchor(firstCard, parent);
    const baseX = anchor.x;
    const baseY = anchor.y + Math.max(cardBaseH, anchor.height) + 80;

    const variants: ComponentNode[] = [];
    const wingTargets: Array<{ variantIdx: number; cardNode: SceneNode; targetIdx: number; offset: number }> = [];
    const heroSwipeZones: Array<{ variantIdx: number; prevZone: RectangleNode; nextZone: RectangleNode }> = [];

    for (let k = 0; k < N; k++) {
      const variant = figma.createComponent();
      variant.name = `State=Focus ${k + 1}`;
      variant.resize(stageWidth, stageHeight);
      variant.x = baseX + k * (stageWidth + 40);
      variant.y = baseY;
      variant.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.96, b: 0.98 } }];
      variant.cornerRadius = 24;
      variant.clipsContent = false;

      const placements: Array<{ cardNode: SceneNode; absOff: number; offset: number; targetIdx: number }> = [];

      for (let i = 0; i < N; i++) {
        // Circular shortest offset: always -2, -1, 0, +1, +2 (continuous loop!)
        const offset = ((i - k + N + Math.floor(N / 2)) % N) - Math.floor(N / 2);
        const absOff = Math.abs(offset);
        const scale = Math.max(0.62, 1.0 - absOff * 0.16);
        const cxPos = cx + offset * spreadX * (1 - absOff * 0.08);
        const cyPos = cy - absOff * 8;
        const rotDeg = -offset * 5;
        const rotRad = (rotDeg * Math.PI) / 180;
        const cosR = Math.cos(rotRad);
        const sinR = Math.sin(rotRad);

        const cardClone = cloneCardNode(sampleCards[i]!);
        cardClone.name = `Card ${i + 1}`;
        if ("rescale" in cardClone && Math.abs(scale - 1) > 0.01) {
          (cardClone as any).rescale(scale);
        }
        const cw = cardClone.width;
        const ch = cardClone.height;
        const tx = cxPos - (cosR * (cw / 2) - sinR * (ch / 2));
        const ty = cyPos - (sinR * (cw / 2) + cosR * (ch / 2));

        cardClone.relativeTransform = [
          [cosR, -sinR, tx],
          [sinR, cosR, ty],
        ];
        // Dim outermost (-2/+2) slightly so cyclic wrapping glides unobtrusively behind hero
        (cardClone as any).opacity = offset === 0 ? 1.0 : absOff === 2 ? 0.56 : 0.84;
        (cardClone as any).effects = [
          {
            type: "DROP_SHADOW",
            color: { r: 0, g: 0, b: 0, a: offset === 0 ? 0.3 : 0.14 },
            offset: { x: 0, y: offset === 0 ? 22 : 10 },
            radius: offset === 0 ? 36 : 16,
            spread: -2,
            visible: true,
            blendMode: "NORMAL",
          },
        ];

        placements.push({ cardNode: cardClone, absOff, offset, targetIdx: i });
      }

      // Draw furthest wings first, center focus card last (front-most)
      placements.sort((a, b) => b.absOff - a.absOff);
      for (const item of placements) {
        variant.appendChild(item.cardNode);
        if (item.absOff > 0) {
          wingTargets.push({ variantIdx: k, cardNode: item.cardNode, targetIdx: item.targetIdx, offset: item.offset });
        }
      }

      // Invisible Left/Right swipe zones over the hero card so dragging Left (Next) or Right (Prev) loops endlessly!
      const prevZone = figma.createRectangle();
      prevZone.name = `Swipe Prev ${k}`;
      prevZone.resize(Math.round(cardBaseW * 0.48), cardBaseH);
      prevZone.x = Math.round(cx - cardBaseW / 2);
      prevZone.y = Math.round(cy - cardBaseH / 2);
      prevZone.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.001 }];
      variant.appendChild(prevZone);

      const nextZone = figma.createRectangle();
      nextZone.name = `Swipe Next ${k}`;
      nextZone.resize(Math.round(cardBaseW * 0.52), cardBaseH);
      nextZone.x = Math.round(cx - cardBaseW * 0.02);
      nextZone.y = Math.round(cy - cardBaseH / 2);
      nextZone.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.001 }];
      variant.appendChild(nextZone);

      heroSwipeZones.push({ variantIdx: k, prevZone, nextZone });
      variants.push(variant);
    }

    tempClones.forEach((n) => {
      try { n.remove(); } catch {}
    });

    const compSet = figma.combineAsVariants(variants, parent);
    compSet.name = `3D Coverflow — Circular Loop (${N} Slides)`;
    compSet.x = baseX;
    compSet.y = baseY;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    // Wire click-to-focus on every wing card (ON_CLICK only -> smooth Smart Animate without mid-drag layer glitch)
    for (const wt of wingTargets) {
      const destVariant = variants[wt.targetIdx];
      if (!destVariant) continue;
      try {
        await (wt.cardNode as any).setReactionsAsync([
          {
            trigger: { type: "ON_CLICK" },
            actions: [
              {
                type: "NODE",
                destinationId: destVariant.id,
                navigation: "CHANGE_TO",
                transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
              },
            ],
          },
        ]);
      } catch (err) {
        console.warn("[3D Presets] Coverflow wing reaction warning:", err);
      }
    }

    // Wire bidirectional ON_DRAG on hero swipe handles (no layer-name clash -> clean timed Smart Animate!)
    for (const sz of heroSwipeZones) {
      const prevVariant = variants[(sz.variantIdx - 1 + N) % N];
      const nextVariant = variants[(sz.variantIdx + 1) % N];
      if (prevVariant) {
        try {
          await (sz.prevZone as any).setReactionsAsync([
            {
              trigger: { type: "ON_DRAG" },
              actions: [
                {
                  type: "NODE",
                  destinationId: prevVariant.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }
      if (nextVariant) {
        try {
          await (sz.nextZone as any).setReactionsAsync([
            {
              trigger: { type: "ON_DRAG" },
              actions: [
                {
                  type: "NODE",
                  destinationId: nextVariant.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }
    }

    if (autoPlay) {
      for (let k = 0; k < N; k++) {
        const cur = variants[k];
        const next = variants[(k + 1) % N];
        if (!cur || !next) continue;
        try {
          await (cur as any).setReactionsAsync([
            {
              trigger: { type: "AFTER_TIMEOUT", timeout: 1.4 },
              actions: [
                {
                  type: "NODE",
                  destinationId: next.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }
    }

    // Start on middle variant (Focus 3) so all 5 cards (-2..+2) appear fanned symmetrically at launch
    const liveInstance = (variants[2] || variants[0])!.createInstance();
    liveInstance.name = "3D Coverflow (Interactive Instance)";
    const playground = await createPresetPlayground(
      "🎮 3D Coverflow Playground",
      "3D COVERFLOW SHOWCASE",
      autoPlay
        ? "Auto-advances smoothly + drag or click slides in either direction"
        : "Drag left/right on hero OR click any angled side slide to glide smoothly",
      "3D Coverflow — Showcase",
      compSet,
      liveInstance,
      parent,
      stageWidth + 60,
      stageHeight + 110
    );

    details.push(`Built ${N}-slide 3D Coverflow Component Set (${cardBaseW} × ${cardBaseH}px)`);
    details.push(`Wired bidirectional ON_DRAG + ON_CLICK across all slides (Smart Animate ${duration}s)`);
    if (autoPlay) details.push("Enabled 1.4s continuous auto-advance loop");

    return {
      success: true,
      presetType: "coverflow",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: N,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DCoverflow:", error);
    return { success: false, presetType: "coverflow", details, error: error.message || String(error) };
  }
}

// ─── Preset 5: 3D Swipeable Card Deck / Fan Stack ────────────

export async function apply3DCardDeck(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    const N = 4;
    const { cards: sampleCards, tempClones } = await collectDeckCardsWithCleanup(
      options.nodeId,
      N,
      details,
      "3D Card Deck",
      options
    );
    const cardBaseW = sampleCards[0]?.width || 300;
    const cardBaseH = sampleCards[0]?.height || 200;

    const deckStyle = options.deckStyle ?? "fan";
    const trigger = options.trigger ?? "click";
    const duration = options.duration ?? 0.45;

    const stageWidth = Math.max(560, Math.round(cardBaseW * 2.5));
    const stageHeight = Math.max(340, cardBaseH + 160);
    const cx = stageWidth / 2 - (deckStyle === "fan" ? 20 : 0);
    const cy = stageHeight / 2 + (deckStyle === "wallet" ? 22 : 6);

    const firstCard = sampleCards[0]!;
    const parent = getSafeCanvasParent(firstCard);
    const anchor = getSafeCanvasAnchor(firstCard, parent);
    const baseX = anchor.x;
    const baseY = anchor.y + Math.max(cardBaseH, anchor.height) + 80;

    // Helper to place all 4 deck cards into a Component state cleanly
    const placeCard = (
      targetVariant: ComponentNode,
      i: number,
      cxPos: number,
      cyPos: number,
      rotDeg: number,
      scale: number,
      opacity: number,
      isHeroShadow: boolean
    ) => {
      const rotRad = (rotDeg * Math.PI) / 180;
      const cosR = Math.cos(rotRad);
      const sinR = Math.sin(rotRad);
      const cardClone = (sampleCards[i] as any).clone() as SceneNode;
      cardClone.name = `Deck Card ${i + 1}`;
      if ("rescale" in cardClone && Math.abs(scale - 1) > 0.01) {
        (cardClone as any).rescale(scale);
      }
      const cw = cardClone.width;
      const ch = cardClone.height;
      const tx = cxPos - (cosR * (cw / 2) - sinR * (ch / 2));
      const ty = cyPos - (sinR * (cw / 2) + cosR * (ch / 2));
      cardClone.relativeTransform = [
        [cosR, -sinR, tx],
        [sinR, cosR, ty],
      ];
      (cardClone as any).opacity = opacity;
      (cardClone as any).effects = [
        {
          type: "DROP_SHADOW",
          color: { r: 0, g: 0, b: 0, a: isHeroShadow ? 0.3 : 0.14 },
          offset: { x: 0, y: isHeroShadow ? 18 : 8 },
          radius: isHeroShadow ? 30 : 14,
          spread: -2,
          visible: true,
          blendMode: "NORMAL",
        },
      ];
      targetVariant.appendChild(cardClone);
    };

    const topVariants: ComponentNode[] = [];
    const dealLeftVariants: ComponentNode[] = [];
    const dealRightVariants: ComponentNode[] = [];
    const deckSwipeZones: Array<{ variantIdx: number; leftZone: RectangleNode; rightZone: RectangleNode }> = [];

    const outOffset = Math.max(150, Math.round(cardBaseW * 0.96));
    const stepDuration = Math.max(0.16, Number((duration * 0.55).toFixed(2)));

    // 1. Resting States (Top 1..4)
    for (let k = 0; k < N; k++) {
      const variant = figma.createComponent();
      variant.name = `State=Top ${k + 1}`;
      variant.resize(stageWidth, stageHeight);
      variant.x = baseX + k * (stageWidth + 32);
      variant.y = baseY;
      variant.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.96, b: 0.98 } }];
      variant.cornerRadius = 24;
      variant.clipsContent = false;

      const order: Array<{ i: number; depth: number }> = [];
      for (let i = 0; i < N; i++) {
        order.push({ i, depth: (i - k + N) % N });
      }
      order.sort((a, b) => b.depth - a.depth);
      for (const { i, depth } of order) {
        const scale = Math.max(0.76, 1.0 - depth * 0.065);
        const cxPos = deckStyle === "fan" ? cx + depth * 22 : cx;
        const cyPos = deckStyle === "fan" ? cy - depth * 6 : cy - depth * 20;
        const rotDeg = deckStyle === "fan" ? depth * 4.5 : 0;
        placeCard(variant, i, cxPos, cyPos, rotDeg, scale, Math.max(0.74, 1.0 - depth * 0.08), depth === 0);
      }

      const leftZone = figma.createRectangle();
      leftZone.name = `Deck Swipe Left ${k}`;
      leftZone.resize(Math.round(cardBaseW * 0.5), cardBaseH);
      leftZone.x = Math.round(cx - cardBaseW / 2);
      leftZone.y = Math.round(cy - cardBaseH / 2);
      leftZone.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.001 }];
      variant.appendChild(leftZone);

      const rightZone = figma.createRectangle();
      rightZone.name = `Deck Swipe Right ${k}`;
      rightZone.resize(Math.round(cardBaseW * 0.5), cardBaseH);
      rightZone.x = Math.round(cx);
      rightZone.y = Math.round(cy - cardBaseH / 2);
      rightZone.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.001 }];
      variant.appendChild(rightZone);

      deckSwipeZones.push({ variantIdx: k, leftZone, rightZone });
      topVariants.push(variant);
    }

    // 2. Left Peel-Out Keyframes (Deal Left 1..4: top card slides wide LEFT while staying ON TOP, then tucks behind)
    for (let k = 0; k < N; k++) {
      const variant = figma.createComponent();
      variant.name = `State=Deal Left ${k + 1}`;
      variant.resize(stageWidth, stageHeight);
      variant.x = baseX + k * (stageWidth + 32);
      variant.y = baseY + stageHeight + 32;
      variant.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.96, b: 0.98 } }];
      variant.cornerRadius = 24;
      variant.clipsContent = false;

      // Remaining cards advance smoothly one layer forward, with outgoing card k kept front-most & slid out LEFT!
      const nextK = (k + 1) % N;
      const order: Array<{ i: number; depth: number }> = [];
      for (let i = 0; i < N; i++) {
        if (i === k) continue;
        order.push({ i, depth: (i - nextK + N) % N });
      }
      order.sort((a, b) => b.depth - a.depth);
      for (const { i, depth } of order) {
        const scale = Math.max(0.76, 1.0 - depth * 0.065);
        const cxPos = deckStyle === "fan" ? cx + depth * 22 : cx;
        const cyPos = deckStyle === "fan" ? cy - depth * 6 : cy - depth * 20;
        const rotDeg = deckStyle === "fan" ? depth * 4.5 : 0;
        placeCard(variant, i, cxPos, cyPos, rotDeg, scale, Math.max(0.74, 1.0 - depth * 0.08), depth === 0);
      }
      // Outgoing top card glides wide LEFT (-outOffset) on top before tucking behind!
      placeCard(variant, k, cx - outOffset, cy - 14, -13, 0.92, 0.94, true);
      dealLeftVariants.push(variant);
    }

    // 3. Right Peel-Out Keyframes (Deal Right 1..4: top card slides wide RIGHT while staying ON TOP, then tucks behind — strictly front-to-back)
    for (let k = 0; k < N; k++) {
      const variant = figma.createComponent();
      variant.name = `State=Deal Right ${k + 1}`;
      variant.resize(stageWidth, stageHeight);
      variant.x = baseX + k * (stageWidth + 32);
      variant.y = baseY + (stageHeight + 32) * 2;
      variant.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.96, b: 0.98 } }];
      variant.cornerRadius = 24;
      variant.clipsContent = false;

      // Remaining cards advance smoothly one layer forward, with outgoing card k kept front-most & slid out RIGHT!
      const nextK = (k + 1) % N;
      const order: Array<{ i: number; depth: number }> = [];
      for (let i = 0; i < N; i++) {
        if (i === k) continue;
        order.push({ i, depth: (i - nextK + N) % N });
      }
      order.sort((a, b) => b.depth - a.depth);
      for (const { i, depth } of order) {
        const scale = Math.max(0.76, 1.0 - depth * 0.065);
        const cxPos = deckStyle === "fan" ? cx + depth * 22 : cx;
        const cyPos = deckStyle === "fan" ? cy - depth * 6 : cy - depth * 20;
        const rotDeg = deckStyle === "fan" ? depth * 4.5 : 0;
        placeCard(variant, i, cxPos, cyPos, rotDeg, scale, Math.max(0.74, 1.0 - depth * 0.08), depth === 0);
      }
      // Outgoing top card glides wide RIGHT (+outOffset) on top before tucking behind!
      placeCard(variant, k, cx + outOffset, cy - 14, 13, 0.92, 0.94, true);
      dealRightVariants.push(variant);
    }

    tempClones.forEach((n) => {
      try { n.remove(); } catch {}
    });

    const allVariants = [...topVariants, ...dealLeftVariants, ...dealRightVariants];
    const compSet = figma.combineAsVariants(allVariants, parent);
    compSet.name = `3D Card Deck (${deckStyle === "fan" ? "Fan" : "Wallet"})`;
    compSet.x = baseX;
    compSet.y = baseY;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    // Chain BOTH Deal Left k -> Top (k+1) and Deal Right k -> Top (k+1) via ultra-fast AFTER_TIMEOUT (strictly front-to-back)
    for (let k = 0; k < N; k++) {
      const nextTopV = topVariants[(k + 1) % N];
      for (const dealV of [dealLeftVariants[k], dealRightVariants[k]]) {
        if (!dealV || !nextTopV) continue;
        try {
          await (dealV as any).setReactionsAsync([
            {
              trigger: { type: "AFTER_TIMEOUT", timeout: 0.01 },
              actions: [
                {
                  type: "NODE",
                  destinationId: nextTopV.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration: stepDuration, easing: { type: "EASE_IN_AND_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }
    }

    if (trigger === "auto") {
      for (let k = 0; k < N; k++) {
        const cur = topVariants[k];
        const dealV = dealLeftVariants[k];
        if (!cur || !dealV) continue;
        try {
          await (cur as any).setReactionsAsync([
            {
              trigger: { type: "AFTER_TIMEOUT", timeout: 1.2 },
              actions: [
                {
                  type: "NODE",
                  destinationId: dealV.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration: stepDuration, easing: { type: "EASE_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }
    }

    for (const sz of deckSwipeZones) {
      const dealLeftV = dealLeftVariants[sz.variantIdx];
      const dealRightV = dealRightVariants[sz.variantIdx];

      const wireZone = async (zone: RectangleNode, target: ComponentNode | undefined, label: string) => {
        if (!target) return;
        const reactions: any[] = [
          {
            trigger: { type: "ON_DRAG" },
            actions: [
              {
                type: "NODE",
                destinationId: target.id,
                navigation: "CHANGE_TO",
                transition: { type: "SMART_ANIMATE", duration: stepDuration, easing: { type: "EASE_OUT" } },
              },
            ],
          },
        ];
        if (trigger !== "auto") {
          reactions.push({
            trigger: { type: "ON_CLICK" },
            actions: [
              {
                type: "NODE",
                destinationId: target.id,
                navigation: "CHANGE_TO",
                transition: { type: "SMART_ANIMATE", duration: stepDuration, easing: { type: "EASE_OUT" } },
              },
            ],
          });
        }
        try {
          await (zone as any).setReactionsAsync(reactions);
        } catch (err) {
          console.warn(`[3D Presets] Card Deck ${label} zone warning:`, err);
        }
      };

      await wireZone(sz.leftZone, dealLeftV, "Left");
      await wireZone(sz.rightZone, dealRightV, "Right");
    }

    const liveInstance = topVariants[0]!.createInstance();
    liveInstance.name = "3D Card Deck (Interactive Instance)";
    const playground = await createPresetPlayground(
      "🎮 3D Card Deck Playground",
      `3D ${deckStyle.toUpperCase()} DECK`,
      trigger === "auto"
        ? "Auto-deals front card to back + drag either side to deal front-to-back"
        : "Drag OR click either side to deal the front card smoothly to the back",
      "3D Card Deck — Interactive",
      compSet,
      liveInstance,
      parent,
      stageWidth + 60,
      stageHeight + 110
    );

    details.push(`Created ${N}-card ${deckStyle === "fan" ? "Fanned Hand" : "Vertical Wallet"} one-way front-to-back deck`);
    details.push(
      trigger === "auto"
        ? `Wired 1.2s continuous front-to-back deal loop + one-way ON_DRAG`
        : `Wired one-way front-to-back ON_DRAG + ON_CLICK peel-out & tuck-back (${duration}s)`
    );

    return {
      success: true,
      presetType: "card-deck",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: allVariants.length,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DCardDeck:", error);
    return { success: false, presetType: "card-deck", details, error: error.message || String(error) };
  }
}

// ─── Preset 6: 3D Floating / Levitation Loop ──────────────────

export async function apply3DFloatingLevitate(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    let sourceNode = await resolveTargetNode(options.nodeId);
    if (!sourceNode) {
      sourceNode = await createFallbackCard("Floating Card", 340, 220);
      details.push("Created sample card on canvas for 3D Floating Levitation");
    }

    const cardWidth = sourceNode.width;
    const cardHeight = sourceNode.height;
    const lift = options.floatHeight ?? 22;
    const duration = options.duration ?? 1.4;
    const direction = options.tiltDirection === "right" ? "right" : "left";

    const padding = 48 + Math.round(lift * 0.5);
    const variantWidth = cardWidth + padding * 2;
    const variantHeight = cardHeight + padding * 2 + 24;
    const cx = variantWidth / 2;
    const cy = variantHeight / 2;

    const buildFloatMatrix = (angleXDeg: number, angleYDeg: number, yShift: number) => {
      const ax = (angleXDeg * Math.PI) / 180;
      const ay = (angleYDeg * Math.PI) / 180;
      const a = Math.cos(ax);
      const c = Math.sin(ax);
      const b = -Math.sin(ay);
      const d = Math.cos(ay);
      const tx = cx - (a * (cardWidth / 2) + b * (cardHeight / 2));
      const ty = (cy + yShift) - (c * (cardWidth / 2) + d * (cardHeight / 2));
      return { a, b, c, d, tx, ty };
    };

    const sign = direction === "right" ? 1 : -1;
    // Both ax & ay share the direction sign for crisp CCW (Left) or CW (Right) tilt + subtle 3D depth skew
    const lowMat = buildFloatMatrix(sign * 5, sign * 2.5, Math.round(lift * 0.35));
    const highMat = buildFloatMatrix(sign * 7, sign * 4.0, -Math.round(lift * 0.65));

    // Variant 1: Float Low
    const lowComp = figma.createComponent();
    lowComp.name = "State=Float Low";
    lowComp.resize(variantWidth, variantHeight);
    lowComp.fills = [];
    lowComp.clipsContent = false;

    const lowCard = figma.createFrame();
    lowCard.name = "Levitate Surface";
    lowCard.resize(cardWidth, cardHeight);
    lowCard.clipsContent = false;
    cloneVisuals(sourceNode, lowCard);
    lowCard.relativeTransform = [
      [lowMat.a, lowMat.b, lowMat.tx],
      [lowMat.c, lowMat.d, lowMat.ty],
    ];
    lowCard.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.24 },
        offset: { x: 0, y: 16 },
        radius: 26,
        spread: -2,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    lowComp.appendChild(lowCard);

    // Variant 2: Float High
    const highComp = figma.createComponent();
    highComp.name = "State=Float High";
    highComp.resize(variantWidth, variantHeight);
    highComp.fills = [];
    highComp.clipsContent = false;

    const highCard = figma.createFrame();
    highCard.name = "Levitate Surface";
    highCard.resize(cardWidth, cardHeight);
    highCard.clipsContent = false;
    cloneVisuals(sourceNode, highCard);
    highCard.relativeTransform = [
      [highMat.a, highMat.b, highMat.tx],
      [highMat.c, highMat.d, highMat.ty],
    ];
    highCard.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.34 },
        offset: { x: sign * -6, y: 32 + Math.round(lift * 0.4) },
        radius: 44,
        spread: -4,
        visible: true,
        blendMode: "NORMAL",
      },
    ];
    highComp.appendChild(highCard);

    const parent = getSafeCanvasParent(sourceNode);
    lowComp.x = sourceNode.x + cardWidth + 80;
    lowComp.y = sourceNode.y;
    highComp.x = lowComp.x + variantWidth + 40;
    highComp.y = sourceNode.y;

    const compSet = figma.combineAsVariants([lowComp, highComp], parent);
    compSet.name = `3D Levitate — ${sourceNode.name}`;
    compSet.x = sourceNode.x + cardWidth + 60;
    compSet.y = sourceNode.y;
    compSet.paddingLeft = 24;
    compSet.paddingRight = 24;
    compSet.paddingTop = 24;
    compSet.paddingBottom = 24;

    try {
      await (lowComp as any).setReactionsAsync([
        {
          trigger: { type: "AFTER_TIMEOUT", timeout: 0.05 },
          actions: [
            {
              type: "NODE",
              destinationId: highComp.id,
              navigation: "CHANGE_TO",
              transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_IN_AND_OUT" } },
            },
          ],
        },
      ]);
      await (highComp as any).setReactionsAsync([
        {
          trigger: { type: "AFTER_TIMEOUT", timeout: 0.05 },
          actions: [
            {
              type: "NODE",
              destinationId: lowComp.id,
              navigation: "CHANGE_TO",
              transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_IN_AND_OUT" } },
            },
          ],
        },
      ]);
    } catch {}

    const liveInstance = lowComp.createInstance();
    liveInstance.name = `${sourceNode.name} (Floating Instance)`;
    const playground = await createPresetPlayground(
      `🎮 3D Levitate Playground — ${sourceNode.name}`,
      "3D FLOATING LEVITATION",
      `Auto-animating ${lift}px weightless loop (${duration}s EASE_IN_AND_OUT)`,
      `3D Levitate — ${sourceNode.name}`,
      compSet,
      liveInstance,
      parent,
      variantWidth + 80,
      variantHeight + 110
    );

    details.push(`Applied unit-column 3D isometric float (${lift}px lift)`);
    details.push(`Wired continuous EASE_IN_AND_OUT levitation loop (${duration}s per half-cycle)`);

    return {
      success: true,
      presetType: "floating-levitate",
      componentSetId: compSet.id,
      componentSetName: compSet.name,
      instanceId: liveInstance.id,
      playgroundId: playground.id,
      variantsCount: 2,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DFloatingLevitate:", error);
    return { success: false, presetType: "floating-levitate", details, error: error.message || String(error) };
  }
}

// ─── Preset 7: 3D Isometric Wall / Bento Pop ──────────────────

export async function apply3DIsometricWall(
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  const details: string[] = [];

  try {
    const sel = figma.currentPage.selection;
    let sourceCount = options.cardNodeIds?.length || sel.length;
    if (options.unpackContainerChildren && sourceCount <= 1) {
      const containerNode = options.nodeId
        ? await figma.getNodeByIdAsync(options.nodeId)
        : sel[0];
      if (containerNode && "children" in containerNode && Array.isArray((containerNode as any).children)) {
        const childCount = ((containerNode as any).children as readonly SceneNode[]).filter(
          (c) => c.visible !== false && isPresetCardNode(c) && c.width >= 8 && c.height >= 8
        ).length;
        if (childCount >= 2) sourceCount = childCount;
      }
    }
    const count = sourceCount >= 2 && sourceCount <= 4 ? 4 : 6;
    const { cards: sampleCards, tempClones } = await collectDeckCardsWithCleanup(
      options.nodeId,
      count,
      details,
      "Isometric Wall",
      options
    );
    const cardBaseW = sampleCards[0]?.width || 240;
    const cardBaseH = sampleCards[0]?.height || 160;

    const wallDir = options.wallDirection ?? "left";
    const wallAngle = Math.max(8, Math.min(38, options.tiltAngle ?? 26));
    const gap = options.gridGap ?? 22;
    const hoverLift = options.hoverLift ?? 20;
    const duration = options.duration ?? 0.3;

    const cols = count === 4 ? 2 : 3;
    const rows = 2;

    const firstCard = sampleCards[0]!;
    const parent = getSafeCanvasParent(firstCard);
    const anchor = getSafeCanvasAnchor(firstCard, parent);
    const baseX = anchor.x;
    const baseY = anchor.y + Math.max(cardBaseH, anchor.height) + 80;

    // Build an Interactive Hover-Pop Tile ComponentSet for the first card (or per card!)
    const tileVariantsSets: ComponentSetNode[] = [];
    const tileInstances: InstanceNode[] = [];

    for (let i = 0; i < sampleCards.length; i++) {
      const card = sampleCards[i]!;

      const restTile = figma.createComponent();
      restTile.name = "State=Rest";
      restTile.resize(cardBaseW, cardBaseH);
      restTile.fills = [];
      restTile.clipsContent = false;

      const restSurface = figma.createFrame();
      restSurface.name = "Tile Surface";
      restSurface.resize(cardBaseW, cardBaseH);
      restSurface.x = 0;
      restSurface.y = 0;
      cloneVisuals(card as any, restSurface);
      restSurface.effects = [
        {
          type: "DROP_SHADOW",
          color: { r: 0, g: 0, b: 0, a: 0.22 },
          offset: { x: wallDir === "left" ? 6 : -6, y: 10 },
          radius: 16,
          spread: -2,
          visible: true,
          blendMode: "NORMAL",
        },
      ];
      restTile.appendChild(restSurface);

      const popTile = figma.createComponent();
      popTile.name = "State=Popped";
      popTile.resize(cardBaseW, cardBaseH);
      popTile.fills = [];
      popTile.clipsContent = false;

      const popSurface = figma.createFrame();
      popSurface.name = "Tile Surface";
      popSurface.resize(cardBaseW, cardBaseH);
      popSurface.x = wallDir === "left" ? -Math.round(hoverLift * 0.25) : Math.round(hoverLift * 0.25);
      popSurface.y = -hoverLift;
      cloneVisuals(card as any, popSurface);
      popSurface.strokes = [{ type: "SOLID", color: { r: 0.39, g: 0.4, b: 0.95 }, opacity: 0.85 }];
      popSurface.strokeWeight = 2;
      popSurface.effects = [
        {
          type: "DROP_SHADOW",
          color: { r: 0.31, g: 0.27, b: 0.9, a: 0.5 },
          offset: { x: wallDir === "left" ? 12 : -12, y: 18 + hoverLift * 0.4 },
          radius: 28,
          spread: 0,
          visible: true,
          blendMode: "NORMAL",
        },
      ];
      popTile.appendChild(popSurface);

      restTile.x = baseX + i * (cardBaseW + 24);
      restTile.y = baseY;
      popTile.x = restTile.x;
      popTile.y = restTile.y + cardBaseH + hoverLift + 24;

      const tileSet = figma.combineAsVariants([restTile, popTile], parent);
      tileSet.name = `Isometric Tile ${i + 1}`;
      tileSet.x = baseX + i * (tileSet.width + 24);
      tileSet.y = baseY;
      tileSet.paddingTop = hoverLift + 16;
      tileSet.paddingBottom = 16;
      tileSet.paddingLeft = 16;
      tileSet.paddingRight = 16;

      let hoverWired = false;
      try {
        await (restTile as any).setReactionsAsync([
          {
            trigger: { type: "ON_HOVER" },
            actions: [
              {
                type: "NODE",
                destinationId: popTile.id,
                navigation: "CHANGE_TO",
                transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
              },
            ],
          },
        ]);
        hoverWired = true;
      } catch (hoverErr) {
        console.warn(`[3D Presets] Isometric tile ${i + 1} ON_HOVER warning:`, hoverErr);
      }

      if (!hoverWired) {
        try {
          await (restTile as any).setReactionsAsync([
            {
              trigger: { type: "MOUSE_ENTER" },
              actions: [
                {
                  type: "NODE",
                  destinationId: popTile.id,
                  navigation: "CHANGE_TO",
                  transition: { type: "SMART_ANIMATE", duration, easing: { type: "EASE_OUT" } },
                },
              ],
            },
          ]);
        } catch {}
      }

      tileVariantsSets.push(tileSet);
      tileInstances.push(restTile.createInstance());
    }

    tempClones.forEach((n) => {
      try { n.remove(); } catch {}
    });

    // Build flat Bento Grid Container, then tilt it with exact unit-column isometric matrix!
    const gridPad = hoverLift + 26;
    const cellW = cardBaseW + gap;
    const cellH = cardBaseH + gap;
    const gridW = cols * cardBaseW + (cols - 1) * gap + gridPad * 2;
    const gridH = rows * cardBaseH + (rows - 1) * gap + gridPad * 2;

    const gridPlane = figma.createFrame();
    gridPlane.name = "Isometric Bento Plane";
    gridPlane.resize(gridW, gridH);
    gridPlane.cornerRadius = 24;
    gridPlane.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 0.06 }];
    gridPlane.strokes = [{ type: "SOLID", color: { r: 0.58, g: 0.64, b: 0.72 }, opacity: 0.22 }];
    gridPlane.strokeWeight = 1;
    gridPlane.clipsContent = false;

    for (let i = 0; i < tileInstances.length; i++) {
      const inst = tileInstances[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      inst.x = gridPad + col * cellW;
      inst.y = gridPad + row * cellH;
      gridPlane.appendChild(inst);
    }

    // Unit-column Isometric Projection Matrix matching Live Preview identically!
    const sign = wallDir === "right" ? 1 : -1;
    const ax = (sign * wallAngle * Math.PI) / 180;
    const ay = (sign * Math.round(wallAngle * 1.2) * Math.PI) / 180;
    const a = Math.cos(ax);
    const c = Math.sin(ax);
    const b = -Math.sin(ay);
    const d = Math.cos(ay);

    // Exact transformed bounding box so the entire isometric grid fits comfortably inside the stage
    const corners = [
      [0, 0],
      [gridW, 0],
      [0, gridH],
      [gridW, gridH],
    ].map(([px, py]) => [a * px! + b * py!, c * px! + d * py!] as const);
    const minX = Math.min(...corners.map((pt) => pt[0]));
    const maxX = Math.max(...corners.map((pt) => pt[0]));
    const minY = Math.min(...corners.map((pt) => pt[1]));
    const maxY = Math.max(...corners.map((pt) => pt[1]));
    const projW = Math.ceil(maxX - minX);
    const projH = Math.ceil(maxY - minY);

    const stageW = projW + 140;
    const stageH = projH + 170;
    const stage = figma.createFrame();
    stage.name = `🎮 3D Isometric Wall Playground (${cols}×${rows})`;
    stage.resize(stageW, stageH);
    stage.x = baseX;
    stage.y = baseY + (tileVariantsSets[0]?.height || 300) + 60;
    stage.fills = [{ type: "SOLID", color: { r: 0.06, g: 0.08, b: 0.13 } }];
    stage.cornerRadius = 24;
    stage.clipsContent = true;

    const tx = stageW / 2 - (a * (gridW / 2) + b * (gridH / 2));
    const ty = stageH / 2 + 24 - (c * (gridW / 2) + d * (gridH / 2));
    stage.appendChild(gridPlane);
    gridPlane.relativeTransform = [
      [a, b, tx],
      [c, d, ty],
    ];

    try {
      const fontBold = await loadFont("Inter", "Bold");
      const fontRegular = await loadFont("Inter", "Regular");
      const badge = figma.createText();
      badge.fontName = fontBold;
      badge.characters = "3D ISOMETRIC BENTO WALL";
      badge.fontSize = 10;
      badge.fills = [{ type: "SOLID", color: { r: 0.45, g: 0.65, b: 1 } }];
      badge.x = 24;
      badge.y = 20;
      stage.appendChild(badge);

      const hint = figma.createText();
      hint.fontName = fontRegular;
      hint.characters = `Hover any card in Prototype mode to pop it ${hoverLift}px out of the isometric grid`;
      hint.fontSize = 11;
      hint.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
      hint.x = 24;
      hint.y = 36;
      stage.appendChild(hint);
    } catch {}

    parent.appendChild(stage);

    try {
      const existingFlows = figma.currentPage.flowStartingPoints || [];
      figma.currentPage.flowStartingPoints = [
        ...existingFlows.filter((f) => f.nodeId !== stage.id),
        { nodeId: stage.id, name: `3D Isometric Wall (${cols}×${rows})` },
      ];
    } catch {}

    figma.currentPage.selection = [stage];
    figma.viewport.scrollAndZoomIntoView([stage]);

    details.push(`Arranged ${sampleCards.length} cards into a ${cols}×${rows} 3D Isometric Wall (${wallDir})`);
    details.push(`Wired ON_HOVER -> CHANGE_TO State=Popped (+${hoverLift}px Smart Animate) on all ${sampleCards.length} tiles`);

    return {
      success: true,
      presetType: "isometric-wall",
      componentSetId: tileVariantsSets[0]?.id,
      componentSetName: `${cols}×${rows} Isometric Wall`,
      instanceId: stage.id,
      playgroundId: stage.id,
      variantsCount: sampleCards.length * 2,
      details,
    };
  } catch (error: any) {
    console.error("[3D Presets] Error in apply3DIsometricWall:", error);
    return { success: false, presetType: "isometric-wall", details, error: error.message || String(error) };
  }
}

// ─── Dispatcher ──────────────────────────────────────────────

export async function apply3DPreset(
  presetType: Preset3DType,
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  switch (presetType) {
    case "hover-tilt":
      return apply3DHoverTilt(options);
    case "card-flip":
      return apply3DCardFlip(options);
    case "cylindrical-carousel":
      return apply3DCylindricalCarousel(options);
    case "coverflow":
      return apply3DCoverflow(options);
    case "card-deck":
      return apply3DCardDeck(options);
    case "floating-levitate":
      return apply3DFloatingLevitate(options);
    case "isometric-wall":
      return apply3DIsometricWall(options);
    default:
      return {
        success: false,
        presetType,
        details: [],
        error: `Unknown 3D preset: ${presetType}`,
      };
  }
}

// ─── Shared Deck & Playground Helpers ────────────────────────

function getSafeCanvasParent(node: SceneNode): BaseNode & ChildrenMixin {
  let curr: BaseNode | null = node.parent;
  while (curr && curr.type !== "PAGE" && curr.type !== "SECTION") {
    curr = curr.parent;
  }
  if (curr && (curr.type === "PAGE" || curr.type === "SECTION")) {
    return curr as BaseNode & ChildrenMixin;
  }
  return figma.currentPage;
}

function getSafeCanvasAnchor(
  node: SceneNode,
  safeParent: BaseNode & ChildrenMixin
): { x: number; y: number; height: number } {
  let curr: BaseNode | null = node;
  while (curr && curr.parent && curr.parent !== safeParent && curr.parent.type !== "PAGE") {
    curr = curr.parent;
  }
  const target = (curr && "x" in curr ? curr : node) as SceneNode;
  return { x: target.x, y: target.y, height: target.height || 0 };
}

async function collectDeckCardsWithCleanup(
  nodeId: string | undefined,
  targetCount: number,
  details: string[],
  label: string,
  options?: Preset3DOptions
): Promise<{ cards: SceneNode[]; tempClones: SceneNode[] }> {
  const sel = figma.currentPage.selection;
  const cards: SceneNode[] = [];
  const tempClones: SceneNode[] = [];

  // Option A / Explicit card list: use explicitly provided cardNodeIds (>= 2 distinct cards)
  if (options?.cardNodeIds && options.cardNodeIds.length >= 2) {
    for (const cid of options.cardNodeIds.slice(0, targetCount)) {
      const found = await figma.getNodeByIdAsync(cid);
      if (isPresetCardNode(found)) {
        cards.push(found);
      }
    }
    if (cards.length > 0) {
      details.push(`Using ${cards.length} selected cards/items for ${label}`);
    }
  }

  // Option A fallback: live canvas multi-selection (>= 2 items) when not explicitly unpacking a single container
  if (cards.length === 0 && sel.length >= 2) {
    const picked = [...sel].filter((item) => isPresetCardNode(item)).slice(0, targetCount);
    for (const item of picked) {
      cards.push(item);
    }
    if (cards.length > 0) {
      details.push(`Using ${picked.length} selected cards for ${label}`);
    }
  }

  // Option B: Unpack visual children inside selected container Frame / Group / Section
  if (cards.length === 0 && options?.unpackContainerChildren) {
    const containerNode = nodeId ? await figma.getNodeByIdAsync(nodeId) : sel[0];
    if (containerNode && "children" in containerNode && Array.isArray((containerNode as any).children)) {
      const children = ((containerNode as any).children as readonly SceneNode[])
        .filter((c) => c.visible !== false && isPresetCardNode(c) && c.width >= 8 && c.height >= 8)
        .slice(0, targetCount);
      if (children.length >= 2) {
        cards.push(...children);
        details.push(`Extracted ${children.length} inner items from "${containerNode.name}" for ${label}`);
      }
    }
  }

  if (cards.length === 0) {
    const single = await resolveTargetNode(nodeId);
    if (single) {
      cards.push(single);
      details.push(`Duplicated "${single.name}" into ${targetCount} items for ${label}`);
    } else {
      const demos = await createPolaroidCards(targetCount);
      details.push(`Generated ${targetCount} sample cards for ${label}`);
      return { cards: demos, tempClones: demos };
    }
  }

  const baseW = cards[0]!.width || 280;
  const baseH = cards[0]!.height || 180;
  const baseCornerRaw = "cornerRadius" in cards[0]! ? (cards[0]! as any).cornerRadius : undefined;
  const baseCorner = typeof baseCornerRaw === "number" ? baseCornerRaw : cards[0]!.type === "RECTANGLE" ? 0 : 12;

  // Normalize any cards with different dimensions to match card 1's slot dimensions
  const normalized: SceneNode[] = [cards[0]!];
  for (let i = 1; i < cards.length; i++) {
    const card = cards[i]!;
    if (Math.abs(card.width - baseW) <= 2 && Math.abs(card.height - baseH) <= 2) {
      normalized.push(card);
    } else {
      const wrapper = figma.createFrame();
      wrapper.name = card.name;
      wrapper.resize(baseW, baseH);
      wrapper.clipsContent = true;
      wrapper.fills = [];
      wrapper.cornerRadius = baseCorner;
      const inner = cloneCardNode(card);
      const isSingleVisual =
        card.type === "RECTANGLE" ||
        card.type === "ELLIPSE" ||
        card.type === "POLYGON" ||
        card.type === "STAR" ||
        card.type === "VECTOR" ||
        card.type === "BOOLEAN_OPERATION";
      const fitScale = isSingleVisual
        ? Math.max(baseW / (inner.width || 1), baseH / (inner.height || 1))
        : Math.min(baseW / (inner.width || 1), baseH / (inner.height || 1));
      if ("rescale" in inner && Math.abs(fitScale - 1) > 0.01) {
        (inner as any).rescale(fitScale);
      }
      inner.x = Math.round((baseW - inner.width) / 2);
      inner.y = Math.round((baseH - inner.height) / 2);
      wrapper.appendChild(inner);
      tempClones.push(wrapper);
      normalized.push(wrapper);
    }
  }

  let idx = 0;
  while (normalized.length < targetCount) {
    const clone = cloneCardNode(normalized[idx % normalized.length]!);
    normalized.push(clone);
    tempClones.push(clone);
    idx++;
  }
  return { cards: normalized.slice(0, targetCount), tempClones };
}

async function createPresetPlayground(
  playgroundName: string,
  badgeText: string,
  hintText: string,
  flowName: string,
  compSet: ComponentSetNode,
  instance: InstanceNode,
  parent: BaseNode & ChildrenMixin,
  width: number,
  height: number
): Promise<FrameNode> {
  const playground = figma.createFrame();
  playground.name = playgroundName;
  playground.resize(width, height);
  playground.x = compSet.x;
  playground.y = compSet.y + compSet.height + 60;
  playground.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.15 } }];
  playground.cornerRadius = 20;
  playground.clipsContent = true;

  try {
    const fontBold = await loadFont("Inter", "Bold");
    const fontRegular = await loadFont("Inter", "Regular");

    const badge = figma.createText();
    badge.fontName = fontBold;
    badge.characters = badgeText;
    badge.fontSize = 10;
    badge.fills = [{ type: "SOLID", color: { r: 0.4, g: 0.65, b: 1 } }];
    badge.x = 24;
    badge.y = 20;
    playground.appendChild(badge);

    const hint = figma.createText();
    hint.fontName = fontRegular;
    hint.characters = hintText;
    hint.fontSize = 11;
    hint.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
    hint.x = 24;
    hint.y = 36;
    playground.appendChild(hint);
  } catch {}

  instance.x = 30;
  instance.y = 70;
  playground.appendChild(instance);
  parent.appendChild(playground);

  try {
    const existingFlows = figma.currentPage.flowStartingPoints || [];
    figma.currentPage.flowStartingPoints = [
      ...existingFlows.filter((f) => f.nodeId !== playground.id),
      { nodeId: playground.id, name: flowName },
    ];
  } catch {}

  figma.currentPage.selection = [instance];
  figma.viewport.scrollAndZoomIntoView([compSet, playground]);
  return playground;
}

// ─── Helper Functions ────────────────────────────────────────

/**
 * Computes a true 3D perspective affine transform matrix [[a, b, tx], [c, d, ty]]
 * for isometric hover tilt matching the plugin preview.
 */
function compute3DTiltMatrix(
  direction: "left" | "right" | "forward" | "center",
  tiltAngle: number,
  W: number,
  H: number,
  padding: number
): { a: number; b: number; c: number; d: number; tx: number; ty: number } {
  const theta = (tiltAngle * Math.PI) / 180;
  const Vw = W + padding * 2;
  const Vh = H + padding * 2;
  const cx = Vw / 2;
  const cy = Vh / 2;

  let a = 1;
  let b = 0;
  let c = 0;
  let d = 1;
  const scale = 1.04;

  if (direction === "left") {
    const gamma = -theta; // 2D roll
    const beta = theta * 1.4; // yaw
    const alpha = theta * 0.4; // pitch
    a = Math.cos(gamma) * Math.cos(beta) * scale;
    c = (Math.sin(gamma) * Math.cos(beta) + Math.sin(beta) * 0.14) * scale;
    b = (Math.cos(gamma) * Math.sin(beta) * Math.sin(alpha) - Math.sin(gamma) * Math.cos(alpha)) * scale;
    d = (Math.sin(gamma) * Math.sin(beta) * Math.sin(alpha) + Math.cos(gamma) * Math.cos(alpha)) * scale;
  } else if (direction === "right") {
    const gamma = theta;
    const beta = -theta * 1.4;
    const alpha = theta * 0.4;
    a = Math.cos(gamma) * Math.cos(beta) * scale;
    c = (Math.sin(gamma) * Math.cos(beta) + Math.sin(beta) * 0.14) * scale;
    b = (Math.cos(gamma) * Math.sin(beta) * Math.sin(alpha) - Math.sin(gamma) * Math.cos(alpha)) * scale;
    d = (Math.sin(gamma) * Math.sin(beta) * Math.sin(alpha) + Math.cos(gamma) * Math.cos(alpha)) * scale;
  } else if (direction === "forward") {
    const alpha = (tiltAngle * 1.6 * Math.PI) / 180;
    // 1. Perspective expansion of width coming closer to camera
    a = 1.06;
    // 2. Vertical foreshortening of height tilting away from vertical plane
    d = Math.cos(alpha) * 0.82;
    // 3. Dynamic 3D forward pitch isometric perspective
    const beta = (tiltAngle * 0.5 * Math.PI) / 180;
    b = -Math.sin(beta) * 0.16;
    c = Math.sin(beta) * 0.14;
  } else {
    // center
    const gamma = -theta * 0.5;
    const beta = theta * 0.8;
    const alpha = -theta * 0.8;
    a = Math.cos(gamma) * Math.cos(beta) * scale;
    c = (Math.sin(gamma) * Math.cos(beta) + Math.sin(beta) * 0.1) * scale;
    b = (Math.cos(gamma) * Math.sin(beta) * Math.sin(alpha) - Math.sin(gamma) * Math.cos(alpha)) * scale;
    d = (Math.sin(gamma) * Math.sin(beta) * Math.sin(alpha) + Math.cos(gamma) * Math.cos(alpha)) * scale;
  }

  // Centering translation so the card rotates around its visual center
  const tx = cx - (a * (W / 2) + b * (H / 2));
  const ty = cy - (c * (W / 2) + d * (H / 2));

  return { a, b, c, d, tx, ty };
}

function createSpecularSheen(
  w: number,
  h: number,
  cornerR: number,
  direction: "left" | "right" | "forward" | "center" = "left"
): RectangleNode {
  const sheen = figma.createRectangle();
  sheen.name = "3D Specular Sheen";
  sheen.resize(w, h);
  sheen.cornerRadius = cornerR;

  let gradAngle: any;
  let gradStops: any;

  if (direction === "forward") {
    // Top-to-bottom bright reflection along the forward-tilted top edge
    gradAngle = [
      [0, 1, 0],
      [-1, 0, 0],
    ];
    gradStops = [
      { position: 0, color: { r: 1, g: 1, b: 1, a: 0.38 } },
      { position: 0.22, color: { r: 1, g: 1, b: 1, a: 0.08 } },
      { position: 1, color: { r: 1, g: 1, b: 1, a: 0 } },
    ];
  } else if (direction === "right") {
    gradAngle = [
      [-0.85, 0.5, 1],
      [0.5, 0.85, 0],
    ];
    gradStops = [
      { position: 0, color: { r: 1, g: 1, b: 1, a: 0.28 } },
      { position: 0.45, color: { r: 1, g: 1, b: 1, a: 0.08 } },
      { position: 1, color: { r: 1, g: 1, b: 1, a: 0 } },
    ];
  } else {
    gradAngle = [
      [0.85, 0.5, 0],
      [-0.5, 0.85, 0],
    ];
    gradStops = [
      { position: 0, color: { r: 1, g: 1, b: 1, a: 0.28 } },
      { position: 0.45, color: { r: 1, g: 1, b: 1, a: 0.08 } },
      { position: 1, color: { r: 1, g: 1, b: 1, a: 0 } },
    ];
  }

  sheen.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: gradAngle as any,
      gradientStops: gradStops,
    },
  ];
  sheen.strokes = [
    {
      type: "SOLID",
      color: { r: 1, g: 1, b: 1 },
      opacity: direction === "forward" ? 0.45 : 0.35,
    },
  ];
  sheen.strokeWeight = 1;
  sheen.strokeAlign = "INSIDE";
  sheen.locked = true;
  sheen.constraints = { horizontal: "STRETCH", vertical: "STRETCH" };
  return sheen;
}

function buildCustomBackSurface(
  backSource: SceneNode,
  cardWidth: number,
  cardHeight: number,
  cornerRadius: number
): FrameNode {
  const container = figma.createFrame();
  container.name = "Card Surface";
  container.resize(cardWidth, cardHeight);
  container.cornerRadius =
    typeof (backSource as any).cornerRadius === "number"
      ? (backSource as any).cornerRadius
      : cornerRadius;
  container.clipsContent = true;

  if ("fills" in backSource && Array.isArray((backSource as any).fills)) {
    container.fills = JSON.parse(JSON.stringify((backSource as any).fills));
  } else {
    container.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.16 } }];
  }

  const clone = cloneCardNode(backSource);
  if (
    "rescale" in clone &&
    (Math.abs(clone.width - cardWidth) > 2 || Math.abs(clone.height - cardHeight) > 2)
  ) {
    const scale = Math.max(cardWidth / (clone.width || 1), cardHeight / (clone.height || 1));
    (clone as any).rescale(scale);
  }
  clone.x = Math.round((cardWidth - clone.width) / 2);
  clone.y = Math.round((cardHeight - clone.height) / 2);
  container.appendChild(clone);
  return container;
}

async function buildCleanBackFace(
  cardWidth: number,
  cardHeight: number,
  cornerRadius: number,
  frontSource: SceneNode
): Promise<FrameNode> {
  const backFrame = figma.createFrame();
  backFrame.name = "Clean Back Face";
  backFrame.resize(cardWidth, cardHeight);
  backFrame.cornerRadius = cornerRadius;
  backFrame.clipsContent = true;

  // Match subtle card styling or clean dark slate fallback
  let isLightBg = false;
  if ("fills" in frontSource && Array.isArray((frontSource as any).fills) && (frontSource as any).fills.length > 0) {
    const firstFill = (frontSource as any).fills[0] as any;
    if (firstFill?.type === "SOLID" && firstFill.color) {
      const lum = 0.299 * firstFill.color.r + 0.587 * firstFill.color.g + 0.114 * firstFill.color.b;
      isLightBg = lum > 0.55;
      backFrame.fills = JSON.parse(JSON.stringify((frontSource as any).fills));
    }
  }

  if (!backFrame.fills || (Array.isArray(backFrame.fills) && backFrame.fills.length === 0)) {
    backFrame.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [1, 0.35, 0],
          [-0.35, 1, 0],
        ],
        gradientStops: [
          { position: 0, color: { r: 0.11, g: 0.13, b: 0.2, a: 1 } },
          { position: 1, color: { r: 0.05, g: 0.06, b: 0.1, a: 1 } },
        ],
      },
    ];
  }

  if ("strokes" in frontSource && Array.isArray((frontSource as any).strokes)) {
    backFrame.strokes = JSON.parse(JSON.stringify((frontSource as any).strokes));
    if ("strokeWeight" in frontSource && typeof (frontSource as any).strokeWeight === "number") {
      backFrame.strokeWeight = (frontSource as any).strokeWeight;
    }
  } else {
    backFrame.strokes = [{ type: "SOLID", color: { r: 0.4, g: 0.45, b: 0.6 }, opacity: 0.25 }];
    backFrame.strokeWeight = 1;
  }

  const padX = Math.max(16, Math.round(cardWidth * 0.08));
  const padY = Math.max(16, Math.round(cardHeight * 0.1));
  const titleColor = isLightBg ? { r: 0.08, g: 0.11, b: 0.18 } : { r: 1, g: 1, b: 1 };
  const subColor = isLightBg ? { r: 0.35, g: 0.42, b: 0.52 } : { r: 0.65, g: 0.72, b: 0.84 };

  try {
    const fontRegular = await loadFont("Inter", "Regular");
    const fontBold = await loadFont("Inter", "Bold");

    const badge = figma.createFrame();
    badge.name = "Back Badge";
    badge.resize(76, 22);
    badge.cornerRadius = 11;
    badge.x = padX;
    badge.y = padY;
    badge.fills = [{ type: "SOLID", color: { r: 0.39, g: 0.4, b: 0.95 }, opacity: 0.18 }];

    const badgeLabel = figma.createText();
    badgeLabel.fontName = fontBold;
    badgeLabel.characters = "BACK";
    badgeLabel.fontSize = 9;
    badgeLabel.fills = [{ type: "SOLID", color: { r: 0.51, g: 0.55, b: 0.97 } }];
    badgeLabel.x = 22;
    badgeLabel.y = 5;
    badge.appendChild(badgeLabel);
    backFrame.appendChild(badge);

    const heading = figma.createText();
    heading.fontName = fontBold;
    heading.characters = `${frontSource.name} — Details`;
    heading.fontSize = Math.min(20, Math.max(13, Math.round(cardWidth * 0.055)));
    heading.fills = [{ type: "SOLID", color: titleColor }];
    heading.x = padX;
    heading.y = padY + 34;
    heading.resize(Math.max(80, cardWidth - padX * 2), heading.height);
    backFrame.appendChild(heading);

    const body = figma.createText();
    body.fontName = fontRegular;
    body.characters = "Customize this back face directly on your Figma canvas or select two frames to use your own design.";
    body.fontSize = Math.min(13, Math.max(10, Math.round(cardWidth * 0.036)));
    body.fills = [{ type: "SOLID", color: subColor }];
    body.x = padX;
    body.y = heading.y + heading.height + 10;
    body.resize(Math.max(80, cardWidth - padX * 2), Math.max(40, cardHeight - body.y - padY - 30));
    backFrame.appendChild(body);
  } catch { }

  return backFrame;
}

async function buildCardBackFace(
  cardWidth: number,
  cardHeight: number,
  cornerRadius: number
): Promise<FrameNode> {
  const backComponent = figma.createFrame();
  backComponent.name = "Back Face Surface";
  backComponent.resize(cardWidth, cardHeight);
  backComponent.cornerRadius = cornerRadius;
  backComponent.clipsContent = true;

  backComponent.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [1, 0.4, 0],
        [-0.4, 1, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.08, g: 0.1, b: 0.16, a: 1 } },
        { position: 1, color: { r: 0.03, g: 0.04, b: 0.08, a: 1 } },
      ],
    },
  ];

  backComponent.strokes = [
    {
      type: "SOLID",
      color: { r: 0.25, g: 0.3, b: 0.4 },
      opacity: 0.4,
    },
  ];
  backComponent.strokeWeight = 1;

  // Magnetic Stripe
  const magStripe = figma.createRectangle();
  magStripe.name = "Magnetic Stripe";
  magStripe.resize(cardWidth, Math.min(48, cardHeight * 0.22));
  magStripe.x = 0;
  magStripe.y = cardHeight * 0.12;
  magStripe.fills = [{ type: "SOLID", color: { r: 0.02, g: 0.02, b: 0.03 } }];
  backComponent.appendChild(magStripe);

  // Signature Strip
  const sigPanel = figma.createRectangle();
  sigPanel.name = "Signature Strip";
  const sigWidth = cardWidth * 0.65;
  const sigHeight = Math.min(34, cardHeight * 0.18);
  sigPanel.resize(sigWidth, sigHeight);
  sigPanel.x = cardWidth * 0.08;
  sigPanel.y = magStripe.y + magStripe.height + cardHeight * 0.08;
  sigPanel.cornerRadius = 4;
  sigPanel.fills = [{ type: "SOLID", color: { r: 0.94, g: 0.95, b: 0.96 } }];
  backComponent.appendChild(sigPanel);

  // CVV Badge
  const cvvBox = figma.createRectangle();
  cvvBox.name = "CVV Box";
  const cvvWidth = cardWidth * 0.16;
  cvvBox.resize(cvvWidth, sigHeight);
  cvvBox.x = sigPanel.x + sigWidth + 8;
  cvvBox.y = sigPanel.y;
  cvvBox.cornerRadius = 4;
  cvvBox.fills = [{ type: "SOLID", color: { r: 0.88, g: 0.9, b: 0.92 } }];
  backComponent.appendChild(cvvBox);

  try {
    const fontRegular = await loadFont("Inter", "Regular");
    const fontBold = await loadFont("Inter", "Bold");

    const cvvText = figma.createText();
    cvvText.fontName = fontBold;
    cvvText.characters = "892";
    cvvText.fontSize = 12;
    cvvText.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.1, b: 0.12 } }];
    cvvText.x = cvvBox.x + 8;
    cvvText.y = cvvBox.y + (sigHeight - 14) / 2;
    backComponent.appendChild(cvvText);

    const noticeText = figma.createText();
    noticeText.fontName = fontRegular;
    noticeText.characters = "AUTHORIZED SIGNATURE • NOT VALID UNLESS SIGNED";
    noticeText.fontSize = 7;
    noticeText.fills = [{ type: "SOLID", color: { r: 0.55, g: 0.6, b: 0.68 } }];
    noticeText.x = sigPanel.x;
    noticeText.y = sigPanel.y + sigHeight + 6;
    backComponent.appendChild(noticeText);

    const brandText = figma.createText();
    brandText.fontName = fontBold;
    brandText.characters = "DESIGNFORGE 3D";
    brandText.fontSize = 10;
    brandText.fills = [{ type: "SOLID", color: { r: 0.45, g: 0.5, b: 0.6 } }];
    brandText.x = cardWidth * 0.08;
    brandText.y = cardHeight - 24;
    backComponent.appendChild(brandText);
  } catch { }

  // Hologram Chip
  const holo = figma.createRectangle();
  holo.name = "Hologram Chip";
  holo.resize(32, 24);
  holo.cornerRadius = 4;
  holo.x = cardWidth - 52;
  holo.y = cardHeight - 34;
  holo.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.7, 0.7, 0],
        [-0.7, 0.7, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.4, g: 0.8, b: 1, a: 0.8 } },
        { position: 0.5, color: { r: 0.9, g: 0.4, b: 1, a: 0.8 } },
        { position: 1, color: { r: 1, g: 0.8, b: 0.3, a: 0.8 } },
      ],
    },
  ];
  backComponent.appendChild(holo);

  return backComponent;
}

const PRESET_CONTAINER_TYPES = new Set([
  "FRAME",
  "COMPONENT",
  "INSTANCE",
  "GROUP",
]);

const PRESET_CARD_TYPES = new Set([
  "FRAME",
  "COMPONENT",
  "INSTANCE",
  "GROUP",
  "RECTANGLE",
  "ELLIPSE",
  "POLYGON",
  "STAR",
  "VECTOR",
  "BOOLEAN_OPERATION",
]);

function isPresetCardNode(node: BaseNode | null | undefined): node is SceneNode {
  return Boolean(node && PRESET_CARD_TYPES.has(node.type));
}

function cloneCardNode(node: SceneNode): SceneNode {
  return node.type === "COMPONENT"
    ? (node as ComponentNode).createInstance()
    : (node as any).clone();
}

async function resolveTargetNode(nodeId?: string): Promise<SceneNode | null> {
  if (nodeId) {
    const node = await figma.getNodeByIdAsync(nodeId);
    if (isPresetCardNode(node)) {
      return node;
    }
  }

  const selection = figma.currentPage.selection;
  const first = selection[0];
  if (first) {
    if (PRESET_CONTAINER_TYPES.has(first.type)) {
      return first;
    }
    let curr: BaseNode | null = first.parent;
    while (curr && curr.type !== "PAGE" && curr.type !== "DOCUMENT") {
      if (PRESET_CONTAINER_TYPES.has(curr.type)) {
        return curr as SceneNode;
      }
      curr = curr.parent;
    }
    if (isPresetCardNode(first)) {
      return first;
    }
  }

  return null;
}

function cloneVisuals(source: SceneNode, target: FrameNode | ComponentNode) {
  const rawRadius = "cornerRadius" in source ? (source as any).cornerRadius : undefined;
  if (typeof rawRadius === "number") {
    target.cornerRadius = rawRadius;
  } else if ("topLeftRadius" in source && typeof (source as any).topLeftRadius === "number") {
    target.topLeftRadius = (source as any).topLeftRadius;
    target.topRightRadius = (source as any).topRightRadius ?? 0;
    target.bottomLeftRadius = (source as any).bottomLeftRadius ?? 0;
    target.bottomRightRadius = (source as any).bottomRightRadius ?? 0;
  } else {
    target.cornerRadius = source.type === "RECTANGLE" ? 0 : 16;
  }
  target.clipsContent = "clipsContent" in source ? Boolean((source as any).clipsContent) : true;

  if (source.type === "GROUP" || (!("children" in source) && source.type !== "RECTANGLE")) {
    target.fills = [];
    const clonedNode = cloneCardNode(source);
    clonedNode.x = 0;
    clonedNode.y = 0;
    target.appendChild(clonedNode);
    return;
  }

  if ("fills" in source && Array.isArray((source as any).fills)) {
    target.fills = JSON.parse(JSON.stringify((source as any).fills));
  }
  if ("strokes" in source && Array.isArray((source as any).strokes)) {
    target.strokes = JSON.parse(JSON.stringify((source as any).strokes));
  }
  if ("strokeWeight" in source && typeof (source as any).strokeWeight === "number") {
    target.strokeWeight = (source as any).strokeWeight;
  }

  if ("children" in source && Array.isArray((source as any).children)) {
    for (const child of (source as any).children as readonly SceneNode[]) {
      const clonedChild = cloneCardNode(child);
      target.appendChild(clonedChild);
    }
  }
}

async function createFallbackCard(
  title: string,
  width: number,
  height: number
): Promise<FrameNode> {
  const frame = figma.createFrame();
  frame.name = title;
  frame.resize(width, height);
  frame.cornerRadius = 20;
  frame.clipsContent = true;

  frame.fills = [
    {
      type: "GRADIENT_LINEAR",
      gradientTransform: [
        [0.8, 0.6, 0],
        [-0.6, 0.8, 0],
      ],
      gradientStops: [
        { position: 0, color: { r: 0.12, g: 0.15, b: 0.22, a: 1 } },
        { position: 1, color: { r: 0.06, g: 0.08, b: 0.12, a: 1 } },
      ],
    },
  ];

  frame.strokes = [
    {
      type: "SOLID",
      color: { r: 0.35, g: 0.45, b: 0.65 },
      opacity: 0.4,
    },
  ];
  frame.strokeWeight = 1;

  const orb = figma.createEllipse();
  orb.name = "Glow Orb";
  orb.resize(180, 180);
  orb.x = width - 110;
  orb.y = -40;
  orb.fills = [{ type: "SOLID", color: { r: 0.25, g: 0.5, b: 1 } }];
  orb.effects = [
    {
      type: "LAYER_BLUR",
      radius: 60,
      visible: true,
    },
  ];
  frame.appendChild(orb);

  try {
    const fontBold = await loadFont("Inter", "Bold");
    const fontRegular = await loadFont("Inter", "Regular");

    const badge = figma.createFrame();
    badge.name = "Badge";
    badge.resize(80, 24);
    badge.cornerRadius = 12;
    badge.x = 24;
    badge.y = 24;
    badge.fills = [{ type: "SOLID", color: { r: 0.2, g: 0.45, b: 1, a: 0.25 } }];

    const badgeText = figma.createText();
    badgeText.fontName = fontBold;
    badgeText.characters = "3D CARD";
    badgeText.fontSize = 9;
    badgeText.fills = [{ type: "SOLID", color: { r: 0.4, g: 0.7, b: 1 } }];
    badgeText.x = 16;
    badgeText.y = 6;
    badge.appendChild(badgeText);
    frame.appendChild(badge);

    const titleText = figma.createText();
    titleText.fontName = fontBold;
    titleText.characters = "Platinum Elite";
    titleText.fontSize = 20;
    titleText.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    titleText.x = 24;
    titleText.y = height - 76;
    frame.appendChild(titleText);

    const subText = figma.createText();
    subText.fontName = fontRegular;
    subText.characters = "•••• 4829  |  EXP 09/29";
    subText.fontSize = 11;
    subText.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.65, b: 0.75 } }];
    subText.x = 24;
    subText.y = height - 42;
    frame.appendChild(subText);
  } catch { }

  figma.currentPage.appendChild(frame);
  return frame;
}

async function createPolaroidCards(count: number): Promise<FrameNode[]> {
  const cards: FrameNode[] = [];
  const palette = [
    { title: "Mountain Peak", icon: "🏔️", g0: { r: 0.2, g: 0.5, b: 0.95 }, g1: { r: 0.1, g: 0.3, b: 0.75 } },
    { title: "Sunset Fire", icon: "🌅", g0: { r: 0.95, g: 0.55, b: 0.2 }, g1: { r: 0.85, g: 0.3, b: 0.1 } },
    { title: "Pine Forest", icon: "🌲", g0: { r: 0.2, g: 0.75, b: 0.5 }, g1: { r: 0.1, g: 0.5, b: 0.3 } },
    { title: "Campfire Light", icon: "🔥", g0: { r: 0.95, g: 0.35, b: 0.3 }, g1: { r: 0.75, g: 0.15, b: 0.15 } },
    { title: "Ocean Wave", icon: "🌊", g0: { r: 0.1, g: 0.75, b: 0.85 }, g1: { r: 0.05, g: 0.5, b: 0.65 } },
    { title: "Starry Night", icon: "✨", g0: { r: 0.55, g: 0.4, b: 0.95 }, g1: { r: 0.35, g: 0.2, b: 0.75 } },
  ];

  for (let i = 0; i < count; i++) {
    const p = palette[i % palette.length];
    const card = figma.createFrame();
    card.name = `Memory Polaroid ${i + 1}`;
    card.resize(160, 205);
    card.cornerRadius = 10;
    card.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    card.strokes = [{ type: "SOLID", color: { r: 0.88, g: 0.9, b: 0.92 } }];
    card.strokeWeight = 1;

    // Photo Area
    const photo = figma.createFrame();
    photo.name = "Photo Image";
    photo.resize(140, 145);
    photo.x = 10;
    photo.y = 10;
    photo.cornerRadius = 6;
    photo.clipsContent = true;
    photo.fills = [
      {
        type: "GRADIENT_LINEAR",
        gradientTransform: [
          [0.8, 0.6, 0],
          [-0.6, 0.8, 0],
        ],
        gradientStops: [
          { position: 0, color: { ...p.g0, a: 1 } },
          { position: 1, color: { ...p.g1, a: 1 } },
        ],
      },
    ];

    try {
      const font = await loadFont("Inter", "Regular");
      const icon = figma.createText();
      icon.fontName = font;
      icon.characters = p.icon;
      icon.fontSize = 32;
      icon.x = 54;
      icon.y = 56;
      photo.appendChild(icon);
    } catch { }

    card.appendChild(photo);

    // Caption
    try {
      const fontBold = await loadFont("Inter", "Bold");
      const caption = figma.createText();
      caption.fontName = fontBold;
      caption.characters = p.title;
      caption.fontSize = 11;
      caption.fills = [{ type: "SOLID", color: { r: 0.2, g: 0.25, b: 0.32 } }];
      caption.x = 12;
      caption.y = 168;
      card.appendChild(caption);
    } catch { }

    cards.push(card);
  }

  return cards;
}
