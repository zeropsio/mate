import { useMemo } from "react";

import { useAppPlaceAddresses } from "~/zerops/useAppAddresses";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { placeLines } from "../projects/projectCard.logic";
import { useAddressTime } from "./useAddressTime";

const stageTitle = (name: string) => environmentTitle("stage", name);

export function usePlaceLines(
  groupFlow: (Parameters<typeof placeLines>[0]["flow"] & { readonly groupId: string }) | undefined,
  facts?: Omit<Parameters<typeof placeLines>[0], "flow" | "addresses" | "versions"> & {
    readonly productionSince?: string | undefined;
  },
) {
  const formatMoment = useAddressTime();
  const readers = useMemo(() => ({ stageTitle, formatMoment }), [formatMoment]);
  const appPlaceAddresses = useAppPlaceAddresses(
    { groupFlow, flow: facts?.read, productionSince: facts?.productionSince },
    readers,
    groupFlow?.groupId ?? null,
  );
  return useMemo(
    () =>
      groupFlow === undefined
        ? []
        : placeLines({ ...facts, flow: groupFlow, ...appPlaceAddresses }),
    [facts, groupFlow, appPlaceAddresses],
  );
}
