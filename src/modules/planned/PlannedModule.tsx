import { STATUS_LABEL, type ModuleDef } from "@/app/modules";
import { ModuleStatusGlyph } from "@/components/ui/Glyph";
import { PageHeader } from "@/layouts/PageHeader";

/** Honest page for modules that are not available yet (spec §4, rule 1). */
export function PlannedModule({ module: m }: { module: ModuleDef }) {
  const Icon = m.icon;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={m.name} />
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[640px] px-10 pt-16 pb-12">
          <div className="flex items-center gap-3 text-ink-faint">
            <Icon size={20} strokeWidth={1.5} />
            <span className="flex items-center gap-1.5 text-xs">
              <ModuleStatusGlyph status={m.status} />
              {STATUS_LABEL[m.status]}, fase {m.phase} do plano
            </span>
          </div>
          <h2 className="condensed mt-5 text-[28px] leading-tight font-semibold tracking-[-0.02em]">{m.summary}</h2>
          <p className="mt-3 text-sm text-ink-muted">
            {m.status === "building"
              ? "Este módulo está sendo construído agora e chega na próxima atualização. Nada aqui funciona ainda, por isso ele não aparece como disponível."
              : "Este módulo faz parte do plano do CreatorDoc e chegará em uma atualização futura."}
          </p>
          <h3 className="mt-10 mb-3 text-xs text-ink-faint">O que ele vai fazer</h3>
          <ul className="space-y-2.5">
            {m.plan.map((p) => (
              <li key={p} className="flex gap-3 text-sm text-ink-muted">
                <span aria-hidden className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-faint" />
                {p}
              </li>
            ))}
          </ul>
          {m.note && <p className="mt-8 border-l-2 border-line-strong pl-4 text-sm text-ink-muted">{m.note}</p>}
        </div>
      </div>
    </div>
  );
}
