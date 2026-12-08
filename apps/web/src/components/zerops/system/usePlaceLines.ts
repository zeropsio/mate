import { useMemo } from "react";

import { useAppPlaceAddresses } from "~/zerops/useAppAddresses";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { placeLines } from "../projects/projectCard.logic";
import { useAddressTime } from "./useAddressTime";

const stageTitle = (name: string) => environmentTitle("stage", name);

export function usePlaceLines(
  groupFlow: (Parameters<typeof placeLines>[0]["flow"] & { readonly groupId: string }) | undefined,
  facts?: Omit<Parameters<typeof placeLines>[0], "flow" | "addresses" | "versions">,
) {
  const formatMoment = useAddressTime();
  const readers = useMemo(() => ({ stageTitle, formatMoment }), [formatMoment]);
  const production = groupFlow?.production;
  const prodStopId =
    production !== undefined && "stop" in production ? production.stop.id : undefined;
  const productionSince =
    prodStopId === undefined ? undefined : facts?.lines?.places[prodStopId]?.since;
  const appPlaceAddresses = useAppPlaceAddresses(
    { groupFlow, flow: facts?.read, productionSince },
    readers,
  );
  return useMemo(
    () =>
      groupFlow === undefined
        ? []
        : placeLines({ ...facts, flow: groupFlow, ...appPlaceAddresses }),
    [facts, groupFlow, appPlaceAddresses],
  );
}
