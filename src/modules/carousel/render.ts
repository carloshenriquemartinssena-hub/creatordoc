import { RATIO_SIZE, type Ratio, type Slide, type Theme } from "@/services/repos/carousels";

/**
 * Draws one slide on a 2D canvas, in export pixels (1080 wide). The editor's
 * previews and the exported PNGs come from this same function, so what the
 * person sees is exactly what is saved.
 */

const PAD = 96;

export const FONT_FAMILY: Record<Theme["font"], string> = {
  sans: '"Instrument Sans Variable", "Segoe UI", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
};

export interface DrawInput {
  slide: Slide;
  theme: Theme;
  ratio: Ratio;
  index: number;
  total: number;
  image?: CanvasImageSource & { width: number; height: number } | null;
}

/** Lines of `text` that fit `width`, keeping the person's own line breaks. */
export function wrap(ctx: Pick<CanvasRenderingContext2D, "measureText">, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= width || !line) {
        // A single word wider than the box is cut by characters.
        if (!line && ctx.measureText(w).width > width) {
          let part = "";
          for (const ch of w) {
            if (ctx.measureText(part + ch).width > width && part) {
              out.push(part);
              part = ch;
            } else part += ch;
          }
          line = part;
        } else line = next;
      } else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

interface Block {
  text: string;
  max: number;
  min: number;
  weight: number;
  lineHeight: number;
}

/** The largest sizes (from `max` down to `min`) at which every block fits `height`. */
export function fit(
  ctx: Pick<CanvasRenderingContext2D, "measureText" | "font">,
  family: string,
  blocks: Block[],
  width: number,
  height: number,
  gap: number,
): { sizes: number[]; lines: string[][]; height: number } {
  let k = 1;
  for (;;) {
    const sizes = blocks.map((b) => Math.max(b.min, Math.round(b.max * k)));
    const lines = blocks.map((b, i) => {
      ctx.font = `${b.weight} ${sizes[i]}px ${family}`;
      return b.text ? wrap(ctx, b.text, width) : [];
    });
    const filled = lines.filter((l) => l.length).length;
    const used = lines.reduce((a, l, i) => a + l.length * sizes[i]! * blocks[i]!.lineHeight, 0) + gap * Math.max(0, filled - 1);
    // At the minimum size the text is drawn anyway; the checks warn about long text.
    if (used <= height || sizes.every((sz, i) => sz === blocks[i]!.min)) return { sizes, lines, height: used };
    k -= 0.04;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: NonNullable<DrawInput["image"]>, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

export function drawSlide(ctx: CanvasRenderingContext2D, input: DrawInput): void {
  const { slide, theme, ratio, index, total } = input;
  const { w, h } = RATIO_SIZE[ratio];
  const family = FONT_FAMILY[theme.font];
  const withImage = slide.layout === "image" && input.image;
  const ink = withImage ? "#ffffff" : theme.text;
  const center = theme.align === "center" || slide.layout === "cta";
  const boxW = w - PAD * 2;

  ctx.save();
  ctx.textBaseline = "top";
  ctx.fillStyle = slide.background ?? theme.background;
  ctx.fillRect(0, 0, w, h);

  if (slide.layout === "image") {
    if (input.image) {
      drawCover(ctx, input.image, w, h);
      if (slide.heading || slide.body) {
        // A dark fade under the text keeps it readable on any photo.
        const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, "rgba(0,0,0,0.72)");
        ctx.fillStyle = g;
        ctx.fillRect(0, h * 0.4, w, h * 0.6);
      }
    } else {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = theme.text;
      ctx.font = `500 40px ${family}`;
      ctx.textAlign = "center";
      ctx.fillText("Escolha uma imagem", w / 2, h / 2 - 20);
      ctx.globalAlpha = 1;
    }
  }

  const textX = center ? w / 2 : PAD;
  ctx.textAlign = center ? "center" : "left";
  ctx.fillStyle = ink;

  const top = PAD + (theme.numbers ? 40 : 0);
  const bottom = h - PAD - (theme.signature ? 56 : 0);
  const avail = bottom - top;

  const accentBar = (y: number) => {
    ctx.fillStyle = theme.accent;
    const bw = 120;
    ctx.fillRect(center ? w / 2 - bw / 2 : PAD, y, bw, 12);
    ctx.fillStyle = ink;
  };

  const paint = (lines: string[], size: number, weight: number, lh: number, y: number, alpha = 1) => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.globalAlpha = alpha;
    for (const l of lines) {
      ctx.fillText(l, textX, y);
      y += size * lh;
    }
    ctx.globalAlpha = 1;
    return y;
  };

  if (slide.layout === "list") {
    const items = slide.body.split("\n").map((x) => x.trim()).filter(Boolean);
    const head: Block = { text: slide.heading, max: 84, min: 36, weight: 700, lineHeight: 1.1 };
    const itemBlocks: Block[] = items.map((t) => ({ text: t, max: 56, min: 24, weight: 400, lineHeight: 1.3 }));
    const bullet = 72;
    const f = fit(ctx, family, [head, ...itemBlocks], boxW - bullet, avail - 92 - 28 * items.length, 28);
    let y = top;
    if (slide.heading) {
      ctx.textAlign = "left";
      accentBar(y);
      y += 44;
      y = paint(f.lines[0]!, f.sizes[0]!, 700, 1.1, y);
      y += 48;
    }
    ctx.textAlign = "left";
    items.forEach((_, i) => {
      const size = f.sizes[i + 1]!;
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${size}px ${family}`;
      ctx.fillText(`${i + 1}.`, PAD, y);
      ctx.fillStyle = ink;
      const lines = f.lines[i + 1]!;
      ctx.font = `400 ${size}px ${family}`;
      for (const l of lines) {
        ctx.fillText(l, PAD + bullet, y);
        y += size * 1.3;
      }
      y += 28;
    });
  } else {
    const big = slide.layout === "cover" ? 124 : slide.layout === "cta" ? 100 : 84;
    const head: Block = { text: slide.heading, max: big, min: 34, weight: 700, lineHeight: 1.08 };
    const body: Block = { text: slide.body, max: slide.layout === "text" ? 56 : 48, min: 22, weight: 400, lineHeight: 1.36 };
    const f = fit(ctx, family, [head, body], boxW, avail - 60, 40);
    const blockH = f.height + (slide.heading ? 60 : 0);
    let y: number;
    if (slide.layout === "image") y = bottom - blockH;
    else if (slide.layout === "text") y = top;
    else y = top + Math.max(0, (avail - blockH) / 2);
    if (slide.heading) {
      if (slide.layout !== "image") {
        accentBar(y);
        y += 44;
      }
      y = paint(f.lines[0]!, f.sizes[0]!, 700, 1.08, y);
      y += 40;
    }
    if (slide.body) paint(f.lines[1]!, f.sizes[1]!, 400, 1.36, y, 0.88);
  }

  ctx.textAlign = "right";
  if (theme.numbers && total > 1) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = ink;
    ctx.font = `600 32px ${family}`;
    ctx.fillText(`${index + 1}/${total}`, w - PAD, PAD - 24);
  }
  if (theme.signature) {
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = ink;
    ctx.font = `500 30px ${family}`;
    ctx.textAlign = center ? "center" : "left";
    ctx.fillText(theme.signature, center ? w / 2 : PAD, h - PAD - 6);
  }
  ctx.restore();
}

/** A canvas showing one slide at `width` CSS pixels (sharp on high-density screens). */
export function paintPreview(canvas: HTMLCanvasElement, input: DrawInput, width: number): void {
  const { w, h } = RATIO_SIZE[input.ratio];
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const scale = (width * dpr) / w;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.style.width = `${width}px`;
  // Height follows the width, so a narrower screen (max-width) keeps the shape.
  canvas.style.height = "auto";
  canvas.style.aspectRatio = `${w} / ${h}`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawSlide(ctx, input);
}

/** The slide as a PNG at full size. */
export async function slidePng(input: DrawInput): Promise<Blob> {
  const { w, h } = RATIO_SIZE[input.ratio];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não conseguiu desenhar a imagem.");
  drawSlide(ctx, input);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao gerar a imagem."))), "image/png"));
}
