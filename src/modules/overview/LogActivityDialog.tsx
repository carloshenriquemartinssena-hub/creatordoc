import { useEffect, useState } from "react";
import { useInvalidate } from "@/app/queries";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Label } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { localDate } from "@/lib/time";
import { ACTIVITY_LABEL, logManualActivity, type ActivityType } from "@/services/repos/activities";

const TYPES: { type: ActivityType; hint: string }[] = [
  { type: "idea_created", hint: "Anotou ou desenvolveu ideias" },
  { type: "content_in_production", hint: "Roteirizou, gravou ou editou" },
  { type: "content_published", hint: "Publicou em alguma plataforma" },
  { type: "content_distributed", hint: "Repostou, cortou ou divulgou" },
  { type: "manual", hint: "Qualquer outro trabalho de criação" },
];

export function LogActivityDialog({
  open,
  onClose,
  initialDate,
}: {
  open: boolean;
  onClose: () => void;
  initialDate?: string;
}) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [type, setType] = useState<ActivityType>("content_in_production");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(localDate());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle("");
      setError(null);
      setDate(initialDate ?? localDate());
    }
  }, [open, initialDate]);

  async function submit() {
    try {
      await logManualActivity(session, { type, title, date });
      await invalidate("activities", "stats");
      toast.ok("Atividade registrada");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Registrar atividade"
      description="Trabalho feito fora do CreatorDoc também conta para o seu heatmap."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
            Registrar atividade
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset>
          <legend className="mb-1.5 text-xs text-ink-muted">Tipo</legend>
          <div className="space-y-px" role="radiogroup">
            {TYPES.map((t) => (
              <label
                key={t.type}
                className={cn(
                  "flex h-9 cursor-pointer items-center gap-3 rounded-ctl px-2.5 transition-colors",
                  type === t.type ? "bg-active" : "hover:bg-hover",
                )}
              >
                <input
                  type="radio"
                  name="activity-type"
                  checked={type === t.type}
                  onChange={() => setType(t.type)}
                  className="accent-[var(--color-tally)]"
                />
                <span className="w-44 text-sm text-ink">{ACTIVITY_LABEL[t.type]}</span>
                <span className="text-xs text-ink-faint">{t.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-[1fr_150px] gap-3">
          <div>
            <Label htmlFor="act-title">O que você fez</Label>
            <Input
              id="act-title"
              data-autofocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              placeholder="Ex.: Gravei o episódio 12"
            />
          </div>
          <div>
            <Label htmlFor="act-date">Dia</Label>
            <Input id="act-date" type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value)} />
          </div>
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
