/**
 * The New Mate dialog, over whatever the person is looking at (`newMate.ts`): a project's heading
 * in the left menu, its menu, the projects page — every "Add a Mate" asks here, and nothing
 * navigates to answer it (the owner, 2026-09-29, of a + that "leaves the conversation").
 *
 * Mounted once, above every view, so a creation outlives the dialog and whatever the person opens
 * next. Add closes the dialog and lands on the new Mate's own view at once (`/mate/new/$birthId`,
 * the owner, 2026-10-03: "why are these two screens separate?"): Add is one Create at HQ, which
 * runs the Mate's birth — its project, its key, its one import — whether this tab stays or not
 * (`useEnvironmentCreation`), and the view follows that birth (`creations.ts`). Once its project
 * stands the view hands the route to the Mate's own (`/mate/$projectId`), in place. A Create HQ
 * refuses says why there, with *Try again*.
 *
 * A project that takes no Mate now — its Mates have not written its recipe yet, or it cannot be
 * read — says why in the dialog instead (`newMateDoor`), and its one action leaves the dialog for the recipe's change or the Mate
 * writing it, or reads the recipe again.
 *
 * It also keeps a new Mate's conversation read while that view hands over to it, so the route
 * changing under the person paints the view's last frame, never a loading pane.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Suspense, useContext } from "react";
import { appLazy } from "~/lib/appChunks";
import { AccountDataContext } from "../../zerops/accountData";

import { useThreadDetail, useThreadStatus } from "~/state/entities";
import { useMateHandOver, useNewMateDialog } from "~/zerops/newMate";
import { useEnvironmentCreation } from "~/zerops/useEnvironmentCreation";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHoldAutomatedKey } from "~/zerops/useAutomationSettings";

/** The dialog's code (`ZeropsNewMateDialog.tsx`) loads the first time a Mate is asked for. */
const NewMateDialog = appLazy(() =>
  import("./ZeropsNewMateDialog").then((module) => ({ default: module.NewMateDialog })),
);

export function ZeropsNewMateHost() {
  const asked = useNewMateDialog((state) => state.asked);
  const handOver = useMateHandOver((state) => state.handOver);
  const { status } = useZeropsSession();
  // The creation lives here, above the dialog: it runs on after the dialog has closed.
  const create = useEnvironmentCreation();
  const accountData = useContext(AccountDataContext);
  if (status !== "signed-in") return null;
  return (
    <>
      {/* The account's data reads the listed Mates; a host mounted without them holds nothing. */}
      {accountData === null ? null : <HoldAutomatedKey />}
      {asked === null ? null : (
        <Suspense fallback={null}>
          <NewMateDialog
            again={asked.again}
            create={create}
            groupId={asked.groupId}
            key={asked.at}
          />
        </Suspense>
      )}
      {handOver === null ? null : (
        <KeepHandOverRead conversation={handOver} key={scopedThreadKey(handOver)} />
      )}
    </>
  );
}

/** The organization's key for automated Mates, read once while signed in (`useAutomatedKey`). */
function HoldAutomatedKey() {
  useHoldAutomatedKey();
  return null;
}

/**
 * A new Mate's conversation, and its agents' sign-in, kept read while its own view hands over to
 * it: the view let go of them as the route changed and the conversation picked them up in the same
 * moment, and a read let go of in between starts over — a loading pane where the view's last
 * frame should stand.
 */
function KeepHandOverRead({ conversation }: { readonly conversation: ScopedThreadRef }) {
  useThreadStatus(conversation);
  useThreadDetail(conversation);
  useZeropsAgentAuth(conversation.environmentId);
  return null;
}
