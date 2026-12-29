/**
 * What a project's Board holds of its history beyond its detail, as its page shows it: while its
 * live work is asked again, what was read before stands.
 */
import {
  projectBoardHistory,
  type BoardHistory,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountOrgId, useProjection } from "./ZeropsAccountData";

/** The history before its pages are read: nothing beyond the detail. */
const NO_BOARD_HISTORY = Atom.make<BoardHistory>({
  changes: [],
  unread: undefined,
  liveMore: false,
  releases: [],
  releasesMore: false,
});

/**
 * `read`, and while its first page is asked and not answered, the live work `last` read of the same
 * application.
 */
export function standingHistory(read: BoardHistory, last: BoardHistory | undefined): BoardHistory {
  if (read.unread !== undefined || last?.live === undefined) return read;
  return {
    ...read,
    changes: last.changes,
    live: last.live,
    unread: last.unread,
    ...(last.unreadable === undefined ? {} : { unreadable: last.unreadable }),
  };
}

export function useBoardHistory(
  appId: string,
  {
    livePages,
    since,
    releasePages,
  }: {
    readonly livePages: number;
    readonly since: string | null;
    readonly releasePages: number;
  },
): BoardHistory {
  const orgId = useAccountOrgId();
  const read = useProjection(
    projectBoardHistory,
    orgId === null ? null : { orgId, appId, livePages, since, releasePages },
    NO_BOARD_HISTORY,
  );
  const [last, setLast] = useState({ appId, history: read });
  if (last.history !== read && (read.live !== undefined || last.appId !== appId))
    setLast({ appId, history: read });
  return useMemo(
    () => standingHistory(read, last.appId === appId ? last.history : undefined),
    [appId, last, read],
  );
}
