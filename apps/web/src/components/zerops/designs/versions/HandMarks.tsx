/**
 * Who is drawing, on the canvas: a ring in its tint around each screen being written, outside the
 * screen so nothing of it is covered, with one quiet line under it; and in the canvas's corner the
 * faces of everyone drawing now, wherever their screens stand, each a press that follows it. The
 * screen's own title row carries the faces at the screen (`CanvasOverlay`).
 */
import { readMateFace } from "@t3tools/shared/mateFaces";
import type { Box } from "@t3tools/shared/design/model";
import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";

import { worldBox } from "../canvas/CanvasOverlay";
import {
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

export const HandMarks = memo(function HandMarks() {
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
      {[...byScreen].map(([screen, here]) => (
        <WritingRing hands={here} key={screen} screen={screen} />
      ))}
      {[...byScreen].map(([screen, here]) => (
        <HandCursor hand={here[0]!} key={`cursor-${screen}`} screen={screen} />
      ))}
      <DrawingNow hands={hands} />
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
      <div className="absolute top-full left-0 pt-3">
        <Text variant="meta">{copy ? "Being written in another copy" : "Being written"}</Text>
      </div>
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
  if (!place || !at) return null;
  const face = readMateFace(hand.face);
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 transition-[translate] duration-300 ease-out motion-reduce:transition-none"
      style={{
        translate: `calc(var(--vx) * 1px + ${place.x + at.x}px * var(--vz)) calc(var(--vy) * 1px + ${place.y + at.y + at.height}px * var(--vz))`,
      }}
    >
      <span className="mt-1 flex items-center gap-1 rounded-full bg-popover py-0.5 ps-0.5 pe-2 shadow-xs">
        <MateFace shape={face?.shape} size={16} state="working" tint={face?.tint ?? "sky"} />
        <Text variant="meta">{hand.name}</Text>
      </span>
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

/** Everyone drawing now, each a press that follows them. */
function DrawingNow({ hands }: { readonly hands: ReadonlyArray<DesignHand> }) {
  const following = useDesignSession((s) => s.following);
  const follow = useDesignSession((s) => s.follow);
  const inset = useDesignSession((s) => s.insetRight);
  const titleOf = useDesignSession((s) => s.tree);
  // One face per who, at the first screen they write.
  const people = useMemo(() => {
    const seen = new Map<string, DesignHand>();
    for (const hand of hands) {
      const key = `${hand.by}\u0000${hand.of ?? ""}\u0000${hand.name}`;
      if (!seen.has(key)) seen.set(key, hand);
    }
    return [...seen.values()];
  }, [hands]);
  if (people.length === 0) return null;
  return (
    <div
      className="pointer-events-auto absolute top-3"
      data-canvas-chrome
      style={{ right: 12 + inset }}
    >
      <Toolbar aria-label="Drawing now">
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
      </Toolbar>
    </div>
  );
}
