import { FeatureGate } from "@/components/FeatureGate";

export default function KitchenLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate need="kitchen">{children}</FeatureGate>;
}
