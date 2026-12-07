/**
 * What the right panel draws for a person who watches a colleague's Mate. They see what the Mate's
 * person sees from HQ or at a public address; a surface that reads the Mate's container stays
 * undrawn, and a press that opens one is words, never a link or a button. Pure.
 */
import type { RightPanelSurface, ThreadRightPanelState } from "~/rightPanelStore";

/** A surface by what decides it: its kind, and for the two browsers whether it carries an address. */
export type PanelTarget = { readonly kind: RightPanelSurface["kind"]; readonly url?: string };

export function watcherDraws(surface: PanelTarget): boolean {
  switch (surface.kind) {
    // HQ's records, which the watcher reads as the Mate's person does.
    case "change":
    case "task":
      return true;
    // A site's tab is a public address; the singleton is the container's own live browser.
    case "browser":
      return surface.url !== undefined;
    // Opening it runs `zcp preview` in the container (`zerops.draft.preview`), which the Mate
    // refuses a watcher (AU19): a press on a draft opens its address instead (`draftOpening`).
    case "draft":
    case "terminal":
    case "files":
    case "file":
    case "data":
    case "mac":
    case "git":
    case "agents":
    case "zerops":
    case "crew":
    case "mcp":
    case "vault":
    case "persona":
    case "express":
    case "overview":
      return false;
  }
  return surface.kind satisfies never;
}

/** Whether the conversation's panel draws the surface for the person in it. */
export function panelDraws(surface: PanelTarget, watching: boolean): boolean {
  return !watching || watcherDraws(surface);
}

/** Which surfaces the conversation's panel draws for the person in it. */
type PanelDraws = (surface: PanelTarget) => boolean;

const drawsAll: PanelDraws = () => true;
const drawsMatePanel: PanelDraws = (surface) => surface.kind !== "mcp";

export interface WatcherPanel {
  readonly panel: ThreadRightPanelState;
  /** The header's toggle: a watcher's only while there is a surface to show. */
  readonly toggle: boolean;
  /** The "+" and its cards. */
  readonly launcher: boolean;
  readonly draws: PanelDraws;
}

/**
 * Whether the person in the conversation is offered the panel's pages to open (the "+", the app
 * bar's side panel press): every one of them reads the Mate's container, so a watcher is offered
 * none.
 */
export function panelLaunches(watching: boolean): boolean {
  return !watching;
}

/** The conversation's stored panel, projected for its Mate and viewer. */
export function watcherPanel(
  state: ThreadRightPanelState,
  watching: boolean,
  chief = false,
): WatcherPanel {
  const draws = watching ? watcherDraws : chief ? drawsAll : drawsMatePanel;
  const surfaces = state.surfaces.filter(draws);
  if (!watching && surfaces.length === state.surfaces.length) {
    return { panel: state, toggle: true, launcher: true, draws };
  }
  const active =
    surfaces.find((surface) => surface.id === state.activeSurfaceId) ?? surfaces[0] ?? null;
  return {
    panel: {
      isOpen: state.isOpen && (!watching || active !== null),
      activeSurfaceId: active?.id ?? null,
      surfaces,
    },
    toggle: !watching || active !== null,
    launcher: panelLaunches(watching),
    draws,
  };
}
