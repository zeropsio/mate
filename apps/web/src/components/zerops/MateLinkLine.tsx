/** Recovery actions and optional collapsed diagnostics, aligned below the Mate's state line. */
import { mateRecoveryActionLabel, type MatePresses } from "~/zerops/mateRecovery.logic";
import { useMateEnable } from "~/components/zerops/useMateEnable";
import { useMateRecoveryAction } from "~/components/zerops/useMateRecoveryAction";
import { askAgainLabel, type RouteGatePhrase } from "@t3tools/client-runtime/zerops/environments";
import type { WebMateVoice as MateVoice } from "../../zerops/mateNoticeVoice";
import { Link } from "@tanstack/react-router";
import { useState, type ReactElement, type ReactNode } from "react";

import { useProjectActivity } from "~/zerops/activity/useProjectActivity";
import { useProjectServices } from "~/zerops/ZeropsAccountData";
import { inFirstSeenOrder } from "~/zerops/mateArrival";
import type { ArrivalService } from "~/zerops/mateArrival";
import { mateLinkProcesses } from "~/zerops/mateLinkProcesses";
import { Button } from "../ui/button";
import { Failure, FailureDetails } from "../ui/failure";

import { ContainerPress } from "./ContainerPress";
import { ArrivalServices } from "./ZeropsArrivalSteps";
import { Text } from "~/components/ui/text";

export type Spoken = Exclude<MateVoice, { readonly surface: "none" }>;

/** The platform's processes under the line, their names in the order first seen. */
function MateLinkProcesses({
  projectId,
  mateServiceId,
}: {
  readonly projectId: string;
  readonly mateServiceId: string | undefined;
}) {
  const { services } = useProjectServices(projectId);
  const { processes } = useProjectActivity(projectId);
  const read = mateLinkProcesses({
    services,
    processes,
    mateServiceId,
  });
  // A name never trades places while nothing about it changed.
  const [seen, setSeen] = useState<ReadonlyArray<string>>([]);
  const { order, seen: next } = inFirstSeenOrder(
    seen,
    read.map((service) => service.name),
  );
  if (next !== seen) setSeen(next);
  const ordered = order.flatMap((name) => read.filter((service) => service.name === name));
  return <MateLinkProcessesView services={ordered} />;
}

/** A stop's one way on, and a stage's press: centred under the sentence. */
export const ARRIVAL_ACTS_CLASS = "flex flex-wrap items-center justify-center gap-2";

/** Optional diagnostics: one service per line, collapsed until the person asks to see them. */
export function MateLinkProcessesView({
  services,
}: {
  readonly services: ReadonlyArray<ArrivalService>;
}) {
  if (services.length === 0) return null;
  return (
    <FailureDetails align="center" label={`Project services (${services.length})`}>
      <div className="grid gap-2" data-zerops-surface="mate-link-processes">
        {services.map((service) => (
          <ArrivalServices key={service.name} services={[service]} />
        ))}
      </div>
    </FailureDetails>
  );
}

/** A Mate's presses as its page offers them: none while its recovery says how a press went. */
function useContainerActions(projectId: string | null) {
  const recovery = useMateRecoveryAction(projectId);
  return {
    recovery,
    containerActions: recovery.feedback === null ? recovery.presses : undefined,
  };
}

/**
 * A stopped Mate's Start where a surface away from its page says it is stopped: the same press, to
 * the same people, as its page's line, and how that press went.
 */
export function MateStartPress({ projectId }: { readonly projectId: string }) {
  const { recovery, containerActions } = useContainerActions(projectId);
  const start = containerActions?.start;
  return (
    <>
      {start === undefined ? null : (
        <ContainerPress
          busy={recovery.busy}
          held={containerActions?.held}
          label={mateRecoveryActionLabel("start", recovery.busy)}
          onPress={start}
          size="xs"
        />
      )}
      {recovery.feedback}
    </>
  );
}

/** The stage's slot for its link: its one line, its verb once, and its processes when slow. */
export function MateLinkLine({
  voice,
  projectId,
  mateServiceId,
  projectUrl,
  onTryNow,
  inBar = false,
}: {
  readonly voice: Spoken;
  readonly projectId: string | null;
  readonly mateServiceId: string | undefined;
  readonly projectUrl: string | undefined;
  readonly onTryNow: (() => void) | undefined;
  /** Its presses alone, small, on one line: in a bar beside the words that say why. */
  readonly inBar?: boolean;
}) {
  const { recovery, containerActions } = useContainerActions(projectId);
  const enabling = useMateEnable(projectId);
  return (
    <>
      {recovery.feedback}
      {!voice.actions.includes("enable") ? null : enabling.held !== undefined ? (
        <Text role="status" variant="description">
          {enabling.held}
        </Text>
      ) : enabling.refusal === null ? null : (
        <Failure cause={enabling.refusal} />
      )}
      <MateLinkLineView
        containerActions={containerActions}
        busy={recovery.busy}
        onEnable={enabling.enable}
        enabling={enabling.enabling}
        enableHeld={enabling.held !== undefined}
        onTryNow={onTryNow}
        processes={
          voice.processes && projectId !== null ? (
            <MateLinkProcesses mateServiceId={mateServiceId} projectId={projectId} />
          ) : null
        }
        projects={<Link to="/zerops" />}
        projectUrl={projectUrl}
        voice={voice}
        inBar={inBar}
      />
    </>
  );
}

/** The slot as drawn: the line, its verb once, and what stands under it. */
export function MateLinkLineView({
  voice,
  processes,
  projects,
  projectUrl,
  onTryNow,
  containerActions,
  busy,
  onEnable,
  enabling,
  enableHeld,
  inBar = false,
}: {
  readonly containerActions?: MatePresses | undefined;
  readonly busy?: boolean | undefined;
  readonly onEnable?: (() => void) | undefined;
  readonly enabling?: boolean | undefined;
  /** An earlier Enable nobody has answered yet: the press stands grey. */
  readonly enableHeld?: boolean | undefined;
  readonly voice: Spoken;
  readonly processes: ReactNode;
  readonly projects: ReactElement;
  readonly projectUrl: string | undefined;
  readonly onTryNow: (() => void) | undefined;
  /** Its presses alone, small, on one line (`MateLinkLine`'s `inBar`). */
  readonly inBar?: boolean;
}) {
  return (
    <div className={inBar ? "contents" : "flex w-full flex-col items-center gap-5.5"}>
      {inBar ? null : processes}
      <MateOpeningLine
        inBar={inBar}
        containerActions={containerActions}
        busy={busy}
        onEnable={onEnable}
        enabling={enabling}
        enableHeld={enableHeld}
        onTryNow={onTryNow}
        phrase={{ text: voice.text, actions: voice.actions }}
        details={voice.details}
        projects={projects}
        projectUrl={projectUrl}
      />
    </div>
  );
}

/**
 * Under a Mate's name while its link is made, or when it cannot be opened: the route gate's words
 * for its verdict (`mateOpeningPhrase`), and each of its verbs once — *Try now* (*Try again* after
 * a refusal) asks its Mate again; *Start* and *Restart* are pressed here where the Mate's state
 * offers them (`containerActions`), and *Enable Zerops Mate* sends the projects screen's own Create
 * where the caller carries it (`useMateEnable`); each is *Go to projects* where it is not, as on
 * the conversation's route.
 */
export function MateOpeningLine({
  phrase,
  details,
  projectUrl,
  onTryNow,
  projects,
  containerActions,
  busy,
  onEnable,
  enabling = false,
  enableHeld = false,
  inBar = false,
}: {
  /** Its presses alone, small, on one line, beside words said elsewhere. */
  readonly inBar?: boolean;
  /** The container verbs offered here, each its press; absent, none is. */
  readonly containerActions?: MatePresses | undefined;
  readonly busy?: boolean | undefined;
  /** Sends its Create where its flag reads off; absent for a viewer who may not. */
  readonly onEnable?: (() => void) | undefined;
  readonly enabling?: boolean | undefined;
  /** An earlier Enable nobody has answered yet: the press stands grey. */
  readonly enableHeld?: boolean | undefined;
  readonly phrase: RouteGatePhrase;
  readonly details?: string | undefined;
  /** Its project in Zerops, for "Open in Zerops". */
  readonly projectUrl: string | undefined;
  /** Retries its link; absent while nothing names its target. */
  readonly onTryNow: (() => void) | undefined;
  /** What *Go to projects* is: the router's link to the projects screen. */
  readonly projects: ReactElement;
}): ReactNode {
  const askAgain = onTryNow === undefined ? null : askAgainLabel(phrase.actions);
  const openInZerops = projectUrl !== undefined && phrase.actions.includes("open-in-zerops");
  const containerAction = phrase.actions.includes("start")
    ? "start"
    : phrase.actions.includes("restart")
      ? "restart"
      : null;
  const pressContainer = containerAction === null ? undefined : containerActions?.[containerAction];
  const toProjects = phrase.actions.some(
    (action) =>
      action === "go-to-projects" ||
      ((action === "start" || action === "restart") && containerActions?.[action] === undefined) ||
      (action === "enable" && onEnable === undefined) ||
      (action === "open-in-zerops" && projectUrl === undefined),
  );
  const enable = phrase.actions.includes("enable") ? onEnable : undefined;
  const size = inBar ? "xs" : "md";
  // The first way on leads; those beside it stand lighter.
  const lead =
    enable !== undefined
      ? "enable"
      : pressContainer !== undefined
        ? "container"
        : askAgain !== null
          ? "ask-again"
          : openInZerops
            ? "open"
            : "projects";
  const variantOf = (way: typeof lead) =>
    inBar ? "ghost" : way === lead ? "primary" : "secondary";
  return (
    <div
      className={
        inBar ? "flex items-center gap-1" : "flex w-full flex-col items-center gap-3 text-center"
      }
      data-zerops-surface="mate-opening"
    >
      {phrase.text === null || inBar ? null : (
        <Text render={<p />} variant="description" role="status">
          {phrase.text}
        </Text>
      )}
      {askAgain !== null ||
      openInZerops ||
      toProjects ||
      enable !== undefined ||
      pressContainer !== undefined ? (
        <div className={inBar ? "flex items-center gap-1" : ARRIVAL_ACTS_CLASS}>
          {enable === undefined ? null : (
            <Button
              disabled={enabling || enableHeld}
              onClick={enable}
              size={size}
              variant={variantOf("enable")}
            >
              {enabling ? "Enabling…" : "Enable Zerops Mate"}
            </Button>
          )}
          {containerAction === null || pressContainer === undefined ? null : (
            <ContainerPress
              busy={busy}
              held={containerActions?.held}
              label={mateRecoveryActionLabel(containerAction, busy)}
              onPress={pressContainer}
              size={size}
              variant={variantOf("container")}
            />
          )}
          {askAgain === null ? null : (
            <Button onClick={onTryNow} size={size} variant={variantOf("ask-again")}>
              {askAgain}
            </Button>
          )}
          {openInZerops ? (
            <Button
              render={<a href={projectUrl} rel="noreferrer" target="_blank" />}
              size={size}
              variant={variantOf("open")}
            >
              Open in Platform
            </Button>
          ) : null}
          {toProjects ? (
            <Button render={projects} size={size} variant={variantOf("projects")}>
              Go to projects
            </Button>
          ) : null}
        </div>
      ) : null}
      {details && !inBar ? <FailureDetails align="center">{details}</FailureDetails> : null}
    </div>
  );
}
