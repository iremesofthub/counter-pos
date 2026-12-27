// The order on the till, kept while the cashier is on another page (in memory, per person).
import type { Cart } from "@/app/pos/OrderPanel";

let held: { owner: string; cart: Cart } | undefined;

export const holdCart = (owner: string, cart: Cart) => { held = { owner, cart }; };
export const heldCart = (owner: string): Cart | undefined => (held?.owner === owner ? held.cart : undefined);
