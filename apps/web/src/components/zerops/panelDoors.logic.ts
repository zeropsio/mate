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
const PANEL_DOORS = {
  // Its sites, at their public addresses.
  browser: "read",
  // What Zerops shows Read only: the Mate's structure and state, not its container.
  agents: "read",
  crew: "read",
  mcp: "read",
  // Read by anyone with a way in; choosing and writing it are its operator's (`PersonaPanel`).
  persona: "read",
  // The project's values, read with the person's own Zerops session: Zerops hides secret values
  // from Read only itself.
  vault: "read",
  // What Zerops shows Read only of the Mate's own project: its services, their use and cost.
  services: "read",
  // The project's own, for whoever has Full access to it.
  files: "work",
  file: "work",
  git: "work",
  data: "work",
  // Its operator's shell; anyone else is told whose it is and how Zerops opens the server.
  terminal: "work",
  // Files in the container's code, drawn on a canvas.
  design: "work",
  // The operator's own: their computers, and pictures that end in their message.
  computer: "operate",
  express: "operate",
  // A Chief's alone, and a Chief admits only its person to operate.
  overview: "operate",
} as const satisfies Record<RightPanelSurface["kind"], MateDoor>;

/** Whether the conversation's panel draws the surface for the person in it. */
export function panelDraws(surface: PanelTarget, reach: MateReach): boolean {
  return reach[PANEL_DOORS[surface.kind]];
}

/** Whether a terminal of the Mate runs for this person: its operator's alone. */
export const terminalRuns = (reach: MateReach): boolean => reach.operate;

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

/**
 * What closing these tabs closes: where no terminal runs one terminal tab stands for them all
 * (`conversationPanel`), so they close together, the undrawn first.
 */
export function closedWith(
  closing: readonly RightPanelSurface[],
  stored: readonly RightPanelSurface[],
  terminalOpens: boolean,
): readonly RightPanelSurface[] {
  if (terminalOpens || !closing.some((surface) => surface.kind === "terminal")) return closing;
  const undrawn = stored.filter(
    (surface) => surface.kind === "terminal" && !closing.some((each) => each.id === surface.id),
  );
  return [...undrawn, ...closing];
}

/** The conversation's stored panel, projected for its Mate and the person's reach in it. */
export function conversationPanel(
  state: ThreadRightPanelState,
  reach: MateReach,
): ConversationPanel {
  const draws: PanelDraws = (surface) => panelDraws(surface, reach);
  const launcher = panelLaunches(reach);
  // Where no terminal runs, every terminal tab would say the same: one stands for them all.
  const terminals = terminalRuns(reach)
    ? []
    : state.surfaces.filter((surface) => surface.kind === "terminal");
  const oneTerminal =
    terminals.find((surface) => surface.id === state.activeSurfaceId) ?? terminals[0];
  const surfaces = state.surfaces.filter(
    (surface) =>
      draws(surface) &&
      (oneTerminal === undefined || surface.kind !== "terminal" || surface === oneTerminal),
  );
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
