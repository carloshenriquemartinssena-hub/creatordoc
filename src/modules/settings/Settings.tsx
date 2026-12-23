import { BrandLockup } from "@/components/ui/Brand";
import { MIN_POSTS, STUDIES } from "@/services/bestTimes";
import { PLATFORM_LABEL, PLATFORMS } from "@/services/repos/content";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DIRECT_SEND } from "@/app/flags";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Compass, FolderSearch, HardDrive, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { Dialog } from "@/components/ui/Dialog";
import { Kbd, MOD } from "@/components/ui/Kbd";
import { TOUR_STEPS, tour } from "@/modules/tour/tour";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { LicenseSection } from "@/modules/license/parts";
import { buildActivitiesCsv, buildContentCsv, buildIdeasCsv, buildJsonExport, saveExport } from "@/services/export";
import { BACKUP_KIND_LABEL, describeBackup, isAndroidApp, isDesktop, native, type BackupInfo } from "@/services/native";
import { saveSetting } from "@/services/repos/settings";
import { applyTheme } from "@/services/theme";
import { availability, COST_CLASS_LABEL, DEV_FEATURES_BUILD, FEATURES, STATE_LABEL } from "@/app/features";
import { ProfileSection } from "./ProfileSection";
import { HIDEABLE, MODULES } from "@/app/modules";
import { NotificationsSection } from "./NotificationsSection";
import { AiSection } from "@/modules/ai/AiSection";
import { SyncSection } from "@/modules/sync/SyncSection";
import { TikTokSection } from "@/modules/tiktok/TikTokSection";
import { ai } from "@/services/ai/client";
import { PolicySection } from "@/modules/policy/PolicyNotice";
import { BETA, FEEDBACK_URL, RELEASE_NOTES_URL } from "@/app/links";
import { openExternal } from "@/services/native";
import { checkForUpdates, installUpdate, updatesManagedByStore, useUpdateState } from "@/services/updates";

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6 border-b border-line py-8 first:pt-2 last:border-0">
      <h2 id={`${id}-h`} className="text-[15px] font-semibold">
        {title}
      </h2>
      {description && <p className="mt-1 max-w-[62ch] text-sm text-ink-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-6 py-3 max-md:flex-col max-md:items-stretch max-md:gap-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-ink-faint">{hint}</div>}
      </div>
      <div className="max-w-full min-w-0 shrink-0 max-md:shrink">{children}</div>
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-ctl border border-line p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-[26px] rounded-[4px] px-3 text-xs transition-colors",
            value === o.value ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function BackupSection() {
  const qc = useQueryClient();
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState<{ path: string; label: string } | null>(null);
  // The saved copies stay out of the way until someone asks for them.
  const [showSaved, setShowSaved] = useState(false);
  const status = useQuery({ queryKey: ["app-status"], queryFn: native.appStatus, enabled: isDesktop });
  const backups = useQuery({ queryKey: qk.backups, queryFn: native.backupList, enabled: isDesktop });

  const create = useMutation({
    mutationFn: native.backupCreate,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.backups });
      toast.ok("Backup criado");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const restore = useMutation({
    mutationFn: (path: string) => native.backupRestore(path),
    onSuccess: async () => {
      setConfirm(null);
      // Every cached view now describes data that was replaced.
      await qc.invalidateQueries();
      toast.ok("Backup restaurado");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  async function verify(b: BackupInfo) {
    try {
      const r = await native.backupVerify(b.path);
      if (r.ok) toast.ok("Backup íntegro: pode ser restaurado");
      else toast.error(`Backup com problema: ${r.message}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function pickFile() {
    try {
      const path = await native.pickBackupFile();
      if (!path) return;
      const r = await native.backupVerify(path);
      if (!r.ok) {
        toast.error(`Este arquivo não pode ser restaurado: ${r.message}`);
        return;
      }
      setConfirm({ path, label: path.split(/[\\/]/).pop() ?? path });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  if (!isDesktop) {
    return (
      <p className="text-sm text-ink-muted">
        Backups em arquivo estão disponíveis no aplicativo desktop. Nesta pré-visualização no navegador, use a exportação
        abaixo para levar seus dados.
      </p>
    );
  }

  const list = backups.data ?? [];
  const last = list.find((b) => b.kind === "manual" || b.kind === "auto");
  const interval = settings["backup.autoIntervalHours"];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<HardDrive size={14} />} onClick={() => create.mutate()} disabled={create.isPending}>
          Criar backup agora
        </Button>
        <span className="ml-auto text-xs text-ink-faint">
          {last ? `Último backup em ${fmt.dateTime(last.createdAt)}` : "Nenhum backup criado ainda"}
        </span>
      </div>

      <div className="mt-4">
        <Row
          label="Backup automático"
          hint="Feito em segundo plano enquanto o aplicativo está aberto. Os 10 mais recentes são mantidos."
        >
          <Segmented
            label="Frequência do backup automático"
            value={interval}
            onChange={async (v) => {
              await saveSetting(session, "backup.autoIntervalHours", v);
              await invalidate("settings");
            }}
            options={[
              { value: 0, label: "Desligado" },
              { value: 6, label: "6 h" },
              { value: 24, label: "Diário" },
              { value: 168, label: "Semanal" },
            ]}
          />
        </Row>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <button
          type="button"
          aria-expanded={showSaved}
          aria-controls="saved-backups"
          onClick={() => setShowSaved((v) => !v)}
          className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
        >
          {showSaved ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          Backups salvos e restauração
          <span className="text-xs text-ink-faint tabular">({list.length})</span>
        </button>
      </div>

      {showSaved && (
        <div id="saved-backups" className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* The restorer reads plain file paths; the Android picker hands back content:// links. */}
            {!isAndroidApp && (
              <Button size="sm" icon={<Upload size={13} />} onClick={() => void pickFile()}>
                Restaurar de um arquivo…
              </Button>
            )}
            {status.data && !isAndroidApp && (
              <Button size="sm" variant="ghost" icon={<FolderSearch size={13} />} onClick={() => void native.revealInFolder(status.data.database.backupsDir)}>
                Abrir pasta de backups
              </Button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="mt-3 text-sm text-ink-faint">Nenhum backup salvo ainda.</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <caption className="sr-only">Backups disponíveis</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-faint">
                  <th className="py-2 font-normal">Data</th>
                  <th className="py-2 font-normal">Tipo</th>
                  <th className="py-2 font-normal">Conteúdo</th>
                  <th className="py-2 text-right font-normal">Tamanho</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.path} className="group border-b border-line/60">
                    <td className="py-2 tabular">{fmt.dateTime(b.createdAt)}</td>
                    <td className="py-2 text-ink-muted">{BACKUP_KIND_LABEL[b.kind]}</td>
                    <td className="py-2 text-ink-muted tabular">{describeBackup(b)}</td>
                    <td className="py-2 text-right text-ink-muted tabular">{fmt.bytes(b.sizeBytes)}</td>
                    <td className="py-1.5 text-right">
                      <span className="inline-flex gap-1 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <Button size="sm" variant="ghost" icon={<ShieldCheck size={13} />} onClick={() => void verify(b)}>
                          Verificar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<RotateCcw size={13} />}
                          onClick={() => setConfirm({ path: b.path, label: `${fmt.dateTime(b.createdAt)} (${describeBackup(b)})` })}
                        >
                          Restaurar
                        </Button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Restaurar este backup?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => confirm && restore.mutate(confirm.path)} disabled={restore.isPending}>
              Restaurar backup
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          Seus dados atuais serão substituídos pelo backup <span className="text-ink">{confirm?.label}</span>. Antes disso,
          o IMUNIXX guarda uma cópia do estado atual, então você pode voltar atrás.
        </p>
      </Dialog>
    </>
  );
}

export function ExportSection() {
  const { session, appVersion } = useApp();
  const [busy, setBusy] = useState(false);
  async function run(kind: "json" | "ideas" | "content" | "activities") {
    setBusy(true);
    try {
      const saved =
        kind === "json"
          ? await saveExport("creatordoc-dados", "json", await buildJsonExport(session, appVersion))
          : kind === "ideas"
            ? await saveExport("creatordoc-ideias", "csv", await buildIdeasCsv(session))
            : kind === "content"
              ? await saveExport("creatordoc-conteudos", "csv", await buildContentCsv(session))
              : await saveExport("creatordoc-atividades", "csv", await buildActivitiesCsv(session));
      if (typeof saved === "string") toast.ok(`Exportação salva em ${saved.replace(/^.*?(Download)/, "$1")}`);
      else if (saved) toast.ok("Exportação salva");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="divide-y divide-line/60">
      <Row label="Todos os dados" hint="JSON completo: ideias, tags, séries, referências, conteúdos, subtarefas, históricos, atividades e preferências.">
        <Button disabled={busy} onClick={() => void run("json")}>
          Exportar JSON
        </Button>
      </Row>
      <Row label="Ideias" hint="Planilha CSV, abre no Excel e no Google Sheets.">
        <Button disabled={busy} onClick={() => void run("ideas")}>
          Exportar CSV
        </Button>
      </Row>
      <Row label="Conteúdos" hint="Etapa, status, plataformas, datas, prazos e subtarefas, em CSV.">
        <Button disabled={busy} onClick={() => void run("content")}>
          Exportar CSV
        </Button>
      </Row>
      <Row label="Atividades" hint="Histórico que alimenta o heatmap, em CSV.">
        <Button disabled={busy} onClick={() => void run("activities")}>
          Exportar CSV
        </Button>
      </Row>
    </div>
  );
}

function UpdatesBlock() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const u = useUpdateState();
  if (!isDesktop) {
    return <p className="text-sm text-ink-muted">Atualizações são instaladas pelo aplicativo desktop.</p>;
  }
  if (updatesManagedByStore()) {
    return (
      <p className="text-sm text-ink-muted">
        Esta cópia foi instalada pela Microsoft Store, que entrega as atualizações automaticamente.
      </p>
    );
  }
  return (
    <div>
      <Row
        label="Procurar atualizações ao abrir"
        hint="Consulta o repositório público de instaladores no GitHub. Nada sobre você ou seus conteúdos é enviado."
      >
        <Segmented
          label="Procurar atualizações ao abrir"
          value={settings["updates.autoCheck"] ? 1 : 0}
          onChange={async (v) => {
            await saveSetting(session, "updates.autoCheck", v === 1);
            await invalidate("settings");
          }}
          options={[
            { value: 1, label: "Sim" },
            { value: 0, label: "Só quando eu pedir" },
          ]}
        />
      </Row>
      <div className="mt-2 flex flex-wrap items-center gap-3 rounded-panel border border-line px-4 py-3">
        <div className="min-w-0 flex-1 text-sm" aria-live="polite">
          {u.status === "idle" && <span className="text-ink-muted">Nenhuma verificação nesta sessão.</span>}
          {u.status === "checking" && <span className="text-ink-muted">Procurando atualizações…</span>}
          {u.status === "current" && <span className="text-ink-muted">Você está na versão mais recente.</span>}
          {u.status === "error" && <span className="text-danger">{u.message}</span>}
          {u.status === "available" && (
            <>
              <div>
                Versão <span className="tabular">{u.version}</span> disponível
              </div>
              {u.notes && <p className="mt-1 line-clamp-4 text-xs whitespace-pre-line text-ink-muted">{u.notes}</p>}
              <p className="mt-1 text-xs text-ink-faint">
                {isAndroidApp
                  ? "O IMUNIXX faz um backup, baixa a versão nova e abre o instalador do Android. Toque em Atualizar (ou Instalar) nele: seus dados continuam."
                  : "Antes de instalar, o IMUNIXX faz um backup dos seus dados. O app reinicia ao final."}
              </p>
              {u.problem && <p className="mt-1 text-xs text-danger">{u.problem}</p>}
            </>
          )}
          {u.status === "installing" && (
            <span className="text-ink-muted">
              {u.step === "backup" && "Fazendo backup dos seus dados…"}
              {u.step === "download" && `Baixando a atualização${u.progress != null ? ` · ${Math.round(u.progress * 100)}%` : "…"}`}
              {u.step === "install" && (isAndroidApp ? "Abrindo o instalador do Android…" : "Instalando e reiniciando…")}
            </span>
          )}
        </div>
        {u.status === "available" ? (
          <Button variant="primary" onClick={() => void installUpdate()}>
            {isAndroidApp ? "Baixar e instalar" : "Instalar e reiniciar"}
          </Button>
        ) : (
          <Button disabled={u.status === "checking" || u.status === "installing"} onClick={() => void checkForUpdates()}>
            Procurar atualizações
          </Button>
        )}
      </div>
    </div>
  );
}

function FeedbackBlock() {
  return (
    <div className="mt-6 flex items-center gap-4 rounded-panel border border-line px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm">Encontrou um problema ou tem uma ideia?</p>
        <p className="mt-0.5 text-xs text-ink-faint">
          Abre a página de discussões do IMUNIXX no navegador. Para escrever lá é preciso uma conta gratuita no GitHub.
        </p>
      </div>
      <Button onClick={() => openExternal(RELEASE_NOTES_URL)} variant="ghost">
        Notas das versões
      </Button>
      <Button onClick={() => openExternal(FEEDBACK_URL)}>Enviar sugestão</Button>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  [`${MOD} K`, "Buscar ou executar"],
  ["N", "Nova ideia"],
  ["C", "Novo conteúdo"],
  ["Alt + setas", "Mover um cartão no Production Board"],
  ["Esc", "Fechar janelas e o tour"],
];

/** Where the calendar's best times come from (the calendar itself shows only the hours). */
function BestTimesHelp() {
  return (
    <details className="mt-5 rounded-md border border-line px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Melhores horários do calendário: de onde vêm</summary>
      <div className="mt-2 grid gap-3 text-[13px] text-ink-muted">
        <p>
          No Content Calendar, escolha a plataforma em Melhores horários. As faixas destacadas vêm de estudos publicados em 2026, no horário local de quem
          assiste (o calendário mostra no seu fuso). São uma referência geral, não uma garantia: teste e compare com os seus resultados.
        </p>
        <ul className="grid gap-2">
          {PLATFORMS.map((p) => {
            const st = STUDIES[p];
            return (
              <li key={p}>
                <span className="font-medium text-ink">{PLATFORM_LABEL[p]}:</span> {st.publisher}, “{st.title}” ({st.published}), {st.sample}.
                {st.note ? ` ${st.note}` : ""}
              </li>
            );
          })}
        </ul>
        <p>
          <span className="font-medium text-ink">Seus melhores (★):</span> aparecem quando você tem ao menos {MIN_POSTS} publicações marcadas como publicadas
          no Publisher, ligadas a um conteúdo com visualizações em um relatório importado no Creator Analytics. O IMUNIXX agrupa por dia da semana em blocos de
          2 horas (cada bloco com pelo menos 2 publicações) e mostra os 3 com mais visualizações em média. Nada é estimado.
        </p>
      </div>
    </details>
  );
}

function HelpSection() {
  const { settings } = useApp();
  const rec = settings["onboarding.tour"];
  const hint =
    rec?.status === "done"
      ? `Você concluiu o tour em ${fmt.date(rec.at)}.`
      : rec?.status === "closed"
        ? `Você parou no passo ${rec.step + 1} de ${TOUR_STEPS.length}.`
        : "Oito passos curtos sobre onde fica cada coisa. Feche quando quiser.";
  return (
    <div>
      <Row label="Tour guiado" hint={hint}>
        <div className="flex gap-2">
          {rec?.status === "closed" && rec.step > 0 && (
            <Button variant="ghost" onClick={() => tour.start(rec.step)}>
              Continuar de onde parei
            </Button>
          )}
          <Button icon={<Compass size={14} />} onClick={() => tour.start(0)}>
            Fazer o tour
          </Button>
        </div>
      </Row>
      <BestTimesHelp />
      <h3 className="mt-5 text-sm font-medium">Atalhos de teclado</h3>
      <dl className="mt-2 divide-y divide-line border-y border-line">
        {SHORTCUTS.map(([k, label]) => (
          <div key={k} className="flex items-center gap-4 py-2 text-sm">
            <dt className="w-[120px] shrink-0">
              <Kbd>{k}</Kbd>
            </dt>
            <dd className="text-ink-muted">{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function AboutSection() {
  const { session, appVersion } = useApp();
  const status = useQuery({ queryKey: ["app-status"], queryFn: native.appStatus, enabled: isDesktop });
  const rows: [string, ReactNode][] = [
    [
      "Versão",
      <span key="v" className="inline-flex items-center gap-2">
        {appVersion}
        {BETA && <BetaBadge />}
      </span>,
    ],
    ["Armazenamento", isAndroidApp ? "SQLite local neste celular" : isDesktop ? "SQLite local neste computador" : "Pré-visualização no navegador (IndexedDB)"],
    ...(status.data
      ? ([
          ["Esquema do banco", `v${status.data.database.schemaVersion}`],
          ["SQLite", status.data.sqliteVersion],
          [
            "Pasta de dados",
            isAndroidApp ? (
              <span key="dir" className="truncate">
                {status.data.database.dataDir}
              </span>
            ) : (
            <button
              key="dir"
              type="button"
              onClick={() => void native.revealInFolder(status.data!.database.dbPath)}
              className="truncate text-left hover:underline"
            >
              {status.data.database.dataDir}
            </button>
            ),
          ],
        ] as [string, ReactNode][])
      : []),
    ["ID desta instalação", <span key="id" className="font-mono text-xs break-all">{session.deviceId}</span>],
  ];
  return (
    <>
      <BrandLockup size={40} nameClassName="condensed text-[22px]" className="mb-5 gap-3" />
      <dl className="grid grid-cols-[180px_1fr] gap-y-2.5 text-sm max-md:grid-cols-[120px_1fr] max-md:gap-x-3">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-faint">{k}</dt>
            <dd className="min-w-0 truncate text-ink-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 max-w-[62ch] text-xs leading-relaxed text-ink-faint">
        Seus dados ficam neste computador. O IMUNIXX não exige conta e não envia suas ideias para nenhum servidor.
      </p>
      {BETA && (
        <p className="mt-2 max-w-[62ch] text-xs leading-relaxed text-ink-faint">
          Esta é uma versão beta: tudo o que está disponível funciona, e ainda estamos ajustando detalhes. Os backups automáticos
          protegem seus dados enquanto isso.
        </p>
      )}
      <FeedbackBlock />
    </>
  );
}

function FeaturesSection() {
  const shown = FEATURES.filter((f) => f.released || DEV_FEATURES_BUILD);
  const external = shown.filter((f) => f.released && f.services.length > 0);
  const status = useQuery({ queryKey: [...qk.ai, "status"], queryFn: () => ai().status(), enabled: isDesktop });
  const ollama = useQuery({ queryKey: [...qk.ai, "ollama"], queryFn: () => ai().ollama(), enabled: isDesktop });
  const ctx = {
    desktop: isDesktop,
    ai: { local: !!ollama.data?.running, external: Object.values(status.data?.connected ?? {}).some(Boolean) },
  };
  return (
    <div>
      <ul className="divide-y divide-line">
        {shown.map((f) => {
          const a = availability(f, ctx);
          return (
            <li key={f.id} className="flex items-start gap-6 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-sm">
                  {f.name}
                  {!f.released && <span className="ml-2 text-xs text-ink-faint">não liberado</span>}
                </div>
                <div className="mt-0.5 text-xs text-ink-faint">
                  {f.costClasses.map((c) => COST_CLASS_LABEL[c]).join(" ou ")}
                  {f.userCharges && ` · ${f.userCharges}`}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={cn("text-xs", a.state === "available" ? "text-ink-muted" : "text-ink")}>{STATE_LABEL[a.state]}</div>
                {a.reason && <div className="mt-0.5 max-w-[260px] text-xs text-ink-faint">{a.reason}</div>}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-ink-faint">
        {external.length === 0
          ? "Nenhum recurso desta versão envia dados para fora do seu computador."
          : "Antes de enviar qualquer conteúdo para um serviço externo, o IMUNIXX mostra o que vai sair e para onde."}{" "}
        Novos recursos chegam por atualização, sem cobrança.
      </p>
    </div>
  );
}

/** What most people need, always open. */
const NAV = [
  { id: "general", label: "Geral" },
  { id: "profile", label: "Perfil do criador" },
  { id: "notifications", label: "Notificações" },
  { id: "sync", label: "Sincronização" },
  { id: "ai", label: "Conexões de IA" },
  ...(DIRECT_SEND ? [{ id: "tiktok", label: "TikTok" }] : []),
  { id: "help", label: "Ajuda" },
];

/** The rest, folded under "Avançado"; a link straight to one of them opens it. */
const ADVANCED = [
  { id: "updates", label: "Atualizações" },
  { id: "backup", label: "Backup e restauração" },
  { id: "export", label: "Exportar dados" },
  { id: "features", label: "Recursos e custos" },
  { id: "license", label: "Licença" },
  { id: "policy", label: "Avisos e uso" },
  { id: "about", label: "Sobre" },
];
const isAdvanced = (id: string | undefined) => !!id && ADVANCED.some((a) => a.id === id);

export function Settings() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const route = useRoute();
  const scroller = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(route.item ?? "general");
  const [advanced, setAdvanced] = useState(isAdvanced(route.item));

  useEffect(() => {
    if (!route.item) return;
    if (isAdvanced(route.item)) setAdvanced(true);
    setCurrent(route.item);
    const go = () => document.getElementById(route.item!)?.scrollIntoView({ block: "start" });
    go();
    // Sections above may still be loading their data; land again once they have.
    const t = setTimeout(go, 400);
    return () => clearTimeout(t);
  }, [route.item]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        {/* Phones: one menu instead of a strip that scrolls sideways. */}
        <div className="border-b border-line px-4 py-2.5 md:hidden">
          <label className="relative block">
            <span className="sr-only">Ir para a seção</span>
            <select
              value={current}
              onChange={(e) => {
                const id = e.target.value;
                if (isAdvanced(id)) setAdvanced(true);
                setCurrent(id);
                navigate({ module: "settings", item: id });
              }}
              className="h-10 w-full appearance-none rounded-ctl border border-line-strong bg-raised pr-9 pl-3 text-[14px] font-medium text-ink"
            >
              <optgroup label="Essencial">
                {NAV.map((n) => (
                  <option key={n.id} value={n.id}>{n.label}</option>
                ))}
              </optgroup>
              <optgroup label="Avançado">
                {ADVANCED.map((n) => (
                  <option key={n.id} value={n.id}>{n.label}</option>
                ))}
              </optgroup>
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted" aria-hidden />
          </label>
        </div>
        <nav aria-label="Seções" className="w-[212px] shrink-0 overflow-y-auto border-r border-line px-3 py-3 max-md:hidden">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#/settings/${n.id}`}
              onClick={() => setCurrent(n.id)}
              className={cn(
                "flex h-[28px] items-center rounded-ctl px-2 text-[13px] transition-colors",
                current === n.id ? "bg-active text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
              )}
            >
              {n.label}
            </a>
          ))}
          <div className="mt-3 mb-1 px-2 text-[11.5px] font-medium text-ink-faint max-md:hidden">Avançado</div>
          {ADVANCED.map((n) => (
            <a
              key={n.id}
              href={`#/settings/${n.id}`}
              onClick={() => {
                setCurrent(n.id);
                setAdvanced(true);
              }}
              className={cn(
                "flex h-[28px] items-center rounded-ctl px-2 text-[13px] transition-colors",
                current === n.id ? "bg-active text-ink" : "text-ink-faint hover:bg-hover hover:text-ink",
              )}
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="max-w-[760px] px-10 py-6 max-md:px-4">
            <Section id="general" title="Geral">
              <Row label="Aparência" hint="Sistema acompanha o modo claro ou escuro do aparelho.">
                <Segmented
                  label="Tema da interface"
                  value={settings["appearance.theme"]}
                  onChange={async (v) => {
                    applyTheme(v);
                    await saveSetting(session, "appearance.theme", v);
                    await invalidate("settings");
                  }}
                  options={[
                    { value: "dark", label: "Escuro" },
                    { value: "light", label: "Claro" },
                    { value: "system", label: "Sistema" },
                  ]}
                />
              </Row>
              <Row label="Semana começa em" hint="Usado no heatmap, nas comparações semanais e no calendário.">
                <Segmented
                  label="Primeiro dia da semana"
                  value={settings["general.weekStartsOn"]}
                  onChange={async (v) => {
                    await saveSetting(session, "general.weekStartsOn", v);
                    await invalidate("settings");
                  }}
                  options={[
                    { value: 0, label: "Domingo" },
                    { value: 1, label: "Segunda" },
                  ]}
                />
              </Row>
              <Row label="Menu" hint="O menu curto mostra o essencial; as outras ferramentas ficam em Mais ferramentas. Nada é desligado.">
                <Segmented
                  label="Ferramentas no menu"
                  value={settings["nav.allTools"] ? "all" : "short"}
                  onChange={async (v) => {
                    await saveSetting(session, "nav.allTools", v === "all");
                    await invalidate("settings");
                  }}
                  options={[
                    { value: "short", label: "Essencial" },
                    { value: "all", label: "Todas as ferramentas" },
                  ]}
                />
              </Row>
              <Row label="Comunidade e vitrine online" hint="Busca no GitHub do IMUNIXX os destaques do mês e a vitrine da Loja, ao abrir o app e a cada 3 horas. Só baixa; nada seu é enviado.">
                <Segmented
                  label="Comunidade e vitrine online"
                  value={settings["community.online"] ? "on" : "off"}
                  onChange={async (v) => {
                    await saveSetting(session, "community.online", v === "on");
                    await invalidate("settings");
                  }}
                  options={[
                    { value: "on", label: "Ligado" },
                    { value: "off", label: "Desligado" },
                  ]}
                />
              </Row>
              <Row label="Ferramentas no menu" hint="Desmarque o que você não usa para deixar o menu limpo. Nada é apagado: a ferramenta continua na busca e volta quando você marcar de novo.">
                <div role="group" aria-label="Ferramentas visíveis no menu" className="flex flex-wrap gap-1.5">
                  {MODULES.filter((m) => HIDEABLE(m.id)).map((m) => {
                    const on = !settings["nav.hidden"].includes(m.id);
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={on}
                        onClick={async () => {
                          const hidden = settings["nav.hidden"];
                          await saveSetting(session, "nav.hidden", on ? [...hidden, m.id] : hidden.filter((x) => x !== m.id));
                          await invalidate("settings");
                        }}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
                          on ? "border-tally/60 bg-tally-soft text-ink" : "border-line text-ink-faint line-through decoration-ink-faint/60 hover:text-ink-muted",
                        )}
                      >
                        <Icon size={13} aria-hidden /> {m.name}
                      </button>
                    );
                  })}
                </div>
              </Row>
            </Section>
            <Section
              id="profile"
              title="Perfil do criador"
              description="Conte sobre o seu conteúdo uma vez. Os próximos recursos (metas, sugestões, análises) usam este perfil em vez de perguntar de novo."
            >
              <ProfileSection />
            </Section>
            <Section
              id="notifications"
              title="Notificações"
              description="Avisos discretos do que precisa da sua atenção. Escolha quais quer receber."
            >
              <NotificationsSection />
            </Section>
            <Section
              id="sync"
              title="Sincronização"
              description="O que você muda no celular aparece no computador, e o contrário também, pela sua própria conta Google."
            >
              <SyncSection />
            </Section>
            <Section
              id="ai"
              title="Conexões de IA"
              description="Opcional. Sem IA, todas as revisões e análises funcionam. Com uma IA conectada, o Preflight também escreve aberturas, sugere títulos e simula as personas do seu público, usando o seu perfil como contexto. Você vê o que é enviado antes de enviar."
            >
              <AiSection />
            </Section>
            {DIRECT_SEND && (
            <Section
              id="tiktok"
              title="TikTok"
              description="Como o Publisher entrega o vídeo pronto ao TikTok."
            >
              <TikTokSection />
            </Section>
            )}
            <Section id="help" title="Ajuda" description="Um passeio pelas telas principais e os atalhos que poupam cliques.">
              <HelpSection />
            </Section>
            <div className="mt-2 border-t border-line pt-6">
              <button
                type="button"
                onClick={() => setAdvanced(!advanced)}
                aria-expanded={advanced}
                className="flex w-full items-start gap-2 text-left"
              >
                <ChevronDown size={16} className={cn("mt-0.5 shrink-0 text-ink-faint transition-transform", !advanced && "-rotate-90")} aria-hidden />
                <span>
                  <span className="block text-[15px] font-semibold">Avançado</span>
                  <span className="block text-xs text-ink-faint">Atualizações, backup, exportar dados, recursos e custos, licença, avisos e sobre.</span>
                </span>
              </button>
            </div>
            {advanced && (
              <>
              <Section
                id="updates"
                title="Atualizações"
                description="Novas versões e módulos chegam sem custo. Você decide quando instalar."
              >
                <UpdatesBlock />
              </Section>
              <Section
                id="backup"
                title="Backup e restauração"
                description="Backups são cópias completas e verificadas do seu banco de dados. Restaurar nunca apaga nada sem antes guardar uma cópia do estado atual."
              >
                <BackupSection />
              </Section>
              <Section id="export" title="Exportar dados" description="Seus dados são seus. Leve tudo para onde quiser, a qualquer momento.">
                <ExportSection />
              </Section>
              <Section
                id="features"
                title="Recursos e custos"
                description="O IMUNIXX não tem mensalidade nem custos escondidos. Cada recurso diz se funciona só no seu computador ou se fala com algum serviço externo, e quem pagaria por isso."
              >
                <FeaturesSection />
              </Section>
              <Section id="license" title="Licença">
                <LicenseSection />
              </Section>
              <Section
                id="policy"
                title="Avisos e uso"
                description="O que o IMUNIXX faz e não faz, o que é sua responsabilidade e como seus dados são tratados."
              >
                <PolicySection />
              </Section>
              <Section id="about" title="Sobre o IMUNIXX">
                <AboutSection />
              </Section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
