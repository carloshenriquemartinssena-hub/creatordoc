import { useState } from "react";
import { Copy } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { AiAction } from "@/modules/ai/AiAction";
import { hookTask, packagingTask, personaTask, type Opening } from "@/services/ai/tasks";
import type { Persona } from "@/services/repos/personas";
import { addFindings, gatherInputs, type ReviewDetail } from "@/services/repos/preflight";
import { getProfile } from "@/services/repos/profile";

/** Openings written for this script. Not stored: copy the one you like. */
export function AiOpenings({ review, opening }: { review: ReviewDetail; opening: string }) {
  const { session } = useApp();
  const [result, setResult] = useState<{ list: Opening[]; model: string } | null>(null);
  return (
    <div className="mt-3 space-y-3">
      <AiAction
        taskKey={["hook", review.id, review.run?.id]}
        build={async () => hookTask(await gatherInputs(session, review.id), await getProfile(session), opening)}
        label={result ? "Escrever outras aberturas" : "Escrever aberturas para este roteiro"}
        onResult={(list, model) => setResult({ list, model })}
      />
      {result && (
        <ul className="space-y-3">
          {result.list.map((o, i) => (
            <li key={i} className="text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium">{o.style || `Abertura ${i + 1}`}</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
                  onClick={() => void navigator.clipboard.writeText(o.text).then(() => toast.ok("Abertura copiada"))}
                >
                  <Copy size={11} /> Copiar
                </button>
              </div>
              <blockquote className="mt-1 border-l-2 border-line pl-3 leading-relaxed text-ink-muted">{o.text}</blockquote>
              {o.why && <div className="mt-0.5 text-xs text-ink-faint">{o.why}</div>}
            </li>
          ))}
          <li className="text-xs text-ink-faint">Escritas por {result.model}. Não ficam guardadas: copie a que quiser usar e confira se o vídeo entrega o que ela promete.</li>
        </ul>
      )}
    </div>
  );
}

/** Title and description suggestions, added as subjective findings. */
export function AiPackaging({ review }: { review: ReviewDetail }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const has = review.findings.some((f) => f.source === "ai" && f.analysis === "quality" && f.state === "open");
  return (
    <section aria-labelledby="pf-ai" className="border-t border-line pt-5">
      <h3 id="pf-ai" className="text-sm font-semibold">
        Sugestões com IA
      </h3>
      <p className="mb-2 text-xs text-ink-faint">Títulos e descrição alternativos. Entram como sugestões subjetivas, checadas pelas mesmas regras de limite da plataforma.</p>
      <AiAction
        taskKey={["packaging", review.id, review.run?.id]}
        build={async () => packagingTask(await gatherInputs(session, review.id), await getProfile(session))}
        label="Sugerir títulos e descrição"
        disabled={has ? "Já há sugestões da IA abertas nesta avaliação. Aplique ou dispense antes de pedir outras." : undefined}
        onResult={async (drafts) => {
          await addFindings(session, review.id, drafts);
          await invalidate("preflight");
          toast.ok(drafts.length === 1 ? "1 sugestão adicionada" : `${drafts.length} sugestões adicionadas`);
        }}
      />
    </section>
  );
}

/** Persona simulation: the creator picks who to simulate, then sends. */
export function PersonaSimulation({ review, personas }: { review: ReviewDetail; personas: Persona[] }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const [picked, setPicked] = useState<string[] | null>(null);
  if (!personas.length) return null;
  const chosen = personas.filter((p) => (picked ?? personas.map((x) => x.id)).includes(p.id));
  const simulated = review.findings.some((f) => f.analysis === "persona" && f.state === "open");
  const toggle = (id: string) => {
    const cur = picked ?? personas.map((x) => x.id);
    setPicked(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  };
  return (
    <div className="mt-3 space-y-2">
      {personas.length > 1 && (
        <div role="group" aria-label="Personas a simular" className="flex flex-wrap gap-1">
          {personas.map((p) => {
            const on = chosen.some((c) => c.id === p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(p.id)}
                className={cn("h-[24px] rounded-[4px] border px-2 text-xs", on ? "border-tally/60 text-ink" : "border-line text-ink-faint hover:text-ink")}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      )}
      <AiAction
        taskKey={["persona", review.id, review.run?.id, ...chosen.map((p) => `${p.id}:${p.name}:${p.description}:${p.assumptions}`)]}
        build={async () => personaTask(await gatherInputs(session, review.id), await getProfile(session), chosen)}
        label={chosen.length === 1 ? "Simular esta persona" : "Simular as personas"}
        disabled={
          !chosen.length
            ? "Escolha ao menos uma persona."
            : simulated
              ? "Esta avaliação já tem uma simulação aberta. Dispense-a ou avalie de novo para simular outra vez."
              : undefined
        }
        onResult={async (drafts, model, provider) => {
          await addFindings(session, review.id, drafts, { analysis: "persona", reason: `Simulada com ${provider} · ${model}` });
          await invalidate("preflight");
          toast.ok("Simulação adicionada às observações");
        }}
      />
    </div>
  );
}
