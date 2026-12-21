import { NextResponse } from "next/server";
import net from "net";

/**
 * POST /api/print/network
 *
 * Forwards ESC/POS bytes to a network receipt printer (e.g. CH-POS80) over raw TCP.
 * Browsers cannot open raw TCP sockets, so this server-side endpoint acts as a proxy.
 *
 * Body: { address: "host:port" | "host", bytes: "<base64>" }
 * Default port is 9100 when none is given.
 */
export async function POST(req: Request): Promise<NextResponse> {
  let address: string;
  let bytesB64: string;
  try {
    const body = await req.json();
    address = body.address;
    bytesB64 = body.bytes;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!address || typeof address !== "string") {
    return NextResponse.json({ error: "Missing printer address." }, { status: 400 });
  }
  if (!bytesB64 || typeof bytesB64 !== "string") {
    return NextResponse.json({ error: "Missing print data." }, { status: 400 });
  }

  // Split host:port; default to the standard raw-TCP ESC/POS port 9100.
  const lastColon = address.lastIndexOf(":");
  const host = lastColon === -1 ? address : address.slice(0, lastColon);
  const port = lastColon === -1 ? 9100 : Number(address.slice(lastColon + 1));

  if (!host || !port || !Number.isInteger(port) || port < 1 || port > 65535) {
    return NextResponse.json({ error: "Invalid printer address." }, { status: 400 });
  }

  let data: Buffer;
  try {
    data = Buffer.from(bytesB64, "base64");
  } catch {
    return NextResponse.json({ error: "Invalid print data encoding." }, { status: 400 });
  }

  return new Promise<NextResponse>((resolve) => {
    const socket = net.createConnection(port, host);
    let settled = false;

    const fail = (message: string, status = 502) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(NextResponse.json({ error: message }, { status }));
    };

    socket.setTimeout(10_000);
    socket.once("connect", () => {
      socket.write(data, (err) => {
        if (err) { fail(err.message); return; }
        socket.end(() => {
          if (settled) return;
          settled = true;
          socket.destroy();
          resolve(NextResponse.json({ ok: true }));
        });
      });
    });
    socket.once("error", (e) => fail(e.message));
    socket.once("timeout", () => fail("Connection timed out. Check the printer address and that it is on."));
  });
}
