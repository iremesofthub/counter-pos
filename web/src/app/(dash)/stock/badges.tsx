import { expiryLevel } from "./logic";
import type { Row } from "./logic";

export const BADGE = { out: ["Out of stock", "bg-bad/10 text-bad"], low: ["Low stock", "bg-warn/10 text-warn"], ok: ["In stock", "bg-ok/10 text-ok"] } as const;

export const Badge = ({ state }: { state: Row["state"] }) => <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${BADGE[state][1]}`}>{BADGE[state][0]}</span>;

export const ExpiryBadge = ({ state, days }: { state: ReturnType<typeof expiryLevel>; days: number | null }) => {
  if (state === "expired") return <span className="whitespace-nowrap rounded-md bg-bad/10 px-2 py-1 text-xs font-medium text-bad">Expired</span>;
  if (state === "soon") return <span className="whitespace-nowrap rounded-md bg-warn/10 px-2 py-1 text-xs font-medium text-warn">{days === 0 ? "Expires today" : `Expires in ${days} d`}</span>;
  return null;
};