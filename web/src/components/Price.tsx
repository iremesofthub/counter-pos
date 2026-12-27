import { money, unitDiscount } from "@/lib/calc";

/** A menu price; with a discount, the old price struck out beside the new one. */
export function Price({ product }: { product: { price: number; discount?: number } }) {
  const off = unitDiscount(product, product.price);
  if (!off) return money(product.price);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5 whitespace-nowrap">
      <s className="font-normal text-muted">{money(product.price)}</s>
      <span>{money(product.price - off)}</span>
    </span>
  );
}
