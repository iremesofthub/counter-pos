import { db } from "@/lib/db";
import type { Supplier } from "@/lib/types";

/** Creates or edits a supplier and queues it for upload. */
export function saveSupplier(input: Omit<Supplier, "id"> & { id?: string }) {
  const name = input.name.trim();
  if (!name) throw new Error("Enter the supplier's name.");

  return db.transaction("rw", [db.suppliers, db.outbox], async () => {
    const twin = (await db.suppliers.toArray()).find((s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase());
    if (twin) throw new Error(`“${twin.name}” already exists.`);
    const id = input.id ?? crypto.randomUUID();
    await db.suppliers.put({
      id, name,
      phone: input.phone?.trim() || undefined,
      email: input.email?.trim() || undefined,
      note: input.note?.trim() || undefined,
      address: input.address?.trim() || undefined,
    });
    await db.outbox.add({ id: crypto.randomUUID(), table: "suppliers", recordId: id, at: Date.now() });
  });
}
