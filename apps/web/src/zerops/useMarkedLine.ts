import {
  draftMark,
  draftMarks,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import { markedLine, type ChangeStandingLine } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);
const NO_MARKS = Atom.make<Readonly<Record<string, DraftMark>>>({});

/** An application's open changes as their cards stand them, by Work key; none asked for: none. */
export function useDraftMarks(appId: string | undefined): Readonly<Record<string, DraftMark>> {
  const orgId = useAccountOrgId();
  return useProjection(
    draftMarks,
    orgId === null || appId === undefined ? null : { orgId, appId },
    NO_MARKS,
  );
}

/** A change's line in a list or a link, as its card stands it (`markedLine`). */
export function useMarkedLine(
  appId: string | undefined,
  line: ChangeStandingLine | undefined,
): ChangeStandingLine | undefined {
  const orgId = useAccountOrgId();
  // A landed or ended change's record says all its card does.
  const open = line?.step.state === "making" || line?.step.state === "checked";
  const mark = useProjection(
    draftMark,
    orgId === null || appId === undefined || line === undefined || !open
      ? null
      : { orgId, appId, number: line.number },
    NO_MARK,
  );
  return line === undefined ? undefined : markedLine(line, mark);
}
