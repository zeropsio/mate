/**
 * Where the panel reads a Mate's designs and writes a new one: the Mate's data layer
 * (`useDesigns`, `useDesign`, `useDesignHands`), in the shapes the panel and the canvas take.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateDesignsAtom } from "@t3tools/client-runtime/data";
import { designListView, type DesignListView } from "@t3tools/client-runtime/zerops/designList";
import type { EnvironmentId } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useDesign, useDesignHands, useDesigns, useDesignWriter } from "~/zerops/designs/useDesign";
import { useMateReach } from "~/zerops/useMateReadOnly";

import type { DesignEdit, DesignSource, DesignWriteAnswer } from "../source";

export function useDesignList(environmentId: EnvironmentId): DesignListView {
  const read = useDesigns(environmentId);
  return useMemo(() => designListView(read), [read]);
}

export function useDesignSource(
  environmentId: EnvironmentId,
  path: string | null,
): DesignSource | null {
  const read = useDesign(environmentId, path);
  const hands = useDesignHands(environmentId, path);
  const mayEdit = useMateReach(environmentId).work;
  return useMemo(
    () => (path === null ? null : { ...read, path, mayEdit, hands }),
    [hands, mayEdit, path, read],
  );
}

const NOT_CONNECTED: DesignWriteAnswer = {
  kind: "failed",
  message: "The Mate is not connected, so nothing was written.",
};

/** Writes a new design's first files into its folder, which nothing reads yet. */
export function useWriteDesign(
  environmentId: EnvironmentId,
): (path: string, edits: ReadonlyArray<DesignEdit>) => Promise<DesignWriteAnswer> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path, edits) =>
      host === null
        ? Promise.resolve(NOT_CONNECTED)
        : host.write({ environmentId, path }, edits, writer),
    [environmentId, host, writer],
  );
}

/** Moves a design found outside the project into it; answers its path there, or fails with why. */
export function useMoveDesign(environmentId: EnvironmentId): (path: string) => Promise<string> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path) =>
      host === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was moved."))
        : host.move({ environmentId, path }, writer),
    [environmentId, host, writer],
  );
}
