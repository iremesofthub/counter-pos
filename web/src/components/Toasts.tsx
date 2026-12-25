/** Pop-up cards in a corner for things that need someone now. They stay until dealt with.
 *  "above" sits them on top of the positioned box they are drawn in, such as a bottom bar. */
export function Toasts({ label, place = "top", children }: { label: string; place?: "top" | "above"; children: React.ReactNode }) {
  return (
    <aside aria-label={label} aria-live="polite"
      className={`right-3 ${place === "top" ? "fixed top-[calc(var(--titlebar-height)+4.5rem)] max-h-[calc(100dvh-var(--titlebar-height)-6rem)]" : "absolute bottom-full mb-3 max-h-[50dvh]"} z-[9] flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 overflow-y-auto`}>
      {children}
    </aside>
  );
}

export function Toast({ title, tone = "border-accent!", children }: { title: string; tone?: string; children: React.ReactNode }) {
  return (
    <article className={`card shrink-0 space-y-2 border-2! p-3 shadow-xl ${tone}`}>
      <h3 className="text-lg font-bold">{title}</h3>
      {children}
    </article>
  );
}
