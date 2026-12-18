import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderOpen, Plus, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { IconButton } from "@/components/ui/Button";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { linkAsset, listAssets, unlinkAsset } from "@/services/repos/assets";

/** Library files used by a content, in the content's inspector. */
export function ContentAssetsProp({ contentId }: { contentId: string }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [term, setTerm] = useState("");
  const linked = useQuery({ queryKey: [...qk.assets, "for", contentId], queryFn: () => listAssets(session, { contentId }) });
  const all = useQuery({ queryKey: [...qk.assets, "list", {}], queryFn: () => listAssets(session) });

  async function run(fn: () => Promise<void>) {
    try {
      await fn();
      await invalidate("assets");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const ids = new Set((linked.data ?? []).map((a) => a.id));
  const t = term.trim().toLocaleLowerCase();
  const options = (all.data ?? []).filter((a) => !ids.has(a.id) && (!t || a.name.toLocaleLowerCase().includes(t))).slice(0, 8);

  return (
    <div className="flex min-h-[32px] items-start py-1">
      <div className="w-[92px] shrink-0 pt-1 text-xs text-ink-faint">Biblioteca</div>
      <div className="min-w-0 flex-1">
        {(linked.data ?? []).map((a) => (
          <div key={a.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigate({ module: "assets", item: a.id })}
              className={`-ml-2 min-w-0 flex-1 truncate rounded-ctl px-2 py-1 text-left text-sm hover:bg-hover ${a.missing ? "text-danger" : ""}`}
              title={a.missing ? "Arquivo não encontrado" : a.name}
            >
              {a.name}
            </button>
            <IconButton label={`Desvincular ${a.name}`} onClick={() => void run(() => unlinkAsset(session, contentId, a.id))}>
              <X size={12} />
            </IconButton>
          </div>
        ))}
        <Popover
          width={300}
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm text-ink-muted hover:bg-hover hover:text-ink"
            >
              <Plus size={13} /> Ligar arquivo da biblioteca
            </button>
          )}
        >
          {(close) => (
            <div className="p-1">
              {(all.data ?? []).length === 0 ? (
                <div className="p-2 text-xs text-ink-muted">
                  A biblioteca está vazia.
                  <button
                    type="button"
                    onClick={() => (close(), navigate({ module: "assets" }))}
                    className="mt-2 flex items-center gap-1.5 text-tally hover:underline"
                  >
                    <FolderOpen size={13} /> Abrir o Asset Manager
                  </button>
                </div>
              ) : (
                <>
                  <input
                    data-autofocus
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    placeholder="Buscar na biblioteca"
                    aria-label="Buscar na biblioteca"
                    className="mb-1 h-[28px] w-full rounded-ctl border border-line bg-transparent px-2 text-sm outline-none focus:border-line-strong"
                  />
                  {options.length === 0 && <p className="px-2 py-2 text-xs text-ink-faint">Nada encontrado.</p>}
                  {options.map((a) => (
                    <MenuItem
                      key={a.id}
                      onSelect={() => {
                        close();
                        setTerm("");
                        void run(() => linkAsset(session, contentId, a.id));
                      }}
                    >
                      {a.name}
                    </MenuItem>
                  ))}
                </>
              )}
            </div>
          )}
        </Popover>
      </div>
    </div>
  );
}
