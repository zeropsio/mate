import { prefersReducedMotion } from "~/lib/reducedMotion";
import { mateRecoveryActionLabel, voiceVerbs, type MatePresses } from "~/zerops/mateRecovery.logic";
import type { WebMateVoice as MateVoice } from "~/zerops/mateNoticeVoice";
import {
  connectionBannerCopy,
  type EnvironmentConnectionPresentation,
} from "@t3tools/client-runtime/connection";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState, type ReactElement, type ReactNode } from "react";

import { FailureDetails } from "../ui/failure";
import { Button } from "../ui/button";
import { ContainerPress } from "../zerops/ContainerPress";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

/**
 * The banner over a conversation whose environment is not connected: the
 * cause named after the Mate (`connectionBannerCopy`) and at most one verb,
 * which asks the supervisor to try now. The failure's own detail stays out
 * of it.
 */
export function environmentConnectionBannerItem(input: {
  readonly environmentId: EnvironmentId;
  readonly connection: EnvironmentConnectionPresentation;
  readonly mateName: string | null;
  readonly onRetry: () => void;
}): ComposerBannerStackItem | null {
  const copy = connectionBannerCopy(input.connection, input.mateName);
  if (copy === null) return null;
  return {
    id: `environment-unavailable:${input.environmentId}`,
    variant: input.connection.phase === "error" ? "error" : "default",
    icon: null,
    title: copy.title,
    ...(copy.description === null ? {} : { description: copy.description }),
    ...(copy.action === null
      ? {}
      : {
          actions: (
            <Button size="sm" variant="secondary" onClick={input.onRetry}>
              {copy.action}
            </Button>
          ),
        }),
  };
}

/**
 * The banner over a Mate's conversation (`mateVoice`): the link's one line, in the Mate's name,
 * and its verb once — *Try now* (or *Try again*, after a refusal) asks its Mate again; the projects screen's verbs send the
 * person there. Nothing while the voice speaks elsewhere or not at all.
 */
export function mateVoiceBannerItem(input: {
  readonly environmentId: EnvironmentId;
  readonly voice: MateVoice;
  readonly onRetry: () => void;
  readonly projects: ReactElement;
  readonly presses?: MatePresses | undefined;
  readonly busy?: boolean;
  readonly projectUrl?: string;
  readonly recoveryFeedback?: ReactNode;
}): ComposerBannerStackItem | null {
  const { voice } = input;
  if (input.recoveryFeedback != null)
    return {
      id: `mate-link:${input.environmentId}`,
      variant: "default",
      icon: null,
      title: input.recoveryFeedback,
    };
  if (voice.surface !== "banner" || voice.text === null) return null;
  const { container: containerAction, askAgain } = voiceVerbs(voice.actions);
  const press = containerAction === null ? undefined : input.presses?.[containerAction];
  const openInZerops = voice.actions.includes("open-in-zerops") && input.projectUrl !== undefined;
  const toProjects = voice.actions.some(
    (action) =>
      action === "go-to-projects" ||
      ((action === "start" || action === "restart") && input.presses?.[action] === undefined) ||
      action === "enable" ||
      (action === "open-in-zerops" && !openInZerops),
  );
  // One press leads, at the end: the container's own verb filled, for nothing else brings the
  // Mate back; any other way on stands lighter, and those beside the lead are words alone.
  const ways: ReadonlyArray<(variant: "secondary" | "ghost") => ReactElement> = [
    ...(askAgain === null
      ? []
      : [
          (variant: "secondary" | "ghost") => (
            <Button key="ask-again" size="sm" variant={variant} onClick={input.onRetry}>
              {askAgain}
            </Button>
          ),
        ]),
    ...(openInZerops
      ? [
          (variant: "secondary" | "ghost") => (
            <Button
              key="open"
              render={<a href={input.projectUrl} target="_blank" rel="noreferrer" />}
              size="sm"
              variant={variant}
            >
              Open in Platform
            </Button>
          ),
        ]
      : []),
    ...(toProjects
      ? [
          (variant: "secondary" | "ghost") => (
            <Button key="projects" render={input.projects} size="sm" variant={variant}>
              Go to projects
            </Button>
          ),
        ]
      : []),
  ];
  const lead =
    containerAction === null || press === undefined ? (
      ways[0]?.("secondary")
    ) : (
      <ContainerPress
        busy={input.busy}
        held={input.presses?.held}
        label={mateRecoveryActionLabel(containerAction, input.busy)}
        onPress={press}
        variant="primary"
      />
    );
  const quiet = (press === undefined ? ways.slice(1) : ways).map((way) => way("ghost"));
  return {
    id: `mate-link:${input.environmentId}`,
    variant:
      voice.severity === "danger"
        ? "error"
        : voice.severity === "attention"
          ? "warning"
          : "default",
    icon: null,
    title: voice.headline ?? voice.text,
    ...(voice.secondary === undefined
      ? {}
      : {
          description:
            voice.restarting === true && voice.restartLines !== undefined ? (
              <RestartWords key={input.environmentId} lines={voice.restartLines} />
            ) : (
              <>
                {voice.secondary}
                {voice.details ? <FailureDetails>{voice.details}</FailureDetails> : null}
              </>
            ),
        }),
    ...(lead === undefined && quiet.length === 0
      ? {}
      : {
          actions: (
            <>
              {quiet}
              {lead}
            </>
          ),
        }),
  };
}

/**
 * What a banner's "Try now" says when asking the supervisor failed, which
 * happens only when the connection runtime itself could not be built. The
 * failure's own words go to the console with the command's report, never
 * into the toast.
 */
export function environmentRetryFailureToast(
  result: AtomCommandResult<unknown, unknown>,
): { readonly title: string; readonly description: string } | null {
  if (result._tag === "Success" || isAtomCommandInterrupted(result)) return null;
  return { title: "Couldn't reconnect", description: "Reload the page to try again." };
}

/** The restart notice's copy rotates with its fade. It never changes the source verdict. */
function RestartWords({ lines }: { readonly lines: ReadonlyArray<string> }) {
  const [cycle, setCycle] = useState(0);
  return (
    <span
      data-mate-restart-words=""
      onAnimationIteration={(event) => {
        if (event.animationName === "mate-restart-words" && !prefersReducedMotion())
          setCycle((value) => (value + 1) % lines.length);
      }}
    >
      {lines[cycle % lines.length]}
    </span>
  );
}
