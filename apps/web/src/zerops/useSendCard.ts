/**
 * The card a Mate's question to another Mate stands on, where a list opens it (a Needs you row):
 * its conversation's own operation, read while drawn with the Mate held connected, so the list
 * draws the very card the conversation shows and its Send is that card's.
 */
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  deriveZeropsThreadModel,
  type ZeropsOperation,
} from "@t3tools/client-runtime/zerops/model";
import * as Option from "effect/Option";
import { useMemo } from "react";

import { useEnvironmentThread } from "../state/threads";
import { useMateHeld } from "./accountEnvironments";

/** `undefined` until its conversation is read; `null` where the part read holds no such card. */
export function useSendCard(
  mateEnvironmentId: string | undefined,
  threadId: string | undefined,
  proposalId: string | undefined,
):
  | { readonly environmentId: EnvironmentId | null; readonly operation: ZeropsOperation }
  | null
  | undefined {
  const environmentId =
    mateEnvironmentId === undefined ? null : EnvironmentId.make(mateEnvironmentId);
  useMateHeld(environmentId);
  const thread = useEnvironmentThread(
    environmentId,
    threadId === undefined ? null : ThreadId.make(threadId),
  );
  const activities = Option.getOrUndefined(thread.data)?.activities;
  return useMemo(
    () =>
      activities === undefined
        ? undefined
        : (deriveZeropsThreadModel({ activities }).entries.flatMap((entry) =>
            entry.kind === "operation" && entry.operation.proposal?.id === proposalId
              ? [{ environmentId, operation: entry.operation }]
              : [],
          )[0] ?? null),
    [activities, environmentId, proposalId],
  );
}
