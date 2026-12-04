import { useAtomValue } from "@effect/atom-react";
import { draftModeHintWrite, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { InlineButton } from "~/components/ui/button";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { DRAFT_MODE_HASH } from "../projectMerging/projectMerging.logic";

export function useDraftModeHintLink(
  appId: string,
  offered: boolean,
  close: () => void,
  record = offered,
) {
  const orgId = useAccountDataOptional()?.orgId;
  const operations = useAccountOperationsOptional();
  const hint = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === appId)?.draftMode?.hint === true,
  );
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const showHint = offered && hint;
  useEffect(() => {
    if (!hqLive || !hint || !record || orgId == null || operations === null) return;
    const seen = draftModeHintWrite({ orgId, appId }, hint);
    if (seen === undefined) return;
    // The account coordinator folds every showing of this application hint into one send.
    void operations.submit(seen.intent, seen.requestId).catch(() => undefined);
  }, [appId, hint, hqLive, operations, orgId, record]);
  return showHint ? (
    <InlineButton
      onClick={close}
      render={
        <Link
          hash={DRAFT_MODE_HASH}
          hashScrollIntoView={false}
          params={{ groupId: appId }}
          to="/group/$groupId/flow"
        />
      }
    >
      Choose how
    </InlineButton>
  ) : undefined;
}
