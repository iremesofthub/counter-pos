/* eslint-disable @typescript-eslint/no-require-imports */
// The Wi-Fi hub: a small server on the cashier computer for kitchen and waiter devices.
// It listens on the shop network, so it serves only its own page and the calls below;
// the rest of the app stays on 127.0.0.1. Plain Node, so tests can run it without Electron.
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const PORT = 34418;
const KINDS = ["kitchen", "waiter"];
/** Who may use the waiter screen. */
const WAITER_ROLES = ["waiter", "cashier", "manager", "owner"];
const CODE_MS = 5 * 60_000;
const SESSION_MS = 12 * 60 * 60_000;
const TRIES = 5;
const WAIT_MS = 60_000;
const BODY_LIMIT = 2_000;
/** The only moves the kitchen may make. */
const NEXT = { new: ["preparing"], preparing: ["ready"], ready: ["preparing", "served"] };
/** The cashier app repeats its orders every few seconds; after this long without, they are old news. */
const STALE_MS = 30_000;

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Matches hashPin in src/lib/pin.ts. */
function checkPin(pin, stored) {
  const [salt, hash] = String(stored).split(":");
  return !!hash && same(crypto.pbkdf2Sync(pin, salt, 100_000, 32, "sha256").toString("hex"), hash);
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254."))
    .map((i) => i.address);
}

function createHub({ file, port = PORT, now = Date.now, page = path.join(__dirname, "hub-page.html"), onChange = () => {} }) {
  let state = { enabled: false, business: "", staff: [], devices: [], changes: [], seq: 0 };
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    // First run, or an unreadable file: start switched off with nothing paired.
  }
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state));
    fs.renameSync(`${file}.tmp`, file);
  };

  let server = null;
  // Sent by the cashier app; kept in memory only, since the app sends them again after a restart.
  let tickets = [];
  let heard = 0;
  /** The orders as the kitchen last left them, including moves the cashier app has not saved yet. */
  const current = () => {
    const moved = new Map(state.changes.map((c) => [c.id, c.status]));
    return tickets.map((t) => ({ ...t, status: moved.get(t.id) ?? t.status })).filter((t) => t.status !== "served");
  };
  const board = () => ({ orders: current(), now: now(), live: now() - heard < STALE_MS });
  let problem = "";
  let pairing = null; // { code, kind, expires, tries }
  const wrongPins = new Map(); // by person, so a second device does not give more guesses

  const waiters = () => state.staff.filter((p) => WAITER_ROLES.includes(p.role));
  const personOn = (device) => {
    const s = device.session;
    if (!s || s.until < now()) return null;
    return waiters().find((p) => p.userId === s.userId) ?? null;
  };

  /** What a device may see about itself. PIN hashes never leave this computer. */
  const view = (device) => {
    const person = personOn(device);
    return {
      kind: device.kind,
      name: device.name,
      ...(device.kind === "waiter" && {
        person: person && { userId: person.userId, name: person.name },
        people: person ? [] : waiters().filter((p) => p.pinHash).map((p) => ({ userId: p.userId, name: p.name })),
      }),
    };
  };

  function deviceFor(request) {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.authorization ?? "")?.[1];
    if (!token) return null;
    const hash = sha(token);
    return state.devices.find((d) => same(d.tokenHash, hash)) ?? null;
  }

  const routes = {
    "POST /api/pair": (body) => {
      if (!pairing || pairing.expires < now()) return [403, "Ask for a new code on the cashier computer."];
      if (String(body.code) !== pairing.code) {
        pairing.tries += 1;
        if (pairing.tries >= TRIES) pairing = null;
        return [403, "That code is not right."];
      }
      const token = crypto.randomBytes(32).toString("hex");
      const device = {
        id: crypto.randomUUID(),
        name: String(body.name ?? "").trim().slice(0, 40) || (pairing.kind === "kitchen" ? "Kitchen screen" : "Waiter phone"),
        kind: pairing.kind,
        tokenHash: sha(token),
        pairedAt: now(),
      };
      pairing = null; // one device per code
      state.devices.push(device);
      save();
      return [200, { token, ...view(device) }];
    },
    "GET /api/me": (_body, device) => [200, view(device)],
    "GET /api/orders": (_body, device) => (device.kind === "kitchen" ? [200, board()] : [403, "This device is not a kitchen screen."]),
    "POST /api/orders/status": (body, device) => {
      if (device.kind !== "kitchen") return [403, "This device is not a kitchen screen."];
      const ticket = current().find((t) => t.id === body.id);
      if (!ticket) return [404, "That order is no longer on the list."];
      // A second tap on a weak signal asks for where the order already is.
      if (ticket.status === body.status) return [200, board()];
      if (!NEXT[ticket.status]?.includes(body.status)) return [409, "That order has already moved on."];
      state.seq += 1;
      state.changes.push({ seq: state.seq, id: ticket.id, status: body.status });
      save();
      onChange();
      return [200, board()];
    },
    "POST /api/sign-in": (body, device) => {
      if (device.kind !== "waiter") return [403, "This device is not a waiter phone."];
      const person = waiters().find((p) => p.userId === body.userId && p.pinHash);
      if (!person) return [403, "That person cannot sign in here."];
      const wrong = wrongPins.get(person.userId) ?? { count: 0, until: 0 };
      if (wrong.until > now()) return [429, "Too many tries. Wait a minute."];
      if (!/^\d{4,6}$/.test(String(body.pin)) || !checkPin(String(body.pin), person.pinHash)) {
        wrong.count += 1;
        if (wrong.count % TRIES === 0) wrong.until = now() + WAIT_MS;
        wrongPins.set(person.userId, wrong);
        return [403, "That PIN is not right."];
      }
      wrongPins.delete(person.userId);
      device.session = { userId: person.userId, until: now() + SESSION_MS };
      save();
      return [200, view(device)];
    },
    "POST /api/sign-out": (_body, device) => {
      delete device.session;
      save();
      return [200, view(device)];
    },
  };

  function reply(response, status, body, type = "application/json") {
    response.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    response.end(type === "application/json" ? JSON.stringify(typeof body === "string" ? { error: body } : body) : body);
  }

  function handle(request, response) {
    const url = request.url.split("?")[0];
    if (request.method === "GET" && url === "/") return reply(response, 200, fs.readFileSync(page), "text/html; charset=utf-8");
    const route = routes[`${request.method} ${url}`];
    if (!route) return reply(response, 404, "Not found.");

    let device = null;
    if (url !== "/api/pair") {
      device = deviceFor(request);
      if (!device) return reply(response, 401, "This device is not paired.");
    }
    let text = "";
    request.on("data", (chunk) => {
      text += chunk;
      if (text.length > BODY_LIMIT) request.destroy();
    });
    request.on("end", () => {
      try {
        const body = text ? JSON.parse(text) : {};
        const [status, result] = route(body ?? {}, device);
        reply(response, status, result);
      } catch {
        reply(response, 400, "That request could not be read.");
      }
    });
  }

  function start() {
    if (server || !state.enabled) return Promise.resolve();
    problem = "";
    return new Promise((resolve) => {
      const next = http.createServer(handle);
      next.once("error", (error) => {
        problem = error.code === "EADDRINUSE" ? `Port ${port} is used by another program.` : error.message;
        resolve();
      });
      next.listen(port, "0.0.0.0", () => {
        server = next;
        resolve();
      });
    });
  }

  function stop() {
    pairing = null;
    const current = server;
    server = null;
    if (!current) return Promise.resolve();
    current.closeAllConnections();
    return new Promise((resolve) => current.close(() => resolve()));
  }

  return {
    start,
    stop,
    status() {
      const listening = server ? server.address().port : port;
      return {
        enabled: state.enabled,
        running: !!server,
        error: problem,
        addresses: lanAddresses().map((ip) => `http://${ip}:${listening}`),
        devices: state.devices.map((d) => ({ id: d.id, name: d.name, kind: d.kind, pairedAt: d.pairedAt, person: personOn(d)?.name ?? "" })),
        waiters: waiters().map((p) => ({ name: p.name, ready: !!p.pinHash })),
        port: listening,
      };
    },
    async setEnabled(on) {
      state.enabled = !!on;
      save();
      if (on) await start();
      else await stop();
    },
    pairCode(kind) {
      if (!KINDS.includes(kind)) throw new Error("Unknown device kind.");
      if (!server) throw new Error("Switch the hub on first.");
      pairing = { code: String(crypto.randomInt(0, 1_000_000)).padStart(6, "0"), kind, expires: now() + CODE_MS, tries: 0 };
      return { code: pairing.code, expires: pairing.expires };
    },
    remove(id) {
      state.devices = state.devices.filter((d) => d.id !== id);
      save();
    },
    /** The orders being prepared, from the cashier app. */
    setOrders(business, orders) {
      if (!business || business !== state.business || !Array.isArray(orders)) return;
      tickets = orders;
      heard = now();
    },
    /** Kitchen moves the cashier app has still to save; kept on disk until it says it has. */
    changes: () => [...state.changes],
    saved(seqs) {
      const done = new Set(seqs);
      // Keep showing the new status until the next list of orders carries it.
      for (const c of state.changes.filter((c) => done.has(c.seq))) tickets = tickets.map((t) => (t.id === c.id ? { ...t, status: c.status } : t));
      state.changes = state.changes.filter((c) => !done.has(c.seq));
      save();
    },
    /** The till's staff list. A missing hash means "not sent to this account", so a known one is kept. */
    setStaff(business, staff) {
      if (!business || !Array.isArray(staff)) return;
      if (state.business && state.business !== business) {
        // Another business signed in on this computer: its devices and people are not ours.
        state.devices = [];
        state.staff = [];
        state.changes = [];
        tickets = [];
        heard = 0;
        pairing = null;
      }
      const known = new Map(state.staff.map((p) => [p.userId, p.pinHash]));
      const next = staff.map((p) => ({
        userId: String(p.user_id),
        name: String(p.name),
        role: String(p.role),
        pinHash: p.pin_hash || known.get(String(p.user_id)) || null,
      }));
      if (state.business === business && JSON.stringify(state.staff) === JSON.stringify(next)) return;
      state.business = business;
      state.staff = next;
      save();
    },
  };
}

module.exports = { createHub, PORT };
