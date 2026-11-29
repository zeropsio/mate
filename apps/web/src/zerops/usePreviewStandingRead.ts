import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";
import { useHqAppDetails } from "./useHqAppDetail";

const NO_APPS: ReadonlyArray<string> = [];

/** Read the Preview and its version labels from the application's existing HQ scopes. */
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
  return useMemo(
    () => ({ projects: app?.projects, changes, history, repositories }),
    [app?.projects, changes, history, repositories],
  );
}
