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

import React, { useState, useEffect } from "react";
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

type DeckSourceMode = "auto" | "children";

type PresetType =
  | "hover-tilt"
  | "card-flip"
  | "cylindrical-carousel"
  | "coverflow"
  | "card-deck"
  | "floating-levitate"
  | "isometric-wall";

export const Presets3DView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();

  // Selection (Single, Multi-Select Option A, and Container Children Option B)
  const [selectedNode, setSelectedNode] = useState<SelectedNodeInfo | null>(null);
  const [selectedNodes, setSelectedNodes] = useState<SelectedNodeInfo[]>([]);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [availableFrames, setAvailableFrames] = useState<AvailableFrameInfo[]>([]);
  const [deckSourceMode, setDeckSourceMode] = useState<DeckSourceMode>("auto");
  const [childCards, setChildCards] = useState<SelectedNodeInfo[]>([]);
  const [isLoadingChildren, setIsLoadingChildren] = useState<boolean>(false);

  // Active preset
  const [presetType, setPresetType] = useState<PresetType>("hover-tilt");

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
  const [showFlipHint, setShowFlipHint] = useState<boolean>(false);

  // Options: Carousel
  const [carouselRadiusX, setCarouselRadiusX] = useState<number>(360);
  const [carouselRadiusY, setCarouselRadiusY] = useState<number>(110);
  const [carouselDuration, setCarouselDuration] = useState<number>(0.85);

  // Options: Coverflow
  const [coverflowSpread, setCoverflowSpread] = useState<number>(360);
  const [coverflowDuration, setCoverflowDuration] = useState<number>(0.45);
  const [coverflowAutoPlay, setCoverflowAutoPlay] = useState<boolean>(false);
  const [coverflowFocus, setCoverflowFocus] = useState<number>(0);

  // Options: Card Deck
  const [deckStyle, setDeckStyle] = useState<"fan" | "wallet">("fan");
  const [deckTrigger, setDeckTrigger] = useState<"click" | "auto">("click");
  const [deckDuration, setDeckDuration] = useState<number>(0.45);
  const [deckTopIdx, setDeckTopIdx] = useState<number>(0);
  const [deckSlideOut, setDeckSlideOut] = useState<{
    cardIdx: number;
    side: "left" | "right";
    phase: "out" | "in";
  } | null>(null);

  // Options: Floating Levitate
  const [floatHeight, setFloatHeight] = useState<number>(22);
  const [floatDuration, setFloatDuration] = useState<number>(1.4);
  const [floatPhase, setFloatPhase] = useState<number>(0);

  // Options: Isometric Wall
  const [wallDirection, setWallDirection] = useState<"left" | "right">("left");
  const [wallAngle, setWallAngle] = useState<number>(26);
  const [gridGap, setGridGap] = useState<number>(22);
  const [hoverLift, setHoverLift] = useState<number>(20);
  const [hoveredTileIdx, setHoveredTileIdx] = useState<number | null>(null);

  // Live Interactive Preview State
  const [isPreviewHovered, setIsPreviewHovered] = useState<boolean>(false);
  const [isCardFlipped, setIsCardFlipped] = useState<boolean>(false);
  const [autoTiltActive, setAutoTiltActive] = useState<boolean>(false);
  const [carouselAngle, setCarouselAngle] = useState<number>(0);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [didDragGesture, setDidDragGesture] = useState<boolean>(false);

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
        const selection: SelectedNodeInfo[] = msg.payload?.selection || [];
        const previewUrl = msg.payload?.previewDataUrl || selection[0]?.previewDataUrl || null;
        const secondPreview = msg.payload?.secondaryPreviewUrl || selection[1]?.previewDataUrl || null;
        const frames: AvailableFrameInfo[] = msg.payload?.availableFrames || [];

        setAvailableFrames(frames);
        setSelectedPreviewUrl(previewUrl);
        setSelectedNodes(selection);
        setChildCards([]);
        setIsLoadingChildren(false);

        if (selection.length >= 2) {
          setDeckSourceMode("auto");
        }

        if (selection.length > 0) {
          setSelectedNode(selection[0] ?? null);
          if (selection.length >= 2 && selection[1]) {
            setBackNodeId(selection[1].id);
            setBackNodeName(selection[1].name);
            setBackPreviewUrl(secondPreview);
            setBackStyle("custom");
          }
        } else {
          setSelectedNode(null);
        }
      } else if (msg.type === "CHILD_PREVIEWS_RESULT") {
        setIsLoadingChildren(false);
        const items: SelectedNodeInfo[] = (msg.payload?.items || []).map((item: any) => ({
          id: item.id,
          name: item.name,
          type: item.type,
          width: item.width,
          height: item.height,
          childrenCount: 0,
          previewDataUrl: item.previewDataUrl,
        }));
        setChildCards(items);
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

  // Real-time animation loop for 3D Carousel & Floating Levitate previews
  useEffect(() => {
    if (presetType !== "cylindrical-carousel" && presetType !== "floating-levitate") return;
    let animId: number;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      if (presetType === "cylindrical-carousel") {
        const speed = (2 * Math.PI) / (Math.max(0.4, carouselDuration) * 4500);
        setCarouselAngle((prev) => (prev + dt * speed) % (2 * Math.PI));
      } else {
        const speed = (2 * Math.PI) / (Math.max(0.6, floatDuration) * 2000);
        setFloatPhase((prev) => (prev + dt * speed) % (2 * Math.PI));
      }
      animId = requestAnimationFrame(step);
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [presetType, carouselDuration, floatDuration]);

  const triggerDeckStep = (side: "left" | "right" = "left") => {
    if (deckSlideOut) return;
    const halfMs = Math.max(140, Math.round(deckDuration * 500));
    const movingCard = deckTopIdx;
    setDeckSlideOut({ cardIdx: movingCard, side, phase: "out" });
    setTimeout(() => {
      setDeckTopIdx((prev) => (prev + 1) % 4);
      setDeckSlideOut({ cardIdx: movingCard, side, phase: "in" });
      setTimeout(() => setDeckSlideOut(null), halfMs);
    }, halfMs);
  };

  // Auto-cycle for Coverflow & Card Deck when enabled
  useEffect(() => {
    if (presetType === "coverflow" && coverflowAutoPlay) {
      const id = setInterval(() => setCoverflowFocus((p) => (p + 1) % 5), 1400);
      return () => clearInterval(id);
    }
    if (presetType === "card-deck" && deckTrigger === "auto") {
      const id = setInterval(() => triggerDeckStep("left"), 1400);
      return () => clearInterval(id);
    }
  }, [presetType, coverflowAutoPlay, deckTrigger, deckTopIdx, deckDuration]);

  // Auto-tilt timer toggle
  useEffect(() => {
    if (!autoTiltActive || presetType !== "hover-tilt") return;
    const interval = setInterval(() => {
      setIsPreviewHovered((prev) => !prev);
    }, 1100);
    return () => clearInterval(interval);
  }, [autoTiltActive, presetType]);

  const isMultiCardPreset =
    presetType === "coverflow" || presetType === "card-deck" || presetType === "isometric-wall";

  const hasUnpackableChildren = Boolean(
    selectedNodes.length === 1 &&
      selectedNode &&
      selectedNode.childrenCount >= 2 &&
      (selectedNode.type === "FRAME" ||
        selectedNode.type === "GROUP" ||
        selectedNode.type === "SECTION" ||
        selectedNode.type === "COMPONENT" ||
        selectedNode.type === "INSTANCE")
  );

  // Request child card thumbnails when Option B ("Use Inside Frame/Group") is active
  useEffect(() => {
    if (
      isMultiCardPreset &&
      deckSourceMode === "children" &&
      selectedNodes.length === 1 &&
      hasUnpackableChildren &&
      selectedNode?.id
    ) {
      setIsLoadingChildren(true);
      sendMessage({
        type: "EXPORT_CHILD_PREVIEWS",
        payload: { nodeId: selectedNode.id, maxCount: 6 },
      });
    }
  }, [isMultiCardPreset, deckSourceMode, selectedNodes.length, hasUnpackableChildren, selectedNode?.id, sendMessage]);

  const maxSlotsForPreset = presetType === "card-deck" ? 4 : presetType === "coverflow" ? 5 : 6;
  const activeMultiCards: SelectedNodeInfo[] =
    isMultiCardPreset && selectedNodes.length >= 2
      ? selectedNodes.slice(0, maxSlotsForPreset)
      : isMultiCardPreset && deckSourceMode === "children" && childCards.length >= 2
        ? childCards.slice(0, maxSlotsForPreset)
        : [];

  const getSlotPreview = (slotIdx: number, fallbackTitle: string): { url: string | null; title: string } => {
    if (activeMultiCards.length >= 2) {
      const card = activeMultiCards[slotIdx % activeMultiCards.length];
      return {
        url: card?.previewDataUrl || selectedPreviewUrl || null,
        title: card?.name || fallbackTitle,
      };
    }
    return {
      url: selectedPreviewUrl,
      title: selectedNode?.name || fallbackTitle,
    };
  };

  const handleApplyPreset = () => {
    setIsApplying(true);
    setResult(null);

    const activeDuration =
      presetType === "hover-tilt"
        ? tiltDuration
        : presetType === "card-flip"
          ? flipDuration
          : presetType === "coverflow"
            ? coverflowDuration
            : presetType === "card-deck"
              ? deckDuration
              : presetType === "floating-levitate"
                ? floatDuration
                : presetType === "isometric-wall"
                  ? 0.3
                  : carouselDuration;

    const cardNodeIds =
      activeMultiCards.length >= 2 ? activeMultiCards.map((c) => c.id) : undefined;
    const unpackContainerChildren =
      isMultiCardPreset && selectedNodes.length === 1 && deckSourceMode === "children"
        ? true
        : undefined;

    sendMessage({
      type: "EXECUTE_APPLY_3D_PRESET",
      payload: {
        presetType,
        nodeId: selectedNode?.id,
        options: {
          backNodeId: backStyle === "custom" ? backNodeId || undefined : undefined,
          backStyle,
          cardNodeIds,
          unpackContainerChildren,
          tiltDirection,
          tiltAngle: presetType === "isometric-wall" ? wallAngle : tiltAngle,
          trigger: presetType === "card-deck" ? deckTrigger : flipTrigger,
          duration: activeDuration,
          radiusX: presetType === "coverflow" ? coverflowSpread : carouselRadiusX,
          radiusY: carouselRadiusY,
          deckStyle,
          floatHeight,
          wallDirection,
          gridGap,
          hoverLift,
          autoPlay: coverflowAutoPlay,
        },
      },
    });
  };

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

  // Dynamic preview card sizing based on canvas selection (or unpacked child cards in Option B)
  const previewSizeSource =
    activeMultiCards.length >= 2 && activeMultiCards[0] ? activeMultiCards[0] : selectedNode;
  const isLandscape = previewSizeSource ? previewSizeSource.width > previewSizeSource.height : true;
  let tiltCardW = 220;
  let tiltCardH = 135;
  if (previewSizeSource && previewSizeSource.width > 0 && previewSizeSource.height > 0) {
    const aspect = previewSizeSource.width / previewSizeSource.height;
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
        gridTemplateColumns: "360px minmax(0, 1fr)",
        gap: "14px",
        width: "100%",
        minWidth: 0,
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
                  {isMultiCardPreset && activeMultiCards.length >= 2
                    ? `${activeMultiCards.length} Cards Ready`
                    : selectedNode
                      ? selectedNode.name
                      : "No node selected"}
                </span>
                {(selectedPreviewUrl || activeMultiCards.length >= 2) && (
                  <span style={{ fontSize: "8.5px", padding: "1px 5px", borderRadius: "6px", background: "rgba(99, 102, 241, 0.2)", color: "#818CF8", fontWeight: 700, whiteSpace: "nowrap" }}>
                    {isMultiCardPreset && activeMultiCards.length >= 2
                      ? selectedNodes.length >= 2
                        ? "Multi-Select"
                        : "Inner Items"
                      : "Fitted"}
                  </span>
                )}
              </div>
              <span style={{ fontSize: "10px", color: "var(--text-secondary)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden", maxWidth: "210px" }}>
                {presetType === "card-flip" && selectedNode
                  ? backStyle === "custom" && backNodeName
                    ? `Front + Back ("${backNodeName}")`
                    : "Front only • Shift+Click 2 cards for custom back"
                  : isMultiCardPreset && activeMultiCards.length >= 2
                    ? activeMultiCards.map((c) => c.name).slice(0, 3).join(", ") + (activeMultiCards.length > 3 ? ` +${activeMultiCards.length - 3}` : "")
                    : selectedNode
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

        {/* Preset Selector Grid (7 Popular 3D Presets) */}
        <div style={{ display: "flex", flexDirection: "column", gap: "5px", flexShrink: 0 }}>
          <span style={{ fontSize: "10.5px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Choose 3D Preset
          </span>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "5px" }}>
            {(
              [
                { id: "hover-tilt", icon: "🎯", title: "Hover Tilt", sub: "Tactile" },
                { id: "card-flip", icon: "💳", title: "Card Flip", sub: "2-Sided" },
                { id: "cylindrical-carousel", icon: "🎡", title: "Carousel", sub: "3D Ring" },
                { id: "coverflow", icon: "🗂️", title: "Coverflow", sub: "Hero Fan" },
                { id: "card-deck", icon: "🃏", title: "Card Deck", sub: "Stack/Fan" },
                { id: "floating-levitate", icon: "✨", title: "Levitate", sub: "Auto Float" },
                { id: "isometric-wall", icon: "📐", title: "Iso Wall", sub: "Bento Pop" },
              ] as const
            ).map((item) => (
              <div
                key={item.id}
                onClick={() => setPresetType(item.id)}
                style={{
                  padding: "6px 3px",
                  background: presetType === item.id ? "rgba(99, 102, 241, 0.18)" : "var(--bg-secondary)",
                  border: `1.5px solid ${presetType === item.id ? "#6366F1" : "var(--border-default)"}`,
                  borderRadius: "var(--radius-sm)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: "2px",
                  transition: "all 0.15s ease",
                }}
              >
                <span style={{ fontSize: "15px" }}>{item.icon}</span>
                <span style={{ fontSize: "9.5px", fontWeight: 600, color: "var(--text-primary)", whiteSpace: "nowrap" }}>
                  {item.title}
                </span>
                <span style={{ fontSize: "8px", color: "var(--text-secondary)", lineHeight: 1.1 }}>
                  {item.sub}
                </span>
              </div>
            ))}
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
                  <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                    <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)" }}>Back Face Design</span>
                    <button
                      type="button"
                      onClick={() => setShowFlipHint((prev) => !prev)}
                      title="Select 2 frames on canvas (Shift+Click Front & Back) to flip between your own Front & Back cards!"
                      style={{
                        width: "15px",
                        height: "15px",
                        borderRadius: "50%",
                        border: "1px solid rgba(129, 140, 248, 0.55)",
                        background: showFlipHint ? "rgba(99, 102, 241, 0.35)" : "rgba(99, 102, 241, 0.14)",
                        color: "#A5B4FC",
                        fontSize: "9.5px",
                        fontWeight: 700,
                        lineHeight: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      i
                    </button>
                  </div>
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

                {(showFlipHint || !backNodeId) && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "6px",
                      padding: "6px 8px",
                      borderRadius: "5px",
                      background: "rgba(99, 102, 241, 0.1)",
                      border: "1px solid rgba(99, 102, 241, 0.25)",
                      fontSize: "9.5px",
                      color: "#C7D2FE",
                      lineHeight: 1.35,
                    }}
                  >
                    <span style={{ flexShrink: 0 }}>ℹ️</span>
                    <span>
                      <strong>2-Sided Flip:</strong> Hold <strong>Shift</strong> &amp; select 2 cards (1st = Front, 2nd = Back), or choose <strong>Custom</strong> below to pick a back frame.
                    </span>
                  </div>
                )}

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

          {isMultiCardPreset && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                padding: "8px 9px",
                borderRadius: "6px",
                background: "rgba(99, 102, 241, 0.08)",
                border: "1px solid rgba(99, 102, 241, 0.24)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-primary)" }}>
                  Cards / Photos Source
                </span>
                <span style={{ fontSize: "9.5px", fontWeight: 600, color: "#818CF8" }}>
                  {selectedNodes.length >= 2
                    ? `${selectedNodes.length} Selected`
                    : deckSourceMode === "children" && childCards.length >= 2
                      ? `${childCards.length} Inner Items`
                      : selectedNode
                        ? "Single × Repeat"
                        : "Demo Deck"}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px" }}>
                <button
                  onClick={() => setDeckSourceMode("auto")}
                  style={{
                    padding: "4px 6px",
                    borderRadius: "5px",
                    fontSize: "10px",
                    fontWeight: 600,
                    cursor: "pointer",
                    background:
                      selectedNodes.length >= 2 || deckSourceMode === "auto"
                        ? "#6366F1"
                        : "var(--bg-tertiary)",
                    color:
                      selectedNodes.length >= 2 || deckSourceMode === "auto"
                        ? "#FFFFFF"
                        : "var(--text-secondary)",
                    border: "1px solid var(--border-default)",
                  }}
                >
                  Selected ({selectedNodes.length})
                </button>
                <button
                  onClick={() => {
                    if (!hasUnpackableChildren) return;
                    setDeckSourceMode("children");
                  }}
                  disabled={!hasUnpackableChildren}
                  style={{
                    padding: "4px 6px",
                    borderRadius: "5px",
                    fontSize: "10px",
                    fontWeight: 600,
                    cursor: hasUnpackableChildren ? "pointer" : "not-allowed",
                    opacity: hasUnpackableChildren ? 1 : 0.5,
                    background:
                      selectedNodes.length < 2 && deckSourceMode === "children"
                        ? "#6366F1"
                        : "var(--bg-tertiary)",
                    color:
                      selectedNodes.length < 2 && deckSourceMode === "children"
                        ? "#FFFFFF"
                        : "var(--text-secondary)",
                    border: "1px solid var(--border-default)",
                  }}
                >
                  Inside Frame ({hasUnpackableChildren ? selectedNode?.childrenCount : 0})
                </button>
              </div>

              {activeMultiCards.length >= 2 && (
                <div style={{ display: "flex", gap: "4px", overflowX: "auto", paddingTop: "2px" }}>
                  {activeMultiCards.map((c, ci) => (
                    <div
                      key={`${c.id}-${ci}`}
                      title={c.name}
                      style={{
                        width: "30px",
                        height: "30px",
                        borderRadius: "4px",
                        overflow: "hidden",
                        border: "1px solid rgba(129, 140, 248, 0.45)",
                        background: "var(--bg-tertiary)",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "9px",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {c.previewDataUrl ? (
                        <img
                          src={c.previewDataUrl}
                          alt={c.name}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        ci + 1
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: "9.5px", color: "var(--text-secondary)", lineHeight: 1.35 }}>
                {selectedNodes.length >= 2
                  ? `Using ${Math.min(selectedNodes.length, maxSlotsForPreset)} Shift+Selected canvas items.`
                  : deckSourceMode === "children"
                    ? isLoadingChildren
                      ? "Loading child cards & photos..."
                      : childCards.length >= 2
                        ? `Using ${Math.min(childCards.length, maxSlotsForPreset)} items inside "${selectedNode?.name}".`
                        : "Need 2+ visible frames or photos inside container."
                    : hasUnpackableChildren
                      ? `Shift+Click multiple cards, or click Inside Frame (${selectedNode?.childrenCount}) to use each child.`
                      : "Tip: Shift+Click 2–6 cards/photos on canvas for distinct cards."}
              </div>
            </div>
          )}

          {presetType === "coverflow" && (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Deck Spread Width</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{coverflowSpread}px</span>
                </div>
                <input
                  type="range"
                  min="240"
                  max="480"
                  step="20"
                  value={coverflowSpread}
                  onChange={(e) => setCoverflowSpread(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Slide Speed</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{coverflowDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="0.8"
                  step="0.05"
                  value={coverflowDuration}
                  onChange={(e) => setCoverflowDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11px", color: "var(--text-secondary)" }}>Auto-Advance Loop</span>
                <input
                  type="checkbox"
                  checked={coverflowAutoPlay}
                  onChange={(e) => setCoverflowAutoPlay(e.target.checked)}
                  style={{ cursor: "pointer", width: "14px", height: "14px", accentColor: "#6366F1" }}
                />
              </div>
            </>
          )}

          {presetType === "card-deck" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Stack Style</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["fan", "wallet"] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setDeckStyle(st)}
                      style={{
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        textTransform: "capitalize",
                        cursor: "pointer",
                        background: deckStyle === st ? "#6366F1" : "var(--bg-tertiary)",
                        color: deckStyle === st ? "#FFFFFF" : "var(--text-secondary)",
                        border: "1px solid var(--border-default)",
                      }}
                    >
                      {st === "fan" ? "Fanned Hand" : "Wallet Stack"}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Advance Trigger</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["click", "auto"] as const).map((tr) => (
                    <button
                      key={tr}
                      onClick={() => setDeckTrigger(tr)}
                      style={{
                        padding: "3px 8px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        textTransform: "capitalize",
                        cursor: "pointer",
                        background: deckTrigger === tr ? "#6366F1" : "var(--bg-tertiary)",
                        color: deckTrigger === tr ? "#FFFFFF" : "var(--text-secondary)",
                        border: "1px solid var(--border-default)",
                      }}
                    >
                      {tr === "click" ? "On Click" : "Auto Loop"}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Deal Duration</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{deckDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.25"
                  max="0.8"
                  step="0.05"
                  value={deckDuration}
                  onChange={(e) => setDeckDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>
            </>
          )}

          {presetType === "floating-levitate" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Float Angle</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["left", "right"] as const).map((dir) => (
                    <button
                      key={dir}
                      onClick={() => setTiltDirection(dir)}
                      style={{
                        padding: "3px 10px",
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
                  <span style={{ color: "var(--text-secondary)" }}>Levitation Lift</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{floatHeight}px</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="40"
                  step="2"
                  value={floatHeight}
                  onChange={(e) => setFloatHeight(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Float Cycle Speed</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{floatDuration}s</span>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="2.5"
                  step="0.1"
                  value={floatDuration}
                  onChange={(e) => setFloatDuration(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>
            </>
          )}

          {presetType === "isometric-wall" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--text-primary)" }}>Wall Direction</span>
                <div style={{ display: "flex", gap: "4px" }}>
                  {(["left", "right"] as const).map((dir) => (
                    <button
                      key={dir}
                      onClick={() => setWallDirection(dir)}
                      style={{
                        padding: "3px 10px",
                        borderRadius: "4px",
                        fontSize: "10.5px",
                        textTransform: "capitalize",
                        cursor: "pointer",
                        background: wallDirection === dir ? "#6366F1" : "var(--bg-tertiary)",
                        color: wallDirection === dir ? "#FFFFFF" : "var(--text-secondary)",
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
                  <span style={{ color: "var(--text-secondary)" }}>Isometric Angle</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{wallAngle}°</span>
                </div>
                <input
                  type="range"
                  min="8"
                  max="36"
                  step="2"
                  value={wallAngle}
                  onChange={(e) => setWallAngle(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Grid Spacing</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{gridGap}px</span>
                </div>
                <input
                  type="range"
                  min="12"
                  max="40"
                  step="2"
                  value={gridGap}
                  onChange={(e) => setGridGap(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "#6366F1", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Hover Pop Elevation</span>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{hoverLift}px</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="36"
                  step="2"
                  value={hoverLift}
                  onChange={(e) => setHoverLift(Number(e.target.value))}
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
                    : presetType === "cylindrical-carousel"
                      ? "Create 3D Cylindrical Carousel"
                      : presetType === "coverflow"
                        ? "Create 3D Coverflow Showcase"
                        : presetType === "card-deck"
                          ? "Create 3D Swipeable Card Deck"
                          : presetType === "floating-levitate"
                            ? "Apply 3D Floating Levitation"
                            : "Create 3D Isometric Bento Wall"}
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
          minWidth: 0,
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
                : presetType === "cylindrical-carousel"
                  ? `Rotating (${carouselDuration}s loop)`
                  : presetType === "coverflow"
                    ? `Drag or click slides (${coverflowFocus + 1} / 5 focused)`
                    : presetType === "card-deck"
                      ? `Drag or click deck (${deckStyle === "fan" ? "Fanned" : "Wallet"} • Card ${deckTopIdx + 1})`
                      : presetType === "floating-levitate"
                        ? `Levitating (${floatHeight}px • ${floatDuration}s)`
                        : `Hover any tile to pop (${wallAngle}° ${wallDirection} iso)`}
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

          {/* 3D Coverflow Showcase Live Preview (Supports Drag-to-Swipe & Click-to-Focus) */}
          {presetType === "coverflow" && (() => {
            const aspect = tiltCardH > 0 ? tiltCardW / tiltCardH : 1.3;
            const cardH = Math.min(185, Math.max(115, Math.round(tiltCardH * 1.15)));
            const cardW = Math.min(185, Math.max(88, Math.round(cardH * aspect)));
            const spreadFactor = coverflowSpread / 360;
            const spreadX = Math.round(cardW * 0.62 * spreadFactor);
            const coverflowItems = carouselMiniCards.slice(0, 5);

            return (
              <div
                onPointerDown={(e) => {
                  setDragStartPos({ x: e.clientX, y: e.clientY });
                  setDragOffset({ x: 0, y: 0 });
                  setDidDragGesture(false);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragStartPos) return;
                  const dx = e.clientX - dragStartPos.x;
                  const dy = e.clientY - dragStartPos.y;
                  setDragOffset({ x: dx, y: dy });
                  if (Math.hypot(dx, dy) > 6) setDidDragGesture(true);
                }}
                onPointerUp={(e) => {
                  if (!dragStartPos) return;
                  if (dragOffset.x < -26) {
                    setCoverflowFocus((p) => (p + 1) % coverflowItems.length);
                  } else if (dragOffset.x > 26) {
                    setCoverflowFocus((p) => (p + coverflowItems.length - 1) % coverflowItems.length);
                  }
                  setDragStartPos(null);
                  setDragOffset({ x: 0, y: 0 });
                  try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
                }}
                onPointerCancel={() => {
                  setDragStartPos(null);
                  setDragOffset({ x: 0, y: 0 });
                }}
                style={{
                  position: "relative",
                  width: "100%",
                  height: "360px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: dragStartPos ? "grabbing" : "grab",
                  touchAction: "none",
                }}
              >
                {coverflowItems.map((item, idx) => {
                  const total = coverflowItems.length;
                  let offset = (idx - coverflowFocus + total) % total;
                  if (offset > Math.floor(total / 2)) offset -= total;
                  const abs = Math.abs(offset);
                  const dragNudge = dragStartPos ? dragOffset.x * (offset === 0 ? 0.55 : 0.35) : 0;
                  const xShift = offset * spreadX * (1 - abs * 0.08) + dragNudge;
                  const yShift = -abs * 6;
                  const scale = Math.max(0.62, 1.0 - abs * 0.16);
                  const rotDeg = -offset * 5;
                  const opacity = offset === 0 ? 1 : abs === 2 ? 0.56 : 0.84;
                  const zIndex = offset === 0 ? 30 : abs === 1 ? 20 : 5;

                  const slotMedia = getSlotPreview(idx, `Slide ${idx + 1}`);
                  const hasSlotPreview = Boolean(slotMedia.url);

                  return (
                    <div
                      key={`coverflow-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!didDragGesture) setCoverflowFocus(idx);
                      }}
                      style={{
                        position: "absolute",
                        width: `${cardW}px`,
                        height: `${cardH}px`,
                        borderRadius: "12px",
                        overflow: "hidden",
                        cursor: dragStartPos ? "grabbing" : offset === 0 ? "grab" : "pointer",
                        transform: `translate3d(${xShift}px, ${yShift}px, 0) rotate(${rotDeg}deg) scale(${scale})`,
                        opacity,
                        zIndex,
                        transition: dragStartPos
                          ? "none"
                          : `transform ${coverflowDuration}s cubic-bezier(0.22, 1, 0.36, 1), opacity ${coverflowDuration}s ease`,
                        boxShadow:
                          offset === 0
                            ? "0 20px 38px -10px rgba(0, 0, 0, 0.55), 0 0 0 2px rgba(99, 102, 241, 0.55)"
                            : "0 10px 20px -6px rgba(0, 0, 0, 0.38)",
                        border: "1px solid rgba(255, 255, 255, 0.25)",
                        background: hasSlotPreview ? "#FFFFFF" : item.color,
                      }}
                    >
                      {hasSlotPreview && slotMedia.url ? (
                        <div style={{ width: "100%", height: "100%", position: "relative" }}>
                          <img
                            src={slotMedia.url}
                            alt={slotMedia.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                              pointerEvents: "none",
                            }}
                          />
                          {offset !== 0 && (
                            <div
                              style={{
                                position: "absolute",
                                inset: 0,
                                background: `rgba(15, 23, 42, ${abs === 1 ? 0.14 : 0.28})`,
                                pointerEvents: "none",
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            background: `linear-gradient(145deg, ${item.color} 0%, #0F172A 130%)`,
                            padding: "12px",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            color: "#FFFFFF",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: "18px" }}>{item.icon}</span>
                            <span
                              style={{
                                fontSize: "9px",
                                fontWeight: 700,
                                padding: "2px 6px",
                                borderRadius: "99px",
                                background: "rgba(255,255,255,0.18)",
                              }}
                            >
                              0{idx + 1}
                            </span>
                          </div>
                          <div>
                            <div style={{ fontSize: "11px", fontWeight: 700, marginBottom: "2px" }}>
                              {item.title}
                            </div>
                            <div style={{ fontSize: "9px", opacity: 0.78 }}>
                              {offset === 0 ? "Drag or Next" : "Click to focus"}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* 3D Swipeable Card Deck Live Preview (Supports Drag-to-Deal & Click) */}
          {presetType === "card-deck" && (() => {
            const aspect = tiltCardH > 0 ? tiltCardW / tiltCardH : 1.3;
            const cardH = Math.min(190, Math.max(120, Math.round(tiltCardH * 1.18)));
            const cardW = Math.min(200, Math.max(96, Math.round(cardH * aspect)));

            return (
              <div
                onPointerDown={(e) => {
                  setDragStartPos({ x: e.clientX, y: e.clientY });
                  setDragOffset({ x: 0, y: 0 });
                  setDidDragGesture(false);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragStartPos) return;
                  const dx = e.clientX - dragStartPos.x;
                  const dy = e.clientY - dragStartPos.y;
                  setDragOffset({ x: dx, y: dy });
                  if (Math.hypot(dx, dy) > 6) setDidDragGesture(true);
                }}
                onPointerUp={(e) => {
                  if (!dragStartPos) return;
                  if (dragOffset.x < -22) {
                    triggerDeckStep("left");
                  } else if (dragOffset.x > 22) {
                    triggerDeckStep("right");
                  } else if (Math.abs(dragOffset.y) > 24 || !didDragGesture) {
                    triggerDeckStep("left");
                  }
                  setDragStartPos(null);
                  setDragOffset({ x: 0, y: 0 });
                  try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
                }}
                onPointerCancel={() => {
                  setDragStartPos(null);
                  setDragOffset({ x: 0, y: 0 });
                }}
                style={{
                  position: "relative",
                  width: "340px",
                  height: "360px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: dragStartPos ? "grabbing" : "grab",
                  touchAction: "none",
                }}
              >
                {carouselMiniCards.slice(0, 4).map((item, idx) => {
                  const depth = (idx - deckTopIdx + 4) % 4; // 0 = front card
                  const isFan = deckStyle === "fan";
                  const stepSec = Math.max(0.14, Number((deckDuration * 0.5).toFixed(2)));
                  const isAnimatingThis = deckSlideOut?.cardIdx === idx;
                  const outDist = Math.round(cardW * 0.96);

                  let dx = isFan ? depth * 18 - 22 : 0;
                  let dy = isFan ? -depth * 5 + 8 : -depth * 15 + 22;
                  let rot = isFan ? depth * 4.5 : 0;
                  let scale = Math.max(0.76, 1 - depth * 0.065);
                  let opacity = Math.max(0.74, 1 - depth * 0.08);
                  let zIndex = 40 - depth * 10;

                  if (isAnimatingThis && deckSlideOut.phase === "out") {
                    // Always peel the FRONT card wide off the top (zIndex 60) and tuck it to the back
                    const sign = deckSlideOut.side === "right" ? 1 : -1;
                    dx = sign * outDist;
                    dy = -14;
                    rot = sign * 13;
                    scale = 0.92;
                    opacity = 0.94;
                    zIndex = 60;
                  } else if (depth === 0 && dragStartPos) {
                    dx += dragOffset.x * 0.85;
                    dy += dragOffset.y * 0.45;
                    rot += dragOffset.x * 0.09;
                  }

                  const slotMedia = getSlotPreview(idx, `Deck Card ${idx + 1}`);
                  const hasSlotPreview = Boolean(slotMedia.url);

                  return (
                    <div
                      key={`deck-${idx}`}
                      style={{
                        position: "absolute",
                        width: `${cardW}px`,
                        height: `${cardH}px`,
                        borderRadius: "12px",
                        overflow: "hidden",
                        transform: `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg) scale(${scale})`,
                        opacity,
                        zIndex,
                        transition:
                          depth === 0 && dragStartPos
                            ? "none"
                            : `transform ${stepSec}s cubic-bezier(0.22, 1, 0.36, 1), opacity ${stepSec}s ease`,
                        boxShadow:
                          depth === 0
                            ? "0 18px 34px -8px rgba(0, 0, 0, 0.52)"
                            : "0 8px 18px -6px rgba(0, 0, 0, 0.3)",
                        border: "1px solid rgba(255, 255, 255, 0.28)",
                        background: hasSlotPreview ? "#FFFFFF" : item.color,
                      }}
                    >
                      {hasSlotPreview && slotMedia.url ? (
                        <div style={{ width: "100%", height: "100%", position: "relative" }}>
                          <img
                            src={slotMedia.url}
                            alt={slotMedia.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                              pointerEvents: "none",
                            }}
                          />
                          {depth > 0 && (
                            <div
                              style={{
                                position: "absolute",
                                inset: 0,
                                background: `rgba(15, 23, 42, ${depth * 0.14})`,
                                pointerEvents: "none",
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            background: `linear-gradient(150deg, ${item.color} 0%, #1E293B 125%)`,
                            padding: "14px",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            color: "#FFFFFF",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontSize: "18px" }}>{item.icon}</span>
                            <span
                              style={{
                                fontSize: "9px",
                                fontWeight: 700,
                                padding: "2px 6px",
                                borderRadius: "4px",
                                background: "rgba(255,255,255,0.18)",
                              }}
                            >
                              Card {idx + 1}/4
                            </span>
                          </div>
                          <div>
                            <div style={{ fontSize: "12px", fontWeight: 700 }}>{item.title}</div>
                            <div style={{ fontSize: "9.5px", opacity: 0.78, marginTop: "3px" }}>
                              {depth === 0 ? "Drag or click to deal ↺" : `Depth #${depth + 1}`}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* 3D Floating / Levitation Loop Live Preview (Exact unit-column matrix match with Figma!) */}
          {presetType === "floating-levitate" && (() => {
            const wave = Math.sin(floatPhase); // -1 .. +1
            const t = (wave + 1) / 2; // 0 (Float Low) .. 1 (Float High)
            const liftY = Math.round(floatHeight * (0.35 - t) * 0.9);
            const sign = tiltDirection === "right" ? 1 : -1;
            const axDeg = sign * (5 + 2.0 * t);
            const ayDeg = sign * (2.5 + 1.5 * t);
            const ax = (axDeg * Math.PI) / 180;
            const ay = (ayDeg * Math.PI) / 180;
            const a = Math.cos(ax);
            const c = Math.sin(ax);
            const b = -Math.sin(ay);
            const d = Math.cos(ay);
            const shadowScale = 1 - t * 0.24;
            const shadowOpacity = 0.36 - t * 0.14;

            return (
              <div
                style={{
                  position: "relative",
                  width: "320px",
                  height: "360px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: `${tiltCardW}px`,
                    height: `${tiltCardH}px`,
                    borderRadius: "14px",
                    overflow: "hidden",
                    transform: `translateY(${liftY}px) matrix(${a}, ${c}, ${b}, ${d}, 0, 0)`,
                    boxShadow: "0 22px 42px -12px rgba(0, 0, 0, 0.55)",
                    border: "1px solid rgba(255, 255, 255, 0.35)",
                    background: "#FFFFFF",
                  }}
                >
                  {selectedPreviewUrl ? (
                    <img
                      src={selectedPreviewUrl}
                      alt={selectedNode?.name || "Floating Preview"}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block",
                        pointerEvents: "none",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        background: "linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)",
                        padding: "20px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        color: "#FFFFFF",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span
                          style={{
                            fontSize: "10px",
                            fontWeight: 700,
                            letterSpacing: "0.08em",
                            background: "rgba(255,255,255,0.2)",
                            padding: "4px 8px",
                            borderRadius: "4px",
                          }}
                        >
                          LEVITATING
                        </span>
                        <span style={{ fontSize: "18px" }}>☁️</span>
                      </div>
                      <div>
                        <div style={{ fontSize: "16px", fontWeight: 700, marginBottom: "4px" }}>
                          {selectedNode ? selectedNode.name : "Floating Hero Card"}
                        </div>
                        <div style={{ fontSize: "11px", opacity: 0.85 }}>
                          {floatHeight}px lift • {floatDuration}s loop
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Ground Shadow */}
                <div
                  style={{
                    width: `${Math.round(tiltCardW * 0.78)}px`,
                    height: "18px",
                    marginTop: "26px",
                    borderRadius: "50%",
                    background: "radial-gradient(ellipse at center, rgba(0, 0, 0, 0.65) 0%, rgba(0, 0, 0, 0) 72%)",
                    transform: `scale(${shadowScale})`,
                    opacity: shadowOpacity,
                    filter: "blur(5px)",
                  }}
                />
              </div>
            );
          })()}

          {/* 3D Isometric Bento Wall Live Preview (Exact unit-column matrix match with Figma!) */}
          {presetType === "isometric-wall" && (() => {
            const sign = wallDirection === "right" ? 1 : -1;
            const ax = (sign * wallAngle * Math.PI) / 180;
            const ay = (sign * Math.round(wallAngle * 1.2) * Math.PI) / 180;
            const a = Math.cos(ax);
            const c = Math.sin(ax);
            const b = -Math.sin(ay);
            const d = Math.cos(ay);

            const aspect = tiltCardH > 0 ? tiltCardW / tiltCardH : 1.3;
            const tileH = aspect < 1 ? 82 : Math.max(54, Math.round(82 / aspect));
            const tileW = aspect < 1 ? Math.max(52, Math.round(82 * aspect)) : 82;

            const wallCount =
              activeMultiCards.length >= 2 && activeMultiCards.length <= 4 ? 4 : 6;
            const wallCols = wallCount === 4 ? 2 : 3;
            const tiles = [
              ...carouselMiniCards.slice(0, 5),
              { title: "Live Metrics", color: "#0D9488", icon: "📈" },
            ].slice(0, wallCount);

            return (
              <div
                style={{
                  width: "100%",
                  height: "360px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${wallCols}, ${tileW}px)`,
                    gap: `${Math.max(8, Math.round(gridGap * 0.55))}px`,
                    padding: "16px",
                    borderRadius: "16px",
                    background: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(148, 163, 184, 0.25)",
                    transform: `matrix(${a}, ${c}, ${b}, ${d}, 0, 0) scale(0.92)`,
                    boxShadow: "0 24px 44px -16px rgba(0, 0, 0, 0.55)",
                  }}
                >
                  {tiles.map((tile, idx) => {
                    const isHovered = hoveredTileIdx === idx;
                    const tileMedia = getSlotPreview(idx, `Iso Tile ${idx + 1}`);
                    const hasTilePreview = Boolean(tileMedia.url);
                    return (
                      <div
                        key={`iso-tile-${idx}`}
                        onMouseEnter={() => setHoveredTileIdx(idx)}
                        onMouseLeave={() => setHoveredTileIdx(null)}
                        style={{
                          width: `${tileW}px`,
                          height: `${tileH}px`,
                          borderRadius: "10px",
                          overflow: "hidden",
                          cursor: "pointer",
                          position: "relative",
                          background: hasTilePreview ? "#FFFFFF" : tile.color,
                          transform: isHovered
                            ? `translate3d(${wallDirection === "left" ? -Math.round(hoverLift * 0.25) : Math.round(hoverLift * 0.25)}px, ${-Math.round(hoverLift * 0.8)}px, 0) scale(1.04)`
                            : "translate3d(0, 0, 0) scale(1)",
                          transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease",
                          boxShadow: isHovered
                            ? "0 18px 28px -8px rgba(79, 70, 229, 0.65), 0 0 0 2px rgba(129, 140, 248, 0.9)"
                            : "0 6px 12px -4px rgba(0, 0, 0, 0.45)",
                          border: "1px solid rgba(255, 255, 255, 0.25)",
                        }}
                      >
                        {hasTilePreview && tileMedia.url ? (
                          <img
                            src={tileMedia.url}
                            alt={tileMedia.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                              pointerEvents: "none",
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: "100%",
                              height: "100%",
                              background: `linear-gradient(145deg, ${tile.color} 0%, #0F172A 130%)`,
                              padding: "8px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              color: "#FFFFFF",
                            }}
                          >
                            <span style={{ fontSize: "15px" }}>{tile.icon}</span>
                            <div style={{ fontSize: "9px", fontWeight: 700, lineHeight: 1.2 }}>
                              {tile.title}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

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

            {presetType === "coverflow" && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setCoverflowFocus((prev) => (prev + 4) % 5);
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
                  ← Prev
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setCoverflowFocus((prev) => (prev + 1) % 5);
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
                  Next →
                </button>
              </>
            )}

            {presetType === "card-deck" && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  triggerDeckStep("left");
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
                Next ↺
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
