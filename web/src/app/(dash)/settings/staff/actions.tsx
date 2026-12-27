import { isStandIn } from "@/lib/login";
import { Eye, Mail, Trash2, type LucideIcon } from "lucide-react";
import type { Person } from "@/lib/staff";

export type RowActions = { view: (p: Person) => void; remove: (p: Person) => void };

/** One button on a person's row. To add one, add an entry to the list below. */
export type StaffAction = {
  id: string;
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  /** `editable` means the signed-in account may change this person. */
  show: (p: Person, editable: boolean) => boolean;
  /** A link instead of a button. */
  href?: (p: Person) => string;
  run?: (p: Person, on: RowActions) => void;
};

export const STAFF_ACTIONS: StaffAction[] = [
  { id: "view", label: "View", icon: Eye, show: () => true, run: (p, on) => on.view(p) },
  { id: "email", label: "Email", icon: Mail, show: (p) => !!p.email && !isStandIn(p.email), href: (p) => `mailto:${p.email}` },
  { id: "remove", label: "Remove", icon: Trash2, danger: true, show: (_, editable) => editable, run: (p, on) => on.remove(p) },
];
