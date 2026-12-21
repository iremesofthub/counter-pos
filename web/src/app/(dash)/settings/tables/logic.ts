/** What a table's QR code opens. The code sits after "#", so it is never sent in a request for the page. */
export const menuLink = (address: string, code: string) => `${address.replace(/\/+$/, "")}/m#t=${code}`;

/** An address only this computer can open, so a phone scanning it would fail. */
export const onlyThisComputer = (address: string) => /\/\/(localhost|127\.|\[::1\])/.test(address);

/** The next free table numbers, so "add 5 tables" never repeats a name. */
export function nextNames(taken: string[], count: number): string[] {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const names: string[] = [];
  for (let n = 1; names.length < count; n++) if (!used.has(String(n))) names.push(String(n));
  return names;
}

/** Numbers in number order (2 before 10), then names. */
export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });
