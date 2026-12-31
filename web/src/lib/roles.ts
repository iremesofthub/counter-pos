export type Role = "owner" | "manager" | "cashier" | "kitchen" | "waiter";

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier", kitchen: "Kitchen", waiter: "Waiter" };

/** Staff-run screens: the admin roles (owner, manager) never work the till (owner's decision, 21 Dec 2026). */
const STAFF_SCREENS = new Set(["/pos", "/kitchen", "/reception", "/pickup", "/waiter", "/new-product"]);

/** The pages the superadmin can take away from a role or a person. Account pages always stay. */
export const PAGES = [
  ["/", "Overview"], ["/pos", "Point of sale"], ["/new-product", "Add product"], ["/pickup", "Reception"],
  ["/kitchen", "Kitchen display"], ["/reception", "Reception display"], ["/waiter", "Waiter"], ["/stock", "Stock"],
  ["/stock/reports", "Stock reports"], ["/menu", "Menu"], ["/settings/tables", "Tables"], ["/close", "Close day"],
  ["/reports", "Reports"], ["/settings", "Settings"],
] as const;

/** The page an address belongs to: the longest match, so Tables is not part of Settings. */
const pageOf = (path: string) =>
  PAGES.map(([p]) => p as string).filter((p) => path === p || (p !== "/" && path.startsWith(`${p}/`))).sort((a, b) => b.length - a.length)[0];

/** Which screens a role opens, less those hidden from this person. The sidebar only hides the others. */
export function canOpen(role: Role, path: string, hidden: readonly string[] = []): boolean {
  const page = pageOf(path);
  return roleOpens(role, path) && !(page && hidden.includes(page));
}

/** The pages there is something to hide from a role. */
export const pagesOf = (role: Role) => PAGES.filter(([path]) => roleOpens(role, path));

function roleOpens(role: Role, path: string): boolean {
  if (role === "owner") return !STAFF_SCREENS.has(path);
  if (role === "manager") return path !== "/superadmin" && !path.startsWith("/superadmin/") && !STAFF_SCREENS.has(path);
  if (role === "cashier") return ["/", "/pos", "/new-product", "/close", "/pickup", "/reception", "/settings/tables", "/account", "/account/edit", "/account/preferences"].includes(path);
  if (role === "waiter") return ["/waiter", "/pos", "/account", "/account/edit", "/account/preferences"].includes(path);
  return path === "/kitchen" || path === "/account" || path === "/account/edit" || path === "/account/preferences";
}

const usualHome = (role: Role) => (role === "kitchen" ? "/kitchen" : role === "waiter" ? "/waiter" : role === "cashier" ? "/pos" : "/");

/** Where someone lands: their role's usual screen, or else the first they still have. */
export function home(role: Role, hidden: readonly string[] = []): string {
  const usual = usualHome(role);
  if (canOpen(role, usual, hidden)) return usual;
  return PAGES.map(([p]) => p as string).find((p) => canOpen(role, p, hidden)) ?? "/account";
}

/** The roles someone may invite, change or remove. */
export const manages = (role: Role): Role[] =>
  role === "owner" ? ["manager", "cashier", "waiter", "kitchen"] : role === "manager" ? ["cashier", "waiter", "kitchen"] : [];
