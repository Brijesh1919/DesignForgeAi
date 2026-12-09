/**
 * DesignForge AI — Website URL → Figma: Playwright Renderer
 *
 * Uses Playwright to navigate to a URL, wait for full rendering
 * (fonts, images, JS), then run the in-page extraction script.
 */

import { chromium } from "playwright";
import type { WebsiteViewport, WebsiteExtractionResult } from "./WebsiteTypes.js";
import { getWebsiteExtractionScript } from "./WebsiteExtractor.js";

export interface WebsiteRenderOptions {
  viewport:          WebsiteViewport;
  timeoutMs?:        number;
  stabilizationMs?:  number;
}

/**
 * Renders a public URL in a headless Chromium browser, waits for full layout,
 * then extracts computed styles and bounding boxes.
 *
 * @throws Error if the page fails to load or times out
 */
export async function renderAndExtractWebsite(
  url: string,
  options: WebsiteRenderOptions
): Promise<WebsiteExtractionResult> {
  const timeoutMs = options.timeoutMs ?? 40_000;
  const stabilizationMs = options.stabilizationMs ?? 700;

  console.log(`[WebsiteToFigma] URL: ${url}`);
  console.log(`[WebsiteToFigma] Viewport: ${options.viewport.width}x${options.viewport.height}`);

  const runWithBrowser = async (disableHttp2: boolean): Promise<WebsiteExtractionResult> => {
    const launchArgs = [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ];
    if (disableHttp2) {
      launchArgs.push("--disable-http2");
    }

    const browser = await chromium.launch({
      headless: true,
      args: launchArgs,
    });

    try {
      const context = await browser.newContext({
        viewport: { width: options.viewport.width, height: options.viewport.height },
        deviceScaleFactor: 1,
        locale: "en-US",
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        extraHTTPHeaders: {
          "Accept-Language": "en-US,en;q=0.9",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        },
        ignoreHTTPSErrors: true,
      });

      const page = await context.newPage();
      await page.addInitScript(`
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        if (!window.chrome) { window.chrome = { runtime: {} }; }
      `);
      page.setDefaultTimeout(timeoutMs);

      console.log(`[WebsiteToFigma] Opening website${disableHttp2 ? " (HTTP/1.1 fallback)" : ""}...`);
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: Math.min(timeoutMs, 22_000),
      });

      // Best-effort wait for window 'load' (capped at 5s)
      try {
        await page.waitForLoadState("load", { timeout: 5_000 });
      } catch (_) {
        console.log(`[WebsiteToFigma] Window load state wait timed out (continuing)...`);
      }

      // Wait briefly for SPA hydration if body is initially empty
      try {
        await page.waitForFunction(
          `() => document.body && (document.body.innerText.trim().length > 15 || document.images.length > 0 || document.querySelectorAll('svg,section,main,header').length > 1)`,
          { timeout: 3_500 }
        );
      } catch (_) {}

      // Best-effort wait for network idle (capped at 4s)
      try {
        await page.waitForLoadState("networkidle", { timeout: 4_000 });
      } catch (_) {}

      console.log(`[WebsiteToFigma] Rendering page - waiting for fonts...`);
      await page.evaluate(
        `Promise.race([
          document.fonts ? document.fonts.ready : Promise.resolve(),
          new Promise(r => setTimeout(r, 4500))
        ])`
      ).catch(() => {});

      // Promote lazy-loaded attributes so offscreen images begin loading immediately
      await page.evaluate(`(() => {
        for (const img of Array.from(document.images)) {
          try {
            if (img.loading === 'lazy') img.loading = 'eager';
            const lazySrc = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
            if (lazySrc && (!img.getAttribute('src') || img.getAttribute('src').startsWith('data:image/gif'))) {
              img.setAttribute('src', lazySrc);
            }
          } catch (_) {}
        }
      })()`).catch(() => {});

      // Trigger lazy-loaded images, IntersectionObservers & scroll-reveal sections across viewport
      console.log(`[WebsiteToFigma] Scrolling page to trigger lazy-loaded images & scroll reveals...`);
      await page.evaluate(`(async () => {
        await new Promise((resolve) => {
          let totalHeight = 0;
          const distance = Math.max(450, Math.round(window.innerHeight * 0.75));
          const timer = setInterval(() => {
            const scrollHeight = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
            window.scrollBy(0, distance);
            totalHeight += distance;
            if (totalHeight >= scrollHeight || totalHeight > 32000) {
              clearInterval(timer);
              setTimeout(() => {
                window.scrollTo(0, 0);
                setTimeout(resolve, 350);
              }, 200);
            }
          }, 55);
        });
      })()`).catch(() => {});

      // Wait for visible images to load & decode (capped at 5s)
      console.log(`[WebsiteToFigma] Waiting for images...`);
      await page.evaluate(
        `Promise.race([
          Promise.all(Array.from(document.images).slice(0, 250).map(async (img) => {
            if (!img.complete) {
              await new Promise(resolve => {
                img.addEventListener('load', resolve, { once: true });
                img.addEventListener('error', resolve, { once: true });
                setTimeout(resolve, 3500);
              });
            }
            if (typeof img.decode === 'function') {
              await img.decode().catch(() => {});
            }
          })),
          new Promise(r => setTimeout(r, 5000))
        ])`
      ).catch(() => {});

      await page.evaluate(`window.scrollTo(0, 0)`).catch(() => {});
      await page.waitForTimeout(stabilizationMs);

      const evaluateSafe = async <T,>(script: string): Promise<T> => {
        try {
          return await page.evaluate(script) as T;
        } catch (err: any) {
          if (String(err?.message || err).includes("Execution context was destroyed")) {
            await page.waitForLoadState("domcontentloaded", { timeout: 8_000 }).catch(() => {});
            await page.waitForTimeout(600);
            return await page.evaluate(script) as T;
          }
          throw err;
        }
      };

      const pageDimensions = await evaluateSafe<{ width: number; height: number }>(
        `({ width: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0, window.innerWidth), height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0) })`
      );

      console.log(`[WebsiteToFigma] Page dimensions: ${pageDimensions.width}x${pageDimensions.height}`);
      console.log(`[WebsiteToFigma] Extracting styles...`);

      const extractionScript = getWebsiteExtractionScript();
      const rawResult = await evaluateSafe<any>(extractionScript);

      if (rawResult?.error) {
        throw new Error(`In-page extraction failed: ${rawResult.error}`);
      }
      if (!rawResult || !rawResult.rootNode) {
        throw new Error("Website rendered an empty body or blocked automated page extraction.");
      }

      const result = rawResult as WebsiteExtractionResult;
      result.pageWidth = pageDimensions.width;
      result.pageHeight = pageDimensions.height;

      console.log(`[WebsiteToFigma] DOM elements extracted`);
      console.log(`[WebsiteToFigma] Fonts: ${result.fonts?.length ?? 0}`);
      console.log(`[WebsiteToFigma] Images: ${result.assets?.length ?? 0}`);

      return result;
    } finally {
      await browser.close();
    }
  };

  try {
    return await runWithBrowser(false);
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (
      msg.includes("ERR_HTTP2_PROTOCOL_ERROR") ||
      msg.includes("ERR_CONNECTION_RESET") ||
      msg.includes("ERR_SSL")
    ) {
      console.warn(`[WebsiteToFigma] Retrying with HTTP/1.1 fallback after protocol error: ${msg}`);
      return await runWithBrowser(true);
    }
    throw err;
  }
}
