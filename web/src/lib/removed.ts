/**
 * Which orders held on this device should go: the ones the server says it deleted, and, when the
 * whole list was just downloaded (`server`), any it no longer has. A sale still waiting to upload is
 * not on the server yet, so its absence there means nothing.
 */
export function removedOrders(local: string[], deleted: string[], pending: ReadonlySet<string>, server?: ReadonlySet<string>): string[] {
  const gone = new Set(deleted);
  return local.filter((id) => gone.has(id) || (!!server && !server.has(id) && !pending.has(`orders:${id}`)));
}
