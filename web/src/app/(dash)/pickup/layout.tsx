import { FeatureGate } from "@/components/FeatureGate";

export default function PickupLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate need="reception">{children}</FeatureGate>;
}
