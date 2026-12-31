import { describe, expect, it } from "vitest";
import { checkPin, hashPin, pinPassword, validPin } from "./pin";
import { canOpen, manages } from "./roles";
import { canAddStock, whoIs, type Person } from "./staff";

const person = (user_id: string, role: Person["role"], pin_hash: string | null = "x:y"): Person => ({ user_id, role, pin_hash, name: user_id, email: null });

describe("PINs", () => {
  it("checks a PIN against its salted hash", async () => {
    const stored = await hashPin("4821");
    expect(await checkPin("4821", stored)).toBe(true);
    expect(await checkPin("4822", stored)).toBe(false);
    expect(await hashPin("4821")).not.toBe(stored);
  });
  it("accepts four to six digits only", () => {
    expect([validPin("1234"), validPin("123456"), validPin("123"), validPin("12a4")]).toEqual([true, true, false, false]);
  });
  it("turns a PIN into the longer password Supabase needs", () => {
    expect(pinPassword("2222")).toBe("counter-pin-2222");
    expect(pinPassword("2222").length).toBeGreaterThanOrEqual(8);
  });
});

describe("roles", () => {
  it("limits screens", () => {
    expect(canOpen("cashier", "/pos")).toBe(true);
    expect(canOpen("cashier", "/waiter")).toBe(false);
    expect(canOpen("cashier", "/kitchen")).toBe(false);
    expect(canOpen("cashier", "/stock")).toBe(false);
    expect(canOpen("kitchen", "/pos")).toBe(false);
    expect(canOpen("manager", "/settings/features")).toBe(true);
    expect(canOpen("manager", "/superadmin")).toBe(false);
    expect(canOpen("owner", "/superadmin")).toBe(true);
    // Admin stays off the staff screens; the till belongs to the staff roles.
    expect(canOpen("owner", "/pos")).toBe(false);
    expect(canOpen("owner", "/kitchen")).toBe(false);
    expect(canOpen("manager", "/pos")).toBe(false);
    expect(canOpen("manager", "/waiter")).toBe(false);
    expect(canOpen("cashier", "/pos")).toBe(true);
  });
  it("lets a manager handle only cashiers, waiters and kitchen", () => {
    expect(manages("manager")).toEqual(["cashier", "waiter", "kitchen"]);
    expect(canOpen("waiter", "/waiter")).toBe(true);
    expect(canOpen("waiter", "/pos")).toBe(true);
    expect(manages("cashier")).toEqual([]);
  });
});

describe("who is using the till", () => {
  const staff = [person("boss", "owner"), person("ann", "cashier")];
  it("is locked once two people have PINs, until one unlocks", () => {
    expect(whoIs("boss", "owner", staff, "").locked).toBe(true);
    expect(whoIs("boss", "owner", staff, "ann")).toMatchObject({ role: "cashier", name: "ann", locked: false });
  });
  it("stays open when the signed-in person has no PIN, or is the only one", () => {
    expect(whoIs("boss", "owner", [person("boss", "owner", null), person("ann", "cashier")], "").locked).toBe(false);
    expect(whoIs("boss", "owner", [person("boss", "owner")], "")).toMatchObject({ locked: false, userId: "boss" });
  });
  it("locks again when the unlocked person is removed", () => {
    expect(whoIs("boss", "owner", [...staff, person("eve", "manager")], "gone").locked).toBe(true);
  });
  it("uses the signed-in account name until the staff list has synced", () => {
    expect(whoIs("cashier-1", "cashier", [], "", "aline@example.com").name).toBe("aline");
    expect(whoIs("ann", "cashier", staff, "", "ann@example.com").name).toBe("ann");
  });
});

describe("canAddStock", () => {
  const cashier = (id: string, stock_access: boolean): Person => ({ ...person(id, "cashier"), stock_access });
  const me = (userId: string, staff: Person[]) => ({ ...whoIs(userId, "cashier", staff, ""), userId });

  it("needs the admin's switch", () => {
    expect(canAddStock(me("a", [cashier("a", true)]), "a")).toBe(true);
    expect(canAddStock(me("a", [cashier("a", false)]), "a")).toBe(false);
  });

  it("needs both the signed-in account and the person who unlocked the till", () => {
    const staff = [cashier("a", true), cashier("b", false)];
    expect(canAddStock(me("b", staff), "a")).toBe(false);
    expect(canAddStock(me("a", staff), "b")).toBe(false);
  });
});
