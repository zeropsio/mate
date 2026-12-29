/**
 * Who of this Mate draws in each of the project's designs now, told to the design's room through
 * HQ (`DesignLink.hands`, mate-hq `spec/mate-link.md` "Design changes", `design-hands`): its
 * conversations' writers, read as the Mate's own canvas reads them (`designWriters`), with no
 * word of a conversation: whose each is, its page, and the kind of call it runs. Read only while a link tells hands, a conversation again only when its
 * record moved, at most once a tick; nothing is kept but what was told last.
 *
 * @module zerops/design/designHandsTold
 */
import {
  callWords,
  designFoldersNamed,
  designWriters,
} from "@t3tools/client-runtime/zerops/designHands";
import { ConversationId, type Item } from "@t3tools/contracts";
import { DESIGNS_FOLDER, PROJECT_HOME } from "@t3tools/shared/design/format";
import { handsToTell, type HandToTell, type ToldHand } from "@t3tools/shared/design/toldHands";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { extractChangedFiles } from "@t3tools/client-runtime/work-log/activity-normalization";
import type { DesignLink } from "./designLink.ts";
import type { WritingPages } from "./Designs.ts";

/** Conversations whose records moved are read again at most once in this long. */
const READ_TICK = Duration.millis(50);

/** The project's designs a conversation's items name, by their names: `checkout`. */
export function designsNamedIn(items: ReadonlyArray<Item>): ReadonlySet<string> {
  const names = new Set<string>();
  const add = (folders: ReadonlyArray<string>) => {
    for (const folder of folders) names.add(folder.slice(`${DESIGNS_FOLDER}/`.length));
  };
  for (const item of items) {
    if (item.kind === "call") {
      add(extractChangedFiles({ data: item.shows ?? null }).flatMap(designFoldersNamed));
      add(designFoldersNamed(callWords(item)));
    } else if (item.kind === "person") {
      const design = /^Design: (.+)$/mu.exec(item.text)?.[1];
      if (design !== undefined) add(designFoldersNamed(`${design.trim()}/`));
    }
  }
  return names;
}

/** One conversation's hands, by design, as it stood when last read. */
type HandsByDesign = ReadonlyMap<string, ReadonlyArray<HandToTell>>;

/**
 * A conversation's writers in each design it names, as hands to tell: in a design its calls write
 * in now (`writing`, from the first letters of a file's name), its turn's own writer stands on the
 * page written, writing, before any call names it, as the Mate's own canvas shows it.
 */
export function conversationHands(input: {
  readonly conversationId: string;
  readonly row: Parameters<typeof designWriters>[0]["row"];
  readonly items: ReadonlyArray<Item>;
  /** The crewmate whose conversation it is, by name; null for the Mate's own. */
  readonly crewmate: string | null;
  readonly root: string | null;
  /** The designs its calls write in now, each with the file written last (`WritingPages`). */
  readonly writing?: ReadonlyMap<string, string>;
}): HandsByDesign {
  const byDesign = new Map<string, ReadonlyArray<HandToTell>>();
  const writing = input.writing ?? new Map<string, string>();
  for (const design of new Set([...designsNamedIn(input.items), ...writing.keys()])) {
    const path = `${PROJECT_HOME}/${DESIGNS_FOLDER}/${design}`;
    const written = writing.get(design);
    const writers = designWriters({
      row: input.row,
      items: input.items,
      path,
      root: input.root,
      writesNow: written !== undefined,
    });
    if (writers.length === 0) continue;
    // A page's file, not the design's folder or a part, is where the hand stands.
    const page = written !== undefined && /^[^/]+\.html?$/iu.test(written) ? written : null;
    byDesign.set(
      design,
      writers.map(({ writer, helper, moved, screen, looking, writing, waiting, copy, step }) => ({
        moved,
        hand: {
          id: `${input.conversationId}:${writer}`,
          screen: writer === "" && page !== null ? page : screen,
          looking: writer === "" && page !== null ? false : looking,
          writing,
          waiting,
          copy,
          ...(step === undefined ? {} : { step }),
          helper: helper !== null,
          crewmate: input.crewmate,
        } satisfies ToldHand,
      })),
    );
  }
  return byDesign;
}

/** What of the Mate's conversations its hands are read from; the wiring reads it of the engine. */
export interface DrawingReads {
  /** The conversation whose record moved, each time it does. */
  readonly changes: Stream.Stream<ConversationId>;
  /** Every conversation the Mate holds. */
  readonly conversations: Effect.Effect<ReadonlyArray<ConversationId>>;
  /**
   * A conversation at work: its row, the items of its runs at work and the crewmate whose it is
   * (null for the Mate's own); none when nothing of it works or it cannot be read now.
   */
  readonly drawing: (id: ConversationId) => Effect.Effect<
    | {
        readonly row: Parameters<typeof designWriters>[0]["row"];
        readonly items: ReadonlyArray<Item>;
        readonly crewmate: string | null;
      }
    | undefined
  >;
}

/**
 * Tells the link each design's hands while it tells hands: every conversation once it starts,
 * then those whose records moved. Runs until its scope ends.
 */
export const tellDesignHands = (input: {
  readonly engine: DrawingReads;
  readonly link: Pick<DesignLink["Service"], "telling" | "hands">;
  readonly root: string | null;
  /** What each conversation's calls write now (`Designs.writingPages`); none: calls alone say. */
  readonly writing?: Stream.Stream<WritingPages>;
}) =>
  Effect.gen(function* () {
    const { engine, link, root } = input;
    const moved = yield* Queue.unbounded<ConversationId>();
    /** Each conversation's hands as last read; the sets told of each design. */
    const read = new Map<ConversationId, HandsByDesign>();
    const told = new Map<string, ReadonlyArray<ToldHand>>();
    let telling = false;
    /** What each conversation's calls write now, as last said. */
    let writing: WritingPages = new Map();
    if (input.writing !== undefined)
      yield* input.writing.pipe(
        Stream.runForEach((now) => {
          const before = writing;
          writing = now;
          // Those whose writing moved are read again: a hand from the first letters of a file.
          const ids = [...new Set([...before.keys(), ...now.keys()])].filter(
            (id) => before.get(id) !== now.get(id),
          );
          return telling
            ? Queue.offerAll(
                moved,
                ids.map((id) => ConversationId.make(id)),
              )
            : Effect.void;
        }),
        Effect.forkScoped,
      );
    yield* engine.changes.pipe(
      Stream.runForEach((id) => (telling ? Queue.offer(moved, id) : Effect.void)),
      Effect.forkScoped,
    );
    yield* link.telling.pipe(
      Stream.runForEach((now) =>
        Effect.gen(function* () {
          telling = now;
          if (!now) {
            // Nobody hears them now: what was told goes, so the next link hears only what is so.
            read.clear();
            for (const design of told.keys()) yield* link.hands(design, []);
            told.clear();
            return;
          }
          // A new link holds nothing of this Mate's: every conversation is read again.
          yield* Queue.offerAll(moved, yield* engine.conversations);
        }),
      ),
      Effect.forkScoped,
    );
    const readOne = (id: ConversationId) =>
      Effect.gen(function* () {
        const drawing = yield* engine.drawing(id);
        if (drawing === undefined) return read.delete(id);
        const written = writing.get(id);
        read.set(
          id,
          conversationHands({
            conversationId: id,
            ...drawing,
            root,
            ...(written === undefined ? {} : { writing: written }),
          }),
        );
      });
    for (;;) {
      const first = yield* Queue.take(moved);
      const ids = new Set([first, ...(yield* Queue.clear(moved))]);
      for (const id of ids) yield* readOne(id);
      const now = new Map<string, Array<HandToTell>>();
      for (const byDesign of read.values())
        for (const [design, hands] of byDesign)
          now.set(design, [...(now.get(design) ?? []), ...hands]);
      for (const design of new Set([...told.keys(), ...now.keys()])) {
        const before = told.get(design) ?? [];
        const hands = handsToTell(now.get(design) ?? [], new Set(before.map((hand) => hand.id)));
        if (hands.length === 0) told.delete(design);
        else told.set(design, hands);
        yield* link.hands(design, hands);
      }
      yield* Effect.sleep(READ_TICK);
    }
  });
