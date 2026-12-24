import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Bookmark, Check, Clapperboard, Grid3x3, Heart, ImagePlus, Link2, MessageCircle, MoreHorizontal, Send, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { PlatformMark } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";

/**
 * "Onde achar os números": a three-step guide per platform, drawn as
 * simple phone sketches. No platform artwork and no made-up numbers: the
 * figures on the sketches are grey bars. Menu names change a little between
 * app versions, so the guide says so.
 */

/** What the platform calls the average watch time, for the field's hint. */
export const AVG_NAME: Record<Platform, string> = {
  tiktok: "Tempo médio assistido",
  instagram: "Tempo médio de visualização",
  youtube: "Duração média da visualização",
};

// ─── Sketch pieces ──────────────────────────────────────────────────────────

function Phone({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={label} className="relative aspect-[9/17] w-full overflow-hidden rounded-[16px] border-2 border-line-strong bg-canvas p-1">
      <div className="mx-auto mb-1 h-1 w-7 rounded-full bg-line-strong" aria-hidden />
      <div className="relative h-[calc(100%-8px)] overflow-hidden rounded-[11px] bg-chrome">{children}</div>
    </div>
  );
}

/** The spot to tap: an amber ring, gently pulsing when motion is allowed. */
function Tap({ children, className, round }: { children: ReactNode; className?: string; round?: boolean }) {
  return (
    <span className={cn("relative inline-flex items-center justify-center", className)}>
      <span className={cn("absolute -inset-1 border-2 border-tally motion-safe:animate-pulse", round ? "rounded-full" : "rounded-[6px]")} aria-hidden />
      {children}
    </span>
  );
}

function Bar({ w, className }: { w: string; className?: string }) {
  return <span className={cn("block h-1.5 rounded-full bg-line-strong", className)} style={{ width: w }} aria-hidden />;
}

/** A video playing, with the usual icons on the right. */
function VideoScreen({ more, insights }: { more?: boolean; insights?: boolean }) {
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-lane to-chrome">
      <div className="absolute top-[38%] left-1/2 h-8 w-8 -translate-x-1/2 rounded-full bg-line/80" aria-hidden />
      <div className="absolute right-1.5 bottom-[22%] flex flex-col items-center gap-2 text-ink-muted">
        <Heart size={11} aria-hidden />
        <MessageCircle size={11} aria-hidden />
        <Share2 size={11} aria-hidden />
        {more ? (
          <Tap round>
            <MoreHorizontal size={12} className="text-ink" aria-hidden />
          </Tap>
        ) : (
          <MoreHorizontal size={11} aria-hidden />
        )}
      </div>
      <div className="absolute bottom-[13%] left-2 space-y-1">
        <Bar w="44px" />
        <Bar w="60px" className="bg-line" />
      </div>
      {insights && (
        <div className="absolute inset-x-1.5 bottom-1.5">
          <Tap className="w-full">
            <span className="flex h-5 w-full items-center justify-center gap-1 rounded-[5px] bg-raised text-[8px] font-semibold text-ink">
              <BarChart3 size={8} aria-hidden /> Ver insights
            </span>
          </Tap>
        </div>
      )}
    </div>
  );
}

/** The share/options sheet, with "Análises" to tap. */
function SheetScreen() {
  return (
    <div className="absolute inset-0 bg-lane">
      <div className="absolute inset-x-0 bottom-0 rounded-t-[10px] bg-raised px-1.5 pt-2 pb-3">
        <Bar w="36px" className="mx-auto mb-2.5" />
        <div className="grid grid-cols-4 gap-1 text-center text-[7px] leading-tight text-ink-muted">
          <span className="flex flex-col items-center gap-0.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-line">
              <Link2 size={9} aria-hidden />
            </span>
            <Bar w="14px" className="bg-line" />
          </span>
          <span className="flex flex-col items-center gap-0.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-line">
              <Bookmark size={9} aria-hidden />
            </span>
            <Bar w="14px" className="bg-line" />
          </span>
          <span className="flex flex-col items-center gap-0.5">
            <Tap round>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-line text-ink">
                <BarChart3 size={9} aria-hidden />
              </span>
            </Tap>
            <span className="mt-0.5 font-semibold text-ink">Análises</span>
          </span>
          <span className="flex flex-col items-center gap-0.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-line">
              <Send size={9} aria-hidden />
            </span>
            <Bar w="14px" className="bg-line" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** A profile with the Reels tab and a grid of videos. */
function ProfileScreen() {
  return (
    <div className="absolute inset-0 p-1.5">
      <div className="flex items-center gap-1.5">
        <span className="h-6 w-6 shrink-0 rounded-full bg-line" aria-hidden />
        <div className="space-y-1">
          <Bar w="34px" />
          <Bar w="24px" className="bg-line" />
        </div>
      </div>
      <div className="mt-2 flex justify-around border-b border-line pb-1 text-ink-faint">
        <Grid3x3 size={10} aria-hidden />
        <Tap>
          <Clapperboard size={10} className="text-ink" aria-hidden />
        </Tap>
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) =>
          i === 1 ? (
            <Tap key={i} className="aspect-[9/14]">
              <span className="block h-full w-full rounded-[2px] bg-line-strong" />
            </Tap>
          ) : (
            <span key={i} className="block aspect-[9/14] rounded-[2px] bg-line" aria-hidden />
          ),
        )}
      </div>
    </div>
  );
}

/** YouTube Studio's list of videos, with one Short to tap. */
function StudioListScreen() {
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="space-y-1.5 p-1.5">
        <Bar w="40px" />
        {[0, 1, 2].map((i) => {
          const row = (
            <span className="flex w-full items-center gap-1.5">
              <span className="h-7 w-4 shrink-0 rounded-[2px] bg-line-strong" />
              <span className="flex-1 space-y-1">
                <Bar w="80%" />
                <Bar w="50%" className="bg-line" />
              </span>
            </span>
          );
          return i === 0 ? (
            <Tap key={i} className="w-full">
              {row}
            </Tap>
          ) : (
            <div key={i}>{row}</div>
          );
        })}
      </div>
      <div className="mt-auto grid grid-cols-3 border-t border-line py-1 text-center text-[7px] text-ink-faint">
        <span>Painel</span>
        <span className="font-semibold text-ink">Conteúdo</span>
        <span>Análises</span>
      </div>
    </div>
  );
}

/** A statistics screen: optional tabs, two numbers (as bars) and the curve. */
function StatsScreen({ tabs, tab, chart, numbers, shot }: { tabs?: string[]; tab?: number; chart: string; numbers: [string, string]; shot?: boolean }) {
  const curve = (
    <span className="block rounded-[5px] bg-raised p-1">
      <span className="block text-[7px] font-semibold text-ink">{chart}</span>
      <svg viewBox="0 0 60 26" className="mt-0.5 block h-auto w-full" aria-hidden>
        <path d="M1 3 C 8 4, 10 14, 18 15 S 40 18, 59 21" fill="none" stroke="var(--color-tally)" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M1 25 H59" stroke="var(--color-line-strong)" strokeWidth="0.6" />
      </svg>
    </span>
  );
  return (
    <div className="absolute inset-0 space-y-1.5 p-1.5">
      <Bar w="44px" />
      {tabs && (
        <div className="flex gap-1 text-[6.5px] whitespace-nowrap text-ink-faint">
          {tabs.map((t, i) =>
            i === tab ? (
              <Tap key={t}>
                <span className="font-semibold text-ink">{t}</span>
              </Tap>
            ) : (
              <span key={t}>{t}</span>
            ),
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-1">
        {numbers.map((n) => (
          <span key={n} className={cn("block rounded-[4px] bg-raised p-1", shot && "ring-1 ring-tally")}>
            <span className="block text-[6.5px] leading-tight text-ink-muted">{n}</span>
            <Bar w="70%" className="mt-1" />
          </span>
        ))}
      </div>
      {shot ? <Tap className="w-full">{curve}</Tap> : curve}
    </div>
  );
}

// ─── The guide ──────────────────────────────────────────────────────────────

interface Step {
  text: ReactNode;
  screen: ReactNode;
  label: string;
}

const STEPS: Record<Platform, { steps: Step[]; note?: string }> = {
  tiktok: {
    steps: [
      { text: <>Abra o vídeo no seu perfil e toque nos <b>três pontinhos ⋯</b>.</>, screen: <VideoScreen more />, label: "Vídeo aberto, com os três pontinhos destacados" },
      { text: <>Toque em <b>Análises</b>.</>, screen: <SheetScreen />, label: "Menu do vídeo, com Análises destacado" },
      {
        text: <>Tire um <b>print</b> do gráfico <b>Taxa de retenção</b> e anote <b>visualizações</b> e <b>tempo médio assistido</b>.</>,
        screen: <StatsScreen tabs={["Visão geral", "Espectadores", "Engajamento"]} chart="Taxa de retenção" numbers={["Visualizações", "Tempo médio assistido"]} shot />,
        label: "Tela de análises, com o gráfico de retenção e os dois números destacados",
      },
    ],
  },
  instagram: {
    steps: [
      { text: <>No seu perfil, abra a aba <b>Reels</b> e toque no vídeo.</>, screen: <ProfileScreen />, label: "Perfil com a aba Reels e um vídeo destacados" },
      { text: <>Toque em <b>Ver insights</b>, embaixo do vídeo.</>, screen: <VideoScreen insights />, label: "Reels aberto, com Ver insights destacado" },
      {
        text: <>Tire um <b>print</b> do gráfico de <b>Retenção</b> e anote <b>visualizações</b> e <b>tempo médio de visualização</b>.</>,
        screen: <StatsScreen chart="Retenção" numbers={["Visualizações", "Tempo médio de visualização"]} shot />,
        label: "Insights do Reels, com o gráfico de retenção e os dois números destacados",
      },
    ],
    note: "Os insights aparecem em conta profissional (Criador ou Comercial), que é gratuita. Se a sua conta ainda não mostra o gráfico de retenção, só os dois números já ajudam.",
  },
  youtube: {
    steps: [
      { text: <>No app <b>YouTube Studio</b>, toque em <b>Conteúdo</b> e escolha o Short.</>, screen: <StudioListScreen />, label: "YouTube Studio na lista de conteúdo, com um Short destacado" },
      {
        text: <>Toque em <b>Análises</b> e abra a aba <b>Engajamento</b>.</>,
        screen: <StatsScreen tabs={["Visão geral", "Alcance", "Engajamento"]} tab={2} chart="Retenção do público" numbers={["Visualizações", "Duração média"]} />,
        label: "Análises do Short, com a aba Engajamento destacada",
      },
      {
        text: <>Tire um <b>print</b> da <b>Retenção do público</b> e anote <b>visualizações</b> e <b>duração média da visualização</b>.</>,
        screen: <StatsScreen tabs={["Visão geral", "Alcance", "Engajamento"]} chart="Retenção do público" numbers={["Visualizações", "Duração média"]} shot />,
        label: "Aba Engajamento, com o gráfico de retenção e os dois números destacados",
      },
    ],
  },
};

export interface Essentials {
  curve: boolean;
  views: boolean;
  avg: boolean;
}

function Essential({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className={cn("flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full", done ? "bg-tally text-tally-ink" : "border border-line-strong")}>
        {done && <Check size={11} strokeWidth={3} aria-hidden />}
      </span>
      <span className={done ? "text-ink-muted line-through decoration-ink-faint" : undefined}>{children}</span>
      {done && <span className="sr-only">(feito)</span>}
    </li>
  );
}

export function HowTo({ open, onClose, platform, done, onReadPrint }: { open: boolean; onClose: () => void; platform: Platform | null; done: Essentials; onReadPrint: () => void }) {
  const [p, setP] = useState<Platform>(platform ?? "tiktok");
  useEffect(() => {
    if (open) setP(platform ?? "tiktok");
  }, [open, platform]);
  const guide = STEPS[p];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Onde achar os números"
      description="Três passos no app da rede. O print fica só no seu aparelho."
      width={760}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button
            variant="primary"
            icon={<ImagePlus size={14} />}
            onClick={() => {
              onClose();
              onReadPrint();
            }}
          >
            Já tenho o print
          </Button>
        </>
      }
    >
      <div role="tablist" aria-label="Rede social" className="mb-4 flex rounded-ctl border border-line p-0.5">
        {PLATFORMS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={p === k}
            data-autofocus={p === k ? true : undefined}
            onClick={() => setP(k)}
            className={cn("inline-flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm", p === k ? "bg-active font-medium text-ink" : "text-ink-muted hover:text-ink")}
          >
            <PlatformMark platform={k} muted={p !== k} /> {PLATFORM_LABEL[k]}
          </button>
        ))}
      </div>
      <ol className="grid grid-cols-3 gap-4 max-md:grid-cols-1 max-md:gap-3">
        {guide.steps.map((s, i) => (
          <li key={i} className="flex flex-col gap-2.5 max-md:flex-row max-md:items-center max-md:gap-3">
            <div className="w-full max-w-[150px] self-center max-md:w-[92px] max-md:shrink-0">
              <Phone label={s.label}>{s.screen}</Phone>
            </div>
            <p className="text-sm leading-snug">
              <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-tally text-[11px] font-semibold text-tally-ink tabular">{i + 1}</span>
              {s.text}
            </p>
          </li>
        ))}
      </ol>
      {guide.note && <p className="mt-3 text-xs leading-relaxed text-ink-muted">{guide.note}</p>}
      <div className="mt-4 rounded-ctl border border-line p-3">
        <p className="text-sm font-semibold">O que a Autópsia precisa</p>
        <ul className="mt-2 space-y-1.5 text-sm">
          <Essential done={done.curve}>O print do gráfico de retenção</Essential>
          <Essential done={done.views}>Visualizações</Essential>
          <Essential done={done.avg}>{AVG_NAME[p]}</Essential>
        </ul>
        <p className="mt-2 text-xs text-ink-faint">O resto (curtidas, legenda, roteiro) é opcional e deixa o diagnóstico mais completo.</p>
      </div>
      <p className="mt-3 text-[11.5px] text-ink-faint">Os nomes dos botões podem mudar um pouco conforme a versão do app da rede.</p>
    </Dialog>
  );
}
