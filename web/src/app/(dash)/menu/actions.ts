import { db } from "@/lib/db";
import type { Product } from "@/lib/types";
import { cleanProduct } from "./logic";

const queue = (recordId: string) => db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId, at: Date.now() });

export function saveProduct(input: Product) {
  const product = cleanProduct(input);
  return db.transaction("rw", [db.products, db.outbox], async () => {
    const twin = (await db.products.toArray()).find((p) => p.id !== product.id && p.name.toLowerCase() === product.name.toLowerCase());
    if (twin) throw new Error(`“${twin.name}” already exists.`);
    await db.products.put(product);
    await queue(product.id);
  });
}

export function setAvailable(id: string, available: boolean) {
  return db.transaction("rw", [db.products, db.outbox], async () => {
    await db.products.update(id, { available });
    await queue(id);
  });
}
