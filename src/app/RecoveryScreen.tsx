import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { errorMessage } from "@/components/ui/Toast";
import { fmt } from "@/lib/time";
import { BACKUP_KIND_LABEL, describeBackup, native, type AppStatus } from "@/services/native";

/**
 * Shown when the local database cannot be opened (damaged file, or written by
 * a newer version). Nothing is deleted: the damaged file is kept aside.
 */
export function RecoveryScreen({ status, onRecovered }: { status: AppStatus; onRecovered: () => void }) {
  const backups = useQuery({ queryKey: ["recovery-backups"], queryFn: native.backupList });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore(path: string) {
    setBusy(true);
    setError(null);
    try {
      await native.backupRestore(path);
      onRecovered();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="w-full max-w-[560px]">
        <h1 className="condensed text-[24px] font-semibold">Não foi possível abrir seus dados</h1>
        <p className="mt-2 text-sm text-ink-muted first-letter:uppercase">
          {status.database.error?.replace(/^Banco de dados indisponível: /, "")}.
        </p>
        <p className="mt-2 text-sm text-ink-muted">
          Nenhum dado foi apagado. Restaure um backup para continuar: o arquivo atual será guardado ao lado, sem alterações.
        </p>
        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
        <div className="mt-6 rounded-panel border border-line">
          {backups.data && backups.data.length > 0 ? (
            <ul className="divide-y divide-line">
              {backups.data.slice(0, 8).map((b) => (
                <li key={b.path} className="flex items-center gap-4 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm tabular">{describeBackup(b)}</div>
                    <div className="mt-0.5 text-xs text-ink-faint tabular">
                      {fmt.dateTime(b.createdAt)} · {BACKUP_KIND_LABEL[b.kind]}
                    </div>
                  </div>
                  <Button size="sm" className="ml-auto" disabled={busy} onClick={() => void restore(b.path)}>
                    Restaurar este backup
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-sm text-ink-faint">Nenhum backup encontrado em {status.database.backupsDir}.</p>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <Button
            disabled={busy}
            onClick={async () => {
              const path = await native.pickBackupFile();
              if (path) void restore(path);
            }}
          >
            Escolher arquivo de backup…
          </Button>
          <Button variant="ghost" onClick={() => void native.revealInFolder(status.database.dbPath)}>
            Abrir pasta de dados
          </Button>
        </div>
      </div>
    </div>
  );
}
