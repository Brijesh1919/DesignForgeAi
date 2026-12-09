/**
 * DesignForge AI — Direct Browser-to-AI Client
 *
 * Calls Google Gemini, OpenRouter, or OpenAI REST APIs directly from the
 * plugin UI iframe using the user's API key, removing any need to run a
 * local backend server for Photo, AI Create, or Inline Canvas Copilot modes.
 */

import type { PluginSettings } from "../../shared/types";

export type AiProviderId = "gemini" | "openrouter" | "openai" | "ollama" | "backend";

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  isDirect: boolean;
  requiresKey: boolean;
  defaultModel: string;
  presetModels: string[];
  keyPlaceholder: string;
  helperText: string;
}

export const PROVIDER_PRESETS: Record<AiProviderId, ProviderPreset> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini (Direct — No Backend)",
    isDirect: true,
    requiresKey: true,
    defaultModel: "gemini-3.5-flash-lite",
    presetModels: [
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-2.0-flash",
    ],
    keyPlaceholder: "AIza... (Google AI Studio API Key)",
    helperText: "Calls Google Gemini directly from Figma. Get a free key at aistudio.google.com.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (Direct — No Backend)",
    isDirect: true,
    requiresKey: true,
    defaultModel: "google/gemini-2.5-flash",
    presetModels: [
      "google/gemini-2.5-flash",
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-sonnet",
      "qwen/qwen2.5-vl-72b-instruct:free",
    ],
    keyPlaceholder: "sk-or-v1-... (OpenRouter API Key)",
    helperText: "Calls OpenRouter directly from Figma with any vision/chat model slug.",
  },
  openai: {
    id: "openai",
    label: "OpenAI (Direct — No Backend)",
    isDirect: true,
    requiresKey: true,
    defaultModel: "gpt-4o-mini",
    presetModels: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    keyPlaceholder: "sk-... (OpenAI API Key)",
    helperText: "Calls OpenAI directly from Figma using GPT-4o / GPT-4.1 models.",
  },
  backend: {
    id: "backend",
    label: "Local Backend Server (localhost:3001)",
    isDirect: false,
    requiresKey: false,
    defaultModel: "google/gemini-2.5-flash",
    presetModels: ["google/gemini-2.5-flash", "qwen2.5vl:3b"],
    keyPlaceholder: "Optional server key override",
    helperText: "Routes requests through your local DesignForge backend server.",
  },
  ollama: {
    id: "ollama",
    label: "Ollama (via Local Backend)",
    isDirect: false,
    requiresKey: false,
    defaultModel: "qwen2.5vl:3b",
    presetModels: ["qwen2.5vl:3b", "llama3.2-vision"],
    keyPlaceholder: "Not required for local Ollama",
    helperText: "Routes requests to Ollama through your local DesignForge backend server.",
  },
};

export function normalizeProviderId(aiProvider?: string): AiProviderId {
  if (
    aiProvider === "gemini" ||
    aiProvider === "openrouter" ||
    aiProvider === "openai" ||
    aiProvider === "ollama" ||
    aiProvider === "backend"
  ) {
    return aiProvider;
  }
  return "gemini";
}

export function isDirectProvider(aiProvider?: string): boolean {
  const id = normalizeProviderId(aiProvider);
  return PROVIDER_PRESETS[id].isDirect;
}

export function getDefaultModelForProvider(aiProvider?: string): string {
  const id = normalizeProviderId(aiProvider);
  return PROVIDER_PRESETS[id].defaultModel;
}

function resolveModel(settings: PluginSettings): string {
  const provider = normalizeProviderId(settings.aiProvider);
  const preset = PROVIDER_PRESETS[provider];
  const raw = (settings.geminiModel || "").trim();
  if (!raw) return preset.defaultModel;

  // Avoid sending an Ollama local tag to Gemini/OpenAI or vice-versa
  if (provider === "gemini" && (raw.includes(":") || raw.includes("/"))) {
    return raw.includes("/") ? raw.split("/").pop() || preset.defaultModel : preset.defaultModel;
  }
  if (provider === "openai" && (raw.includes(":") || raw.includes("/"))) {
    return raw.includes("/") ? raw.split("/").pop() || preset.defaultModel : preset.defaultModel;
  }
  return raw;
}

function stripDataUriPrefix(base64OrDataUrl: string): string {
  const idx = base64OrDataUrl.indexOf(",");
  return idx !== -1 ? base64OrDataUrl.slice(idx + 1).trim() : base64OrDataUrl.trim();
}

function toDataUri(base64OrDataUrl: string, mimeType = "image/png"): string {
  if (base64OrDataUrl.startsWith("data:")) return base64OrDataUrl;
  return `data:${mimeType};base64,${base64OrDataUrl.trim()}`;
}

interface DirectCallOptions {
  settings: PluginSettings;
  systemPrompt: string;
  userPrompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
  temperature?: number;
}

async function callDirectAI(options: DirectCallOptions): Promise<string> {
  const provider = normalizeProviderId(options.settings.aiProvider);
  const preset = PROVIDER_PRESETS[provider];
  const apiKey = (options.settings.apiKey || "").trim();

  if (!preset.isDirect) {
    throw new Error("Current AI provider requires the local backend server.");
  }
  if (!apiKey) {
    throw new Error(
      `Enter your ${preset.label.split(" (")[0]} API key in the AI Setup bar above to run without a backend.`
    );
  }

  const model = resolveModel(options.settings);
  const temperature = options.temperature ?? 0.2;

  if (provider === "gemini") {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const userParts: any[] = [];
    if (options.imageBase64) {
      userParts.push({
        inline_data: {
          mime_type: options.mimeType || "image/png",
          data: stripDataUriPrefix(options.imageBase64),
        },
      });
    }
    userParts.push({ text: options.userPrompt });

    const body: any = {
      systemInstruction: { parts: [{ text: options.systemPrompt }] },
      contents: [{ role: "user", parts: userParts }],
      generationConfig: {
        temperature,
        maxOutputTokens: 16384,
        ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const rawMsg = errJson?.error?.message || `Gemini HTTP ${res.status}`;
      throw new Error(formatProviderError(res.status, rawMsg, "Google Gemini"));
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p: any) => p?.text || "").join("")
      : "";
    if (!text.trim()) {
      const blockReason = data?.candidates?.[0]?.finishReason;
      throw new Error(`Gemini returned an empty response${blockReason ? ` (${blockReason})` : ""}.`);
    }
    return text;
  }

  // OpenRouter & OpenAI use Chat Completions schema
  const endpoint =
    provider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["X-Title"] = "DesignForge AI";
  }

  const userContent: any = options.imageBase64
    ? [
        { type: "text", text: options.userPrompt },
        {
          type: "image_url",
          image_url: { url: toDataUri(options.imageBase64, options.mimeType || "image/png") },
        },
      ]
    : options.userPrompt;

  const body: any = {
    model,
    temperature,
    max_tokens: 16384,
    messages: [
      { role: "system", content: options.systemPrompt },
      { role: "user", content: userContent },
    ],
  };

  if (options.jsonMode && provider === "openai") {
    body.response_format = { type: "json_object" };
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const rawMsg = errJson?.error?.message || errJson?.message || `${provider} HTTP ${res.status}`;
    throw new Error(
      formatProviderError(res.status, rawMsg, provider === "openrouter" ? "OpenRouter" : "OpenAI")
    );
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  const text = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((c: any) => c?.text || "").join("")
      : "";

  if (!text.trim()) {
    throw new Error(`${provider === "openrouter" ? "OpenRouter" : "OpenAI"} returned an empty response.`);
  }
  return text;
}

function formatProviderError(status: number, rawMsg: string, providerLabel: string): string {
  if (status === 401 || status === 403) {
    return `${providerLabel} rejected your API key (${rawMsg}). Double-check the key in AI Setup.`;
  }
  if (status === 429) {
    return `${providerLabel} rate/quota limit reached (${rawMsg}). Switch model or wait a moment.`;
  }
  if (status === 404) {
    return `${providerLabel} model not found (${rawMsg}). Check the model name in AI Setup.`;
  }
  return `${providerLabel} error: ${rawMsg}`;
}

/**
 * Escapes unescaped control characters (raw newlines, carriage returns, tabs)
 * that LLMs frequently emit inside multi-line JSON string literals such as JS code or HTML/CSS.
 */
function sanitizeJsonStringControlChars(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    const code = ch.charCodeAt(0);

    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (code === 0x0a) {
        out += "\\n";
      } else if (code === 0x0d) {
        out += "\\r";
      } else if (code === 0x09) {
        out += "\\t";
      } else if (code < 0x20) {
        out += " ";
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }

  return out;
}

function repairTrailingCommasAndEscapes(input: string): string {
  return input
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
}

/**
 * Extracts JSON object from raw LLM output even if wrapped in markdown fences or containing unescaped newlines.
 */
function parseJsonPayload<T = Record<string, any>>(rawText: string): T {
  const cleaned = rawText
    .replace(/^\uFEFF/, "")
    .replace(/^```(?:json|JSON)?\s*\r?\n?/gm, "")
    .replace(/```$/gm, "")
    .trim();

  const tryParse = (candidate: string): T | null => {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  const slice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;

  const parsedSlice = tryParse(slice);
  if (parsedSlice) return parsedSlice;

  const sanitizedControl = sanitizeJsonStringControlChars(slice);
  const parsedSanitized = tryParse(sanitizedControl);
  if (parsedSanitized) return parsedSanitized;

  const repaired = repairTrailingCommasAndEscapes(sanitizedControl);
  try {
    return JSON.parse(repaired) as T;
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Invalid JSON";
    throw new Error(`AI returned malformed JSON (${reason}). Try running again or switching model.`);
  }
}

function normalizeHtmlCssResult(rawText: string): { html: string; css: string } {
  try {
    const parsed = parseJsonPayload<{ html?: string; css?: string }>(rawText);
    let html = String(parsed.html || "").trim();
    let css = String(parsed.css || "").trim();

    // Unwrap any embedded <style> tags accidentally placed inside html
    const styleMatches = html.match(/<style[^>]*>([\s\S]*?)<\/style>/gi);
    if (styleMatches) {
      const extraCss = styleMatches
        .map((m) => m.replace(/<\/?style[^>]*>/gi, "").trim())
        .filter(Boolean)
        .join("\n");
      if (extraCss) {
        css = css ? `${css}\n${extraCss}` : extraCss;
      }
      html = html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "").trim();
    }

    if (!html) {
      throw new Error("AI returned empty HTML markup.");
    }
    return { html, css };
  } catch (err) {
    // Fallback if model returned raw HTML with <style> instead of JSON
    if (rawText.includes("<div") || rawText.includes("<section") || rawText.includes("<main")) {
      let html = rawText
        .replace(/^```[a-zA-Z]*\s*\r?\n?/gm, "")
        .replace(/```$/gm, "")
        .trim();
      let css = "";
      const styleMatches = html.match(/<style[^>]*>([\s\S]*?)<\/style>/gi);
      if (styleMatches) {
        css = styleMatches
          .map((m) => m.replace(/<\/?style[^>]*>/gi, "").trim())
          .filter(Boolean)
          .join("\n");
        html = html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "").trim();
      }
      if (html) return { html, css };
    }
    throw err instanceof Error ? err : new Error("Failed to parse HTML/CSS from AI response.");
  }
}

// ─── 1. Screenshot → HTML/CSS (Direct) ───────────────────────────────────────

export async function generateHtmlFromScreenshotDirect(
  imageBase64: string,
  settings: PluginSettings,
  dimensions?: { width?: number; height?: number }
): Promise<{ html: string; css: string }> {
  const width = dimensions?.width && dimensions.width > 100 ? Math.round(dimensions.width) : 1200;
  const height = dimensions?.height && dimensions.height > 100 ? Math.round(dimensions.height) : 800;

  const systemPrompt = `You are a pixel-accurate UI screenshot-to-HTML/CSS reconstruction engine.
Analyze the provided UI screenshot and output pure JSON with two string fields:
{
  "html": "<div class=\\"design-root\\">...</div>",
  "css": "..."
}

STRICT RULES:
1. Reproduce the EXACT visible layout, hierarchy, alignment, spacing, colors (exact hex codes), typography sizes/weights, borders, border-radii, shadows, cards, badges, inputs, and buttons.
2. Wrap all markup in <div class="design-root">...</div>. Set .design-root { position: relative; width: ${width}px; min-height: ${height}px; box-sizing: border-box; font-family: Inter, -apple-system, sans-serif; } and include the exact background color/gradient seen in the screenshot.
3. Use Flexbox and CSS Grid for clean, faithful structure (avoid broken overlapping text). Preserve exact visible text verbatim.
4. For icons, emit compact clean inline <svg viewBox="0 0 24 24" ...> elements matching icon strokes/colors. For photo/thumbnail regions, emit crisp styled placeholder boxes or <img src="" data-crop="true" /> with matching dimensions, background tint, and border-radius.
5. Every class referenced in "html" MUST have complete styling rules in "css".
6. Output ONLY valid JSON — no markdown code fences, no commentary.`;

  const userPrompt = `Reconstruct this UI screenshot (${width}x${height}px) faithfully into HTML and CSS inside JSON { "html": "...", "css": "..." }. Preserve every visible section, text string, color, spacing, and card layout.`;

  const rawText = await callDirectAI({
    settings,
    systemPrompt,
    userPrompt,
    imageBase64,
    mimeType: "image/png",
    jsonMode: true,
    temperature: 0.15,
  });

  return normalizeHtmlCssResult(rawText);
}

// ─── 2. Prompt → HTML/CSS (Direct) ───────────────────────────────────────────

export async function generateHtmlFromPromptDirect(
  promptText: string,
  settings: PluginSettings
): Promise<{ html: string; css: string }> {
  const systemPrompt = `You are an expert frontend UI designer and HTML/CSS engineer.

Generate a complete, visually polished web or mobile interface with BOTH HTML and CSS in ONE response.

Return ONLY valid JSON with exactly two properties:
{
  "html": "complete HTML markup",
  "css": "complete CSS stylesheet"
}

RULES:
1. Wrap the entire HTML inside <div class="design-root">...</div>.
2. In CSS, include * { box-sizing: border-box; margin: 0; padding: 0; } and .design-root { position: relative; width: 1200px; min-height: 900px; font-family: Inter, -apple-system, sans-serif; } (use 390px width for mobile app requests).
3. Style EVERY element and class cleanly with realistic hierarchy, balanced whitespace, refined typography, borders, radii, shadows, and clean Flexbox/Grid layout.
4. For icons, use clean inline <svg> with viewBox, width, height, stroke, and fill.
5. Output ONLY valid JSON with "html" and "css" strings — no markdown fences.`;

  const userPrompt = `Design request:
"${promptText.trim()}"

Return complete HTML and CSS in pure JSON: { "html": "...", "css": "..." }.`;

  const rawText = await callDirectAI({
    settings,
    systemPrompt,
    userPrompt,
    jsonMode: true,
    temperature: 0.35,
  });

  return normalizeHtmlCssResult(rawText);
}

// ─── 3. Inline Canvas Copilot (Direct) ───────────────────────────────────────

export interface CopilotEditResult {
  summary: string;
  code: string;
}

/**
 * Compactly summarizes selection JSON so large selected frames fit comfortably within token limits.
 */
function compactSelectionTree(nodes: any[], maxDepth = 5, maxChildren = 25): any[] {
  function trimNode(node: any, depth: number): any {
    if (!node || typeof node !== "object") return node;
    const out: Record<string, any> = {
      id: node.id,
      name: node.name,
      type: node.type,
      w: node.width,
      h: node.height,
      x: node.x,
      y: node.y,
    };
    if (node.layoutMode && node.layoutMode !== "NONE") out.layoutMode = node.layoutMode;
    if (node.itemSpacing !== undefined) out.itemSpacing = node.itemSpacing;
    if (node.padding) out.padding = node.padding;
    if (node.cornerRadius !== undefined) out.cornerRadius = node.cornerRadius;
    if (node.text !== undefined) out.text = node.text;
    if (node.fontSize !== undefined) out.fontSize = node.fontSize;
    if (node.fontName) out.fontName = node.fontName;
    if (Array.isArray(node.fills) && node.fills.length > 0) {
      out.fills = node.fills.slice(0, 3);
    }
    if (Array.isArray(node.strokes) && node.strokes.length > 0) {
      out.strokes = node.strokes.slice(0, 2);
    }
    if (Array.isArray(node.effects) && node.effects.length > 0) {
      out.effects = node.effects.slice(0, 3);
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      if (depth < maxDepth) {
        out.children = node.children.slice(0, maxChildren).map((c: any) => trimNode(c, depth + 1));
        if (node.children.length > maxChildren) {
          out.truncatedChildren = node.children.length - maxChildren;
        }
      } else {
        out.childrenCount = node.children.length;
      }
    }
    return out;
  }

  return nodes.map((n) => trimNode(n, 0));
}

export async function generateCopilotEditDirect(
  promptText: string,
  selectionNodes: any[],
  settings: PluginSettings,
  retryContext?: { previousCode: string; errorMessage: string }
): Promise<CopilotEditResult> {
  const compactTree = compactSelectionTree(selectionNodes);

  const systemPrompt = `You are DesignForge Copilot, an expert Figma Plugin API engineer editing live nodes on a Figma canvas.
You receive the user's instruction and the serialized JSON tree of currently selected node(s) on the canvas.

Return ONLY valid JSON with two fields:
{
  "summary": "Short 1-sentence summary of what the script changes",
  "code": "Executable async JavaScript body that receives \`figma\` as parameter"
}

FIGMA PLUGIN API RULES (CRITICAL — runtime errors happen if violated):
1. The script runs inside \`async function(figma) { /* YOUR CODE */ }\`. You can use \`await\`. Do NOT declare imports/requires.
2. Always resolve target node(s) cleanly: use \`figma.currentPage.selection\` or \`await figma.getNodeByIdAsync(id)\`. Guard against empty selection.
3. ALWAYS load fonts before modifying text properties (\`characters\`, \`fontSize\`, \`fontName\`, \`lineHeight\`, \`letterSpacing\`):
   - Handle \`figma.mixed\`: \`const font = node.fontName === figma.mixed ? { family: "Inter", style: "Regular" } : node.fontName; await figma.loadFontAsync(font);\`
   - When setting a new font like Inter Bold/SemiBold, call \`await figma.loadFontAsync({ family: "Inter", style: "Bold" })\` first, with a fallback try/catch to \`Regular\`.
4. Never mutate \`node.fills[0].color\` directly (arrays are read-only clones in Figma). Always create fresh arrays: \`node.fills = [{ type: "SOLID", color: { r, g, b } }]\` where \`r, g, b\` are normalized floats \`0..1\`.
5. Never touch \`children\` without checking \`"children" in node\`. Wrap optional properties in safe type checks (\`node.type === "FRAME"\`, \`"cornerRadius" in node\`, etc.).
6. Keep existing child nodes, images (\`IMAGE\` fills), and hierarchy intact unless the user asks to remove/replace them.
7. Return a concise string or object at the end (e.g. \`return "Updated 4 layers";\`).
8. Escape all newlines inside JSON string values as \`\\n\` (no literal line breaks inside strings) and output ONLY valid JSON — no markdown fences.`;

  const retrySection = retryContext
    ? `\n\nPREVIOUS SCRIPT FAILED IN FIGMA SANDBOX:
Error: ${retryContext.errorMessage}
Failed code:
${retryContext.previousCode}

Fix the bug above and return corrected JSON.`
    : "";

  const userPrompt = `User Instruction:
"${promptText.trim()}"

Selected Canvas Nodes JSON:
${JSON.stringify(compactTree, null, 2)}${retrySection}`;

  const rawText = await callDirectAI({
    settings,
    systemPrompt,
    userPrompt,
    jsonMode: true,
    temperature: 0.15,
  });

  let parsed: { summary?: string; code?: string };
  try {
    parsed = parseJsonPayload<{ summary?: string; code?: string }>(rawText);
  } catch (parseErr) {
    // Fallback if model returned fenced JS or broke quotes inside "code"
    const summaryMatch = rawText.match(/"summary"\s*:\s*"([^"]*)"/);
    const fenceMatch = rawText.match(/```(?:js|javascript|ts)?\s*\r?\n([\s\S]*?)```/i);
    const codeFieldMatch = rawText.match(/"code"\s*:\s*"([\s\S]*?)"\s*(?:,|\})/);
    const fallbackCode = fenceMatch?.[1] || codeFieldMatch?.[1]?.replace(/\\n/g, "\n") || "";
    if (!fallbackCode.trim()) {
      throw parseErr;
    }
    parsed = {
      summary: summaryMatch?.[1] || "Applied Copilot edits to selection.",
      code: fallbackCode,
    };
  }

  let code = String(parsed.code || "").trim();
  code = code
    .replace(/^```(?:js|javascript|ts)?\s*\r?\n?/gm, "")
    .replace(/```$/gm, "")
    .trim();

  if (!code) {
    throw new Error("AI Copilot returned empty script code.");
  }

  return {
    summary: String(parsed.summary || "Applied Copilot edits to selection.").trim(),
    code,
  };
}
