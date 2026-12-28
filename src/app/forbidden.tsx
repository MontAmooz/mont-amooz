import { ForbiddenScreen } from "@/components/errors/error-screens";

// 403 — rendered when a server segment calls forbidden() (authInterrupts).
export default function Forbidden() {
  return <ForbiddenScreen />;
}
