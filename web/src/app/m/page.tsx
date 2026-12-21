import type { Viewport } from "next";
import CustomerMenu from "./CustomerMenu";

export const metadata = { title: "Menu" };
// Lets the bottom bar clear the iPhone's home indicator.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Page() {
  return <CustomerMenu />;
}
