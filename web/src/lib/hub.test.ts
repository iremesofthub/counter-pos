import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashPin } from "./pin";
import { canOpen } from "./roles";

const { createHub } = createRequire(import.meta.url)("../../electron/hub.cjs");

let dir: string;
let clock: number;
let hub: ReturnType<typeof createHub>;
let base: string;

const open = async () => {
  hub = createHub({ file: path.join(dir, "hub.json"), port: 0, now: () => clock });
  await hub.setEnabled(true);
  base = `http://127.0.0.1:${hub.status().port}`;
};

async function call(method: string, url: string, body?: unknown, token?: string) {
  const response = await fetch(base + url, {
    method,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
}

const pair = async (kind: "kitchen" | "waiter") =>
  (await call("POST", "/api/pair", { code: hub.pairCode(kind).code, name: "TEST" })).data.token as string;

const staff = async () => [
  { user_id: "w1", name: "TEST Waiter", role: "waiter", pin_hash: await hashPin("4321") },
  { user_id: "k1", name: "TEST Cook", role: "kitchen", pin_hash: await hashPin("1111") },
];

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "hub-"));
  clock = 1_000_000;
  await open();
});
afterEach(async () => {
  await hub.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe("pairing", () => {
  it("gives a paired device its kind, and remembers it after a restart", async () => {
    const token = await pair("kitchen");
    await hub.stop();
    await open();
    expect((await call("GET", "/api/me", undefined, token)).data).toEqual({ kind: "kitchen", name: "TEST" });
  });

  it("refuses devices that are unpaired, removed, or guessing", async () => {
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect((await call("GET", "/api/me", undefined, "a".repeat(64))).status).toBe(401);
    const token = await pair("kitchen");
    hub.remove(hub.status().devices[0].id);
    expect((await call("GET", "/api/me", undefined, token)).status).toBe(401);
  });

  it("uses a code once, and drops it after five wrong tries or five minutes", async () => {
    const { code } = hub.pairCode("waiter");
    expect((await call("POST", "/api/pair", { code })).status).toBe(200);
    expect((await call("POST", "/api/pair", { code })).status).toBe(403);

    const second = hub.pairCode("waiter").code;
    const wrong = second === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) await call("POST", "/api/pair", { code: wrong });
    expect((await call("POST", "/api/pair", { code: second })).status).toBe(403);

    const third = hub.pairCode("waiter").code;
    clock += 5 * 60_000 + 1;
    expect((await call("POST", "/api/pair", { code: third })).status).toBe(403);
  });

  it("serves nothing but its own page and calls", async () => {
    expect((await fetch(`${base}/`)).status).toBe(200);
    for (const url of ["/pos", "/hub.json", "/../main.cjs", "/api/print/network"]) expect((await fetch(base + url)).status).toBe(404);
  });
});

describe("waiter PIN", () => {
  beforeEach(async () => hub.setStaff("b1", await staff()));

  it("signs a waiter in with the right PIN, and never sends the hash", async () => {
    const token = await pair("waiter");
    const before = await call("GET", "/api/me", undefined, token);
    expect(before.data.people).toEqual([{ userId: "w1", name: "TEST Waiter" }]);
    expect((await call("POST", "/api/sign-in", { userId: "w1", pin: "0000" }, token)).status).toBe(403);
    const after = await call("POST", "/api/sign-in", { userId: "w1", pin: "4321" }, token);
    expect(after.data.person).toEqual({ userId: "w1", name: "TEST Waiter" });
    expect(JSON.stringify([before.data, after.data, hub.status()])).not.toMatch(/pin/i);
  });

  it("refuses a kitchen device and a kitchen account", async () => {
    const kitchen = await pair("kitchen");
    expect((await call("POST", "/api/sign-in", { userId: "w1", pin: "4321" }, kitchen)).status).toBe(403);
    const waiter = await pair("waiter");
    expect((await call("POST", "/api/sign-in", { userId: "k1", pin: "1111" }, waiter)).status).toBe(403);
  });

  it("makes guessing wait", async () => {
    const token = await pair("waiter");
    for (let i = 0; i < 5; i++) await call("POST", "/api/sign-in", { userId: "w1", pin: "0000" }, token);
    expect((await call("POST", "/api/sign-in", { userId: "w1", pin: "4321" }, token)).status).toBe(429);
    clock += 60_001;
    expect((await call("POST", "/api/sign-in", { userId: "w1", pin: "4321" }, token)).status).toBe(200);
  });

  it("keeps a known PIN when a cashier account sends none, and signs out removed staff", async () => {
    const token = await pair("waiter");
    hub.setStaff("b1", (await staff()).map((p) => ({ ...p, pin_hash: null })));
    expect((await call("POST", "/api/sign-in", { userId: "w1", pin: "4321" }, token)).status).toBe(200);
    hub.setStaff("b1", []);
    expect((await call("GET", "/api/me", undefined, token)).data.person).toBeNull();
  });

  it("forgets devices and people when another business signs in", async () => {
    const token = await pair("waiter");
    hub.setStaff("b2", []);
    expect((await call("GET", "/api/me", undefined, token)).status).toBe(401);
    expect(hub.status().waiters).toEqual([]);
  });
});

describe("the devices page", () => {
  it("opens for the owner and managers only", () => {
    expect(["owner", "manager", "cashier", "waiter", "kitchen"].map((role) => canOpen(role as Parameters<typeof canOpen>[0], "/settings/devices"))).toEqual([true, true, false, false, false]);
  });
});

describe("kitchen screen", () => {
  const ticket = (id: string, status: string) => ({ id, orderNo: 1, place: "Table 4", status, createdAt: 1, note: "", lines: [] });
  const statuses = async (token: string) => (await call("GET", "/api/orders", undefined, token)).data.orders.map((o: { status: string }) => o.status);
  const move = (token: string, status: string, id = "o1") => call("POST", "/api/orders/status", { id, status }, token);

  beforeEach(() => {
    hub.setStaff("b1", []);
    hub.setOrders("b1", [ticket("o1", "new")]);
  });

  it("shows the cashier's orders and keeps each move until the cashier app has saved it", async () => {
    const token = await pair("kitchen");
    expect((await move(token, "preparing")).status).toBe(200);
    // The cashier app has not saved it yet, so its next list is still behind.
    hub.setOrders("b1", [ticket("o1", "new")]);
    expect(await statuses(token)).toEqual(["preparing"]);
    await hub.stop();
    await open();
    expect(hub.changes()).toEqual([{ seq: 1, id: "o1", status: "preparing" }]);
    hub.setOrders("b1", [ticket("o1", "new")]);
    hub.saved([1]);
    expect(hub.changes()).toEqual([]);
    expect(await statuses(token)).toEqual(["preparing"]);
  });

  it("only moves an order one step, and drops it once served", async () => {
    const token = await pair("kitchen");
    expect((await move(token, "served")).status).toBe(409);
    expect((await move(token, "void")).status).toBe(409);
    await move(token, "preparing");
    expect((await move(token, "preparing")).status).toBe(200);
    await move(token, "ready");
    await move(token, "served");
    expect(await statuses(token)).toEqual([]);
    expect(hub.changes().map((c: { status: string }) => c.status)).toEqual(["preparing", "ready", "served"]);
    expect((await move(token, "ready", "missing")).status).toBe(404);
  });

  it("refuses waiter phones, unpaired devices and another business's orders", async () => {
    const waiter = await pair("waiter");
    expect((await call("GET", "/api/orders", undefined, waiter)).status).toBe(403);
    expect((await move(waiter, "preparing")).status).toBe(403);
    expect((await call("GET", "/api/orders")).status).toBe(401);
    hub.setOrders("b2", [ticket("x", "new")]);
    expect(await statuses(await pair("kitchen"))).toEqual(["new"]);
  });

  it("says when the cashier app has stopped sending orders", async () => {
    const token = await pair("kitchen");
    expect((await call("GET", "/api/orders", undefined, token)).data.live).toBe(true);
    clock += 30_001;
    expect((await call("GET", "/api/orders", undefined, token)).data.live).toBe(false);
  });
});
