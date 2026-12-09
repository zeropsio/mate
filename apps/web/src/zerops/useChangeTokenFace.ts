import {
  changeTokenFace,
  type ChangeTokenFace,
} from "@t3tools/client-runtime/zerops/work/changeToken";
import { useMemo } from "react";

import { useWorkChange } from "./useAppWork";

/** A change's token face, from HQ's Work verdict on its own record (held while the caller is drawn). */
export function useChangeTokenFace(
  appId: string | null,
  change: { readonly repo: string; readonly number: number },
): ChangeTokenFace {
  const work = useWorkChange(appId, change);
  return useMemo(() => changeTokenFace(change.number, work), [change.number, work]);
}
