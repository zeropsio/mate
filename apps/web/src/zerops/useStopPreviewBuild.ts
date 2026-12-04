import { useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import type { ChangeLink, StopBuildPin } from "@t3tools/shared/hqChanges";
import { useMemo } from "react";

import { toastManager } from "~/lib/toasts";
import { useAccountOrgId } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { writeTrouble } from "./zeropsWrite";

const REFUSALS: Readonly<Record<string, string>> = {
  revision_moved: "The draft changed before it could be stopped.",
  build_not_found: "That work is no longer available to stop.",
  not_your_change: "Only the draft's author can stop it.",
  not_author_or_admin: "You cannot stop this work.",
};

export function useStopPreviewBuild() {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  return useMemo(() => {
    if (orgId === null || operations === null || !hqLive) return undefined;
    return async (link: ChangeLink, pin: StopBuildPin) => {
      const title = "Could not stop";
      try {
        const { progress, evidence } = await operations.submit({
          kind: "stop-preview-build",
          link,
          orgId,
          ...pin,
        });
        const refusal =
          progress.stage === "refused" && progress.code !== undefined
            ? REFUSALS[progress.code]
            : undefined;
        const trouble = refusal ?? writeTrouble(progress, evidence);
        if (trouble !== null) toastManager.add({ type: "error", title, description: trouble });
      } catch {
        toastManager.add({ type: "error", title });
      }
    };
  }, [hqLive, operations, orgId]);
}
