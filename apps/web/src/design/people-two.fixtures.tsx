/**
 * Two people on one design, each through their own Mate: Ada (her Mate Juno) on the left, Mira
 * (her Mate Opal) on the right, met in the test page's room loop. Each Mate keeps its own copy of
 * the files; a change one of them writes reaches the other's Mate late, sometimes twice and out of
 * order, as the project's fast path may bring it: that Mate keeps the newest of each file and
 * passes over the rest, so its canvas follows. In `typing` Mira is typing in Home's headline when
 * Ada arrives at it; in `late` the fast path takes seconds, so both can write the same words
 * before either hears of the other.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import type { DesignRoom } from "~/components/zerops/designs/people/room";
import type { DesignSource } from "~/components/zerops/designs/source";
import { Text } from "~/components/ui/text";

import {
  DESIGN_FILES,
  DESIGN_PATH,
  memoryFiles,
  memoryWrite,
  noAssets,
  textOf,
} from "./canvas.fixtures";
import { loopRoom } from "./peopleRoom.fixtures";

export type TwoPeopleKind = "both" | "typing" | "late";

interface Side {
  readonly name: string;
  readonly mate: string;
  readonly props: DesignCanvasProps;
}

/** The fast path's lateness, in ms (in `late`, a slow one), and how often it brings a change twice. */
const LATE_MS = { usual: [120, 900], slow: [2500, 4000] } as const;
const TWICE = 0.3;

/** A repeatable chance, so every run of the page goes the same way. */
function chances(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

export function twoPeople(kind: TwoPeopleKind): { readonly sides: ReadonlyArray<Side> } {
  const room = loopRoom();
  const chance = chances(7);
  /** Every change any Mate wrote, by file: the newest a Mate holds wins over a late older one. */
  let written = 0;
  const sides: Array<{
    name: string;
    mate: string;
    files: ReadonlyMap<string, DesignText>;
    seen: Map<string, number>;
    session: DesignSessionStore | null;
    room: DesignRoom;
  }> = [
    { name: "Ada", mate: "Juno" },
    { name: "Mira", mate: "Opal" },
  ].map(({ name, mate }) => ({
    name,
    mate,
    files: memoryFiles(DESIGN_FILES),
    seen: new Map(),
    session: null,
    room: room.join({ id: name.toLowerCase(), name, picture: null }),
  }));
  const sourceOf = (index: number): DesignSource => {
    const side = sides[index]!;
    return {
      path: DESIGN_PATH,
      state: "live",
      files: side.files,
      assets: noAssets,
      mayEdit: true,
      write: writers[index]!,
      putAsset: async (file) => `assets/${file.name}`,
      hands: [],
    };
  };
  /** The other Mate takes a change in: late, maybe twice, the newest of each file kept. */
  const carry = (to: number, file: string, text: string | null, order: number) => {
    const deliveries = chance() < TWICE ? 2 : 1;
    for (let one = 0; one < deliveries; one += 1) {
      const [least, most] = kind === "late" ? LATE_MS.slow : LATE_MS.usual;
      const late = least + chance() * (most - least);
      setTimeout(() => {
        const side = sides[to]!;
        if ((side.seen.get(file) ?? 0) >= order) return;
        side.seen.set(file, order);
        const next = new Map(side.files);
        if (text === null) next.delete(file);
        else next.set(file, { ...textOf(file, text), by: "project" });
        side.files = next;
        side.session?.getState().sync(sourceOf(to));
      }, late);
    }
  };
  const writers = sides.map((_, index) =>
    memoryWrite(
      () => sides[index]!.files,
      (next) => {
        const side = sides[index]!;
        const before = side.files;
        side.files = next;
        side.session?.getState().sync(sourceOf(index));
        for (const [file, text] of next) {
          if (before.get(file)?.text === text.text) continue;
          written += 1;
          side.seen.set(file, written);
          carry(1 - index, file, text.text, written);
        }
        for (const file of before.keys()) {
          if (next.has(file)) continue;
          written += 1;
          carry(1 - index, file, null, written);
        }
      },
    ),
  );
  return {
    sides: sides.map((side, index) => ({
      name: side.name,
      mate: side.mate,
      props: {
        source: sourceOf(index),
        mate: side.mate,
        person: side.name,
        room: side.room,
        onSession: (store) => {
          if (side.session === store) return;
          side.session = store;
          // Mira is in Home's headline, typing, when Ada comes to it.
          if (kind === "typing" && index === 1) {
            const unsubscribe = store.subscribe((state) => {
              if (!state.screens.every((s) => state.heights.has(s))) return;
              unsubscribe();
              setTimeout(() => {
                const heading = [...(state.tree("home.html")?.nodes.values() ?? [])].find(
                  (node) => node.tag === "h1",
                );
                if (!heading) return;
                store
                  .getState()
                  .select({ kind: "nodes", screen: "home.html", nodes: [heading.id] });
                store.getState().fitSelection();
                store.getState().setEditingText({ screen: "home.html", node: heading.id });
              }, 400);
            });
          }
        },
      },
    })),
  };
}

/** The two canvases side by side, each under its person's name. */
export function TwoPeople({ sides }: { readonly sides: ReadonlyArray<Side> }) {
  return (
    <div className="grid size-full grid-cols-2 gap-px bg-border">
      {sides.map((side) => (
        <div className="flex min-h-0 min-w-0 flex-col bg-background" key={side.name}>
          <div className="px-3 py-2">
            <Text variant="meta">
              {side.name}, through {side.mate}
            </Text>
          </div>
          <div className="flex min-h-0 flex-1">
            <DesignCanvas {...side.props} />
          </div>
        </div>
      ))}
    </div>
  );
}
