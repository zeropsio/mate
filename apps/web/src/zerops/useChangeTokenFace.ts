import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import {
  changeTokenFace,
  type ChangeTokenFace,
} from "@t3tools/client-runtime/zerops/work/changeToken";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useWorkChange } from "./useAppWork";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/**
 * A change's token face, from HQ's Work verdict on its own record and where its card stands
 * (`draftMark`), the one verdict of whether it failed (held while the caller is drawn).
 */
export function useChangeTokenFace(
  appId: string | null,
  change: { readonly repo: string; readonly number: number },
): ChangeTokenFace {
  const work = useWorkChange(appId, change);
  const orgId = useAccountOrgId();
  const { repo, number } = change;
  const card = useProjection(
    draftMark,
    orgId === null || appId === null ? null : { orgId, appId, repo, number },
    NO_MARK,
  );
  const tone = card?.tone;
  return useMemo(
    () => changeTokenFace(number, work, tone === undefined ? undefined : { tone }),
    [number, work, tone],
  );
}
