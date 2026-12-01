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

export interface Preset3DOptions {
  nodeId?: string;
  backNodeId?: string;
  backStyle?: "custom" | "clean" | "credit-card";
  tiltDirection?: "left" | "right" | "forward" | "center";
  tiltAngle?: number;
  trigger?: "hover" | "click";
  duration?: number;
  easing?: string;
  radiusX?: number;
  radiusY?: number;
  cardCount?: number;
  autoRotate?: boolean;
  rotationSpeed?: number;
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
    const cornerRadius = (sourceNode as any).cornerRadius || 16;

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

    // Resolve optional custom back frame (from explicit backNodeId or 2nd canvas selection)
    let customBackNode: FrameNode | ComponentNode | null = null;
    if (options.backNodeId && options.backNodeId !== sourceNode.id) {
      customBackNode = await resolveTargetNode(options.backNodeId);
    } else if (!options.backNodeId && figma.currentPage.selection.length >= 2) {
      const second = figma.currentPage.selection[1];
      if (second && second.id !== sourceNode.id) {
        if (second.type === "FRAME" || second.type === "COMPONENT") {
          customBackNode = second as any;
        }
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

// ─── Dispatcher ──────────────────────────────────────────────

export async function apply3DPreset(
  presetType: "hover-tilt" | "card-flip" | "cylindrical-carousel",
  options: Preset3DOptions = {}
): Promise<Preset3DResult> {
  switch (presetType) {
    case "hover-tilt":
      return apply3DHoverTilt(options);
    case "card-flip":
      return apply3DCardFlip(options);
    case "cylindrical-carousel":
      return apply3DCylindricalCarousel(options);
    default:
      return {
        success: false,
        presetType,
        details: [],
        error: `Unknown 3D preset: ${presetType}`,
      };
  }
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
  backSource: FrameNode | ComponentNode,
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

  if (backSource.fills && Array.isArray(backSource.fills)) {
    container.fills = JSON.parse(JSON.stringify(backSource.fills));
  } else {
    container.fills = [{ type: "SOLID", color: { r: 0.08, g: 0.1, b: 0.16 } }];
  }

  const clone = (backSource as any).clone() as SceneNode;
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
  frontSource: FrameNode | ComponentNode
): Promise<FrameNode> {
  const backFrame = figma.createFrame();
  backFrame.name = "Clean Back Face";
  backFrame.resize(cardWidth, cardHeight);
  backFrame.cornerRadius = cornerRadius;
  backFrame.clipsContent = true;

  // Match subtle card styling or clean dark slate fallback
  let isLightBg = false;
  if (frontSource.fills && Array.isArray(frontSource.fills) && frontSource.fills.length > 0) {
    const firstFill = frontSource.fills[0] as any;
    if (firstFill?.type === "SOLID" && firstFill.color) {
      const lum = 0.299 * firstFill.color.r + 0.587 * firstFill.color.g + 0.114 * firstFill.color.b;
      isLightBg = lum > 0.55;
      backFrame.fills = JSON.parse(JSON.stringify(frontSource.fills));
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

  if (frontSource.strokes && Array.isArray(frontSource.strokes)) {
    backFrame.strokes = JSON.parse(JSON.stringify(frontSource.strokes));
    if ("strokeWeight" in frontSource) {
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

async function resolveTargetNode(nodeId?: string): Promise<FrameNode | ComponentNode | null> {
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

function cloneVisuals(source: FrameNode | ComponentNode, target: FrameNode | ComponentNode) {
  target.cornerRadius = (source as any).cornerRadius || 16;
  target.clipsContent = (source as any).clipsContent || false;

  if (source.fills && Array.isArray(source.fills)) {
    target.fills = JSON.parse(JSON.stringify(source.fills));
  }
  if (source.strokes && Array.isArray(source.strokes)) {
    target.strokes = JSON.parse(JSON.stringify(source.strokes));
  }
  if ("strokeWeight" in source) {
    target.strokeWeight = (source as any).strokeWeight;
  }

  for (const child of source.children) {
    const clonedChild = child.clone();
    target.appendChild(clonedChild);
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
