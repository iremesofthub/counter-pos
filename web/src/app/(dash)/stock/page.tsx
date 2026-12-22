import { StockPageClient } from "./StockPageClient";

export const instant = false;

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const { location } = await searchParams;
  return <StockPageClient location={location} />;
}
