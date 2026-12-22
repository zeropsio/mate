import {
  appChangeFolds,
  draftMark,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import {
  changeTokenFace,
  type ChangeTokenFace,
} from "@t3tools/client-runtime/zerops/work/changeToken";
import type { ChangeFold } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useWorkChange } from "./useAppWork";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);
const NO_FOLDS = Atom.make<Readonly<Record<number, ChangeFold>>>({});

type Work = ReturnType<typeof useWorkChange>;

/** A change's own face: HQ's Work verdict on its record and where its card stands (`draftMark`). */
function useOwnFace(appId: string | null, number: number, work: Work): ChangeTokenFace {
  const orgId = useAccountOrgId();
  const card = useProjection(
    draftMark,
    orgId === null || appId === null ? null : { orgId, appId, number },
    NO_MARK,
  );
  const stop = card?.stop;
  const tone = card?.tone;
  return useMemo(
    () =>
      changeTokenFace(
        number,
        work,
        stop === undefined || tone === undefined ? undefined : { stop, tone },
      ),
    [number, work, stop, tone],
  );
}

/**
 * A change's token face, from HQ's Work verdict on its own record and where its card stands
 * (`draftMark`), the one verdict of whether it failed; its work gone into another change
 * (`appChangeFolds`: folded or carried), that change's stop, named (held while the caller is drawn).
 */
export function useChangeTokenFace(
  appId: string | null,
  change: { readonly number: number },
): ChangeTokenFace {
  const { number } = change;
  const orgId = useAccountOrgId();
  const folds = useProjection(
    appChangeFolds,
    orgId === null || appId === null ? null : { orgId, appId },
    NO_FOLDS,
  );
  const fold = folds[number];
  const work = useWorkChange(appId, change);
  const own = useOwnFace(appId, number, work);
  // The holder's face is read always, the change's own number standing in while it is not folded.
  const held = fold?.into ?? number;
  const holder = useOwnFace(appId, held, useWorkChange(appId, { number: held }));
  return useMemo(
    () => (fold === undefined ? own : changeTokenFace(number, work, undefined, { fold, holder })),
    [fold, holder, number, own, work],
  );
}
