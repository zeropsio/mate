import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";

import { type GoAheadGiven, type HandsHeard, makeGoAheads } from "./goAheads.ts";
import { otherOpen } from "./turnsAsked.ts";
import { goAheadVerb } from "./goAheadVerb.ts";
import type { HandsAsked } from "./wire.ts";

/** Go-aheads for one Mac, with what it was told and what it answers. */
const made = Effect.gen(function* () {
  const told: HandsAsked[] = [];
  const mac: { answers: HandsHeard } = { answers: { held: true, quietMs: 0 } };
  yield* TestClock.adjust("1 hour");
  const goAheads = yield* makeGoAheads({
    tell: (_computer, asked) =>
      Effect.sync(() => {
        told.push(asked);
        if (mac.answers === "away") return "away" as const;
        return asked.seconds === 0 ? { held: false } : mac.answers;
      }),
    changed: Effect.void,
  });
  yield* TestClock.adjust("1 minute");
  const now = () => TestClock.testClockWith((clock) => clock.currentTimeMillis);
  const inChat = { conversation: "chat", run: "r1" };
  const say = (over: Partial<GoAheadGiven> = {}) =>
    Effect.flatMap(now(), (at) =>
      goAheads.give({ computer: "mac", at, said: "Go on now", in: inChat, ...over }),
    );
  return { goAheads, told, mac, say, now };
});
const run = <A, E>(body: Effect.Effect<A, E, Scope.Scope>) =>
  body.pipe(Effect.scoped, Effect.provide(TestClock.layer()));
describe("the person's word to click and type while they use their computer", () => {
  // witness: apps/server/src/zerops/computer/goAheads.ts | return yield* endHeard(() => true); → return true;
  it.effect(
    "YC-TAKENBACK: Taken back by a word it ends everywhere, and what they said before never brings it back; breaks: they say stop clicking and the Mate clicks on",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, now, say } = yield* made;
          const at = yield* now();
          yield* say();
          yield* TestClock.adjust("1 second");
          expect(yield* goAheads.endAll).toBe(true);
          expect(goAheads.shown("mac")).toBeUndefined();
          expect(yield* say({ at })).toEqual({ held: false });
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | if (heard !== "away") return; → return;
  it.effect(
    "YC-LOSTEND: An end the computer did not hear is said again until it has; breaks: they press End while the Wi-Fi drops for a second, and the Mate types on for a minute and a half",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, mac, say, told } = yield* made;
          yield* say();
          mac.answers = "away";
          yield* TestClock.adjust("1 second");
          expect(yield* goAheads.end("mac")).toBe(false);
          yield* TestClock.adjust("1 second");
          // Not over there yet, so the page does not say it is.
          expect(goAheads.shown("mac")).toBeDefined();
          mac.answers = { held: true };
          const before = told.length;
          yield* TestClock.adjust("5 seconds");
          expect(goAheads.shown("mac")).toBeUndefined();
          expect(told.slice(before).map(({ seconds }) => seconds)).toEqual([0]);
          yield* TestClock.adjust("5 minutes");
          expect(told.length).toBe(before + 1);
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | yield* drop((other) => other === one); → held.delete(one.id);
  it.effect(
    "YC-LOSTYES: A yes whose answer was lost counts as heard there, so it is taken back; breaks: the page shows nothing, and the Mate types under their hands for a minute and a half",
    () =>
      run(
        Effect.gen(function* () {
          const { mac, say, told } = yield* made;
          mac.answers = "away";
          expect(yield* say()).toBe("away");
          yield* TestClock.adjust("1 second");
          mac.answers = { held: true };
          yield* TestClock.adjust("5 seconds");
          expect(told.at(-1)).toMatchObject({ id: told[0]?.id, seconds: 0 });
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | held.run !== run, → false,
  it.effect(
    "YC-HOLDSWORK: Written, it holds for the turn it was written for and ends with it; breaks: one yes lets the Mate type under their hands for good, or an earlier turn's end takes the new one's",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, told, say } = yield* made;
          yield* say({ in: { conversation: "chat", run: "r2" } });
          yield* goAheads.workEnded("other", undefined);
          yield* goAheads.workEnded("chat", "r2");
          expect(goAheads.shown("mac")).toBeDefined();
          yield* goAheads.workEnded("chat", undefined);
          yield* TestClock.adjust("1 second");
          expect(goAheads.shown("mac")).toBeUndefined();
          yield* TestClock.adjust("2 minutes");
          expect(told.at(-1)?.seconds).toBe(0);
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | given.at <= Math.max(endedAll → given.at < Math.min(0, endedAll
  it.effect(
    "YC-ENDEDWORDS: What they said before they ended it, or before this Mate started, never brings it back; what they say after does; breaks: End on the page and the Mate hands on the same message again",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, now, say, told } = yield* made;
          const said = yield* now();
          yield* say();
          yield* TestClock.adjust("1 second");
          yield* goAheads.end("mac");
          const before = told.length;
          expect(yield* say({ at: said })).toEqual({ held: false });
          expect(yield* say({ computer: "other", at: 5 })).toEqual({ held: false });
          expect(told.length).toBe(before);
          yield* TestClock.adjust("1 second");
          yield* say();
          expect(goAheads.shown("mac")).toBeDefined();
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | if (heard === "away") continue; →
  it.effect(
    "YC-HANDSHEARD: The page shows it only while the computer holds it: a Mac that sleeps comes back to it, one the person stopped does not; breaks: the page says the Mate may type where it may not",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, mac, say } = yield* made;
          mac.answers = "too-old";
          expect(yield* say()).toBe("too-old");
          expect(goAheads.shown("mac")).toBeUndefined();
          mac.answers = { held: true };
          yield* say();
          mac.answers = "away";
          yield* TestClock.adjust("5 minutes");
          mac.answers = { held: true };
          yield* TestClock.adjust("1 minute");
          expect(goAheads.shown("mac")).toBeDefined();
          mac.answers = { held: false };
          yield* TestClock.adjust("31 seconds");
          expect(goAheads.shown("mac")).toBeUndefined();
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | id: before?.id ?? `${started}-${made}` → id: `${started}-${made}`
  it.effect(
    "YC-SAIDAGAIN: Said once more in a turn it goes on as the same yes, in its own conversation; breaks: the text it types is cut by the person's second yes, or the yes lets another conversation in",
    () =>
      run(
        Effect.gen(function* () {
          const { say, told } = yield* made;
          yield* say();
          yield* TestClock.adjust("1 second");
          yield* say();
          yield* TestClock.adjust("1 second");
          expect(new Set(told.map(({ id }) => id)).size).toBe(1);
          expect(told.every(({ seconds }) => seconds > 0)).toBe(true);
          expect(told[0]?.conversation).toBe("chat");
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | Effect.forkIn(scope), Effect.flatMap(Fiber.join) → Effect.flatMap(Effect.succeed)
  it.effect(
    "YC-LEFTEND: An end the page did not wait for is asked for until the computer heard it, and a yes it did not wait for can be ended; breaks: they press End and close the tab, and the Mate may type on while the page never says it is over",
    () =>
      run(
        Effect.gen(function* () {
          let holds = false;
          const goAheads = yield* makeGoAheads({
            tell: (_computer, { seconds }) =>
              Effect.sleep("2 seconds").pipe(
                Effect.andThen(Effect.sync(() => void (holds = seconds > 0))),
                Effect.as({ held: seconds > 0 }),
              ),
            changed: Effect.void,
          });
          const left = (press: Effect.Effect<unknown>) =>
            Effect.gen(function* () {
              const page = yield* Effect.forkChild(press);
              yield* TestClock.adjust("1 second");
              yield* Fiber.interrupt(page);
              yield* TestClock.adjust("1 second");
            });
          yield* TestClock.adjust("1 second");
          yield* left(goAheads.give({ computer: "mac", at: 1_000 }));
          expect([holds, goAheads.shown("mac")]).toEqual([true, {}]);
          yield* left(goAheads.end("mac"));
          expect([holds, goAheads.shown("mac")]).toEqual([false, undefined]);
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | yield* drop((other) => other === one); → { held.delete(one.id); yield* takeBack(one.given.computer, one.id).pipe(Effect.forkIn(scope)); }
  it.effect(
    "YC-LOSTAGAIN: A yes said again whose answer was lost is not over until the computer heard its end; breaks: they press End, the page says it is over, and the Mate types on for a minute and a half",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, mac, say } = yield* made;
          yield* say();
          yield* TestClock.adjust("1 second");
          mac.answers = "away";
          expect(yield* say()).toBe("away");
          yield* TestClock.adjust("1 second");
          expect(goAheads.shown("mac")).toBeDefined();
          expect(yield* goAheads.end("mac")).toBe(false);
          expect(yield* goAheads.endAll).toBe(false);
          mac.answers = { held: true };
          yield* TestClock.adjust("5 seconds");
          expect(goAheads.shown("mac")).toBeUndefined();
          expect(yield* goAheads.end("mac")).toBe(true);
        }),
      ),
  );

  // witness: apps/server/src/zerops/computer/goAheads.ts | > PRESS_QUIET_MS → > Infinity
  it.effect(
    "YC-HANDSPRESSED: Pressed on the page it lasts while the Mate works in apps there and ends ten minutes after; breaks: a press in the morning lets it type in the evening",
    () =>
      run(
        Effect.gen(function* () {
          const { goAheads, mac, now } = yield* made;
          yield* goAheads.give({ computer: "mac", at: yield* now() });
          mac.answers = { held: true, quietMs: 9 * 60_000 };
          yield* TestClock.adjust("1 minute");
          expect(goAheads.shown("mac")).toEqual({});
          mac.answers = { held: true, quietMs: 11 * 60_000 };
          yield* TestClock.adjust("1 minute");
          expect(goAheads.shown("mac")).toBeUndefined();
        }),
      ),
  );
});

const studio = {
  id: "mac",
  person: "one",
  computer: {
    name: "Studio",
    system: "linux",
    version: "Linux",
    confined: true,
    apps: "none",
    missing: [],
  },
} as const;
const computers = Effect.succeed({ computers: [studio], unreadable: false });
const own = { id: "r1", askedBy: "one", why: "person" } as const;

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | plain(text).includes(quote) → true
it.effect(
  "YC-THEIRWORDS: Only words that stand in what the person said into this turn are taken, however they are quoted; breaks: the Mate lets itself type on their Mac by its own guess",
  () =>
    Effect.gen(function* () {
      const given: unknown[] = [];
      let takenBack = 0;
      const verb = goAheadVerb({
        conversation: "chat",
        computers,
        run: () =>
          Effect.succeed({
            ...own,
            said: [
              { text: "Otevři mi Poznámky.", at: 1 },
              { text: "Jo,  klidně klikej teď!", at: 2 },
            ],
          }),
        give: (computer, one) =>
          Effect.sync(() => {
            given.push({ computer, ...one });
            return { text: "ok", isError: false };
          }),
        takeBack: Effect.sync(() => {
          takenBack += 1;
          return takenBack === 1;
        }),
        settle: () => Effect.void,
      });
      const quote = (words: unknown) => verb.run({ words });
      expect((yield* quote("Go on")).isError).toBe(true);
      expect((yield* quote("...")).isError).toBe(true);
      expect((yield* quote("klik")).isError).toBe(true);
      expect(given).toEqual([]);
      expect(takenBack).toBe(0);
      // Taking it back asks for no proof.
      expect((yield* verb.run({ take_back: true })).isError).toBe(false);
      expect(takenBack).toBe(1);
      // One of their computers did not hear it: the Mate is not told that it is over.
      expect((yield* verb.run({ take_back: true })).isError).toBe(true);
      expect(given).toEqual([]);
      expect((yield* quote("„jo, klidně klikej teď“")).isError).toBe(false);
      expect(given).toEqual([
        {
          computer: studio,
          at: 2,
          said: "Jo, klidně klikej teď!",
          in: { conversation: "chat", run: "r1" },
        },
      ]);
    }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | yield* options.settle(conversation); →
it.effect(
  "YC-ENDEDMEANWHILE: A yes that reached the computer only after its turn ended is over at once; breaks: the turn is stopped while the word is on its way, and its yes holds until the next turn",
  () =>
    Effect.gen(function* () {
      const did: string[] = [];
      const verb = goAheadVerb({
        conversation: "chat",
        computers,
        run: () => Effect.succeed({ ...own, said: [{ text: "Go on now", at: 1 }] }),
        give: () =>
          Effect.sync(() => {
            did.push("given");
            return { text: "ok", isError: false };
          }),
        takeBack: Effect.succeed(true),
        settle: (conversation) => Effect.sync(() => void did.push(`settled ${conversation}`)),
      });
      yield* verb.run({ words: "go on" });
      expect(did).toEqual(["given", "settled chat"]);
    }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | run.askedBy !== person → run.askedBy === person
it.effect(
  "YC-ASKFIRST: Another person's run can take back the word to click but cannot give it",
  () =>
    Effect.gen(function* () {
      let unreadable = false;
      let person: string | null = studio.person;
      const verb = goAheadVerb({
        conversation: "chat",
        run: () =>
          Effect.succeed({
            id: "r",
            askedBy: "two",
            why: "person" as const,
            said: [{ text: "Yes", at: 1 }],
          }),
        computers: Effect.sync(() => ({
          computers: unreadable ? [] : [{ ...studio, person }],
          unreadable,
        })),
        give: () => Effect.succeed({ text: "ok", isError: false }),
        takeBack: Effect.succeed(true),
        settle: () => Effect.void,
      });
      expect(yield* verb.run({ words: "Yes" })).toMatchObject({
        isError: true,
        text: expect.stringContaining("somebody else"),
      });
      expect((yield* verb.run({ take_back: true })).isError).toBe(false);
      person = null;
      const unnamed = yield* verb.run({ words: "Yes" });
      expect(unnamed.text).toContain("it is not written down whose computer Studio is");
      expect(unnamed.text).toContain(
        "open Your computers, in the side panel, press Connect another there and paste the line it shows on Studio",
      );
      expect(unnamed.text).toContain(
        "I cannot use Studio until it is connected again in Your computers.",
      );
      unreadable = true;
      const answer = yield* verb.run({ words: "Yes", computer: "Studio" });
      expect(answer.isError).toBe(true);
      expect(answer.text).toContain("could not be read just now");
      expect(answer.text).not.toContain("connected again");
    }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | "refused" in meant ? reachable(computers) : [meant] → "refused" in meant ? computers : [meant]
it.effect(
  "YC-NOBODYBESIDE: A computer without a person leaves the word to click on the others",
  () =>
    Effect.gen(function* () {
      const given: string[] = [];
      const other = (id: string, person: string | null) => ({
        id,
        person,
        computer: { ...studio.computer, name: id },
      });
      const verb = (computers: ReadonlyArray<typeof studio | ReturnType<typeof other>>) =>
        goAheadVerb({
          conversation: "chat",
          computers: Effect.succeed({ computers, unreadable: false }),
          run: () => Effect.succeed({ ...own, said: [{ text: "Yes", at: 1 }] }),
          give: (record) =>
            Effect.sync(() => {
              given.push(record.id);
              return { text: "ok", isError: false };
            }),
          takeBack: Effect.succeed(true),
          settle: () => Effect.void,
        });
      expect((yield* verb([studio, other("Old", null)]).run({ words: "Yes" })).isError).toBe(false);
      expect(given).toEqual(["mac"]);
      const which = yield* verb([other("Old", null), studio, other("Desk", studio.person)]).run({
        words: "Yes",
      });
      expect(which.text).toContain("Say which of their computers you mean");
      expect(given).toEqual(["mac"]);
    }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | conversation && asked.take_back === true → conversation && asked.take_back === true && asked.computer === undefined
it.effect(
  "YC-TAKEBACK: A computer without a person leaves permission on the named computer revocable",
  () =>
    Effect.gen(function* () {
      const did: string[] = [];
      const verb = goAheadVerb({
        conversation: "chat",
        computers: Effect.succeed({
          computers: [studio, { id: "other", computer: { ...studio.computer, name: "Other" } }],
          unreadable: false,
        }),
        run: () => Effect.succeed({ ...own, said: [{ text: "Yes", at: 1 }] }),
        give: (record) =>
          Effect.sync(() => {
            did.push(record.id);
            return { text: "ok", isError: false };
          }),
        takeBack: Effect.sync(() => {
          did.push("back");
          return true;
        }),
        settle: () => Effect.void,
      });
      expect((yield* verb.run({ computer: "Studio", words: "Yes" })).isError).toBe(false);
      expect((yield* verb.run({ computer: "Studio", take_back: true })).isError).toBe(false);
      expect(did).toEqual(["mac", "back"]);
    }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | run === "unreadable" → run === undefined
it.effect("YC-READWORDS: A failed read asks for another try and gives no permission", () =>
  Effect.gen(function* () {
    let given = false;
    const verb = goAheadVerb({
      conversation: "chat",
      computers,
      run: () => Effect.succeed("unreadable" as const),
      give: () =>
        Effect.sync(() => {
          given = true;
          return { text: "ok", isError: false };
        }),
      takeBack: Effect.succeed(true),
      settle: () => Effect.void,
    });
    const answer = yield* verb.run({ words: "Yes" });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain("Try once more");
    expect(given).toBe(false);
  }),
);

// witness: apps/server/src/zerops/computer/goAheadVerb.ts | person === run.helperFor → false
it.effect(
  "YC-HELPER-WORD: Only the computer of the current asker explains how to stop a helper from another turn",
  () =>
    Effect.gen(function* () {
      let person = "one";
      const blocker = otherOpen(
        [
          { run: "schedule", from: 10, to: null, for: null, why: "schedule" },
          { run: "r", from: 20, to: null, for: "one", why: "person" },
        ],
        "one",
      )!;
      const verb = goAheadVerb({
        conversation: "chat",
        computers: Effect.sync(() => ({ computers: [{ ...studio, person }], unreadable: false })),
        run: () =>
          Effect.succeed({
            id: "r",
            askedBy: null,
            ...blocker,
            said: [{ text: "Yes", at: 1 }],
          }),
        give: () => Effect.succeed({ text: "ok", isError: false }),
        takeBack: Effect.succeed(true),
        settle: () => Effect.void,
      });
      expect((yield* verb.run({ words: "Yes" })).text).toContain(
        "press Stop after I finish this answer",
      );
      person = "two";
      expect((yield* verb.run({ words: "Yes" })).text).toContain("a schedule woke you");
    }),
);
