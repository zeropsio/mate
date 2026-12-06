import { useMemo } from "react";

import { useAppAddresses } from "~/zerops/useAppAddresses";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useAddressTime } from "./useAddressTime";

const stageTitle = (name: string) => environmentTitle("stage", name);

/** The application window and chat panel use the same address evidence. */
export function useApplicationAddresses(
  groupId: string | undefined,
  application: Parameters<typeof useAppAddresses>[1],
  context?: Parameters<typeof useAppAddresses>[3],
) {
  const formatMoment = useAddressTime();
  const readers = useMemo(() => ({ stageTitle, formatMoment }), [formatMoment]);
  return useAppAddresses(groupId, application, readers, context);
}
