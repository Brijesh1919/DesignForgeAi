/**
 * DesignForge AI — Plugin Message Protocol
 *
 * Defines all messages passed between the Plugin UI (React iframe)
 * and the Plugin Sandbox (Figma API) via postMessage.
 */

import type {
  ProcessingStage,
  PluginSettings,
  GenerationResult,
  HistoryItem,
} from "./types";

// ─── Tokens & Theme Studio Contracts ─────────────────────────

export type TokenColorCategory =
  | "primary"
  | "secondary"
  | "accent"
  | "background"
  | "surface"
  | "text"
  | "border"
  | "neutral";

export interface TokenColorItem {
  id: string;
  name: string;
  value: string; // Hex #RRGGBB
  opacity: number;
  category: TokenColorCategory;
  usageCount: number;
  sources: Array<"fill" | "stroke" | "text">;
}

export interface TokenTypographyItem {
  id: string;
  name: string;
  fontFamily: string;
  fontWeight: string;
  fontSize: number;
  lineHeight?: number;
  letterSpacing: number;
  usageCount: number;
}

export interface TokenScaleItem {
  id: string;
  name: string;
  value: number;
  usageCount: number;
}

export interface TokenShadowItem {
  id: string;
  name: string;
  usageCount: number;
  effect: {
    type: "DROP_SHADOW" | "INNER_SHADOW";
    color: string;
    offsetX: number;
    offsetY: number;
    blur: number;
    spread: number;
    opacity: number;
  };
}

export interface ExtractedDesignTokens {
  sourceNode: {
    id: string;
    name: string;
    type: string;
    width: number;
    height: number;
    nodeCount: number;
  };
  colors: TokenColorItem[];
  typography: TokenTypographyItem[];
  spacing: TokenScaleItem[];
  radii: TokenScaleItem[];
  shadows: TokenShadowItem[];
}

// ─── UI → Plugin Messages ────────────────────────────────────

export type UIToPluginMessage =
  | {
      type: "START_GENERATION";
      payload: {
        analysisJson: string; // Serialized DesignAnalysis
        imageBase64: string; // Original image for asset extraction
        settings: PluginSettings;
      };
    }
  | {
      type: "CANCEL_GENERATION";
    }
  | {
      type: "LOAD_SETTINGS";
    }
  | {
      type: "SAVE_SETTINGS";
      payload: PluginSettings;
    }
  | {
      type: "LOAD_HISTORY";
    }
  | {
      type: "DELETE_HISTORY_ITEM";
      payload: { id: string };
    }
  | {
      type: "CLEAR_HISTORY";
    }
  | {
      type: "ZOOM_TO_NODE";
      payload: { nodeId: string };
    }
  | {
      type: "EXPORT_JSON";
      payload: { analysisJson: string };
    }
  | {
      type: "RESIZE_WINDOW";
      payload: { width: number; height: number };
    }
  | {
      type: "GET_CANVAS_SELECTION";
      payload?: { requestId?: string };
    }
  | {
      type: "EXECUTE_REMOVE_BACKGROUND";
      payload?: { requestId?: string; nodeId?: string };
    }
  | {
      type: "APPLY_REMOVE_BACKGROUND_RESULT";
      payload: {
        requestId?: string;
        nodeId?: string;
        transparentBase64?: string;
        results?: Array<{ nodeId: string; transparentBase64: string }>;
      };
    }
  | {
      type: "EXECUTE_RECOLOR_THEME";
      payload: { requestId?: string };
    }
  | {
      type: "EXPORT_FRAME_CODE";
      payload?: {
        requestId?: string;
        nodeId?: string;
      };
    }
  | {
      type: "CONVERT_RESPONSIVE_FRAME";
      payload: {
        requestId?: string;
        nodeId?: string;
        targetWidth: number;
        targetName?: string;
        mode?: "smart" | "direct";
        horizontalPadding?: number;
        scaleTypography?: boolean;
        reflowGrids?: boolean;
        createNewFrame?: boolean;
      };
    }
  | {
      type: "EXECUTE_ADJUST_MOBILE_LAYOUT";
      payload?: {
        requestId?: string;
        nodeId?: string;
        viewportWidth?: number;
        horizontalPadding?: number;
        sectionSpacing?: number;
        cardSpacing?: number;
        cardCornerRadius?: number;
        cardPadding?: number;
        buttonHeight?: number;
        maxTitleFontSize?: number;
      };
    }
  | {
      type: "EXECUTE_ADD_PROTOTYPE_EFFECTS";
      payload?: {
        requestId?: string;
        nodeId?: string;
      };
    }
  | {
      type: "EXECUTE_CREATE_CAROUSEL_COMPONENT";
      payload?: {
        requestId?: string;
        nodeId?: string;
        squareSize?: number;
        mode?: "infinite_marquee" | "square";
        viewportWidth?: number;
        viewportHeight?: number;
        duration?: number;
        infinite?: boolean;
      };
    }
  | {
      type: "EXECUTE_EVAL_SCRIPT";
      payload?: {
        requestId?: string;
        code?: string;
        duplicateFirst?: boolean;
      };
    }
    | {
      type: "EXECUTE_CREATE_PRODUCT_LANDING_PAGE";
      payload?: {
        requestId?: string;
        nodeId?: string;
        startX?: number;
        startY?: number;
      };
    }
  | {
      type: "EXECUTE_ANIMATE_SCENE";
      payload?: {
        requestId?: string;
        nodeId?: string;
        startX?: number;
        startY?: number;
      };
    }
  | {
      type: "EXECUTE_FIGMA_MOTION_ANIMATION";
      payload?: {
        requestId?: string;
        nodeId?: string;
      };
    }
  | {
      type: "EXECUTE_GENERATE_NIGHT_TO_DAY";
      payload?: {
        requestId?: string;
        frameId?: string;
        duration?: number;
      };
    }
  | {
      type: "EXECUTE_CREATE_COLOR_SWITCHER";
      payload?: {
        requestId?: string;
        frameId?: string;
        cardId?: string;
      };
    }
  | {
      type: "EXECUTE_CREATE_LOADER_BUFFER";
      payload?: {
        requestId?: string;
        nodeId?: string;
        duration?: number;
      };
    }
  | {
      type: "EXPORT_NODE_PREVIEW";
      payload: {
        requestId?: string;
        nodeId: string;
      };
    }
  | {
      type: "EXPORT_CHILD_PREVIEWS";
      payload: {
        requestId?: string;
        nodeId: string;
        maxCount?: number;
      };
    }
  | {
      type: "EXECUTE_APPLY_3D_PRESET";
      payload: {
        requestId?: string;
        presetType:
          | "hover-tilt"
          | "card-flip"
          | "cylindrical-carousel"
          | "coverflow"
          | "card-deck"
          | "floating-levitate"
          | "isometric-wall";
        nodeId?: string;
        options?: {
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
        };
      };
    }
  | {
      type: "EXECUTE_CREATE_3D_MOCKUP";
      payload: {
        requestId?: string;
        nodeId?: string;
        deviceType: "iphone" | "macbook" | "ipad";
        deviceFinish?: "dark-titanium" | "natural-titanium" | "silver" | "midnight-blue" | "gold";
        pitch: number;
        yaw: number;
        elevation: number;
        shadowDepth: number;
        showGlare?: boolean;
        background?: {
          mode: "transparent" | "solid" | "gradient" | "scene" | "image";
          solidColor?: string;
          gradientStart?: string;
          gradientEnd?: string;
          gradientAngle?: number;
          scenePreset?: "dark-desk" | "warm-wood" | "studio-sweep" | "terrazzo";
          showSceneProps?: boolean;
          imageDataUrl?: string | null;
        };
      };
    }
  | {
      type: "EXECUTE_CREATE_STUDIO_3D_MOCKUP";
      payload: {
        requestId?: string;
        imageBytes: number[];
        deviceType: "iphone" | "macbook" | "ipad";
        sourceNodeId?: string;
        width?: number;
        height?: number;
        existingMockupId?: string;
        studioSettings?: Record<string, any>;
      };
    }
  | {
      type: "SCAN_DESIGN_TOKENS";
      payload?: {
        requestId?: string;
        nodeId?: string;
      };
    }
  | {
      type: "SYNC_TOKENS_TO_FIGMA";
      payload: {
        requestId?: string;
        nodeId?: string;
        tokens: ExtractedDesignTokens;
        createVariables: boolean;
        createPaintStyles: boolean;
        createTextStyles: boolean;
        createEffectStyles: boolean;
        bindToNodes: boolean;
      };
    }
  | {
      type: "APPLY_TOKEN_THEME_SWITCH";
      payload: {
        requestId?: string;
        nodeId?: string;
        mode: "dark" | "light" | "accent";
        accentHex?: string;
        sourceAccentHex?: string;
        cloneFrame?: boolean;
      };
    };

// ─── Plugin → UI Messages ────────────────────────────────────

export type PluginToUIMessage =
  | {
      type: "PROGRESS_UPDATE";
      payload: {
        stage: ProcessingStage;
        message: string;
        progress: number; // 0-100
      };
    }
  | {
      type: "GENERATION_COMPLETE";
      payload: GenerationResult;
    }
  | {
      type: "GENERATION_ERROR";
      payload: {
        message: string;
        details?: string;
      };
    }
  | {
      type: "SETTINGS_LOADED";
      payload: PluginSettings;
    }
  | {
      type: "HISTORY_LOADED";
      payload: HistoryItem[];
    }
  | {
      type: "CANVAS_SELECTION_RESULT";
      payload: {
        requestId?: string;
        previewDataUrl?: string;
        selection: Array<{
          id: string;
          name: string;
          type: string;
          width: number;
          height: number;
          layoutMode?: string;
          layoutSizingHorizontal?: string;
          layoutSizingVertical?: string;
          childrenCount: number;
          previewDataUrl?: string;
          children?: Array<{
            id: string;
            name: string;
            type: string;
            width: number;
            height: number;
          }>;
        }>;
      };
    }
  | {
      type: "CHILD_PREVIEWS_RESULT";
      payload: {
        requestId?: string;
        parentId: string;
        items: Array<{
          id: string;
          name: string;
          type: string;
          width: number;
          height: number;
          previewDataUrl?: string;
        }>;
      };
    }
  | {
      type: "REMOVE_BACKGROUND_EXPORT_READY";
      payload: {
        requestId?: string;
        nodeId?: string;
        nodeName?: string;
        imageBase64?: string;
        items?: Array<{ nodeId: string; nodeName: string; imageBase64: string }>;
      };
    }
  | {
      type: "REMOVE_BACKGROUND_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        nodeName?: string;
        error?: string;
      };
    }
  | {
      type: "RECOLOR_THEME_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        nodesUpdated?: number;
        framesCount?: number;
        error?: string;
      };
    }
  | {
      type: "FRAME_CODE_EXPORTED";
      payload: {
        requestId?: string;
        success: boolean;
        frameName: string;
        nodeId: string;
        width: number;
        height: number;
        html: string;
        css: string;
        combinedHtml: string;
        json?: string;
        nodeCount: number;
        assets?: Array<{
          filename: string;
          relativePath: string;
          base64: string;
          mimeType: string;
        }>;
        error?: string;
      };
    }
  | {
      type: "ADJUST_MOBILE_LAYOUT_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        frameName?: string;
        nodesAdjusted?: number;
        details?: string;
        error?: string;
      };
    }
  | {
      type: "ADD_PROTOTYPE_EFFECTS_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        frameName?: string;
        effectsAdded?: number;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "CREATE_CAROUSEL_COMPONENT_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        componentSetId?: string;
        instanceId?: string;
        squareSize?: number;
        slideCount?: number;
        viewportWidth?: number;
        viewportHeight?: number;
        duration?: number;
        mode?: string;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "EVAL_SCRIPT_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        data?: any;
        error?: string;
      };
    }
  | {
      type: "PRODUCT_LANDING_PAGE_CREATED";
      payload: {
        requestId?: string;
        success: boolean;
        framesCount?: number;
        rootFrameId?: string;
        error?: string;
      };
    }
  | {
      type: "ANIMATE_SCENE_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        framesCount?: number;
        rootFrameId?: string;
        error?: string;
      };
    }
  | {
      type: "FIGMA_MOTION_ANIMATION_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        results?: any;
        error?: string;
      };
    }
  | {
      type: "GENERATE_NIGHT_TO_DAY_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        frameName?: string;
        frameId?: string;
        tracksApplied?: number;
        layersCreated?: string[];
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "CREATE_COLOR_SWITCHER_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        componentSetId?: string;
        componentSetName?: string;
        instanceId?: string;
        playgroundId?: string;
        variantsCount?: number;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "CREATE_LOADER_BUFFER_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        componentSetId?: string;
        componentSetName?: string;
        motionFrameId?: string;
        instanceId?: string;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "CONVERT_RESPONSIVE_RESULT";
      payload: {
        requestId?: string;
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
      };
    }
  | {
      type: "APPLY_3D_PRESET_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        presetType?: string;
        componentSetId?: string;
        componentSetName?: string;
        instanceId?: string;
        playgroundId?: string;
        variantsCount?: number;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "CREATE_3D_MOCKUP_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        deviceType?: string;
        mockupNodeId?: string;
        mockupNodeName?: string;
        width?: number;
        height?: number;
        details?: string[];
        error?: string;
      };
    }
  | {
      type: "NOTIFICATION";
      payload: {
        type: "success" | "error" | "warning" | "info";
        message: string;
      };
    }
  | {
      type: "DESIGN_TOKENS_SCANNED";
      payload: {
        requestId?: string;
        success: boolean;
        tokens?: ExtractedDesignTokens;
        error?: string;
      };
    }
  | {
      type: "TOKENS_SYNC_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        variablesCreated: number;
        paintStylesCreated: number;
        textStylesCreated: number;
        effectStylesCreated: number;
        nodesBound: number;
        details: string[];
        error?: string;
      };
    }
  | {
      type: "TOKEN_THEME_SWITCH_RESULT";
      payload: {
        requestId?: string;
        success: boolean;
        createdFrameId?: string;
        createdFrameName?: string;
        nodesUpdated: number;
        mode: string;
        error?: string;
      };
    };

// ─── Union Type ──────────────────────────────────────────────

export type PluginMessage = UIToPluginMessage | PluginToUIMessage;
