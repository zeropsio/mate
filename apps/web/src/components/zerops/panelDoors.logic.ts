/**
 * Which of a conversation's side panel pages open for the person in it: each place and visit
 * behind one door of the Mate (`mateReach`), and the person's reach decides. A visit their reach
 * does not open is neither drawn nor offered; a place stays in the strip, which never changes, and
 * says whose it is. A press that would open what is not theirs is words, never a link or a button.
 * Pure.
 */
import type { MateDoor, MateReach } from "@t3tools/shared/mateReach";

import type { PanelPlace, PanelVisit } from "../sidePanel/sidePanel.logic";

/** A page of the panel by what decides it: the place or visit it is. */
export type PanelTarget = { readonly kind: PanelPlace | PanelVisit };

/** The door each page stands behind. */
const PANEL_DOORS = {
  // Its sites, at their public addresses; a Draft's changes, HQ's records read as the Mate's
  // person reads them.
  app: "read",
  changes: "read",
  // What Zerops shows Read only: the Mate's structure and state, not its container.
  subagents: "read",
  crew: "read",
  tools: "read",
  // Read by anyone with a way in; choosing and writing it are its operator's (`PersonaPanel`).
  persona: "read",
  // The project's values, read with the person's own Zerops session: Zerops hides secret values
  // from Read only itself.
  vault: "read",
  // What Zerops shows Read only of the Mate's own project: its services, their use and cost.
  services: "read",
  // The container's own: what Zerops gives Full access (its file browser, SSH terminal, code).
  files: "work",
  data: "work",
  terminal: "work",
  // The operator's own: their paired Mac, and pictures that end in their message.
  mac: "operate",
  express: "operate",
  // A Chief's alone, and a Chief admits only its person to operate.
  overview: "operate",
} as const satisfies Record<PanelPlace | PanelVisit, MateDoor>;

/** Whether the conversation's panel draws the page for the person in it. */
export function panelDraws(target: PanelTarget, reach: MateReach): boolean {
  return reach[PANEL_DOORS[target.kind]];
}

/**
 * Whether the person in the conversation is offered its panel at all (its toggle, the Mate's
 * menu's set-up pages): whenever their reach opens a page of it. Every role with a way in reads.
 */
export function panelLaunches(reach: MateReach): boolean {
  return reach.read || reach.work || reach.operate;
}
