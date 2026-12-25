import { db } from "@/lib/db";
import type { Product } from "@/lib/types";
import { cleanProduct, uniqueProduct } from "./logic";

const queue = (recordId: string) => db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId, at: Date.now() });

export function saveProduct(input: Product) {
  const product = cleanProduct(input);
  return db.transaction("rw", [db.products, db.outbox], async () => {
    uniqueProduct(product, await db.products.toArray());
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

/** Which products are made to order: their sales go to the kitchen screen. */
export function setPrepared(ids: string[], prepared: boolean) {
  return db.transaction("rw", [db.products, db.outbox], async () => {
    for (const id of ids) {
      await db.products.update(id, { prepared });
      await queue(id);
    }
  });
}
