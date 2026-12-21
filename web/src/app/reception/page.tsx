import ReceptionBoard from "./ReceptionBoard";

// The feature gate draws nothing until the device has read its settings, so this screen cannot be instant.
export const instant = false;

export default function Page() {
  return <ReceptionBoard />;
}
