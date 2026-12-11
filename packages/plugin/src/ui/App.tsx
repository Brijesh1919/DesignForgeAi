import React, { useEffect } from "react";
import { useAppStore } from "./stores/appStore";
import { useFigmaMessages } from "./hooks/useFigmaMessages";
import { useAnalysis } from "./hooks/useAnalysis";
import { Header } from "./components/Header";
import { UploadZone } from "./components/UploadZone";
import { ProcessingView } from "./components/ProcessingView";
import { ResultView } from "./components/ResultView";
import { HistoryPanel } from "./components/HistoryPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { DebugConsole } from "./components/DebugConsole";
import { CodeWorkspace } from "./components/CodeWorkspace";
import { GenerateAIView } from "./components/GenerateAIView";
import { WebsiteUrlView } from "./components/WebsiteUrlView";
import { AgentBridgeView } from "./components/AgentBridgeView";
import { ExportCodeView } from "./components/ExportCodeView";
import { ResponsiveView } from "./components/ResponsiveView";
import { Presets3DView } from "./components/Presets3DView";
import { Mockup3DView } from "./components/Mockup3DView";
import { TokensView } from "./components/TokensView";
import { FeatureTabs } from "./components/FeatureTabs";
import { DirectAiKeyBar } from "./components/DirectAiKeyBar";
import "./styles/theme.css";

const ToastItem: React.FC<{ toast: any; onRemove: (id: string) => void }> = ({ toast, onRemove }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onRemove(toast.id);
    }, 3000);
    return () => clearTimeout(timer);
  }, [toast.id, onRemove]);

  return (
    <div
      className={`toast toast--${toast.type}`}
      onClick={() => onRemove(toast.id)}
      style={{ cursor: "pointer" }}
    >
      {toast.message}
    </div>
  );
};

export const App: React.FC = () => {
  const {
    currentView,
    setView,
    selectedImage,
    clearImage,
    toasts,
    removeToast,
    settings,
    inputMode,
    setInputMode,
    htmlContent,
    cssContent,
    setHtmlContent,
    setCssContent,
  } = useAppStore();

  const { sendMessage } = useFigmaMessages();
  const { startAnalysis, generateHtmlFromScreenshot } = useAnalysis();

  // Load initial settings and history on mount
  useEffect(() => {
    sendMessage({ type: "LOAD_SETTINGS" });
    sendMessage({ type: "LOAD_HISTORY" });
  }, [sendMessage]);

  // Maintain standard spacious 980x720 studio window size across all tabs
  useEffect(() => {
    if (currentView === "upload" && inputMode === "export-code") {
      // Handled internally by ExportCodeView (allows 980x720 or 1280x820 when expanded)
    } else {
      sendMessage({ type: "RESIZE_WINDOW", payload: { width: 980, height: 720 } });
    }
  }, [currentView, inputMode, sendMessage]);

  const handleSaveSettings = (newSettings: typeof settings) => {
    sendMessage({ type: "SAVE_SETTINGS", payload: newSettings });
  };

  const handleDeleteHistory = (id: string) => {
    sendMessage({ type: "DELETE_HISTORY_ITEM", payload: { id } });
  };

  const handleClearHistory = () => {
    sendMessage({ type: "CLEAR_HISTORY" });
  };

  const handleRegenerate = () => {
    clearImage();
    setHtmlContent("");
    setCssContent("");
    setView("upload");
  };

  const isStudioMode =
    inputMode === "export-code" ||
    inputMode === "html-css" ||
    inputMode === "3d-presets" ||
    inputMode === "3d-mockup" ||
    inputMode === "tokens-studio" ||
    Boolean(htmlContent || cssContent);

  return (
    <div className="app" data-theme={settings.theme === "system" ? "dark" : settings.theme}>
      <Header />
      <main
        className="app__content"
        style={{
          padding: "12px 16px",
          display: "flex",
          flexDirection: "column",
          flex: 1,
          width: "100%",
          minWidth: 0,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {currentView === "upload" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              flex: 1,
              width: "100%",
              minHeight: 0,
              minWidth: 0,
            }}
          >
            {/* Input Mode Selector */}
            {(!htmlContent && !cssContent) && <FeatureTabs />}

            {/* Scrollable Main View Area */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                overflowY: isStudioMode ? "hidden" : "auto",
                overflowX: "hidden",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {inputMode === "screenshot" && !htmlContent && !cssContent ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <DirectAiKeyBar />
                  <UploadZone />
                  {selectedImage && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
                      <button onClick={startAnalysis} className="btn btn--primary btn--full btn--lg">
                        ✨ Generate Design
                      </button>
                      <button onClick={generateHtmlFromScreenshot} className="btn btn--secondary btn--full">
                        🎨 Generate HTML & CSS
                      </button>
                    </div>
                  )}
                </div>
              ) : inputMode === "generate-ai" && !htmlContent && !cssContent ? (
                <GenerateAIView />
              ) : inputMode === "website-url" && !htmlContent && !cssContent ? (
                <WebsiteUrlView />
              ) : inputMode === "export-code" && !htmlContent && !cssContent ? (
                <ExportCodeView />
              ) : inputMode === "responsive" && !htmlContent && !cssContent ? (
                <ResponsiveView />
              ) : inputMode === "3d-presets" && !htmlContent && !cssContent ? (
                <Presets3DView />
              ) : inputMode === "3d-mockup" && !htmlContent && !cssContent ? (
                <Mockup3DView />
              ) : inputMode === "tokens-studio" && !htmlContent && !cssContent ? (
                <TokensView />
              ) : inputMode === "agent-bridge" && !htmlContent && !cssContent ? (
                <AgentBridgeView />
              ) : inputMode === "html-css" && !htmlContent && !cssContent ? (
                <CodeWorkspace />
              ) : selectedImage && (htmlContent || cssContent) ? (
                <div style={{ display: "flex", gap: "12px", flex: 1, minHeight: 0, width: "100%", overflow: "hidden" }}>
                  {/* Left Pane: Original Screenshot */}
                  <div
                    className="card"
                    style={{
                      flex: "0 0 280px",
                      display: "flex",
                      flexDirection: "column",
                      padding: "12px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "var(--radius-md)",
                      overflow: "hidden",
                      minHeight: 0,
                    }}
                  >
                    <h4 style={{ margin: "0 0 8px 0", fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>
                      📸 Original Screenshot
                    </h4>
                    <div
                      style={{
                        flex: 1,
                        minHeight: 0,
                        overflow: "auto",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "var(--bg-tertiary)",
                        borderRadius: "6px",
                        padding: "8px",
                      }}
                    >
                      <img
                        src={selectedImage.base64}
                        alt="Original UI"
                        style={{
                          maxWidth: "100%",
                          maxHeight: "100%",
                          objectFit: "contain",
                          borderRadius: "4px",
                          boxShadow: "var(--shadow-sm)",
                        }}
                      />
                    </div>
                  </div>

                  {/* Right Pane: Code Workspace */}
                  <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <CodeWorkspace />
                  </div>
                </div>
              ) : (
                <CodeWorkspace />
              )}
            </div>
          </div>
        )}

        {currentView === "processing" && <ProcessingView />}

        {currentView === "result" && (
          <ResultView onRegenerate={handleRegenerate} />
        )}

        {currentView === "history" && (
          <HistoryPanel onDelete={handleDeleteHistory} onClear={handleClearHistory} />
        )}

        {currentView === "settings" && (
          <SettingsPanel onSave={handleSaveSettings} />
        )}

        {currentView === "debug" && <DebugConsole />}
      </main>

      {/* Toast notifications */}
      <div className="toasts-container">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onRemove={removeToast} />
        ))}
      </div>
    </div>
  );
};
