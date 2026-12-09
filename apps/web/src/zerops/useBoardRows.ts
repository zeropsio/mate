/**
 * An application's Board rows (`boardRows`), as a surface reads them: HQ's tasks of it held while
 * drawn, the surface's clock, and the reader's Mates at work.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  boardBlockers,
  boardHeadings,
  boardNeeds,
  boardRows,
  boardTeam,
  boardWhose,
} from "@t3tools/client-runtime/data/projections/work/boardProjections";
import type {
  Board,
  BoardBlockersRead,
  BoardHeadingsRead,
  BoardNeedsRead,
  BoardRow,
  BoardRowsRead,
  BoardTeamRead,
  BoardWhoseRead,
  HeadingAccept,
  HeadingPress,
} from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useHqAddress } from "./projectFlows";
import { workingMatesAtom } from "./mateActivityAtoms";
import { useNowMs } from "./useNowMs";
import { useAppTaskSource } from "./useTaskSourceSettings";
import { useAddAutomatedMates } from "./newMate";
import { useAddMateOffer } from "./useHqOffers";

const READING_ROWS = Atom.make<BoardRowsRead>({ state: "reading" });
const READING_TEAM = Atom.make<BoardTeamRead>("reading");
const READING_WHOSE = Atom.make<BoardWhoseRead>("reading");
const READING_NEEDS = Atom.make<BoardNeedsRead>("reading");
const READING_BLOCKERS = Atom.make<BoardBlockersRead>("reading");
const READING_HEADINGS = Atom.make<BoardHeadingsRead>("reading");
/** The Board's rows of application `appId`, and its read again; none asked while `appId` is `null`. */
export function useBoardRows(appId: string | null): {
  readonly rows: BoardRowsRead;
  readonly again: () => void;
} {
  const tasks = useAppTaskSource("hqAppTasks", appId);
  const orgId = useAccountOrgId();
  const nowMs = useNowMs(appId !== null);
  const working = useAtomValue(workingMatesAtom);
  const key = useMemo(
    () => (orgId === null || appId === null ? null : { orgId, appId, nowMs, working }),
    [orgId, appId, nowMs, working],
  );
  return { rows: useProjection(boardRows, key, READING_ROWS), again: tasks.again };
}

/** Every row of the Board, by its task, in the Board's lane order; none while it is not in hand. */
export function boardRowsById(board: Board | null): ReadonlyMap<string, BoardRow> {
  if (board === null) return new Map();
  return new Map(
    Object.values(board.lanes).flatMap((rows) => rows.map((row) => [row.id, row] as const)),
  );
}

/** The key of an answer over the Board's task and change rows: the rows' clock and Mates at work. */
function useBoardKey(appId: string) {
  const orgId = useAccountOrgId();
  const nowMs = useNowMs(true);
  const working = useAtomValue(workingMatesAtom);
  const hqAddress = useHqAddress();
  return useMemo(
    () => (orgId === null ? null : { orgId, appId, nowMs, working, hqAddress }),
    [orgId, appId, nowMs, working, hqAddress],
  );
}

/** The Board's team line of application `appId` (`boardTeam`). */
export function useBoardTeam(appId: string): BoardTeamRead {
  return useProjection(boardTeam, useBoardKey(appId), READING_TEAM);
}

/** The Board's Needs you of application `appId` (`boardNeeds`). */
export function useBoardNeeds(appId: string): BoardNeedsRead {
  return useProjection(boardNeeds, useBoardKey(appId), READING_NEEDS);
}

/**
 * The Board's project blockers of application `appId` (`boardBlockers`) in their words for a reader
 * with `offers` (`boardBlockerView`), its Discord source read while they are shown, so its health
 * is in hand.
 */
export function useBoardBlockers(
  appId: string,
  billing: boolean,
  sources: boolean,
): BoardBlockersRead {
  useAppTaskSource("hqAppDiscord", appId);
  const board = useBoardKey(appId);
  const key = useMemo(
    () => (board === null ? null : { ...board, billing, sources }),
    [board, billing, sources],
  );
  return useProjection(boardBlockers, key, READING_BLOCKERS);
}

/**
 * The Board's phase headings of application `appId` (`boardHeadings`) in their words for a reader
 * who may add Mates to it as HQ offers (`boardHeadingView`), and what their press does: Add an
 * automated Mate opens its dialog, Accept all N… hands its Drafts to `onAcceptAll`.
 */
export function useBoardHeadings(
  appId: string,
  onAcceptAll: (accepts: ReadonlyArray<HeadingAccept>) => void,
): {
  readonly views: BoardHeadingsRead;
  readonly onAct: (press: HeadingPress) => void;
} {
  const addMates = useAddMateOffer()(appId).kind === "allowed";
  const addAutomatedMates = useAddAutomatedMates();
  const board = useBoardKey(appId);
  const key = useMemo(() => (board === null ? null : { ...board, addMates }), [board, addMates]);
  const views = useProjection(boardHeadings, key, READING_HEADINGS);
  return useMemo(
    () => ({
      views,
      onAct: (press: HeadingPress) => {
        if (press.act === "addMates") addAutomatedMates(appId);
        else onAcceptAll(press.accepts);
      },
    }),
    [views, addAutomatedMates, appId, onAcceptAll],
  );
}

/** The Board filtered to person `who` (`boardWhose`); `null` while it shows everyone. */
export function useBoardWhose(appId: string, who: string | null): BoardWhoseRead | null {
  const board = useBoardKey(appId);
  const key = useMemo(
    () => (board === null || who === null ? null : { ...board, who }),
    [board, who],
  );
  const whose = useProjection(boardWhose, key, READING_WHOSE);
  return who === null ? null : whose;
}
