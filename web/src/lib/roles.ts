export type Role = "owner" | "manager" | "cashier" | "kitchen" | "waiter";

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier", kitchen: "Kitchen", waiter: "Waiter" };

/** Staff-run screens: the admin roles (owner, manager) never work the till (owner's decision, 21 Dec 2026). */
const STAFF_SCREENS = new Set(["/pos", "/kitchen", "/reception", "/pickup", "/waiter", "/new-product"]);

/** Which screens a role opens. The sidebar only hides the others. */
export function canOpen(role: Role, path: string): boolean {
  if (role === "owner") return !STAFF_SCREENS.has(path);
  if (role === "manager") return path !== "/superadmin" && !path.startsWith("/superadmin/") && !STAFF_SCREENS.has(path);
  if (role === "cashier") return ["/", "/pos", "/new-product", "/close", "/pickup", "/reception", "/settings/tables", "/account", "/account/edit", "/account/preferences"].includes(path);
  if (role === "waiter") return ["/waiter", "/pos", "/account", "/account/edit", "/account/preferences"].includes(path);
  return path === "/kitchen" || path === "/account" || path === "/account/edit" || path === "/account/preferences";
}

export const home = (role: Role) => (role === "kitchen" ? "/kitchen" : role === "waiter" ? "/waiter" : role === "cashier" ? "/pos" : "/");

/** The roles someone may invite, change or remove. */
export const manages = (role: Role): Role[] =>
  role === "owner" ? ["manager", "cashier", "waiter", "kitchen"] : role === "manager" ? ["cashier", "waiter", "kitchen"] : [];
