import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { useSession } from "@/app/session-context";
import { PlatformMark } from "@/components/ui/Glyph";
import { Avatar, readAvatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { AutoTextarea, Input } from "@/components/ui/Field";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { TagInput } from "@/components/ui/TagInput";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { PLATFORM_LABEL, PLATFORMS } from "@/services/repos/content";
import {
  CONTENT_OBJECTIVES,
  CREATOR_FORMATS,
  getProfile,
  LANGUAGES,
  MAX_SECONDARY_NICHES,
  REGIONS,
  saveProfile,
  type CreatorProfile,
  type ProfilePatch,
} from "@/services/repos/profile";

export function useProfile() {
  const session = useSession();
  return useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
}

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-6 py-3 max-md:grid-cols-1 max-md:gap-y-2">
      <div>
        <label htmlFor={htmlFor} className="text-sm">
          {label}
        </label>
        {hint && <div className="mt-0.5 text-xs text-ink-faint">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Multi-select as toggle chips: every option visible, state in aria-pressed. */
function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
  icon,
}: {
  options: readonly { id: T; label: string }[];
  value: T[];
  onChange: (next: T[]) => void;
  label: string;
  icon?: (id: T) => ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])
            }
            className={cn(
              "flex h-[28px] items-center gap-1.5 rounded-ctl border px-2.5 text-[13px] transition-colors",
              on
                ? "border-tally/50 bg-tally-soft text-ink"
                : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
            )}
          >
            {icon?.(o.id)}
            {o.label}
            {on && <Check size={12} className="text-tally" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const current = options.find((o) => o.id === value)?.label ?? value;
  return (
    <Popover
      width={240}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={`${label}: ${current}`}
          aria-expanded={open}
          onClick={toggle}
          className="flex h-[30px] items-center gap-2 rounded-ctl border border-line-strong px-2.5 text-sm hover:bg-hover"
        >
          {current}
          <ChevronDown size={13} className="text-ink-faint" />
        </button>
      )}
    >
      {(close) =>
        options.map((o) => (
          <MenuItem
            key={o.id}
            active={o.id === value}
            onSelect={() => {
              onChange(o.id);
              close();
            }}
          >
            {o.label}
          </MenuItem>
        ))
      }
    </Popover>
  );
}

/** Text that saves when the field loses focus, like the content inspector. */
function useDraft(saved: string, commit: (v: string) => void) {
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return {
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      if (draft.trim() !== saved.trim()) commit(draft);
    },
  };
}

/** How the creator appears: photo, name and @ on each network (0.12). */
function IdentityBlock({ p, save }: { p: CreatorProfile; save: (patch: ProfilePatch) => Promise<void> }) {
  const name = useDraft(p.displayName, (v) => void save({ displayName: v }));
  const yt = useDraft(p.handles.youtube ?? "", (v) => void save({ handles: { ...p.handles, youtube: v } }));
  const tt = useDraft(p.handles.tiktok ?? "", (v) => void save({ handles: { ...p.handles, tiktok: v } }));
  const ig = useDraft(p.handles.instagram ?? "", (v) => void save({ handles: { ...p.handles, instagram: v } }));
  const drafts = { youtube: yt, tiktok: tt, instagram: ig };

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      await save({ avatar: await readAvatar(file) });
      toast.ok("Foto do perfil salva");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <>
      <Field label="Foto do perfil" hint="Fica só no seu aparelho (e na sua sincronização).">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar src={p.avatar} name={p.displayName} size={72} />
          <label className="relative inline-flex h-8 cursor-pointer items-center rounded-ctl border border-line-strong px-3 text-sm hover:bg-hover focus-within:outline-2 focus-within:outline-tally">
            {p.avatar ? "Trocar foto" : "Escolher foto"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
          </label>
          {p.avatar && (
            <Button size="sm" variant="ghost" onClick={() => void save({ avatar: "" })}>
              Remover
            </Button>
          )}
        </div>
      </Field>
      <Field label="Seu nome" hint="Como você quer aparecer." htmlFor="profile-name">
        <Input id="profile-name" placeholder="Ex.: Ana Souza" maxLength={60} {...name} />
      </Field>
      <Field label="Seu @ nas redes" hint="Sem o @; também aceita o link do perfil.">
        <div className="grid gap-2">
          {PLATFORMS.map((pl) => (
            <label key={pl} className="flex items-center gap-2">
              <span className="flex w-[96px] shrink-0 items-center gap-1.5 text-sm text-ink-muted">
                <PlatformMark platform={pl} /> {PLATFORM_LABEL[pl]}
              </span>
              <span className="text-ink-faint">@</span>
              <Input aria-label={`Seu @ no ${PLATFORM_LABEL[pl]}`} placeholder="seuperfil" maxLength={120} {...drafts[pl]} />
            </label>
          ))}
        </div>
      </Field>
    </>
  );
}

export function ProfileSection() {
  const session = useSession();
  const invalidate = useInvalidate();
  const profile = useProfile();
  const p = profile.data;

  const save = async (patch: ProfilePatch) => {
    try {
      await saveProfile(session, patch);
      await invalidate("profile");
    } catch (error) {
      toast.error(errorMessage(error));
      await invalidate("profile");
    }
  };

  const niche = useDraft(p?.mainNiche ?? "", (v) => save({ mainNiche: v }));
  const audience = useDraft(p?.audience ?? "", (v) => save({ audience: v }));
  const style = useDraft(p?.communicationStyle ?? "", (v) =>
    save({ communicationStyle: v }),
  );
  const [freq, setFreq] = useState("");
  useEffect(
    () => setFreq(p?.postsPerWeek == null ? "" : String(p.postsPerWeek)),
    [p?.postsPerWeek],
  );

  if (!p) return null;
  const set =
    <K extends keyof CreatorProfile>(key: K) =>
    (value: CreatorProfile[K]) =>
      save({ [key]: value });

  return (
    <div>
      <div className="divide-y divide-line">
        <IdentityBlock p={p} save={save} />
        <Field
          label="Nicho principal"
          hint="O assunto central do seu conteúdo."
          htmlFor="profile-niche"
        >
          <Input
            id="profile-niche"
            placeholder="Ex.: tecnologia acessível, culinária vegana"
            maxLength={80}
            {...niche}
          />
        </Field>
        <Field
          label="Nichos secundários"
          hint={`Até ${MAX_SECONDARY_NICHES}. Enter para adicionar.`}
        >
          <div className="flex min-h-[30px] items-center rounded-ctl border border-line-strong px-2">
            <TagInput
              value={p.secondaryNiches}
              onChange={set("secondaryNiches")}
              prefix=""
              noun="nicho"
              max={MAX_SECONDARY_NICHES}
              placeholder="Adicionar nicho"
              aria-label="Nichos secundários"
              className="w-full"
            />
          </div>
        </Field>
        <Field
          label="Público"
          hint="Para quem você cria."
          htmlFor="profile-audience"
        >
          <div className="rounded-ctl border border-line-strong px-2.5 py-1.5 focus-within:border-tally/70">
            <AutoTextarea
              id="profile-audience"
              minRows={2}
              maxLength={500}
              placeholder="Ex.: iniciantes em programação, 18 a 30 anos, que estudam sozinhos"
              {...audience}
            />
          </div>
        </Field>
        <Field
          label="Idioma e região"
          hint="Usados para buscar e adaptar conteúdo."
        >
          <div className="flex flex-wrap gap-2">
            <Choice
              label="Idioma"
              options={LANGUAGES}
              value={p.language}
              onChange={set("language")}
            />
            <Choice
              label="Região"
              options={REGIONS}
              value={p.region}
              onChange={set("region")}
            />
          </div>
        </Field>
        <Field label="Plataformas" hint="Onde você publica.">
          <Chips
            label="Plataformas"
            options={PLATFORMS.map((id) => ({ id, label: PLATFORM_LABEL[id] }))}
            value={p.platforms}
            onChange={set("platforms")}
            icon={(id) => <PlatformMark platform={id} />}
          />
        </Field>
        <Field label="Formatos preferidos">
          <Chips
            label="Formatos preferidos"
            options={CREATOR_FORMATS}
            value={p.formats}
            onChange={set("formats")}
          />
        </Field>
        <Field label="Objetivos">
          <Chips
            label="Objetivos"
            options={CONTENT_OBJECTIVES}
            value={p.objectives}
            onChange={set("objectives")}
          />
        </Field>
        <Field
          label="Frequência"
          hint="Quantas publicações por semana você pretende."
          htmlFor="profile-freq"
        >
          <div className="flex items-center gap-2">
            <div className="w-[64px] shrink-0">
              <Input
                id="profile-freq"
                inputMode="numeric"
                className="tabular"
                placeholder="—"
                value={freq}
                onChange={(e) =>
                  setFreq(e.target.value.replace(/\D/g, "").slice(0, 2))
                }
                onBlur={() => {
                  const next = freq === "" ? null : Number(freq);
                  if (next !== p.postsPerWeek)
                    void save({ postsPerWeek: next });
                }}
              />
            </div>
            <span className="text-sm text-ink-muted">por semana</span>
          </div>
        </Field>
        <Field label="Temas a evitar" hint="Nada será sugerido sobre eles.">
          <div className="flex min-h-[30px] items-center rounded-ctl border border-line-strong px-2">
            <TagInput
              value={p.avoidTopics}
              onChange={set("avoidTopics")}
              prefix=""
              noun="tema"
              placeholder="Adicionar tema"
              aria-label="Temas a evitar"
              className="w-full"
            />
          </div>
        </Field>
        <Field
          label="Estilo de comunicação"
          hint="Como você fala com o seu público."
          htmlFor="profile-style"
        >
          <div className="rounded-ctl border border-line-strong px-2.5 py-1.5 focus-within:border-tally/70">
            <AutoTextarea
              id="profile-style"
              minRows={2}
              maxLength={500}
              placeholder="Ex.: descontraído, direto, com humor e sem jargão"
              {...style}
            />
          </div>
        </Field>
      </div>
      <p className="mt-4 text-xs text-ink-faint">
        Fica só neste computador e entra na exportação completa.
        {p.updatedAt !== null && ` Atualizado ${fmt.relative(p.updatedAt)}.`}
      </p>
    </div>
  );
}
