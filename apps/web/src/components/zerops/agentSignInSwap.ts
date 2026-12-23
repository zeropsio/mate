/**
 * How the sign-in's tiles and an agent's steps take each other's place (`ZeropsAgentSignIn`): the
 * pressed tile's card grows into the steps' card, its logo travels to the card's head, the other
 * tiles give way and the steps rise in one after another. Back plays the same the other way, the
 * other tiles popping up outward from the one that closes.
 *
 * What leaves is a copy of what stood there, taken at the press (`snapshot`) and drawn in a layer
 * of its own; what arrives is the live content. Every distance is measured in the box that holds
 * both, whose height glides on the same curve and in the same time.
 */
import { prefersReducedMotion } from "~/lib/reducedMotion";

/** The curve and the time a run's room opens in (`--animate-room-in`). */
export const SWAP_GLIDE = { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" } as const;

const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";
/** A tile's pop: past its size by a little, then back. */
const EASE_POP = "cubic-bezier(0.34, 1.45, 0.64, 1)";
const POP_MS = 380;
const POP_STEP_MS = 45;
const LEAVE_MS = 140;
const RISE_MS = 280;
const RISE_STEP_MS = 28;
/** The head's words wait until the logo has passed them. */
const HEAD_WAIT_MS = 150;

const CARD = "[data-agent-id]";
const LOGO = "[data-swap-logo]";

interface Place {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** What stood in the box at a press. */
export interface SwapSnapshot {
  readonly copy: HTMLElement;
  /** Each card's place, by its agent: one while the steps are open. */
  readonly cards: ReadonlyMap<string, { readonly card: Place; readonly logo: Place | null }>;
}

const visibleLogo = (card: Element) => card.querySelector<HTMLElement>(LOGO)?.querySelector("svg");

function placeIn(box: Element, element: Element): Place {
  const outer = box.getBoundingClientRect();
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left: left - outer.left, top: top - outer.top, width, height };
}

/** Copies what the box shows, as it is drawn at this moment, a swap still running included. */
export function snapshot(box: HTMLElement, live: HTMLElement, layer: HTMLElement): SwapSnapshot {
  const copy = live.cloneNode(true) as HTMLElement;
  const copies = [...copy.querySelectorAll<HTMLElement>(CARD)];
  const surface = layer.querySelector("[data-swap-surface]");
  const cards = new Map<string, { card: Place; logo: Place | null }>();
  for (const [index, card] of [...live.querySelectorAll<HTMLElement>(CARD)].entries()) {
    const agent = card.dataset.agentId;
    if (agent === undefined) continue;
    const logo = visibleLogo(card);
    // Taken mid-swap, the card is as large as the surface drawn for it, not as its layout.
    const drawn = surface?.getAttribute("data-swap-surface") === agent ? surface : card;
    cards.set(agent, {
      card: placeIn(box, drawn),
      logo: logo == null ? null : placeIn(box, logo),
    });
    const copied = copies[index];
    if (copied === undefined) continue;
    copied.style.opacity = getComputedStyle(card).opacity;
    const lines = linesOf(copied);
    for (const [at, line] of linesOf(card).entries())
      lines[at]?.style.setProperty("opacity", getComputedStyle(line).opacity);
  }
  return { copy, cards };
}

const inset = (inside: Place, whole: Place) =>
  `inset(${inside.top - whole.top}px ${whole.left + whole.width - inside.left - inside.width}px ${
    whole.top + whole.height - inside.top - inside.height
  }px ${inside.left - whole.left}px round var(--radius-card))`;

const at = ({ left, top, width, height }: Place) => ({
  left: `${left}px`,
  top: `${top}px`,
  width: `${width}px`,
  height: `${height}px`,
});

function flyLogo(card: Element, from: Place | null, to: Place | null) {
  const logo = visibleLogo(card);
  if (logo == null || from === null || to === null) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  logo.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(${from.height / to.height})` },
      { transform: "none" },
    ],
    SWAP_GLIDE,
  );
}

/** Tiles pop up one after another, outward from `from`. */
function pop(tiles: ReadonlyArray<HTMLElement>, from: number, delay: number) {
  for (const [index, tile] of tiles.entries()) {
    if (index === from) continue;
    const wait = delay + Math.max(0, Math.abs(index - from) - 1) * POP_STEP_MS;
    tile.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: LEAVE_MS,
      delay: wait,
      easing: "linear",
      fill: "backwards",
    });
    tile.animate([{ transform: "translateY(10px) scale(0.86)" }, { transform: "none" }], {
      duration: POP_MS,
      delay: wait,
      easing: EASE_POP,
      fill: "backwards",
    });
  }
}

const tilesIn = (live: HTMLElement) => [...live.querySelectorAll<HTMLElement>(`button ${CARD}`)];

/** The tiles' first appearance. */
export function popTiles(live: HTMLElement) {
  if (prefersReducedMotion()) return;
  pop(tilesIn(live), -1, 60);
}

/** What a card says, line by line, its logo aside, which travels. */
function linesOf(card: HTMLElement): ReadonlyArray<HTMLElement> {
  const parts = [...card.children] as HTMLElement[];
  return parts
    .flatMap((part) =>
      part.matches("[data-swap-lines]") ? ([...part.children] as HTMLElement[]) : [part],
    )
    .filter((part) => !part.matches(LOGO));
}

function rise(card: HTMLElement) {
  const head = card.firstElementChild;
  for (const [index, line] of linesOf(card).entries())
    line.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: RISE_MS,
        delay: head?.contains(line) === true ? HEAD_WAIT_MS : 40 + index * RISE_STEP_MS,
        easing: EASE_OUT_STRONG,
        fill: "backwards",
      },
    );
}

const leave = (element: Element, to: Keyframe = { opacity: 0 }) =>
  element.animate([to], { duration: LEAVE_MS, easing: EASE_OUT_STRONG, fill: "forwards" });

/**
 * Plays the hand-over between the tiles and the steps of `agent`, from what a press left
 * (`before`) to what the box holds now. The layer is emptied once it is done, or by the next one.
 */
export function playSwap({
  box,
  live,
  layer,
  before,
  agent,
  opens,
}: {
  readonly box: HTMLElement;
  readonly live: HTMLElement;
  readonly layer: HTMLElement;
  readonly before: SwapSnapshot;
  readonly agent: string;
  readonly opens: boolean;
}) {
  layer.replaceChildren();
  if (prefersReducedMotion()) {
    live.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: EASE_OUT_STRONG });
    return;
  }
  const card = live.querySelector<HTMLElement>(`[data-agent-id="${agent}"]`);
  const from = before.cards.get(agent);
  const copied = before.copy.querySelector<HTMLElement>(`[data-agent-id="${agent}"]`);
  if (card === null || from === undefined || copied === null) return;
  const to = placeIn(box, card);
  const logo = visibleLogo(card);
  const logoTo = logo == null ? null : placeIn(box, logo);

  before.copy.style.cssText = "position:absolute;inset:1px 1px auto;";
  // One surface grows or shrinks between the two cards: over the other tiles, under what the card
  // that leaves still says.
  const surface = document.createElement("div");
  surface.dataset.swapSurface = agent;
  surface.className = "absolute z-1 rounded-card bg-surface-raised ring-1 ring-border";
  layer.append(before.copy, surface);
  surface.animate([at(from.card), at(to)], { ...SWAP_GLIDE, fill: "forwards" }).onfinish = () =>
    layer.replaceChildren();

  const bare = { backgroundColor: "transparent", boxShadow: "none" };
  card.animate([bare, bare], SWAP_GLIDE);
  // The focus ring waits for the surface to be the tile's size.
  card.closest("button")?.animate([{ outlineStyle: "none" }, { outlineStyle: "none" }], SWAP_GLIDE);
  flyLogo(card, from.logo, logoTo);
  Object.assign(copied.style, bare, { position: "relative", zIndex: "2" });
  copied.querySelector<HTMLElement>(LOGO)?.style.setProperty("visibility", "hidden");
  leave(copied);

  if (opens) {
    card.animate([{ clipPath: inset(from.card, to) }, { clipPath: inset(to, to) }], SWAP_GLIDE);
    // The logo's own tile is drawn once the logo is on it.
    card
      .querySelector(LOGO)
      ?.animate([{ ...bare, borderColor: "transparent" }, {}], {
        ...SWAP_GLIDE,
        easing: "ease-in",
      });
    for (const tile of before.copy.querySelectorAll<HTMLElement>(`button ${CARD}`))
      if (tile !== copied) leave(tile, { opacity: 0, transform: "scale(0.9)" });
    rise(card);
    return;
  }
  copied.animate([{ clipPath: inset(from.card, from.card) }, { clipPath: inset(to, from.card) }], {
    ...SWAP_GLIDE,
    fill: "forwards",
  });
  const tiles = tilesIn(live);
  pop(tiles, tiles.indexOf(card), 110);
  // The tile's name follows its logo home.
  for (const line of linesOf(card))
    line.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      delay: 180,
      easing: "linear",
      fill: "backwards",
    });
}
