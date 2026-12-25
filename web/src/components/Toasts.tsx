/** Pop-up cards in a corner for things that need someone now. They stay until dealt with. */
export function Toasts({ label, place = "top", children }: { label: string; place?: "top" | "bottom"; children: React.ReactNode }) {
  return (
    <aside aria-label={label} aria-live="polite"
      className={`fixed right-3 ${place === "top" ? "top-[calc(var(--titlebar-height)+4.5rem)]" : "bottom-3"} z-[9] flex max-h-[calc(100dvh-var(--titlebar-height)-6rem)] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 overflow-y-auto`}>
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
