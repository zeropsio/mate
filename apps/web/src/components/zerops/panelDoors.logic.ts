/**
 * Which pages a conversation's side panel opens for the person in it: each kind behind one door of
 * the Mate (`mateReach`), and the person's reach decides. A page their reach does not open is
 * neither drawn nor offered; a press that would open one is words, never a link or a button. Pure.
 */
import type { MateDoor, MateReach } from "@t3tools/shared/mateReach";

import type { RightPanelAvailability, RightPanelKind } from "~/rightPanelKinds";
import type { RightPanelSurface, ThreadRightPanelState } from "~/rightPanelStore";

/** A surface by what decides it: its kind. */
export type PanelTarget = { readonly kind: RightPanelSurface["kind"] };

/** The door each page stands behind. */
export const PANEL_DOORS = {
  // HQ's records, read as the Mate's person reads them.
  change: "read",
  task: "read",
  // Its sites, at their public addresses.
  browser: "read",
  // What Zerops shows Read only: the Mate's structure and state, not its container.
  agents: "read",
  crew: "read",
  mcp: "read",
  persona: "read",
  // The project's values, read with the person's own Zerops session: Zerops hides secret values
  // from Read only itself.
  vault: "read",
  // The container's own: what Zerops gives Full access (its file browser, SSH terminal, code).
  files: "work",
  file: "work",
  git: "work",
  data: "work",
  terminal: "work",
  // Opening one runs `zcp preview` in the container (`zerops.draft.preview`): a press on a draft
  // opens its address where the draft is not drawn (`draftOpening`).
  draft: "work",
  // The operator's own: their paired Mac, and pictures that end in their message.
  mac: "operate",
  express: "operate",
  // A Chief's alone, and a Chief admits only its person to operate.
  overview: "operate",
} as const satisfies Record<RightPanelSurface["kind"], MateDoor>;

/** Whether the conversation's panel draws the surface for the person in it. */
export function panelDraws(surface: PanelTarget, reach: MateReach): boolean {
  return reach[PANEL_DOORS[surface.kind]];
}

/**
 * The pages offered to open (the "+", the app bar's side panel press): a page the person's reach
 * does not open is hidden, never a disabled card, which would say it exists for them.
 */
export function panelAvailability(
  availability: Readonly<Record<RightPanelKind, RightPanelAvailability>>,
  reach: MateReach,
): Record<RightPanelKind, RightPanelAvailability> {
  const offered = { ...availability };
  for (const kind of Object.keys(PANEL_DOORS) as RightPanelKind[]) {
    if (!panelDraws({ kind }, reach)) offered[kind] = "hidden";
  }
  return offered;
}

/** Which surfaces the conversation's panel draws for the person in it. */
type PanelDraws = (surface: PanelTarget) => boolean;

export interface ConversationPanel {
  readonly panel: ThreadRightPanelState;
  /** The header's toggle: while the person may open a page, or one stands to show. */
  readonly toggle: boolean;
  /** The "+" and its cards, and the app bar's side panel press. */
  readonly launcher: boolean;
  readonly draws: PanelDraws;
}

/**
 * Whether the person in the conversation is offered the panel's pages to open (the "+", the app
 * bar's side panel press): whenever their reach opens one. Every role with a way in reads.
 */
export function panelLaunches(reach: MateReach): boolean {
  return reach.read || reach.work || reach.operate;
}

/** The conversation's stored panel, projected for its Mate and the person's reach in it. */
export function conversationPanel(
  state: ThreadRightPanelState,
  reach: MateReach,
  chief = false,
): ConversationPanel {
  // Only a Chief draws Tools as a tab; a Mate's open over its conversation as a sheet.
  const draws: PanelDraws = (surface) =>
    panelDraws(surface, reach) && (chief || surface.kind !== "mcp");
  const launcher = panelLaunches(reach);
  const surfaces = state.surfaces.filter(draws);
  if (surfaces.length === state.surfaces.length) {
    return { panel: state, toggle: launcher || surfaces.length > 0, launcher, draws };
  }
  const active =
    surfaces.find((surface) => surface.id === state.activeSurfaceId) ?? surfaces[0] ?? null;
  return {
    panel: {
      // Open with no tab drawn, it shows the pages to open, where the person is offered any.
      isOpen: state.isOpen && (launcher || active !== null),
      activeSurfaceId: active?.id ?? null,
      surfaces,
    },
    toggle: launcher || active !== null,
    launcher,
    draws,
  };
}
