/**
 * DesignForge AI — 3D Mockup Generator View
 *
 * Wraps any 2D mobile or desktop frame into a realistic 3D angled device mockup:
 * - Device templates: iPhone (Mobile), MacBook (Laptop), iPad (Tablet)
 * - Sliders/controls: Pitch (X-tilt), Yaw (Y-angle), Elevation, and Shadow Depth
 * - Pure client-side vector rendering & affine projection math
 *
 * Includes Interactive Real-time 3D Preview:
 * - Live 3D GPU-accelerated rendering matching exact Pitch, Yaw, Elevation, Shadow & Glare
 * - Interactive direct click-and-drag viewport to orbit angles seamlessly
 */

import React, { useState, useEffect, useRef } from "react";
import { useFigmaMessages } from "../hooks/useFigmaMessages";

interface SelectedFrameInfo {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  childrenCount: number;
  previewDataUrl?: string;
}

export const Mockup3DView: React.FC = () => {
  const { sendMessage } = useFigmaMessages();

  // Selection
  const [selectedFrame, setSelectedFrame] = useState<SelectedFrameInfo | null>(null);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);

  // Device Template
  const [deviceType, setDeviceType] = useState<"iphone" | "macbook" | "ipad">("iphone");

  // Controls
  const [pitch, setPitch] = useState<number>(-10);
  const [yaw, setYaw] = useState<number>(-18);
  const [elevation, setElevation] = useState<number>(24);
  const [shadowDepth, setShadowDepth] = useState<number>(60);
  const [showGlare, setShowGlare] = useState<boolean>(true);

  // Direct Drag-to-Orbit Tracking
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
        setSelectedPreviewUrl(previewUrl);

        if (selection.length > 0) {
          setSelectedFrame(selection[0]);
          // Auto-select template matching aspect ratio
          if (selection[0].width > selection[0].height) {
            setDeviceType("macbook");
          } else if (selection[0].width >= 700) {
            setDeviceType("ipad");
          } else {
            setDeviceType("iphone");
          }
        } else {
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

  // Direct mouse drag to orbit angles
  useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;

      const newYaw = Math.max(-45, Math.min(45, Math.round(dragStartRef.current.startYaw + dx * 0.4)));
      const newPitch = Math.max(-30, Math.min(30, Math.round(dragStartRef.current.startPitch - dy * 0.35)));

      setYaw(newYaw);
      setPitch(newPitch);
    };

    const onMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startPitch: pitch,
      startYaw: yaw,
    };
  };

  const handleGenerate = () => {
    setIsGenerating(true);
    setResult(null);

    sendMessage({
      type: "EXECUTE_CREATE_3D_MOCKUP",
      payload: {
        nodeId: selectedFrame?.id,
        deviceType,
        pitch,
        yaw,
        elevation,
        shadowDepth,
        showGlare,
      },
    });
  };

  const handleZoom = (nodeId?: string) => {
    if (!nodeId) return;
    sendMessage({ type: "ZOOM_TO_NODE", payload: { nodeId } });
  };

  // Quick angle presets
  const applyAnglePreset = (p: number, y: number, e: number) => {
    setPitch(p);
    setYaw(y);
    setElevation(e);
  };

  // Calculate live shadow factors
  const shadowAlpha = shadowDepth / 100;
  const yawOffset = Math.sin((yaw * Math.PI) / 180) * 20;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", paddingBottom: "24px" }}>
      {/* Header Banner */}
      <div
        style={{
          padding: "14px 16px",
          background: "linear-gradient(135deg, rgba(59, 130, 246, 0.12) 0%, rgba(14, 165, 233, 0.12) 100%)",
          border: "1px solid rgba(59, 130, 246, 0.25)",
          borderRadius: "var(--radius-md)",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "18px" }}>📐</span>
          <span style={{ fontWeight: 600, fontSize: "14px", color: "var(--text-primary)" }}>
            3D Device Mockup Generator
          </span>
          <span
            style={{
              marginLeft: "auto",
              fontSize: "10px",
              padding: "2px 8px",
              background: "rgba(16, 185, 129, 0.2)",
              color: "#34D399",
              borderRadius: "10px",
              fontWeight: 600,
            }}
          >
            Pure Vector
          </span>
        </div>
        <p style={{ margin: 0, fontSize: "11px", color: "var(--text-secondary)", lineHeight: 1.4 }}>
          Wrap any 2D mobile or desktop frame into a realistic 3D angled device mockup with hardware bezels, glare sheen, and soft contact shadows.
        </p>
      </div>

      {/* Selected Frame Info */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-md)",
          fontSize: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden" }}>
          <span style={{ fontSize: "14px" }}>{selectedFrame ? "🖼️" : "ℹ️"}</span>
          <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
              {selectedFrame ? selectedFrame.name : "No frame selected"}
            </span>
            <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>
              {selectedFrame
                ? `${Math.round(selectedFrame.width)} × ${Math.round(selectedFrame.height)}px`
                : "A sleek demo screen will be created"}
            </span>
          </div>
        </div>
        <button
          onClick={() => sendMessage({ type: "GET_CANVAS_SELECTION" })}
          style={{
            background: "none",
            border: "1px solid var(--border-default)",
            color: "var(--text-secondary)",
            padding: "4px 8px",
            borderRadius: "4px",
            fontSize: "11px",
            cursor: "pointer",
          }}
        >
          🔄 Refresh
        </button>
      </div>

      {/* Device Template Selector */}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
          Device Template
        </span>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
          {/* iPhone */}
          <div
            onClick={() => setDeviceType("iphone")}
            style={{
              padding: "12px 10px",
              background: deviceType === "iphone" ? "rgba(59, 130, 246, 0.16)" : "var(--bg-secondary)",
              border: `1.5px solid ${deviceType === "iphone" ? "#3B82F6" : "var(--border-default)"}`,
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
            <span style={{ fontSize: "22px" }}>📱</span>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-primary)" }}>iPhone 16</span>
            <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>Titanium Unibody</span>
          </div>

          {/* MacBook */}
          <div
            onClick={() => setDeviceType("macbook")}
            style={{
              padding: "12px 10px",
              background: deviceType === "macbook" ? "rgba(59, 130, 246, 0.16)" : "var(--bg-secondary)",
              border: `1.5px solid ${deviceType === "macbook" ? "#3B82F6" : "var(--border-default)"}`,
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
            <span style={{ fontSize: "22px" }}>💻</span>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-primary)" }}>MacBook Pro</span>
            <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>Laptop & Deck</span>
          </div>

          {/* iPad */}
          <div
            onClick={() => setDeviceType("ipad")}
            style={{
              padding: "12px 10px",
              background: deviceType === "ipad" ? "rgba(59, 130, 246, 0.16)" : "var(--bg-secondary)",
              border: `1.5px solid ${deviceType === "ipad" ? "#3B82F6" : "var(--border-default)"}`,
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
            <span style={{ fontSize: "22px" }}>📟</span>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-primary)" }}>iPad Pro</span>
            <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>Tablet Display</span>
          </div>
        </div>
      </div>

      {/* ─── LIVE INTERACTIVE 3D PREVIEW BOX ────────────────────── */}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Live Interactive 3D Preview
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "10px", color: "#38BDF8", fontWeight: 600, background: "rgba(56, 189, 248, 0.15)", padding: "2px 8px", borderRadius: "10px" }}>
              Pitch: {pitch}° | Yaw: {yaw}° | Elev: {elevation}px
            </span>
          </div>
        </div>

        <div
          onMouseDown={handleMouseDown}
          style={{
            position: "relative",
            height: "230px",
            background: "radial-gradient(ellipse at 50% 35%, rgba(59, 130, 246, 0.14) 0%, rgba(10, 15, 26, 0.98) 100%)",
            border: `1px solid ${isDragging ? "#3B82F6" : "rgba(59, 130, 246, 0.25)"}`,
            borderRadius: "var(--radius-lg)",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            perspective: "900px",
            perspectiveOrigin: "50% 45%",
            userSelect: "none",
            cursor: isDragging ? "grabbing" : "grab",
          }}
          title="Click and drag to orbit 3D angle"
        >
          {/* Subtle studio floor grid lines */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: "90px",
              background: "linear-gradient(to top, rgba(59, 130, 246, 0.08), transparent)",
              borderTop: "1px dashed rgba(255, 255, 255, 0.08)",
              pointerEvents: "none",
            }}
          />

          {/* Dynamic Layered Floor Shadows */}
          <div
            style={{
              position: "absolute",
              bottom: "32px",
              width: deviceType === "macbook" ? "240px" : deviceType === "ipad" ? "180px" : "130px",
              height: "36px",
              transform: `translateX(${-yawOffset}px) scaleX(${1 + elevation * 0.005})`,
              transition: isDragging ? "none" : "transform 0.15s ease-out",
              pointerEvents: "none",
            }}
          >
            {/* Occlusion Shadow */}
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
            {/* Diffuse Ambient Shadow */}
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

          {/* ─── 3D Device Model ─── */}
          <div
            style={{
              transform: `perspective(900px) rotateX(${pitch}deg) rotateY(${yaw}deg) translateY(-${elevation * 0.75}px)`,
              transformStyle: "preserve-3d",
              transition: isDragging ? "none" : "transform 0.15s cubic-bezier(0.2, 0.8, 0.4, 1)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              position: "relative",
            }}
          >
            {/* 1. iPhone 16 Pro */}
            {deviceType === "iphone" && (
              <div
                style={{
                  width: "120px",
                  height: "235px",
                  borderRadius: "28px",
                  background: "linear-gradient(135deg, #1E2430 0%, #0F1218 100%)",
                  border: "2px solid rgba(255, 255, 255, 0.22)",
                  boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.8), 0 16px 32px rgba(0, 0, 0, 0.6)",
                  padding: "5px",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                {/* Screen Display */}
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: "22px",
                    background: "linear-gradient(135deg, #090D16 0%, #04060A 100%)",
                    position: "relative",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    padding: selectedPreviewUrl ? "0" : "8px",
                  }}
                >
                  {/* Dynamic Island */}
                  <div
                    style={{
                      position: selectedPreviewUrl ? "absolute" : "relative",
                      top: selectedPreviewUrl ? "8px" : undefined,
                      left: selectedPreviewUrl ? "50%" : undefined,
                      transform: selectedPreviewUrl ? "translateX(-50%)" : undefined,
                      width: "42px",
                      height: "12px",
                      background: "#000000",
                      borderRadius: "6px",
                      margin: selectedPreviewUrl ? "0" : "0 auto 6px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "flex-end",
                      paddingRight: "4px",
                      zIndex: 15,
                    }}
                  >
                    <div style={{ width: "4px", height: "4px", borderRadius: "50%", background: "#1E3A8A" }} />
                  </div>

                  {selectedPreviewUrl ? (
                    <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "22px" }}>
                      <img
                        src={selectedPreviewUrl}
                        alt={selectedFrame?.name || "App screen"}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "top center",
                          display: "block",
                        }}
                      />
                    </div>
                  ) : (
                    /* Screen Content Miniature (Fallback) */
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px", padding: "4px 2px" }}>
                      <div style={{ fontSize: "8px", fontWeight: 700, color: "#FFFFFF" }}>Finance App</div>
                      <div style={{ width: "100%", height: "42px", borderRadius: "8px", background: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)", padding: "5px" }}>
                        <div style={{ fontSize: "6px", color: "rgba(255,255,255,0.7)" }}>BALANCE</div>
                        <div style={{ fontSize: "9px", fontWeight: 800, color: "#FFFFFF", marginTop: "2px" }}>$42,850</div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                        <div style={{ height: "16px", borderRadius: "4px", background: "rgba(255, 255, 255, 0.08)" }} />
                        <div style={{ height: "16px", borderRadius: "4px", background: "rgba(255, 255, 255, 0.08)" }} />
                      </div>
                    </div>
                  )}

                  {/* Specular Glare Reflection */}
                  {showGlare && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "linear-gradient(135deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.05) 35%, rgba(255, 255, 255, 0) 65%)",
                        pointerEvents: "none",
                        zIndex: 20,
                      }}
                    />
                  )}
                </div>
              </div>
            )}

            {/* 2. MacBook Pro */}
            {deviceType === "macbook" && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                {/* Display Lid */}
                <div
                  style={{
                    width: "210px",
                    height: "135px",
                    borderRadius: "10px",
                    background: "linear-gradient(135deg, #1E232E 0%, #11141B 100%)",
                    border: "2px solid rgba(255, 255, 255, 0.22)",
                    boxShadow: "0 14px 28px rgba(0, 0, 0, 0.6)",
                    padding: "5px 6px 12px",
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  {/* Screen */}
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
                    {/* Webcam Notch */}
                    <div
                      style={{
                        position: selectedPreviewUrl ? "absolute" : "relative",
                        top: selectedPreviewUrl ? 0 : "-8px",
                        left: selectedPreviewUrl ? "50%" : undefined,
                        transform: selectedPreviewUrl ? "translateX(-50%)" : undefined,
                        width: "32px",
                        height: "6px",
                        background: "#000000",
                        borderRadius: selectedPreviewUrl ? "0 0 3px 3px" : "2px",
                        margin: selectedPreviewUrl ? 0 : "-8px auto 6px",
                        zIndex: 15,
                      }}
                    />

                    {selectedPreviewUrl ? (
                      <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "5px" }}>
                        <img
                          src={selectedPreviewUrl}
                          alt={selectedFrame?.name || "MacBook screen"}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            objectPosition: "top center",
                            display: "block",
                          }}
                        />
                      </div>
                    ) : (
                      <>
                        <div style={{ fontSize: "8px", fontWeight: 700, color: "#FFFFFF" }}>Dashboard Analytics</div>
                        <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
                          <div style={{ flex: 1, height: "46px", borderRadius: "4px", background: "linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)" }} />
                          <div style={{ flex: 1, height: "46px", borderRadius: "4px", background: "rgba(255, 255, 255, 0.06)" }} />
                        </div>
                      </>
                    )}

                    {showGlare && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: "linear-gradient(135deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0) 60%)",
                          pointerEvents: "none",
                          zIndex: 20,
                        }}
                      />
                    )}
                  </div>
                </div>

                {/* Keyboard Base Deck Wedge */}
                <div
                  style={{
                    width: "226px",
                    height: "22px",
                    background: "linear-gradient(to bottom, #252A36 0%, #181B22 100%)",
                    borderRadius: "2px 2px 6px 6px",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    boxShadow: "0 8px 18px rgba(0, 0, 0, 0.7)",
                    marginTop: "-4px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {/* Trackpad */}
                  <div style={{ width: "48px", height: "12px", background: "#1C202A", borderRadius: "2px", border: "1px solid rgba(255, 255, 255, 0.1)" }} />
                </div>
              </div>
            )}

            {/* 3. iPad Pro */}
            {deviceType === "ipad" && (
              <div
                style={{
                  width: "160px",
                  height: "225px",
                  borderRadius: "18px",
                  background: "linear-gradient(135deg, #1C212B 0%, #0F1218 100%)",
                  border: "2px solid rgba(255, 255, 255, 0.2)",
                  boxShadow: "0 16px 32px rgba(0, 0, 0, 0.6)",
                  padding: "7px",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                {/* Screen */}
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: "12px",
                    background: "linear-gradient(135deg, #090E1A 0%, #04060B 100%)",
                    position: "relative",
                    overflow: "hidden",
                    padding: selectedPreviewUrl ? "0" : "8px",
                  }}
                >
                  {/* Camera pinhole */}
                  <div
                    style={{
                      position: selectedPreviewUrl ? "absolute" : "relative",
                      top: selectedPreviewUrl ? "5px" : undefined,
                      left: selectedPreviewUrl ? "50%" : undefined,
                      transform: selectedPreviewUrl ? "translateX(-50%)" : undefined,
                      width: "4px",
                      height: "4px",
                      borderRadius: "50%",
                      background: "#0F172A",
                      border: "1px solid rgba(255,255,255,0.2)",
                      margin: selectedPreviewUrl ? 0 : "0 auto 8px",
                      zIndex: 15,
                    }}
                  />

                  {selectedPreviewUrl ? (
                    <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", borderRadius: "12px" }}>
                      <img
                        src={selectedPreviewUrl}
                        alt={selectedFrame?.name || "iPad screen"}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: "top center",
                          display: "block",
                        }}
                      />
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: "8px", fontWeight: 700, color: "#FFFFFF" }}>iPad Tablet App</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginTop: "6px" }}>
                        <div style={{ height: "60px", borderRadius: "6px", background: "linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)" }} />
                        <div style={{ height: "60px", borderRadius: "6px", background: "rgba(255, 255, 255, 0.06)" }} />
                      </div>
                    </>
                  )}

                  {showGlare && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "linear-gradient(135deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0) 60%)",
                        pointerEvents: "none",
                        zIndex: 20,
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Orbit Control Hint Pill */}
          <div
            style={{
              position: "absolute",
              bottom: "8px",
              left: "8px",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              background: "rgba(15, 23, 42, 0.75)",
              color: "#94A3B8",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              borderRadius: "4px",
              padding: "3px 8px",
              fontSize: "9.5px",
              pointerEvents: "none",
              backdropFilter: "blur(6px)",
            }}
          >
            <span>🖱️</span>
            <span>Drag to Orbit</span>
          </div>

          {/* Reset Angle Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setPitch(-10);
              setYaw(-18);
              setElevation(24);
            }}
            style={{
              position: "absolute",
              bottom: "8px",
              right: "8px",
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
            ↺ Reset
          </button>
        </div>
      </div>

      {/* Quick Angle Presets */}
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
          Perspective Angles
        </span>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {[
            { label: "Hero Isometric", p: -10, y: -18, e: 24 },
            { label: "Frontal Tilt", p: -16, y: 0, e: 20 },
            { label: "Dynamic Side", p: -8, y: -32, e: 28 },
            { label: "Flat 2D", p: 0, y: 0, e: 0 },
          ].map((preset) => (
            <button
              key={preset.label}
              onClick={() => applyAnglePreset(preset.p, preset.y, preset.e)}
              style={{
                padding: "4px 10px",
                borderRadius: "4px",
                fontSize: "11px",
                cursor: "pointer",
                background: pitch === preset.p && yaw === preset.y ? "#3B82F6" : "var(--bg-secondary)",
                color: pitch === preset.p && yaw === preset.y ? "#FFFFFF" : "var(--text-secondary)",
                border: "1px solid var(--border-default)",
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3D Transform Sliders */}
      <div
        style={{
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-md)",
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        {/* Pitch (X-tilt) */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
            <span style={{ color: "var(--text-secondary)" }}>Pitch (X-axis Tilt)</span>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{pitch}°</span>
          </div>
          <input
            type="range"
            min="-30"
            max="30"
            step="1"
            value={pitch}
            onChange={(e) => setPitch(Number(e.target.value))}
            style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
          />
        </div>

        {/* Yaw (Y-angle) */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
            <span style={{ color: "var(--text-secondary)" }}>Yaw (Y-axis Angle)</span>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{yaw}°</span>
          </div>
          <input
            type="range"
            min="-45"
            max="45"
            step="1"
            value={yaw}
            onChange={(e) => setYaw(Number(e.target.value))}
            style={{ width: "100%", accentColor: "#3B82F6", cursor: "pointer" }}
          />
        </div>

        {/* Elevation */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
            <span style={{ color: "var(--text-secondary)" }}>Floating Elevation</span>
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

        {/* Shadow Depth */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
            <span style={{ color: "var(--text-secondary)" }}>Shadow Depth</span>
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

        {/* Glare Toggle */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "4px" }}>
          <span style={{ fontSize: "12px", color: "var(--text-primary)" }}>Screen Glare Reflection</span>
          <input
            type="checkbox"
            checked={showGlare}
            onChange={(e) => setShowGlare(e.target.checked)}
            style={{ cursor: "pointer", width: "16px", height: "16px", accentColor: "#3B82F6" }}
          />
        </div>
      </div>

      {/* Action Button */}
      <button
        onClick={handleGenerate}
        disabled={isGenerating}
        className="btn btn--primary btn--full btn--lg"
        style={{
          background: "linear-gradient(135deg, #3B82F6 0%, #0EA5E9 100%)",
          boxShadow: "0 4px 14px rgba(59, 130, 246, 0.4)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
        }}
      >
        {isGenerating ? (
          <>
            <span className="spinner" style={{ width: "14px", height: "14px" }} />
            <span>Rendering 3D Mockup...</span>
          </>
        ) : (
          <>
            <span>📐</span>
            <span>Generate 3D {deviceType.toUpperCase()} Mockup</span>
          </>
        )}
      </button>

      {/* Result Display */}
      {result && (
        <div
          style={{
            padding: "14px",
            background: result.success ? "rgba(16, 185, 129, 0.08)" : "rgba(239, 68, 68, 0.08)",
            border: `1px solid ${result.success ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
            borderRadius: "var(--radius-md)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 600, fontSize: "13px", color: result.success ? "#10B981" : "#EF4444" }}>
              {result.success ? "✅ 3D Mockup Generated!" : "❌ Mockup Generation Failed"}
            </span>
            {result.mockupNodeId && (
              <button
                onClick={() => handleZoom(result.mockupNodeId)}
                style={{
                  background: "rgba(16, 185, 129, 0.2)",
                  border: "none",
                  color: "#10B981",
                  padding: "3px 8px",
                  borderRadius: "4px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                🔍 Zoom to Mockup
              </button>
            )}
          </div>

          {result.details && result.details.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "11px", color: "var(--text-secondary)", lineHeight: 1.5 }}>
              {result.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}

          {result.error && (
            <span style={{ fontSize: "11px", color: "#EF4444" }}>{result.error}</span>
          )}
        </div>
      )}
    </div>
  );
};
