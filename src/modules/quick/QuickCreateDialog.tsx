import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Clapperboard, ExternalLink, Film, ImageIcon, X } from "lucide-react";
import { DIRECT_SEND } from "@/app/flags";
import { useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { DateField, TimeField } from "@/modules/content/fields";
import { fileName } from "@/modules/content/pickers";
import { isAndroidApp, isDesktop, native } from "@/services/native";
import { LIMITS, REFERENCES } from "@/services/preflight/quality";
import { charCount, utf8Bytes } from "@/services/preflight/text";
import { BROWSER_PATH_PREFIX } from "@/services/repos/assets";
import { PLATFORM_LABEL, PLATFORMS, type ContentPlatform, type Platform } from "@/services/repos/content";
import { checkTarget, VIDEO_EXT, type Publication } from "@/services/repos/publisher";
import { composeCaption, parseHashtags, quickCreate } from "@/services/repos/quick";

/** Paths come from the system picker only on the computer; elsewhere, the file name. */
/** The app (computer or phone) keeps a reference to the file; the browser preview only its name. */
const canPickPaths = isDesktop;

const STEPS = ["video", "title", "description", "hashtags", "networks", "cover", "review"] as const;
type Step = (typeof STEPS)[number];

const STEP_LABEL: Record<Step, string> = {
  video: "Vídeo",
  title: "Título",
  description: "Descrição",
  hashtags: "Hashtags",
  networks: "Redes",
  cover: "Capa",
  review: "Revisão",
};

/** Formats that take a finished video. Live, post and carousel stay in the Publisher. */
const FORMATS: Record<Platform, { id: string; label: string; tip: string }[]> = {
  youtube: [
    { id: "video", label: "Vídeo", tip: "Vídeo comum, normalmente horizontal (16:9)." },
    { id: "short", label: "Short", tip: "Vídeo vertical (9:16) de até 3 minutos." },
  ],
  tiktok: [{ id: "video", label: "Vídeo", tip: "Vídeo vertical (9:16) funciona melhor no app." }],
  instagram: [
    { id: "reel", label: "Reel", tip: "Vídeo vertical (9:16) que fica no seu perfil." },
    { id: "story", label: "Story", tip: "Vertical (9:16); some do perfil depois de 24 horas." },
  ],
};

interface VideoInfo {
  path: string;
  /** Read from the file when the app gets it (phone and browser). */
  seconds?: number;
  width?: number;
  height?: number;
}

interface CoverInfo {
  path: string;
  name: string;
  preview: string;
  width: number;
  height: number;
}

function videoMeta(file: File): Promise<{ seconds?: number; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (r: { seconds?: number; width?: number; height?: number }) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    v.preload = "metadata";
    v.onloadedmetadata = () =>
      done({ seconds: Number.isFinite(v.duration) ? v.duration : undefined, width: v.videoWidth || undefined, height: v.videoHeight || undefined });
    v.onerror = () => done({});
    setTimeout(() => done({}), 5000);
    v.src = url;
  });
}

function imageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("Não foi possível abrir esta imagem."));
    img.src = src;
  });
}

function duration(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

function ratioLabel(w: number, h: number): string {
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.02) return "16:9";
  if (Math.abs(r - 9 / 16) < 0.02) return "9:16";
  if (Math.abs(r - 1) < 0.02) return "1:1";
  if (Math.abs(r - 4 / 5) < 0.02) return "4:5";
  return r > 1 ? "horizontal" : "vertical";
}

/** A short line of guidance under each step: what to do now and why. */
function Tip({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-ink-muted">{children}</p>;
}

function Meter({ label, used, max, unit = "caracteres", soft }: { label: string; used: number; max: number; unit?: string; soft?: number }) {
  const over = used > max;
  const warn = !over && soft != null && used > soft;
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-[72px] shrink-0 text-ink-muted">{label}</span>
      <span className="h-1 w-24 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className={cn("block h-full rounded-full", over ? "bg-danger" : "bg-ink-muted")} style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
      </span>
      <span className={cn("tabular-nums", over ? "text-danger" : warn ? "text-ink" : "text-ink-faint")}>
        {used.toLocaleString("pt-BR")}/{max.toLocaleString("pt-BR")} {unit}
      </span>
    </div>
  );
}

export function QuickCreateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const body = useRef<HTMLDivElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("video");
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [targets, setTargets] = useState<ContentPlatform[]>([]);
  const [ytTitle, setYtTitle] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [cover, setCover] = useState<CoverInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep("video");
    setVideo(null);
    setTitle("");
    setDescription("");
    setTags([]);
    setTagDraft("");
    setTargets([]);
    setYtTitle(null);
    setDate(null);
    setMinutes(null);
    setCover(null);
    setError(null);
  }, [open]);

  // Each step puts the cursor where the work is.
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("[data-step-focus]")?.focus());
  }, [step, open]);

  const index = STEPS.indexOf(step);
  const go = (to: Step) => {
    setError(null);
    setStep(to);
  };
  const back = () => index > 0 && go(STEPS[index - 1]!);

  const vertical = video?.width && video.height ? video.height > video.width : null;
  const caption = composeCaption(description, tags);
  const youtube = targets.find((t) => t.platform === "youtube");
  const titleOnYoutube = ytTitle ?? title;

  // ─── Step actions ─────────────────────────────────────────────────────────

  async function pickVideo() {
    if (!canPickPaths) {
      videoInput.current?.click();
      return;
    }
    try {
      const path = await native.pickVideo();
      if (path) setVideo({ path });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function onVideoFile(file: File) {
    setVideo({ path: file.name });
    const meta = await videoMeta(file);
    setVideo({ path: file.name, ...meta });
  }

  async function pickCover() {
    if (!canPickPaths) {
      coverInput.current?.click();
      return;
    }
    try {
      const path = await native.pickImage();
      if (!path) return;
      const preview = await native.readImageDataUrl(path);
      const size = await imageSize(preview);
      setCover({ path, name: fileName(path), preview, ...size });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function onCoverFile(file: File) {
    try {
      const preview = URL.createObjectURL(file);
      const size = await imageSize(preview);
      setCover({ path: `${BROWSER_PATH_PREFIX}${file.name}`, name: file.name, preview, ...size });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  function addTags(text: string) {
    const next = parseHashtags([...tags, text].join(" "));
    setTags(next);
    setTagDraft("");
  }

  function toggleNetwork(platform: Platform) {
    setTargets((list) => {
      if (list.some((t) => t.platform === platform)) return list.filter((t) => t.platform !== platform);
      // A vertical video starts as a Short on YouTube.
      const format = platform === "youtube" && vertical ? "short" : FORMATS[platform][0]!.id;
      return PLATFORMS.filter((p) => p === platform || list.some((t) => t.platform === p)).map(
        (p) => list.find((t) => t.platform === p) ?? { platform: p, format },
      );
    });
  }

  function setFormat(platform: Platform, format: string) {
    setTargets((list) => list.map((t) => (t.platform === platform ? { ...t, format } : t)));
  }

  /** What blocks "Continuar" on this step, in the person's words. */
  function blocker(s: Step): string | null {
    if (s === "title") {
      if (!title.trim()) return "Escreva um título para continuar.";
      if (/[<>]/.test(title)) return "O título não pode ter < nem > (o YouTube recusa).";
    }
    if (s === "networks") {
      if (!targets.length) return "Escolha pelo menos uma rede.";
      if (youtube && !titleOnYoutube.trim()) return "O YouTube exige um título.";
      if (youtube && /[<>]/.test(titleOnYoutube)) return "O título no YouTube não pode ter < nem >.";
    }
    return null;
  }

  function next() {
    if (step === "hashtags" && tagDraft.trim()) addTags(tagDraft);
    const why = blocker(step);
    if (why) {
      setError(why);
      body.current?.querySelector<HTMLElement>("[data-step-focus]")?.focus();
      return;
    }
    go(STEPS[index + 1]!);
  }

  // Checks of the Publisher, on what is about to be created.
  const issues = useMemo(() => {
    if (step !== "review") return [];
    const p: Publication = {
      id: "",
      title,
      caption,
      filePath: video?.path ?? null,
      contentItemId: null,
      contentTitle: null,
      carouselId: null,
      carouselTitle: null,
      targets: [],
      createdAt: 0,
      updatedAt: 0,
    };
    return targets.flatMap((t) =>
      checkTarget(p, {
        id: t.platform,
        platform: t.platform,
        format: t.format,
        title: t.platform === "youtube" ? titleOnYoutube : "",
        caption: null,
        scheduledAt: null,
        scheduledTz: null,
        status: "draft",
        publishedAt: null,
        publishedUrl: "",
      }).map((i) => ({ ...i, platform: t.platform })),
    );
  }, [step, title, caption, video, targets, titleOnYoutube]);

  async function create() {
    setSaving(true);
    try {
      const { publicationId } = await quickCreate(session, {
        filePath: video?.path ?? null,
        title,
        description,
        hashtags: tags,
        targets,
        youtubeTitle: youtube && ytTitle != null && ytTitle.trim() !== title.trim() ? ytTitle : undefined,
        schedule: date ? { date, minutes } : null,
        cover: cover ? { path: cover.path, name: cover.name } : null,
      });
      await invalidate("content", "publisher", "assets", "activities", "stats");
      onClose();
      navigate({ module: "publisher", item: publicationId });
      toast.ok("Pronto. Agora conclua em cada rede, uma de cada vez.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  // ─── Steps ────────────────────────────────────────────────────────────────

  const videoExt = video ? (/\.([a-z0-9]+)$/i.exec(video.path)?.[1] ?? "").toLowerCase() : "";

  const steps: Record<Step, { heading: string; content: ReactNode }> = {
    video: {
      heading: "Primeiro, escolha o vídeo que você já deixou pronto",
      content: (
        <div className="space-y-3">
          <button
            type="button"
            data-step-focus
            onClick={() => void pickVideo()}
            className="flex w-full items-center gap-3 rounded-md border border-dashed border-line-strong px-4 py-5 text-left transition-colors hover:border-tally/60 hover:bg-hover focus-visible:border-tally/70 focus-visible:outline-none"
          >
            <Film size={22} className={video ? "text-tally" : "text-ink-faint"} aria-hidden />
            <span className="min-w-0 flex-1">
              {video ? (
                <>
                  <span className="block truncate text-sm font-medium">{fileName(video.path)}</span>
                  <span className="text-xs text-ink-faint">
                    {[
                      video.seconds != null && duration(video.seconds),
                      video.width && video.height && `${video.width}×${video.height} (${ratioLabel(video.width, video.height)})`,
                      "trocar",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </>
              ) : (
                <>
                  <span className="block text-sm font-medium">Escolher o vídeo</span>
                  <span className="text-xs text-ink-faint">O arquivo fica onde está; o IMUNIXX só guarda {canPickPaths ? (isAndroidApp ? "a referência a ele" : "o caminho") : "o nome"}.</span>
                </>
              )}
            </span>
          </button>
          {video && videoExt && !VIDEO_EXT.includes(videoExt) && (
            <p className="flex items-start gap-1.5 text-[13px] text-danger">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
              Este arquivo (.{videoExt}) não parece ser um vídeo.
            </p>
          )}
          {video?.seconds != null && video.seconds > LIMITS.youtube.shortMaxSeconds && (
            <Tip>Com mais de 3 minutos, no YouTube ele entra como vídeo comum, não como Short.</Tip>
          )}
          {!canPickPaths && (
            <Tip>Neste aparelho o IMUNIXX guarda só o nome do arquivo, para lembrar qual é. Na hora de publicar, você escolhe o mesmo vídeo no app da rede.</Tip>
          )}
        </div>
      ),
    },
    title: {
      heading: "Agora, escreva o título",
      content: (
        <div className="space-y-3">
          <input
            data-step-focus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), next())}
            aria-label="Título"
            aria-invalid={!!error}
            placeholder="Ex.: Pão caseiro sem sova em 3 passos"
            className={cn(inputClass, "h-[38px] text-[15px]")}
          />
          <Meter label="YouTube" used={charCount(title)} max={LIMITS.youtube.titleMax} soft={LIMITS.youtube.titleVisible} />
          <Tip>
            Diga o que a pessoa ganha ao assistir, com as palavras que ela usaria para procurar. No celular, títulos acima de{" "}
            {LIMITS.youtube.titleVisible} caracteres costumam aparecer cortados.
          </Tip>
        </div>
      ),
    },
    description: {
      heading: "Escreva a descrição (ou a legenda)",
      content: (
        <div className="space-y-3">
          <AutoTextarea
            data-step-focus
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            minRows={5}
            aria-label="Descrição"
            placeholder="Conte do que se trata o vídeo. As primeiras linhas são as que aparecem antes do “mais”."
            className={inputClass}
          />
          <div className="space-y-1.5">
            <Meter label="YouTube" used={utf8Bytes(description)} max={LIMITS.youtube.descriptionMaxBytes} unit="bytes" />
            <Meter label="Instagram" used={charCount(description)} max={LIMITS.instagram.captionMax} />
            <Meter label="TikTok" used={charCount(description)} max={LIMITS.tiktok.captionMax} soft={LIMITS.tiktok.captionCommon} />
          </div>
          <Tip>
            O mesmo texto serve para todas as redes. No Instagram, só os primeiros {LIMITS.instagram.captionVisible} caracteres aparecem antes do
            “mais”: comece pelo mais importante. Pode deixar em branco e escrever depois.
          </Tip>
        </div>
      ),
    },
    hashtags: {
      heading: "Adicione as hashtags",
      content: (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-ctl border border-line-strong bg-canvas px-2 py-1.5 focus-within:border-tally/70 focus-within:ring-2 focus-within:ring-tally/15">
            {tags.map((t) => (
              <span key={t} className="flex h-6 items-center gap-1 rounded-[4px] bg-active pr-0.5 pl-2 text-[13px]">
                {t}
                <button
                  type="button"
                  aria-label={`Tirar ${t}`}
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                  className="grid size-5 place-items-center rounded-[3px] text-ink-faint hover:bg-hover hover:text-ink"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            <input
              data-step-focus
              value={tagDraft}
              onChange={(e) => {
                const v = e.target.value;
                if (/[\s,;]$/.test(v)) addTags(v);
                else setTagDraft(v);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (tagDraft.trim()) addTags(tagDraft);
                  else next();
                }
                if (e.key === "Backspace" && !tagDraft && tags.length) setTags(tags.slice(0, -1));
              }}
              onPaste={(e) => {
                e.preventDefault();
                addTags(e.clipboardData.getData("text"));
              }}
              aria-label="Hashtag"
              placeholder={tags.length ? "Mais uma…" : "Ex.: receita, pãocaseiro"}
              className="h-6 min-w-[120px] flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
            />
          </div>
          <div className="space-y-1.5">
            <Meter label="Instagram" used={tags.length} max={LIMITS.instagram.hashtagsMax} unit="hashtags" />
            <Meter label="YouTube" used={tags.length} max={LIMITS.youtube.hashtagsIgnoredAbove} unit="hashtags" />
          </div>
          <Tip>
            Digite e aperte espaço ou Enter; o # entra sozinho. Prefira poucas e bem ligadas ao assunto. {REFERENCES.igHashtags} Elas vão no fim
            da descrição.
          </Tip>
        </div>
      ),
    },
    networks: {
      heading: "Onde você vai publicar?",
      content: (
        <div className="space-y-3">
          <ul className="space-y-2">
            {PLATFORMS.map((p, i) => {
              const t = targets.find((x) => x.platform === p);
              const format = FORMATS[p].find((f) => f.id === t?.format) ?? FORMATS[p][0]!;
              return (
                <li key={p} className={cn("rounded-md border px-3 py-2.5 transition-colors", t ? "border-tally/50" : "border-line")}>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      {...(i === 0 && { "data-step-focus": true })}
                      checked={!!t}
                      onChange={() => {
                        toggleNetwork(p);
                        setError(null);
                      }}
                      className="size-4 accent-tally"
                    />
                    <span className="text-sm font-medium">{PLATFORM_LABEL[p]}</span>
                    {t && FORMATS[p].length > 1 && (
                      <span role="radiogroup" aria-label={`Formato no ${PLATFORM_LABEL[p]}`} className="ml-auto flex rounded-ctl border border-line p-0.5">
                        {FORMATS[p].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            role="radio"
                            aria-checked={t.format === f.id}
                            onClick={(e) => {
                              e.preventDefault();
                              setFormat(p, f.id);
                            }}
                            className={cn(
                              "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors",
                              t.format === f.id ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                            )}
                          >
                            {f.label}
                          </button>
                        ))}
                      </span>
                    )}
                  </label>
                  {t && (
                    <div className="mt-2 space-y-2 pl-[26px]">
                      <p className="text-xs text-ink-muted">{format.tip}</p>
                      {p === "youtube" && (
                        <label className="grid gap-1">
                          <span className="text-xs text-ink-muted">Título no YouTube</span>
                          <input
                            value={titleOnYoutube}
                            onChange={(e) => {
                              setYtTitle(e.target.value);
                              setError(null);
                            }}
                            className={inputClass}
                          />
                          <span className={cn("text-xs tabular-nums", charCount(titleOnYoutube) > LIMITS.youtube.titleMax ? "text-danger" : "text-ink-faint")}>
                            {charCount(titleOnYoutube)}/{LIMITS.youtube.titleMax}
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
            <span className="text-xs text-ink-muted">Quando vai publicar? (opcional)</span>
            <DateField label="Data da publicação" value={date} onCommit={setDate} placeholder="Sem data" />
            {date && <TimeField immediate label="Horário" value={minutes} onCommit={setMinutes} />}
            {date && minutes == null && <span className="text-xs text-ink-faint">sem horário: 18:00</span>}
          </div>
          {vertical != null && (
            <Tip>Seu vídeo é {vertical ? "vertical" : "horizontal"}. {vertical ? "Ele combina com Short, TikTok e Reel." : "No YouTube, ele combina com o formato Vídeo."}</Tip>
          )}
        </div>
      ),
    },
    cover: {
      heading: "Escolha a capa",
      content: (
        <div className="space-y-3">
          <div className="flex items-start gap-4 max-sm:flex-col">
            <button
              type="button"
              data-step-focus
              onClick={() => void pickCover()}
              className="grid aspect-video w-[220px] shrink-0 place-items-center overflow-hidden rounded-md border border-dashed border-line-strong bg-canvas transition-colors hover:border-tally/60 focus-visible:border-tally/70 focus-visible:outline-none max-sm:w-full"
            >
              {cover ? (
                <img src={cover.preview} alt="Capa escolhida" className="size-full object-contain" />
              ) : (
                <span className="flex flex-col items-center gap-1.5 text-sm text-ink-muted">
                  <ImageIcon size={20} className="text-ink-faint" aria-hidden />
                  Escolher imagem
                </span>
              )}
            </button>
            <div className="min-w-0 space-y-2 text-[13px]">
              {cover ? (
                <>
                  <p className="truncate font-medium">{cover.name}</p>
                  <p className="text-ink-muted tabular-nums">
                    {cover.width}×{cover.height} · {ratioLabel(cover.width, cover.height)}
                  </p>
                  {youtube?.format === "video" && ratioLabel(cover.width, cover.height) !== "16:9" && (
                    <p className="flex items-start gap-1.5 text-ink">
                      <AlertTriangle size={13} className="mt-0.5 shrink-0 text-tally" aria-hidden />
                      No YouTube a capa é 16:9; outras proporções ganham faixas pretas.
                    </p>
                  )}
                  {youtube?.format === "video" && cover.width < 640 && (
                    <p className="flex items-start gap-1.5 text-ink">
                      <AlertTriangle size={13} className="mt-0.5 shrink-0 text-tally" aria-hidden />
                      O YouTube pede pelo menos 640 pixels de largura.
                    </p>
                  )}
                  <button type="button" onClick={() => setCover(null)} className="text-xs text-ink-muted underline">
                    Tirar a capa
                  </button>
                </>
              ) : (
                <ul className="space-y-1.5 text-ink-muted">
                  <li>YouTube (vídeo): 1280×720, proporção 16:9, JPG ou PNG.</li>
                  <li>Short, TikTok e Reel: a capa costuma ser escolhida no próprio app, na hora de publicar; uma imagem vertical (9:16) serve.</li>
                </ul>
              )}
            </div>
          </div>
          <Tip>A capa fica guardada no Asset Manager, ligada a este conteúdo. Não tem capa ainda? Pode pular e escolher depois.</Tip>
        </div>
      ),
    },
    review: {
      heading: "Confira e crie",
      content: (
        <div className="space-y-4">
          <dl className="divide-y divide-line rounded-md border border-line text-sm">
            {(
              [
                ["video", "Vídeo", video ? fileName(video.path) : "Nenhum (escolha depois no Publisher)"],
                ["title", "Título", title],
                ["description", "Descrição", description.trim() ? description.trim().split("\n")[0] : "Sem descrição"],
                ["hashtags", "Hashtags", tags.length ? tags.join(" ") : "Nenhuma"],
                [
                  "networks",
                  "Redes",
                  `${targets.map((t) => `${PLATFORM_LABEL[t.platform]} (${FORMATS[t.platform].find((f) => f.id === t.format)?.label ?? t.format})`).join(", ")}${
                    date ? ` · ${fmt.longDay(new Date(`${date}T12:00:00`))}${minutes != null ? `, ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}` : ""}` : ""
                  }`,
                ],
                ["cover", "Capa", cover ? cover.name : "Sem capa"],
              ] as [Step, string, string][]
            ).map(([s, label, value]) => (
              <div key={s} className="flex items-baseline gap-3 px-3 py-2">
                <dt className="w-[84px] shrink-0 text-xs text-ink-muted">{label}</dt>
                <dd className="min-w-0 flex-1 truncate">{value}</dd>
                <button type="button" onClick={() => go(s)} className="shrink-0 text-xs text-ink-muted underline hover:text-ink">
                  Alterar
                </button>
              </div>
            ))}
          </dl>
          {issues.length > 0 ? (
            <ul className="space-y-1 text-[13px]" data-step-focus tabIndex={-1}>
              {issues.map((i) => (
                <li key={`${i.platform}-${i.text}`} className={cn("flex items-start gap-1.5", i.level === "error" ? "text-danger" : "text-ink-muted")}>
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
                  <span>
                    <span className="font-medium">{PLATFORM_LABEL[i.platform]}:</span> {i.text}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-1.5 text-[13px] text-ink-muted">
              <Check size={14} className="text-ok" aria-hidden />
              Tudo dentro dos limites de cada rede.
            </p>
          )}
          <p className="flex items-start gap-2 rounded-md bg-tally-soft px-3 py-2 text-[13px] text-ink-muted">
            <ExternalLink size={14} className="mt-0.5 shrink-0 text-tally" aria-hidden />
            <span>
              {DIRECT_SEND
                ? "Depois de criar, o Publisher mostra cada rede com o botão “Concluir”: ele copia o texto e abre o app oficial para você enviar. Nada é publicado em seu nome."
                : "Depois de criar, o Publisher mostra cada rede com botões para copiar o título, a descrição e as hashtags com 1 clique; você cola no app da rede. Em breve: envio para várias plataformas com 1 clique."}
            </span>
          </p>
        </div>
      ),
    },
  };

  const optional = step === "description" || step === "hashtags" || step === "cover" || step === "video";
  const empty =
    (step === "video" && !video) || (step === "description" && !description.trim()) || (step === "hashtags" && !tags.length && !tagDraft.trim()) || (step === "cover" && !cover);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Criação rápida"
      description={`Passo ${index + 1} de ${STEPS.length} · ${STEP_LABEL[step]}`}
      width={600}
      footer={
        <>
          {index > 0 && (
            <Button variant="ghost" onClick={back} className="mr-auto">
              Voltar
            </Button>
          )}
          {step === "review" ? (
            <Button variant="primary" icon={<Clapperboard size={14} />} onClick={() => void create()} disabled={saving}>
              Criar e ir para o Publisher
            </Button>
          ) : (
            <Button variant={optional && empty ? "secondary" : "primary"} onClick={next}>
              {optional && empty ? "Pular por agora" : "Continuar"}
            </Button>
          )}
        </>
      }
    >
      <div ref={body}>
        <div className="mb-4 flex gap-1" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s} className={cn("h-[3px] flex-1 rounded-full", i <= index ? "bg-tally" : "bg-line")} />
          ))}
        </div>
        <h3 className="mb-3 text-[17px] font-semibold">{steps[step].heading}</h3>
        {steps[step].content}
        {error && (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        )}
        <input
          ref={videoInput}
          type="file"
          accept="video/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void onVideoFile(f);
          }}
        />
        <input
          ref={coverInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void onCoverFile(f);
          }}
        />
      </div>
    </Dialog>
  );
}

/** For the Overview and the Publisher: a short invitation for people who just arrived. */
export function QuickCreateHint({ onStart }: { onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className="group flex w-full items-center gap-3 rounded-md border border-line px-4 py-3 text-left transition-colors hover:border-tally/50 hover:bg-hover"
    >
      <Clapperboard size={18} className="shrink-0 text-tally" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">Já tem um vídeo pronto? Use a criação rápida</span>
        <span className="block text-xs text-ink-muted">Vídeo, título, descrição, hashtags, redes e capa, um passo de cada vez.</span>
      </span>
      <span className="text-xs text-ink-muted group-hover:text-ink">Começar</span>
    </button>
  );
}

