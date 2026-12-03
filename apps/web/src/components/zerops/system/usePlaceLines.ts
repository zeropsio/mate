import type { AppAddressesInput, AppPlaceAddressRead } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useAppPlaceAddresses } from "~/zerops/useAppAddresses";
import { workMoment } from "../work/workTime";
import { environmentTitle } from "../place/place.logic";
import { placeLines } from "../projects/projectCard.logic";

const stageTitle = (name: string) => environmentTitle("stage", name);

export function usePlaceLines(
  groupFlow: Parameters<typeof placeLines>[0]["flow"] | undefined,
  facts?: Omit<Parameters<typeof placeLines>[0], "flow" | "addresses" | "versions"> & {
    readonly read?: AppPlaceAddressRead["flow"];
    readonly productionSince?: string | undefined;
  },
  formatMoment: AppAddressesInput["formatMoment"] = workMoment,
) {
  const placeAddresses = useAppPlaceAddresses(
    { groupFlow, flow: facts?.read, productionSince: facts?.productionSince },
    { stageTitle, formatMoment },
  );
  return useMemo(
    () =>
      groupFlow === undefined ? [] : placeLines({ ...facts, flow: groupFlow, ...placeAddresses }),
    [facts, groupFlow, placeAddresses],
  );
}
