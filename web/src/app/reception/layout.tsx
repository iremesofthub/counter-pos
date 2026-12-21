import { FeatureGate } from "@/components/FeatureGate";

export default function ReceptionLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate need="reception">{children}</FeatureGate>;
}
