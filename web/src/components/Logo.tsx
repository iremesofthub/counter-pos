import { BRAND } from "@/lib/brand";

/** The app's own mark, as drawn: no box or recolouring behind it. */
export function Logo({ className = "size-8" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local file, needed at once and offline
  return <img src="/logo.png" alt={`${BRAND} logo`} width={512} height={512} className={`shrink-0 object-contain ${className}`} />;
}

/** Shown while the app opens. */
export function Splash({ note }: { note?: string }) {
  return (
    <div role="status" className="grid min-h-[calc(100vh-var(--titlebar-height))] place-items-center p-8 text-center">
      <div className="flex flex-col items-center gap-4">
        <Logo className="size-28 animate-pulse motion-reduce:animate-none" />
        <span className="text-2xl font-bold tracking-wide">{BRAND}</span>
        <span className="text-muted">{note ?? "Opening…"}</span>
      </div>
    </div>
  );
}
