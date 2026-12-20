import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { getProfile } from "@/services/repos/profile";
import {
  createPersona,
  listPersonas,
  MAX_PERSONAS,
  personaDraftFromProfile,
  setPersonaDeleted,
  updatePersona,
  type Persona,
  type PersonaInput,
} from "@/services/repos/personas";
import type { ReviewDetail } from "@/services/repos/preflight";
import { PersonaSimulation } from "./AiPanels";

function PersonaDialog({ value, onClose }: { value: { id?: string; input: PersonaInput } | null; onClose: () => void }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const [draft, setDraft] = useState<PersonaInput>({ name: "" });
  const [opened, setOpened] = useState<typeof value>(null);
  if (value !== opened) {
    setOpened(value);
    if (value) setDraft(value.input);
  }
  async function save() {
    try {
      if (value?.id) await updatePersona(session, value.id, draft);
      else await createPersona(session, draft);
      await invalidate("preflight");
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  return (
    <Dialog
      open={value != null}
      onClose={onClose}
      title={value?.id ? "Editar persona" : "Nova persona"}
      description="Descreva um tipo de pessoa do seu público. Quanto mais concreto, mais útil a simulação."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="persona-name" className="mb-1.5 block text-xs text-ink-muted">
            Nome
          </label>
          <input id="persona-name" data-autofocus className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </div>
        <div>
          <label htmlFor="persona-desc" className="mb-1.5 block text-xs text-ink-muted">
            Quem é
          </label>
          <textarea
            id="persona-desc"
            rows={3}
            className="w-full rounded-ctl border border-line-strong bg-canvas p-2 text-sm outline-none focus:border-tally/70"
            value={draft.description ?? ""}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="persona-assume" className="mb-1.5 block text-xs text-ink-muted">
            Premissas (o que você está supondo)
          </label>
          <textarea
            id="persona-assume"
            rows={2}
            className="w-full rounded-ctl border border-line-strong bg-canvas p-2 text-sm outline-none focus:border-tally/70"
            value={draft.assumptions ?? ""}
            onChange={(e) => setDraft({ ...draft, assumptions: e.target.value })}
          />
        </div>
      </div>
    </Dialog>
  );
}

export function PersonaPanel({ review }: { review: ReviewDetail }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const personas = useQuery({ queryKey: [...qk.preflight, "personas"], queryFn: () => listPersonas(session) });
  const [editing, setEditing] = useState<{ id?: string; input: PersonaInput } | null>(null);
  const list = personas.data ?? [];

  async function fromProfile() {
    setEditing({ input: personaDraftFromProfile(await getProfile(session)) });
  }
  async function remove(p: Persona) {
    await setPersonaDeleted(session, p.id, true);
    await invalidate("preflight");
    toast.ok("Persona removida", { label: "Desfazer", run: () => void setPersonaDeleted(session, p.id, false).then(() => invalidate("preflight")) });
  }

  return (
    <section aria-labelledby="pf-personas" className="border-t border-line pt-5">
      <div className="flex items-center gap-2 max-md:flex-wrap">
        <h3 id="pf-personas" className="text-sm font-semibold">
          Personas do público
        </h3>
        <span className="text-xs text-ink-faint max-md:order-last max-md:basis-full">Simulações, não pesquisa real</span>
        <div className="ml-auto flex gap-1">
          {list.length === 0 && (
            <Button size="sm" variant="ghost" onClick={() => void fromProfile()}>
              Criar a partir do perfil
            </Button>
          )}
          <Button size="sm" icon={<Plus size={13} />} disabled={list.length >= MAX_PERSONAS} onClick={() => setEditing({ input: { name: "" } })}>
            Nova persona
          </Button>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="mt-1 text-xs text-ink-faint">
          Personas são perfis que você escreve sobre o seu público. Com uma IA conectada, a revisão simula como cada uma reagiria ao conteúdo.
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {list.map((p) => (
            <li key={p.id} className="group flex items-start gap-2 rounded-ctl px-1.5 py-1.5 hover:bg-hover">
              <div className="min-w-0 flex-1">
                <div className="text-sm">{p.name}</div>
                {p.description && <div className="text-xs text-ink-muted">{p.description}</div>}
                {p.assumptions && <div className="text-xs text-ink-faint">Premissas: {p.assumptions}</div>}
              </div>
              <IconButton label={`Editar ${p.name}`} onClick={() => setEditing({ id: p.id, input: p })}>
                <Pencil size={13} />
              </IconButton>
              <IconButton label={`Remover ${p.name}`} onClick={() => void remove(p)} className="hover:text-danger">
                <Trash2 size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <PersonaSimulation review={review} personas={list} />
      <PersonaDialog value={editing} onClose={() => setEditing(null)} />
    </section>
  );
}
