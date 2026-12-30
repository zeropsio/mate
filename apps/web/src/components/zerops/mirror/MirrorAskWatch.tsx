/**
 * The conversation's watch over its open mirror asks, drawn or not: their cards may stand far
 * above the end, unmounted by the list. Only older Mates need the tab to report a completed copy. Back
 * from GitHub's install page for an asked repository, the conversation shows that ask's card, whose picker marks what
 * the trip added. Draws nothing itself.
 */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useMemo, useRef, useState } from "react";

import { useEnvironment } from "~/state/environments";
import { useNowMs } from "~/zerops/useNowMs";
import { useThreadDetail } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateRow } from "~/zerops/useMateRow";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { showAskInConversation } from "../../ask/askReveal";
import { rememberSeen } from "../github/githubConnect.logic";
import { githubReturn } from "../github/githubReturn";
import { mirrorDeclinePending, useTellMirror } from "./mirrorAnswers";
import {
  mirrorAskRowId,
  mirrorOpenAsks,
  mirrorOpenAsksKey,
  mirrorAskAnswer,
  seenRepo,
} from "./mirrorAsk.logic";

const selectOpenKey = (detail: { readonly activities?: unknown } | null): string =>
  mirrorOpenAsksKey(detail?.activities as Parameters<typeof mirrorOpenAsksKey>[0]);

export function MirrorAskWatch({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  // As a string, so a change elsewhere in the thread draws nothing here.
  const key = useThreadDetail(threadRef, selectOpenKey);
  if (key === "" || threadRef === null) return null;
  return <Watch openKey={key} threadRef={threadRef} />;
}

function Watch({
  openKey,
  threadRef,
}: {
  readonly openKey: string;
  readonly threadRef: ScopedThreadRef;
}) {
  const environmentId: EnvironmentId = threadRef.environmentId;
  const open = useMemo(() => mirrorOpenAsks(openKey), [openKey]);
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const { application } = useMateRow(location?.projectId ?? mate?.projectId);
  const detail = useHqAppDetail(application?.id ?? null);
  const repos = detail.live ? detail.repos : undefined;
  const capabilities = useEnvironment(environmentId)?.serverConfig?.environment.capabilities;
  const now = useNowMs(false);
  const tell = useTellMirror(environmentId, threadRef);

  // HQ's remote answers each open ask once, unless the person's Not now is on its way.
  useEffect(() => {
    for (const ask of open) {
      const remote = mirrorAskAnswer(ask.repo, repos, capabilities, now);
      if (remote === null || mirrorDeclinePending(ask.requestId)) continue;
      void tell(ask.requestId, { outcome: "connected", url: remote }, true);
    }
  }, [capabilities, now, open, repos, tell]);

  // Back from GitHub's install page, the asked repository's card is shown, once, its picker told
  // what GitHub answered.
  const [returned] = useState(() => {
    const back = githubReturn();
    rememberSeen(back.seen, back.github);
    return seenRepo(back.seen);
  });
  const shown = useRef(false);
  const returnedTo = open.findLast((ask) => ask.repo === returned)?.requestId;
  useEffect(() => {
    if (returnedTo === undefined || shown.current) return;
    shown.current = true;
    showAskInConversation({
      askId: returnedTo,
      holds: (row) => (row as { readonly id?: string }).id === mirrorAskRowId(returnedTo),
    });
  }, [returnedTo]);
  return null;
}
