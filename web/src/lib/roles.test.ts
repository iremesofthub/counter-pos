import { describe, expect, it } from "vitest";
import { canOpen, home, manages, type Role } from "./roles";

describe("roles", () => {
  it("opens only the screens each role is allowed", () => {
    const screens = [
      "/", "/pos", "/new-product", "/close", "/reception", "/pickup", "/waiter", "/kitchen", "/account", "/account/edit", "/account/preferences", "/stock", "/menu", "/reports",
      "/settings", "/settings/staff", "/settings/features", "/settings/tables", "/settings/printer",
      "/superadmin", "/superadmin/businesses", "/superadmin/business", "/superadmin/plans",
    ];
    const owner = screens.filter((path) => canOpen("owner", path));
    const manager = screens.filter((path) => canOpen("manager", path));
    const cashier = screens.filter((path) => canOpen("cashier", path));
    const waiter = screens.filter((path) => canOpen("waiter", path));
    const kitchen = screens.filter((path) => canOpen("kitchen", path));

    // The admin roles never work the staff screens (owner's decision, 21 Dec 2026).
    const staffScreens = ["/pos", "/new-product", "/reception", "/pickup", "/waiter", "/kitchen"];
    expect(owner).toEqual(screens.filter((path) => !staffScreens.includes(path)));
    expect(manager).toEqual(screens.filter((path) => !path.startsWith("/superadmin") && !staffScreens.includes(path)));
    expect(cashier).toEqual(["/", "/pos", "/new-product", "/close", "/reception", "/pickup", "/account", "/account/edit", "/account/preferences", "/settings/tables"]);
    expect(waiter).toEqual(["/pos", "/waiter", "/account", "/account/edit", "/account/preferences"]);
    expect(kitchen).toEqual(["/kitchen", "/account", "/account/edit", "/account/preferences"]);
  });

  it("sends each role to its home screen", () => {
    const expected: Record<Role, string> = { owner: "/", manager: "/", cashier: "/pos", waiter: "/waiter", kitchen: "/kitchen" };
    for (const [role, path] of Object.entries(expected)) expect(home(role as Role)).toBe(path);
  });

  it("lets only the allowed roles invite or manage each rank", () => {
    expect(manages("owner")).toEqual(["manager", "cashier", "waiter", "kitchen"]);
    expect(manages("manager")).toEqual(["cashier", "waiter", "kitchen"]);
    expect(manages("cashier")).toEqual([]);
    expect(manages("waiter")).toEqual([]);
    expect(manages("kitchen")).toEqual([]);
  });
});
