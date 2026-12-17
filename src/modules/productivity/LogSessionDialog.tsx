import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Label } from "@/components/ui/Field";
import { StageGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { zonedDate } from "@/lib/zoned";
import { listBoard } from "@/services/repos/content";
import { logWorkSession, SESSION_KINDS, type SessionKind } from "@/services/repos/productivity";
import { DateField, TimeField } from "@/modules/content/fields";
import { propButton } from "@/modules/content/pickers";

const QUICK = [15, 30, 45, 60, 90, 120];

export const durationLabel = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** Content still in the works, for linking a session to it. */
function ContentPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const session = useSession();
  const [query, setQuery] = useState("");
  const board = useQuery({ queryKey: [...qk.content, "board", "session-picker"], queryFn: () => listBoard(session) });
  const items = (board.data ?? []).filter((c) => c.stage !== "published");
  const chosen = (board.data ?? []).find((c) => c.id === value);
  const q = query.trim().toLowerCase();
  const shown = items.filter((c) => !q || c.title.toLowerCase().includes(q)).slice(0, 30);
  return (
    <div className="flex items-center gap-1">
      <Popover
        width={320}
        trigger={({ toggle }) => (
          <button type="button" onClick={toggle} className={cn(propButton, "-ml-2 max-w-[300px]")}>
            {chosen ? (
              <>
                <StageGlyph stage={chosen.stage} />
                <span className="truncate">{chosen.title}</span>
              </>
            ) : (
              <span className="text-ink-faint">Nenhum conteúdo</span>
            )}
            <ChevronDown size={12} className="shrink-0 text-ink-faint" />
          </button>
        )}
      >
        {(close) => (
          <div>
            <input
              data-autofocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar conteúdo"
              aria-label="Buscar conteúdo"
              className="mb-1 h-8 w-full rounded-[6px] bg-transparent px-2 text-sm outline-none placeholder:text-ink-faint"
            />
            <div className="max-h-[260px] overflow-y-auto">
              {shown.length === 0 && <p className="px-2 py-2 text-xs text-ink-faint">Nenhum conteúdo em andamento.</p>}
              {shown.map((c) => (
                <MenuItem
                  key={c.id}
                  active={c.id === value}
                  icon={<StageGlyph stage={c.stage} />}
                  onSelect={() => {
                    onChange(c.id);
                    setQuery("");
                    close();
                  }}
                >
                  {c.title}
                </MenuItem>
              ))}
            </div>
          </div>
        )}
      </Popover>
      {chosen && (
        <button
          type="button"
          aria-label="Desvincular conteúdo"
          onClick={() => onChange(null)}
          className="grid size-6 place-items-center rounded-ctl text-ink-faint hover:bg-hover hover:text-ink"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

export function LogSessionDialog({
  open,
  onClose,
  initialDate,
  initialContentId,
}: {
  open: boolean;
  onClose: () => void;
  initialDate?: string;
  initialContentId?: string;
}) {
  const session = useSession();
  const invalidate = useInvalidate();
  const today = zonedDate(session.now(), session.tz());
  const [kind, setKind] = useState<SessionKind>("editing");
  const [minutes, setMinutes] = useState<number | null>(60);
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(today);
  const [start, setStart] = useState<number | null>(null);
  const [contentId, setContentId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(initialDate ?? zonedDate(session.now(), session.tz()));
    setContentId(initialContentId ?? null);
    setStart(null);
    setNote("");
    setCustom("");
    setMinutes(60);
    setError(null);
  }, [open, initialDate, initialContentId, session]);

  function parseCustom(v: string): number | null {
    // "90", "1h30", "1:30", "2h"
    const t = v.trim().toLowerCase().replace(/\s+/g, "");
    if (!t) return null;
    let m = /^(\d{1,2})[h:](\d{1,2})?(min|m)?$/.exec(t);
    if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
    m = /^(\d{1,4})(min|m)?$/.exec(t);
    if (m) return Number(m[1]);
    return NaN;
  }

  async function submit() {
    const total = custom ? parseCustom(custom) : minutes;
    if (total == null || Number.isNaN(total)) {
      setError("Informe a duração, por exemplo 45 ou 1h30.");
      return;
    }
    try {
      await logWorkSession(session, { kind, minutes: total, date, startMinutes: start, contentId, note });
      await invalidate("activities", "productivity");
      toast.ok(`Sessão de ${durationLabel(total)} registrada`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width={540}
      title="Registrar sessão de trabalho"
      description="Anote o tempo que você dedicou. Nada é cronometrado nem monitorado: só conta o que você registrar."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
            Registrar sessão
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset>
          <legend className="mb-1.5 text-xs text-ink-muted">O que você fez</legend>
          <div role="radiogroup" className="grid grid-cols-3 gap-1">
            {SESSION_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={kind === k.id}
                data-autofocus={kind === k.id ? true : undefined}
                onClick={() => setKind(k.id)}
                className={cn(
                  "h-8 truncate rounded-ctl border px-2.5 text-left text-sm transition-colors",
                  kind === k.id ? "border-line-strong bg-active text-ink" : "border-transparent text-ink-muted hover:bg-hover hover:text-ink",
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-xs text-ink-muted">Duração</legend>
          <div className="flex flex-wrap items-center gap-1">
            {QUICK.map((q) => (
              <button
                key={q}
                type="button"
                aria-pressed={!custom && minutes === q}
                onClick={() => {
                  setMinutes(q);
                  setCustom("");
                  setError(null);
                }}
                className={cn(
                  "h-7 rounded-ctl border px-2.5 text-xs tabular transition-colors",
                  !custom && minutes === q ? "border-line-strong bg-active text-ink" : "border-line text-ink-muted hover:text-ink",
                )}
              >
                {durationLabel(q)}
              </button>
            ))}
            <div className="w-[96px]">
              <Input
                aria-label="Outra duração"
                placeholder="Outra"
                value={custom}
                onChange={(e) => {
                  setCustom(e.target.value);
                  setError(null);
                }}
                className="h-7 text-xs"
              />
            </div>
          </div>
        </fieldset>

        <div className="space-y-1">
          <div className="flex h-8 items-center gap-3">
            <span className="w-24 shrink-0 text-xs text-ink-muted">Dia</span>
            <DateField label="Dia da sessão" value={date} max={today} onCommit={(d) => d && setDate(d)} className="-ml-2" />
            <TimeField immediate label="Início" value={start} onCommit={setStart} />
            {start == null && <span className="text-xs text-ink-faint">horário opcional</span>}
          </div>
          <div className="flex h-8 items-center gap-3">
            <span className="w-24 shrink-0 text-xs text-ink-muted">Conteúdo</span>
            <ContentPicker value={contentId} onChange={setContentId} />
          </div>
        </div>

        <div>
          <Label htmlFor="session-note">Nota (opcional)</Label>
          <Input id="session-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: cortes do episódio 12" />
        </div>

        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
