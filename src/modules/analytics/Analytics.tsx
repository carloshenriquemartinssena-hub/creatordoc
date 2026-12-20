import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileUp, Trash2 } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { zonedDate } from "@/lib/zoned";
import { parseCsv } from "@/services/analytics/csv";
import { fold } from "@/services/db/fold";
import {
  analyticsSummary,
  FIELD_LABEL,
  FIELDS,
  guessMapping,
  importReport,
  listImports,
  previewRows,
  removeImport,
  restoreImport,
  type Field,
  type Mapping,
  type Metric,
  type Summary,
} from "@/services/repos/analytics";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";

const SERIES: Record<Platform, string> = { youtube: "bg-chart-yt", tiktok: "bg-chart-tt", instagram: "bg-chart-ig" };

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("pt-BR");
const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

function guessPlatform(headers: string[], fileName: string): Platform | null {
  const h = headers.map((x) => fold(x));
  const has = (...names: string[]) => names.some((n) => h.includes(n));
  if (has("titulo do video", "video title", "tempo de exibicao (horas)", "watch time (hours)", "inscritos", "subscribers")) return "youtube";
  if (has("permalink", "account username", "nome de usuario da conta", "reach", "alcance")) return "instagram";
  if (has("video views", "profile views", "visualizacoes do perfil")) return "tiktok";
  const f = fold(fileName);
  return PLATFORMS.find((p) => f.includes(p)) ?? null;
}

interface Pending {
  fileName: string;
  table: string[][];
  platform: Platform | null;
  map: Mapping;
}

/** Where each platform keeps its export (shown when nothing is imported yet). */
const WHERE: Record<Platform, string> = {
  youtube: "YouTube Studio › Análises › Modo avançado › Exportar › CSV",
  tiktok: "TikTok Studio › Análises › Baixar dados › CSV",
  instagram: "Meta Business Suite › Insights › Conteúdo › Exportar › CSV",
};

function ImportDialog({ pending, onClose }: { pending: Pending | null; onClose: () => void }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const [platform, setPlatform] = useState<Platform | "">(pending?.platform ?? "");
  const [map, setMap] = useState<Mapping>(pending?.map ?? {});
  const [busy, setBusy] = useState(false);
  const key = pending?.fileName;
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    setPlatform(pending?.platform ?? "");
    setMap(pending?.map ?? {});
  }
  if (!pending) return null;
  const headers = pending.table[0] ?? [];
  const today = zonedDate(session.now(), session.tz());
  const preview = previewRows(pending.table, map, today);
  const metrics = (["views", "likes", "comments", "shares", "saves", "followers", "watchMinutes"] as Metric[]).filter((m) => map[m] !== undefined);

  return (
    <Dialog
      open
      onClose={onClose}
      width={640}
      title="Importar relatório"
      description={pending.fileName}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={busy || !platform || !preview.rows.length}
            onClick={async () => {
              if (!platform) return;
              setBusy(true);
              try {
                await importReport(session, { platform, fileName: pending.fileName, headers, map, preview });
                await invalidate("analytics");
                toast.ok(`${fmt.count(preview.rows.length, "linha importada", "linhas importadas")}`);
                onClose();
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {preview.rows.length ? `Importar ${fmt.count(preview.rows.length, "linha", "linhas")}` : "Nada para importar"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <label className="grid gap-1">
          <span className="text-xs text-ink-muted">Rede</span>
          <select data-autofocus className={inputClass} value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
            <option value="">Escolher…</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-1">
          <span className="text-xs text-ink-muted">Colunas do arquivo</span>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 max-md:grid-cols-1">
            {FIELDS.map((f: Field) => (
              <label key={f} className="flex items-center gap-2">
                <span className="w-[124px] shrink-0 text-ink-muted">{FIELD_LABEL[f]}</span>
                <select
                  className={cn(inputClass.replace("w-full", ""), "min-w-0 flex-1")}
                  value={map[f] ?? ""}
                  onChange={(e) => setMap((m) => ({ ...m, [f]: e.target.value === "" ? undefined : Number(e.target.value) }))}
                >
                  <option value="">Não tem</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Coluna ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
        <p className="text-ink-muted">
          {preview.rows.length
            ? `${preview.kind === "daily" ? "Um dia por linha" : "Uma publicação por linha"}${preview.from ? `, de ${fmt.date(new Date(`${preview.from}T12:00:00`))} a ${fmt.date(new Date(`${preview.to}T12:00:00`))}` : ""}.`
            : "Nenhuma linha com números nas colunas escolhidas."}
          {preview.skipped > 0 && ` ${fmt.count(preview.skipped, "linha ignorada", "linhas ignoradas")} (total ou sem números).`}
          {metrics.length > 0 && ` Métricas: ${metrics.map((m) => FIELD_LABEL[m].toLowerCase()).join(", ")}.`}
        </p>
      </div>
    </Dialog>
  );
}

/** In order of importance; the first four the reports have are shown. */
const TILES: { metric: Metric; label: string; format?: (n: number) => string }[] = [
  { metric: "views", label: "Visualizações" },
  { metric: "followers", label: "Novos seguidores" },
  { metric: "likes", label: "Curtidas" },
  { metric: "watchMinutes", label: "Horas assistidas", format: (n) => compact.format(n / 60) },
  { metric: "comments", label: "Comentários" },
  { metric: "shares", label: "Compartilhamentos" },
  { metric: "saves", label: "Salvamentos" },
];

function Tiles({ sum }: { sum: Summary }) {
  const shown = TILES.filter((t) => sum.totals[t.metric] != null).slice(0, 4);
  return (
    <ul
      className={cn(
        "grid gap-px overflow-hidden rounded-md border border-line bg-line max-md:grid-cols-2",
        ["grid-cols-1", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-4"][shown.length],
      )}
    >
      {shown.map((t) => {
        const v = sum.totals[t.metric]!;
        return (
          <li key={t.metric} className="bg-raised px-4 py-3">
            <div className="text-xs text-ink-muted">{t.label}</div>
            <div className="condensed mt-1 text-[28px] font-semibold tabular-nums leading-none" title={whole.format(Math.round(v))}>
              {t.format ? t.format(v) : compact.format(v)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Legend({ platforms }: { platforms: Platform[] }) {
  return (
    <ul className="flex flex-wrap gap-3 text-xs text-ink-muted">
      {platforms.map((p) => (
        <li key={p} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", SERIES[p])} aria-hidden />
          {PLATFORM_LABEL[p]}
        </li>
      ))}
    </ul>
  );
}

function WeeklyViews({ sum }: { sum: Summary }) {
  const [hover, setHover] = useState<number | null>(null);
  const platforms = PLATFORMS.filter((p) => sum.weeks.some((w) => w.views[p] > 0));
  const totals = sum.weeks.map((w) => platforms.reduce((a, p) => a + w.views[p], 0));
  const max = Math.max(1, ...totals);
  if (!platforms.length) return <p className="text-sm text-ink-faint">Os relatórios importados não têm datas.</p>;
  const h = hover != null ? sum.weeks[hover]! : null;
  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <Legend platforms={platforms} />
        <span className="text-xs tabular-nums text-ink-muted" aria-live="polite">
          {h
            ? `Semana de ${fmt.dateShort(new Date(`${h.start}T12:00:00`))}: ${platforms.map((p) => `${PLATFORM_LABEL[p]} ${compact.format(h.views[p])}`).join(" · ")}`
            : `Pico: ${compact.format(max)} por semana`}
        </span>
      </div>
      <div className="flex h-40 items-end gap-1.5" role="list" aria-label="Visualizações por semana">
        {sum.weeks.map((w, i) => (
          <div
            key={w.start}
            role="listitem"
            aria-label={`Semana de ${fmt.dateShort(new Date(`${w.start}T12:00:00`))}: ${whole.format(totals[i]!)} visualizações`}
            className={cn("flex h-full flex-1 flex-col justify-end gap-[2px] rounded-sm", hover === i && "bg-hover")}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            {platforms
              .filter((p) => w.views[p] > 0)
              .map((p, k, list) => (
                <span
                  key={p}
                  className={cn(SERIES[p], k === 0 && "rounded-t-[4px]", k === list.length - 1 && "rounded-b-[2px]")}
                  style={{ height: `${(w.views[p] / max) * 100}%` }}
                />
              ))}
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 text-[11px] text-ink-faint">
        {sum.weeks.map((w, i) => (
          <span key={w.start} className="flex-1 text-center tabular-nums max-md:[&:nth-child(even)]:invisible">
            {i === sum.weeks.length - 1 || i % 2 === 0 ? fmt.dateShort(new Date(`${w.start}T12:00:00`)).replace(" de ", " ").replace(".", "") : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function ByPlatform({ sum }: { sum: Summary }) {
  const max = Math.max(1, ...sum.byPlatform.map((p) => p.views));
  return (
    <ul className="grid gap-3">
      {sum.byPlatform.map((p) => (
        <li key={p.platform} className="grid gap-1">
          <div className="flex items-baseline justify-between text-sm">
            <span>{PLATFORM_LABEL[p.platform]}</span>
            <span className="tabular-nums text-ink-muted">{compact.format(p.views)}</span>
          </div>
          <span className="h-2 overflow-hidden rounded-full bg-line">
            <span className={cn("block h-full rounded-full", SERIES[p.platform])} style={{ width: `${(p.views / max) * 100}%` }} />
          </span>
          {p.posts > 0 && <span className="text-xs text-ink-faint">{fmt.count(p.posts, "publicação", "publicações")}</span>}
        </li>
      ))}
    </ul>
  );
}

function TopPosts({ sum }: { sum: Summary }) {
  if (!sum.top.length) return <p className="text-sm text-ink-faint">Importe um relatório por publicação para ver as melhores.</p>;
  const max = sum.top[0]!.views;
  return (
    <ol className="grid gap-2">
      {sum.top.map((t, i) => (
        <li key={`${t.platform}${t.externalId}${t.title}${i}`} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
          <span className="text-xs tabular-nums text-ink-faint">{i + 1}</span>
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <span className={cn("size-2 shrink-0 rounded-full", SERIES[t.platform])} aria-hidden />
            {t.contentItemId ? (
              <button type="button" className="truncate text-left hover:underline" onClick={() => navigate({ module: "production", item: t.contentItemId! })}>
                {t.title}
              </button>
            ) : (
              <span className="truncate">{t.title}</span>
            )}
            <span className="shrink-0 text-xs text-ink-faint">{PLATFORM_LABEL[t.platform]}</span>
          </span>
          <span className="text-right text-sm tabular-nums">{compact.format(t.views)}</span>
          <span />
          <span className="h-1 overflow-hidden rounded-full bg-line">
            <span className="block h-full rounded-full bg-ink-muted" style={{ width: `${(t.views / max) * 100}%` }} />
          </span>
          <span className="text-right text-xs tabular-nums text-ink-muted" title="Curtidas, comentários, compartilhamentos e salvamentos sobre as visualizações">
            {t.engagement == null ? "—" : `${pct.format(t.engagement)} engaj.`}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Imports() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const list = useQuery({ queryKey: [...qk.analytics, "imports"], queryFn: () => listImports(session) });
  if (!list.data?.length) return null;
  return (
    <ul className="grid gap-1">
      {list.data.map((i) => (
        <li key={i.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-hover">
          <span className={cn("size-2 shrink-0 rounded-full", SERIES[i.platform])} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{i.fileName || "Relatório"}</span>
          <span className="text-xs text-ink-faint max-md:hidden">
            {PLATFORM_LABEL[i.platform]} · {fmt.count(i.rowCount, "linha", "linhas")} · {fmt.relative(i.createdAt)}
          </span>
          <IconButton
            label={`Remover ${i.fileName}`}
            onClick={async () => {
              try {
                const at = await removeImport(session, i.id);
                await invalidate("analytics");
                toast.ok("Relatório removido", {
                  label: "Desfazer",
                  run: () => void restoreImport(session, i.id, at).then(() => invalidate("analytics")),
                });
              } catch (e) {
                toast.error(errorMessage(e));
              }
            }}
          >
            <Trash2 size={14} />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid content-start gap-3", className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Analytics() {
  const { session, settings } = useApp();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sum = useQuery({
    queryKey: [...qk.analytics, "summary", platform, settings["general.weekStartsOn"]],
    queryFn: () => analyticsSummary(session, { platform, weekStartsOn: settings["general.weekStartsOn"] }),
  });
  const empty = sum.data && sum.data.basis.imports === 0;

  const pick = () => fileRef.current?.click();
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (/\.(xlsx?|numbers)$/i.test(file.name)) {
      toast.error("Planilhas do Excel ainda não são lidas. Exporte o relatório como CSV.");
      return;
    }
    try {
      const table = parseCsv(await file.text());
      if (table.length < 2) throw new Error("O arquivo não tem linhas.");
      const headers = table[0]!;
      setPending({ fileName: file.name, table, platform: guessPlatform(headers, file.name), map: guessMapping(headers) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Creator Analytics" meta={sum.data && !empty ? fmt.count(sum.data.basis.imports, "relatório", "relatórios") : undefined}>
        <Button variant="primary" icon={<FileUp size={14} />} onClick={pick}>
          Importar relatório
        </Button>
      </PageHeader>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <ImportDialog pending={pending} onClose={() => setPending(null)} />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-8 py-8 max-md:px-4">
          {empty ? (
            <div className="mx-auto max-w-[520px] py-12 text-center">
              <BarChart3 size={28} className="mx-auto text-tally" aria-hidden />
              <h2 className="mt-3 text-base font-semibold">Seus números, dos relatórios que você já baixa</h2>
              <p className="mt-1 text-sm text-ink-muted">Exporte em CSV e importe aqui. Fica tudo neste aparelho.</p>
              <ul className="mt-5 grid gap-2 text-left text-sm">
                {PLATFORMS.map((p) => (
                  <li key={p} className="flex items-start gap-2 rounded-md border border-line px-3 py-2">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SERIES[p])} aria-hidden />
                    <span>
                      <span className="font-medium">{PLATFORM_LABEL[p]}</span>
                      <span className="block text-xs text-ink-muted">{WHERE[p]}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex justify-center">
                <Button variant="primary" icon={<FileUp size={14} />} onClick={pick}>
                  Importar relatório
                </Button>
              </div>
            </div>
          ) : sum.data ? (
            <div className="grid gap-8">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Rede">
                {[null, ...PLATFORMS].map((p) => (
                  <button
                    key={p ?? "all"}
                    type="button"
                    aria-pressed={platform === p}
                    onClick={() => setPlatform(p)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs",
                      platform === p ? "border-tally bg-tally-soft text-ink" : "border-line text-ink-muted hover:border-line-hover",
                    )}
                  >
                    {p ? PLATFORM_LABEL[p] : "Todas"}
                  </button>
                ))}
              </div>
              <Tiles sum={sum.data} />
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-8 max-lg:grid-cols-1">
                <Section title="Visualizações por semana">
                  <WeeklyViews sum={sum.data} />
                </Section>
                <Section title="Por rede">
                  <ByPlatform sum={sum.data} />
                </Section>
              </div>
              <Section title="Publicações com mais visualizações">
                <TopPosts sum={sum.data} />
              </Section>
              <Section title="Relatórios importados">
                <Imports />
                <p className="text-xs text-ink-faint">
                  Números dos arquivos que você importou
                  {sum.data.basis.from && sum.data.basis.to
                    ? `, de ${fmt.date(new Date(`${sum.data.basis.from}T12:00:00`))} a ${fmt.date(new Date(`${sum.data.basis.to}T12:00:00`))}`
                    : ""}
                  . O mesmo relatório importado duas vezes conta uma vez.
                </p>
              </Section>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
