/**
 * DesignForge AI — Dual-Mode 3D Device Mockup Studio
 *
 * Mode 1: 🎬 3D Studio (WebGL / Three.js)
 *  - Photorealistic 3D hardware models (iPhone 16 Pro, MacBook Pro, iPad Pro)
 *  - True perspective depth, side buttons, USB-C ports, keyboard keys, back cameras
 *  - Any 360° camera angle (Pitch, Yaw, Roll, Zoom, Lid Open Angle) + Hardware Finishes
 *  - 1-Click Screen Sync via Figma pluginData
 *
 * Mode 2: ❖ Live Vector (Component)
 *  - Native Figma editable Component + auto-updating live Instance inside adaptive chassis
 *
 * Both modes support full Background customization:
 *  Transparent, Solid Color, Studio Gradients, 3D Desk Scenes, and Custom Image.
 */

import React, { useState, useEffect, useRef } from "react";
import { useFigmaMessages } from "../hooks/useFigmaMessages";
import { calculateMockupTransform } from "../../shared/mockup-transform";
import {
  ThreeDDeviceStage,
  ThreeDStageHandle,
  DeviceType,
  DeviceFinish,
  BackgroundConfig,
  BackgroundMode,
  StudioScenePreset,
} from "./ThreeDDeviceStage";

interface SelectedFrameInfo {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  childrenCount: number;
  previewDataUrl?: string;
}

interface StudioMeta {
  existingMockupId: string;
  sourceNodeId?: string;
  sourceNodeName?: string;
  sourceNodeWidth?: number;
  sourceNodeHeight?: number;
  deviceType?: DeviceType;
  studioSettings?: any;
}

const SOLID_SWATCHES = ["#0B0F19", "#FFFFFF", "#1E293B", "#F5EFE6", "#18181B", "#312E81"];

const GRADIENT_PRESETS = [
  { label: "Dark Studio", start: "#1E2235", end: "#090B10", angle: 145 },
  { label: "Indigo Glow", start: "#312E81", end: "#0F172A", angle: 135 },
  { label: "Warm Sunset", start: "#F97316", end: "#7C2D12", angle: 135 },
  { label: "Clean Mist", start: "#E2E8F0", end: "#94A3B8", angle: 160 },
];

const FINISH_OPTIONS: { id: DeviceFinish; label: string; color: string }[] = [
  { id: "dark-titanium", label: "Black Ti", color: "#252830" },
  { id: "natural-titanium", label: "Natural", color: "#9b968e" },
  { id: "silver", label: "Silver", color: "#d8dce3" },
  { id: "midnight-blue", label: "Blue Ti", color: "#2a334a" },
  { id: "gold", label: "Desert", color: "#cab08a" },
];

const VECTOR_CSS_PALETTE: Record<
  DeviceFinish,
  { shell: string; rim: string; btn: string; deck: string; lip: string; text: string }
> = {
  "dark-titanium": {
    shell: "linear-gradient(135deg, #333842 0%, #1C1E25 50%, #0F1116 100%)",
    rim: "rgba(180, 192, 212, 0.42)",
    btn: "linear-gradient(180deg, #525967 0%, #262A33 100%)",
    deck: "linear-gradient(180deg, #323742 0%, #1A1D24 100%)",
    lip: "linear-gradient(90deg, #16181F 0%, #373D4A 30%, #373D4A 70%, #16181F 100%)",
    text: "#64748B",
  },
  "natural-titanium": {
    shell: "linear-gradient(135deg, #BDB7AE 0%, #8E8880 50%, #68635D 100%)",
    rim: "rgba(244, 240, 234, 0.72)",
    btn: "linear-gradient(180deg, #DCD6CD 0%, #928C84 100%)",
    deck: "linear-gradient(180deg, #ACA69D 0%, #7C7770 100%)",
    lip: "linear-gradient(90deg, #69645E 0%, #C6C0B7 30%, #C6C0B7 70%, #69645E 100%)",
    text: "#5C5852",
  },
  silver: {
    shell: "linear-gradient(135deg, #F1F4F8 0%, #CFD5DF 50%, #AAB3C2 100%)",
    rim: "rgba(255, 255, 255, 0.9)",
    btn: "linear-gradient(180deg, #FFFFFF 0%, #BEC6D3 100%)",
    deck: "linear-gradient(180deg, #E3E7EE 0%, #BCC3CF 100%)",
    lip: "linear-gradient(90deg, #9EA6B5 0%, #F1F4F8 30%, #F1F4F8 70%, #9EA6B5 100%)",
    text: "#64748B",
  },
  "midnight-blue": {
    shell: "linear-gradient(135deg, #354363 0%, #1E273D 50%, #101624 100%)",
    rim: "rgba(148, 174, 224, 0.45)",
    btn: "linear-gradient(180deg, #536691 0%, #26314A 100%)",
    deck: "linear-gradient(180deg, #2E3A57 0%, #192033 100%)",
    lip: "linear-gradient(90deg, #131826 0%, #3E4D70 30%, #3E4D70 70%, #131826 100%)",
    text: "#7B8CA8",
  },
  gold: {
    shell: "linear-gradient(135deg, #E2CFAF 0%, #BA9E78 50%, #8C7354 100%)",
    rim: "rgba(255, 239, 214, 0.72)",
    btn: "linear-gradient(180deg, #F2DEC0 0%, #AE926C 100%)",
    deck: "linear-gradient(180deg, #D5BE9A 0%, #9E8360 100%)",
    lip: "linear-gradient(90deg, #8B7253 0%, #E7D2B0 30%, #E7D2B0 70%, #8B7253 100%)",
    text: "#6E5B45",
  },
};

export const Mockup3DView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();
  const stageRef = useRef<ThreeDStageHandle>(null);

  // Dual Render Mode
  const [renderMode, setRenderMode] = useState<"studio" | "vector">("studio");

  // Selection & Sync Metadata
  const [selectedFrame, setSelectedFrame] = useState<SelectedFrameInfo | null>(null);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [linkedStudioMeta, setLinkedStudioMeta] = useState<StudioMeta | null>(null);

  // Device & Finish
  const [deviceType, setDeviceType] = useState<DeviceType>("iphone");
  const [deviceFinish, setDeviceFinish] = useState<DeviceFinish>("natural-titanium");
  const [laptopLidAngle, setLaptopLidAngle] = useState<number>(110);

  // Camera & Transform Controls
  const [pitch, setPitch] = useState<number>(8);
  const [yaw, setYaw] = useState<number>(-26);
  const [roll, setRoll] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1.0);
  const [elevation, setElevation] = useState<number>(16);
  const [shadowDepth, setShadowDepth] = useState<number>(65);
  const [showGlare, setShowGlare] = useState<boolean>(true);

  // Background Configuration
  const [background, setBackground] = useState<BackgroundConfig>({
    mode: "transparent",
    solidColor: "#0F172A",
    gradientStart: "#1E2235",
    gradientEnd: "#090B10",
    gradientAngle: 145,
    scenePreset: "dark-desk",
    showSceneProps: true,
    imageDataUrl: null,
  });

  // Vector Preview Drag-to-Orbit Tracking
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; startPitch: number; startYaw: number }>({
    x: 0,
    y: 0,
    startPitch: 0,
    startYaw: 0,
  });

  // Status
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [result, setResult] = useState<{
    success: boolean;
    deviceType?: string;
    mockupNodeId?: string;
    mockupNodeName?: string;
    componentId?: string;
    componentName?: string;
    details?: string[];
    error?: string;
  } | null>(null);

  // Request canvas selection on mount
  useEffect(() => {
    sendMessage({ type: "GET_CANVAS_SELECTION" });
  }, [sendMessage]);

  // Listen for canvas selection & mockup results
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;

      if (msg.type === "CANVAS_SELECTION_RESULT") {
        const selection = msg.payload?.selection || [];
        const previewUrl = msg.payload?.previewDataUrl || selection[0]?.previewDataUrl || null;
        const studioMeta: StudioMeta | undefined = msg.payload?.studioMeta;

        if (studioMeta) {
          // User clicked an existing 3D Studio Mockup on canvas -> load linked source texture + saved camera
          setLinkedStudioMeta(studioMeta);
          setRenderMode("studio");
          if (previewUrl) setSelectedPreviewUrl(previewUrl);
          if (studioMeta.deviceType) setDeviceType(studioMeta.deviceType);
          const s = studioMeta.studioSettings;
          if (s) {
            if (typeof s.pitch === "number") setPitch(s.pitch);
            if (typeof s.yaw === "number") setYaw(s.yaw);
            if (typeof s.roll === "number") setRoll(s.roll);
            if (typeof s.zoom === "number") setZoom(s.zoom);
            if (typeof s.elevation === "number") setElevation(s.elevation);
            if (typeof s.shadowDepth === "number") setShadowDepth(s.shadowDepth);
            if (typeof s.showGlare === "boolean") setShowGlare(s.showGlare);
            if (typeof s.laptopLidAngle === "number") setLaptopLidAngle(s.laptopLidAngle);
            if (s.deviceFinish) setDeviceFinish(s.deviceFinish);
            if (s.background) setBackground((prev) => ({ ...prev, ...s.background }));
          }
          if (studioMeta.sourceNodeId) {
            setSelectedFrame({
              id: studioMeta.sourceNodeId,
              name: studioMeta.sourceNodeName || "Linked Screen",
              type: "FRAME",
              width: studioMeta.sourceNodeWidth || 393,
              height: studioMeta.sourceNodeHeight || 852,
              childrenCount: 0,
            });
          }
          return;
        }

        setLinkedStudioMeta(null);

        if (selection.length > 0) {
          const picked = selection[0];
          if (typeof picked.name === "string" && picked.name.startsWith("3D Mockup — ")) {
            return;
          }

          setSelectedPreviewUrl(previewUrl);
          setSelectedFrame(picked);
          if (picked.width > picked.height) {
            setDeviceType("macbook");
          } else if (picked.width >= 700) {
            setDeviceType("ipad");
          } else {
            setDeviceType("iphone");
          }
        } else {
          setSelectedPreviewUrl(null);
          setSelectedFrame(null);
        }
      } else if (msg.type === "CREATE_3D_MOCKUP_RESULT") {
        setIsGenerating(false);
        setResult(msg.payload);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Vector Preview mouse drag
  useEffect(() => {
    if (!isDragging) return;
    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setYaw(Math.max(-45, Math.min(45, Math.round(dragStartRef.current.startYaw + dx * 0.4))));
      setPitch(Math.max(-30, Math.min(30, Math.round(dragStartRef.current.startPitch - dy * 0.35))));
    };
    const onMouseUp = () => setIsDragging(false);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging]);

  const handleVectorMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, startPitch: pitch, startYaw: yaw };
  };

  // Switch modes smoothly (clamping pitch/yaw when entering vector affine mode)
  const handleSwitchMode = (mode: "studio" | "vector") => {
    setRenderMode(mode);
    if (mode === "vector") {
      setPitch((p) => Math.max(-30, Math.min(30, p)));
      setYaw((y) => Math.max(-45, Math.min(45, y)));
    }
  };

  // Upload custom background image
  const handleBgImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (dataUrl) {
        setBackground((prev) => ({ ...prev, mode: "image", imageDataUrl: dataUrl }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (existingMockupId?: string) => {
    setIsGenerating(true);
    setResult(null);

    if (renderMode === "studio" && stageRef.current) {
      try {
        const pngBytes = await stageRef.current.captureHighResPng(2400, 1800);
        if (!pngBytes) {
          setIsGenerating(false);
          setResult({ success: false, error: "Could not capture 3D WebGL render." });
          return;
        }
        // Strip large custom image dataUrl from pluginData to stay well under Figma pluginData size limit
        const safeBg =
          background.mode === "image"
            ? { ...background, imageDataUrl: null }
            : background;

        sendMessage({
          type: "EXECUTE_CREATE_STUDIO_3D_MOCKUP",
          payload: {
            imageBytes: Array.from(pngBytes),
            deviceType,
            sourceNodeId: selectedFrame?.id,
            width: 1000,
            height: 750,
            existingMockupId,
            studioSettings: {
              pitch,
              yaw,
              roll,
              zoom,
              elevation,
              shadowDepth,
              showGlare,
              laptopLidAngle,
              deviceFinish,
              background: safeBg,
            },
          },
        });
      } catch (err: any) {
        setIsGenerating(false);
        setResult({ success: false, error: err?.message || "3D render failed" });
      }
      return;
    }

    // Mode 2: Live Vector Component Mode
    sendMessage({
      type: "EXECUTE_CREATE_3D_MOCKUP",
      payload: {
        nodeId: selectedFrame?.id,
        deviceType,
        deviceFinish,
        pitch: Math.max(-30, Math.min(30, pitch)),
        yaw: Math.max(-45, Math.min(45, yaw)),
        elevation,
        shadowDepth,
        showGlare,
        background,
      },
    });
  };

  const handleZoom = (nodeId?: string) => {
    if (!nodeId) return;
    sendMessage({ type: "ZOOM_TO_NODE", payload: { nodeId } });
  };

  const applyAnglePreset = (p: number, y: number, r: number, e: number) => {
    setPitch(p);
    setYaw(y);
    setRoll(r);
    setElevation(e);
  };

  // Vector Preview Backdrop CSS
  const getVectorStageBackdrop = (): React.CSSProperties => {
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
    if (background.scenePreset === "warm-wood") {
      return {
        backgroundColor: "#CBBCA8",
        backgroundImage: [
          "linear-gradient(122deg, rgba(255,244,218,0) 24%, rgba(255,246,225,0.36) 33%, rgba(255,244,218,0) 42%, rgba(255,246,225,0.26) 50%, rgba(255,244,218,0) 58%)",
          "radial-gradient(circle at 64% 24%, rgba(255,248,232,0.45) 0%, rgba(255,248,232,0) 55%)",
          "linear-gradient(180deg, rgba(0,0,0,0) 63%, rgba(36,22,12,0.36) 64.5%, rgba(0,0,0,0) 70%)",
          "repeating-linear-gradient(90deg, rgba(96,58,28,0.14) 0px, rgba(96,58,28,0.14) 2px, transparent 2px, transparent 140px)",
          "linear-gradient(180deg, #D9CEBE 0%, #BEB09D 64%, #B88758 64.6%, #8C5E35 100%)",
        ].join(", "),
      };
    }
    if (background.scenePreset === "studio-sweep") {
      return {
        backgroundColor: "#E5DDD0",
        backgroundImage: [
          "radial-gradient(circle at 34% 28%, rgba(255,251,244,0.62) 0%, rgba(255,251,244,0) 54%)",
          "repeating-linear-gradient(90deg, transparent 0px, transparent 48%, rgba(120,102,82,0.14) 48%, rgba(226,214,198,0.18) calc(48% + 10px), rgba(105,86,66,0.18) calc(48% + 18px))",
          "linear-gradient(180deg, rgba(0,0,0,0) 60%, rgba(112,96,78,0.12) 66%, rgba(255,255,255,0) 78%)",
          "linear-gradient(180deg, #E7DFD2 0%, #D2C5B4 64%, #EBE3D7 68%, #D8CBB9 100%)",
        ].join(", "),
      };
    }
    if (background.scenePreset === "terrazzo") {
      return {
        backgroundColor: "#ECE5DA",
        backgroundImage: [
          "radial-gradient(circle at 28% 24%, rgba(255,249,238,0.68) 0%, rgba(255,249,238,0) 52%)",
          "radial-gradient(circle at 22% 76%, rgba(182,125,89,0.55) 2px, transparent 3px)",
          "radial-gradient(circle at 68% 82%, rgba(61,63,68,0.5) 2.5px, transparent 3.5px)",
          "radial-gradient(circle at 46% 90%, rgba(127,141,127,0.55) 2px, transparent 3px)",
          "linear-gradient(180deg, rgba(0,0,0,0) 63.5%, rgba(84,72,58,0.22) 64.5%, rgba(0,0,0,0) 70%)",
          "linear-gradient(180deg, #E6DDD0 0%, #CFC3B1 64%, #EDE6DB 64.5%, #DDD2C3 100%)",
        ].join(", "),
        backgroundSize: "100% 100%, 44px 44px, 56px 56px, 38px 38px, 100% 100%, 100% 100%",
      };
    }
    return {
      backgroundColor: "#0B0E14",
      backgroundImage: [
        "radial-gradient(ellipse at 50% 34%, rgba(135,165,210,0.22) 0%, rgba(135,165,210,0) 56%)",
        "repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0px, rgba(0,0,0,0.22) 12px, rgba(255,255,255,0.02) 24px)",
        "linear-gradient(180deg, rgba(0,0,0,0) 63%, rgba(255,255,255,0.08) 64.2%, rgba(0,0,0,0.5) 66%, rgba(0,0,0,0) 74%)",
        "linear-gradient(180deg, #1E232D 0%, #0E1117 64%, #20252E 64.5%, #0D1016 100%)",
      ].join(", "),
    };
  };

  const shadowAlpha = shadowDepth / 100;
  const yawOffset = Math.sin((yaw * Math.PI) / 180) * 20;
  const vectorMatrix = calculateMockupTransform(pitch, yaw);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "360px minmax(0, 1fr)",
        gap: "14px",
        width: "100%",
        minWidth: 0,
        height: "100%",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {/* ─── LEFT PANE: Controls & Adjustments ─── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "9px",
          height: "100%",
          minHeight: 0,
          overflowY: "auto",
          paddingRight: "6px",
        }}
      >
        {/* Dual Render Mode Switcher */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "4px",
            padding: "4px",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            flexShrink: 0,
          }}
        >
          <button
            onClick={() => handleSwitchMode("studio")}
            style={{
              padding: "7px 6px",
              borderRadius: "5px",
              border: "none",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: 700,
              background: renderMode === "studio" ? "linear-gradient(135deg, #3B82F6 0%, #6366F1 100%)" : "transparent",
              color: renderMode === "studio" ? "#FFFFFF" : "var(--text-secondary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "5px",
            }}
          >
            <span>🎬</span>
            <span>3D Studio</span>
          </button>

          <button
            onClick={() => handleSwitchMode("vector")}
            style={{
              padding: "7px 6px",
              borderRadius: "5px",
              border: "none",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: 700,
              background: renderMode === "vector" ? "linear-gradient(135deg, #8B5CF6 0%, #6366F1 100%)" : "transparent",
              color: renderMode === "vector" ? "#FFFFFF" : "var(--text-secondary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "5px",
            }}
          >
            <span>❖</span>
            <span>Live Vector</span>
          </button>
        </div>

        {/* Mode Hint + Sync Banner */}
        {linkedStudioMeta ? (
          <div
            style={{
              padding: "8px 10px",
              background: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "#34D399" }}>
                Mockup Selected — Ready to Sync
              </span>
              <span style={{ fontSize: "9.5px", color: "var(--text-secondary)" }}>
                Pulls latest edits from &quot;{linkedStudioMeta.sourceNodeName || "Source"}&quot;
              </span>
            </div>
            <button
              onClick={() => handleGenerate(linkedStudioMeta.existingMockupId)}
              disabled={isGenerating}
              style={{
                padding: "5px 10px",
                borderRadius: "5px",
                border: "none",
                background: "#10B981",
                color: "#FFFFFF",
                fontSize: "10.5px",
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              🔄 Sync Screen
            </button>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              background: "var(--bg-secondary)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-md)",
              fontSize: "11.5px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "7px", overflow: "hidden" }}>
              <span style={{ fontSize: "13px" }}>{selectedFrame ? "🖼️" : "ℹ️"}</span>
              <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden", maxWidth: "155px" }}>
                    {selectedFrame ? selectedFrame.name : "No frame selected"}
                  </span>
                  {selectedPreviewUrl && (
                    <span style={{ fontSize: "8.5px", padding: "1px 5px", borderRadius: "6px", background: "rgba(59, 130, 246, 0.2)", color: "#60A5FA", fontWeight: 700 }}>
                      {renderMode === "studio" ? "3D Mapped" : "Live ❖"}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: "9.5px", color: "var(--text-secondary)" }}>
                  {selectedFrame
                    ? `${Math.round(selectedFrame.width)} × ${Math.round(selectedFrame.height)}px`
                    : renderMode === "studio"
                      ? "Previewing 3D studio demo screen"
                      : "Generates editable component + mockup"}
                </span>
              </div>
            </div>
            <button
              onClick={() => sendMessage({ type: "GET_CANVAS_SELECTION" })}
              style={{
                background: "none",
                border: "1px solid var(--border-default)",
                color: "var(--text-secondary)",
                padding: "3px 7px",
                borderRadius: "4px",
                fontSize: "10px",
                cursor: "pointer",
              }}
            >
              🔄 Sync
            </button>
          </div>
        )}

        {/* Device Template Selector */}
        <div style={{ display: "flex", flexDirection: "column", gap: "5px", flexShrink: 0 }}>
          <span style={{ fontSize: "10px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Device Template
          </span>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px" }}>
            {[
              { id: "iphone" as const, icon: "📱", name: "iPhone 16", sub: "Titanium" },
              { id: "macbook" as const, icon: "💻", name: "MacBook Pro", sub: "3D Hinge" },
              { id: "ipad" as const, icon: "📟", name: "iPad Pro", sub: "Tablet" },
            ].map((dev) => (
              <div
                key={dev.id}
                onClick={() => setDeviceType(dev.id)}
                style={{
                  padding: "7px 5px",
                  background: deviceType === dev.id ? "rgba(59, 130, 246, 0.16)" : "var(--bg-secondary)",
                  border: `1.5px solid ${deviceType === dev.id ? "#3B82F6" : "var(--border-default)"}`,
                  borderRadius: "var(--radius-md)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: "2px",
                }}
              >
                <span style={{ fontSize: "16px" }}>{dev.icon}</span>
                <span style={{ fontSize: "10.5px", fontWeight: 600, color: "var(--text-primary)" }}>{dev.name}</span>
                <span style={{ fontSize: "8.5px", color: "var(--text-secondary)" }}>{dev.sub}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Hardware Finish (Both Studio & Live Vector) */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--bg-secondary)", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)", padding: "7px 10px", flexShrink: 0 }}>
          <span style={{ fontSize: "10.5px", fontWeight: 600, color: "var(--text-secondary)" }}>Hardware Finish</span>
          <div style={{ display: "flex", gap: "6px" }}>
            {FINISH_OPTIONS.map((f) => (
              <button
                key={f.id}
                onClick={() => setDeviceFinish(f.id)}
                title={f.label}
                style={{
                  width: "18px",
                  height: "18px",
                  borderRadius: "50%",
                  background: f.color,
                  border: deviceFinish === f.id ? "2px solid #3B82F6" : "1px solid rgba(255,255,255,0.25)",
                  boxShadow: deviceFinish === f.id ? "0 0 0 2px rgba(59,130,246,0.35)" : "none",
                  cursor: "pointer",
                  padding: 0,
                }}
              />
            ))}
          </div>
        </div>

        {/* Camera Angle Presets */}
        <div style={{ display: "flex", flexDirection: "column", gap: "5px", flexShrink: 0 }}>
          <span style={{ fontSize: "10px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            {renderMode === "studio" ? "360° Camera Angles" : "Perspective Presets"}
          </span>
          <div style={{ display: "grid", gridTemplateColumns: renderMode === "studio" ? "1fr 1fr 1fr" : "1fr 1fr", gap: "4px" }}>
            {(renderMode === "studio"
              ? [
                { label: "Hero 3D", p: 8, y: -26, r: 0, e: 16 },
                { label: "Low Desk", p: 16, y: 24, r: 0, e: 0 },
                { label: "Tilt Right", p: -10, y: -38, r: -14, e: 22 },
                { label: "Side Edge", p: 4, y: -65, r: 0, e: 14 },
                { label: "Back Pro", p: 6, y: 155, r: 0, e: 16 },
                { label: "Front 2D", p: 0, y: 0, r: 0, e: 0 },
              ]
              : [
                { label: "Hero Isometric", p: -10, y: -18, r: 0, e: 24 },
                { label: "Frontal Tilt", p: -16, y: 0, r: 0, e: 20 },
                { label: "Dynamic Side", p: -8, y: -32, r: 0, e: 28 },
                { label: "Flat 2D", p: 0, y: 0, r: 0, e: 0 },
              ]
            ).map((preset) => (
              <button
                key={preset.label}
                onClick={() => applyAnglePreset(preset.p, preset.y, preset.r, preset.e)}
                style={{
                  padding: "4px 6px",
                  borderRadius: "4px",
                  fontSize: "10px",
                  fontWeight: 500,
                  cursor: "pointer",
                  background: pitch === preset.p && yaw === preset.y && roll === preset.r ? "#3B82F6" : "var(--bg-secondary)",
                  color: pitch === preset.p && yaw === preset.y && roll === preset.r ? "#FFFFFF" : "var(--text-secondary)",
                  border: "1px solid var(--border-default)",
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Transform Sliders */}
        <div
          style={{
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            padding: "9px 11px",
            display: "flex",
            flexDirection: "column",
            gap: "7px",
            flexShrink: 0,
          }}
        >
          {/* Pitch */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
              <span style={{ color: "var(--text-secondary)" }}>Pitch (X-tilt)</span>
              <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{pitch}°</span>
            </div>
            <input
              type="range"
              min={renderMode === "studio" ? "-60" : "-30"}
              max={renderMode === "studio" ? "60" : "30"}
              step="1"
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
            />
          </div>

          {/* Yaw */}
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
              <span style={{ color: "var(--text-secondary)" }}>Yaw (Y-orbit)</span>
              <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{yaw}°</span>
            </div>
            <input
              type="range"
              min={renderMode === "studio" ? "-180" : "-45"}
              max={renderMode === "studio" ? "180" : "45"}
              step="1"
              value={yaw}
              onChange={(e) => setYaw(Number(e.target.value))}
              style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
            />
          </div>

          {/* Roll & Zoom & Lid Angle (Studio Mode) */}
          {renderMode === "studio" && (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Roll (Z-tilt)</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{roll}°</span>
                </div>
                <input
                  type="range"
                  min="-45"
                  max="45"
                  step="1"
                  value={roll}
                  onChange={(e) => setRoll(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
                />
              </div>

              {deviceType === "macbook" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                    <span style={{ color: "var(--text-secondary)" }}>Laptop Lid Angle</span>
                    <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{laptopLidAngle}°</span>
                  </div>
                  <input
                    type="range"
                    min="85"
                    max="135"
                    step="1"
                    value={laptopLidAngle}
                    onChange={(e) => setLaptopLidAngle(Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
                  />
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Camera Zoom</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{Math.round(zoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.6"
                  max="1.6"
                  step="0.05"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
                />
              </div>
            </>
          )}

          {/* Elevation & Shadow */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                <span style={{ color: "var(--text-secondary)" }}>Elevation</span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{elevation}px</span>
              </div>
              <input
                type="range"
                min="0"
                max="60"
                step="2"
                value={elevation}
                onChange={(e) => setElevation(Number(e.target.value))}
                style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                <span style={{ color: "var(--text-secondary)" }}>Shadow</span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{shadowDepth}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={shadowDepth}
                onChange={(e) => setShadowDepth(Number(e.target.value))}
                style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
              />
            </div>
          </div>

          {/* Glare Toggle */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "10.5px", color: "var(--text-secondary)" }}>Glass Screen Glare</span>
            <input
              type="checkbox"
              checked={showGlare}
              onChange={(e) => setShowGlare(e.target.checked)}
              style={{ cursor: "pointer", width: "14px", height: "14px", accentColor: "#3B82F6" }}
            />
          </div>
        </div>

        {/* ─── Background Customizer ─── */}
        <div
          style={{
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            padding: "9px 11px",
            display: "flex",
            flexDirection: "column",
            gap: "7px",
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: "10px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Background Scene
          </span>

          {/* Background Mode Tabs */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "3px" }}>
            {(
              [
                { id: "transparent", label: "None" },
                { id: "solid", label: "Color" },
                { id: "gradient", label: "Grad" },
                { id: "scene", label: "Desk" },
                { id: "image", label: "Photo" },
              ] as { id: BackgroundMode; label: string }[]
            ).map((bm) => (
              <button
                key={bm.id}
                onClick={() => setBackground((prev) => ({ ...prev, mode: bm.id }))}
                style={{
                  padding: "4px 2px",
                  borderRadius: "4px",
                  fontSize: "9.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  background: background.mode === bm.id ? "#3B82F6" : "var(--bg-tertiary)",
                  color: background.mode === bm.id ? "#FFFFFF" : "var(--text-secondary)",
                  border: "1px solid var(--border-default)",
                }}
              >
                {bm.label}
              </button>
            ))}
          </div>

          {background.mode === "solid" && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
              <div style={{ display: "flex", gap: "5px" }}>
                {SOLID_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setBackground((prev) => ({ ...prev, solidColor: hex }))}
                    style={{
                      width: "20px",
                      height: "20px",
                      borderRadius: "4px",
                      background: hex,
                      border: background.solidColor === hex ? "2px solid #3B82F6" : "1px solid rgba(255,255,255,0.25)",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  />
                ))}
              </div>
              <input
                type="color"
                value={background.solidColor}
                onChange={(e) => setBackground((prev) => ({ ...prev, solidColor: e.target.value }))}
                style={{ width: "28px", height: "22px", border: "none", background: "none", cursor: "pointer", padding: 0 }}
                title="Custom Solid Color"
              />
            </div>
          )}

          {background.mode === "gradient" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
                {GRADIENT_PRESETS.map((gp) => (
                  <button
                    key={gp.label}
                    onClick={() =>
                      setBackground((prev) => ({
                        ...prev,
                        gradientStart: gp.start,
                        gradientEnd: gp.end,
                        gradientAngle: gp.angle,
                      }))
                    }
                    title={gp.label}
                    style={{
                      height: "22px",
                      borderRadius: "4px",
                      background: `linear-gradient(${gp.angle}deg, ${gp.start}, ${gp.end})`,
                      border:
                        background.gradientStart === gp.start && background.gradientEnd === gp.end
                          ? "2px solid #3B82F6"
                          : "1px solid rgba(255,255,255,0.2)",
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", fontSize: "10px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "4px", color: "var(--text-secondary)" }}>
                  <span>From</span>
                  <input
                    type="color"
                    value={background.gradientStart}
                    onChange={(e) => setBackground((prev) => ({ ...prev, gradientStart: e.target.value }))}
                    style={{ width: "24px", height: "18px", border: "none", background: "none", padding: 0 }}
                  />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "4px", color: "var(--text-secondary)" }}>
                  <span>To</span>
                  <input
                    type="color"
                    value={background.gradientEnd}
                    onChange={(e) => setBackground((prev) => ({ ...prev, gradientEnd: e.target.value }))}
                    style={{ width: "24px", height: "18px", border: "none", background: "none", padding: 0 }}
                  />
                </label>
                <span style={{ color: "var(--text-primary)", fontWeight: 600 }}>{background.gradientAngle}°</span>
              </div>
            </div>
          )}

          {background.mode === "scene" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px" }}>
                {(
                  [
                    { id: "dark-desk", label: "🌑 Slate Stone" },
                    { id: "warm-wood", label: "🪵 Oak Table" },
                    { id: "studio-sweep", label: "☀️ Light Studio" },
                    { id: "terrazzo", label: "🪨 Terrazzo" },
                  ] as { id: StudioScenePreset; label: string }[]
                ).map((sp) => (
                  <button
                    key={sp.id}
                    onClick={() => setBackground((prev) => ({ ...prev, scenePreset: sp.id }))}
                    style={{
                      padding: "5px 6px",
                      borderRadius: "4px",
                      fontSize: "9.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      background: background.scenePreset === sp.id ? "#3B82F6" : "var(--bg-tertiary)",
                      color: background.scenePreset === sp.id ? "#FFFFFF" : "var(--text-secondary)",
                      border: "1px solid var(--border-default)",
                    }}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "10px",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  padding: "2px 2px 0",
                }}
              >
                <span>Subtle Desk Props</span>
                <input
                  type="checkbox"
                  checked={background.showSceneProps !== false}
                  onChange={(e) => setBackground((prev) => ({ ...prev, showSceneProps: e.target.checked }))}
                  style={{ accentColor: "#3B82F6", cursor: "pointer" }}
                />
              </label>
            </div>
          )}

          {background.mode === "image" && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "7px 10px",
                borderRadius: "5px",
                border: "1px dashed rgba(99, 102, 241, 0.5)",
                background: "rgba(99, 102, 241, 0.08)",
                color: "#93C5FD",
                fontSize: "10.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <span>🖼️</span>
              <span>{background.imageDataUrl ? "Change Background Photo" : "Choose Background Image"}</span>
              <input type="file" accept="image/*" onChange={handleBgImageUpload} style={{ display: "none" }} />
            </label>
          )}
        </div>

        {/* Action Button */}
        <button
          onClick={() => handleGenerate()}
          disabled={isGenerating}
          className="btn btn--primary"
          style={{
            padding: "10px",
            fontSize: "12px",
            fontWeight: 700,
            borderRadius: "var(--radius-md)",
            background:
              renderMode === "studio"
                ? "linear-gradient(135deg, #3B82F6 0%, #6366F1 100%)"
                : "linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)",
            boxShadow: "0 4px 14px rgba(59, 130, 246, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            flexShrink: 0,
          }}
        >
          {isGenerating ? (
            <>
              <span className="spinner" style={{ width: "14px", height: "14px" }} />
              <span>{renderMode === "studio" ? "Rendering 3D Studio PNG..." : "Generating Live Component Mockup..."}</span>
            </>
          ) : (
            <>
              <span>{renderMode === "studio" ? "🎬" : "❖"}</span>
              <span>
                {renderMode === "studio"
                  ? `Generate 3D ${deviceType.toUpperCase()} Studio`
                  : `Generate Live Vector ${deviceType.toUpperCase()}`}
              </span>
            </>
          )}
        </button>

        {/* Result Display */}
        {result && (
          <div
            style={{
              padding: "9px 11px",
              background: result.success ? "rgba(16, 185, 129, 0.08)" : "rgba(239, 68, 68, 0.08)",
              border: `1px solid ${result.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
              borderRadius: "var(--radius-md)",
              display: "flex",
              flexDirection: "column",
              gap: "5px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
              <span style={{ fontWeight: 600, fontSize: "11px", color: result.success ? "#10B981" : "#EF4444" }}>
                {result.success ? "✅ Mockup Placed on Canvas!" : "❌ Mockup Failed"}
              </span>
              <div style={{ display: "flex", gap: "4px" }}>
                {result.componentId && (
                  <button
                    onClick={() => handleZoom(result.componentId)}
                    title={result.componentName || "Jump to source/component"}
                    style={{
                      background: "rgba(139, 92, 246, 0.2)",
                      border: "none",
                      color: "#A78BFA",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      fontSize: "9.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    ❖ Source
                  </button>
                )}
                {result.mockupNodeId && (
                  <button
                    onClick={() => handleZoom(result.mockupNodeId)}
                    style={{
                      background: "rgba(16, 185, 129, 0.2)",
                      border: "none",
                      color: "#10B981",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      fontSize: "9.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    🔍 Mockup
                  </button>
                )}
              </div>
            </div>

            {result.details && result.details.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: "15px", fontSize: "9.5px", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {result.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}

            {result.error && <span style={{ fontSize: "10px", color: "#EF4444" }}>{result.error}</span>}
          </div>
        )}
      </div>

      {/* ─── RIGHT PANE: Live Interactive 3D Preview ─── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          height: "100%",
          minHeight: 0,
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            {renderMode === "studio" ? "Real-Time 3D WebGL Studio" : "Live Vector Component Preview"}
          </span>
          <span style={{ fontSize: "10px", color: "#38BDF8", fontWeight: 600, background: "rgba(56, 189, 248, 0.15)", padding: "2px 8px", borderRadius: "8px" }}>
            Pitch: {pitch}° | Yaw: {yaw}°{renderMode === "studio" ? ` | Zoom: ${Math.round(zoom * 100)}%` : ` | Elev: ${elevation}px`}
          </span>
        </div>

        {/* Viewport Container */}
        <div
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            height: "100%",
            borderRadius: "var(--radius-lg)",
            border: `1px solid ${isDragging ? "#3B82F6" : "rgba(59, 130, 246, 0.25)"}`,
            overflow: "hidden",
          }}
        >
          {renderMode === "studio" ? (
            <ThreeDDeviceStage
              ref={stageRef}
              deviceType={deviceType}
              deviceFinish={deviceFinish}
              pitch={pitch}
              yaw={yaw}
              roll={roll}
              zoom={zoom}
              elevation={elevation}
              shadowDepth={shadowDepth}
              showGlare={showGlare}
              laptopLidAngle={laptopLidAngle}
              screenPreviewUrl={selectedPreviewUrl}
              sourceDimensions={
                selectedFrame ? { width: selectedFrame.width, height: selectedFrame.height } : null
              }
              background={background}
              onOrbitChange={(p, y) => {
                setPitch(p);
                setYaw(y);
              }}
              onZoomChange={(z) => setZoom(z)}
            />
          ) : (
            /* Live Vector Preview Stage */
            <div
              onMouseDown={handleVectorMouseDown}
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                perspective: "900px",
                perspectiveOrigin: "50% 45%",
                userSelect: "none",
                cursor: isDragging ? "grabbing" : "grab",
                ...getVectorStageBackdrop(),
              }}
              title="Click and drag to orbit 3D angle"
            >
              {/* Dynamic Layered Floor Shadows */}
              <div
                style={{
                  position: "absolute",
                  bottom: "40px",
                  width: deviceType === "macbook" ? "280px" : deviceType === "ipad" ? "220px" : "160px",
                  height: "44px",
                  transform: `translateX(${-yawOffset}px) scaleX(${1 + elevation * 0.005})`,
                  transition: isDragging ? "none" : "transform 0.15s ease-out",
                  pointerEvents: "none",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: "4px 10px",
                    borderRadius: "50%",
                    background: "#020617",
                    filter: `blur(${4 + elevation * 0.18}px)`,
                    opacity: 0.7 * shadowAlpha,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: `-${elevation * 0.3}px -${10 + elevation * 0.4}px`,
                    borderRadius: "50%",
                    background: "rgba(15, 23, 42, 0.8)",
                    filter: `blur(${16 + elevation * 0.6}px)`,
                    opacity: 0.5 * shadowAlpha,
                  }}
                />
              </div>

              {/* Vector CSS 3D Device Preview (1:1 matrix match with Figma relativeTransform) */}
              <div
                style={{
                  transform: `translateY(-${elevation * 0.75}px) matrix(${vectorMatrix.a}, ${vectorMatrix.c}, ${vectorMatrix.b}, ${vectorMatrix.d}, 0, 0)`,
                  transformOrigin: "center center",
                  transition: isDragging ? "none" : "transform 0.15s cubic-bezier(0.2, 0.8, 0.4, 1)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  position: "relative",
                }}
              >
                {deviceType === "iphone" && (() => {
                  const pal = VECTOR_CSS_PALETTE[deviceFinish];
                  return (
                    <div style={{ position: "relative" }}>
                      {/* Left Titanium Hardware Pill Buttons */}
                      <div style={{ position: "absolute", left: "-2.5px", top: "44px", width: "3px", height: "12px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      <div style={{ position: "absolute", left: "-2.5px", top: "63px", width: "3px", height: "22px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      <div style={{ position: "absolute", left: "-2.5px", top: "89px", width: "3px", height: "22px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      {/* Right Power & Camera Control */}
                      <div style={{ position: "absolute", right: "-2.5px", top: "68px", width: "3px", height: "30px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      <div style={{ position: "absolute", right: "-1.5px", top: "152px", width: "2px", height: "20px", borderRadius: "9999px", background: "#141820", border: `0.5px solid ${pal.rim}` }} />

                      <div
                        style={{
                          width: "136px",
                          height: "272px",
                          borderRadius: "32px",
                          background: pal.shell,
                          border: `1.5px solid ${pal.rim}`,
                          boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.72), 0 22px 44px rgba(0, 0, 0, 0.68)",
                          padding: "3px",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        {/* Bottom Flush Rounded USB-C & Speaker Dots */}
                        <div
                          style={{
                            position: "absolute",
                            bottom: "0.75px",
                            left: "50%",
                            transform: "translateX(-50%)",
                            display: "flex",
                            alignItems: "center",
                            gap: "2px",
                            zIndex: 30,
                          }}
                        >
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "10px", height: "2px", borderRadius: "9999px", background: "#050608", border: `0.4px solid ${pal.rim}`, margin: "0 2px" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                        </div>
                        {/* Antenna Bands */}
                        <div style={{ position: "absolute", left: 0, top: "30px", width: "3px", height: "2px", background: "rgba(10,12,16,0.55)" }} />
                        <div style={{ position: "absolute", right: 0, top: "30px", width: "3px", height: "2px", background: "rgba(10,12,16,0.55)" }} />
                        <div style={{ position: "absolute", left: 0, bottom: "30px", width: "3px", height: "2px", background: "rgba(10,12,16,0.55)" }} />
                        <div style={{ position: "absolute", right: 0, bottom: "30px", width: "3px", height: "2px", background: "rgba(10,12,16,0.55)" }} />

                        {/* Ceramic Shield Black Glass Surround */}
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: "29px",
                            background: "#040507",
                            padding: "4.5px",
                            position: "relative",
                            overflow: "hidden",
                          }}
                        >
                          {/* Top Earpiece Micro-Slit */}
                          <div style={{ position: "absolute", top: "1.5px", left: "50%", transform: "translateX(-50%)", width: "20px", height: "1.5px", borderRadius: "1px", background: "#1A1E26", zIndex: 25 }} />

                          <div
                            style={{
                              width: "100%",
                              height: "100%",
                              borderRadius: "24px",
                              background: "linear-gradient(135deg, #090D16 0%, #04060A 100%)",
                              position: "relative",
                              overflow: "hidden",
                              display: "flex",
                              flexDirection: "column",
                              padding: selectedPreviewUrl ? "0" : "8px",
                            }}
                          >
                            {/* Dynamic Island with IR & Coated Sapphire Lens */}
                            <div
                              style={{
                                position: selectedPreviewUrl ? "absolute" : "relative",
                                top: selectedPreviewUrl ? "6px" : undefined,
                                left: selectedPreviewUrl ? "50%" : undefined,
                                transform: selectedPreviewUrl ? "translateX(-50%)" : undefined,
                                width: "42px",
                                height: "12px",
                                background: "#010103",
                                border: "0.5px solid rgba(255,255,255,0.08)",
                                borderRadius: "6px",
                                margin: selectedPreviewUrl ? "0" : "0 auto 6px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                padding: "0 4px",
                                zIndex: 15,
                              }}
                            >
                              <div style={{ width: "3.5px", height: "3.5px", borderRadius: "50%", background: "#0A0E16" }} />
                              <div style={{ width: "5.5px", height: "5.5px", borderRadius: "50%", background: "#0E1D3B", border: "0.75px solid rgba(96,165,250,0.45)", position: "relative" }}>
                                <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "#BFDBFE", position: "absolute", top: "1px", left: "1px" }} />
                              </div>
                            </div>

                            {selectedPreviewUrl ? (
                              <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "24px" }}>
                                <img
                                  src={selectedPreviewUrl}
                                  alt={selectedFrame?.name || "App screen"}
                                  style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center", display: "block" }}
                                />
                              </div>
                            ) : (
                              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px", padding: "4px 2px" }}>
                                <div style={{ fontSize: "8.5px", fontWeight: 700, color: "#FFFFFF" }}>DesignForge Screen</div>
                                <div style={{ width: "100%", height: "48px", borderRadius: "8px", background: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)", padding: "6px" }}>
                                  <div style={{ fontSize: "6.5px", color: "rgba(255,255,255,0.7)" }}>LIVE ❖</div>
                                  <div style={{ fontSize: "10px", fontWeight: 800, color: "#FFFFFF", marginTop: "2px" }}>Component</div>
                                </div>
                              </div>
                            )}

                            {showGlare && (
                              <div
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  background: "linear-gradient(135deg, rgba(255, 255, 255, 0.17) 0%, rgba(255, 255, 255, 0.04) 32%, rgba(255, 255, 255, 0) 60%)",
                                  pointerEvents: "none",
                                  zIndex: 20,
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {deviceType === "macbook" && (() => {
                  const pal = VECTOR_CSS_PALETTE[deviceFinish];
                  return (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                      {/* Display Lid */}
                      <div
                        style={{
                          width: "256px",
                          height: "164px",
                          borderRadius: "12px",
                          background: pal.shell,
                          border: `1.5px solid ${pal.rim}`,
                          boxShadow: "0 18px 36px rgba(0, 0, 0, 0.65)",
                          padding: "3px",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: "9px",
                            background: "#050609",
                            border: "0.75px solid rgba(255,255,255,0.08)",
                            padding: "4px 4px 11px",
                            position: "relative",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: "100%",
                              height: "100%",
                              borderRadius: "5px",
                              background: "linear-gradient(135deg, #0A0F1D 0%, #05070D 100%)",
                              position: "relative",
                              overflow: "hidden",
                              padding: selectedPreviewUrl ? "0" : "8px",
                            }}
                          >
                            {/* FaceTime Notch */}
                            <div
                              style={{
                                position: selectedPreviewUrl ? "absolute" : "relative",
                                top: selectedPreviewUrl ? 0 : "-8px",
                                left: selectedPreviewUrl ? "50%" : undefined,
                                transform: selectedPreviewUrl ? "translateX(-50%)" : undefined,
                                width: "32px",
                                height: "6.5px",
                                background: "#020305",
                                borderRadius: selectedPreviewUrl ? "0 0 3.5px 3.5px" : "2px",
                                margin: selectedPreviewUrl ? 0 : "-8px auto 6px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                zIndex: 15,
                              }}
                            >
                              <div style={{ width: "3px", height: "3px", borderRadius: "50%", background: "#142F66" }} />
                            </div>

                            {selectedPreviewUrl ? (
                              <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "5px" }}>
                                <img
                                  src={selectedPreviewUrl}
                                  alt={selectedFrame?.name || "MacBook screen"}
                                  style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center", display: "block" }}
                                />
                              </div>
                            ) : (
                              <>
                                <div style={{ fontSize: "9px", fontWeight: 700, color: "#FFFFFF" }}>Live Component Screen</div>
                                <div style={{ display: "flex", gap: "6px", marginTop: "8px" }}>
                                  <div style={{ flex: 1, height: "54px", borderRadius: "4px", background: "linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)" }} />
                                  <div style={{ flex: 1, height: "54px", borderRadius: "4px", background: "rgba(255, 255, 255, 0.06)" }} />
                                </div>
                              </>
                            )}

                            {showGlare && (
                              <div
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  background: "linear-gradient(135deg, rgba(255, 255, 255, 0.17) 0%, rgba(255, 255, 255, 0) 60%)",
                                  pointerEvents: "none",
                                  zIndex: 20,
                                }}
                              />
                            )}
                          </div>
                          <div style={{ position: "absolute", bottom: "1.5px", left: "50%", transform: "translateX(-50%)", fontSize: "5.5px", fontWeight: 600, color: pal.text, letterSpacing: "0.3px" }}>
                            MacBook Pro
                          </div>
                        </div>
                      </div>

                      {/* Black Anodized Hinge Clutch */}
                      <div style={{ width: "194px", height: "3.5px", background: "#0A0C10", borderRadius: "1px", marginTop: "-1px", zIndex: 2 }} />

                      {/* Full Unibody Keyboard Deck */}
                      <div
                        style={{
                          width: "282px",
                          height: "66px",
                          background: pal.deck,
                          borderRadius: "4px 4px 8px 8px",
                          border: `1px solid ${pal.rim}`,
                          boxShadow: "0 12px 26px rgba(0, 0, 0, 0.75)",
                          marginTop: "-1.5px",
                          padding: "5px 14px 7px",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          alignItems: "center",
                          position: "relative",
                        }}
                      >
                        {/* Upper Keyboard Well + Subtle Laser-Perforated Speaker Grilles */}
                        <div style={{ width: "100%", display: "flex", alignItems: "stretch", gap: "6px", height: "34px" }}>
                          <div
                            style={{
                              width: "22px",
                              borderRadius: "2px",
                              backgroundColor: "rgba(0, 0, 0, 0.08)",
                              backgroundImage: "radial-gradient(rgba(0, 0, 0, 0.32) 0.55px, transparent 0.55px)",
                              backgroundSize: "2.5px 2.5px",
                              border: "0.5px solid rgba(0, 0, 0, 0.14)",
                            }}
                          />
                          <div
                            style={{
                              flex: 1,
                              borderRadius: "3px",
                              background: "#0B0D12",
                              border: "0.5px solid rgba(0,0,0,0.65)",
                              padding: "2px 3px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                            }}
                          >
                            {[0, 1, 2, 3, 4].map((r) => (
                              <div key={r} style={{ display: "flex", gap: "1.5px", height: r === 0 ? "3px" : "4px" }}>
                                {Array.from({ length: r === 4 ? 9 : 14 }).map((_, c) => (
                                  <div
                                    key={c}
                                    style={{
                                      flex: r === 4 && c === 4 ? 5 : 1,
                                      background: "#171A22",
                                      borderRadius: "1px",
                                      borderTop: "0.5px solid rgba(255,255,255,0.12)",
                                    }}
                                  />
                                ))}
                              </div>
                            ))}
                          </div>
                          <div
                            style={{
                              width: "22px",
                              borderRadius: "2px",
                              backgroundColor: "rgba(0, 0, 0, 0.08)",
                              backgroundImage: "radial-gradient(rgba(0, 0, 0, 0.32) 0.55px, transparent 0.55px)",
                              backgroundSize: "2.5px 2.5px",
                              border: "0.5px solid rgba(0, 0, 0, 0.14)",
                            }}
                          />
                        </div>

                        {/* Force Touch Trackpad */}
                        <div
                          style={{
                            width: "92px",
                            height: "18px",
                            borderRadius: "3px",
                            background: "rgba(0, 0, 0, 0.14)",
                            border: `0.75px solid ${pal.rim}`,
                          }}
                        />

                        {/* Sculpted Front Thumb Scoop */}
                        <div style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "44px", height: "3px", borderRadius: "2px 2px 0 0", background: "#0A0C10" }} />
                      </div>

                      {/* Aluminum Front Side Lip */}
                      <div style={{ width: "282px", height: "5px", borderRadius: "0 0 6px 6px", background: pal.lip, marginTop: "-1px", borderBottom: "0.5px solid rgba(0,0,0,0.6)" }} />
                    </div>
                  );
                })()}

                {deviceType === "ipad" && (() => {
                  const pal = VECTOR_CSS_PALETTE[deviceFinish];
                  return (
                    <div style={{ position: "relative" }}>
                      {/* Top Power Pill Button */}
                      <div style={{ position: "absolute", top: "-2.5px", right: "24px", width: "20px", height: "3px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      {/* Side Volume Pill Buttons + Apple Pencil Strip */}
                      <div style={{ position: "absolute", right: "-2.5px", top: "24px", width: "3px", height: "16px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      <div style={{ position: "absolute", right: "-2.5px", top: "44px", width: "3px", height: "16px", borderRadius: "9999px", background: pal.btn, border: `0.5px solid ${pal.rim}` }} />
                      <div style={{ position: "absolute", right: "-1.5px", top: "96px", width: "2px", height: "64px", borderRadius: "9999px", background: "#141820" }} />

                      <div
                        style={{
                          width: "188px",
                          height: "262px",
                          borderRadius: "22px",
                          background: pal.shell,
                          border: `1.5px solid ${pal.rim}`,
                          boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.65), 0 20px 40px rgba(0, 0, 0, 0.65)",
                          padding: "3px",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        {/* Bottom Flush Rounded USB-C & Speaker Dots */}
                        <div
                          style={{
                            position: "absolute",
                            bottom: "0.75px",
                            left: "50%",
                            transform: "translateX(-50%)",
                            display: "flex",
                            alignItems: "center",
                            gap: "2px",
                            zIndex: 30,
                          }}
                        >
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "10px", height: "2px", borderRadius: "9999px", background: "#050608", border: `0.4px solid ${pal.rim}`, margin: "0 3px" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                          <div style={{ width: "1.5px", height: "1.5px", borderRadius: "50%", background: "rgba(0,0,0,0.65)" }} />
                        </div>
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: "19px",
                            background: "#040507",
                            padding: "6.5px",
                            position: "relative",
                            overflow: "hidden",
                          }}
                        >
                          {/* TrueDepth Front Sensor Cluster */}
                          <div
                            style={{
                              position: "absolute",
                              top: "2px",
                              left: "50%",
                              transform: "translateX(-50%)",
                              display: "flex",
                              alignItems: "center",
                              gap: "5px",
                              zIndex: 25,
                            }}
                          >
                            <div style={{ width: "2.5px", height: "2.5px", borderRadius: "50%", background: "#111622" }} />
                            <div style={{ width: "4.5px", height: "4.5px", borderRadius: "50%", background: "#0F2654", border: "0.75px solid rgba(96,165,250,0.45)" }} />
                          </div>

                          <div
                            style={{
                              width: "100%",
                              height: "100%",
                              borderRadius: "13px",
                              background: "linear-gradient(135deg, #090E1A 0%, #04060B 100%)",
                              position: "relative",
                              overflow: "hidden",
                              padding: selectedPreviewUrl ? "0" : "8px",
                            }}
                          >
                            {selectedPreviewUrl ? (
                              <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "13px" }}>
                                <img
                                  src={selectedPreviewUrl}
                                  alt={selectedFrame?.name || "iPad screen"}
                                  style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center", display: "block" }}
                                />
                              </div>
                            ) : (
                              <>
                                <div style={{ fontSize: "9px", fontWeight: 700, color: "#FFFFFF" }}>Live iPad Component</div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginTop: "8px" }}>
                                  <div style={{ height: "70px", borderRadius: "6px", background: "linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)" }} />
                                  <div style={{ height: "70px", borderRadius: "6px", background: "rgba(255, 255, 255, 0.06)" }} />
                                </div>
                              </>
                            )}

                            {showGlare && (
                              <div
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  background: "linear-gradient(135deg, rgba(255, 255, 255, 0.17) 0%, rgba(255, 255, 255, 0) 60%)",
                                  pointerEvents: "none",
                                  zIndex: 20,
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Orbit Control Hint Pill */}
          <div
            style={{
              position: "absolute",
              bottom: "10px",
              left: "10px",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              background: "rgba(15, 23, 42, 0.75)",
              color: "#94A3B8",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              borderRadius: "4px",
              padding: "4px 8px",
              fontSize: "10px",
              pointerEvents: "none",
              backdropFilter: "blur(6px)",
            }}
          >
            <span>🖱️</span>
            <span>{renderMode === "studio" ? "Drag 360° • Scroll to Zoom" : "Drag to Orbit"}</span>
          </div>

          {/* Reset Angle Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (renderMode === "studio") {
                setPitch(8);
                setYaw(-26);
                setRoll(0);
                setZoom(1.0);
                setElevation(16);
              } else {
                setPitch(-10);
                setYaw(-18);
                setRoll(0);
                setElevation(24);
              }
            }}
            style={{
              position: "absolute",
              bottom: "10px",
              right: "10px",
              background: "rgba(15, 23, 42, 0.75)",
              color: "#FFFFFF",
              border: "1px solid rgba(255, 255, 255, 0.2)",
              borderRadius: "4px",
              padding: "4px 10px",
              fontSize: "10.5px",
              fontWeight: 600,
              cursor: "pointer",
              backdropFilter: "blur(6px)",
            }}
          >
            ↺ Reset
          </button>
        </div>
      </div>
    </div>
  );
};
