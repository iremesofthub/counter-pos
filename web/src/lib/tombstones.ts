/**
 * Stock items deleted on this device. Supabase has no delete permission for stock yet, so
 * these local tombstones keep pulled rows from restoring an item the user deleted.
 */
export const DELETED_STOCK_PREFIX = "deletedStock:";

export const deletedStockKey = (id: string) => `${DELETED_STOCK_PREFIX}${id}`;

export function deletedStockIds(meta: readonly { key: string }[]): Set<string> {
  return new Set(
    meta.filter((row) => row.key.startsWith(DELETED_STOCK_PREFIX)).map((row) => row.key.slice(DELETED_STOCK_PREFIX.length)),
  );
}

export function hideDeletedStock<T extends { id: string }>(rows: T[], deleted: ReadonlySet<string>): T[] {
  return rows.filter((row) => !deleted.has(row.id));
}

export function hideDeletedMovements<T extends { stockId: string }>(rows: T[], deleted: ReadonlySet<string>): T[] {
  return rows.filter((row) => !deleted.has(row.stockId));
}
