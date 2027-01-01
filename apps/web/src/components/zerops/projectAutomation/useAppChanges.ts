import { changeUsesClock } from "@t3tools/client-runtime/zerops";
import { useNowMs } from "~/zerops/useNowMs";
import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { flowChange } from "@t3tools/client-runtime/zerops";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import {
  appChangeCopies,
  appChangeFolds,
  type ChangeFold,
  draftMarks,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import type { BoardHistory } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowName } from "~/zerops/mateRowFallback";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import type { AppNeedsYou } from "~/zerops/useNeedsYou";
import { useHeldAppWork } from "~/zerops/useAppWork";

import { overviewSections } from "./boardChanges.logic";
import type { BoardView } from "./boardView";
import { boardStagesOf } from "./taskBoard.logic";

const NO_MARKS = Atom.make<Readonly<Record<string, DraftMark>>>({});
const NO_COPIES = Atom.make<Readonly<Record<number, "draft" | "preview">>>({});
const NO_FOLDS = Atom.make<Readonly<Record<number, ChangeFold>>>({});
const NO_CHANGES: BoardHistory["changes"] = [];

/**
 * The application's changes for this reader, as the Board draws them: HQ's standing of each
 * (`read`: reading until HQ said the changes and the Work they stand in) and the Mate each
 * is by (`mateOf`). `earlier` are the live changes the Board read beyond the detail's
 * (`useBoardHistory`), each drawn as a change the detail holds.
 */
export function useAppChanges(
  groupId: string,
  detail: HqAppDetailRead,
  { asks }: AppNeedsYou,
  faceOf?: BoardView["faceOf"],
  earlier: BoardHistory["changes"] = NO_CHANGES,
) {
  const address = useHqAddress();
  const placement = useChangePlacement(groupId);
  const { user, activeOrganization } = useZeropsSession();
  const person = useHqPersonNames(activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
  );
  const mateRows = useProjection(orgMateRows, activeOrganization?.id ?? null, NO_MATE_ROWS);
  // Where each open Draft's card stands: its row stands as its card does.
  const marks = useProjection(
    draftMarks,
    activeOrganization === null || activeOrganization === undefined
      ? null
      : { orgId: activeOrganization.id, appId: groupId },
    NO_MARKS,
  );
  const folds = useProjection(
    appChangeFolds,
    activeOrganization === null || activeOrganization === undefined
      ? null
      : { orgId: activeOrganization.id, appId: groupId },
    NO_FOLDS,
  );
  // Where each change's open copy runs, by its runs: the Board says a version is on its Preview by it.
  const copies = useProjection(
    appChangeCopies,
    activeOrganization === null || activeOrganization === undefined
      ? null
      : { orgId: activeOrganization.id, appId: groupId },
    NO_COPIES,
  );
  const mateOf = useMemo(() => {
    const mates = new Map(
      members?.flatMap((member) => {
        if (member.kind !== "mate" || member.projectId === null || member.placement?.mate == null)
          return [];
        const face = faceOf?.(member.projectId);
        return [
          [
            member.projectId,
            {
              // Until its face is read: the Mate door's name of it, which a face's name is, so
              // the row never names the Mate two ways while it loads.
              name: face?.name ?? rowName(mateRows, member.projectId),
              tint: face?.tint,
              shape: face?.shape,
              mine: member.placement.person?.mine,
              automated: member.placement.mate.automated === true,
            },
          ] as const,
        ];
      }),
    );
    return (projectId: string) => mates.get(projectId);
  }, [faceOf, mateRows, members]);
  const held = detail.changes;
  const changes = useMemo(() => {
    if (held === undefined || earlier.length === 0) return held;
    const numbers = new Set(held.map(({ number }) => number));
    return [...held, ...earlier.filter(({ number }) => !numbers.has(number))];
  }, [held, earlier]);
  // The Board's own read holds the application's Work (`useTaskBoard`): its rows say which build
  // of a change runs or failed.
  const work = useHeldAppWork(groupId);
  const workRows = work.rows;
  // HQ's open Work: an open change it does not list (a Draft another Draft holds) is in no lane.
  const phases = work.answer?.phases;
  const listed = useMemo(
    () => (phases === undefined ? undefined : new Set([...phases.making, ...phases.checked])),
    [phases],
  );
  const stages = useMemo(
    () => boardStagesOf(changes, placement, workRows),
    [changes, placement, workRows],
  );
  const reading =
    (detail.read !== "read" && detail.failure === null) ||
    (work.answer === undefined && !work.unavailable);
  const now = useNowMs(changes?.some(changeUsesClock) === true);
  const read = useMemo(
    () =>
      reading
        ? { state: "reading" as const }
        : {
            state: "known" as const,
            sections: overviewSections({
              changes: changes?.map((change) => ({
                ...flowChange(change, address),
                copyAt: copies[change.number],
              })),
              workAsks: asks,
              workRows,
              listed,
              marks,
              folds,
              mateOf,
              ladder: placement.ladder,
              reader: {
                now,
                userId: user?.id,
                person,
                clock: (at) => formatShortTimestamp(at, timestampFormat),
              },
            }),
          },
    [
      address,
      now,
      changes,
      folds,
      mateOf,
      person,
      placement.ladder,
      reading,
      timestampFormat,
      user?.id,
      asks,
      workRows,
      listed,
      marks,
      copies,
    ],
  );
  return { read, stages, mateOf };
}
