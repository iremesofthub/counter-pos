// The floor map: where each table stands, in percent of the room's width and height.

export type FloorTable = { id: string; name: string; area: string; pos_x: number | null; pos_y: number | null };

/** Keeps a table's centre far enough from the walls to be seen whole. */
export const clamp = (value: number) => Math.min(92, Math.max(8, Math.round(value)));

/** The rooms or zones in use, with the unnamed one first. */
export const areas = (tables: FloorTable[]): string[] =>
  [...new Set(tables.map((t) => t.area))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

/** Saved places; the rest wait in rows of five, so moving one table does not shift the others. */
export function places(tables: FloorTable[]): Map<string, { x: number; y: number }> {
  return new Map(tables.map((t, n) => {
    if (t.pos_x !== null && t.pos_y !== null) return [t.id, { x: t.pos_x, y: t.pos_y }];
    return [t.id, { x: 10 + (n % 5) * 20, y: clamp(14 + Math.floor(n / 5) * 24) }];
  }));
}
