import { UnauthorizedScreen } from "@/components/errors/error-screens";

// 401 — rendered when a server segment calls unauthorized() (authInterrupts).
export default function Unauthorized() {
  return <UnauthorizedScreen />;
}
