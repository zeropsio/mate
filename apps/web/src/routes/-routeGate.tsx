import {
  askAgainLabel,
  conversationPhrase,
  type ConversationView,
  type RouteGate,
  type RouteGatePhrase,
} from "@t3tools/client-runtime/zerops/environments";
import type { WebMateVoice as MateVoice } from "../zerops/mateNoticeVoice";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import type { EnvironmentId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { MateVoiceContext, useStandingVoice } from "../zerops/mateVoiceContext";
import { Button } from "../components/ui/button";
import type { RecoveryNotice } from "@t3tools/client-runtime/data";
import { ContainerPress } from "../components/zerops/ContainerPress";
import { MateConnectionState } from "../components/zerops/ZeropsMateEmptyState";
import { PortalGate } from "../components/ui/portal-gate";
import { useAccountDataOptional } from "../zerops/accountData";
import { useTryMateAgain } from "../zerops/accountEnvironments";
import { mateRecoveryActionLabel } from "../zerops/mateRecovery.logic";
import { useMateRecoveryAction } from "../components/zerops/useMateRecoveryAction";

/**
 * What a route renders under the route gate (DESIGN §4.8). The outlet keeps its place in the tree
 * whether or not a banner shows over it, so a verdict on its way somewhere — a restart, a
 * reconnect — never remounts the conversation; only `wait`, `ended` and `unavailable` replace it.
 * A conversation its project's access no longer vouches for (DESIGN §9 C1b) stays mounted with its
 * content, drafts and floating layers hidden, and its cause in place.
 */
export function RouteGateView({
  gate,
  phrase,
  environmentId,
  projectId,
  conversation,
  recoveryPhrase,
  projectUnavailable = false,
  voice,
  stage,
  children,
}: {
  readonly gate: RouteGate;
  readonly phrase: RouteGatePhrase;
  /** The route's environment, whose Mate an ended opening asks again. */
  readonly environmentId: EnvironmentId | null;
  /** What the route's Mate link says, and where (`mateVoice`). */
  readonly voice: MateVoice;
  /** The Mate's stage, drawn where the route waits for its conversation. */
  readonly stage: ReactNode;
  /** The route's Zerops project, for "Open in Zerops"; null while it is not known. */
  readonly projectId: string | null;
  readonly conversation: ConversationView;
  readonly recoveryPhrase?: RecoveryNotice | null;
  /** An owner-proven access denial or deletion outranks a detail read's secondary failure. */
  readonly projectUnavailable?: boolean;
  /** The route's outlet. */
  readonly children: ReactNode;
}) {
  const heard = useStandingVoice(voice);
  switch (gate.kind) {
    case "outlet": {
      const suppressed = conversation.kind === "suppressed";
      const cause =
        suppressed && recoveryPhrase != null ? recoveryPhrase : conversationPhrase(conversation);
      return (
        <>
          <PortalGate closed={suppressed}>
            <div
              inert={suppressed}
              aria-hidden={suppressed || undefined}
              className={suppressed ? "hidden" : "contents"}
            >
              {/* The link's words go to the one banner over the composer (`mateVoice`). */}
              <MateVoiceContext value={heard}>{children}</MateVoiceContext>
            </div>
          </PortalGate>
          {cause.text === null ? null : (
            <RouteGateWords
              phrase={cause}
              projectId={projectId}
              tone={suppressed ? recoveryPhrase?.tone : undefined}
            />
          )}
        </>
      );
    }
    case "choose-organization":
      // The root draws the choice alone, in place of the app's frame (`ZeropsOrganizationChoicePage`).
      return null;
    case "wait":
      if (projectUnavailable && recoveryPhrase != null)
        return (
          <RouteGateWords phrase={recoveryPhrase} projectId={null} tone={recoveryPhrase.tone} />
        );
      // Only HQ can name the conversation's Mate, and has not: the wait says where HQ stands, as
      // the menu says it, with a verb only where one can act — never that the conversation is gone.
      if (gate.hq !== undefined)
        return (
          <RouteGateWords
            phrase={phrase}
            projectId={null}
            tone={gate.hq.kind === "outage" && gate.hq.again ? "warning" : undefined}
          />
        );
      // The Mate's stage (`MateLinkStage`, drawn by the root): face asleep, name, the link's line.
      return stage;
    case "ended":
      return <RouteGateWords phrase={phrase} projectId={null} environmentId={environmentId} />;
    case "unavailable":
      if (projectUnavailable && recoveryPhrase != null)
        return (
          <RouteGateWords phrase={recoveryPhrase} projectId={null} tone={recoveryPhrase.tone} />
        );
      return stage ?? <RouteGateWords phrase={phrase} projectId={projectId} />;
  }
}

/**
 * A route's own words where nothing else stands: centred, with each verb once. With the route's
 * environment, asking again asks its Mate too (`useTryMateAgain`), not only the account's sources.
 */
export function RouteGateWords({
  phrase,
  projectId,
  environmentId = null,
  tone,
}: {
  readonly tone?: RecoveryNotice["tone"] | undefined;
  readonly phrase: RouteGatePhrase | RecoveryNotice;
  readonly projectId: string | null;
  readonly environmentId?: EnvironmentId | null;
}) {
  return (
    <MateConnectionState
      mate={null}
      face="sleep"
      headline={
        "headline" in phrase ? phrase.headline : (phrase.text ?? "The conversation is unavailable.")
      }
      secondary={phrase.secondary ?? ""}
      severity={tone === "error" ? "danger" : tone === "warning" ? "attention" : "info"}
      actions={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <RouteGateActions phrase={phrase} projectId={projectId} environmentId={environmentId} />
        </div>
      }
    />
  );
}

/**
 * Each verb once. Start and Restart run in place, as the menu's recovery does
 * (`useMateRecoveryAction`), their outcome under the buttons; where they are not offered
 * (Read only, No access, no service row, HQ takes none now) they, and Enable, send the person to the projects screen.
 */
function RouteGateActions({
  phrase,
  projectId,
  environmentId,
}: {
  readonly phrase: RouteGatePhrase;
  readonly projectId: string | null;
  readonly environmentId: EnvironmentId | null;
}) {
  const retry = useAccountDataOptional()?.retry;
  const tryMateAgain = useTryMateAgain();
  const recovery = useMateRecoveryAction(projectId);
  // While an outcome stands, its own Try again is the verb (`RecoveryItems`).
  const presses = recovery.feedback === null ? recovery.presses : undefined;
  const askAgain = askAgainLabel(phrase.actions);
  const openInZerops = projectId !== null && phrase.actions.includes("open-in-zerops");
  const containerAction = phrase.actions.includes("start")
    ? "start"
    : phrase.actions.includes("restart")
      ? "restart"
      : null;
  const press = containerAction === null ? undefined : presses?.[containerAction];
  const toProjects = phrase.actions.some(
    (action) =>
      action === "go-to-projects" ||
      ((action === "start" || action === "restart") && recovery.presses?.[action] === undefined) ||
      action === "enable" ||
      (action === "open-in-zerops" && projectId === null),
  );
  if (
    press === undefined &&
    !openInZerops &&
    !toProjects &&
    recovery.feedback === null &&
    (askAgain === null || retry === undefined)
  )
    return null;
  return (
    <>
      {containerAction === null || press === undefined ? null : (
        <ContainerPress
          busy={recovery.busy}
          held={presses?.held}
          label={mateRecoveryActionLabel(containerAction, recovery.busy)}
          onPress={press}
        />
      )}
      {askAgain === null || retry === undefined ? null : (
        // The account's sources asked again now — HQ's among them, as the menu's *Try again*.
        <Button
          onClick={() => {
            retry();
            if (environmentId !== null) tryMateAgain(environmentId);
          }}
          size="sm"
          variant="secondary"
        >
          {askAgain}
        </Button>
      )}
      {openInZerops ? (
        <Button
          render={<a href={zeropsProjectUrl(projectId)} target="_blank" rel="noreferrer" />}
          size="sm"
          variant="secondary"
        >
          Open in Platform
        </Button>
      ) : null}
      {toProjects ? (
        <Button render={<Link to="/zerops" />} size="sm" variant="secondary">
          Go to projects
        </Button>
      ) : null}
      {recovery.feedback === null ? null : <div className="w-full">{recovery.feedback}</div>}
    </>
  );
}
