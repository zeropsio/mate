/**
 * Who is drawing, on the canvas, each said once: a ring in the writer's tint around the screen
 * being written, outside it so nothing is covered, and the writer's face and name where it
 * writes (at the screen's corner until its first write lands), a press that follows it. In the
 * canvas's corner stand only the faces of those whose screen is out of view: the way to them.
 */
import { readMateFace } from "@t3tools/shared/mateFaces";
import type { Box } from "@t3tools/shared/design/model";
import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";

import { countWords } from "@t3tools/shared/listWords";
import { SquareIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";

import { worldBox } from "../canvas/geometry";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
} from "../designSession";
import type { DesignHand } from "../source";
import { whereWritten } from "./whereWritten";

/** How far the ring stands outside its screen, in the stage's pixels. */
const RING_ROOM = 1;

const tintOf = (hand: DesignHand) => readMateFace(hand.face)?.tint ?? "sky";

/** Who a hand is, in words: a subagent says whose. */
export function handWho(hand: DesignHand): string {
  if (hand.by === "subagent" && hand.of !== null) return `${hand.of}'s subagent ${hand.name}`;
  return hand.name;
}

export const HandMarks = memo(function HandMarks({
  onStop,
}: {
  /** Stops a hand's turn, its subagents with it; what it wrote stays. Absent: no stop here. */
  readonly onStop?: ((hand: DesignHand) => void) | undefined;
}) {
  const hands = useDesignSession((s) => s.hands);
  const byScreen = useMemo(() => {
    const map = new Map<string, DesignHand[]>();
    for (const hand of hands) {
      if (!/\.html?$/iu.test(hand.screen) || hand.screen.includes("/")) continue;
      map.set(hand.screen, [...(map.get(hand.screen) ?? []), hand]);
    }
    return map;
  }, [hands]);
  return (
    <>
      {[...byScreen].flatMap(([screen, here]) => {
        const writing = here.filter((hand) => hand.writing);
        return writing.length === 0
          ? []
          : [<WritingRing hands={writing} key={screen} screen={screen} />];
      })}
      {[...byScreen].map(([screen, here]) => (
        <HandCursor hand={here[0]!} key={`cursor-${screen}`} screen={screen} />
      ))}
      <DrawingNow hands={hands} onStop={onStop} />
    </>
  );
});

function WritingRing({
  screen,
  hands,
}: {
  readonly screen: string;
  readonly hands: ReadonlyArray<DesignHand>;
}) {
  const box = useScreenBox(screen);
  if (!box) return null;
  const first = hands[0]!;
  const copy = hands.every((hand) => hand.copy);
  const style: CSSProperties = {
    ...worldBox(box),
    // The tint of whoever writes: a person's eye finds its own Mate's screen by colour.
    outline: `2px ${copy ? "dashed" : "solid"} var(--zerops-mate-tint-${tintOf(first)})`,
    outlineOffset: RING_ROOM,
  };
  return (
    <div className="pointer-events-none absolute top-0 left-0" style={style}>
      {/* The dashed ring alone cannot say which copy: these words tell two alike screens apart. */}
      {copy ? (
        <div className="absolute top-full left-0 pt-3">
          <Text variant="meta">In another copy</Text>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Where a hand last wrote on its screen: its face and name at the bottom of the element the write
 * landed in, gliding there from where it wrote before.
 */
function HandCursor({ screen, hand }: { readonly screen: string; readonly hand: DesignHand }) {
  const store = useDesignSessionStore();
  const place = useScreenBox(screen);
  const [at, setAt] = useState<Box | null>(null);
  useEffect(() => {
    let before = store.getState().files.get(screen)?.text ?? null;
    let asked = 0;
    return store.subscribe((state) => {
      const text = state.files.get(screen)?.text ?? null;
      if (text === null || text === before) return;
      const tree = state.tree(screen);
      const node = tree === null ? null : whereWritten(before, text, tree);
      before = text;
      if (node === null) return;
      const token = ++asked;
      // The frame draws the new text first; its box is asked for after.
      setTimeout(() => {
        void state
          .frame(screen)
          ?.looks([node])
          .then((looks) => {
            const box = looks[0]?.box;
            if (token !== asked || !box) return;
            setAt(box);
          });
      }, 160);
    });
  }, [screen, store]);
  // Followed, the view keeps where it writes in sight, after any glide to its screen.
  const followed = useDesignSession((s) => s.following === hand.id);
  useEffect(() => {
    if (!followed || !at) return;
    const timer = setTimeout(() => keepInView(store, hand.id, screen, at), 460);
    return () => clearTimeout(timer);
  }, [at, followed, hand.id, screen, store]);
  if (!place) return null;
  const face = readMateFace(hand.face);
  // Until its first write lands it waits over the screen's far corner, where a name is looked for.
  const x = at ? place.x + at.x : place.x + place.width;
  const y = at ? place.y + at.y + at.height : place.y;
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 transition-[translate] duration-300 ease-out motion-reduce:transition-none"
      style={{
        translate: `calc(var(--vx) * 1px + ${x}px * var(--vz)) calc(var(--vy) * 1px + ${y}px * var(--vz))`,
      }}
    >
      <div
        className={`pointer-events-auto w-fit ${at ? "mt-1" : "-translate-x-full -translate-y-full pb-1"}`}
        data-canvas-chrome
      >
        <Toolbar aria-label={handWho(hand)}>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-pressed={followed}
                  data-pressed={followed || undefined}
                  onClick={() => store.getState().follow(followed ? null : hand.id)}
                  size="xs"
                  variant="ghost"
                />
              }
            >
              <MateFace shape={face?.shape} size={16} state="working" tint={face?.tint ?? "sky"} />
              {hand.name}
            </TooltipTrigger>
            <TooltipPopup>
              {followed ? `Stop following ${hand.name}` : `Follow ${hand.name}`}
            </TooltipPopup>
          </Tooltip>
        </Toolbar>
      </div>
    </div>
  );
}

/** While a hand is followed, the view glides calmly to keep where it writes in sight. */
function keepInView(store: DesignSessionStore, hand: string, screen: string, box: Box) {
  const state = store.getState();
  const place = state.places.get(screen);
  if (state.following !== hand || !place) return;
  const { view, viewport } = state;
  const y = view.y + (place.y + box.y + box.height) * view.zoom;
  const x = view.x + (place.x + box.x) * view.zoom;
  const width = viewport.width - state.insetRight;
  if (y > 80 && y < viewport.height - 120 && x > 0 && x < width) return;
  state.glideView({
    zoom: view.zoom,
    x: view.x,
    y: viewport.height * 0.6 - (place.y + box.y + box.height) * view.zoom,
  });
}

/**
 * Stops drawing: one turn at a time, or every one. A turn is a conversation's, the Mate's own or a
 * crewmate's: its subagents stop with it, so they stand under it rather than apart. What was
 * written stays.
 */
function StopMenu({
  hands,
  onStop,
}: {
  readonly hands: ReadonlyArray<DesignHand>;
  readonly onStop: (hand: DesignHand) => void;
}) {
  const turns = new Map<string, { lead: DesignHand; subagents: number }>();
  for (const hand of hands) {
    const turn = turns.get(hand.conversation);
    if (!turn)
      turns.set(hand.conversation, { lead: hand, subagents: hand.by === "subagent" ? 1 : 0 });
    else {
      if (turn.lead.by === "subagent" && hand.by !== "subagent") turn.lead = hand;
      if (hand.by === "subagent") turn.subagents += 1;
    }
  }
  const whose = (lead: DesignHand) => (lead.by === "subagent" ? (lead.of ?? lead.name) : lead.name);
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="Stop drawing" size="icon-sm" variant="ghost" />}>
        <SquareIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>What is drawn stays</MenuGroupLabel>
          {[...turns.values()].map(({ lead, subagents }) => (
            <MenuItem key={lead.conversation} onClick={() => onStop(lead)}>
              {subagents === 0
                ? `Stop ${whose(lead)}`
                : `Stop ${whose(lead)} and ${countWords(subagents, "subagent")}`}
            </MenuItem>
          ))}
          {turns.size > 1 ? (
            <MenuItem
              onClick={() => {
                for (const { lead } of turns.values()) onStop(lead);
              }}
            >
              Stop everyone
            </MenuItem>
          ) : null}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** Everyone drawing now, each a press that follows them. */
function DrawingNow({
  hands,
  onStop,
}: {
  readonly hands: ReadonlyArray<DesignHand>;
  readonly onStop: ((hand: DesignHand) => void) | undefined;
}) {
  const following = useDesignSession((s) => s.following);
  const follow = useDesignSession((s) => s.follow);
  const inset = useDesignSession((s) => s.insetRight);
  const titleOf = useDesignSession((s) => s.tree);
  // Which screens are out of view, as one word: a pan re-renders this only when one comes or goes.
  const away = useDesignSession((s) => {
    const { view, viewport } = s;
    const out: string[] = [];
    for (const hand of s.hands) {
      const box = screenBox(s, hand.screen);
      if (!box) continue;
      const left = view.x + box.x * view.zoom;
      const top = view.y + box.y * view.zoom;
      const seen =
        left < viewport.width - s.insetRight &&
        left + box.width * view.zoom > s.insetLeft &&
        top < viewport.height &&
        top + box.height * view.zoom > 0;
      if (!seen && !out.includes(hand.screen)) out.push(hand.screen);
    }
    return out.join("\n");
  });
  // One face per who, at the first screen they write that is out of view.
  const people = useMemo(() => {
    const screens = new Set(away === "" ? [] : away.split("\n"));
    const seen = new Map<string, DesignHand>();
    for (const hand of hands) {
      if (!screens.has(hand.screen)) continue;
      const key = `${hand.by}\u0000${hand.of ?? ""}\u0000${hand.name}`;
      if (!seen.has(key)) seen.set(key, hand);
    }
    return [...seen.values()];
  }, [hands, away]);
  if (people.length === 0) return null;
  return (
    <div
      className="pointer-events-auto absolute top-3"
      data-canvas-chrome
      style={{ right: 12 + inset }}
    >
      <Toolbar aria-label="Drawing out of view" size="stage">
        {people.map((hand) => {
          const face = readMateFace(hand.face);
          const on = following === hand.id;
          const where = titleOf(hand.screen)?.head.title ?? hand.screen;
          return (
            <Tooltip key={hand.id}>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={on ? `Stop following ${hand.name}` : `Follow ${hand.name}`}
                    aria-pressed={on}
                    data-pressed={on || undefined}
                    onClick={() => follow(on ? null : hand.id)}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <MateFace
                  shape={face?.shape}
                  size={20}
                  state="working"
                  tint={face?.tint ?? "sky"}
                />
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                {handWho(hand)} · {where}
              </TooltipPopup>
            </Tooltip>
          );
        })}
        {onStop ? <StopMenu hands={hands} onStop={onStop} /> : null}
      </Toolbar>
    </div>
  );
}
