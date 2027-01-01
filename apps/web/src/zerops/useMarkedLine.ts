import {
  draftMark,
  draftMarks,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import {
  markedLine,
  changeUsesClock,
  flowStandingLine,
  gitChangesStatus,
  unnamedStandingReader,
  type FlowPullRequest,
  type GitOverviewChange,
  type ChangeStandingLine,
} from "@t3tools/client-runtime/zerops";
import { useNowMs } from "./useNowMs";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);
const NO_MARKS = Atom.make<Readonly<Record<string, DraftMark>>>({});

export function useGitChangesStatus(
  appId: string | undefined,
  changes: readonly GitOverviewChange[],
) {
  const orgId = useAccountOrgId();
  const marks = useProjection(
    draftMarks,
    orgId === null || appId === undefined || changes.length === 0 ? null : { orgId, appId },
    NO_MARKS,
  );
  const now = useNowMs(appId !== undefined && changes.some(({ pull }) => changeUsesClock(pull)));
  return gitChangesStatus(changes, marks, now);
}

/** A change's line in a list or a link, as its card stands it (`markedLine`). */
export function useMarkedLine(
  appId: string | undefined,
  pull: FlowPullRequest | undefined,
): ChangeStandingLine | undefined {
  const orgId = useAccountOrgId();
  const now = useNowMs(changeUsesClock(pull));
  const line = pull && flowStandingLine(pull, { ...unnamedStandingReader, now });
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
