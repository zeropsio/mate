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
  type MateRing,
  attentionWatch,
  watchMates,
  WORDS_WAIT_MS,
  type MatesBaseline,
  type WatchedCrewAsk,
  type WatchedMate,
} from "./ThreadNotificationCoordinator.logic";
import { localAlert, ringHeard } from "../zerops/bellDevice.logic";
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

const crewRing = (need: WatchedCrewAsk["wait"]["need"]): MateRing => ({
  ...ask("lead"),
  kind: "crew",
  projectId: "project",
  name: "Mate",
  environmentId: EnvironmentId.make("environment"),
  mainThreadId: ThreadId.make("main"),
  wait: { crewmate: { handle: "lead" }, need },
});
const background = {
  foreground: false,
  sameThread: false,
  ringsHere: false,
  inApp: true,
  desktop: true,
  permitted: true,
  sound: true,
};
// Its sound is HQ's, as long as HQ's ring comes.
const quiet = { notice: null, sound: "unlessRung" };

// witness: apps/web/src/zerops/bellDevice.logic.ts | ring.kind === "crew" && !covered → ring.kind === "crew"
it("RPB-CREWPUSH: A registered background browser leaves covered crew asks to HQ, and their sound as long as HQ's ring comes", () => {
  const registered = { ...background, ringsHere: true };
  for (const [row, covered] of [
    ["plan", true],
    ["question", true],
    ["agent-refused", true],
    ["usage-limit", false],
    ["show-on-dev", false],
    ["ready-to-land", false],
    ["dependency-elsewhere", false],
    ["delivery-failed", false],
    ["draft-refused", false],
    ["draft-copy-behind", false],
    ["unknown", false],
    ["", false],
  ] as const) {
    const ring = crewRing({ kind: "row", rowId: "row", row });
    expect(localAlert(ring, registered), row).toEqual(
      covered ? quiet : { notice: "desktop", sound: true },
    );
  }
  expect(localAlert(crewRing({ kind: "chat" }), registered)).toEqual(quiet);
  expect(
    localAlert(crewRing({ kind: "ready", taskId: "piece" }), { ...registered, desktop: false }),
  ).toEqual({ notice: "desktop", sound: true });
});

// witness: apps/web/src/zerops/bellDevice.logic.ts | !covered : desktop; → !covered : desktop && !covered;
it("RPB-CREWDESKTOP: Without push, a crew ask keeps the sound the person chose, also where no alert shows", () => {
  const ring = crewRing({ kind: "chat" });
  expect(localAlert(ring, background)).toEqual({ notice: "desktop", sound: true });
  expect(localAlert(ring, { ...background, sound: false })).toEqual({
    notice: "desktop",
    sound: false,
  });
  const heard = { notice: null, sound: true };
  expect(localAlert(ring, { ...background, permitted: false })).toEqual(heard);
  expect(localAlert(ring, { ...background, desktop: false })).toEqual(heard);
});

// witness: apps/web/src/zerops/bellDevice.logic.ts | const own = foreground || → const own =
it("RPB-CREWFRONT: In front of any chat, its own too, a crew question sounds as the person chose, whoever rings this device; breaks: a second question, or one on a phone that refuses alerts, is heard by nobody", () => {
  const ring = crewRing({ kind: "row", rowId: "row", row: "question" });
  for (const ringsHere of [true, false]) {
    const front = { ...background, foreground: true, ringsHere };
    const unshown = { notice: null, sound: true };
    expect(localAlert(ring, front)).toEqual({ notice: "inApp", sound: true });
    expect(localAlert(ring, { ...front, sameThread: true })).toEqual(unshown);
    expect(localAlert(ring, { ...front, inApp: false })).toEqual({ notice: null, sound: true });
  }
});

// witness: apps/web/src/zerops/bellDevice.logic.ts | (permission === null || permission === "granted") && → (permission === null || permission !== "") &&
it("RPB-BLOCKED: A browser HQ still lists but whose person has since blocked its notifications keeps a crew question's sound; behind, the iPhone app leaves it to HQ whatever the page may show; breaks: nobody hears a crew that waits for an answer", () => {
  const question = crewRing({ kind: "row", rowId: "row", row: "question" });
  const heard = (kept: string | null, permission: NotificationPermission | null) =>
    localAlert(question, {
      ...background,
      desktop: false,
      permitted: permission === "granted",
      ringsHere: ringHeard(kept, permission, undefined),
    }).sound;
  expect([
    heard("here", "denied"),
    heard("here", "default"),
    heard("here", "granted"),
    heard("here", null),
    heard(null, "granted"),
  ]).toEqual([true, true, "unlessRung", "unlessRung", true]);
});

// witness: apps/web/src/zerops/bellDevice.logic.ts | (view === undefined || view.devices.some(({ id }) => id === kept)); → true;
it("RPB-REMOVED: A laptop removed from the phone keeps a crew question's sound, since HQ rings it no more; one HQ still lists leaves it to HQ; breaks: the person removed the laptop and its open page stays silent", () => {
  const question = crewRing({ kind: "row", rowId: "row", row: "question" });
  const heard = (...devices: string[]) =>
    localAlert(question, {
      ...background,
      desktop: false,
      ringsHere: ringHeard("laptop", "granted", {
        devices: devices.map((id) => ({ id })),
      }),
    }).sound;
  expect([heard("phone"), heard("phone", "laptop")]).toEqual([true, "unlessRung"]);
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
  mainConversation: null,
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

// witness: apps/web/src/zerops/waitingNotice.ts | body: ring.title === "" ? undefined : maskSecrets(ring.title), → body: maskSecrets(ring.title),
it("RPB-NOWORDS: A finished conversation rings with what it was asked, and with no second line where its Mate did not say; breaks: the notice shows an empty line", () => {
  const rung = (title: string) => ringWords({ name: "Ada", title, kind: "completion" });
  expect(rung("Add a login page").body).toBe("Add a login page");
  expect(rung("").body).toBeUndefined();
});
