import type { CrewFiles } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AtomRegistry } from "effect/reactivity";
import { settle } from "./__fixtures__/zeropsWire.ts";
import { makeMateFeeds, type MateFeedEvent } from "./adapters/mateFeeds.ts";
import type { MateFeedKey } from "./families/mateFeeds.ts";
import { crewFeedAtom, mateFeedReadsAtom, readMateFeed } from "./mateFeedReads.ts";
import { crewSnapshotFixture } from "../zerops/crew/testing/fixtures.ts";
import { makeAccountStore } from "./store.ts";
import type { StreamFault } from "./streamMachine.ts";

const crewFiles: MateFeedKey<"mateCrewFiles"> = {
  family: "mateCrewFiles",
  environmentId: "mate",
  input: { crewId: "crew5" },
};
const home = (brief: string): CrewFiles => ({
  crewId: "crew5",
  files: [{ path: "brief.md", content: brief }],
});

/** A Mate whose files read answers `answer` each time it is asked. */
const mateAnswering = () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const mate: { answer: CrewFiles | StreamFault } = { answer: home("") };
  const feeds = makeMateFeeds({
    store,
    wire: {
      open: () =>
        Stream.concat(
          Stream.make<readonly MateFeedEvent[]>({ kind: "session" }),
          "outcome" in mate.answer
            ? Stream.fail(mate.answer)
            : Stream.make<readonly MateFeedEvent[]>({ kind: "value", value: mate.answer }),
        ),
    },
  });
  registry.set(mateFeedReadsAtom, { data: store.data, ...feeds });
  return { registry, mate };
};

/** One press's read, as far as it got once the Mate answered. */
const press = (registry: AtomRegistry.AtomRegistry) =>
  Effect.gen(function* () {
    const read = yield* Effect.forkChild(readMateFeed(registry, crewFiles));
    yield* settle;
    const answered = read.pollUnsafe();
    if (answered === undefined) {
      yield* Fiber.interrupt(read);
      return "unanswered";
    }
    return Exit.isSuccess(answered) ? answered.value : "failed";
  });

// witness: packages/client-runtime/src/data/mateFeedReads.ts |       host.retry(key); →       host.revalidate(key);
it.effect(
  "ST-PRESSREAD: A press that reads a Mate's crew home asks the Mate again, so a refusal the Mate gave an earlier press is never this press's answer; breaks: after one refused read (a socket closing at a Mate's reload), every later Start of a crew run fails at once without asking, the crew's brief is never saved, and the press says the Mate went away",
  () =>
    Effect.gen(function* () {
      const { registry, mate } = mateAnswering();
      mate.answer = home("Add a Credits section.");
      expect(yield* press(registry)).toEqual(home("Add a Credits section."));

      mate.answer = { outcome: "authoritative-denial", message: "Missing required scope." };
      expect(yield* press(registry)).toBe("failed");

      mate.answer = home("Add a second credits line.");
      expect([yield* press(registry), yield* press(registry)]).toEqual([
        home("Add a second credits line."),
        home("Add a second credits line."),
      ]);
    }),
);

// witness: packages/client-runtime/src/data/mateFeedReads.ts |               (read.freshness.kind === "settled" || read.freshness.kind === "live") →               read.freshness.kind === "settled"
it.effect(
  "ST-PRESSLIVE: A press that reads a Mate's crew feed answers with the crew as the feed has it now; breaks: when HQ refuses a Board task's take, the crew never lets go of the task, because the read of its run waits for ever, and the take never settles",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const crew = crewSnapshotFixture({ crewId: "crew5", seq: 7 });
      const feeds = makeMateFeeds({
        store,
        wire: {
          open: () =>
            Stream.concat(
              Stream.make<readonly MateFeedEvent[]>(
                { kind: "session" },
                { kind: "value", value: crew },
              ),
              Stream.never,
            ),
        },
      });
      registry.set(mateFeedReadsAtom, { data: store.data, ...feeds });
      const read = yield* Effect.forkChild(
        readMateFeed(registry, {
          family: "mateCrew",
          environmentId: "mate",
          input: { crewId: "crew5" },
        }),
      );
      yield* settle;
      const answered = read.pollUnsafe();
      if (answered === undefined) yield* Fiber.interrupt(read);
      expect(
        answered !== undefined && Exit.isSuccess(answered) ? answered.value : "unanswered",
      ).toEqual(crew);
    }),
);

// witness: packages/client-runtime/src/data/projections/mateFeeds.ts |             : linkAsks || (stream.fault === null && ASKING.has(stream.phase)) →             : stream.fault === null && ASKING.has(stream.phase)
it.effect(
  "ST-PRESSAFTERTAB: A press that reads a crew's home after the Crew tab read it and let it go asks the Mate and answers with what it got; breaks: after a crew is edited in the Crew tab, every Start of a crew run fails at once without asking, saying the Mate went away, until a reload",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      let opens = 0;
      const feeds = makeMateFeeds({
        store,
        wire: {
          // As the real wire (its session, its request): the Mate answers a turn later.
          open: () => {
            opens += 1;
            return Stream.unwrap(
              Effect.as(
                Effect.yieldNow,
                Stream.make<readonly MateFeedEvent[]>(
                  { kind: "session" },
                  { kind: "value", value: home(`v${String(opens)}`) },
                ),
              ),
            );
          },
        },
      });
      registry.set(mateFeedReadsAtom, { data: store.data, ...feeds });
      // The Crew tab reads the files, its write and its Apply read them again, and it closes.
      const tab = feeds.hold(crewFiles);
      yield* settle;
      feeds.revalidate(crewFiles);
      yield* settle;
      tab();
      yield* settle;
      expect([yield* press(registry), yield* press(registry)]).toEqual([home("v3"), home("v4")]);
    }),
);

/** A Mate of two crews that shows `shown`: each crew feed opened, by its input, and its frames. */
const mateOfTwoCrews = (shown: string) => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const opened: Array<string> = [];
  const feeds = makeMateFeeds({
    store,
    wire: {
      open: (key) => {
        const crewId = typeof key.input?.crewId === "string" ? key.input.crewId : shown;
        opened.push(JSON.stringify(key.input));
        return Stream.concat(
          Stream.make<readonly MateFeedEvent[]>(
            { kind: "session" },
            {
              kind: "value",
              value: crewSnapshotFixture({ crewId, crews: ["main", "crew2"], seq: 3 }),
            },
          ),
          Stream.never,
        );
      },
    },
  });
  registry.set(mateFeedReadsAtom, { data: store.data, ...feeds });
  return { registry, opened };
};

// witness: packages/client-runtime/src/data/mateFeedReads.ts |           if (shown.state !== "known" || shown.value.crewId === crewId) return shown; →           if (shown.state !== "known") return shown;
it.effect(
  "ST-ONECREWFEED: The app bar's shown crew and a run card naming that same crew read one subscription of it, and a card naming another crew opens that crew's own; breaks: every frame of the crew the person looks at arrives twice, once per subscription",
  () =>
    Effect.gen(function* () {
      const read = (shown: string, named: string) =>
        Effect.gen(function* () {
          const { registry, opened } = mateOfTwoCrews(shown);
          const bar = registry.mount(crewFeedAtom("mate")(""));
          const card = registry.mount(crewFeedAtom("mate")(named));
          yield* settle;
          const seen = registry.get(crewFeedAtom("mate")(named));
          bar();
          card();
          return [opened, seen.state === "known" ? seen.value.crewId : seen.state];
        });
      expect([yield* read("main", "main"), yield* read("main", "crew2")]).toEqual([
        [["{}"], "main"],
        [["{}", '{"crewId":"crew2"}'], "crew2"],
      ]);
    }),
);

/** A Mate whose crew feeds say what a case tells them, each on the wire it last opened. */
const mateTelling = () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const wires = new Map<string, Queue.Queue<MateFeedEvent>>();
  const feeds = makeMateFeeds({
    store,
    wire: {
      open: (key) =>
        Stream.unwrap(
          Effect.map(Queue.unbounded<MateFeedEvent>(), (wire) => {
            wires.set(typeof key.input?.crewId === "string" ? key.input.crewId : "", wire);
            return Stream.concat(
              Stream.make<readonly MateFeedEvent[]>({ kind: "session" }),
              Stream.fromQueue(wire),
            );
          }),
        ),
    },
  });
  registry.set(mateFeedReadsAtom, { data: store.data, ...feeds });
  const tell = (feed: string, crewId: string, seq: number) =>
    Effect.gen(function* () {
      const value = crewSnapshotFixture({ crewId, crews: ["main", "crew2"], seq });
      yield* Queue.offer(wires.get(feed)!, { kind: "value", value });
      yield* settle;
    });
  return { registry, tell };
};

// witness: packages/client-runtime/src/data/mateFeedReads.ts |           return own.state !== "known" || isNewerCrewFrame(crewFrameMark(own.value), before.value) →           return own.state !== "known"
it.effect(
  "ST-CREWNEVERBACK: A reader of a named crew keeps that crew's newest frame when the Mate's shown feed moves on to another crew, through the crew's own feed opening again, and takes its own feed once that says something as new; breaks: a crew that just finished is drawn as it stood in its first seconds, its copies being made, for as long as its feed takes to answer",
  () =>
    Effect.gen(function* () {
      const { registry, tell } = mateTelling();
      const card = registry.mount(crewFeedAtom("mate")("crew2"));
      yield* settle;
      const seen = () => {
        const read = registry.get(crewFeedAtom("mate")("crew2"));
        return read.state === "known" ? read.value.seq : read.state;
      };
      const steps: Array<number | string> = [];
      const step = (told: Effect.Effect<void>) =>
        Effect.andThen(
          told,
          Effect.sync(() => steps.push(seen())),
        );
      // The Mate shows another crew: this one's own feed says its first seconds.
      yield* tell("", "main", 1);
      yield* step(tell("crew2", "crew2", 1));
      // It is at work, so the shown feed is its; then it is done, and the shown feed moves on.
      yield* step(tell("", "crew2", 9));
      yield* step(tell("", "main", 2));
      yield* step(tell("crew2", "crew2", 10));
      card();
      expect(steps).toEqual([1, 9, 9, 10]);
    }),
);
