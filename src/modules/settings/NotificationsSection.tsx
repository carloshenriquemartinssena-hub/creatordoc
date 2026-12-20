import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { isAndroidApp, isDesktop } from "@/services/native";
import { askPermission, deliver, notificationPermission, type NotificationPrefs } from "@/services/notifications";
import { saveSetting } from "@/services/repos/settings";

function Check({ label, hint, checked, disabled, onChange }: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={cn("flex items-start gap-3 py-2", disabled && "opacity-50")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-[var(--color-tally)]"
      />
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink-faint">{hint}</span>}
      </span>
    </label>
  );
}

const LEADS: { value: NotificationPrefs["leadMinutes"]; label: string }[] = [
  { value: 15, label: "15 min" },
  { value: 60, label: "1 hora" },
  { value: 180, label: "3 horas" },
];

export function NotificationsSection() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  const prefs = settings["notifications.prefs"];
  const permission = useQuery({ queryKey: ["notification-permission"], queryFn: notificationPermission });

  async function set(patch: Partial<NotificationPrefs>) {
    try {
      await saveSetting(session, "notifications.prefs", { ...prefs, ...patch });
      await invalidate("settings");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function allow() {
    await askPermission();
    await qc.invalidateQueries({ queryKey: ["notification-permission"] });
  }

  const off = !prefs.enabled;
  const perm = permission.data;
  return (
    <div>
      <Check
        label={isAndroidApp ? "Mostrar notificações do celular" : isDesktop ? "Mostrar notificações do Windows" : "Mostrar notificações do navegador"}
        hint="Só enquanto o IMUNIXX estiver aberto. Nada passa por servidor: os avisos saem do que está no seu computador."
        checked={prefs.enabled}
        onChange={(enabled) => void set({ enabled })}
      />
      <div className="ml-7 border-l border-line pl-4">
        <Check label="Publicação chegando" checked={prefs.upcoming} disabled={off} onChange={(upcoming) => void set({ upcoming })} />
        <div className={cn("mb-2 ml-7 flex gap-1", (off || !prefs.upcoming) && "pointer-events-none opacity-50")} role="radiogroup" aria-label="Antecedência">
          {LEADS.map((l) => (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={prefs.leadMinutes === l.value}
              onClick={() => void set({ leadMinutes: l.value })}
              className={cn(
                "h-[24px] rounded-[4px] border px-2 text-xs transition-colors",
                prefs.leadMinutes === l.value ? "border-line-strong bg-active text-ink" : "border-line text-ink-faint hover:text-ink-muted",
              )}
            >
              {l.label} antes
            </button>
          ))}
        </div>
        <Check
          label="Conteúdo atrasado"
          hint="Horário ou prazo passou e ainda não foi publicado. No máximo um aviso por dia."
          checked={prefs.late}
          disabled={off}
          onChange={(late) => void set({ late })}
        />
        {isDesktop && (
          <Check
            label="Backup antigo"
            hint="Quando o último backup tem mais de 7 dias."
            checked={prefs.backup}
            disabled={off}
            onChange={(backup) => void set({ backup })}
          />
        )}
        <Check label="Nova versão disponível" checked={prefs.updates} disabled={off} onChange={(updates) => void set({ updates })} />
        <Check
          label="Ideia de conteúdo do dia"
          hint="Uma sugestão pelo seu nicho, depois das 9h. Montada no aparelho, sem internet."
          checked={prefs.ideas !== false}
          disabled={off}
          onChange={(ideas) => void set({ ideas })}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {perm === "granted" ? (
          <Button
            size="sm"
            disabled={off}
            onClick={() => void deliver({ key: "test", title: "Notificações do IMUNIXX ligadas", body: "É assim que os avisos aparecem." })}
          >
            Enviar uma de teste
          </Button>
        ) : perm === "unsupported" ? (
          <span className="text-xs text-ink-faint">Este navegador não mostra notificações.</span>
        ) : perm === "denied" ? (
          <span className="text-xs text-ink-faint">
            As notificações estão bloqueadas {isAndroidApp ? "nas configurações do Android" : isDesktop ? "nas configurações do Windows" : "neste navegador"}. Libere por lá para recebê-las.
          </span>
        ) : (
          <Button size="sm" disabled={off} onClick={() => void allow()}>
            Permitir notificações
          </Button>
        )}
      </div>
    </div>
  );
}
