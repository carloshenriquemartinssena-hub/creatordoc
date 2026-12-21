import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  File as FileIcon,
  FolderSearch,
  Image,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Stamp,
  Trash2,
  X,
} from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { AutoTextarea } from "@/components/ui/Field";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { TagInput } from "@/components/ui/TagInput";
import { errorMessage, toast } from "@/components/ui/Toast";
import { useAutosave } from "@/hooks/useAutosave";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { isPhoneFile } from "@/lib/files";
import { isAndroidApp, isDesktop, native } from "@/services/native";

// The app (computer or phone) reads the person's files where they are; on the
// phone they are content addresses with a lasting permission (docs/ANDROID.md).
const nativeFiles = isDesktop;
import {
  ASSET_KIND_LABEL,
  ASSET_KINDS,
  BROWSER_PATH_PREFIX,
  addAssets,
  assetContents,
  assetSummary,
  assetTagNames,
  getAsset,
  linkAsset,
  listAssets,
  recordFileCheck,
  relocateAsset,
  removeAsset,
  restoreAsset,
  setAssetTags,
  unlinkAsset,
  updateAsset,
  type Asset,
  type AssetFilter,
  type AssetKind,
  type FileFacts,
} from "@/services/repos/assets";
import { listBoard } from "@/services/repos/content";

const KIND_ICON: Record<AssetKind, typeof FileIcon> = {
  video: FileVideo,
  image: FileImage,
  thumbnail: Image,
  audio: FileAudio,
  logo: Stamp,
  document: FileText,
  reference: Link2,
  other: FileIcon,
};

function KindIcon({ kind, size = 15 }: { kind: AssetKind; size?: number }) {
  const Icon = KIND_ICON[kind];
  return <Icon size={size} strokeWidth={1.75} className="shrink-0 text-ink-faint" aria-hidden />;
}

const inBrowser = (a: Asset) => a.path.startsWith(BROWSER_PATH_PREFIX);

async function readFacts(path: string): Promise<FileFacts & { exists: boolean }> {
  const info = await native.fileInfo(path);
  return {
    path,
    ...(info.name ? { name: info.name } : {}),
    exists: info.exists && info.isFile,
    sizeBytes: info.exists ? info.sizeBytes : null,
    modifiedAt: info.modifiedAt,
  };
}

/**
 * Looks for every listed file of this kind of device (paths on the computer,
 * content addresses on the phone): a file added on the other device is never
 * marked missing here. Only what changed is written.
 */
async function checkFiles(session: ReturnType<typeof useSession>, assets: Asset[]): Promise<number> {
  const targets = assets.filter((a) => !inBrowser(a) && isPhoneFile(a.path) === isAndroidApp);
  const results: (FileFacts & { id: string; exists: boolean })[] = [];
  for (let i = 0; i < targets.length; i += 16) {
    const batch = targets.slice(i, i + 16);
    const facts = await Promise.all(batch.map((a) => readFacts(a.path).catch(() => ({ path: a.path, exists: false }))));
    batch.forEach((a, j) => results.push({ id: a.id, ...facts[j]! }));
  }
  return recordFileCheck(session, results);
}

function useAddFiles() {
  const session = useSession();
  const invalidate = useInvalidate();
  const input = useRef<HTMLInputElement>(null);

  async function save(files: FileFacts[]) {
    if (!files.length) return;
    try {
      const r = await addAssets(session, files);
      await invalidate("assets");
      const parts = [];
      if (r.added.length) parts.push(fmt.count(r.added.length, "arquivo adicionado", "arquivos adicionados"));
      if (r.alreadyListed.length) parts.push(`${fmt.count(r.alreadyListed.length, "já estava", "já estavam")} na biblioteca`);
      toast.ok(parts.join(" · "));
      if (r.added.length === 1) navigate({ module: "assets", item: r.added[0] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function pick() {
    if (!isDesktop) return input.current?.click();
    try {
      const paths = await native.pickFiles();
      await save(await Promise.all(paths.map((p) => readFacts(p).catch(() => ({ path: p })))));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const browserInput = isDesktop ? null : (
    <input
      ref={input}
      type="file"
      multiple
      hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        void save(files.map((f) => ({ path: `${BROWSER_PATH_PREFIX}${f.name}`, name: f.name, sizeBytes: f.size, modifiedAt: f.lastModified })));
      }}
    />
  );
  return { pick, browserInput };
}

function RailItem({ active, onClick, icon, label, count, tone }: {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  label: string;
  count?: number;
  tone?: "danger";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-[28px] w-full items-center gap-2 rounded-ctl px-2 text-left text-[13px] transition-colors max-md:w-auto max-md:whitespace-nowrap",
        active ? "bg-active text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
      )}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {count !== undefined && count > 0 && (
        <span className={cn("text-xs tabular", tone === "danger" ? "text-danger" : "text-ink-faint")}>{count}</span>
      )}
    </button>
  );
}

function AssetRow({ asset, selected, onSelect }: { asset: Asset; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        data-asset={asset.id}
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex h-10 w-full items-center gap-3 border-b border-line/60 px-5 text-left transition-colors",
          selected ? "bg-active" : "hover:bg-hover",
        )}
      >
        <KindIcon kind={asset.kind} />
        <span className={cn("min-w-0 flex-1 truncate text-sm", asset.missing ? "text-ink-muted" : "text-ink")}>{asset.name}</span>
        {asset.missing && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-danger">
            <AlertTriangle size={12} aria-hidden /> Ausente
          </span>
        )}
        {asset.tags.slice(0, 2).map((t) => (
          <span key={t} className="hidden shrink-0 rounded-chip bg-active px-1.5 py-px text-[11px] text-ink-muted @min-[700px]:inline">
            {t}
          </span>
        ))}
        {asset.contentCount > 0 && (
          <span className="hidden shrink-0 text-xs text-ink-faint @min-[560px]:inline">
            {fmt.count(asset.contentCount, "conteúdo", "conteúdos")}
          </span>
        )}
        <span className="w-[54px] shrink-0 text-right font-mono text-[11px] text-ink-faint uppercase">{asset.ext}</span>
        <span className="w-[72px] shrink-0 text-right text-xs text-ink-faint tabular">
          {asset.sizeBytes != null ? fmt.bytes(asset.sizeBytes) : "—"}
        </span>
      </button>
    </li>
  );
}

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[32px] items-center">
      <div className="w-[92px] shrink-0 text-xs text-ink-faint">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function AssetInspector({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const contents = useQuery({ queryKey: [...qk.assets, "contents", asset.id], queryFn: () => assetContents(session, asset.id) });
  const board = useQuery({ queryKey: [...qk.content, "board-all"], queryFn: () => listBoard(session) });
  const tags = useQuery({ queryKey: [...qk.assets, "tags"], queryFn: () => assetTagNames(session) });
  const [contentSearch, setContentSearch] = useState("");

  const name = useAutosave(asset.id, asset.name, async (v) => {
    await updateAsset(session, asset.id, { name: v }).catch((e) => (toast.error(errorMessage(e)), Promise.reject(e)));
    await invalidate("assets");
  });
  const notes = useAutosave(asset.id, asset.notes, async (v) => {
    await updateAsset(session, asset.id, { notes: v });
    await invalidate("assets");
  });

  async function run(fn: () => Promise<unknown>, done?: string) {
    try {
      await fn();
      await invalidate("assets");
      if (done) toast.ok(done);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function remove() {
    try {
      const when = await removeAsset(session, asset.id);
      await invalidate("assets");
      onClose();
      toast.ok("Removido da biblioteca. O arquivo continua no seu computador.", {
        label: "Desfazer",
        run: () =>
          void restoreAsset(session, asset.id, when)
            .then(() => invalidate("assets"))
            .then(() => navigate({ module: "assets", item: asset.id }))
            .catch((e) => toast.error(errorMessage(e))),
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function relocate() {
    const path = await native.pickAnyFile();
    if (!path) return;
    await run(async () => relocateAsset(session, asset.id, await readFacts(path)), "Arquivo encontrado");
  }

  const linked = new Set((contents.data ?? []).map((c) => c.id));
  const term = contentSearch.trim().toLocaleLowerCase();
  const candidates = (board.data ?? []).filter((c) => !linked.has(c.id) && (!term || c.title.toLocaleLowerCase().includes(term))).slice(0, 8);
  const browser = inBrowser(asset);

  return (
    <aside aria-label="Detalhes do arquivo" className="flex w-[420px] shrink-0 flex-col border-l border-line bg-canvas max-md:fixed max-md:inset-x-0 max-md:top-12 max-md:bottom-0 max-md:z-20 max-md:w-full max-md:border-l-0">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-3">
        <span className="pl-1 text-xs text-ink-faint">Adicionado {fmt.relative(asset.createdAt)}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {nativeFiles && !browser && (isPhoneFile(asset.path) === isAndroidApp) && (
            <IconButton
              label={isAndroidApp ? "Abrir o arquivo" : "Mostrar na pasta"}
              onClick={() => void native.revealInFolder(asset.path).catch((e) => toast.error(errorMessage(e)))}
            >
              <FolderSearch size={14} />
            </IconButton>
          )}
          <IconButton label="Remover da biblioteca" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton label="Fechar" onClick={onClose}>
            <X size={15} />
          </IconButton>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-8">
        <AutoTextarea
          aria-label="Nome"
          value={name.value}
          minRows={1}
          onChange={(e) => name.onChange(e.target.value.replace(/\n/g, " "))}
          onBlur={() => void name.flush().catch(() => {})}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLElement).blur())}
          className="condensed text-[20px] leading-snug font-semibold tracking-[-0.01em] break-all"
        />

        {asset.missing && (
          <div className="mt-3 rounded-panel border border-danger/40 bg-danger/10 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium text-danger">
              <AlertTriangle size={14} aria-hidden /> Arquivo não encontrado
            </div>
            <p className="mt-1 text-ink-muted">
              Ele foi movido, renomeado ou está num disco desconectado. Nada foi apagado: aponte para o novo lugar.
            </p>
            {nativeFiles && (
              <Button size="sm" className="mt-2" onClick={() => void relocate()}>
                Localizar arquivo
              </Button>
            )}
          </div>
        )}

        <div className="mt-4 space-y-0.5">
          <Prop label="Tipo">
            <Popover
              width={200}
              trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm hover:bg-hover">
                  <KindIcon kind={asset.kind} size={14} />
                  {ASSET_KIND_LABEL[asset.kind]}
                </button>
              )}
            >
              {(close) =>
                ASSET_KINDS.map((k) => (
                  <MenuItem
                    key={k}
                    active={k === asset.kind}
                    icon={<KindIcon kind={k} size={14} />}
                    onSelect={() => {
                      close();
                      if (k !== asset.kind) void run(() => updateAsset(session, asset.id, { kind: k }));
                    }}
                  >
                    {ASSET_KIND_LABEL[k]}
                  </MenuItem>
                ))
              }
            </Popover>
          </Prop>
          <Prop label="Tamanho">
            <span className="text-sm tabular">{asset.sizeBytes != null ? fmt.bytes(asset.sizeBytes) : "Desconhecido"}</span>
          </Prop>
          <Prop label="Formato">
            <span className="font-mono text-xs uppercase">{asset.ext || "—"}</span>
          </Prop>
          {asset.modifiedAt != null && (
            <Prop label="Modificado">
              <span className="text-sm">{fmt.dateTime(asset.modifiedAt)}</span>
            </Prop>
          )}
          <Prop label="Tags">
            <TagInput
              value={asset.tags}
              suggestions={(tags.data ?? []).map((t) => t.name)}
              onChange={(v) => void run(() => setAssetTags(session, asset.id, v))}
              aria-label="Tags do arquivo"
            />
          </Prop>
        </div>

        <div className="mt-5">
          <div className="text-xs text-ink-faint">Onde está</div>
          <p className="mt-1 font-mono text-[12px] break-all text-ink-muted">
            {browser ? asset.path.slice(BROWSER_PATH_PREFIX.length) : isPhoneFile(asset.path) ? `No celular: ${asset.name}` : asset.path}
          </p>
          {isPhoneFile(asset.path) && !isAndroidApp && (
            <p className="mt-1 text-xs text-ink-faint">Este arquivo foi adicionado no celular e continua lá; abra-o pelo IMUNIXX do celular.</p>
          )}
          {browser && (
            <p className="mt-1 text-xs text-ink-faint">
              Adicionado na pré-visualização do navegador, que não informa a pasta do arquivo. No app para Windows o caminho completo
              fica guardado e o arquivo é conferido.
            </p>
          )}
          {!browser && asset.checkedAt && <p className="mt-1 text-xs text-ink-faint">Conferido {fmt.relative(asset.checkedAt)}</p>}
        </div>

        <div className="mt-6">
          <div className="text-xs text-ink-faint">Usado em</div>
          {contents.data && contents.data.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5">
              {contents.data.map((c) => (
                <li key={c.id} className="group flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate({ module: "production", item: c.id })}
                    className="min-w-0 flex-1 truncate rounded-ctl px-2 py-1 -ml-2 text-left text-sm hover:bg-hover"
                  >
                    {c.title}
                  </button>
                  <IconButton label={`Desvincular de ${c.title}`} onClick={() => void run(() => unlinkAsset(session, c.id, asset.id))}>
                    <X size={13} />
                  </IconButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-ink-muted">Ainda não está ligado a nenhum conteúdo.</p>
          )}
          <Popover
            width={300}
            trigger={({ toggle }) => (
              <Button size="sm" variant="ghost" className="mt-2 -ml-2" icon={<Plus size={13} />} onClick={toggle}>
                Usar em um conteúdo
              </Button>
            )}
          >
            {(close) => (
              <div className="p-1">
                <input
                  data-autofocus
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  placeholder="Buscar conteúdo"
                  aria-label="Buscar conteúdo"
                  className="mb-1 h-[28px] w-full rounded-ctl border border-line bg-transparent px-2 text-sm outline-none focus:border-line-strong"
                />
                {candidates.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-ink-faint">Nenhum conteúdo encontrado.</p>
                ) : (
                  candidates.map((c) => (
                    <MenuItem
                      key={c.id}
                      onSelect={() => {
                        close();
                        setContentSearch("");
                        void run(() => linkAsset(session, c.id, asset.id), `Ligado a "${c.title}"`);
                      }}
                    >
                      {c.title}
                    </MenuItem>
                  ))
                )}
              </div>
            )}
          </Popover>
        </div>

        <div className="mt-6">
          <div className="text-xs text-ink-faint">Observações</div>
          <AutoTextarea
            aria-label="Observações"
            value={notes.value}
            minRows={3}
            onChange={(e) => notes.onChange(e.target.value)}
            onBlur={() => void notes.flush().catch(() => {})}
            placeholder="Licença da música, de onde veio a imagem, versão final..."
            className="mt-1 text-sm"
          />
        </div>
      </div>
    </aside>
  );
}

export function AssetManager() {
  const session = useSession();
  const invalidate = useInvalidate();
  const route = useRoute();
  const selectedId = route.item ?? null;
  const [kind, setKind] = useState<AssetKind | null>(null);
  const [missingOnly, setMissingOnly] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [checking, setChecking] = useState(false);
  const { pick, browserInput } = useAddFiles();

  const filter: AssetFilter = { search: deferred, kind: kind ?? undefined, missingOnly, tag: tag ?? undefined };
  const assets = useQuery({
    queryKey: [...qk.assets, "list", filter],
    queryFn: () => listAssets(session, filter),
    placeholderData: keepPreviousData,
  });
  const summary = useQuery({ queryKey: [...qk.assets, "summary"], queryFn: () => assetSummary(session) });
  const tags = useQuery({ queryKey: [...qk.assets, "tags"], queryFn: () => assetTagNames(session) });
  const selected = useQuery({
    queryKey: [...qk.assets, "one", selectedId],
    queryFn: () => getAsset(session, selectedId!),
    enabled: !!selectedId,
  });
  const list = useMemo(() => assets.data ?? [], [assets.data]);
  const select = (id: string | null) => navigate({ module: "assets", item: id ?? undefined });

  async function check(quiet = false) {
    if (!nativeFiles) return;
    setChecking(true);
    try {
      const all = await listAssets(session);
      const changed = await checkFiles(session, all);
      await invalidate("assets");
      if (!quiet) toast.ok(changed ? fmt.count(changed, "arquivo mudou", "arquivos mudaram") : "Todos os arquivos conferidos");
    } catch (e) {
      if (!quiet) toast.error(errorMessage(e));
    } finally {
      setChecking(false);
    }
  }

  // Each visit looks for moved or deleted files, quietly.
  useEffect(() => {
    void check(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s = summary.data;
  const filtered = !!(kind || missingOnly || tag || deferred.trim());

  return (
    <div className="flex h-full flex-col">
      {browserInput}
      <PageHeader title="Asset Manager" meta={s ? `${fmt.count(s.total, "arquivo", "arquivos")} · ${fmt.bytes(s.bytes)}` : undefined}>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar arquivos"
            aria-label="Buscar arquivos"
            className="h-[30px] w-[240px] rounded-ctl border border-line bg-transparent pr-3 pl-8 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong max-md:w-full"
          />
        </div>
        {nativeFiles && (
          <Button variant="ghost" icon={<RefreshCw size={14} className={cn(checking && "animate-spin")} />} disabled={checking} onClick={() => void check()}>
            Conferir arquivos
          </Button>
        )}
        <Button variant="primary" icon={<Plus size={14} />} onClick={() => void pick()}>
          Adicionar arquivos
        </Button>
      </PageHeader>

      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <nav
          aria-label="Filtros"
          className="w-[212px] shrink-0 overflow-y-auto border-r border-line px-3 py-3 max-md:flex max-md:w-full max-md:items-center max-md:gap-1 max-md:overflow-x-auto max-md:overflow-y-hidden max-md:border-r-0 max-md:border-b max-md:px-4 max-md:py-2 max-md:[&>*]:shrink-0"
        >
          <RailItem active={!kind && !missingOnly && !tag} onClick={() => (setKind(null), setMissingOnly(false), setTag(null))} label="Todos" count={s?.total} />
          <RailItem
            active={missingOnly}
            onClick={() => setMissingOnly(!missingOnly)}
            icon={<AlertTriangle size={13} className="text-ink-faint" />}
            label="Ausentes"
            count={s?.missing}
            tone="danger"
          />
          <div className="mt-4 mb-1 px-2 text-[11.5px] font-medium text-ink-faint max-md:hidden">Tipo</div>
          {ASSET_KINDS.filter((k) => (s?.byKind[k] ?? 0) > 0 || k === kind).map((k) => (
            <RailItem
              key={k}
              active={kind === k}
              onClick={() => setKind(kind === k ? null : k)}
              icon={<KindIcon kind={k} size={13} />}
              label={ASSET_KIND_LABEL[k]}
              count={s?.byKind[k]}
            />
          ))}
          {tags.data && tags.data.length > 0 && (
            <>
              <div className="mt-4 mb-1 px-2 text-[11.5px] font-medium text-ink-faint max-md:hidden">Tags</div>
              <div className="flex flex-wrap gap-1 px-2 max-md:flex-nowrap max-md:[&>*]:shrink-0">
                {tags.data.slice(0, 24).map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    aria-pressed={tag === t.name}
                    onClick={() => setTag(tag === t.name ? null : t.name)}
                    className={cn(
                      "h-[22px] rounded-chip px-1.5 text-[11.5px] transition-colors",
                      tag === t.name ? "bg-tally-soft text-tally" : "bg-active text-ink-muted hover:text-ink",
                    )}
                  >
                    #{t.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </nav>

        <section aria-label="Arquivos" className="@container flex min-w-0 flex-1 flex-col">
          {assets.isSuccess && list.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-8">
              {!filtered ? (
                <div className="max-w-md text-center">
                  <h2 className="condensed text-[20px] font-semibold">Sua biblioteca de arquivos</h2>
                  <p className="mt-2 text-sm text-ink-muted">
                    Vídeos brutos, capas, músicas, logos e roteiros num lugar só. O IMUNIXX guarda só onde cada arquivo está: nada é
                    copiado nem duplicado, e ele avisa quando um arquivo some da pasta.
                  </p>
                  <Button variant="primary" className="mt-5" icon={<Plus size={14} />} onClick={() => void pick()}>
                    Adicionar arquivos
                  </Button>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm text-ink-muted">Nenhum arquivo corresponde a este filtro.</p>
                  <Button className="mt-4" onClick={() => (setSearch(""), setKind(null), setMissingOnly(false), setTag(null))}>
                    Limpar filtros
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <ul className="flex-1 overflow-y-auto">
              {list.map((a) => (
                <AssetRow key={a.id} asset={a} selected={a.id === selectedId} onSelect={() => select(a.id)} />
              ))}
            </ul>
          )}
        </section>

        {selectedId && selected.data && <AssetInspector asset={selected.data} onClose={() => select(null)} />}
      </div>
    </div>
  );
}
