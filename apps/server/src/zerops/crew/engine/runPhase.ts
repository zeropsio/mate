import type { CrewRunPhase, CrewRunReason, CrewSnapshot } from "@t3tools/contracts";
import type { CrewState, RunRecord, StartingRun, UpNext } from "./state.ts";

export const runPhase = ({
  run,
  starting,
  upNext,
}: { run: Pick<RunRecord, "state" | "handBack"> | null } & Partial<
  Pick<CrewState, "starting" | "upNext">
>): CrewRunPhase => {
  if (run?.state === "running") return run.handBack == null ? "running" : "wrapping-up";
  if (run?.state === "paused") return run.handBack == null ? "paused" : "paused-wrapping-up";
  if (run?.state === "finishing") return "wrapping-up";
  if (starting != null) return "starting";
  return upNext == null ? "none" : "up-next";
};

export const openPhase = (phase: CrewRunPhase) => phase !== "none" && phase !== "up-next";

export const livePhase = (phase: CrewRunPhase) => openPhase(phase) && phase !== "starting";

export const frameRun = ({ phase, run }: CrewSnapshot) => {
  const current = phase === undefined || phase === "unknown" ? runPhase({ run }) : phase;
  return livePhase(current) ? run : null;
};

type HandBack = NonNullable<RunRecord["handBack"]>;

export type RunChange =
  | { type: "start"; turn: "busy"; upNext: UpNext }
  | { type: "start" | "turnFree"; turn: "setup" | "ready"; starting: StartingRun }
  | { type: "turnFree"; turn: "missed" }
  | { type: "copiesReady"; ready: boolean; starting: StartingRun }
  | { type: "startBlocked"; held: true; starting: StartingRun }
  | { type: "startBlocked"; held: false }
  | { type: "retryStart"; held: boolean }
  | { type: "pause"; reason: CrewRunReason; detail: string | null }
  | { type: "resume"; options: RunRecord["options"] }
  | { type: "finish"; push: true; handBack: HandBack }
  | { type: "finish"; push: false }
  | { type: "handBackOk"; result: "partial"; handBack: HandBack; branch?: RunRecord["branch"] }
  | { type: "handBackOk"; result: "complete" | "changed"; branch?: RunRecord["branch"] }
  | { type: "handBackOk"; result: "follow"; starting: StartingRun }
  | { type: "handBackFailed" }
  | { type: "stop" }
  | { type: "dropNext"; matches: boolean };

type Conditions<T> = T extends RunChange
  ? Omit<T, "upNext" | "starting" | "detail" | "options" | "handBack" | "branch">
  : never;

export const runMove = (
  from: CrewRunPhase,
  input: Conditions<RunChange>,
): CrewRunPhase | "stay" | "late" | "refused" => {
  switch (input.type) {
    case "start":
      if (openPhase(from)) return "refused";
      if (input.turn === "busy") return from === "none" ? "up-next" : "refused";
      return input.turn === "setup" ? "starting" : "running";
    case "turnFree":
      if (from !== "up-next") return "late";
      if (input.turn === "missed") return "none";
      return input.turn === "setup" ? "starting" : "running";
    case "copiesReady":
      return from !== "starting" ? "late" : input.ready ? "running" : "stay";
    case "startBlocked":
      return from !== "starting" ? "late" : input.held ? "stay" : "none";
    case "retryStart":
      return from === "starting" && input.held ? "stay" : "refused";
    case "pause":
      return from === "running"
        ? "paused"
        : from === "wrapping-up"
          ? "paused-wrapping-up"
          : "refused";
    case "resume":
      if (from === "paused") return "running";
      return from === "paused-wrapping-up" ? "wrapping-up" : "refused";
    case "finish":
      if (from === "wrapping-up") return "stay";
      if (from !== "running") return "refused";
      return input.push ? "wrapping-up" : "none";
    case "handBackOk":
    case "handBackFailed":
      if (!openPhase(from)) return "late";
      if (from === "starting") return input.type === "handBackFailed" ? "none" : "stay";
      if (from === "running" || from === "paused") return "stay";
      if (input.type === "handBackOk" && (input.result === "partial" || input.result === "follow"))
        return "stay";
      if (from === "paused-wrapping-up") return "paused";
      return input.type === "handBackOk" && input.result === "complete" ? "none" : "running";
    case "stop":
      return openPhase(from) ? "none" : "refused";
    case "dropNext":
      return from === "up-next" && input.matches ? "none" : "refused";
  }
};
