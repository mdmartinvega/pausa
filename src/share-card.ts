import { shareLandingUrl } from "./lib/attribution";
import { formatJournalDate, localISODate } from "./lib/dates";

export type ShareCardFormat = "story" | "square";

export interface ShareCardPayload {
  dateIso: string;
  gestureText: string;
  category: string;
  context?: string;
  feeling?: string;
  isToday?: boolean;
}

interface CachedCard {
  blob: Blob;
  file: File;
  objectUrl: string;
}

interface ShareModalState {
  payload: ShareCardPayload;
  format: ShareCardFormat;
  opener: HTMLElement | null;
  objectUrl: string | null;
  busy: boolean;
  copied: boolean;
  status: string;
}

const SITE_HOST = "toma-una-pausa.vercel.app";
const STORY_SIZE = { width: 1080, height: 1920 };
const SQUARE_SIZE = { width: 1080, height: 1080 };

const COLORS = {
  cream: "#f6f0e6",
  paper: "#fbf7f0",
  ink: "#2c241c",
  muted: "#6f6256",
  line: "#e4d8c6",
  terracotta: "#b85c42",
  terracottaDeep: "#8f4330",
  sageSoft: "#dfe6d6",
};

const cardCache = new Map<string, CachedCard>();
let fontsReady: Promise<void> | null = null;
let modalState: ShareModalState | null = null;
let overlayEl: HTMLElement | null = null;
let previouslyFocused: HTMLElement | null = null;
let stylesInjected = false;

function payloadKey(payload: ShareCardPayload, format: ShareCardFormat): string {
  return [
    format,
    payload.dateIso,
    payload.category,
    payload.context ?? "",
    payload.gestureText,
    payload.feeling ?? "",
    payload.isToday === false ? "past" : "today",
  ].join("|");
}

function isTodayPayload(payload: ShareCardPayload): boolean {
  if (typeof payload.isToday === "boolean") return payload.isToday;
  return payload.dateIso === localISODate();
}

function pauseLead(payload: ShareCardPayload): string {
  return isTodayPayload(payload) ? "Hoy mi pausa fue…" : "Mi pausa fue…";
}

function gestureForShare(text: string): string {
  return text.trim().replace(/[.!?…]+$/u, "");
}

export function shareMessage(payload: ShareCardPayload, medium = "texto"): string {
  const lead = isTodayPayload(payload) ? "Hoy mi pausa fue" : "Mi pausa fue";
  return `${lead}: ${gestureForShare(payload.gestureText)}. Menos prisa, más humanidad 💛 ${shareLandingUrl(medium)}`;
}

function cardAltText(payload: ShareCardPayload): string {
  const feeling = payload.feeling?.trim();
  const feelingPart = feeling ? ` Me sentí: ${feeling}.` : "";
  const context = payload.context?.trim();
  const contextPart = context ? ` Contexto: ${context}.` : "";
  return `Tarjeta de Pausa. ${pauseLead(payload).replace("…", "")} ${payload.gestureText}. Categoría: ${payload.category}.${contextPart}${feelingPart}`;
}

function filenameFor(payload: ShareCardPayload, format: ShareCardFormat): string {
  const kind = format === "story" ? "historia" : "cuadrada";
  return `pausa-${payload.dateIso}-${kind}.png`;
}

function waitForFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = (async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      if (document.fonts?.load) {
        await Promise.all([
          document.fonts.load('400 72px "Noto Serif"'),
          document.fonts.load('700 48px "Noto Serif"'),
          document.fonts.load('italic 400 42px "Noto Serif"'),
          document.fonts.load("600 32px Inter"),
          document.fonts.load("400 32px Inter"),
        ]);
      }
    })();
  }
  return fontsReady;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = words[0] ?? "";

  for (const word of words.slice(1)) {
    const next = `${current} ${word}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

function fitWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  startSize: number,
  minSize: number,
  fontFor: (size: number) => string,
): { size: number; lines: string[]; lineHeight: number } {
  let size = startSize;
  while (size >= minSize) {
    ctx.font = fontFor(size);
    const lines = wrapText(ctx, text, maxWidth);
    if (lines.length <= maxLines) {
      return { size, lines, lineHeight: Math.round(size * 1.28) };
    }
    size -= 2;
  }
  ctx.font = fontFor(minSize);
  return { size: minSize, lines: wrapText(ctx, text, maxWidth), lineHeight: Math.round(minSize * 1.28) };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = COLORS.cream;
  ctx.fillRect(0, 0, width, height);

  const topGlow = ctx.createRadialGradient(width * 0.12, height * -0.04, 40, width * 0.12, height * -0.04, width * 0.9);
  topGlow.addColorStop(0, "rgba(196, 168, 130, 0.28)");
  topGlow.addColorStop(1, "rgba(196, 168, 130, 0)");
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, width, height);

  const sideGlow = ctx.createRadialGradient(width * 1.05, height * 0.08, 20, width * 1.05, height * 0.08, width * 0.7);
  sideGlow.addColorStop(0, "rgba(109, 124, 98, 0.16)");
  sideGlow.addColorStop(1, "rgba(109, 124, 98, 0)");
  ctx.fillStyle = sideGlow;
  ctx.fillRect(0, 0, width, height);

  const bottomGlow = ctx.createRadialGradient(width * 0.5, height * 1.05, 30, width * 0.5, height * 1.05, width * 0.75);
  bottomGlow.addColorStop(0, "rgba(184, 92, 66, 0.12)");
  bottomGlow.addColorStop(1, "rgba(184, 92, 66, 0)");
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, width, height);
}

function drawCenteredLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  centerX: number,
  startY: number,
  lineHeight: number,
): number {
  let y = startY;
  for (const line of lines) {
    ctx.fillText(line, centerX, y);
    y += lineHeight;
  }
  return y;
}

function drawCard(ctx: CanvasRenderingContext2D, payload: ShareCardPayload, format: ShareCardFormat): void {
  const { width, height } = format === "story" ? STORY_SIZE : SQUARE_SIZE;
  const story = format === "story";
  const insetX = story ? 78 : 64;
  const insetTop = story ? 210 : 56;
  const insetBottom = story ? 190 : 56;
  const cardX = insetX;
  const cardY = insetTop;
  const cardW = width - insetX * 2;
  const cardH = height - insetTop - insetBottom;
  const centerX = width / 2;
  const contentWidth = cardW - (story ? 120 : 96);

  drawBackground(ctx, width, height);

  ctx.save();
  ctx.shadowColor = "rgba(80, 56, 32, 0.10)";
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 18;
  roundRect(ctx, cardX, cardY, cardW, cardH, story ? 56 : 48);
  ctx.fillStyle = COLORS.paper;
  ctx.fill();
  ctx.restore();

  roundRect(ctx, cardX, cardY, cardW, cardH, story ? 56 : 48);
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 3;
  ctx.stroke();

  const dateLabel = formatJournalDate(payload.dateIso);
  const feeling = payload.feeling?.trim() ?? "";
  const category = payload.category.trim() || "Gesto";
  const context = payload.context?.trim() ?? "";

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0px";

  let y = cardY + (story ? 108 : 86);

  ctx.fillStyle = COLORS.terracottaDeep;
  ctx.font = story ? '700 34px Inter, "Segoe UI", sans-serif' : '700 28px Inter, "Segoe UI", sans-serif';
  ctx.letterSpacing = "0.12em";
  ctx.fillText("PAUSA", centerX, y);
  ctx.letterSpacing = "0px";

  y += story ? 58 : 48;
  ctx.fillStyle = COLORS.muted;
  ctx.font = story ? '400 34px "Noto Serif", Georgia, serif' : '400 28px "Noto Serif", Georgia, serif';
  ctx.letterSpacing = "0.02em";
  ctx.fillText(dateLabel, centerX, y);
  ctx.letterSpacing = "0px";

  y += story ? 34 : 28;
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 72, y);
  ctx.lineTo(centerX + 72, y);
  ctx.stroke();
  const headerBottom = y;

  ctx.letterSpacing = "0px";
  const gestureFit = fitWrappedLines(
    ctx,
    payload.gestureText,
    contentWidth,
    story ? 6 : 5,
    story ? 70 : 52,
    story ? 40 : 32,
    (size) => `400 ${size}px "Noto Serif", Georgia, serif`,
  );
  ctx.letterSpacing = "0.015em";
  const feelingFit = feeling
    ? fitWrappedLines(
        ctx,
        `Me sentí: ${feeling}`,
        contentWidth,
        3,
        story ? 34 : 28,
        story ? 26 : 22,
        (size) => `italic 400 ${size}px "Noto Serif", Georgia, serif`,
      )
    : null;
  ctx.letterSpacing = "0px";

  const leadGap = story ? 78 : 64;
  const gestureGap = story ? 78 : 60;
  const categoryGap = story ? 42 : 28;
  const contextGap = context ? (story ? 36 : 28) : 0;
  const feelingGap = story ? 58 : 44;
  const pillH = story ? 56 : 48;
  const middleHeight =
    leadGap +
    gestureGap +
    gestureFit.lines.length * gestureFit.lineHeight +
    categoryGap +
    pillH +
    contextGap +
    (feelingFit ? feelingGap + feelingFit.lines.length * feelingFit.lineHeight : 0);

  const footerY = cardY + cardH - (story ? 108 : 86);
  const availableTop = headerBottom + (story ? 36 : 28);
  const availableBottom = footerY - (story ? 72 : 56);
  y = availableTop + Math.max(0, (availableBottom - availableTop - middleHeight) / 2);

  y += leadGap;
  ctx.fillStyle = COLORS.terracotta;
  ctx.font = story ? 'italic 400 42px "Noto Serif", Georgia, serif' : 'italic 400 34px "Noto Serif", Georgia, serif';
  ctx.letterSpacing = "0.015em";
  ctx.fillText(pauseLead(payload), centerX, y);

  y += gestureGap;
  ctx.fillStyle = COLORS.ink;
  ctx.font = `400 ${gestureFit.size}px "Noto Serif", Georgia, serif`;
  ctx.letterSpacing = "0px";
  y = drawCenteredLines(ctx, gestureFit.lines, centerX, y, gestureFit.lineHeight);

  y += categoryGap;
  ctx.letterSpacing = "0px";
  ctx.font = story ? '600 28px Inter, "Segoe UI", sans-serif' : '600 24px Inter, "Segoe UI", sans-serif';
  const pillPadX = 28;
  const pillW = Math.max(160, ctx.measureText(category).width + pillPadX * 2);
  const pillX = centerX - pillW / 2;
  const pillY = y;
  roundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = COLORS.sageSoft;
  ctx.fill();
  ctx.fillStyle = "#31402c";
  ctx.textBaseline = "middle";
  ctx.fillText(category, centerX, pillY + pillH / 2 + 1);
  ctx.textBaseline = "alphabetic";

  if (context) {
    y = pillY + pillH + (story ? 34 : 26);
    ctx.fillStyle = COLORS.muted;
    ctx.font = story ? '400 26px Inter, "Segoe UI", sans-serif' : '400 22px Inter, "Segoe UI", sans-serif';
    ctx.letterSpacing = "0.02em";
    ctx.fillText(context, centerX, y);
    ctx.letterSpacing = "0px";
  }

  if (feelingFit) {
    y = (context ? y : pillY + pillH) + feelingGap;
    ctx.fillStyle = COLORS.muted;
    ctx.font = `italic 400 ${feelingFit.size}px "Noto Serif", Georgia, serif`;
    ctx.letterSpacing = "0.015em";
    drawCenteredLines(ctx, feelingFit.lines, centerX, y, feelingFit.lineHeight);
  }

  ctx.fillStyle = COLORS.muted;
  ctx.font = story ? 'italic 400 32px "Noto Serif", Georgia, serif' : 'italic 400 26px "Noto Serif", Georgia, serif';
  ctx.letterSpacing = "0.015em";
  ctx.fillText("Menos prisa. Más humanidad.", centerX, footerY);
  ctx.fillStyle = COLORS.terracottaDeep;
  ctx.font = story ? '600 26px Inter, "Segoe UI", sans-serif' : '600 22px Inter, "Segoe UI", sans-serif';
  ctx.letterSpacing = "0px";
  ctx.fillText(SITE_HOST, centerX, footerY + (story ? 46 : 40));
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo crear la imagen de la tarjeta."));
    }, "image/png");
  });
}

async function renderCardBlob(payload: ShareCardPayload, format: ShareCardFormat): Promise<Blob> {
  await waitForFonts();
  const size = format === "story" ? STORY_SIZE : SQUARE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede dibujar la tarjeta.");
  drawCard(ctx, payload, format);
  return canvasToBlob(canvas);
}

async function ensureCard(payload: ShareCardPayload, format: ShareCardFormat): Promise<CachedCard> {
  const key = payloadKey(payload, format);
  const cached = cardCache.get(key);
  if (cached) return cached;

  const blob = await renderCardBlob(payload, format);
  const file = new File([blob], filenameFor(payload, format), { type: "image/png" });
  const objectUrl = URL.createObjectURL(blob);
  const card = { blob, file, objectUrl };
  cardCache.set(key, card);
  return card;
}

export function preloadShareCard(payload: ShareCardPayload): void {
  void ensureCard(payload, "story").catch(() => {
    // La vista previa volverá a intentarlo si hace falta.
  });
}

function canShareFiles(file: File): boolean {
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function isMobileLike(): boolean {
  return (
    window.matchMedia("(pointer: coarse)").matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  );
}

function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement("style");
  style.dataset.shareCard = "true";
  style.textContent = `
    .share-overlay {
      position: fixed;
      inset: 0;
      background: rgba(44, 36, 28, 0.42);
      display: grid;
      place-items: center;
      padding: calc(18px + env(safe-area-inset-top, 0px)) calc(16px + env(safe-area-inset-right, 0px))
        calc(18px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px));
      z-index: 30;
    }
    .share-modal {
      width: min(460px, 100%);
      max-height: min(92dvh, 920px);
      overflow: auto;
      background: var(--paper, #fbf7f0);
      border: 1px solid var(--line, #e4d8c6);
      border-radius: 28px;
      padding: 22px 18px 18px;
      box-shadow: var(--shadow, 0 18px 40px rgba(80, 56, 32, 0.08));
      display: grid;
      gap: 14px;
    }
    .share-modal h2 {
      margin: 0;
      font-family: var(--serif, "Noto Serif", Georgia, serif);
      font-weight: 400;
      font-size: 1.55rem;
    }
    .share-copy {
      margin: 0;
      color: var(--muted, #6f6256);
      line-height: 1.5;
    }
    .share-formats {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .share-format {
      border: 1px solid var(--line, #e4d8c6);
      background: #fff;
      color: var(--ink, #2c241c);
      border-radius: 999px;
      padding: 9px 12px;
    }
    .share-format.active {
      border-color: var(--terracotta, #b85c42);
      color: var(--terracotta-deep, #8f4330);
    }
    .share-preview {
      margin: 0;
      background: #efe6d8;
      border-radius: 22px;
      padding: 12px;
      display: grid;
      place-items: center;
      min-height: 220px;
    }
    .share-preview img {
      display: block;
      width: min(100%, 280px);
      max-height: min(52dvh, 520px);
      height: auto;
      object-fit: contain;
      border-radius: 16px;
      box-shadow: 0 12px 28px rgba(80, 56, 32, 0.12);
    }
    .share-preview.square img {
      width: min(100%, 320px);
      max-height: min(46dvh, 420px);
    }
    @media (max-width: 520px) {
      .share-preview img {
        width: min(100%, 240px);
        max-height: min(42dvh, 380px);
      }
    }
    .share-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .share-status {
      margin: 0;
      color: var(--muted, #6f6256);
      font-size: 0.92rem;
    }
    .share-whatsapp {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      border: 1px solid var(--line, #e4d8c6);
      background: #fff;
      color: var(--ink, #2c241c);
      border-radius: 999px;
      padding: 12px 16px;
    }
  `;
  document.head.append(style);
}

function focusableElements(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])")].filter(
    (el) => !el.hasAttribute("disabled") && el.tabIndex !== -1,
  );
}

function trapFocus(event: KeyboardEvent): void {
  if (!overlayEl || event.key !== "Tab") return;
  const items = focusableElements(overlayEl);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first?.focus();
  }
}

function onModalKeydown(event: KeyboardEvent): void {
  if (!modalState) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeShareModal();
    return;
  }
  trapFocus(event);
}

function closeShareModal(): void {
  if (!overlayEl) return;
  overlayEl.remove();
  overlayEl = null;
  modalState = null;
  document.removeEventListener("keydown", onModalKeydown);
  previouslyFocused?.focus();
  previouslyFocused = null;
}

function whatsappHref(payload: ShareCardPayload): string {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(payload, "whatsapp"))}`;
}

function renderModal(): void {
  if (!modalState) return;
  injectStyles();

  const { payload, format, objectUrl, busy, copied, status } = modalState;
  const cachedFile = cardCache.get(payloadKey(payload, format))?.file;
  const canNativeShare = Boolean(objectUrl && cachedFile && canShareFiles(cachedFile));
  const showWhatsApp = isMobileLike();
  const firstOpen = !overlayEl;

  if (!overlayEl) {
    overlayEl = document.createElement("div");
    overlayEl.className = "share-overlay";
    overlayEl.addEventListener("click", (event) => {
      if (event.target === overlayEl) closeShareModal();
    });
    document.body.append(overlayEl);
    document.addEventListener("keydown", onModalKeydown);
  }

  overlayEl.innerHTML = `
    <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-card-title" aria-describedby="share-card-copy">
      <h2 id="share-card-title">Comparte tu pausa</h2>
      <p class="share-copy" id="share-card-copy">Una tarjeta serena, sin likes ni seguidores. Elige el formato y envíala si te apetece.</p>
      <div class="share-formats" role="group" aria-label="Formato de la tarjeta">
        <button type="button" class="share-format ${format === "story" ? "active" : ""}" data-share="format-story" aria-pressed="${format === "story"}">Historia 1080×1920</button>
        <button type="button" class="share-format ${format === "square" ? "active" : ""}" data-share="format-square" aria-pressed="${format === "square"}">Cuadrada 1080×1080</button>
      </div>
      <figure class="share-preview ${format === "square" ? "square" : ""}">
        ${
          objectUrl
            ? `<img src="${objectUrl}" alt="${escapeAttr(cardAltText(payload))}" />`
            : `<p class="share-status">Preparando tu tarjeta…</p>`
        }
      </figure>
      <div class="share-actions">
        ${
          canNativeShare
            ? `<button type="button" class="primary" data-share="native" ${busy || !objectUrl ? "disabled" : ""}>Compartir</button>`
            : ""
        }
        <button type="button" class="primary" data-share="download" ${busy || !objectUrl ? "disabled" : ""}>Descargar imagen</button>
        <button type="button" class="ghost" data-share="copy">${copied ? "Texto copiado" : "Copiar texto"}</button>
        ${
          showWhatsApp
            ? `<a class="share-whatsapp" data-share="whatsapp" href="${whatsappHref(payload)}" target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>`
            : ""
        }
        <button type="button" class="ghost" data-share="close">Cerrar</button>
      </div>
      ${status ? `<p class="share-status" role="status">${escapeHtml(status)}</p>` : ""}
    </div>
  `;

  overlayEl.querySelectorAll<HTMLElement>("[data-share]").forEach((el) => {
    el.addEventListener("click", (event) => {
      void onShareAction(event, el.dataset.share ?? "");
    });
  });

  if (firstOpen) {
    const focusTarget =
      overlayEl.querySelector<HTMLElement>("[data-share='native']") ??
      overlayEl.querySelector<HTMLElement>("[data-share='download']") ??
      overlayEl.querySelector<HTMLElement>("[data-share='close']");
    focusTarget?.focus();
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}

async function refreshModalCard(): Promise<void> {
  if (!modalState) return;
  const current = modalState;
  current.busy = true;
  current.status = "";
  renderModal();
  try {
    const card = await ensureCard(current.payload, current.format);
    if (modalState !== current) return;
    current.objectUrl = card.objectUrl;
    current.busy = false;
    renderModal();
  } catch {
    if (modalState !== current) return;
    current.busy = false;
    current.status = "No se pudo preparar la tarjeta. Inténtalo de nuevo.";
    renderModal();
  }
}

async function openShareModal(payload: ShareCardPayload, opener: HTMLElement | null): Promise<void> {
  previouslyFocused = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  modalState = {
    payload,
    format: "story",
    opener,
    objectUrl: cardCache.get(payloadKey(payload, "story"))?.objectUrl ?? null,
    busy: false,
    copied: false,
    status: "",
  };
  renderModal();
  if (!modalState.objectUrl) {
    await refreshModalCard();
  }
}

async function shareNative(payload: ShareCardPayload, format: ShareCardFormat): Promise<boolean> {
  const card = cardCache.get(payloadKey(payload, format));
  if (!card || !canShareFiles(card.file)) return false;
  const text = shareMessage(payload, "nativo");
  try {
    await navigator.share({
      files: [card.file],
      text,
      url: shareLandingUrl("nativo"),
      title: "Pausa",
    });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return true;
    try {
      await navigator.share({
        files: [card.file],
        text,
        title: "Pausa",
      });
      return true;
    } catch (retryError) {
      if (retryError instanceof DOMException && retryError.name === "AbortError") return true;
      return false;
    }
  }
}

async function onShareAction(event: Event, action: string): Promise<void> {
  if (!modalState) return;
  if (action === "close") {
    closeShareModal();
    return;
  }
  if (action === "format-story" || action === "format-square") {
    const next: ShareCardFormat = action === "format-square" ? "square" : "story";
    if (modalState.format === next) return;
    modalState.format = next;
    modalState.objectUrl = cardCache.get(payloadKey(modalState.payload, next))?.objectUrl ?? null;
    modalState.status = "";
    if (modalState.objectUrl) renderModal();
    else await refreshModalCard();
    return;
  }
  if (action === "native") {
    event.preventDefault();
    const shared = await shareNative(modalState.payload, modalState.format);
    if (!shared) {
      modalState.status = "Este navegador no pudo abrir el menú para compartir. Puedes descargar la imagen o copiar el texto.";
      renderModal();
    }
    return;
  }
  if (action === "download") {
    const card = await ensureCard(modalState.payload, modalState.format);
    const link = document.createElement("a");
    link.href = card.objectUrl;
    link.download = filenameFor(modalState.payload, modalState.format);
    link.click();
    modalState.status = "Imagen descargada.";
    renderModal();
    return;
  }
  if (action === "copy") {
    try {
      await navigator.clipboard.writeText(shareMessage(modalState.payload, "texto"));
      modalState.copied = true;
      modalState.status = "Texto copiado.";
    } catch {
      modalState.status = "No se pudo copiar el texto. Puedes seleccionarlo y copiarlo a mano.";
    }
    renderModal();
    window.setTimeout(() => {
      if (!modalState) return;
      modalState.copied = false;
      renderModal();
    }, 1800);
    return;
  }
}

export async function requestShare(payload: ShareCardPayload, opener?: HTMLElement | null): Promise<void> {
  const trigger = opener ?? null;
  const cached = cardCache.get(payloadKey(payload, "story"));
  if (cached && canShareFiles(cached.file)) {
    const shared = await shareNative(payload, "story");
    if (shared) return;
  }
  await openShareModal(payload, trigger);
}

export async function generateShareCardBlob(
  payload: ShareCardPayload,
  format: ShareCardFormat = "story",
): Promise<Blob> {
  const card = await ensureCard(payload, format);
  return card.blob;
}
