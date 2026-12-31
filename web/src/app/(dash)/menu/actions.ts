import { db } from "@/lib/db";
import type { Product } from "@/lib/types";
import { cleanProduct, uniqueProduct } from "./logic";

const queue = (recordId: string) => db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId, at: Date.now() });

export function saveProduct(input: Product) {
  const cleaned = cleanProduct(input);
  // Saving a cashier's item with the rest of its details approves it.
  const product = cleaned.review === "pending" ? { ...cleaned, review: "approved" as const } : cleaned;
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

/** A cashier's item as they sent it: unique by name, sellable at once, waiting for the admin. */
export async function addForReview(input: { name: string; category: string; price: number; prepared: boolean; addedBy: string; image?: string }) {
  if (!(input.price > 0)) throw new Error("Enter the price.");
  const { addedBy, ...fields } = input;
  const product: Product = {
    ...cleanProduct({ ...fields, id: crypto.randomUUID(), options: [], recipe: [], available: true }),
    review: "pending", addedBy,
  };
  await saveNew(product);
  return product;
}

const saveNew = (product: Product) => db.transaction("rw", [db.products, db.outbox], async () => {
  uniqueProduct(product, await db.products.toArray());
  await db.products.add(product);
  await queue(product.id);
});

export function reviewProduct(id: string, approve: boolean) {
  return db.transaction("rw", [db.products, db.outbox], async () => {
    await db.products.update(id, approve ? { review: "approved" } : { review: "rejected", available: false });
    await queue(id);
  });
}
