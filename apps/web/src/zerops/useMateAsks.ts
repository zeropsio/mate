/**
 * Who may ask a Mate (Karel 12-21 22:13), read from HQ's navigation and set by its owner in place:
 * the setting in force (the pick while it saves), whether the reader may change it, and why the
 * last pick did not save. None until HQ places the project as a Mate.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ActState } from "@t3tools/client-runtime/data";
import { mateAsksSetting, type MateAsksFacts } from "@t3tools/client-runtime/data/projections/mate";
import type { MateAsks } from "@t3tools/client-runtime/zerops/hq";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { actView } from "./act";
import { useAccountOrgId, useProjection } from "./accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";

const WORDS = {
  label: "Save",
  working: "Saving…",
  waitsOn: "Mate's servers",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }: { readonly reason: string | null }) => reason ?? OPERATION_PRESS_REFUSED,
};

const NO_PRESS = Atom.make<ActState | null>(null);
const NO_SETTING = Atom.make<MateAsksFacts | undefined>(undefined);

export interface MateAsksRead {
  /** Its Zerops project's name; none until HQ says it. */
  readonly project: string | undefined;
  readonly asks: MateAsks;
  readonly mine: boolean;
  readonly saving: boolean;
  readonly trouble: string | null;
  readonly pick: (asks: MateAsks) => void;
}

export function useMateAsksSetting(projectId: string): MateAsksRead | undefined {
  const orgId = useAccountOrgId();
  const setting = useProjection(
    mateAsksSetting,
    orgId === null ? null : { orgId, projectId },
    NO_SETTING,
  );
  const operations = useAccountOperationsOptional();
  const [picked, setPicked] = useState<MateAsks | null>(null);
  const intent =
    orgId === null || picked === null
      ? null
      : ({ kind: "set-mate-asks", orgId, projectId, asks: picked } as const);
  const key = intent === null ? null : JSON.stringify(intent);
  const act = useAtomValue(
    useMemo(
      () => (operations === null || intent === null ? NO_PRESS : operations.actOf(intent)),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the intent's body is its key
      [operations, key],
    ),
  );
  if (setting === undefined) return undefined;
  const view = actView(WORDS, act, 0);
  return {
    project: setting.project,
    asks: view.busy && picked !== null ? picked : setting.asks,
    mine: setting.mine,
    saving: view.busy,
    // A save HQ was not heard to keep says so until HQ's own setting is the one picked.
    trouble: view.busy ? null : (view.failure ?? (setting.asks === picked ? null : view.line)),
    pick: (asks) => {
      if (operations === null || orgId === null) return;
      setPicked(asks);
      // Its state is the account's record of it; the promise says nothing more.
      void operations
        .press({ kind: "set-mate-asks", orgId, projectId, asks })
        .catch(() => undefined);
    },
  };
}
