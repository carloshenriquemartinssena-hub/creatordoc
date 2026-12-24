import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock, Plus, ShieldCheck, Syringe, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { PlatformMark } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { analyzeVideo } from "@/services/desflopa/extract";
import { createAutopsy, listAutopsies } from "@/services/repos/autopsies";
import { AutopsyView } from "./AutopsyView";
import { rememberVideo } from "./files";

/** Reads a video with a progress bar the person can cancel. */
export function useVideoReader() {
  const [state, setState] = useState<{ fraction: number; label: string; name: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  async function read(file: File) {
    abort.current = new AbortController();
    setState({ fraction: 0, label: "Abrindo o vídeo…", name: file.name });
    try {
      return await analyzeVideo(file, (fraction, label) => setState({ fraction, label, name: file.name }), abort.current.signal);
    } finally {
      setState(null);
    }
  }
  return { state, read, cancel: () => abort.current?.abort() };
}

export function ReadingCard({ state, onCancel }: { state: { fraction: number; label: string; name: string }; onCancel: () => void }) {
  return (
    <div className="rounded-[18px] border border-line bg-raised p-5" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Syringe size={18} className="text-tally" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{state.name}</div>
          <div className="text-xs text-ink-muted">{state.label}</div>
        </div>
        <Button size="sm" variant="ghost" icon={<X size={13} />} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-tally transition-[width] duration-200" style={{ width: `${Math.round(state.fraction * 100)}%` }} />
      </div>
      <p className="mt-2 text-[11.5px] text-ink-faint">Tudo acontece aqui no aparelho, sem internet. Vídeos longos levam mais tempo.</p>
    </div>
  );
}

function List() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: [...qk.desflopa, "list"], queryFn: () => listAutopsies(session) });
  const input = useRef<HTMLInputElement>(null);
  const reader = useVideoReader();

  async function start(file: File) {
    try {
      const measurements = await reader.read(file);
      const id = await createAutopsy(session, { videoName: file.name, measurements });
      rememberVideo(id, file);
      await invalidate("desflopa");
      navigate({ module: "desflopa", item: id });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast.error(errorMessage(e));
    }
  }

  const list = q.data ?? [];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Desflopa">
        <Button size="sm" variant="primary" icon={<Plus size={14} />} disabled={!!reader.state} onClick={() => input.current?.click()}>
          Nova Autópsia
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[920px] space-y-6 px-6 py-6 max-md:px-4">
          {reader.state && <ReadingCard state={reader.state} onCancel={reader.cancel} />}
          {!q.isLoading && list.length === 0 && !reader.state && <Intro onStart={() => input.current?.click()} />}
          {list.length > 0 && (
            <section aria-labelledby="df-list">
              <h2 id="df-list" className="mb-2 text-sm font-semibold">
                Autópsias <span className="font-normal text-ink-faint">{list.length}</span>
              </h2>
              <ul className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
                {list.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => navigate({ module: "desflopa", item: a.id })}
                      className="flex w-full items-center gap-3 rounded-[16px] border border-line bg-raised p-3 text-left transition-colors hover:border-line-hover"
                    >
                      {a.thumb ? (
                        <img src={a.thumb} alt="" className="h-16 w-12 shrink-0 rounded-[8px] object-cover" />
                      ) : (
                        <span className="grid h-16 w-12 shrink-0 place-items-center rounded-[8px] bg-lane">
                          <Syringe size={16} className="text-ink-faint" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{a.title}</span>
                          {a.platform && <PlatformMark platform={a.platform} muted />}
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{a.headline}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {list.length > 0 && <Promises />}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void start(f);
        }}
      />
    </div>
  );
}

function Promises() {
  return (
    <div className="grid grid-cols-2 gap-3 text-xs text-ink-muted max-md:grid-cols-1">
      <p className="flex gap-2">
        <Lock size={14} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />O vídeo e os prints não saem do aparelho. Nada é enviado para servidores do IMUNIXX; a IA só entra se você pedir.
      </p>
      <p className="flex gap-2">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />O Desflopa não promete visualizações nem garante viral: mostra causas prováveis, com a evidência e o grau de confiança.
      </p>
    </div>
  );
}

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[22px] bg-tally p-7 text-tally-ink max-md:p-5">
        <span className="text-xs font-semibold tracking-wide">Desflopa · Autópsia e Vacina</span>
        <h2 className="condensed mt-3 max-w-[620px] text-[32px] leading-[1.1] font-semibold tracking-[-0.02em] max-md:text-[25px]">
          Todo criador tem um flop guardado. Descubra do que ele morreu e poste de novo, imunizado.
        </h2>
        <p className="mt-3 max-w-[560px] text-[15px] leading-relaxed text-tally-ink/80">
          Envie o vídeo que não performou e os números da plataforma. O IMUNIXX mostra onde o público desistiu, por que isso provavelmente aconteceu e
          como refazer o mesmo conteúdo melhor, sem trocar a sua ideia.
        </p>
        <button type="button" onClick={onStart} className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-[14px] bg-tally-ink px-5 text-[15px] font-semibold text-tally">
          <Plus size={16} aria-hidden /> Escolher o vídeo
        </button>
        <p className="mt-2 text-xs text-tally-ink/70">O mesmo vídeo que você postou, direto da galeria ou da pasta. Qualquer formato.</p>
      </section>
      <ol className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
        {[
          ["1. Autópsia", "O vídeo é lido aqui no aparelho: luz, cortes, ritmo, trechos parados, silêncio, volume e final."],
          ["2. Os números", "Um print da retenção e dois números da plataforma. O app mostra onde achar, em 3 toques."],
          ["3. Vacina", "Correções, roteiro novo, plano de gravação no Production Board e comparação da versão 1 com a 2."],
        ].map(([t, d]) => (
          <li key={t} className="rounded-[18px] border border-line bg-raised p-4">
            <div className="text-sm font-semibold">{t}</div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{d}</p>
          </li>
        ))}
      </ol>
      <Promises />
    </div>
  );
}

export function Desflopa() {
  const route = useRoute();
  if (route.item) return <AutopsyView key={route.item} id={route.item} />;
  return <List />;
}
