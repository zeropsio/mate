import { useMemo } from "react";

import { useAppAddresses } from "~/zerops/useAppAddresses";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useAddressTime } from "./useAddressTime";
import { useApplicationPlaces } from "./useApplicationPlaces";

const stageTitle = (name: string) => environmentTitle("stage", name);

/**
 * The application window and chat panel use the same address evidence: its places as the caller
 * holds them, or (`undefined`) as they are read here.
 */
export function useApplicationAddresses(
  groupId: string | undefined,
  held: Parameters<typeof useAppAddresses>[1] | undefined,
  context?: Parameters<typeof useAppAddresses>[3],
) {
  const read = useApplicationPlaces(held === undefined ? (groupId ?? "") : "");
  const application = held ?? read;
  const formatMoment = useAddressTime();
  const readers = useMemo(() => ({ stageTitle, formatMoment }), [formatMoment]);
  return useAppAddresses(groupId, application, readers, context);
}
