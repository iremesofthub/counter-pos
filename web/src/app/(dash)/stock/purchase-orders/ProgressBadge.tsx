import type { Progress } from "./logic";

const STYLE: Record<Progress, string> = {
  draft: "bg-tint text-muted",
  approved: "bg-tint text-link",
  ordered: "bg-accent/10 text-link",
  "part received": "bg-warn/10 text-warn",
  received: "bg-ok/10 text-ok",
  cancelled: "bg-bad/10 text-bad",
  closed: "bg-tint text-muted",
};

export const ProgressBadge = ({ state }: { state: Progress }) => (
  <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium capitalize ${STYLE[state]}`}>{state}</span>
);
