import { FeatureGate } from "@/components/FeatureGate";

export default function WaiterLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate need="digital_menu">{children}</FeatureGate>;
}
