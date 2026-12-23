import markUrl from "@/assets/brand/mark.svg?url";
import { PLATFORMS } from "@/services/repos/content";
import type { CreatorProfile } from "@/services/repos/profile";
import { recapHeadline, WEEKDAY_NAMES, type MonthRecap } from "@/services/repos/recap";

export const CARD_W = 1080;
export const CARD_H = 1920;
const FONT = `"Instrument Sans Variable", "Segoe UI", system-ui, sans-serif`;
const AMBER = "#f5b83d";

function load(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const s = new Date(y!, m! - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} ${y}`;
}

function hours(min: number): string {
  if (min < 60) return `${min}min`;
  const h = min / 60;
  return `${h >= 10 ? Math.round(h) : h.toFixed(1).replace(".", ",").replace(",0", "")}h`;
}

/**
 * Draws the "Meu mês no IMUNIXX" card (1080×1920, the size of a story) on the
 * device, from the recap and the creator's own profile.
 */
export async function drawRecap(canvas: HTMLCanvasElement, r: MonthRecap, p: CreatorProfile): Promise<void> {
  await document.fonts?.ready;
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const c = canvas.getContext("2d")!;
  const [mark, avatar] = await Promise.all([load(markUrl), load(p.avatar)]);

  // Background: warm dark with two amber glows and orbit rings, like the logo.
  c.fillStyle = "#121014";
  c.fillRect(0, 0, CARD_W, CARD_H);
  const glow = (x: number, y: number, rad: number, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(245,184,61,${a})`);
    g.addColorStop(1, "rgba(245,184,61,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, CARD_W, CARD_H);
  };
  glow(940, 120, 900, 0.42);
  glow(80, 1800, 760, 0.22);
  c.save();
  c.strokeStyle = "rgba(255,212,126,0.10)";
  c.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    c.ellipse(900, 260, 180 + i * 120, 70 + i * 46, -0.45, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();

  const pad = 96;
  // Brand
  if (mark) c.drawImage(mark, pad, 110, 64, 64);
  c.font = `600 40px ${FONT}`;
  c.textBaseline = "middle";
  c.fillStyle = "#f3efe6";
  c.fillText("IMUNI", pad + 84, 144);
  c.fillStyle = AMBER;
  c.fillText("XX", pad + 84 + c.measureText("IMUNI").width, 144);

  // Title
  c.textBaseline = "alphabetic";
  c.fillStyle = "rgba(243,239,230,0.72)";
  c.font = `500 40px ${FONT}`;
  c.fillText(r.ongoing ? "Meu mês até agora" : "Meu mês no IMUNIXX", pad, 300);
  c.fillStyle = "#fff";
  c.font = `700 112px ${FONT}`;
  c.fillText(monthTitle(r.month), pad, 418);

  // Creator
  const ay = 500;
  const ar = 74;
  c.save();
  c.beginPath();
  c.arc(pad + ar, ay + ar, ar, 0, Math.PI * 2);
  c.closePath();
  if (avatar) {
    c.clip();
    c.drawImage(avatar, pad, ay, ar * 2, ar * 2);
  } else {
    c.fillStyle = AMBER;
    c.fill();
    c.fillStyle = "#1c1606";
    c.font = `700 64px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const ini = (p.displayName || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
    c.fillText(ini || "?", pad + ar, ay + ar + 4);
  }
  c.restore();
  c.strokeStyle = AMBER;
  c.lineWidth = 6;
  c.beginPath();
  c.arc(pad + ar, ay + ar, ar + 6, 0, Math.PI * 2);
  c.stroke();
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  const tx = pad + ar * 2 + 40;
  c.fillStyle = "#fff";
  c.font = `650 56px ${FONT}`;
  c.fillText(fit(c, p.displayName || "Criador IMUNIXX", CARD_W - tx - pad), tx, ay + 70);
  const handle = PLATFORMS.map((pl) => p.handles[pl] && `@${p.handles[pl]}`).find(Boolean);
  const sub = handle ?? p.mainNiche;
  if (sub) {
    c.fillStyle = "rgba(243,239,230,0.72)";
    c.font = `500 36px ${FONT}`;
    c.fillText(fit(c, sub, CARD_W - tx - pad), tx, ay + 124);
  }

  // Headline
  c.fillStyle = AMBER;
  c.font = `650 60px ${FONT}`;
  wrap(c, recapHeadline(r), pad, 790, CARD_W - pad * 2, 72);

  // Numbers 2×2
  const stats: [string, string][] = [
    [String(r.published), r.published === 1 ? "publicação" : "publicações"],
    [String(r.activeDays.length), r.activeDays.length === 1 ? "dia criando" : "dias criando"],
    [hours(r.minutes), "de trabalho registrado"],
    [String(r.ideas), r.ideas === 1 ? "ideia nova" : "ideias novas"],
  ];
  const gw = (CARD_W - pad * 2 - 32) / 2;
  const gh = 220;
  stats.forEach(([v, l], i) => {
    const x = pad + (i % 2) * (gw + 32);
    const y = 930 + Math.floor(i / 2) * (gh + 32);
    roundRect(c, x, y, gw, gh, 40);
    c.fillStyle = "rgba(255,255,255,0.06)";
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.10)";
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = "#fff";
    c.font = `700 104px ${FONT}`;
    c.fillText(v, x + 40, y + 126);
    c.fillStyle = "rgba(243,239,230,0.72)";
    c.font = `500 34px ${FONT}`;
    c.fillText(fit(c, l, gw - 80), x + 40, y + 182);
  });

  // Month grid: one dot per day, amber when active.
  const gy = 1450;
  c.fillStyle = "rgba(243,239,230,0.72)";
  c.font = `500 32px ${FONT}`;
  c.fillText("Cada ponto é um dia do mês", pad, gy);
  const cols = 16;
  const cell = (CARD_W - pad * 2) / cols;
  const set = new Set(r.activeDays);
  for (let d = 1; d <= r.daysInMonth; d++) {
    const x = pad + ((d - 1) % cols) * cell + cell / 2;
    const y = gy + 60 + Math.floor((d - 1) / cols) * cell + cell / 2;
    c.beginPath();
    c.arc(x, y, cell * 0.34, 0, Math.PI * 2);
    c.fillStyle = set.has(d) ? AMBER : "rgba(255,255,255,0.10)";
    c.fill();
  }

  // Footer facts
  const facts = [
    r.bestStreak > 1 && `🔥 ${r.bestStreak} dias seguidos`,
    r.strongestWeekday !== null && `Dia mais forte: ${WEEKDAY_NAMES[r.strongestWeekday]}`,
    r.preflightRuns > 0 && `${r.preflightRuns} ${r.preflightRuns === 1 ? "revisão" : "revisões"} no Preflight`,
  ].filter(Boolean) as string[];
  c.fillStyle = "#f3efe6";
  c.font = `550 36px ${FONT}`;
  wrap(c, facts.join("  ·  "), pad, 1700, CARD_W - pad * 2, 48);

  c.fillStyle = "rgba(243,239,230,0.55)";
  c.font = `500 30px ${FONT}`;
  c.fillText("Feito com IMUNIXX · o app do criador de conteúdo", pad, 1830);
}

function fit(c: CanvasRenderingContext2D, text: string, max: number): string {
  if (c.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && c.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function wrap(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (c.measureText(test).width > max && line) {
      c.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = test;
  }
  if (line) c.fillText(line, x, y);
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
