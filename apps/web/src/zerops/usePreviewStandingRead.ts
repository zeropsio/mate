import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";
import { useHqAppDetails } from "./useHqAppDetail";

const NO_APPS: ReadonlyArray<string> = [];

/** Read what runs for each Mate and its Draft evidence from the application's existing HQ scopes. */
export function usePreviewStandingRead(groupId: string | undefined) {
  const appIds = useMemo(() => (groupId === undefined ? NO_APPS : [groupId]), [groupId]);
  const app = useAtomValue(shownHqNavigationAtom, (read) =>
    read.structure?.apps.find((entry) => entry.id === groupId),
  );
  const changes = useAtomValue(shownHqAppChangesAtom, (apps) =>
    groupId === undefined ? undefined : apps[groupId],
  );
  const detail = useHqAppDetails(appIds)[groupId ?? ""];
  const history = detail?.failure === null ? detail.changes : undefined;
  const repositories = detail?.failure === null ? detail.repos : undefined;
  const detailReading = detail === undefined || (detail.failure === null && detail.read !== "read");
  return useMemo(
    () => ({ projects: app?.projects, changes, history, repositories, detailReading }),
    [app?.projects, changes, history, repositories, detailReading],
  );
}
