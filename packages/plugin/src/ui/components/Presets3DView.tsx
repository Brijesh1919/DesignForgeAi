/**
 * DesignForge AI — 3D Presets View
 *
 * Modular, zero-AI 3D Tilt & Carousel Preset Library.
 * Features:
 * 1. 3D Hover Tilt (Left/Right/Forward tilt with Smart Animate hover reaction)
 * 2. 3D Card Flip (Front/Back flip with perspective depth on click/hover)
 * 3. 3D Cylindrical Ring Carousel (Arranges cards in a 3D perspective circle with auto-rotation)
 *
 * Includes Interactive Real-time 3D Preview:
 * - Visually responds to all setting changes (angle, direction, duration, radii, triggers)
 * - Interactive hover & flip testing right inside the panel before applying to canvas
 */

import React, { useState, useEffect, useRef } from "react";
import { useFigmaMessages } from "../hooks/useFigmaMessages";

interface SelectedNodeInfo {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  childrenCount: number;
  previewDataUrl?: string;
}

interface AvailableFrameInfo {
  id: string;
  name: string;
  width: number;
  height: number;
}

export const Presets3DView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();

  // Selection (Front & optional 2nd Back selection)
  const [selectedNode, setSelectedNode] = useState<SelectedNodeInfo | null>(null);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [availableFrames, setAvailableFrames] = useState<AvailableFrameInfo[]>([]);

  // Active preset
  const [presetType, setPresetType] = useState<"hover-tilt" | "card-flip" | "cylindrical-carousel">("hover-tilt");

  // Options: Tilt
  const [tiltDirection, setTiltDirection] = useState<"left" | "right" | "forward" | "center">("left");
  const [tiltAngle, setTiltAngle] = useState<number>(8);
  const [tiltDuration, setTiltDuration] = useState<number>(0.35);

  // Options: Flip
  const [flipTrigger, setFlipTrigger] = useState<"click" | "hover">("click");
  const [flipDuration, setFlipDuration] = useState<number>(0.45);
  const [backStyle, setBackStyle] = useState<"custom" | "clean" | "credit-card">("clean");
  const [backNodeId, setBackNodeId] = useState<string | null>(null);
  const [backNodeName, setBackNodeName] = useState<string | null>(null);
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null);

  // Options: Carousel
  const [carouselRadiusX, setCarouselRadiusX] = useState<number>(360);
  const [carouselRadiusY, setCarouselRadiusY] = useState<number>(110);
  const [carouselDuration, setCarouselDuration] = useState<number>(0.85);

  // Live Interactive Preview State
  const [isPreviewHovered, setIsPreviewHovered] = useState<boolean>(false);
  const [isCardFlipped, setIsCardFlipped] = useState<boolean>(false);
  const [autoTiltActive, setAutoTiltActive] = useState<boolean>(false);
  const [carouselAngle, setCarouselAngle] = useState<number>(0);

  // Status
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [result, setResult] = useState<{
    success: boolean;
    presetType?: string;
    componentSetName?: string;
    instanceId?: string;
    playgroundId?: string;
    details?: string[];
    error?: string;
  } | null>(null);

  // Request canvas selection on mount
  useEffect(() => {
    sendMessage({ type: "GET_CANVAS_SELECTION" });
  }, [sendMessage]);

  // Listen for canvas selection & preset results
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;

      if (msg.type === "CANVAS_SELECTION_RESULT") {
        const selection = msg.payload?.selection || [];
        const previewUrl = msg.payload?.previewDataUrl || selection[0]?.previewDataUrl || null;
        const secondPreview = msg.payload?.secondaryPreviewUrl || selection[1]?.previewDataUrl || null;
        const frames: AvailableFrameInfo[] = msg.payload?.availableFrames || [];

        setAvailableFrames(frames);
        setSelectedPreviewUrl(previewUrl);

        if (selection.length > 0) {
          setSelectedNode(selection[0]);
          if (selection.length >= 2 && selection[1]) {
            setBackNodeId(selection[1].id);
            setBackNodeName(selection[1].name);
            setBackPreviewUrl(secondPreview);
            setBackStyle("custom");
          }
        } else {
          setSelectedNode(null);
        }
      } else if (msg.type === "NODE_PREVIEW_RESULT") {
        if (msg.payload?.previewDataUrl) {
          setBackPreviewUrl(msg.payload.previewDataUrl);
        }
      } else if (msg.type === "APPLY_3D_PRESET_RESULT") {
        setIsApplying(false);
        setResult(msg.payload);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Real-time animation loop for 3D Carousel preview
  useEffect(() => {
    if (presetType !== "cylindrical-carousel") return;
    let animId: number;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      // Full circle in carouselDuration * 4 seconds in preview
      const speed = (2 * Math.PI) / (Math.max(0.4, carouselDuration) * 4500);
      setCarouselAngle((prev) => (prev + dt * speed) % (2 * Math.PI));
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [presetType, carouselDuration]);

  // Auto-tilt timer toggle
  useEffect(() => {
    if (!autoTiltActive || presetType !== "hover-tilt") return;
    const interval = setInterval(() => {
      setIsPreviewHovered((prev) => !prev);
    }, 1100);
    return () => clearInterval(interval);
  }, [autoTiltActive, presetType]);

  const handleApplyPreset = () => {
    setIsApplying(true);
    setResult(null);

    sendMessage({
      type: "EXECUTE_APPLY_3D_PRESET",
      payload: {
        presetType,
        nodeId: selectedNode?.id,
        options: {
          backNodeId: backStyle === "custom" ? backNodeId || undefined : undefined,
          backStyle,
          tiltDirection,
          tiltAngle,
          trigger: flipTrigger,
          duration:
            presetType === "hover-tilt"
              ? tiltDuration
              : presetType === "card-flip"
                ? flipDuration
                : carouselDuration,
          radiusX: carouselRadiusX,
          radiusY: carouselRadiusY,
        },
      },
    });
  };
  const handleApply = handleApplyPreset;

  const handleSelectBackFrame = (id: string) => {
    if (!id) {
      setBackNodeId(null);
      setBackNodeName(null);
      setBackPreviewUrl(null);
      return;
    }
    const found = availableFrames.find((f) => f.id === id);
    setBackNodeId(id);
    setBackNodeName(found?.name || "Custom Frame");
    setBackStyle("custom");
    sendMessage({ type: "EXPORT_NODE_PREVIEW", payload: { nodeId: id } });
  };

  const handleSwapFrontBack = () => {
    if (!selectedNode || !backNodeId) return;
    const prevFrontNode = selectedNode;
    const prevFrontPreview = selectedPreviewUrl;
    const foundBack = availableFrames.find((f) => f.id === backNodeId);

    setSelectedNode({
      id: backNodeId,
      name: backNodeName || foundBack?.name || "Front Card",
      type: "FRAME",
      width: foundBack?.width || prevFrontNode.width,
      height: foundBack?.height || prevFrontNode.height,
      childrenCount: 0,
    });
    setSelectedPreviewUrl(backPreviewUrl);

    setBackNodeId(prevFrontNode.id);
    setBackNodeName(prevFrontNode.name);
    setBackPreviewUrl(prevFrontPreview);
  };

  const handleZoom = (nodeId?: string) => {
    if (!nodeId) return;
    sendMessage({ type: "ZOOM_TO_NODE", payload: { nodeId } });
  };

  // Compute 3D Tilt CSS Transform for Live Preview
  const getTiltTransform = () => {
    const isTilted = isPreviewHovered;
    if (!isTilted) {
      return "perspective(800px) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale3d(1, 1, 1)";
    }

    if (tiltDirection === "left") {
      return `perspective(800px) rotateZ(-${tiltAngle}deg) rotateY(${tiltAngle * 1.4}deg) rotateX(${tiltAngle * 0.4}deg) scale3d(1.04, 1.04, 1.04)`;
    } else if (tiltDirection === "right") {
      return `perspective(800px) rotateZ(${tiltAngle}deg) rotateY(-${tiltAngle * 1.4}deg) rotateX(${tiltAngle * 0.4}deg) scale3d(1.04, 1.04, 1.04)`;
    } else if (tiltDirection === "forward") {
      return `perspective(800px) rotateX(-${tiltAngle * 1.6}deg) rotateY(0deg) scale3d(1.06, 1.06, 1.06)`;
    } else {
      return `perspective(800px) rotateZ(-${tiltAngle * 0.6}deg) rotateX(-${tiltAngle * 0.8}deg) scale3d(1.04, 1.04, 1.04)`;
    }
  };

  // Carousel mini items
  const carouselMiniCards = [
    { title: "Mountain Peak", color: "linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)", icon: "🏔️" },
    { title: "Golden Sunset", color: "linear-gradient(135deg, #F59E0B 0%, #D97706 100%)", icon: "🌅" },
    { title: "Emerald Valley", color: "linear-gradient(135deg, #10B981 0%, #047857 100%)", icon: "🌲" },
    { title: "Night Fire", color: "linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)", icon: "🔥" },
    { title: "Ocean Breeze", color: "linear-gradient(135deg, #06B6D4 0%, #0E7490 100%)", icon: "🌊" },
    { title: "Purple Nebula", color: "linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)", icon: "✨" },
  ];

  // Dynamic preview card sizing based on canvas selection
  const isLandscape = selectedNode ? selectedNode.width > selectedNode.height : true;
  let tiltCardW = 220;
  let tiltCardH = 135;
  if (selectedNode && selectedNode.width > 0 && selectedNode.height > 0) {
    const aspect = selectedNode.width / selectedNode.height;
    if (aspect >= 1) {
      tiltCardW = Math.min(240, Math.max(160, Math.round(135 * aspect)));
      tiltCardH = Math.round(tiltCardW / aspect);
      if (tiltCardH > 140) {
        tiltCardH = 140;
        tiltCardW = Math.round(tiltCardH * aspect);
      }
    } else {
      tiltCardH = 140;
      tiltCardW = Math.min(220, Math.max(110, Math.round(140 * aspect)));
    }
  }

  const flipCardW = tiltCardW;
  const flipCardH = tiltCardH;
  const carouselMiniW = isLandscape ? 72 : 56;
  const carouselMiniH = isLandscape ? 46 : 72;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "360px 1fr",
        gap: "14px",
        height: "100%",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {/* ─── LEFT PANE: Settings & Controls ─── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          height: "100%",
          minHeight: 0,
          overflowY: "auto",
          paddingRight: "6px",
        }}
      >
        {/* Banner */}
        <div
          style={{
            padding: "8px 12px",
            background: "linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(168, 85, 247, 0.12) 100%)",
            border: "1px solid rgba(139, 92, 246, 0.25)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "15px" }}>🎲</span>
            <span style={{ fontWeight: 700, fontSize: "12px", color: "var(--text-primary)" }}>
              3D Prototyping Presets
            </span>
          </div>
          <span
            style={{
              fontSize: "9px",
              padding: "2px 6px",
              background: "rgba(16, 185, 129, 0.2)",
              color: "#34D399",
              borderRadius: "8px",
              fontWeight: 600,
            }}
          >
            Zero-AI Math
          </span>
        </div>

        {/* Canvas Selection Badge */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            fontSize: "12px",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden" }}>
            <span style={{ fontSize: "14px" }}>{selectedNode ? "🎯" : "ℹ️"}</span>
            <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontWeight: 600, color: "var(--text-primary)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden", maxWidth: "160px" }}>
                  {selectedNode ? selectedNode.name : "No node selected"}
                </span>
                {selectedPreviewUrl && (
                  <span style={{ fontSize: "8.5px", padding: "1px 5px", borderRadius: "6px", background: "rgba(99, 102, 241, 0.2)", color: "#818CF8", fontWeight: 700, whiteSpace: "nowrap" }}>
                    Fitted
                  </span>
                )}
              </div>
              <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
                {selectedNode
                  ? `${selectedNode.type} • ${Math.round(selectedNode.width)} × ${Math.round(selectedNode.height)}px`
                  : "A demo card will be created"}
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
              fontSize: "10.5px",
              cursor: "pointer",
            }}
          >
            🔄 Sync
          </button>
        </div>

        {/* Preset Selector Tabs */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flexShrink: 0 }}>
          <span style={{ fontSize: "10.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Choose 3D Preset
          </span>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px" }}>
            {/* Card 1: Hover Tilt */}
            <div
              onClick={() => setPresetType("hover-tilt")}
              style={{
                padding: "8px 6px",
                background: presetType === "hover-tilt" ? "rgba(99, 102, 241, 0.16)" : "var(--bg-secondary)",
                border: `1.5px solid ${presetType === "hover-tilt" ? "#6366F1" : "var(--border-default)"}`,
                borderRadius: "var(--radius-md)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: "4px",
                transition: "all 0.15s ease",
              }}
            >
              <span style={{ fontSize: "18px" }}>🎯</span>
              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)" }}>Hover Tilt</span>
              <span style={{ fontSize: "9px", color: "var(--text-secondary)", lineHeight: 1.2 }}>
                Tactile tilt
              </span>
            </div>

            {/* Card 2: Card Flip */}
            <div
              onClick={() => setPresetType("card-flip")}
              style={{
                padding: "8px 6px",
                background: presetType === "card-flip" ? "rgba(99, 102, 241, 0.16)" : "var(--bg-secondary)",
                border: `1.5px solid ${presetType === "card-flip" ? "#6366F1" : "var(--border-default)"}`,
                borderRadius: "var(--radius-md)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: "4px",
                transition: "all 0.15s ease",
              }}
            >
              <span style={{ fontSize: "18px" }}>💳</span>
              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)" }}>Card Flip</span>
              <span style={{ fontSize: "9px", color: "var(--text-secondary)", lineHeight: 1.2 }}>
                Front / Back
              </span>
            </div>

            {/* Card 3: Cylindrical Carousel */}
            <div
              onClick={() => setPresetType("cylindrical-carousel")}
              style={{
                padding: "8px 6px",
                background: presetType === "cylindrical-carousel" ? "rgba(99, 102, 241, 0.16)" : "var(--bg-secondary)",
                border: `1.5px solid ${presetType === "cylindrical-carousel" ? "#6366F1" : "var(--border-default)"}`,
                borderRadius: "var(--radius-md)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: "4px",
                transition: "all 0.15s ease",
              }}
            >
              <span style={{ fontSize: "18px" }}>🎡</span>
              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)" }}>Carousel</span>
              <span style={{ fontSize: "9px", color: "var(--text-secondary)", lineHeight: 1.2 }}>
                3D Cylinder
              </span>
            </div>
          </div>
        </div>

        {/* Preset Customization Controls */}
        <div
          style={{
            background: "var(--bg-secondary)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          {presetType === "hover-tilt" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Tilt Direction</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["left", "forward", "right"] as const).map((dir) => (
                    <button
                      key={dir}
                      onClick={() => {
                        setTiltDirection(dir);
                        setIsPreviewHovered(true);
                      }}
                      style={{
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        textTransform: "capitalize",
                        cursor: "pointer",
                        background: tiltDirection === dir ? "#6366F1" : "var(--bg-tertiary)",
                        color: tiltDirection === dir ? "#FFFFFF" : "var(--text-secondary)",
                        border: "1px solid var(--border-default)",
                      }}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Tilt Angle</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{tiltAngle}°</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="16"
                  step="1"
                  value={tiltAngle}
                  onChange={(e) => {
                    setTiltAngle(Number(e.target.value));
                    setIsPreviewHovered(true);
                  }}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Animation Duration</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{tiltDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.15"
                  max="0.8"
                  step="0.05"
                  value={tiltDuration}
                  onChange={(e) => setTiltDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>
            </>
          )}

          {presetType === "card-flip" && (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)" }}>Back Face Design</span>
                  {selectedNode && backNodeId && backStyle === "custom" && (
                    <button
                      onClick={handleSwapFrontBack}
                      style={{
                        background: "rgba(99, 102, 241, 0.15)",
                        border: "1px solid rgba(99, 102, 241, 0.35)",
                        color: "#A5B4FC",
                        borderRadius: "4px",
                        padding: "2px 6px",
                        fontSize: "9.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                      title="Swap Front & Back frames"
                    >
                      ⇄ Swap F/B
                    </button>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "4px" }}>
                  {(
                    [
                      { id: "custom", label: "🎨 Custom" },
                      { id: "clean", label: "📄 Clean" },
                      { id: "credit-card", label: "💳 CVV Card" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => {
                        setBackStyle(opt.id);
                        setIsCardFlipped(true);
                      }}
                      style={{
                        padding: "4px 4px",
                        borderRadius: "4px",
                        fontSize: "10px",
                        fontWeight: 600,
                        cursor: "pointer",
                        background: backStyle === opt.id ? "#6366F1" : "var(--bg-tertiary)",
                        color: backStyle === opt.id ? "#FFFFFF" : "var(--text-secondary)",
                        border: "1px solid var(--border-default)",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {backStyle === "custom" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "2px" }}>
                    <select
                      value={backNodeId || ""}
                      onChange={(e) => handleSelectBackFrame(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "5px 8px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        background: "var(--bg-tertiary)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-default)",
                        cursor: "pointer",
                      }}
                    >
                      <option value="">-- Pick Back Frame (or Shift-select 2) --</option>
                      {availableFrames
                        .filter((f) => f.id !== selectedNode?.id)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({f.width}×{f.height})
                          </option>
                        ))}
                    </select>
                    <span style={{ fontSize: "9.5px", color: backNodeId ? "#34D399" : "var(--text-secondary)" }}>
                      {backNodeId
                        ? `✓ Back: "${backNodeName || "Selected Frame"}"`
                        : "Tip: Shift+Click 2 frames on canvas or pick above"}
                    </span>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Flip Trigger</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["click", "hover"] as const).map((trig) => (
                    <button
                      key={trig}
                      onClick={() => setFlipTrigger(trig)}
                      style={{
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        textTransform: "capitalize",
                        cursor: "pointer",
                        background: flipTrigger === trig ? "#6366F1" : "var(--bg-tertiary)",
                        color: flipTrigger === trig ? "#FFFFFF" : "var(--text-secondary)",
                        border: "1px solid var(--border-default)",
                      }}
                    >
                      {trig}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Flip Speed</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{flipDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="1.0"
                  step="0.05"
                  value={flipDuration}
                  onChange={(e) => setFlipDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>
            </>
          )}

          {presetType === "cylindrical-carousel" && (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Ring Width (Radius X)</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{carouselRadiusX}px</span>
                </div>
                <input
                  type="range"
                  min="200"
                  max="600"
                  step="20"
                  value={carouselRadiusX}
                  onChange={(e) => setCarouselRadiusX(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Perspective Depth (Radius Y)</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{carouselRadiusY}px</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="220"
                  step="10"
                  value={carouselRadiusY}
                  onChange={(e) => setCarouselRadiusY(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Auto-Rotation Duration</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{carouselDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.3"
                  max="2.5"
                  step="0.05"
                  value={carouselDuration}
                  onChange={(e) => setCarouselDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>
            </>
          )}
        </div>

        {/* Action Button */}
        <button
          onClick={handleApplyPreset}
          disabled={isApplying}
          className="btn btn--primary"
          style={{
            padding: "10px",
            fontSize: "12px",
            fontWeight: 700,
            borderRadius: "var(--radius-md)",
            background: "linear-gradient(135deg, #6366F1 0%, #A855F7 100%)",
            boxShadow: "0 4px 14px rgba(99, 102, 241, 0.4)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            flexShrink: 0,
          }}
        >
          {isApplying ? (
            <>
              <span className="spinner" style={{ width: "14px", height: "14px" }} />
              <span>Applying 3D Preset...</span>
            </>
          ) : (
            <>
              <span>✨</span>
              <span>
                {presetType === "hover-tilt"
                  ? "Apply 3D Hover Tilt to Selection"
                  : presetType === "card-flip"
                    ? "Apply 3D Card Flip to Selection"
                    : "Create 3D Cylindrical Carousel"}
              </span>
            </>
          )}
        </button>

        {/* Result Display */}
        {result && (
          <div
            style={{
              padding: "10px 12px",
              background: result.success ? "rgba(16, 185, 129, 0.08)" : "rgba(239, 68, 68, 0.08)",
              border: `1px solid ${result.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
              borderRadius: "var(--radius-md)",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 600, fontSize: "11.5px", color: result.success ? "#10B981" : "#EF4444" }}>
                {result.success ? "✅ 3D Preset Applied!" : "❌ Failed to Apply"}
              </span>
              <div style={{ display: "flex", gap: "4px" }}>
                {result.playgroundId && (
                  <button
                    onClick={() => handleZoom(result.playgroundId)}
                    style={{
                      background: "rgba(99, 102, 241, 0.2)",
                      border: "none",
                      color: "#818CF8",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      fontSize: "10px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    🎮 Playground
                  </button>
                )}
                {result.instanceId && (
                  <button
                    onClick={() => handleZoom(result.instanceId)}
                    style={{
                      background: "rgba(16, 185, 129, 0.2)",
                      border: "none",
                      color: "#10B981",
                      padding: "2px 6px",
                      borderRadius: "4px",
                      fontSize: "10px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    🔍 Zoom
                  </button>
                )}
              </div>
            </div>
            {result.details && result.details.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "10px", color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {result.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
            {result.error && (
              <span style={{ fontSize: "10.5px", color: "#EF4444" }}>{result.error}</span>
            )}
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
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Live Interactive 3D Preview
          </span>
          <span style={{ fontSize: "10px", color: "#818CF8", fontWeight: 600, background: "rgba(99, 102, 241, 0.15)", padding: "2px 8px", borderRadius: "8px" }}>
            {presetType === "hover-tilt"
              ? isPreviewHovered ? `Tilted (${tiltAngle}° ${tiltDirection})` : "Hover card to test tilt"
              : presetType === "card-flip"
                ? isCardFlipped ? "Viewing Back Face" : "Viewing Front Face"
                : `Rotating (${carouselDuration}s loop)`}
          </span>
        </div>

        {/* 3D Stage Box (fills 100% height) */}
        <div
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            height: "100%",
            background: "radial-gradient(ellipse at 50% 40%, rgba(99, 102, 241, 0.14) 0%, rgba(10, 10, 18, 0.98) 100%)",
            border: "1px solid rgba(99, 102, 241, 0.25)",
            borderRadius: "var(--radius-lg)",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            perspective: "800px",
            userSelect: "none",
          }}
          onMouseEnter={() => {
            if (presetType === "hover-tilt") setIsPreviewHovered(true);
            if (presetType === "card-flip" && flipTrigger === "hover") setIsCardFlipped(true);
          }}
          onMouseLeave={() => {
            if (presetType === "hover-tilt") setIsPreviewHovered(false);
            if (presetType === "card-flip" && flipTrigger === "hover") setIsCardFlipped(false);
          }}
        >
          {/* Studio floor subtle perspective lines */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: "110px",
              background: "linear-gradient(to top, rgba(99, 102, 241, 0.09), transparent)",
              borderTop: "1px dashed rgba(255, 255, 255, 0.08)",
              pointerEvents: "none",
            }}
          />

          {/* ─── Preview Mode 1: Hover Tilt ─── */}
          {presetType === "hover-tilt" && (
            <div
              style={{
                width: selectedPreviewUrl ? `${tiltCardW}px` : "220px",
                height: selectedPreviewUrl ? `${tiltCardH}px` : "135px",
                borderRadius: "14px",
                background: selectedPreviewUrl ? "#0F172A" : "linear-gradient(135deg, #1E1B4B 0%, #0F172A 100%)",
                border: "1px solid rgba(139, 92, 246, 0.4)",
                padding: selectedPreviewUrl ? 0 : "16px",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                transform: getTiltTransform(),
                transformStyle: "preserve-3d",
                transition: `transform ${tiltDuration}s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow ${tiltDuration}s ease`,
                boxShadow: isPreviewHovered
                  ? "0 22px 36px -8px rgba(0, 0, 0, 0.7), 0 0 24px rgba(99, 102, 241, 0.4)"
                  : "0 8px 18px -4px rgba(0, 0, 0, 0.5)",
                cursor: "pointer",
                position: "relative",
              }}
              onClick={() => setIsPreviewHovered((prev) => !prev)}
            >
              {selectedPreviewUrl ? (
                <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "14px" }}>
                  <img
                    src={selectedPreviewUrl}
                    alt={selectedNode?.name || "Selected Card"}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: "center",
                      display: "block",
                    }}
                  />
                  {/* Specular Sheen Gloss Overlay */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: "14px",
                      background:
                        tiltDirection === "forward"
                          ? "linear-gradient(180deg, rgba(255, 255, 255, 0.45) 0%, rgba(255, 255, 255, 0.12) 25%, rgba(255, 255, 255, 0) 65%)"
                          : tiltDirection === "right"
                            ? "linear-gradient(225deg, rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0) 60%)"
                            : "linear-gradient(135deg, rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0) 60%)",
                      opacity: isPreviewHovered ? 1 : 0.2,
                      transition: `opacity ${tiltDuration}s ease`,
                      pointerEvents: "none",
                      zIndex: 10,
                    }}
                  />
                  {/* Selection badge */}
                  <div
                    style={{
                      position: "absolute",
                      top: "8px",
                      left: "8px",
                      background: "rgba(15, 23, 42, 0.8)",
                      backdropFilter: "blur(4px)",
                      border: "1px solid rgba(255, 255, 255, 0.2)",
                      borderRadius: "4px",
                      padding: "2px 6px",
                      fontSize: "9px",
                      fontWeight: 700,
                      color: "#818CF8",
                      zIndex: 15,
                      pointerEvents: "none",
                      maxWidth: "140px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {selectedNode?.name || "Selected Card"}
                  </div>
                </div>
              ) : (
                <>
                  {/* Specular Sheen Gloss Overlay */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: "14px",
                      background:
                        tiltDirection === "forward"
                          ? "linear-gradient(180deg, rgba(255, 255, 255, 0.35) 0%, rgba(255, 255, 255, 0.08) 25%, rgba(255, 255, 255, 0) 65%)"
                          : tiltDirection === "right"
                            ? "linear-gradient(225deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0) 60%)"
                            : "linear-gradient(135deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0) 60%)",
                      opacity: isPreviewHovered ? 1 : 0.25,
                      transition: `opacity ${tiltDuration}s ease`,
                      pointerEvents: "none",
                    }}
                  />

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: "rgba(99, 102, 241, 0.25)", color: "#818CF8" }}>
                      3D CARD
                    </span>
                    <span style={{ fontSize: "14px" }}>💳</span>
                  </div>

                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 700, color: "#FFFFFF" }}>Platinum Elite</div>
                    <div style={{ fontSize: "9px", color: "rgba(255, 255, 255, 0.6)", marginTop: "2px" }}>•••• 4829  |  EXP 09/29</div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ─── Preview Mode 2: Card Flip ─── */}
          {presetType === "card-flip" && (
            <div
              style={{
                width: selectedPreviewUrl ? `${flipCardW}px` : "220px",
                height: selectedPreviewUrl ? `${flipCardH}px` : "135px",
                perspective: "800px",
                cursor: "pointer",
              }}
              onClick={() => {
                if (flipTrigger === "click") setIsCardFlipped((prev) => !prev);
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  position: "relative",
                  transformStyle: "preserve-3d",
                  transition: `transform ${flipDuration}s cubic-bezier(0.4, 0, 0.2, 1)`,
                  transform: isCardFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                  boxShadow: "0 14px 28px -6px rgba(0, 0, 0, 0.6)",
                  borderRadius: "14px",
                }}
              >
                {/* FRONT FACE */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "14px",
                    background: selectedPreviewUrl ? "#0F172A" : "linear-gradient(135deg, #1E1B4B 0%, #0F172A 100%)",
                    border: "1px solid rgba(139, 92, 246, 0.4)",
                    padding: selectedPreviewUrl ? 0 : "16px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    overflow: "hidden",
                  }}
                >
                  {selectedPreviewUrl ? (
                    <div style={{ width: "100%", height: "100%", position: "relative" }}>
                      <img
                        src={selectedPreviewUrl}
                        alt={selectedNode?.name || "Front Card"}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "center",
                          display: "block",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: "8px",
                          left: "8px",
                          right: "8px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          zIndex: 10,
                        }}
                      >
                        <span
                          style={{
                            fontSize: "9px",
                            fontWeight: 700,
                            padding: "2px 6px",
                            borderRadius: "6px",
                            background: "rgba(15, 23, 42, 0.8)",
                            backdropFilter: "blur(4px)",
                            border: "1px solid rgba(255, 255, 255, 0.2)",
                            color: "#818CF8",
                          }}
                        >
                          FRONT
                        </span>
                        <span
                          style={{
                            fontSize: "9px",
                            padding: "2px 6px",
                            borderRadius: "6px",
                            background: "rgba(15, 23, 42, 0.8)",
                            backdropFilter: "blur(4px)",
                            color: "rgba(255, 255, 255, 0.9)",
                          }}
                        >
                          {flipTrigger === "click" ? "👆 Tap to Flip" : "🖱️ Hover to Flip"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: "rgba(99, 102, 241, 0.25)", color: "#818CF8" }}>
                          FRONT
                        </span>
                        <span style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.5)" }}>{flipTrigger === "click" ? "Tap to Flip" : "Hover to Flip"}</span>
                      </div>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 700, color: "#FFFFFF" }}>DesignForge Platinum</div>
                        <div style={{ fontSize: "9px", color: "rgba(255, 255, 255, 0.6)", marginTop: "2px" }}>•••• 8821  |  EXP 12/28</div>
                      </div>
                    </>
                  )}
                </div>

                {/* BACK FACE */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "14px",
                    background: "linear-gradient(135deg, #0F172A 0%, #1E1B4B 100%)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    transform: "rotateY(180deg)",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    overflow: "hidden",
                  }}
                >
                  {backStyle === "custom" && backPreviewUrl ? (
                    <div style={{ width: "100%", height: "100%", position: "relative" }}>
                      <img
                        src={backPreviewUrl}
                        alt={backNodeName || "Back Face"}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "center",
                          display: "block",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: "8px",
                          left: "8px",
                          fontSize: "9px",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "6px",
                          background: "rgba(15, 23, 42, 0.8)",
                          color: "#A5B4FC",
                          backdropFilter: "blur(4px)",
                        }}
                      >
                        BACK
                      </div>
                    </div>
                  ) : backStyle === "credit-card" ? (
                    <>
                      {/* Magnetic Stripe */}
                      <div style={{ width: "100%", height: "26px", background: "#050508", marginTop: "14px" }} />
                      {/* Signature + CVV */}
                      <div style={{ display: "flex", alignItems: "center", padding: "10px 14px 0", gap: "8px" }}>
                        <div style={{ flex: 1, height: "18px", background: "#F1F5F9", borderRadius: "3px" }} />
                        <div style={{ width: "36px", height: "18px", background: "#E2E8F0", borderRadius: "3px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "10px", fontWeight: 800, color: "#0F172A" }}>
                          892
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 14px 12px", fontSize: "7px", color: "#64748B" }}>
                        <span>AUTHORIZED SIGNATURE</span>
                        <span style={{ color: "#38BDF8", fontWeight: 700 }}>BACK FACE</span>
                      </div>
                    </>
                  ) : (
                    <div style={{ padding: "14px", display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: "9px", fontWeight: 700, padding: "2px 7px", borderRadius: "8px", background: "rgba(99, 102, 241, 0.25)", color: "#A5B4FC" }}>
                          BACK
                        </span>
                        <span style={{ fontSize: "9px", color: "rgba(255,255,255,0.45)" }}>Editable</span>
                      </div>
                      <div>
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "#FFFFFF" }}>
                          {selectedNode ? `${selectedNode.name} — Details` : "Clean Back Face"}
                        </div>
                        <div style={{ fontSize: "8.5px", color: "rgba(255,255,255,0.55)", marginTop: "4px", lineHeight: 1.3 }}>
                          Clean themed back face ready to customize on canvas — or pick a 2nd frame in settings.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ─── Preview Mode 3: Cylindrical Carousel ─── */}
          {presetType === "cylindrical-carousel" && (
            <div
              style={{
                position: "relative",
                width: "280px",
                height: "150px",
                transformStyle: "preserve-3d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {carouselMiniCards.map((card, i) => {
                const N = carouselMiniCards.length;
                const theta = carouselAngle + (2 * Math.PI * i) / N;
                // Perspective orbit math
                const rx = (carouselRadiusX / 360) * 88;
                const ry = (carouselRadiusY / 110) * 44;
                const x = rx * Math.sin(theta);
                const z = ry * Math.cos(theta); // -ry to +ry
                const y = -Math.cos(theta) * 6;
                const scale = 0.72 + 0.28 * ((z + ry) / (2 * ry));
                const rotY = -Math.sin(theta) * 16;
                const opacity = z < 0 ? 0.65 + 0.35 * ((z + ry) / ry) : 1;
                const zIndex = Math.round(z + 100);

                return (
                  <div
                    key={card.title}
                    style={{
                      position: "absolute",
                      width: selectedPreviewUrl ? `${carouselMiniW}px` : "56px",
                      height: selectedPreviewUrl ? `${carouselMiniH}px` : "72px",
                      borderRadius: "6px",
                      background: "#FFFFFF",
                      padding: selectedPreviewUrl ? 0 : "4px",
                      overflow: "hidden",
                      display: "flex",
                      flexDirection: "column",
                      transform: `translate3d(${x}px, ${y}px, ${z}px) rotateY(${rotY}deg) scale(${scale})`,
                      opacity,
                      zIndex,
                      boxShadow: z > 0 ? "0 10px 20px -4px rgba(0, 0, 0, 0.65)" : "0 4px 8px rgba(0, 0, 0, 0.35)",
                      transition: "opacity 0.1s linear",
                      pointerEvents: "none",
                    }}
                  >
                    {selectedPreviewUrl ? (
                      <div style={{ width: "100%", height: "100%", position: "relative" }}>
                        <img
                          src={selectedPreviewUrl}
                          alt={selectedNode?.name || `Card ${i + 1}`}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            objectPosition: "center",
                            display: "block",
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            background: "linear-gradient(135deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0) 60%)",
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            flex: 1,
                            borderRadius: "3px",
                            background: card.color,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "18px",
                          }}
                        >
                          {card.icon}
                        </div>
                        <div style={{ height: "12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <span style={{ fontSize: "6.5px", fontWeight: 700, color: "#334155", whiteSpace: "nowrap" }}>
                            {card.title.split(" ")[0]}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Preview Action Bar inside Preview Box */}
          <div
            style={{
              position: "absolute",
              bottom: "8px",
              right: "8px",
              display: "flex",
              gap: "6px",
              zIndex: 150,
            }}
          >
            {presetType === "hover-tilt" && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setAutoTiltActive((prev) => !prev);
                }}
                style={{
                  background: autoTiltActive ? "#6366F1" : "rgba(15, 23, 42, 0.75)",
                  color: "#FFFFFF",
                  border: "1px solid rgba(255, 255, 255, 0.2)",
                  borderRadius: "4px",
                  padding: "3px 8px",
                  fontSize: "10px",
                  fontWeight: 600,
                  cursor: "pointer",
                  backdropFilter: "blur(6px)",
                }}
              >
                {autoTiltActive ? "⏹ Stop Auto-Tilt" : "▶ Test Auto-Tilt"}
              </button>
            )}

            {presetType === "card-flip" && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCardFlipped((prev) => !prev);
                }}
                style={{
                  background: "rgba(15, 23, 42, 0.75)",
                  color: "#FFFFFF",
                  border: "1px solid rgba(255, 255, 255, 0.2)",
                  borderRadius: "4px",
                  padding: "3px 8px",
                  fontSize: "10px",
                  fontWeight: 600,
                  cursor: "pointer",
                  backdropFilter: "blur(6px)",
                }}
              >
                ↻ Flip Card
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
