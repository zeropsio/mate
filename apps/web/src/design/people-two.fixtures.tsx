/**
 * Two people on one design, each through their own Mate: Ada (her Mate Juno) on the left, Mira
 * (her Mate Hearth) on the right, met in the test page's room loop. Each Mate keeps its own copy of
 * the files; what one saves reaches the project late, which keeps what it held where both changed
 * a screen since their shared save (and says so), and sends what it holds to both Mates, late,
 * sometimes twice and out of order. In `typing` Mira is typing in Home's headline when
 * Ada arrives at it; in `late` the fast path takes seconds, so both can write the same words
 * before either hears of the other. In `seats` Ana draws through two Mates of hers, Juno and Mira,
 * beside Ben through his: three canvases, three seats.
 */
import type { DesignText } from "@t3tools/shared/design/model";

import type { DesignCanvasProps } from "~/components/zerops/designs/canvas/DesignCanvas";
import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import type { DesignRoom } from "~/zerops/designs/designRoom";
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

export type TwoPeopleKind = "both" | "typing" | "late" | "seats" | "crowd";

interface Side {
  /** In the room without a canvas here. */
  readonly away: boolean;
  readonly key: string;
  readonly name: string;
  readonly mate: string;
  readonly props: DesignCanvasProps;
}

/** Who sits where: in `seats` Ana is at two Mates of hers, and Ben at his. */
const SEATS = {
  two: [
    { name: "Ada", mate: "Juno", tint: "sky", shape: "squircle" },
    { name: "Mira", mate: "Hearth", tint: "rose", shape: "gem" },
  ],
  seats: [
    { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle" },
    { name: "Ana", mate: "Mira", tint: "amber", shape: "clover" },
    { name: "Ben", mate: "Hearth", tint: "rose", shape: "gem" },
  ],
  // Two canvases; the others are in the room without one: four faces beside each, "+2" past three.
  crowd: [
    { name: "Ana", mate: "Juno", tint: "sky", shape: "squircle" },
    { name: "Ben", mate: "Hearth", tint: "rose", shape: "gem" },
    { name: "Mira", mate: "Fernwood", tint: "olive", shape: "hexagon", away: true },
    { name: "Mira", mate: "Hearth", tint: "rose", shape: "gem", away: true },
    { name: "Ben", mate: "Juno", tint: "sky", shape: "squircle", away: true },
  ],
} as const;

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
    away: boolean;
    key: string;
    name: string;
    mate: string;
    files: ReadonlyMap<string, DesignText>;
    seen: Map<string, number>;
    clashes: NonNullable<DesignSource["clashes"]> | null;
    session: DesignSessionStore | null;
    room: DesignRoom;
  }> = (kind === "seats" ? SEATS.seats : kind === "crowd" ? SEATS.crowd : SEATS.two).map(
    ({ name, mate, tint, shape, ...seat }) => ({
      away: "away" in seat,
      key: `${name}-${mate}`,
      name,
      mate,
      files: memoryFiles(DESIGN_FILES),
      seen: new Map(),
      clashes: null,
      session: null,
      room: room.join({
        personId: name.toLowerCase(),
        called: name,
        picture: null,
        mate: { id: mate.toLowerCase(), name: mate, tint, shape },
      }),
    }),
  );
  const others = (index: number) => sides.flatMap((_, other) => (other === index ? [] : [other]));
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
      clashes: side.clashes,
    };
  };
  /**
   * The project: what git holds of the design, and who saved each file last. A Mate's save reaches
   * it late; where the file moved on since the save's base it keeps what it held, and the Mate that
   * saved tells its viewer so. What it holds reaches each Mate late, maybe twice, an older one than
   * the Mate took passed by.
   */
  const project = new Map<string, { text: string | null; by: number }>(
    Object.entries(DESIGN_FILES).map(([file, text]) => [file, { text, by: -1 }]),
  );
  const lateMs = () => {
    const [least, most] = kind === "late" ? LATE_MS.slow : LATE_MS.usual;
    return least + chance() * (most - least);
  };
  type Clashes = Omit<NonNullable<DesignSource["clashes"]>, "seq">;
  const deliver = (
    to: number,
    file: string,
    text: string | null,
    order: number,
    who: string,
    clashes: Clashes | null,
  ) => {
    const deliveries = chance() < TWICE ? 2 : 1;
    for (let one = 0; one < deliveries; one += 1) {
      setTimeout(() => {
        const side = sides[to]!;
        if ((side.seen.get(file) ?? 0) >= order) return;
        side.seen.set(file, order);
        // A clash comes with the change it is about, as the server tells it.
        if (clashes) side.clashes = { seq: (side.clashes?.seq ?? 0) + 1, ...clashes };
        if ((side.files.get(file)?.text ?? null) === text) {
          if (clashes) side.session?.getState().sync(sourceOf(to));
          return;
        }
        const next = new Map(side.files);
        if (text === null) next.delete(file);
        else
          next.set(file, {
            ...textOf(file, text),
            by: "project",
            who: [{ kind: "person", id: who.toLowerCase(), name: who }],
          });
        side.files = next;
        side.session?.getState().sync(sourceOf(to));
      }, lateMs());
    }
  };
  const save = (from: number, file: string, base: string | null, text: string | null) =>
    setTimeout(() => {
      const held = project.get(file) ?? { text: null, by: -1 };
      let taken = text;
      let clashes: Clashes | null = null;
      let who = sides[from]!;
      if (
        held.text !== base &&
        held.text !== text &&
        held.text !== null &&
        text !== null &&
        base !== null
      ) {
        // Both changed the screen since the save they shared: what the project held stands (the
        // Mate's server joins the two part by part; this loop keeps the screen whole).
        taken = held.text;
        const person = ({ name }: { readonly name: string }) => ({
          kind: "person" as const,
          id: name.toLowerCase(),
          name,
        });
        who = sides[held.by] ?? sides[others(from)[0]!]!;
        clashes = {
          list: [{ file, of: "all", label: "", who: [person(who)], lost: [person(sides[from]!)] }],
          asides: [{ file, theirs: held.text, mine: text }],
        };
      }
      project.set(file, { text: taken, by: sides.indexOf(who) });
      written += 1;
      // The Mate that saved has it already, unless the merge made something of it.
      for (const to of sides.keys()) {
        if (to === from && taken === text && clashes === null) sides[to]!.seen.set(file, written);
        else deliver(to, file, taken, written, who.name, to === from ? clashes : null);
      }
    }, lateMs());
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
          save(index, file, before.get(file)?.text ?? null, text.text);
        }
        for (const file of before.keys()) {
          if (!next.has(file)) save(index, file, before.get(file)?.text ?? null, null);
        }
      },
    ),
  );
  return {
    sides: sides.map((side, index) => ({
      away: side.away,
      key: side.key,
      name: side.name,
      mate: side.mate,
      props: {
        source: sourceOf(index),
        mate: side.mate,
        person: side.name,
        personId: side.name.toLowerCase(),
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
export function TwoPeople({ sides: all }: { readonly sides: ReadonlyArray<Side> }) {
  const sides = all.filter((side) => !side.away);
  return (
    <div
      className="grid size-full gap-px bg-border"
      style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }}
    >
      {sides.map((side) => (
        <div className="flex min-h-0 min-w-0 flex-col bg-background" key={side.key}>
          <div className="px-3 py-2">
            <Text variant="meta">
              {side.name}, through {side.mate}
            </Text>
          </div>
          <div className="flex min-h-0 flex-1">
            <DesignCanvas {...side.props} hand={canvasHand} />
          </div>
        </div>
      ))}
    </div>
  );
}
