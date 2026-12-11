/**
 * The change a draft pane names, kept through a gap between HQ's lists.
 *
 * @module zerops/useDraftChange
 */
import { flowChange, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { useMemo, useState } from "react";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useHqAddress } from "~/zerops/projectFlows";
import { useLinkedChange, type LinkedChangeState } from "~/zerops/useLinkedChange";

/**
 * The change named by a draft pane, kept through a gap between HQ's lists, and HQ's own read of it
 * while neither list holds it.
 */
export function useDraftChange(change: { readonly groupId: string; readonly number: number }): {
  readonly pull: FlowPullRequest | undefined;
  readonly read: LinkedChangeState;
} {
  const detail = useHqAppDetail(change.groupId);
  const address = useHqAddress();
  const record = detail.changes?.find((entry) => entry.number === change.number);
  const linked = useLinkedChange(
    record === undefined ? { appId: change.groupId, number: change.number } : null,
  );
  const linkedPull = linked.kind === "read" ? linked.pull : undefined;
  const current = useMemo(
    () => (record === undefined ? linkedPull : flowChange(record, address)),
    [record, linkedPull, address],
  );
  const [held, setHeld] = useState(current);
  const visible = linked.kind === "gone" ? undefined : (current ?? held);
  if (visible !== held) setHeld(visible);
  return { pull: visible, read: linked };
}
