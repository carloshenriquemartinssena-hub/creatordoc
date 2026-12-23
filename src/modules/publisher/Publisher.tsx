import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Clapperboard,
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Infinity as InfinityIcon,
  Lightbulb,
  ScanSearch,
  FileVideo,
  FolderOpen,
  GalleryHorizontal,
  MoreHorizontal,
  Plus,
  Send,
  Share2,
  SkipForward,
  Upload,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { openDialog } from "@/app/actions";
import { DIRECT_SEND } from "@/app/flags";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { AutoTextarea, inputClass } from "@/components/ui/Field";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { useAutosave } from "@/hooks/useAutosave";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { wallTimeToUtc, zonedDate, zonedMinutes } from "@/lib/zoned";
import { DateField, TimeField } from "@/modules/content/fields";
import { fileName } from "@/modules/content/pickers";
import { isPhoneFile } from "@/lib/files";
import { isAndroidApp, isDesktop, native, openExternal } from "@/services/native";
import { tiktok, tiktokApi, type UploadProgress } from "@/services/tiktok";
import { LIMITS } from "@/services/preflight/quality";
import { charCount, hashtags } from "@/services/preflight/text";
import { listCarousels } from "@/services/repos/carousels";
import { listBoard, moveContent, PLATFORM_FORMATS, PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import {
  addTarget,
  captionFor,
  checkTarget,
  copyParts,
  createPublication,
  getPublication,
  listPublications,
  progress,
  removePublication,
  removeTarget,
  restorePublication,
  setTargetStatus,
  TARGET_STATUS_LABEL,
  updatePublication,
  updateTarget,
  UPLOAD_URL,
  type Publication,
  type Target,
  type TargetStatus,
} from "@/services/repos/publisher";

/** The app (computer or phone) keeps a reference to the person's own file; the browser preview cannot. */
const canPickFiles = isDesktop;

/** The file was chosen on this kind of device (a path here, or a content address on the phone). */
const fileIsHere = (path: string | null): path is string => !!path && isPhoneFile(path) === isAndroidApp;

const STATUS_DOT: Record<TargetStatus, string> = {
  draft: "bg-ink-faint",
  scheduled: "bg-st-review",
  requires_user_action: "bg-tally",
  published: "bg-ok",
  skipped: "bg-st-archived",
};

const PLATFORM_BAR: Record<Platform, string> = { youtube: "bg-yt", tiktok: "bg-tt", instagram: "bg-ig" };

function StatusChip({ status }: { status: TargetStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
      <span className={cn("size-2 rounded-full", STATUS_DOT[status])} aria-hidden />
      {TARGET_STATUS_LABEL[status]}
    </span>
  );
}

function NewPublicationButton({ size = "md" }: { size?: "sm" | "md" }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const contents = useQuery({ queryKey: [...qk.content, "board"], queryFn: () => listBoard(session) });
  const carousels = useQuery({ queryKey: [...qk.carousels, "list"], queryFn: () => listCarousels(session) });
  const start = async (input: Parameters<typeof createPublication>[1]) => {
    try {
      const id = await createPublication(session, input);
      await invalidate("publisher");
      navigate({ module: "publisher", item: id });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const open = (contents.data ?? []).filter((c) => c.stage !== "published");
  return (
    <Popover
      width={300}
      align="end"
      trigger={({ toggle }) => (
        <Button variant="primary" size={size} icon={<Plus size={14} />} onClick={toggle}>
          Nova publicação
        </Button>
      )}
    >
      {(close) => (
        <div className="grid gap-3 p-3 text-sm">
          <label className="grid gap-1">
            <span className="text-xs text-ink-muted">De um conteúdo</span>
            <select
              data-autofocus
              className={inputClass}
              value=""
              onChange={(e) => {
                close();
                if (e.target.value) void start({ contentItemId: e.target.value });
              }}
            >
              <option value="">{open.length ? "Escolher…" : "Nenhum conteúdo em aberto"}</option>
              {open.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-ink-muted">De um carrossel</span>
            <select
              className={inputClass}
              value=""
              onChange={(e) => {
                close();
                if (e.target.value) void start({ carouselId: e.target.value });
              }}
            >
              <option value="">{carousels.data?.length ? "Escolher…" : "Nenhum carrossel"}</option>
              {carousels.data?.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.title}
                </option>
              ))}
            </select>
          </label>
          <Button
            onClick={() => {
              close();
              void start({ title: "Nova publicação", targets: [] });
            }}
          >
            Em branco
          </Button>
        </div>
      )}
    </Popover>
  );
}

function PublicationRow({ p }: { p: Publication }) {
  const { done, total } = progress(p);
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate({ module: "publisher", item: p.id })}
        className="flex w-full items-center gap-4 rounded-md border border-line bg-raised px-4 py-3 text-left hover:border-line-hover max-md:flex-wrap max-md:gap-2"
      >
        <span className="min-w-0 flex-1 max-md:basis-full">
          <span className="block truncate font-medium">{p.title}</span>
          <span className="text-xs text-ink-faint">{fmt.relative(p.updatedAt)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-3">
          {p.targets.map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1.5 text-xs" title={`${PLATFORM_LABEL[t.platform]}: ${TARGET_STATUS_LABEL[t.status]}`}>
              <span className={cn("size-2 rounded-full", STATUS_DOT[t.status])} aria-hidden />
              <span className={t.status === "skipped" ? "text-ink-faint line-through" : "text-ink-muted"}>{PLATFORM_LABEL[t.platform]}</span>
              <span className="sr-only">: {TARGET_STATUS_LABEL[t.status]}</span>
            </span>
          ))}
        </span>
        {total > 0 && (
          <span className="flex w-24 items-center gap-2" aria-label={`${done} de ${total} publicados`}>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full bg-ok" style={{ width: `${(done / total) * 100}%` }} />
            </span>
            <span className="tabular-nums text-xs text-ink-muted">
              {done}/{total}
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

function PublicationList() {
  const session = useSession();
  const list = useQuery({ queryKey: [...qk.publisher, "list"], queryFn: () => listPublications(session) });
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Publisher" meta={list.data ? fmt.count(list.data.length, "publicação", "publicações") : undefined}>
        <Button icon={<Clapperboard size={14} />} onClick={() => openDialog("quick-create")}>
          Criação rápida
        </Button>
        <NewPublicationButton />
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[880px] px-8 py-8 max-md:px-4">
          <HandOffNote />
          {list.data && list.data.length === 0 ? (
            <div className="mx-auto max-w-[460px] py-16 text-center">
              <Send size={28} className="mx-auto text-tally" aria-hidden />
              <h2 className="mt-3 text-base font-semibold">Prepare uma vez, publique em cada rede</h2>
              <p className="mt-1 text-sm text-ink-muted">Texto, data e conferência separados para YouTube, TikTok e Instagram.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button icon={<Clapperboard size={14} />} onClick={() => openDialog("quick-create")}>
                  Criação rápida
                </Button>
                <NewPublicationButton />
              </div>
            </div>
          ) : (
            <ul className="mt-6 grid gap-2">
              {list.data?.map((p) => (
                <PublicationRow key={p.id} p={p} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function HandOffNote() {
  if (!DIRECT_SEND) return <ComingSoonNote />;
  return (
    <p className="flex items-start gap-2 rounded-md bg-tally-soft px-3 py-2 text-[13px] text-ink-muted">
      <ExternalLink size={14} className="mt-0.5 shrink-0 text-tally" aria-hidden />
      <span>O IMUNIXX prepara e confere; o envio acontece no app oficial de cada rede. Nada é publicado em seu nome.</span>
    </p>
  );
}

const STRENGTHS = [
  { module: "preflight", label: "Creator Preflight", icon: ScanSearch },
  { module: "suggestions", label: "Ideias sem fim", icon: InfinityIcon },
  { module: "ideavault", label: "IdeaVault", icon: Lightbulb },
] as const;

/** While direct sending is paused: what is coming, what works now, and the app's best tools. */
function ComingSoonNote() {
  return (
    <div className="grid gap-2 rounded-md bg-tally-soft px-3 py-2.5 text-[13px]">
      <p>
        <span className="font-medium">Em breve:</span> envie seu vídeo para várias plataformas com 1 clique.
      </p>
      <p className="text-ink-muted">Por enquanto, copie o título, a descrição e as hashtags com 1 clique e cole no app de cada rede.</p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
        <span>O melhor do IMUNIXX:</span>
        {STRENGTHS.map(({ module, label, icon: Icon }) => (
          <button key={module} type="button" onClick={() => navigate({ module })} className="inline-flex items-center gap-1 text-ink underline-offset-2 hover:underline">
            <Icon size={13} className="text-tally" aria-hidden />
            {label}
          </button>
        ))}
      </p>
    </div>
  );
}

/** One button per piece of text; each copies only its own piece. */
function CopyButtons({ p, t }: { p: Publication; t: Target }) {
  const parts = copyParts(p, t);
  const items = [
    { key: "title", label: "Copiar título", done: "Título copiado", text: parts.title },
    { key: "description", label: t.platform === "youtube" ? "Copiar descrição" : "Copiar legenda", done: t.platform === "youtube" ? "Descrição copiada" : "Legenda copiada", text: parts.description },
    { key: "hashtags", label: "Copiar hashtags", done: "Hashtags copiadas", text: parts.hashtags },
  ];
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.ok(`${done}. Cole no app da rede.`);
    } catch {
      toast.error("Não deu para copiar. Selecione o texto e copie à mão.");
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((i) => (
        <Button key={i.key} size="sm" variant="secondary" icon={<Copy size={13} />} disabled={!i.text} onClick={() => void copy(i.text, i.done)}>
          {i.label}
        </Button>
      ))}
    </div>
  );
}

/** Characters used against the platform's limit, as a thin meter. */
function TextMeter({ platform, text }: { platform: Platform; text: string }) {
  const n = charCount(text);
  const max = platform === "instagram" ? LIMITS.instagram.captionMax : platform === "tiktok" ? LIMITS.tiktok.captionMax : 5000;
  const tags = hashtags(text).length;
  const over = n > max;
  return (
    <div className="flex items-center gap-3 text-xs text-ink-faint">
      <span className="h-1 w-20 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className={cn("block h-full rounded-full", over ? "bg-danger" : "bg-ink-muted")} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
      </span>
      <span className={cn("tabular-nums", over && "text-danger")}>
        {n}/{max}
      </span>
      {tags > 0 && <span className="tabular-nums">{fmt.count(tags, "hashtag", "hashtags")}</span>}
    </div>
  );
}

/** TikTok's own upload page, opened in the person's browser (no API, no review). */
const TIKTOK_UPLOAD_URL = "https://www.tiktok.com/upload";

/**
 * "Enviar para o TikTok". Computer: the caption is copied, the video is shown
 * in its folder and TikTok's upload page opens in the browser, where the person
 * drops the file and posts. A TikTok test account connected in Settings (the
 * app is in TikTok's sandbox) can also send the video as a draft through the
 * Content Posting API. Phone: the video is handed to the TikTok app.
 */
function TikTokSend({ p, t, blocked, onSent }: { p: Publication; t: Target; blocked: string | null; onSent: () => Promise<void> }) {
  const invalidate = useInvalidate();
  const account = useQuery({ queryKey: qk.tiktok, queryFn: tiktok.status, staleTime: 60_000, enabled: tiktokApi });
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const file = p.filePath;
  const size = useQuery({
    queryKey: [...qk.publisher, "file", file],
    queryFn: () => native.fileInfo(file!),
    enabled: open && fileIsHere(file),
  });

  if (!isDesktop || !fileIsHere(file)) return null;

  const copyCaption = async () => {
    const text = captionFor(p, t);
    try {
      if (text.trim()) await navigator.clipboard.writeText(text);
      return !!text.trim();
    } catch {
      return false;
    }
  };

  if (isAndroidApp) {
    return (
      <div>
        <Button
          size="sm"
          icon={<Upload size={13} />}
          onClick={async () => {
            if (blocked) return toast.error(blocked);
            try {
              const copied = await copyCaption();
              await native.share(file, "tiktok");
              await onSent();
              toast.ok(copied ? "Legenda copiada. Cole no TikTok e publique por lá." : "Termine e publique no app do TikTok.");
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
        >
          Enviar para o TikTok
        </Button>
      </div>
    );
  }

  const viaBrowser = async () => {
    if (blocked) return toast.error(blocked);
    try {
      const copied = await copyCaption();
      await native.revealInFolder(file);
      openExternal(TIKTOK_UPLOAD_URL);
      await onSent();
      setOpen(false);
      toast.ok(`Arraste o vídeo da pasta aberta para a página do TikTok e publique por lá.${copied ? " A legenda foi copiada." : ""}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const a = account.data;
  const direct = !!(a?.available && a.connected && a.canUpload);
  const send = async () => {
    if (blocked) return toast.error(blocked);
    const stop = await tiktok.onProgress(setProgress);
    setProgress({ sent: 0, total: 1, stage: "sending" });
    try {
      const result = await tiktok.upload(file);
      const copied = await copyCaption();
      await onSent();
      setOpen(false);
      const where =
        result.state === "processing" ? "O TikTok ainda está processando o vídeo; ele aparece na caixa de entrada em instantes." : "O vídeo está na caixa de entrada do TikTok.";
      toast.ok(`${where} Abra o app do TikTok para terminar e publicar.${copied ? " A legenda foi copiada." : ""}`);
    } catch (e) {
      toast.error(errorMessage(e));
      await invalidate("tiktok");
    } finally {
      stop();
      setProgress(null);
    }
  };
  const pct = progress ? Math.floor((progress.sent / Math.max(1, progress.total)) * 100) : 0;

  if (!direct) {
    return (
      <div>
        <Button size="sm" icon={<Upload size={13} />} onClick={() => void viaBrowser()}>
          Enviar para o TikTok
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      {!open ? (
        <div>
          <Button size="sm" icon={<Upload size={13} />} onClick={() => (blocked ? toast.error(blocked) : setOpen(true))}>
            Enviar para o TikTok
          </Button>
        </div>
      ) : (
        <div className="grid gap-2 rounded-md border border-line p-3 text-[13px]">
          <p className="text-ink-muted">
            <span className="font-medium text-ink">Rascunho em {a.displayName || "sua conta"}:</span> {fileName(file)}
            {size.data?.exists ? ` (${fmt.bytes(size.data.sizeBytes)})` : ""}. A legenda é copiada para você colar no app.
          </p>
          {progress ? (
            <div className="flex items-center gap-2" aria-live="polite">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <span className="block h-full rounded-full bg-tt transition-[width]" style={{ width: `${progress.stage === "processing" ? 100 : pct}%` }} />
              </span>
              <span className="text-xs tabular-nums text-ink-muted">{progress.stage === "processing" ? "TikTok processando…" : `${pct}%`}</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={<Upload size={13} />} onClick={() => void send()}>
                Enviar rascunho
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void viaBrowser()}>
                Pelo navegador
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TargetCard({ p, t, run }: { p: Publication; t: Target; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const tz = t.scheduledTz ?? session.tz();
  const title = useAutosave(`${t.id}-title`, t.title, async (v) => {
    await updateTarget(session, p.id, t.id, { title: v });
    await invalidate("publisher");
  });
  const own = t.caption !== null;
  const caption = useAutosave(`${t.id}-caption-${own}`, t.caption ?? "", async (v) => {
    await updateTarget(session, p.id, t.id, { caption: v });
    await invalidate("publisher");
  });
  const [url, setUrl] = useState("");
  const issues = checkTarget(p, t);
  const errors = issues.filter((i) => i.level === "error");
  const date = t.scheduledAt != null ? zonedDate(t.scheduledAt, tz) : null;
  const minutes = t.scheduledAt != null ? zonedMinutes(t.scheduledAt, tz) : null;
  const done = t.status === "published" || t.status === "skipped";

  const finish = async () => {
    const text = captionFor(p, t);
    const copy = t.platform === "youtube" ? `${t.title}\n\n${text}` : text;
    try {
      if (copy.trim()) await navigator.clipboard.writeText(copy);
    } catch {
      // Clipboard can be refused; the text stays visible on the card.
    }
    openExternal(UPLOAD_URL[t.platform]);
    if (canPickFiles && !isAndroidApp && fileIsHere(p.filePath)) void native.revealInFolder(p.filePath).catch(() => {});
    await run(() => setTargetStatus(session, p.id, t.id, "requires_user_action"), copy.trim() ? "Texto copiado. Cole no app oficial." : undefined);
  };

  const markPublished = async () => {
    await run(async () => {
      await setTargetStatus(session, p.id, t.id, "published", { url });
      setUrl("");
    });
    if (p.contentItemId) {
      toast.ok(`${PLATFORM_LABEL[t.platform]} marcado como publicado`, {
        label: "Mover conteúdo para Publicado",
        run: () => void run(() => moveContent(session, p.contentItemId!, { stage: "published" }), "Conteúdo em Publicado"),
      });
    }
  };

  return (
    <li className="overflow-hidden rounded-md border border-line bg-raised">
      <div className="flex">
        <span className={cn("w-1 shrink-0", PLATFORM_BAR[t.platform])} aria-hidden />
        <div className="grid min-w-0 flex-1 gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{PLATFORM_LABEL[t.platform]}</h3>
            <select
              aria-label={`Formato no ${PLATFORM_LABEL[t.platform]}`}
              value={t.format}
              disabled={done}
              onChange={(e) => void run(() => updateTarget(session, p.id, t.id, { format: e.target.value }))}
              className={cn(inputClass.replace("w-full", ""), "w-[130px]")}
            >
              {PLATFORM_FORMATS[t.platform].map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <span className="ml-auto">
              <StatusChip status={t.status} />
            </span>
            <IconButton label={`Tirar ${PLATFORM_LABEL[t.platform]} desta publicação`} onClick={() => void run(() => removeTarget(session, p.id, t.id))}>
              <X size={14} />
            </IconButton>
          </div>

          {t.status === "published" ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <Check size={15} className="text-ok" aria-hidden />
              Publicado {t.publishedAt ? fmt.dateTime(t.publishedAt) : ""}
              {t.publishedUrl && (
                <button type="button" className="text-ink-muted underline" onClick={() => openExternal(t.publishedUrl)}>
                  abrir
                </button>
              )}
              <Button size="sm" variant="ghost" icon={<Undo2 size={13} />} onClick={() => void run(() => setTargetStatus(session, p.id, t.id, "draft"))}>
                Desfazer
              </Button>
            </p>
          ) : t.status === "skipped" ? (
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              Fora desta publicação.
              <Button size="sm" variant="ghost" icon={<Undo2 size={13} />} onClick={() => void run(() => setTargetStatus(session, p.id, t.id, "draft"))}>
                Voltar
              </Button>
            </p>
          ) : (
            <>
              {t.platform === "youtube" && (
                <label className="grid gap-1">
                  <span className="text-xs text-ink-muted">Título no YouTube</span>
                  <input
                    className={inputClass}
                    value={title.value}
                    onChange={(e) => title.onChange(e.target.value)}
                    onBlur={() => void title.flush().catch((e) => toast.error(errorMessage(e)))}
                  />
                  <span className={cn("text-xs tabular-nums", charCount(title.value) > LIMITS.youtube.titleMax ? "text-danger" : "text-ink-faint")}>
                    {charCount(title.value)}/{LIMITS.youtube.titleMax}
                  </span>
                </label>
              )}

              <div className="grid gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ink-muted">{t.platform === "youtube" ? "Descrição" : "Legenda"}</span>
                  <button
                    type="button"
                    className="ml-auto text-xs text-ink-muted underline"
                    onClick={() => void run(() => updateTarget(session, p.id, t.id, { caption: own ? null : p.caption }))}
                  >
                    {own ? "Usar o texto principal" : "Texto próprio para esta rede"}
                  </button>
                </div>
                {own ? (
                  <AutoTextarea
                    className={inputClass}
                    value={caption.value}
                    onChange={(e) => caption.onChange(e.target.value)}
                    onBlur={() => void caption.flush().catch((e) => toast.error(errorMessage(e)))}
                    minRows={3}
                  />
                ) : (
                  <p className="line-clamp-2 text-sm text-ink-faint">{p.caption || "O texto principal está vazio."}</p>
                )}
                <TextMeter platform={t.platform} text={own ? caption.value : p.caption} />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-xs text-ink-muted">Quando</span>
                <DateField
                  label={`Data no ${PLATFORM_LABEL[t.platform]}`}
                  value={date}
                  placeholder="Sem data"
                  onCommit={(d) =>
                    void run(() => updateTarget(session, p.id, t.id, { scheduledAt: d ? wallTimeToUtc(d, minutes ?? 18 * 60, tz) : null }))
                  }
                />
                {date && (
                  <TimeField
                    label={`Hora no ${PLATFORM_LABEL[t.platform]}`}
                    value={minutes}
                    onCommit={(m) => void run(() => updateTarget(session, p.id, t.id, { scheduledAt: wallTimeToUtc(date, m ?? 18 * 60, tz) }))}
                  />
                )}
              </div>

              {issues.length > 0 && (
                <ul className="grid gap-1 text-[13px]">
                  {issues.map((i) => (
                    <li key={i.text} className={cn("flex items-start gap-1.5", i.level === "error" ? "text-danger" : "text-ink-muted")}>
                      <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
                      {i.text}
                    </li>
                  ))}
                </ul>
              )}

              {DIRECT_SEND && t.platform === "tiktok" && (
                <TikTokSend p={p} t={t} blocked={errors[0]?.text ?? null} onSent={() => run(() => setTargetStatus(session, p.id, t.id, "requires_user_action"))} />
              )}

              {!DIRECT_SEND && <CopyButtons p={p} t={t} />}

              <div className="flex flex-wrap items-center gap-2">
                {DIRECT_SEND && (
                <Button
                  variant={t.status === "requires_user_action" ? "secondary" : "primary"}
                  size="sm"
                  icon={<ExternalLink size={13} />}
                  onClick={() => {
                    if (errors.length) {
                      toast.error(errors[0]!.text);
                      return;
                    }
                    void finish();
                  }}
                >
                  {t.status === "requires_user_action" ? "Abrir de novo" : `Concluir no ${PLATFORM_LABEL[t.platform]}`}
                </Button>
                )}
                <Popover
                  width={300}
                  trigger={({ toggle }) => (
                    <Button variant={!DIRECT_SEND || t.status === "requires_user_action" ? "primary" : "secondary"} size="sm" icon={<Check size={13} />} onClick={toggle}>
                      Já publiquei
                    </Button>
                  )}
                >
                  {(close) => (
                    <form
                      className="grid gap-2 p-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        close();
                        void markPublished();
                      }}
                    >
                      <label className="grid gap-1 text-sm">
                        <span className="text-xs text-ink-muted">Link da publicação (opcional)</span>
                        <input data-autofocus className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
                      </label>
                      <Button type="submit" variant="primary" size="sm">
                        Marcar como publicado
                      </Button>
                    </form>
                  )}
                </Popover>
                <Button size="sm" variant="ghost" icon={<SkipForward size={13} />} onClick={() => void run(() => setTargetStatus(session, p.id, t.id, "skipped"))}>
                  Pular
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function Detail({ id }: { id: string }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: [...qk.publisher, "one", id], queryFn: () => getPublication(session, id) });
  const p = q.data;
  const title = useAutosave(p ? id : "", p?.title ?? "", async (v) => {
    if (!v.trim()) return;
    await updatePublication(session, id, { title: v });
    await invalidate("publisher");
  });
  const caption = useAutosave(p ? `${id}-caption` : "", p?.caption ?? "", async (v) => {
    await updatePublication(session, id, { caption: v });
    await invalidate("publisher");
  });

  if (q.isSuccess && !p) {
    return (
      <div className="p-8 text-sm text-ink-muted">
        Esta publicação não existe mais.{" "}
        <button type="button" className="underline" onClick={() => navigate({ module: "publisher" })}>
          Voltar
        </button>
      </div>
    );
  }
  if (!p) return null;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("publisher");
      if (ok) toast.ok(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const missing = PLATFORMS.filter((pl) => !p.targets.some((t) => t.platform === pl));
  const { done, total } = progress(p);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <IconButton label="Voltar para as publicações" onClick={() => navigate({ module: "publisher" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <input
          value={title.value}
          onChange={(e) => title.onChange(e.target.value)}
          onBlur={() => void title.flush().catch(() => {})}
          aria-label="Nome da publicação"
          className="condensed min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none"
        />
        {total > 0 && (
          <span className="text-xs tabular-nums text-ink-muted max-md:hidden">
            {done}/{total} publicados
          </span>
        )}
        <Popover
          align="end"
          trigger={({ toggle }) => (
            <IconButton label="Mais ações" onClick={toggle}>
              <MoreHorizontal size={15} />
            </IconButton>
          )}
        >
          {(close) => (
            <div className="p-1">
              <MenuItem
                icon={<Trash2 size={14} />}
                onSelect={async () => {
                  close();
                  try {
                    const at = await removePublication(session, id);
                    await invalidate("publisher");
                    navigate({ module: "publisher" });
                    toast.ok("Publicação removida", {
                      label: "Desfazer",
                      run: () => void run(() => restorePublication(session, id, at)),
                    });
                  } catch (e) {
                    toast.error(errorMessage(e));
                  }
                }}
              >
                Remover publicação
              </MenuItem>
            </div>
          )}
        </Popover>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1080px] grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-8 px-8 py-6 max-lg:grid-cols-1 max-md:px-4">
          <section className="grid content-start gap-4">
            <label className="grid gap-1">
              <span className="text-xs text-ink-muted">Texto principal (legenda ou descrição)</span>
              <AutoTextarea
                className={inputClass}
                value={caption.value}
                onChange={(e) => caption.onChange(e.target.value)}
                onBlur={() => void caption.flush().catch((e) => toast.error(errorMessage(e)))}
                minRows={6}
                placeholder="Escreva uma vez; cada rede pode ter o seu."
              />
            </label>

            <div className="grid gap-1">
              <span className="text-xs text-ink-muted">O que vai junto</span>
              {p.carouselId && (
                <button
                  type="button"
                  onClick={() => navigate({ module: "carousel", item: p.carouselId! })}
                  className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-left text-sm hover:border-line-hover"
                >
                  <GalleryHorizontal size={15} className="text-tally" aria-hidden />
                  <span className="truncate">Carrossel: {p.carouselTitle}</span>
                </button>
              )}
              {p.filePath ? (
                <div className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm">
                  <FileVideo size={15} className="shrink-0 text-ink-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={p.filePath}>
                    {fileName(p.filePath)}
                  </span>
                  {!fileIsHere(p.filePath) && canPickFiles && (
                    <span className="shrink-0 text-xs text-ink-faint">{isAndroidApp ? "no computador" : "no celular"}</span>
                  )}
                  {canPickFiles && fileIsHere(p.filePath) && (
                    <IconButton
                      label={isAndroidApp ? "Abrir o arquivo" : "Mostrar na pasta"}
                      onClick={() => void native.revealInFolder(p.filePath!).catch((e) => toast.error(errorMessage(e)))}
                    >
                      <FolderOpen size={14} />
                    </IconButton>
                  )}
                  {DIRECT_SEND && isAndroidApp && fileIsHere(p.filePath) && (
                    <IconButton label="Compartilhar com outro app" onClick={() => void native.share(p.filePath!, "any").catch((e) => toast.error(errorMessage(e)))}>
                      <Share2 size={14} />
                    </IconButton>
                  )}
                  <IconButton label="Tirar o arquivo" onClick={() => void run(() => updatePublication(session, id, { filePath: null }))}>
                    <X size={14} />
                  </IconButton>
                </div>
              ) : canPickFiles ? (
                <Button
                  icon={<FileVideo size={14} />}
                  onClick={async () => {
                    try {
                      const path = await native.pickAnyFile();
                      if (path) await run(() => updatePublication(session, id, { filePath: path }));
                    } catch (e) {
                      toast.error(errorMessage(e));
                    }
                  }}
                >
                  Escolher o vídeo ou a imagem
                </Button>
              ) : (
                <p className="text-sm text-ink-faint">Escolher arquivos funciona no aplicativo instalado (Windows e Android).</p>
              )}
              {p.contentItemId && (
                <button
                  type="button"
                  onClick={() => navigate({ module: "production", item: p.contentItemId! })}
                  className="mt-1 text-left text-xs text-ink-muted underline"
                >
                  Conteúdo: {p.contentTitle}
                </button>
              )}
            </div>

            <div className={cn(DIRECT_SEND && "max-lg:hidden")}>
              <HandOffNote />
            </div>
          </section>

          <section className="grid content-start gap-3">
            {p.targets.length === 0 && <p className="text-sm text-ink-muted">Escolha onde publicar.</p>}
            <ul className="grid gap-3">
              {p.targets.map((t) => (
                <TargetCard key={t.id} p={p} t={t} run={run} />
              ))}
            </ul>
            {missing.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {missing.map((pl) => (
                  <Button key={pl} size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => void run(() => addTarget(session, id, pl))}>
                    {PLATFORM_LABEL[pl]}
                  </Button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export function Publisher() {
  const route = useRoute();
  return route.item ? <Detail id={route.item} /> : <PublicationList />;
}
