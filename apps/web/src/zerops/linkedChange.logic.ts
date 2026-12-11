/**
 * When a change a surface names is read on its own (`useLinkedChange`).
 *
 * Pure: no network, no clock.
 */
import type { HqAppDetailRead } from "@t3tools/client-runtime/data";

/**
 * Whether a named change asks HQ for its own record: only once its application's detail has
 * answered without it. That detail lists the open changes and the newest settled ones, so it
 * answers every change of the application a conversation names together; none is asked while it is
 * still being read. A detail HQ cannot read leaves the change's own read to say why.
 */
export function asksOwnChangeRead(input: {
  /** The flow already carries the change. */
  readonly carried: boolean;
  /** How far the application's detail is read. */
  readonly detail: HqAppDetailRead["read"];
  /** HQ said it cannot read the application's detail now. */
  readonly failed: boolean;
}): boolean {
  return !input.carried && (input.detail === "read" || input.failed);
}
