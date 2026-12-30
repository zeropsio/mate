import {
  ConversationId,
  EnvironmentId,
  ThreadId,
  TurnId,
  type MateAttention,
  type MateAttentionQuestion,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { expect, it } from "vite-plus/test";

import {
  browserNotifications,
  holdFrontWindow,
  attentionWatch,
  watchMates,
  WORDS_WAIT_MS,
  type MatesBaseline,
  type WatchedCrewAsk,
  type WatchedMate,
} from "./ThreadNotificationCoordinator.logic";
import { askNotice, ringWords } from "../zerops/waitingNotice";

const ask = (key: string, silent = false): WatchedCrewAsk => ({
  key,
  title: `${key} asks you`,
  word: "Answer",
  wait: { crewmate: { handle: key }, need: { kind: "chat" } },
  silent,
});

// witness: apps/web/src/components/ThreadNotificationCoordinator.logic.ts |               if (crewHeld !== null) →               if (held !== undefined)
it("RPB-CREWRING: A crew's ask rings once when it comes, a finished piece once its crew stops working, and nothing from the look its crews become known in, after HQ's word of them broke included; breaks: a reconnect replays every crew ask that came meanwhile, or a piece rings while its crew still works", () => {
  const looks: ReadonlyArray<ReadonlyArray<WatchedCrewAsk> | null> = [
    [ask("pax"), ask("piece", true)],
    [ask("pax"), ask("piece", true), ask("bo")],
    [ask("pax"), ask("piece"), ask("bo")],
    null,
    [ask("pax"), ask("piece"), ask("bo"), ask("juno")],
  ];
  let baseline: MatesBaseline | null = null;
  const rung = looks.map((crew) => {
    const mate = {
      name: "Lark",
      environmentId: EnvironmentId.make("lark"),
      mainThreadId: ThreadId.make("main"),
      threads: [],
      crew,
    };
    const { next, rings } = watchMates(baseline, new Map([["lark", mate]]), 0);
    baseline = next;
    return rings.flatMap((ring) => (ring.kind === "crew" ? [ring.key] : []));
  });
  expect(rung).toEqual([[], ["bo"], ["piece"], [], []]);
});

const ada = EnvironmentId.make("ada");
const chat = ThreadId.make("chat");
const place = {
  projectId: "p-ada",
  name: "Billing - Ada",
  tint: "olive",
  shape: "hexagon",
  environmentId: ada,
} as const;
type Asked = MateAttentionQuestion["kind"];
type Told = NonNullable<MateLiveView["conversations"]>[number]["state"];

const overview = (state: Told | null, asks: MateLiveView["asks"] = {}): MateLiveView => ({
  presence: { overview: "live" } as MateLiveView["presence"],
  main: null,
  asks,
  conversations:
    state === null
      ? []
      : [
          {
            conversationId: ConversationId.make(chat),
            agent: null,
            state,
            activeRunId: null,
            latestRun: null,
            subject: "Build the welcome page",
            snippet: null,
            at: 1,
            askedAt: 1,
          },
        ],
});
const waits = (on: "question" | "approval" | "plan" | "start", words: string | null): Told => ({
  kind: "waiting",
  on,
  words,
});

/** Ada as her attention and overview tell of her: `asked` in one chat, or a turn it finished. */
function adaAt(
  asked: Asked | "finished" | null,
  view: MateLiveView = overview(null),
  yours = true,
): ReadonlyMap<string, WatchedMate> {
  const attention = {
    source: { environmentId: ada },
    mainThreadId: chat,
    questions:
      asked === null || asked === "finished"
        ? []
        : [{ threadId: chat, kind: asked, turnId: TurnId.make("t-1"), id: "q-1" }],
    results:
      asked === "finished" ? [{ threadId: chat, completedAt: "2026-01-15T08:15:00.000Z" }] : [],
  } as unknown as MateAttention;
  return new Map([
    [
      place.projectId,
      {
        name: place.name,
        ...attentionWatch(
          attention,
          () => "Welcome page",
          (question) => askNotice(question, { place, overview: view, yours }),
        ),
        crew: [],
      },
    ],
  ]);
}

/** What rings of `now` for somebody who looked before it came, once its words had their time. */
function rungFor(now: ReadonlyMap<string, WatchedMate>): string {
  const first = watchMates(null, adaAt(null), 0).next;
  const came = watchMates(first, now, 1);
  const { rings } =
    came.lookAgainMs === null ? came : watchMates(came.next, now, 1 + came.lookAgainMs);
  return rings
    .map(ringWords)
    .map(({ title, body, word }) => [title, body ?? "-", word].join(" | "))
    .join(" + ");
}

const pick = "Which name do I prefer?";

// witness: apps/web/src/zerops/waitingKinds.ts |   return { title: asksWords(mate.name), body: mate.text, word: press, said: true }; →   return { title: asksWords(mate.name), word: press, said: true };
it("RPB-WHOASKS: A notice says which Mate it is of, what it asks and the act it needs, in Needs you's words, and a secret in it stays masked; breaks: the notice names a conversation, and the person cannot tell who asks or what", () => {
  const secret = "ghp_" + "a1B2c3D4e5".repeat(4);
  const table = {
    question: rungFor(adaAt("input", overview(waits("question", pick)))),
    approval: rungFor(adaAt("approval", overview(waits("approval", "Run the migration?")))),
    start: rungFor(adaAt("input", overview(waits("start", null)))),
    held: rungFor(
      adaAt(
        "input",
        overview(waits("question", pick), {
          "origin-held:q-1": { title: "acme/shop" },
        } as unknown as MateLiveView["asks"]),
      ),
    ),
    plan: rungFor(adaAt("planReady", overview(waits("plan", null)))),
    "words never came": rungFor(adaAt("input")),
    "words of another wait": rungFor(adaAt("approval", overview(waits("question", pick)))),
    secret: rungFor(adaAt("input", overview(waits("question", `Is ${secret} the key?`)))),
    failed: rungFor(adaAt("failed", overview({ kind: "failed", errorLine: "Out of memory" }))),
    finished: rungFor(adaAt("finished")),
    "a colleague's question": rungFor(adaAt("input", overview(waits("question", pick)), false)),
    "a colleague's plan": rungFor(adaAt("planReady", overview(waits("plan", null)), false)),
    "a colleague's, no words": rungFor(adaAt("input", overview(null), false)),
    crew: rungFor(
      new Map([...adaAt(null)].map(([id, mate]) => [id, { ...mate, crew: [ask("Pax")] }] as const)),
    ),
  };
  console.table(table);
  expect(table).toEqual({
    question: `Ada asks | ${pick} | Answer`,
    approval: "Ada asks | Run the migration? | Answer",
    start: "Ada asks where to start | - | Answer",
    held: "Ada waits for an Owner or Admin to bring in acme/shop | - | Open",
    plan: "Ada has a plan for you to accept | - | See plan",
    "words never came": "Ada asks you | - | Answer",
    "words of another wait": "Ada asks you | - | Answer",
    secret: expect.not.stringContaining(secret),
    failed: "Ada · Thread failed | Welcome page | Open thread",
    finished: "Ada · Thread completed | Welcome page | Open thread",
    "a colleague's question": `Ada asks | ${pick} | Open`,
    "a colleague's plan": "Ada has a plan | - | Open",
    "a colleague's, no words": "Ada asks | - | Open",
    crew: "Pax asks you | Ada's crew | Answer",
  });
  const long = rungFor(adaAt("input", overview(waits("question", "Which one ".repeat(60)))));
  expect(long.length).toBeLessThan(200);
  expect(long).toContain("…");
});

// witness: apps/web/src/components/ThreadNotificationCoordinator.logic.ts |         if (leftMs > 0) { →         if (leftMs > WORDS_WAIT_MS) {
it("RPB-WORDSWAIT: A question that comes before its words rings once, with them, or without them after a moment; one answered meanwhile never rings; breaks: the notice says only that somebody asks, a question rings twice or its ring is lost", () => {
  const told = adaAt("input", overview(waits("question", pick)));
  const looks = (
    steps: ReadonlyArray<readonly [number, ReadonlyMap<string, WatchedMate>]>,
  ): ReadonlyArray<string> => {
    let baseline = watchMates(null, adaAt(null), 0).next;
    return steps.map(([at, mates]) => {
      const { next, rings } = watchMates(baseline, mates, at);
      baseline = next;
      return rings.map((ring) => ringWords(ring).body ?? "-").join();
    });
  };
  const late = WORDS_WAIT_MS + 10;
  expect(
    looks([
      [10, adaAt("input")],
      [500, told],
      [late, told],
    ]),
  ).toEqual(["", pick, ""]);
  expect(
    looks([
      [10, adaAt("input")],
      [500, adaAt("input")],
      [late, adaAt("input")],
      [late + 1, told],
    ]),
  ).toEqual(["", "", "-", ""]);
  expect(
    looks([
      [10, adaAt("input")],
      [500, adaAt(null)],
      [late, adaAt(null)],
    ]),
  ).toEqual(["", "", ""]);
});

// witness: apps/web/src/components/ThreadNotificationCoordinator.logic.ts | !foreground && !held?.some → !foreground || !held?.some
it("RPB-BROWSERRING: Only a background desktop app rings once per browser question and closes it on withdrawal", async () => {
  const shown: string[] = [];
  const closed: string[] = [];
  let wordsMatch = true;
  let click = () => {};
  let focused = false;
  const memory = () => {
    const kept = new Map<string, string>();
    return () => ({
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    });
  };
  const own = memory();
  const makeWindow = (kept = memory()) =>
    browserNotifications(
      (words, press) => {
        shown.push(words.tag);
        wordsMatch &&= words.body === "Code 019 067 · Phone";
        click = press;
        return {
          close: () => {
            closed.push(words.tag);
          },
        };
      },
      () => {
        focused = true;
      },
      kept,
    );
  const watch = makeWindow(own);
  const other = makeWindow();
  const question = { id: "one", name: "Phone", code: "019067" };
  const enabled = { desktop: true, alerts: true, foreground: false, push: false };
  for (const off of [{ desktop: false }, { alerts: false }, { foreground: true }, { push: true }]) {
    watch([{ ...question, id: JSON.stringify(off) }], { ...enabled, ...off });
  }
  const leave = holdFrontWindow();
  other([{ ...question, id: "in-front" }], enabled);
  await new Promise((resolve) => setImmediate(resolve));
  await leave();
  expect(shown).toHaveLength(0);
  watch([question], enabled);
  watch([question], enabled);
  other([question], enabled);
  await new Promise((resolve) => setImmediate(resolve));
  await expect.poll(() => shown).toEqual(["browser:one"]);
  click();
  expect(focused).toBe(true);
  other([], enabled);
  watch([], enabled);
  watch([question, { ...question, id: "two" }], enabled);
  await new Promise((resolve) => setImmediate(resolve));
  await expect.poll(() => shown).toEqual(["browser:one", "browser:two"]);
  watch([], enabled);
  await navigator.locks.request("browser:one", () => {});
  const reloaded = makeWindow(own);
  reloaded([question], enabled);
  const available = await navigator.locks.request(
    "browser:one",
    { ifAvailable: true },
    (lock) => lock !== null,
  );
  reloaded([], enabled);
  expect(available).toBe(true);
  expect(wordsMatch).toBe(true);
  expect(closed).toEqual(shown);
});
