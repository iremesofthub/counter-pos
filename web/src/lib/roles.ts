export type Role = "owner" | "manager" | "cashier" | "kitchen" | "waiter";

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier", kitchen: "Kitchen", waiter: "Waiter" };

/** Staff-run screens: the admin roles (owner, manager) never work the till (owner's decision, 21 Dec 2026). */
const STAFF_SCREENS = new Set(["/pos", "/kitchen", "/reception", "/pickup", "/waiter"]);

/** Hidden until the owner's boss accepts it (owner's decision, 26 Dec 2026). Set to true to bring it back. */
const CLOSE_DAY: boolean = false;

/** Which screens a role opens. The sidebar only hides the others. */
export function canOpen(role: Role, path: string): boolean {
  if (path === "/close" && !CLOSE_DAY) return false;
  if (role === "owner") return !STAFF_SCREENS.has(path);
  if (role === "manager") return path !== "/superadmin" && !STAFF_SCREENS.has(path);
  if (role === "cashier") return ["/", "/pos", "/close", "/pickup", "/reception", "/account", "/account/edit"].includes(path);
  if (role === "waiter") return ["/waiter", "/pos", "/account", "/account/edit"].includes(path);
  return path === "/kitchen" || path === "/account" || path === "/account/edit";
}

export const home = (role: Role) => (role === "kitchen" ? "/kitchen" : role === "waiter" ? "/waiter" : role === "cashier" ? "/pos" : "/");

/** The roles someone may invite, change or remove. */
export const manages = (role: Role): Role[] =>
  role === "owner" ? ["manager", "cashier", "waiter", "kitchen"] : role === "manager" ? ["cashier", "waiter", "kitchen"] : [];
