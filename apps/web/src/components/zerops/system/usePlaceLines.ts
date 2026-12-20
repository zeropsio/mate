import { useMemo } from "react";

import { useAppPlaceAddresses } from "~/zerops/useAppAddresses";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import {
  type HeldProgress,
  placeLines,
  withHeldProgress,
  withStagesRemoving,
} from "../projects/projectCard.logic";
import { useAddressTime } from "./useAddressTime";
import { useStagesBeingRemoved } from "./useStagesBeingRemoved";

const stageTitle = (name: string) => environmentTitle("stage", name);

/** How far each place under way got and its clock, held across every surface that draws its line. */
const heldProgress = new Map<string, HeldProgress>();

type PlaceFacts = Omit<Parameters<typeof placeLines>[0], "flow" | "addresses" | "versions">;

/**
 * The flow a surface that holds no application's detail draws its places from: without what only a
 * held detail adds (the changes that merged, the repositories' heads), so its lines say the same
 * whether or not another surface (a release sheet) holds that detail meanwhile.
 */
function navigationRead(read: PlaceFacts["read"]): PlaceFacts["read"] {
  return read === undefined ? undefined : { ...read, merged: [], repos: undefined };
}

export function usePlaceLines(
  groupFlow: (Parameters<typeof placeLines>[0]["flow"] & { readonly groupId: string }) | undefined,
  given?: PlaceFacts,
  /**
   * False on the overview's cards, which hold no application's detail: the menu's one listing of
   * every application's stops holds their services, and their lines read navigation alone.
   */
  held = true,
) {
  const givenRead = given?.read;
  const read = useMemo(() => (held ? givenRead : navigationRead(givenRead)), [givenRead, held]);
  const facts = given === undefined || held ? given : { ...given, read };
  const formatMoment = useAddressTime();
  const readers = useMemo(() => ({ stageTitle, formatMoment }), [formatMoment]);
  const production = groupFlow?.production;
  const prodStopId =
    production !== undefined && "stop" in production ? production.stop.id : undefined;
  const productionSince =
    prodStopId === undefined ? undefined : facts?.lines?.places[prodStopId]?.since;
  // Stages HQ removes now, said by every surface's lines alike.
  const removing = useStagesBeingRemoved(groupFlow?.groupId ?? "");
  const appPlaceAddresses = useAppPlaceAddresses(
    { groupFlow, flow: facts?.read, productionSince },
    readers,
    held,
  );
  return useMemo(
    () =>
      groupFlow === undefined
        ? []
        : withHeldProgress(
            withStagesRemoving(
              placeLines({ ...facts, flow: groupFlow, ...appPlaceAddresses }),
              removing,
            ),
            heldProgress,
          ),
    [facts, groupFlow, appPlaceAddresses, removing],
  );
}
