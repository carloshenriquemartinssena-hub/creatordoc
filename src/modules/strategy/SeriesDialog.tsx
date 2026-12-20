import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, Input, Label } from "@/components/ui/Field";
import { PlatformMark } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { PLATFORM_FORMATS, PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import { getProfile } from "@/services/repos/profile";
import { createSeriesPlan, updateSeriesPlan, type SeriesPlan } from "@/services/repos/series";

/** Creates a series plan, or edits one. Only the name is required. */
export function SeriesDialog({ open, onClose, plan }: { open: boolean; onClose: () => void; plan?: SeriesPlan }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session), enabled: open && !plan });
  const [name, setName] = useState("");
  const [objective, setObjective] = useState("");
  const [audience, setAudience] = useState("");
  const [description, setDescription] = useState("");
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [format, setFormat] = useState("");
  const [cadence, setCadence] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? "");
    setObjective(plan?.objective ?? "");
    setAudience(plan?.audience ?? "");
    setDescription(plan?.description ?? "");
    setPlatform(plan?.platform ?? null);
    setFormat(plan?.format ?? "");
    setCadence(plan?.cadenceDays ? String(plan.cadenceDays) : "");
    setError(null);
  }, [open, plan]);

  async function submit() {
    const cadenceDays = cadence.trim() ? Number(cadence) : null;
    if (cadenceDays !== null && (!Number.isInteger(cadenceDays) || cadenceDays < 1 || cadenceDays > 90)) {
      setError("A cadência vai de 1 a 90 dias.");
      return;
    }
    setSaving(true);
    try {
      const input = { name, objective, audience, description, platform, format, cadenceDays };
      if (plan) {
        await updateSeriesPlan(session, plan.id, input);
        toast.ok("Série atualizada");
      } else {
        const id = await createSeriesPlan(session, input);
        toast.ok("Série criada");
        navigate({ module: "strategy", item: `series:${id}` });
      }
      await invalidate("strategy", "ideas", "content");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const audienceHint = !plan && profile.data?.audience ? profile.data.audience : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={plan ? "Plano da série" : "Nova série"}
      description={plan ? undefined : "Uma série reúne episódios com o mesmo objetivo. Só o nome é obrigatório; o resto ajuda a planejar."}
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={saving || !name.trim()} onClick={() => void submit()}>
            {plan ? "Salvar" : "Criar série"}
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
        <div>
          <Label htmlFor="series-name">Nome</Label>
          <Input id="series-name" data-autofocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Pão em 5 dias" />
        </div>
        <div>
          <Label htmlFor="series-objective">Objetivo</Label>
          <AutoTextarea
            id="series-objective"
            minRows={1}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="O que quem assistir a série inteira vai saber ou conseguir fazer"
          />
        </div>
        <div>
          <Label htmlFor="series-audience">Público</Label>
          <AutoTextarea
            id="series-audience"
            minRows={1}
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            placeholder={audienceHint ? `Do seu perfil: ${audienceHint}` : "Para quem é esta série"}
          />
          {audienceHint && !audience && (
            <button type="button" className="mt-1 text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setAudience(audienceHint)}>
              Usar o público do perfil
            </button>
          )}
        </div>

        <section className="grid grid-cols-[minmax(0,1fr)_120px] gap-4 max-md:grid-cols-1">
          <div>
            <h3 className="mb-1.5 text-xs text-ink-muted">Plataforma principal</h3>
            <div role="radiogroup" aria-label="Plataforma principal" className="flex rounded-ctl border border-line p-0.5">
              {[null, ...PLATFORMS].map((p) => (
                <button
                  key={p ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={platform === p}
                  onClick={() => {
                    setPlatform(p);
                    if (!p || !PLATFORM_FORMATS[p].some((f) => f.id === format)) setFormat("");
                  }}
                  className={cn(
                    "flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-[4px] text-xs transition-colors",
                    platform === p ? "bg-active text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {p && <PlatformMark platform={p} muted={platform !== p} />}
                  {p ? PLATFORM_LABEL[p] : "Várias"}
                </button>
              ))}
            </div>
            {platform && (
              <div role="radiogroup" aria-label="Formato" className="mt-2 flex flex-wrap gap-1">
                {PLATFORM_FORMATS[platform].map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    role="radio"
                    aria-checked={format === x.id}
                    onClick={() => setFormat(format === x.id ? "" : x.id)}
                    className={cn(
                      "h-[26px] rounded-[4px] border px-2 text-xs transition-colors",
                      format === x.id ? "border-tally/60 text-ink" : "border-line text-ink-muted hover:text-ink",
                    )}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="series-cadence">Cadência</Label>
            <div className="flex items-center gap-2">
              <Input
                id="series-cadence"
                inputMode="numeric"
                value={cadence}
                onChange={(e) => setCadence(e.target.value.replace(/\D/g, "").slice(0, 2))}
                placeholder="—"
                className="w-14 text-right tabular"
              />
              <span className="text-xs text-ink-muted">dias</span>
            </div>
            <p className="mt-1 text-xs text-ink-faint">Entre um episódio e outro.</p>
          </div>
        </section>

        <div>
          <Label htmlFor="series-description">Notas</Label>
          <AutoTextarea id="series-description" minRows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Formato dos episódios, quadros fixos, ideias de continuidade…" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
