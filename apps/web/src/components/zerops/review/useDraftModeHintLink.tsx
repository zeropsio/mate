import { useAtomValue } from "@effect/atom-react";
import { draftModeHintWrite, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, type ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { DRAFT_MODE_HASH } from "../projectMerging/projectMerging.logic";

export function useDraftModeHint(appId: string) {
  const orgId = useAccountDataOptional()?.orgId;
  const operations = useAccountOperationsOptional();
  const hint = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === appId)?.draftMode?.hint === true,
  );
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const record = useCallback(() => {
    if (!hqLive || !hint || orgId == null || operations === null) return;
    const seen = draftModeHintWrite({ orgId, appId }, hint);
    if (seen === undefined) return;
    // The account coordinator folds every showing of this application hint into one send.
    void operations.submit(seen.intent, seen.requestId).catch(() => undefined);
  }, [appId, hint, hqLive, operations, orgId]);
  return { hint, record };
}

export function DraftModeHintLink({
  appId,
  close,
  children,
}: {
  readonly appId: string;
  readonly close: () => void;
  readonly children: ReactNode;
}) {
  return (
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
      {children}
    </InlineButton>
  );
}

export function useDraftModeHintLink(
  appId: string,
  offered: boolean,
  close: () => void,
  record = offered,
) {
  const { hint, record: mark } = useDraftModeHint(appId);
  useEffect(() => {
    if (record) mark();
  }, [mark, record]);
  return offered && hint ? (
    <DraftModeHintLink appId={appId} close={close}>
      Choose how
    </DraftModeHintLink>
  ) : undefined;
}
