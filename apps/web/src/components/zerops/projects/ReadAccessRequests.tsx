/**
 * Read access asked for a place Zerops does not show the viewer (`useReadAccessRequests`):
 * *Ask for read access*, then that they asked.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ReadAccessRequest } from "@t3tools/client-runtime/zerops/hq";

import { hqNavigationAtom } from "~/state/zerops";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { Button } from "../../ui/button";
import { Text } from "~/components/ui/text";

/**
 * The group's stages and productions Zerops does not list to the viewer, by id and tier alone as
 * HQ names them (`hiddenEnvironments`); `undefined` where the viewer reaches every place.
 */
export function useHiddenEnvironments(groupId: string) {
  return useAtomValue(hqNavigationAtom).structure?.apps.find(({ id }) => id === groupId)
    ?.hiddenEnvironments;
}

export function ReadAccessAsk({
  asks,
  open,
  projectId,
}: {
  readonly asks: Pick<ReturnType<typeof useReadAccessRequests>, "ask" | "busy">;
  readonly open: ReadonlyArray<ReadAccessRequest>;
  readonly projectId: string;
}) {
  if (open.some((request) => request.projectId === projectId))
    return <Text variant="description">Read access asked</Text>;
  return (
    <Button
      disabled={asks.busy.has(projectId)}
      onClick={() => asks.ask(projectId)}
      size="sm"
      variant="secondary"
    >
      Ask for read access
    </Button>
  );
}
