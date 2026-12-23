import { useMemo, useState } from "react";
import { Check, Heart, Info, Search } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { saveSetting } from "@/services/repos/settings";
import { priceLabel, STORE_CATEGORIES, STORE_ITEMS, type StoreCategory, type StoreItem } from "@/services/store";
import { StoreArt } from "./StoreArt";
import { useFeed } from "@/app/useFeed";
import { zonedDate } from "@/lib/zoned";
import { monthLabel, monthlyItems } from "@/services/community";

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Store() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const [cat, setCat] = useState<StoreCategory | "all" | "wish">("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<StoreItem | null>(null);
  const wish = settings["store.wishlist"];
  const { feed } = useFeed();
  const month = zonedDate(session.now(), session.tz()).slice(0, 7);
  const monthly = useMemo(() => monthlyItems(month, feed.storePool), [month, feed.storePool]);

  const items = useMemo(() => {
    const f = fold(q.trim());
    return STORE_ITEMS.filter(
      (i) =>
        (cat === "all" || (cat === "wish" ? wish.includes(i.id) : i.category === cat)) &&
        (!f || fold(`${i.title} ${i.description} ${i.idealFor}`).includes(f)),
    );
  }, [cat, q, wish]);

  async function toggle(i: StoreItem) {
    const on = wish.includes(i.id);
    try {
      await saveSetting(session, "store.wishlist", on ? wish.filter((x) => x !== i.id) : [...wish, i.id]);
      await invalidate("settings");
      if (!on) toast.ok(`“${i.title}” está na sua lista. Avisamos quando abrir.`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const chips: { id: typeof cat; label: string }[] = [
    { id: "all", label: `Todos (${STORE_ITEMS.length})` },
    ...STORE_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
    { id: "wish", label: `Minha lista (${wish.length})` },
  ];

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Loja" meta="Em breve" />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1120px] px-8 py-8 max-md:px-4 max-md:py-5">
          <section className="today-card relative overflow-hidden rounded-[22px] bg-tally p-7 text-tally-ink max-md:p-5">
            <p className="text-[13px] font-medium opacity-80">Loja IMUNIXX · em breve</p>
            <h2 className="condensed mt-1 max-w-[620px] text-[32px] leading-[1.1] font-semibold tracking-[-0.02em] max-md:text-[24px]">
              Monte o seu IMUNIXX com só o que faz sentido para você.
            </h2>
            <p className="mt-2 max-w-[620px] text-sm opacity-85">
              Recursos extras e opcionais, de {priceLabel(299)} a {priceLabel(1490)}, pagos uma vez. Tudo o que o app já faz continua
              incluso. As compras ainda não estão abertas: marque com ♥ os que você quer e avisamos quando chegarem.
            </p>
          </section>

          <section className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[13px] font-medium text-tally">Vitrine de {monthLabel(month).toLowerCase()}</p>
                <h2 className="condensed text-[26px] font-semibold tracking-[-0.02em]">5 recursos escolhidos para este mês</h2>
              </div>
              <p className="text-[13px] text-ink-muted">Todo mês a vitrine sorteia 5 novos. Os outros voltam em outros meses.</p>
            </div>
            <ul className="mt-4 grid grid-cols-5 gap-3 max-xl:grid-cols-3 max-md:grid-cols-1">
              {monthly.map((i, n) => (
                <li key={i.id} className={cn("today-card overflow-hidden rounded-[18px] border border-tally/40 bg-raised", n === 0 && "max-xl:col-span-3 max-md:col-span-1")} style={{ animationDelay: `${n * 60}ms` }}>
                  <button type="button" onClick={() => setOpen(i)} className="block w-full text-left" aria-label={`Ver detalhes de ${i.title}`}>
                    <StoreArt item={i} className="aspect-[16/10] w-full" />
                    <div className="p-3.5">
                      <h3 className="text-[14.5px] leading-snug font-semibold">{i.title}</h3>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="condensed text-[17px] font-semibold">{priceLabel(i.priceCents)}</span>
                        <span className="rounded-full bg-tally-soft px-2 py-0.5 text-[11px] text-tally">Do mês</span>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <h2 className="condensed mt-10 text-[20px] font-semibold">Todo o catálogo</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="relative max-md:w-full">
              <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden />
              <input className={cn(inputClass, "w-[240px] pl-8 max-md:w-full")} placeholder="Buscar recurso" aria-label="Buscar recurso" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div role="group" aria-label="Categorias" className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={cat === c.id}
                  onClick={() => setCat(c.id)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[13px] transition-colors",
                    cat === c.id ? "border-tally bg-tally-soft text-ink" : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {items.length === 0 ? (
            <p className="mt-10 text-center text-sm text-ink-muted">
              {cat === "wish" ? "Sua lista está vazia. Toque no ♥ de um recurso para guardar." : "Nenhum recurso encontrado com essa busca."}
            </p>
          ) : (
            <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
              {items.map((i) => {
                const on = wish.includes(i.id);
                return (
                  <li key={i.id} className="today-card group flex flex-col overflow-hidden rounded-[18px] border border-line bg-raised">
                    <button type="button" onClick={() => setOpen(i)} className="text-left" aria-label={`Ver detalhes de ${i.title}`}>
                      <StoreArt item={i} className="aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none" />
                    </button>
                    <div className="flex flex-1 flex-col p-4">
                      <div className="text-[11.5px] text-ink-faint">{STORE_CATEGORIES.find((c) => c.id === i.category)!.label}</div>
                      <h3 className="mt-0.5 text-[15px] leading-snug font-semibold">{i.title}</h3>
                      <p className="mt-1 line-clamp-3 text-[13px] text-ink-muted">{i.description}</p>
                      <div className="mt-auto flex items-center gap-2 pt-4">
                        <span className="condensed text-[17px] font-semibold">{priceLabel(i.priceCents)}</span>
                        <span className="rounded-full bg-hover px-2 py-0.5 text-[11px] text-ink-muted">Em breve</span>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={on ? `Tirar ${i.title} da minha lista` : `Quero ${i.title}`}
                          onClick={() => void toggle(i)}
                          className={cn("ml-auto grid size-8 place-items-center rounded-full transition-colors", on ? "bg-tally text-tally-ink" : "text-ink-muted hover:bg-hover hover:text-ink")}
                        >
                          <Heart size={15} fill={on ? "currentColor" : "none"} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-8 flex items-start gap-2 text-xs text-ink-faint">
            <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
            Recursos comprados ficarão guardados na sua licença e continuarão seus em todas as atualizações e aparelhos. Você também pode
            esconder do menu as ferramentas que não usa, em Configurações → Geral → Ferramentas no menu.
          </p>
        </div>
      </div>

      <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""} width={520}>
        {open && (
          <div>
            <StoreArt item={open} big className="-mx-5 -mt-1 aspect-[16/8]" />
            <p className="mt-4 text-sm">{open.description}</p>
            <div className="mt-3 rounded-ctl bg-hover p-3 text-[13px]">
              <span className="font-medium">Ideal para: </span>
              <span className="text-ink-muted">{open.idealFor}</span>
            </div>
            <ul className="mt-3 space-y-1 text-[13px] text-ink-muted">
              <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-ok" />Pagamento único, sem mensalidade.</li>
              <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-ok" />Continua seu em todas as atualizações.</li>
              <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-ok" />Opcional: o app funciona completo sem ele.</li>
            </ul>
            <div className="mt-5 flex items-center gap-3">
              <span className="condensed text-[22px] font-semibold">{priceLabel(open.priceCents)}</span>
              <span className="text-xs text-ink-faint">Compras abrem em breve</span>
              <Button className="ml-auto" variant={wish.includes(open.id) ? "secondary" : "primary"} onClick={() => void toggle(open)}>
                <Heart size={14} fill={wish.includes(open.id) ? "currentColor" : "none"} />
                {wish.includes(open.id) ? "Na minha lista" : "Quero este"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
