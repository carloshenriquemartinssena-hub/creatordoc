import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  GalleryHorizontal,
  ImagePlus,
  MoreHorizontal,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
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
import { fileNameOf } from "@/lib/files";
import { fmt } from "@/lib/time";
import { isAndroidApp, isDesktop, native } from "@/services/native";
import { listBoard } from "@/services/repos/content";
import {
  addSlide,
  checkCarousel,
  createCarousel,
  duplicateCarousel,
  duplicateSlide,
  getCarousel,
  LAYOUT_LABEL,
  LAYOUTS,
  listCarousels,
  moveSlide,
  RATIO_SIZE,
  RATIOS,
  removeCarousel,
  removeSlide,
  restoreCarousel,
  restoreSlide,
  THEME_PRESETS,
  updateCarousel,
  updateSlide,
  type Carousel,
  type CarouselDetail,
  type CarouselPlatform,
  type Slide,
  type Theme,
} from "@/services/repos/carousels";
import { createPublication } from "@/services/repos/publisher";
import { paintPreview, slidePng, type DrawInput } from "./render";

/** Images come from the person's own files, which the app (computer or phone) reads where they are. */
const canUseImages = isDesktop;

type LoadedImage = HTMLImageElement;

function useSlideImage(path: string | null): LoadedImage | null {
  const q = useQuery({
    queryKey: ["carousel-image", path],
    enabled: canUseImages && !!path,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const url = await native.readImageDataUrl(path!);
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    },
  });
  return q.data ?? null;
}

function SlideCanvas({ input, width, className }: { input: Omit<DrawInput, "image">; width: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const image = useSlideImage(input.slide.imagePath);
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    void document.fonts?.ready.then(() => setFontsReady(true));
  }, []);
  useEffect(() => {
    if (ref.current) paintPreview(ref.current, { ...input, image }, width);
  }, [input, image, width, fontsReady]);
  return <canvas ref={ref} className={cn("block rounded-[6px] shadow-float", className)} aria-hidden />;
}

function NewCarouselButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<CarouselPlatform>("instagram");
  return (
    <Popover
      width={300}
      align="end"
      trigger={({ toggle }) => (
        <Button variant={variant} icon={<Plus size={14} />} onClick={toggle}>
          Novo carrossel
        </Button>
      )}
    >
      {(close) => (
        <form
          className="space-y-2 p-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const id = await createCarousel(session, { title, platform, ratio: platform === "tiktok" ? "9:16" : "4:5" });
              await invalidate("carousels");
              close();
              setTitle("");
              navigate({ module: "carousel", item: id });
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          <input data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: 5 erros do pão caseiro" aria-label="Nome do carrossel" className={inputClass} />
          <div role="radiogroup" aria-label="Plataforma" className="flex gap-1">
            {(["instagram", "tiktok"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={platform === p}
                onClick={() => setPlatform(p)}
                className={cn("h-[28px] flex-1 rounded-ctl border text-xs", platform === p ? "border-tally text-ink" : "border-line text-ink-muted")}
              >
                {p === "instagram" ? "Instagram" : "TikTok"}
              </button>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">
            Criar
          </Button>
        </form>
      )}
    </Popover>
  );
}

function CarouselList() {
  const session = useSession();
  const list = useQuery({ queryKey: [...qk.carousels, "list"], queryFn: () => listCarousels(session) });
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Carousel Studio" meta={list.data ? fmt.count(list.data.length, "carrossel", "carrosséis") : undefined}>
        <NewCarouselButton />
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-8 py-8 max-md:px-4">
          {list.data && list.data.length === 0 ? (
            <div className="mx-auto max-w-[460px] py-16 text-center">
              <GalleryHorizontal size={28} className="mx-auto text-tally" aria-hidden />
              <h2 className="mt-3 text-base font-semibold">Monte um carrossel em minutos</h2>
              <p className="mt-1 text-sm text-ink-muted">Escreva cada slide, escolha as cores e exporte as imagens prontas para o Instagram ou o TikTok.</p>
              <div className="mt-5 flex justify-center">
                <NewCarouselButton />
              </div>
            </div>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5">
              {list.data?.map((k) => (
                <CarouselCard key={k.id} k={k} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function CarouselCard({ k }: { k: Carousel }) {
  const session = useSession();
  const detail = useQuery({ queryKey: [...qk.carousels, "one", k.id], queryFn: () => getCarousel(session, k.id) });
  const first = detail.data?.slides[0];
  return (
    <li>
      <button type="button" onClick={() => navigate({ module: "carousel", item: k.id })} className="group w-full text-left">
        <div className="grid aspect-[4/5] place-items-center overflow-hidden rounded-panel border border-line bg-lane p-3 transition-colors group-hover:border-line-hover">
          {first && <SlideCanvas input={{ slide: first, theme: k.theme, ratio: k.ratio, index: 0, total: k.slideCount }} width={k.ratio === "9:16" ? 120 : 170} />}
        </div>
        <div className="mt-2 truncate text-sm font-medium">{k.title}</div>
        <div className="text-xs text-ink-faint">
          {k.platform === "instagram" ? "Instagram" : "TikTok"} · {fmt.count(k.slideCount, "slide", "slides")} · {fmt.relative(k.updatedAt)}
        </div>
      </button>
    </li>
  );
}

function Swatch({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-ink-muted">
      {label}
      <span className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-ink-faint">{value}</span>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded-ctl border border-line bg-transparent" />
      </span>
    </label>
  );
}

function SlideFields({ k, slide, index }: { k: CarouselDetail; slide: Slide; index: number }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const save = async (patch: Parameters<typeof updateSlide>[3]) => {
    try {
      await updateSlide(session, k.id, slide.id, patch);
      await invalidate("carousels");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const heading = useAutosave(slide.id, slide.heading, (v) => save({ heading: v }), 400);
  const body = useAutosave(slide.id, slide.body, (v) => save({ body: v }), 400);

  async function pickImage() {
    try {
      const path = await native.pickImage();
      if (path) await save({ imagePath: path, layout: "image" });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 text-xs text-ink-muted">Tipo do slide {index + 1}</div>
        <div role="radiogroup" aria-label="Tipo do slide" className="flex flex-wrap gap-1">
          {LAYOUTS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={slide.layout === l}
              onClick={() => void save({ layout: l })}
              className={cn("h-[26px] rounded-ctl border px-2 text-xs", slide.layout === l ? "border-tally bg-tally-soft text-ink" : "border-line text-ink-muted hover:text-ink")}
            >
              {LAYOUT_LABEL[l]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="mb-1.5 block text-xs text-ink-muted" htmlFor={`h-${slide.id}`}>
          Título
        </label>
        <AutoTextarea
          id={`h-${slide.id}`}
          minRows={1}
          value={heading.value}
          onChange={(e) => heading.onChange(e.target.value)}
          onBlur={() => void heading.flush().catch(() => {})}
          placeholder={slide.layout === "cover" ? "A frase que faz parar de rolar" : "Título do slide"}
          className="rounded-ctl border border-line-strong px-2.5 py-1.5 focus:border-tally/70"
        />
      </div>
      <div>
        <label className="mb-1.5 block text-xs text-ink-muted" htmlFor={`b-${slide.id}`}>
          {slide.layout === "list" ? "Itens (um por linha)" : "Texto"}
        </label>
        <AutoTextarea
          id={`b-${slide.id}`}
          minRows={3}
          value={body.value}
          onChange={(e) => body.onChange(e.target.value)}
          onBlur={() => void body.flush().catch(() => {})}
          placeholder={slide.layout === "list" ? "Primeiro item\nSegundo item\nTerceiro item" : "Explique em poucas linhas"}
          className="rounded-ctl border border-line-strong px-2.5 py-1.5 focus:border-tally/70"
        />
      </div>
      {slide.layout === "image" && (
        <div>
          <div className="mb-1.5 text-xs text-ink-muted">Imagem</div>
          {canUseImages ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon={<ImagePlus size={13} />} onClick={() => void pickImage()}>
                {slide.imagePath ? "Trocar imagem" : "Escolher imagem"}
              </Button>
              {slide.imagePath && (
                <>
                  <span className="min-w-0 flex-1 truncate text-xs text-ink-faint" title={slide.imagePath}>
                    {fileNameOf(slide.imagePath)}
                  </span>
                  <IconButton label="Tirar imagem" onClick={() => void save({ imagePath: null })}>
                    <X size={13} />
                  </IconButton>
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-faint">Imagens dos seus arquivos entram pelo aplicativo para computador.</p>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-ink-muted">Fundo deste slide</span>
        <span className="flex items-center gap-2">
          {slide.background && (
            <button type="button" className="text-xs text-ink-faint hover:text-ink" onClick={() => void save({ background: null })}>
              Usar o do tema
            </button>
          )}
          <input
            type="color"
            aria-label="Cor de fundo deste slide"
            value={slide.background ?? k.theme.background}
            onChange={(e) => void save({ background: e.target.value })}
            className="size-7 cursor-pointer rounded-ctl border border-line bg-transparent"
          />
        </span>
      </div>
    </div>
  );
}

function ThemeFields({ k }: { k: CarouselDetail }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const set = async (theme: Partial<Theme>) => {
    try {
      await updateCarousel(session, k.id, { theme });
      await invalidate("carousels");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const signature = useAutosave(k.id, k.theme.signature, (v) => set({ signature: v }), 500);
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2" aria-label="Temas prontos">
        {THEME_PRESETS.map((p) => (
          <li key={p.id}>
          <button
            type="button"
            onClick={() => void set(p.theme)}
            className="flex items-center gap-1.5 rounded-ctl border border-line px-2 py-1 text-xs text-ink-muted hover:border-line-hover hover:text-ink"
          >
            <span className="flex overflow-hidden rounded-[3px]" aria-hidden>
              <span className="size-3.5" style={{ background: p.theme.background }} />
              <span className="size-3.5" style={{ background: p.theme.accent }} />
            </span>
            {p.name}
          </button>
          </li>
        ))}
      </ul>
      <Swatch label="Fundo" value={k.theme.background} onChange={(v) => void set({ background: v })} />
      <Swatch label="Texto" value={k.theme.text} onChange={(v) => void set({ text: v })} />
      <Swatch label="Destaque" value={k.theme.accent} onChange={(v) => void set({ accent: v })} />
      <div className="flex items-center justify-between text-xs text-ink-muted">
        Fonte
        <span className="flex gap-1">
          {(["sans", "serif"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={k.theme.font === f}
              onClick={() => void set({ font: f })}
              className={cn("h-[26px] rounded-ctl border px-2", k.theme.font === f ? "border-tally text-ink" : "border-line")}
              style={{ fontFamily: f === "serif" ? "Georgia, serif" : undefined }}
            >
              {f === "sans" ? "Moderna" : "Clássica"}
            </button>
          ))}
        </span>
      </div>
      <div className="flex items-center justify-between text-xs text-ink-muted">
        Alinhamento
        <span className="flex gap-1">
          {(["left", "center"] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={k.theme.align === a}
              onClick={() => void set({ align: a })}
              className={cn("h-[26px] rounded-ctl border px-2", k.theme.align === a ? "border-tally text-ink" : "border-line")}
            >
              {a === "left" ? "À esquerda" : "Centro"}
            </button>
          ))}
        </span>
      </div>
      <label className="flex items-center justify-between text-xs text-ink-muted">
        Numerar os slides (2/7)
        <input type="checkbox" checked={k.theme.numbers} onChange={(e) => void set({ numbers: e.target.checked })} className="size-4 accent-[var(--color-tally)]" />
      </label>
      <label className="block text-xs text-ink-muted">
        Assinatura no rodapé
        <input
          value={signature.value}
          onChange={(e) => signature.onChange(e.target.value)}
          onBlur={() => void signature.flush().catch(() => {})}
          placeholder="@seucanal"
          maxLength={60}
          className={cn(inputClass, "mt-1.5")}
        />
      </label>
    </div>
  );
}

function bytesToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The slide's image, or none when it cannot be read here (moved, or kept on the other device). */
async function loadImage(path: string | null): Promise<LoadedImage | null> {
  if (!path || !canUseImages) return null;
  try {
    const img = new Image();
    img.src = await native.readImageDataUrl(path);
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

/** Every slide as a PNG: a new folder on the computer, the gallery (album IMUNIXX) on a phone, downloads in the browser. */
async function exportCarousel(k: CarouselDetail): Promise<string | null> {
  await document.fonts?.ready;
  const safe = k.title.replace(/[\\/:*?"<>|]/g, "").trim() || "carrossel";
  const files: { name: string; blob: Blob }[] = [];
  for (const [i, slide] of k.slides.entries()) {
    const image = await loadImage(slide.imagePath);
    const blob = await slidePng({ slide, theme: k.theme, ratio: k.ratio, index: i, total: k.slides.length, image });
    files.push({ name: `${String(i + 1).padStart(2, "0")}-${safe}.png`, blob });
  }
  if (isDesktop) {
    const dir = isAndroidApp ? null : await native.pickFolder();
    if (!isAndroidApp && !dir) return null;
    const payload = await Promise.all(files.map(async (f) => ({ name: f.name, data: bytesToBase64(await f.blob.arrayBuffer()) })));
    return native.exportImages(dir, safe, payload);
  }
  for (const f of files) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f.blob);
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
    const url = a.href;
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return "Downloads";
}

function Editor({ id }: { id: string }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: [...qk.carousels, "one", id], queryFn: () => getCarousel(session, id) });
  const contents = useQuery({ queryKey: [...qk.content, "board"], queryFn: () => listBoard(session) });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const k = q.data;
  const title = useAutosave(k ? id : "", k?.title ?? "", async (v) => {
    if (!v.trim()) return;
    await updateCarousel(session, id, { title: v });
    await invalidate("carousels");
  });

  const index = k ? Math.max(0, k.slides.findIndex((s) => s.id === selectedId)) : 0;
  const slide = k?.slides[index];
  const issues = useMemo(() => (k ? checkCarousel(k) : []), [k]);
  const errors = issues.filter((i) => i.level === "error");

  if (q.isSuccess && !k) {
    return (
      <div className="p-8 text-sm text-ink-muted">
        Este carrossel não existe mais.{" "}
        <button type="button" className="underline" onClick={() => navigate({ module: "carousel" })}>
          Voltar
        </button>
      </div>
    );
  }
  if (!k || !slide) return null;

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await invalidate("carousels");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const base = { theme: k.theme, ratio: k.ratio, total: k.slides.length };
  const { w, h } = RATIO_SIZE[k.ratio];
  const previewW = Math.round(Math.min(440, (560 * w) / h));

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4 max-md:flex-wrap max-md:h-auto max-md:py-2">
        <IconButton label="Voltar para os carrosséis" onClick={() => navigate({ module: "carousel" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <input
          value={title.value}
          onChange={(e) => title.onChange(e.target.value)}
          onBlur={() => void title.flush().catch(() => {})}
          aria-label="Nome do carrossel"
          className="condensed min-w-[120px] flex-1 bg-transparent text-[17px] font-semibold outline-none max-md:basis-[calc(100%-40px)]"
        />
        <select
          aria-label="Plataforma"
          value={k.platform}
          onChange={(e) => void run(() => updateCarousel(session, id, { platform: e.target.value as CarouselPlatform }))}
          className={cn(inputClass.replace("w-full", ""), "w-[120px] shrink-0")}
        >
          <option value="instagram">Instagram</option>
          <option value="tiktok">TikTok</option>
        </select>
        <select aria-label="Formato" value={k.ratio} onChange={(e) => void run(() => updateCarousel(session, id, { ratio: e.target.value as typeof k.ratio }))} className={cn(inputClass.replace("w-full", ""), "w-[150px] shrink-0")}>
          {RATIOS.map((r) => (
            <option key={r} value={r}>
              {RATIO_SIZE[r].label}
            </option>
          ))}
        </select>
        <Button
          variant="primary"
          icon={<Download size={14} />}
          disabled={exporting}
          onClick={async () => {
            if (errors.length) {
              toast.error(errors[0]!.text);
              return;
            }
            setExporting(true);
            try {
              const where = await exportCarousel(k);
              if (where) toast.ok(isDesktop ? `${fmt.count(k.slides.length, "imagem salva", "imagens salvas")} em ${where}` : "Imagens baixadas");
            } catch (e) {
              toast.error(errorMessage(e));
            } finally {
              setExporting(false);
            }
          }}
        >
          {exporting ? "Exportando…" : "Exportar imagens"}
        </Button>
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
                icon={<Send size={14} />}
                onSelect={() => {
                  close();
                  void run(async () => {
                    const pub = await createPublication(session, { carouselId: id });
                    await invalidate("publisher");
                    navigate({ module: "publisher", item: pub });
                  });
                }}
              >
                Preparar publicação
              </MenuItem>
              <MenuItem
                icon={<Copy size={14} />}
                onSelect={() => {
                  close();
                  void run(async () => navigate({ module: "carousel", item: await duplicateCarousel(session, id) }));
                }}
              >
                Duplicar carrossel
              </MenuItem>
              <MenuItem
                icon={<Trash2 size={14} />}
                onSelect={() => {
                  close();
                  void run(async () => {
                    const at = await removeCarousel(session, id);
                    navigate({ module: "carousel" });
                    toast.ok("Carrossel removido", {
                      label: "Desfazer",
                      run: async () => {
                        await restoreCarousel(session, id, at);
                        await invalidate("carousels");
                        navigate({ module: "carousel", item: id });
                      },
                    });
                  });
                }}
              >
                Remover carrossel
              </MenuItem>
            </div>
          )}
        </Popover>
      </div>

      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
        <div className="flex min-w-0 flex-1 flex-col lg:overflow-y-auto">
          <div className="flex flex-1 items-center justify-center bg-lane px-6 py-8">
            <SlideCanvas input={{ ...base, slide, index }} width={previewW} className="max-w-full" />
          </div>
          {/* Filmstrip: click to edit, arrows to reorder (keyboard too). */}
          <div className="border-t border-line px-4 py-3">
            <ol className="flex gap-3 overflow-x-auto pb-1" aria-label="Slides">
              {k.slides.map((s, i) => (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    aria-label={`Slide ${i + 1}: ${LAYOUT_LABEL[s.layout]}${s.heading ? `, ${s.heading}` : ""}`}
                    aria-current={i === index}
                    onClick={() => setSelectedId(s.id)}
                    className={cn("block rounded-[8px] p-1 outline-offset-2", i === index ? "ring-2 ring-tally" : "hover:bg-hover")}
                  >
                    <SlideCanvas input={{ ...base, slide: s, index: i }} width={k.ratio === "9:16" ? 54 : 76} className="shadow-none" />
                  </button>
                  <div className="mt-1 text-center text-[11px] text-ink-faint tabular">{i + 1}</div>
                </li>
              ))}
              <li className="shrink-0">
                <button
                  type="button"
                  onClick={() => void run(async () => setSelectedId(await addSlide(session, id, "text")))}
                  className="grid h-[100px] w-[84px] place-items-center rounded-[8px] border border-dashed border-line-strong text-ink-faint hover:border-line-hover hover:text-ink"
                  aria-label="Adicionar slide no fim"
                >
                  <Plus size={18} />
                </button>
              </li>
            </ol>
          </div>
        </div>

        <aside aria-label="Editar slide" className="w-[340px] shrink-0 overflow-y-auto border-l border-line px-5 py-5 max-lg:w-full max-lg:border-t max-lg:border-l-0">
          <div className="mb-4 flex items-center gap-1">
            <IconButton label="Mover para a esquerda" disabled={index === 0} onClick={() => void run(() => moveSlide(session, id, slide.id, index - 1))}>
              <ChevronLeft size={15} />
            </IconButton>
            <IconButton label="Mover para a direita" disabled={index === k.slides.length - 1} onClick={() => void run(() => moveSlide(session, id, slide.id, index + 1))}>
              <ChevronRight size={15} />
            </IconButton>
            <span className="mx-1 h-4 w-px bg-line" />
            <IconButton label="Adicionar slide depois deste" onClick={() => void run(async () => setSelectedId(await addSlide(session, id, "text", slide.id)))}>
              <Plus size={15} />
            </IconButton>
            <IconButton label="Duplicar slide" onClick={() => void run(async () => setSelectedId(await duplicateSlide(session, id, slide.id)))}>
              <Copy size={14} />
            </IconButton>
            <IconButton
              label="Excluir slide"
              className="ml-auto hover:text-danger"
              onClick={() =>
                void run(async () => {
                  const at = await removeSlide(session, id, slide.id);
                  setSelectedId(k.slides[index + 1]?.id ?? k.slides[index - 1]?.id ?? null);
                  toast.ok("Slide excluído", {
                    label: "Desfazer",
                    run: async () => {
                      await restoreSlide(session, id, slide.id, at);
                      await invalidate("carousels");
                      setSelectedId(slide.id);
                    },
                  });
                })
              }
            >
              <Trash2 size={14} />
            </IconButton>
          </div>

          <SlideFields k={k} slide={slide} index={index} />

          <h3 className="mt-7 mb-3 text-sm font-semibold">Visual do carrossel</h3>
          <ThemeFields k={k} />

          <h3 className="mt-7 mb-2 text-sm font-semibold">Conteúdo ligado</h3>
          <select
            aria-label="Conteúdo ligado"
            value={k.contentItemId ?? ""}
            onChange={(e) => void run(() => updateCarousel(session, id, { contentItemId: e.target.value || null }))}
            className={inputClass}
          >
            <option value="">Nenhum</option>
            {contents.data
              ?.filter((c) => c.status !== "cancelled")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>

          <h3 className="mt-7 mb-2 text-sm font-semibold">Antes de exportar</h3>
          {issues.length === 0 ? (
            <p className="text-xs text-ok">Tudo certo para exportar.</p>
          ) : (
            <ul className="space-y-1.5">
              {issues.map((i, n) => (
                <li key={n} className={cn("flex gap-2 text-xs", i.level === "error" ? "text-danger" : "text-ink-muted")}>
                  <AlertTriangle size={13} className="mt-px shrink-0" aria-hidden />
                  <span>
                    <span className="sr-only">{i.level === "error" ? "Impede: " : "Atenção: "}</span>
                    {i.slide ? (
                      <button type="button" className="text-left hover:underline" onClick={() => setSelectedId(k.slides[i.slide! - 1]!.id)}>
                        {i.text}
                      </button>
                    ) : (
                      i.text
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

export function CarouselStudio() {
  const route = useRoute();
  return route.item ? <Editor id={route.item} /> : <CarouselList />;
}
