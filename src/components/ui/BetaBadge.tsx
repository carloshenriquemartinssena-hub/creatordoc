/** Marks the app as a public test version (src/app/links.ts → BETA). */
export function BetaBadge() {
  return (
    <span
      title="Versão beta: tudo o que está disponível funciona, e ainda estamos ajustando detalhes."
      className="inline-flex h-[17px] items-center rounded-[4px] border border-tally/40 px-1.5 text-[10.5px] leading-none font-medium tracking-[0.02em] text-tally"
    >
      Beta
    </span>
  );
}
