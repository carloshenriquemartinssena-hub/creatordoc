import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Check, ChevronDown, ChevronRight, Copy, FileText, MessagesSquare, Pencil, Plus, Sparkles, Square, Trash2, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { zonedDate } from "@/lib/zoned";
import { aiErrorMessage, aiSupported } from "@/services/ai/client";
import { PROVIDER_INFO } from "@/services/ai/providers";
import { applyAction, parseAnswer, previewAction, type AssistantAction } from "@/services/assistant/actions";
import { buildContext, chatRequest, CONTEXT_LABEL, historyMessages, systemPrompt } from "@/services/assistant/context";
import { streamChat, type ChatStream } from "@/services/assistant/stream";
import { isAndroidApp } from "@/services/native";
import {
  addMessage,
  deleteThread,
  listMessages,
  listThreads,
  markApplied,
  renameThread,
  restoreThread,
  startThread,
  type AssistantMessage,
} from "@/services/repos/assistant";
import { getContent, listBoard } from "@/services/repos/content";
import { saveSetting, type AssistantContextChoice } from "@/services/repos/settings";
import { AiConsentDialog, PartsList, summarizeParts } from "@/modules/ai/AiAction";
import { Markdown } from "./Markdown";

const STARTERS = [
  "Me dê 5 ideias de vídeo para esta semana, pensando no meu público.",
  "O que eu tenho agendado para os próximos dias? Falta alguma coisa?",
  "Escreva um roteiro curto (até 60 segundos) para a minha ideia mais recente.",
  "Como posso deixar o título e a descrição do conteúdo em foco mais claros?",
];

// ─── Suggested changes ──────────────────────────────────────────────────────

function ActionCard({ action, applied, onApply }: { action: AssistantAction; applied: boolean; onApply: () => Promise<void> }) {
  const { session } = useApp();
  const preview = useQuery({ queryKey: [...qk.assistant, "preview", action], queryFn: () => previewAction(session, action) });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = preview.data;
  const isEdit = action.kind === "edit_content" || action.kind === "edit_idea";
  return (
    <div className="rounded-ctl border border-line px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <FileText size={14} className="shrink-0 text-tally" aria-hidden />
        <span className="min-w-0 flex-1 text-sm">{p?.title ?? "…"}</span>
        {applied ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
            <Check size={13} /> Aplicado
          </span>
        ) : (
          <Button
            size="sm"
            variant="primary"
            disabled={!p || !!p.problem || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onApply();
              } finally {
                setBusy(false);
              }
            }}
          >
            {isEdit ? "Aplicar mudança" : "Criar"}
          </Button>
        )}
      </div>
      {p?.problem && <p className="mt-1 text-xs text-danger">{p.problem}</p>}
      {p && (p.after || p.before) && (
        <>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1.5 inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {isEdit ? "Ver antes e depois" : "Ver o texto"}
          </button>
          {open && (
            <div className="mt-2 grid gap-2 text-xs md:grid-cols-2">
              {isEdit && (
                <div>
                  <p className="mb-1 text-ink-faint">Agora</p>
                  <p className="max-h-64 overflow-y-auto rounded-ctl bg-canvas p-2 whitespace-pre-wrap text-ink-muted">{p.before?.trim() || "(vazio)"}</p>
                </div>
              )}
              <div className={cn(!isEdit && "md:col-span-2")}>
                {isEdit && <p className="mb-1 text-ink-faint">Depois</p>}
                <p className="max-h-64 overflow-y-auto rounded-ctl bg-canvas p-2 whitespace-pre-wrap">{p.after || "(vazio)"}</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── One turn ───────────────────────────────────────────────────────────────

function Turn({ m, live }: { m: AssistantMessage | { role: "assistant"; content: string; live: true }; live?: boolean }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  if (m.role === "user") {
    const msg = m as AssistantMessage;
    return (
      <div className="ml-auto max-w-[85%] rounded-panel bg-raised px-3.5 py-2.5">
        <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
        {msg.context && <p className="mt-1 text-[11px] text-ink-faint">foi junto: {msg.context}</p>}
      </div>
    );
  }
  const saved = "id" in m ? (m as AssistantMessage) : null;
  const parsed = parseAnswer(m.content);
  return (
    <div className="min-w-0">
      {parsed.text ? <Markdown text={parsed.text} /> : live ? <p className="text-sm text-ink-faint">Pensando…</p> : null}
      {live && parsed.text && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-tally align-middle" aria-hidden />}
      {!live && parsed.actions.length > 0 && saved && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-ink-faint">Mudanças sugeridas — nada muda até você tocar em aplicar:</p>
          {parsed.actions.map((a, i) => (
            <ActionCard
              key={i}
              action={a}
              applied={saved.applied.includes(i)}
              onApply={async () => {
                try {
                  const done = await applyAction(session, a);
                  await markApplied(session, saved.id, i);
                  await invalidate(done.kind === "idea" ? "ideas" : "content", "assistant", "stats");
                  toast.ok(done.kind === "idea" ? "Ideia salva no IdeaVault" : "Conteúdo salvo no Production Board", {
                    label: "Abrir",
                    run: () => navigate({ module: done.kind === "idea" ? "ideavault" : "production", item: done.id }),
                  });
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            />
          ))}
        </div>
      )}
      {saved && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-faint">
          {saved.status === "stopped" && <span>Resposta interrompida por você</span>}
          {saved.model && (
            <span>
              {PROVIDER_INFO[saved.provider as keyof typeof PROVIDER_INFO]?.name ?? saved.provider} · {saved.model}
            </span>
          )}
          {parsed.text && (
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:text-ink"
              onClick={() => void navigator.clipboard.writeText(parsed.text).then(() => toast.ok("Resposta copiada"))}
            >
              <Copy size={11} /> Copiar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Conversation list ──────────────────────────────────────────────────────

function ThreadList({ current, onPick }: { current: string | null; onPick: (id: string | null) => void }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const threads = useQuery({ queryKey: [...qk.assistant, "threads"], queryFn: () => listThreads(session) });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");

  async function remove(id: string) {
    try {
      const at = await deleteThread(session, id);
      await invalidate("assistant");
      if (id === current) onPick(null);
      toast.ok("Conversa apagada", {
        label: "Desfazer",
        run: async () => {
          await restoreThread(session, id, at);
          await invalidate("assistant");
        },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const list = threads.data ?? [];
  return (
    <nav aria-label="Conversas" className="flex min-h-0 flex-1 flex-col">
      <div className="p-2">
        <Button className="w-full justify-start" icon={<Plus size={14} />} onClick={() => onPick(null)}>
          Nova conversa
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.length === 0 && <li className="px-2 py-3 text-xs text-ink-faint">As conversas ficam guardadas aqui.</li>}
        {list.map((t) => (
          <li key={t.id} className="group">
            {renaming === t.id ? (
              <form
                className="px-1 py-1"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await renameThread(session, t.id, name);
                    await invalidate("assistant");
                    setRenaming(null);
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                <input
                  value={name}
                  autoFocus
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setRenaming(null)}
                  onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                  aria-label="Nome da conversa"
                  className="h-7 w-full rounded-ctl border border-line-strong bg-canvas px-2 text-sm outline-none focus:border-tally"
                />
              </form>
            ) : (
              <div className={cn("flex items-center rounded-ctl", t.id === current ? "bg-raised text-ink" : "text-ink-muted hover:bg-raised/60 hover:text-ink")}>
                <button type="button" onClick={() => onPick(t.id)} className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-[13px]" title={t.title}>
                  {t.title}
                </button>
                <span className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                  <IconButton
                    label="Renomear"
                    onClick={() => {
                      setName(t.title);
                      setRenaming(t.id);
                    }}
                  >
                    <Pencil size={12} />
                  </IconButton>
                  <IconButton label="Apagar conversa" onClick={() => void remove(t.id)}>
                    <Trash2 size={12} />
                  </IconButton>
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ─── What goes with the question ────────────────────────────────────────────

function ContextBar({
  choice,
  onChoice,
  focusId,
  onFocus,
}: {
  choice: AssistantContextChoice;
  onChoice: (c: AssistantContextChoice) => void;
  focusId: string | null;
  onFocus: (id: string | null) => void;
}) {
  const { session } = useApp();
  const [term, setTerm] = useState("");
  const board = useQuery({ queryKey: [...qk.content, "assistant-focus"], queryFn: () => listBoard(session) });
  const focus = board.data?.find((c) => c.id === focusId) ?? null;
  const matches = (board.data ?? [])
    .filter((c) => !term.trim() || c.title.toLocaleLowerCase("pt-BR").includes(term.trim().toLocaleLowerCase("pt-BR")))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-ink-faint">A IA pode ver:</span>
      {(Object.keys(CONTEXT_LABEL) as (keyof AssistantContextChoice)[]).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={choice[k]}
          onClick={() => onChoice({ ...choice, [k]: !choice[k] })}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-full border px-2 transition-colors",
            choice[k] ? "border-tally/50 bg-tally-soft text-ink" : "border-line text-ink-faint hover:text-ink-muted",
          )}
        >
          {choice[k] && <Check size={11} aria-hidden />}
          {CONTEXT_LABEL[k]}
        </button>
      ))}
      {focus ? (
        <span className="inline-flex h-6 max-w-[16rem] items-center gap-1 rounded-full border border-tally/50 bg-tally-soft pr-1 pl-2 text-ink">
          <span className="truncate">Em foco: {focus.title}</span>
          <button type="button" aria-label="Tirar o conteúdo de foco" onClick={() => onFocus(null)} className="rounded-full p-0.5 hover:bg-raised">
            <X size={11} />
          </button>
        </span>
      ) : (
        <Popover
          width={300}
          trigger={({ toggle }) => (
            <button type="button" onClick={toggle} className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-line px-2 text-ink-faint hover:text-ink-muted">
              <Plus size={11} /> Conteúdo em foco
            </button>
          )}
        >
          {(close) => (
            <div className="p-1">
              <p className="px-2 pt-1 pb-2 text-[11px] text-ink-faint">Vai inteiro (título, descrição, roteiro e notas), para a IA melhorar ou revisar.</p>
              <input
                data-autofocus
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Buscar conteúdo…"
                className="mb-1 h-7 w-full rounded-ctl border border-line-strong bg-canvas px-2 text-sm outline-none focus:border-tally"
              />
              <div className="max-h-64 overflow-y-auto">
                {matches.length === 0 && <p className="px-2 py-2 text-xs text-ink-faint">Nenhum conteúdo encontrado.</p>}
                {matches.map((c) => (
                  <MenuItem
                    key={c.id}
                    onSelect={() => {
                      onFocus(c.id);
                      setTerm("");
                      close();
                    }}
                  >
                    <span className="truncate">{c.title}</span>
                  </MenuItem>
                ))}
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

// ─── The screen ─────────────────────────────────────────────────────────────

interface Live {
  threadId: string;
  question: string;
  text: string;
}

export function Assistant() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const route = useRoute();
  const threadId = route.item ?? null;
  const active = settings["ai.active"];
  const choice = settings["assistant.context"];
  const supported = aiSupported();

  const [draft, setDraft] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [consent, setConsent] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const stream = useRef<ChatStream | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const messages = useQuery({
    queryKey: [...qk.assistant, "messages", threadId],
    queryFn: () => (threadId ? listMessages(session, threadId) : Promise.resolve([])),
  });
  const context = useQuery({
    queryKey: [...qk.assistant, "context", choice, focusId],
    queryFn: async () => buildContext(session, choice, focusId ? await getContent(session, focusId) : null),
    enabled: supported && !!active,
  });

  // A new conversation starts clean; the list closes on phones.
  useEffect(() => {
    setListOpen(false);
  }, [threadId]);

  // Follow the answer as it is written, unless the person scrolled up to read.
  const pinned = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages.data, live?.text]);

  // Leaving the screen stops an answer still being written.
  useEffect(() => () => stream.current?.stop(), []);

  const busy = !!live;
  const consented = active ? !!settings["ai.consents"][active.provider] : false;
  const shown = useMemo(() => messages.data ?? [], [messages.data]);

  async function setChoice(c: AssistantContextChoice) {
    await saveSetting(session, "assistant.context", c);
    await invalidate("settings");
  }

  async function send(question: string, agreed = false) {
    const q = question.trim();
    if (!q || !active || busy) return;
    if (!consented && !agreed) {
      setConsent(q);
      return;
    }
    let ctx;
    try {
      ctx = context.data ?? (await buildContext(session, choice, focusId ? await getContent(session, focusId) : null));
    } catch (e) {
      toast.error(errorMessage(e));
      return;
    }
    const history = threadId ? shown : [];
    let tid = threadId;
    try {
      if (tid) {
        await addMessage(session, tid, { role: "user", content: q, context: ctx.summary });
      } else {
        tid = (await startThread(session, { role: "user", content: q, context: ctx.summary })).threadId;
        navigate({ module: "assistant", item: tid });
      }
    } catch (e) {
      toast.error(errorMessage(e));
      return;
    }
    setDraft("");
    pinned.current = true;
    await invalidate("assistant");

    const today = zonedDate(session.now(), session.tz());
    const request = chatRequest(active.provider, active.model, systemPrompt(ctx.profile, ctx.parts, today), historyMessages(history, q));
    const current: Live = { threadId: tid, question: q, text: "" };
    setLive(current);
    let stopped = false;
    const s = streamChat(request, (piece) => {
      current.text += piece;
      setLive({ ...current });
    });
    const stop = s.stop;
    stream.current = {
      done: s.done,
      stop: () => {
        stopped = true;
        stop();
      },
    };
    try {
      const res = await s.done;
      const text = res.text || current.text;
      if (text.trim() || stopped) {
        await addMessage(session, tid, {
          role: "assistant",
          content: text,
          provider: active.provider,
          model: res.model,
          status: stopped ? "stopped" : "done",
        });
      }
    } catch (e) {
      // What was written before a failure is kept, marked as interrupted.
      if (current.text.trim()) {
        await addMessage(session, tid, { role: "assistant", content: current.text, provider: active.provider, model: active.model, status: "stopped" }).catch(() => {});
      }
      toast.error(aiErrorMessage(e));
    } finally {
      stream.current = null;
      setLive(null);
      await invalidate("assistant");
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !isAndroidApp) {
      e.preventDefault();
      void send(draft);
    }
  }

  const liveHere = live && live.threadId === threadId;
  const empty = !threadId && !live;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Assistente" meta="converse com a IA que você conectou">
        <Button size="sm" variant="ghost" className="md:hidden" icon={<MessagesSquare size={14} />} onClick={() => setListOpen(!listOpen)}>
          Conversas
        </Button>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => navigate({ module: "assistant" })} disabled={busy}>
          Nova conversa
        </Button>
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <aside
          className={cn(
            "flex w-60 shrink-0 flex-col border-r border-line bg-chrome",
            "max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:w-72 max-md:shadow-lg",
            !listOpen && "max-md:hidden",
          )}
        >
          <ThreadList current={threadId} onPick={(id) => navigate({ module: "assistant", item: id ?? undefined })} />
        </aside>

        <section className="relative flex min-w-0 flex-1 flex-col">
          <div
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            className="min-h-0 flex-1 overflow-y-auto"
          >
            <div className="mx-auto max-w-[72ch] space-y-6 px-5 py-6 max-md:px-4">
              {empty && (
                <div className="pt-6">
                  <Sparkles size={20} className="text-tally" aria-hidden />
                  <h2 className="mt-2 text-lg font-semibold">Como posso ajudar no seu conteúdo?</h2>
                  <p className="mt-1 max-w-[60ch] text-sm text-ink-muted">
                    Peça ideias, roteiros, títulos e legendas, ou pergunte sobre o que está no app. Quando fizer sentido, a IA sugere criar ou mudar
                    algo, e você aplica com um toque.
                  </p>
                  {supported && active && (
                    <div className="mt-4 grid gap-2 md:grid-cols-2">
                      {STARTERS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setDraft(s);
                            input.current?.focus();
                          }}
                          className="rounded-ctl border border-line px-3 py-2.5 text-left text-[13px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {shown.map((m) => (
                <Turn key={m.id} m={m} />
              ))}
              {liveHere && <Turn m={{ role: "assistant", content: live.text, live: true }} live />}
            </div>
          </div>

          <div className="border-t border-line bg-canvas px-5 pt-3 pb-4 max-md:px-3">
            <div className="mx-auto max-w-[72ch]">
              {!supported ? (
                <p className="text-sm text-ink-muted">
                  {isAndroidApp
                    ? "No celular dá para ler as conversas sincronizadas. Para conversar com a IA, use o IMUNIXX no computador (Windows)."
                    : "O Assistente funciona no aplicativo para Windows, com uma IA conectada."}
                </p>
              ) : !active ? (
                <p className="text-sm text-ink-muted">
                  Para conversar, conecte uma IA em{" "}
                  <button type="button" className="text-ink underline underline-offset-2" onClick={() => navigate({ module: "settings", item: "ai" })}>
                    Configurações → Conexões de IA
                  </button>
                  . Há opções gratuitas (OpenRouter com modelos grátis, ou o Ollama no seu computador).
                </p>
              ) : (
                <>
                  <ContextBar choice={choice} onChoice={(c) => void setChoice(c)} focusId={focusId} onFocus={setFocusId} />
                  <div className="mt-2 flex items-end gap-2 rounded-panel border border-line-strong bg-raised px-3 py-2 focus-within:border-tally/70">
                    <textarea
                      ref={input}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={onKey}
                      rows={Math.min(8, Math.max(1, draft.split("\n").length))}
                      placeholder="Escreva sua pergunta…"
                      aria-label="Sua pergunta para o Assistente"
                      className="max-h-48 min-h-6 flex-1 resize-none bg-transparent py-0.5 text-sm leading-relaxed outline-none placeholder:text-ink-faint"
                    />
                    {busy ? (
                      <IconButton label="Parar a resposta" onClick={() => stream.current?.stop()} className="shrink-0">
                        <Square size={14} />
                      </IconButton>
                    ) : (
                      <Button size="sm" variant="primary" aria-label="Enviar" disabled={!draft.trim()} onClick={() => void send(draft)} className="shrink-0">
                        <ArrowUp size={15} />
                      </Button>
                    )}
                  </div>
                  {context.data && (
                    <p className="mt-1.5 text-[11px] text-ink-faint">
                      vai enviar para {PROVIDER_INFO[active.provider].name} · {active.model}: a pergunta
                      {threadId && shown.length ? ", a conversa até aqui" : ""}
                      {context.data.summary ? `, ${context.data.summary}` : ""}
                      <button type="button" onClick={() => setShowAll(!showAll)} className="ml-1.5 inline-flex items-center text-ink-muted hover:text-ink">
                        {showAll ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                        ver tudo
                      </button>
                      {!isAndroidApp && <span className="max-md:hidden"> · Enter envia, Shift+Enter quebra a linha</span>}
                    </p>
                  )}
                  {showAll && context.data && (
                    <div className="mt-2 text-xs">
                      {context.data.parts.length ? <PartsList parts={context.data.parts} /> : <p className="text-ink-faint">Nenhum dado do app vai junto.</p>}
                      <p className="mt-1 text-ink-faint">Mais as instruções do Assistente e a sua pergunta.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      {active && (
        <AiConsentDialog
          open={consent !== null}
          provider={active.provider}
          parts={context.data?.parts ?? []}
          summary={context.data ? ["a sua pergunta", context.data.summary || summarizeParts(context.data.parts)].filter(Boolean).join(", ") : undefined}
          onClose={() => setConsent(null)}
          onAgree={async () => {
            const q = consent;
            await saveSetting(session, "ai.consents", { ...settings["ai.consents"], [active.provider]: session.now() });
            await invalidate("settings");
            setConsent(null);
            if (q) void send(q, true);
          }}
        />
      )}
    </div>
  );
}
