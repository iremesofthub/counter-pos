import { BRAND } from "@/lib/brand";

/** The app's own mark, as drawn: no box or recolouring behind it. */
export function Logo({ className = "size-8" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local file, needed at once and offline
  return <img src="/logo.png" alt={`${BRAND} logo`} width={512} height={512} className={`shrink-0 object-contain ${className}`} />;
}
