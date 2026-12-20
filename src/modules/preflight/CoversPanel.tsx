import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { coverTarget } from "@/services/preflight/cover";
import { addCover, MAX_COVERS, removeCover, restoreCover, type Cover, type ReviewDetail } from "@/services/repos/preflight";
import { readCover } from "./coverFile";

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The cover at the sizes people actually see it, with the platform's crop marked. */
function Previews({ cover, vertical, gridCrop }: { cover: Cover; vertical: boolean; gridCrop: boolean }) {
  if (!vertical) {
    return (
      <div className="flex items-end gap-3">
        <figure>
          <img src={cover.preview} alt={`${cover.label} em tamanho de lista`} className="h-[94px] w-[168px] rounded-[4px] bg-black object-cover" />
          <figcaption className="mt-1 text-[11px] text-ink-faint">Sugestões (168 px)</figcaption>
        </figure>
        <figure>
          <img src={cover.preview} alt={`${cover.label} pequena`} className="h-[54px] w-[96px] rounded-[3px] bg-black object-cover" />
          <figcaption className="mt-1 text-[11px] text-ink-faint">Celular (96 px)</figcaption>
        </figure>
      </div>
    );
  }
  return (
    <div className="flex items-end gap-3">
      <figure>
        <div className="relative h-[160px] w-[90px] overflow-hidden rounded-[4px] bg-black">
          <img src={cover.preview} alt={`${cover.label} na vertical`} className="size-full object-cover" />
          {gridCrop && (
            <>
              {/* 3:4 grid crop of a 9:16 frame: the middle 66.7% of the height. */}
              <div className="absolute inset-x-0 top-0 h-[16.7%] bg-black/55" />
              <div className="absolute inset-x-0 bottom-0 h-[16.7%] bg-black/55" />
            </>
          )}
        </div>
        <figcaption className="mt-1 text-[11px] text-ink-faint">{gridCrop ? "Escurecido: some na grade 3:4" : "Tela cheia"}</figcaption>
      </figure>
      {gridCrop && (
        <figure>
          <div className="h-[80px] w-[60px] overflow-hidden rounded-[3px] bg-black">
            <img src={cover.preview} alt={`${cover.label} na grade do perfil`} className="size-full object-cover" />
          </div>
          <figcaption className="mt-1 text-[11px] text-ink-faint">Grade do perfil</figcaption>
        </figure>
      )}
    </div>
  );
}

export function CoversPanel({ review }: { review: ReviewDetail }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const target = coverTarget(review.platform, review.format);
  const vertical = target.ratio < 1;
  const gridCrop = review.platform === "instagram" && vertical;
  const analysed = new Set(review.run?.inputs.covers?.map((c) => c.id) ?? []);
  const changed = review.run != null && (review.covers.some((c) => !analysed.has(c.id)) || analysed.size !== review.covers.length);

  async function add(files: FileList | File[]) {
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        const cover = await readCover(file);
        await addCover(session, review.id, cover);
      }
      await invalidate("preflight");
    } catch (e) {
      toast.error(errorMessage(e));
      await invalidate("preflight");
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: Cover) {
    try {
      await removeCover(session, c.id);
      await invalidate("preflight");
      toast.ok(`${c.label} removida`, {
        label: "Desfazer",
        run: () => void restoreCover(session, c.id).then(() => invalidate("preflight")),
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <section
      aria-labelledby="pf-covers"
      className={cn("border-t border-line pt-5", over && "rounded-ctl outline outline-1 outline-tally/60")}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) void add(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center gap-2 max-md:flex-wrap">
        <h3 id="pf-covers" className="text-sm font-semibold">
          Capas
        </h3>
        <span className="text-xs text-ink-faint max-md:order-last max-md:basis-full">
          {target.ratioLabel} · {target.note}
        </span>
        <Button
          size="sm"
          className="ml-auto"
          icon={<ImagePlus size={13} />}
          disabled={busy || review.covers.length >= MAX_COVERS}
          onClick={() => input.current?.click()}
        >
          {busy ? "Lendo…" : "Adicionar capa"}
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          aria-label="Escolher imagem de capa"
          onChange={(e) => {
            if (e.target.files?.length) void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      <p className="mt-1 text-xs text-ink-faint">
        Adicione uma ou mais versões para comparar. O arquivo original só é lido; o IMUNIXX guarda uma prévia pequena.
      </p>
      {changed && <p className="mt-2 text-xs text-tally">As capas mudaram desde a última avaliação. Reavalie para incluir no relatório.</p>}
      {review.covers.length > 0 && (
        <div className="mt-4 space-y-5">
          {review.covers.map((c) => (
            <div key={c.id} className="flex flex-wrap items-start gap-6">
              <div className="w-[90px] shrink-0">
                <div className="text-sm font-medium">{c.label}</div>
                <div className="truncate text-[11px] text-ink-faint" title={c.fileName}>
                  {c.fileName}
                </div>
                <IconButton label={`Remover ${c.label}`} onClick={() => void remove(c)} className="mt-1 -ml-1.5 hover:text-danger">
                  <Trash2 size={13} />
                </IconButton>
              </div>
              <Previews cover={c} vertical={vertical} gridCrop={gridCrop} />
              <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-xs">
                <dt className="text-ink-faint">Tamanho</dt>
                <dd className="text-ink-muted tabular">
                  {c.width} × {c.height} px
                </dd>
                <dt className="text-ink-faint">Arquivo</dt>
                <dd className="text-ink-muted tabular">{fmt.bytes(c.bytes)}</dd>
                <dt className="text-ink-faint">Brilho</dt>
                <dd className="text-ink-muted tabular">{pct(c.metrics.luma)}</dd>
                <dt className="text-ink-faint">Contraste</dt>
                <dd className="text-ink-muted tabular">{pct(c.metrics.range ?? c.metrics.contrast * 3)}</dd>
                <dt className="text-ink-faint">Bordas fortes</dt>
                <dd className="text-ink-muted tabular">{pct(c.metrics.edges)}</dd>
                <dt className="text-ink-faint">Cor</dt>
                <dd className="text-ink-muted tabular">{c.metrics.colorfulness.toLocaleString("pt-BR")}</dd>
              </dl>
            </div>
          ))}
          {review.covers.length > 1 && (
            <p className="text-xs text-ink-faint">A comparação mostra medidas lado a lado. Ela não diz qual versão terá mais cliques.</p>
          )}
        </div>
      )}
    </section>
  );
}
