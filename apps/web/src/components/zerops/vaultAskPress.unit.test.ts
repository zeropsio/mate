import { expect, it } from "vite-plus/test";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import type { VaultScope, VaultView } from "@t3tools/client-runtime/data";
import { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";
import { givenHereWords } from "./vault/givenHere.logic";
import {
  type VaultAsk,
  type VaultAskPress,
  type VaultAskSource,
  type VaultAskState,
  engineVaultAskFor,
  vaultAskOf,
  vaultAskResult,
  vaultAskState,
  vaultAskView,
  vaultAskWrite,
} from "./vault/vaultRequest.logic";

const ASKED_AT = "2026-10-07T11:55:00Z";

const ask = (over: Partial<VaultAsk> = {}): VaultAsk => ({
  key: "TEST_PASSWORD",
  label: "Test account password",
  scope: { kind: "service", hostname: "zcp" },
  sensitive: true,
  reason: "To sign in to the shop as a test customer.",
  askedAt: ASKED_AT,
  ...over,
});

// The key in the vault, written after the ask: what a Save's own write reads as once it went in.
const written: VaultAskState = {
  kind: "filled",
  since: true,
  held: {
    id: "env-1",
    key: "TEST_PASSWORD",
    sensitive: true,
    value: null,
    createdAt: "2026-10-07T12:00:00Z",
    changedAt: "2026-10-07T12:00:00Z",
    madeByZerops: false,
    readers: [],
  },
};

const source = (
  asked: VaultAsk,
  pending: VaultAskPress | null,
  matesOwn: boolean,
): VaultAskSource => ({
  ask: asked,
  mateName: "Wren",
  record: { state: "open", answer: null },
  vault: written,
  matesOwn,
  pending,
  refusal: null,
  nameOf: () => undefined,
  clock: () => "12:00",
});

const PRODUCTION = ask({
  environment: { kind: "production", projectId: "proj-production", name: "Production" },
  restart: [{ serviceId: "svc-app", hostname: "app" }],
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | vault.kind === "filled" && pending?.pressed !== "save" → vault.kind === "filled"
it("MN-OWN-SAVE: A Save still under way keeps the card's field and its press while the vault already reads the value that Save wrote, telling the Mate or restarting its readers, in the Mate's own vault and in production alike, and only a value written elsewhere since the ask reads as given; breaks: the card passes through a shorter 'Added in the Vault since it asked' height between saving and saved", () => {
  for (const [asking, matesOwn] of [
    [ask(), true],
    [PRODUCTION, false],
  ] as const) {
    for (const step of ["restart", "tell"] as const) {
      const view = vaultAskView(source(asking, { pressed: "save", step }, matesOwn));
      expect(view.body.kind).toBe("field");
      expect(view.main?.does).toBe("save");
      expect(view.state.kind).toBe("working");
    }
    // The value given in the Vault since the ask, its own press under way: given.
    const given = vaultAskView(source(asking, { pressed: "useGiven", step: "tell" }, matesOwn));
    expect(given.body.kind).toBe("given");
    expect(given.main?.does).toBe("useGiven");
  }
});

/** A vault whose app keeps the key since long before the ask. */
const APP_SCOPE = {
  id: "svc-app",
  kind: "service",
  hostname: "zcp",
  ref: { kind: "service", serviceId: "svc-app" },
  values: [
    { ...written.held, createdAt: "2026-01-01T00:00:00Z", changedAt: "2026-01-01T00:00:00Z" },
  ],
} as unknown as VaultScope;
const VAULT = { status: "read", complete: true, scopes: [APP_SCOPE] } as unknown as VaultView;

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | (since || ask.environment !== undefined) → since
it("MN-ALREADY-THERE: A stage or production that holds the key already, whenever it was written, takes no value on the card, which says it is there; the Mate's own vault still takes a new value over an old one; breaks: an answer replaces an encryption key people's data lives by", () => {
  const there = vaultAskState(VAULT, PRODUCTION);
  const view = vaultAskView({ ...source(PRODUCTION, null, false), vault: there });
  expect(view.body).toEqual({ kind: "given", words: "Already in Production" });
  expect(view.main).toEqual({ label: "Restart app", does: "useGiven" });
  const own = vaultAskState(VAULT, ask());
  expect(own.kind).toBe("open");
  expect(vaultAskView({ ...source(ask(), null, false), vault: own }).main?.does).toBe("save");
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | undefined ? own : read → undefined ? own : own
it("MN-SHARED-THERE: A service's ask in a stage or production is met by a Shared value there, which every service reads, and in the Mate's own project it stays the service's; breaks: a merge brings the value and the card asks on, and its answer gives the service another one than it runs on", () => {
  const shared = {
    ...VAULT,
    scopes: [
      { ...APP_SCOPE, values: [] },
      { ...APP_SCOPE, id: "shared", kind: "shared", hostname: null },
    ],
  } as unknown as VaultView;
  expect(vaultAskState(shared, PRODUCTION).kind).toBe("filled");
  expect(vaultAskState(shared, ask())).toMatchObject({ kind: "open", held: null });
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | holdsValue(held) && (since → held !== null && (since
it("MN-EMPTY-UNGIVEN: A key that stands in the asked vault with nothing in it, in any case, is not given, whenever it was written, so the card asks on and its answer fills that row, while a Shared one that is empty is left alone and the service gets its own; breaks: a key pasted without its value closes the card as already set and the app runs without it", () => {
  const empty = { ...written.held, sensitive: false, value: "" };
  const holding = (own: ReadonlyArray<unknown>, inShared: ReadonlyArray<unknown>) =>
    ({
      ...VAULT,
      scopes: [
        { ...APP_SCOPE, values: own },
        { ...APP_SCOPE, id: "shared", kind: "shared", hostname: null, values: inShared },
      ],
    }) as unknown as VaultView;
  for (const asked of [PRODUCTION, ask()]) {
    const state = vaultAskState(holding([empty], [written.held]), asked);
    expect(state).toMatchObject({ kind: "open", held: { id: "env-1" } });
    expect(vaultAskWrite(asked, empty, "typed", true)).toMatchObject({
      kind: "update",
      id: "env-1",
      sensitive: true,
    });
  }
  // Zerops compares keys in any case, and refuses an add beside one.
  expect(
    vaultAskState(holding([{ ...empty, key: empty.key.toLowerCase() }], []), PRODUCTION),
  ).toMatchObject({ kind: "open", held: { id: "env-1" } });
  expect(vaultAskState(holding([], [empty]), PRODUCTION)).toMatchObject({
    kind: "open",
    held: null,
  });
  // A hidden value reads as none to the browser, and is given all the same.
  expect(vaultAskState(holding([written.held], []), PRODUCTION).kind).toBe("filled");
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | vault.kind === "filled" && vault.since → false
it("MN-FOUND-THERE: A card the Mate's server closed because the value is there says it was set already, where a person's answer says who saved it, and a value written since the ask reads as saved; breaks: the person presses Save and the card answers that the value was already there", () => {
  const closed = (asked: VaultAsk, by: "there" | "engine" | "person", since = false) => {
    const { state } = vaultAskView({
      ...source(asked, null, false),
      vault: { ...written, since } as VaultAskState,
      record: {
        state: "saved",
        answer: {
          by: by === "person" ? { kind: by, subject: "ada" } : { kind: "engine" },
          at: 1,
          ...(by === "there" ? { there: true as const } : {}),
        },
      },
      nameOf: () => "Ada",
    });
    return state.kind === "done" ? [state.words, state.told] : state.kind;
  };
  expect(closed(PRODUCTION, "there")).toEqual([
    "Already set · hidden · 12:00",
    "Wren hears: TEST_PASSWORD is already set in Production",
  ]);
  expect(closed(ask(), "there")).toEqual([
    "Already in zcp's vault · hidden · 12:00",
    "Wren hears: TEST_PASSWORD is already set for zcp",
  ]);
  expect(closed(ask(), "there", true)).toEqual([
    "In zcp's vault · hidden · 12:00",
    "Wren hears: TEST_PASSWORD is saved for zcp",
  ]);
  // A value the agent stored from the chat is the engine's record too, and is saved, not found.
  expect(closed(PRODUCTION, "engine")).not.toEqual(closed(PRODUCTION, "there"));
  expect(closed(PRODUCTION, "person")).toEqual([
    "Saved · hidden · Ada, 12:00",
    "Wren hears: TEST_PASSWORD is saved in Production",
  ]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | : record.answer?.recipe === true → : record.answer?.recipe === undefined && false
it("MN-RECIPE-GIVES: A card closed because a merged change gives the value now says what brings it, the next release or the Stage's next Update, and that it isn't there yet, never that it is set or put off; breaks: a person is told a value is set that Production still runs without", () => {
  const closed = (kind: "stage" | "production", name: string) => {
    const { state, body, main } = vaultAskView({
      ...source(ask({ environment: { kind, projectId: "p", name } }), null, false),
      vault: {
        kind: "open",
        ref: { kind: "shared" },
        held: null,
        hasValue: false,
      } as VaultAskState,
      record: {
        state: "declined",
        answer: { by: { kind: "engine" }, at: 1, recipe: true },
      },
    });
    return state.kind === "done" ? [state.words, state.told, body.kind, main] : state;
  };
  expect(closed("production", "Production")).toEqual([
    "Comes with the next release · 12:00",
    "Wren hears: a merged change gives TEST_PASSWORD, and it isn't in Production until the next release",
    "none",
    null,
  ]);
  expect(closed("stage", "Stage")).toEqual([
    "Comes with Stage's next Update · 12:00",
    "Wren hears: a merged change gives TEST_PASSWORD, and it isn't in Stage until Stage's next Update",
    "none",
    null,
  ]);
});

// witness: apps/web/src/components/zerops/vault/givenHere.logic.ts | return typed || written === "refused" ? → return written === "refused" ?
it("MN-GIVEN-HERE: A card that closes under a person says what became of the value they gave on it: not saved where it was only typed or its write was refused, saved where the write went in, not known where Zerops did not say; while its write is under way, on their own Not now and on their own saved answer it adds nothing; breaks: a typed secret vanishes with its field and the person believes it was saved", () => {
  const words = (
    state: "open" | "saved" | "declined" | "closed",
    written: Parameters<typeof givenHereWords>[1],
    typed: boolean,
    pending: VaultAskPress | null = null,
  ) => givenHereWords({ record: { state, answer: null }, pending }, written, typed);
  const NOT_SAVED = "The value you gave wasn't saved.";
  for (const closed of ["saved", "declined", "closed"] as const) {
    expect(words(closed, null, true)).toBe(NOT_SAVED);
    expect(words(closed, null, false)).toBeNull();
    expect(words(closed, "refused", false)).toBe(NOT_SAVED);
    expect(words(closed, null, true, { pressed: "save", step: "write" })).toBeNull();
    expect(words(closed, "unsure", true)).toContain("didn't say whether");
  }
  expect(words("declined", null, true, { pressed: "notNow", step: "tell" })).toBeNull();
  expect(words("declined", "saved", false)).toBe("The value you gave is saved.");
  // The press stays under way until the record says so: the write is what counts.
  expect(words("declined", "saved", false, { pressed: "save", step: "tell" })).toBe(
    "The value you gave is saved.",
  );
  expect(words("saved", "saved", true, { pressed: "save", step: "tell" })).toBeNull();
  expect(words("open", "refused", true)).toBeNull();
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | && vault.held?.sensitive === true → && vault.held !== undefined
it("MN-SAVED-READABLE: A value saved readable in stage or production reads as saved, and only one the vault keeps hidden reads as hidden; breaks: the card says a value anyone with access reads is hidden", () => {
  const words = (sensitive: boolean) => {
    const { state } = vaultAskView({
      ...source(PRODUCTION, null, false),
      vault: { ...written, held: { ...written.held, sensitive } } as VaultAskState,
      record: {
        state: "saved",
        answer: { by: { kind: "person", subject: "ada" }, at: 1 },
      },
      nameOf: () => "Ada",
    });
    return state.kind === "done" ? state.words : state.kind;
  };
  expect([words(false), words(true)]).toEqual([
    "Saved · Ada, 12:00",
    "Saved · hidden · Ada, 12:00",
  ]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | if (value === "" && held !== null) return null; →
it("MN-LEFT-EMPTY-WRITE: Leaving a value empty from its card adds the key where the vault has none and writes nothing over a row that is there; breaks: a card that has not heard yet of the secret a colleague just saved erases it", () => {
  const row = { ...written.held, sensitive: false, value: "" };
  expect([
    vaultAskWrite(PRODUCTION, null, "", false)?.kind,
    vaultAskWrite(PRODUCTION, row, "", false),
  ]).toEqual(["add", null]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | !(vault.kind === "open" && vault.hasValue) → true
it("MN-LEFT-EMPTY: A value the app's code or a place reads may be left empty from its card, one for the Mate's own use may not, nor one asked anew over a value that stands, its own or Shared's; left so, the card says who settled it, not that it was put off; breaks: a person whose app works without an optional value can only put the ask off, and it comes back, or the press erases a secret nobody can read back", () => {
  const offered = (asked: VaultAsk, matesOwn: boolean, holds?: object, inShared?: object) =>
    vaultAskView({
      ...source(asked, null, matesOwn),
      vault: vaultAskState(
        {
          ...VAULT,
          scopes: [
            {
              ...APP_SCOPE,
              values: holds === undefined ? [] : [{ ...APP_SCOPE.values[0], ...holds }],
            },
            {
              ...APP_SCOPE,
              id: "shared",
              kind: "shared",
              hostname: null,
              values: inShared === undefined ? [] : [{ ...APP_SCOPE.values[0], ...inShared }],
            },
          ],
        } as unknown as VaultView,
        asked,
      ),
    }).mayLeaveEmpty;
  expect([offered(ask(), true), offered(ask(), false), offered(PRODUCTION, false)]).toEqual([
    false,
    true,
    true,
  ]);
  expect([
    offered(ask(), false, { sensitive: false, value: "" }),
    offered(ask(), false, { sensitive: false, value: "old" }),
    offered(ask(), false, { sensitive: true, value: null }),
    offered(ask(), false, undefined, { sensitive: true, value: null }),
    offered(ask(), false, undefined, { sensitive: false, value: "" }),
  ]).toEqual([true, false, false, false, true]);
  const said = (asked: VaultAsk, empty: boolean) => {
    const { state } = vaultAskView({
      ...source(asked, null, false),
      record: {
        state: "declined",
        answer: {
          by: { kind: "person", subject: "ada" },
          at: 1,
          ...(empty ? { empty: true as const } : {}),
        },
      },
      nameOf: () => "Ada",
    });
    return state.kind === "done" ? [state.words, state.told] : state.kind;
  };
  expect(said(PRODUCTION, true)).toEqual([
    "Left empty · Ada, 12:00",
    "Wren hears: TEST_PASSWORD stays empty in Production",
  ]);
  expect(said(ask(), true)).toEqual([
    "Left empty · Ada, 12:00",
    "Wren hears: TEST_PASSWORD stays empty in zcp's vault",
  ]);
  expect([said(PRODUCTION, false), said(ask(), false)]).toEqual(["notNow", "notNow"]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | const answered = { ...frame, title: vaultAskLabel(ask) }; → const answered = frame;
it("MN-ANSWERED-TITLE: A vault ask's card orders the value only while it waits; saved, put off or no longer waited on, it is titled by the value's name, in the Mate's own project and in production alike; breaks: a card that says the key is in the vault is still titled Add it to the vault", () => {
  const titled = (asked: VaultAsk, state: "open" | "saved" | "declined" | "closed") =>
    vaultAskView({ ...source(asked, null, false), record: { state, answer: null } }).title;
  expect(titled(ask(), "open")).toBe("Add Test account password to zcp's vault");
  expect(titled(PRODUCTION, "open")).toBe("Add TEST_PASSWORD");
  for (const state of ["saved", "declined", "closed"] as const) {
    expect(titled(ask(), state)).toBe("Test account password");
    expect(titled(PRODUCTION, state)).toBe("TEST_PASSWORD");
  }
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | if (ask.scope.kind === "service") return true; → if (ask.scope.kind !== null) return true;
it("MN-RESTART-READS: A Shared value saved for an ask offers to restart only the apps whose zerops.yml reads it, a service's own value the service, and an app that started while the vault held the value it replaces; breaks: a key saved for a change still in Draft offers to restart the app the change has not reached, until it merges", () => {
  const asked = ask({ key: "SMTP_PASSWORD", scope: { kind: "shared" } });
  const app = (read: boolean, startedAt: string) => ({
    ...APP_SCOPE,
    running: true,
    startedAt,
    values: [],
    reads: read ? [{ key: "SMTP_PASSWORD" }] : [],
  });
  const kept = (key: string) => ({
    ...written.held,
    key,
    createdAt: "2026-12-24T12:00:00Z",
    readers: [{ serviceId: "svc-app", hostname: "app", via: [key], state: "restart" }],
  });
  const offered = (read: boolean, startedAt = "2026-12-24T10:00:00Z") =>
    vaultAskResult(asked, "saved", {
      ...VAULT,
      scopes: [
        app(read, startedAt),
        {
          ...APP_SCOPE,
          id: "shared",
          kind: "shared",
          hostname: null,
          ref: { kind: "shared" },
          reads: [],
          values: [kept("SMTP_PASSWORD")],
        },
      ],
    } as unknown as VaultView)?.restart ?? [];
  expect(offered(false)).toEqual([]);
  expect(offered(true)).toHaveLength(1);
  expect(offered(false, "2026-12-24T13:00:00Z")).toHaveLength(1);
  const own = {
    ...VAULT,
    scopes: [{ ...APP_SCOPE, running: true, reads: [], values: [kept("TEST_PASSWORD")] }],
  } as unknown as VaultView;
  expect(vaultAskResult(ask(), "saved", own)?.restart).toHaveLength(1);
});

/** The asks a conversation's `zerops_env` requests draw, by zcp's answers a minute apart from noon. */
const asksOfAnswers = (answers: ReadonlyArray<unknown>) =>
  deriveZeropsThreadModel({
    activities: answers.map((answer, index) => ({
      id: `ask-${index}`,
      tone: "tool",
      kind: "tool.completed",
      summary: "Tool call",
      turnId: "turn",
      createdAt: `2026-10-07T12:0${index}:00Z`,
      payload: {
        toolCallId: `call-${index}`,
        status: "completed",
        data: {
          toolName: "zerops_env",
          input: { action: "request", project: true, key: "TEST_PASSWORD" },
          zerops: { toolName: "zerops_env", resultText: JSON.stringify(answer) },
        },
      },
    })) as unknown as ReadonlyArray<OrchestrationThreadActivity>,
    runningTurnId: null,
  }).entries.map((entry) => (entry.kind === "operation" ? vaultAskOf(entry.operation) : null));
const requested = { key: "TEST_PASSWORD", scope: "shared", sensitive: true };

/** Which record of the engine's each ask draws, by the minutes past noon the records were made. */
const cardsOf = (
  answers: ReadonlyArray<unknown>,
  madeAt: ReadonlyArray<number>,
  answeredAt?: string,
) => {
  const records = madeAt.map((minute) => ({
    kind: "vault.requested",
    createdAt: `2026-10-07T12:0${minute}:01Z`,
    payload: {
      requestId: `at-${minute}`,
      key: "TEST_PASSWORD",
      scope: { kind: "shared" },
      answer: answeredAt === undefined ? null : { at: Date.parse(answeredAt) },
    },
  })) as unknown as ReadonlyArray<OrchestrationThreadActivity>;
  return asksOfAnswers(answers).map((asked) =>
    asked === null ? null : (engineVaultAskFor(records, asked)?.requestId ?? null),
  );
};

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | if (unread) return { kind: "unread" }; →
it("MN-ASK-UNREAD: A card whose vault could not be read says so and takes no value, one still read waits with its field, and a vault that failed after it answered whole still takes one; breaks: a person types a value production may hold already", () => {
  const card = (over: object, scopes: ReadonlyArray<object>) => {
    const view = vaultAskView({
      ...source(PRODUCTION, null, false),
      vault: vaultAskState({ ...VAULT, scopes, ...over } as unknown as VaultView, PRODUCTION),
    });
    return [view.state.kind, "words" in view.state ? view.state.words : null, view.body.kind];
  };
  const shared = { ...APP_SCOPE, id: "shared", kind: "shared", hostname: null, values: [] };
  const own = { ...APP_SCOPE, values: [] };
  const said = ["failed", `${PRODUCTION.environment!.name}'s vault could not be read.`, "none"];
  expect(card({ status: "failed", complete: false }, [])).toEqual(said);
  expect(card({ status: "failed", complete: false }, [shared, own])).toEqual(said);
  expect(card({ status: "unread", complete: false }, [])).toEqual(["waiting", null, "field"]);
  expect(card({ status: "failed", complete: true }, [shared, own])).toEqual([
    "waiting",
    null,
    "field",
  ]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | if (request.unasked !== undefined) return null; → if (request.unasked === "alreadySet") return null;
it("MN-ASK-DECLINED: A value asked for again after Not now stands on one card, never on the refused call's too; breaks: one value waits on two cards at once", () => {
  const answers = [{ requested }, { declined: "2026-10-07T12:00:30Z" }, { requested }];
  expect(cardsOf(answers, [0, 2])).toEqual(["at-0", null, "at-2"]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | if (at >= first && at < since && !over) return null; →
it("MN-ASK-REPEATED: A call that repeats an open ask draws no card of a later one, one that follows its answer draws its own, and one whose first ask is another conversation's draws its own; breaks: one value waits on two cards at once, or on none", () => {
  const repeated = { requested, alreadyAsked: "2026-10-07T12:00:00Z" };
  expect(cardsOf([{ requested }, repeated, { requested }], [0, 2])).toEqual(["at-0", null, "at-2"]);
  // The first was answered before the repeat: the engine asks anew, and that ask has its card.
  expect(cardsOf([{ requested }, repeated], [0, 1], "2026-10-07T12:00:30Z")).toEqual([
    "at-0",
    "at-1",
  ]);
  const elsewhere = { requested, alreadyAsked: "2026-10-07T11:00:00Z" };
  expect(cardsOf([elsewhere], [0])).toEqual(["at-0"]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | pending.step === "restart" && restarting !== null → pending.step === "restart"
it("MN-ASKTELL: With no reader to restart now, the saved ask says it is telling the Mate", () => {
  const pending = { pressed: "save", step: "restart" } as const;
  const view = vaultAskView(source({ ...PRODUCTION, restart: [] }, pending, false));
  expect(view.state).toMatchObject({ kind: "working", words: "Telling Wren…" });
});
