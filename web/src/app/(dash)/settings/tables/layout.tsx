import { FeatureGate } from "@/components/FeatureGate";

export default function TablesLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate need="digital_menu">{children}</FeatureGate>;
}
