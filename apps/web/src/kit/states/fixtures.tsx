/**
 * Fixture facts the kit's state pages render real components with: a conversation's row around its working line. Static and local: nothing here reads an account,
 * a project or a Mate.
 */
import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { EnvironmentId } from "@t3tools/contracts";

import type {
  TimelineRowActivityState,
  TimelineRowSharedState,
} from "~/components/chat/timelineContext";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";

export const WREN: ZeropsMateIdentity = {
  name: "Wren",
  tint: "slate",
  shape: "squircle",
  project: "Acme Docs",
  projectUrl: "https://app.zerops.io/project/kit",
  connected: false,
};

/** A conversation's row state with nothing behind it: what a run's line reads around it. */
export const ROW_SHARED: TimelineRowSharedState = {
  timestampFormat: "24-hour",
  routeThreadKey: "kit",
  threadRef: null,
  markdownCwd: undefined,
  resolvedTheme: "light",
  workspaceRoot: undefined,
  skills: [],
  activeThreadEnvironmentId: EnvironmentId.make("environment-kit"),
  onRunShellCommand: undefined,
  onImageExpand: () => undefined,
  speaker: { name: WREN.name, tint: WREN.tint, shape: WREN.shape },
  standUpAsk: null,
  livePauseId: null,
  usagePause: null,
  agentPanelModel: emptyAgentPanelModel(),
  onOpenAgents: () => undefined,
  onSteerQueuedMessage: () => undefined,
  steerQueuedMessageShortcutLabel: null,
  onRemoveQueuedMessage: () => undefined,
  arrivedAfter: null,
  syncing: false,
  onHoldReading: () => undefined,
};

export const ROW_WORKING: TimelineRowActivityState = {
  isWorking: true,
  isCompacting: false,
  latestTurnId: null,
  workingStepLabel: null,
};
