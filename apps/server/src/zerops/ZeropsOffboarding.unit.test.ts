import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { ZeropsLogin } from "@t3tools/contracts";
import { ZeropsUserId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import type { ComputerRecord } from "./computer/record.ts";
import { isOffboarder } from "./loginActs.ts";
import { keepChecking, make } from "./ZeropsOffboarding.ts";
import { make as makeProjectSigners } from "./ZeropsProjectSigners.ts";
import type { SignOutEnd, SignOutTarget } from "./ZeropsSignOut.ts";
import {
  memorySignInStore,
  signInStoreAt,
  ZeropsSignIns,
  type SignInStore,
} from "./zeropsSignIns.ts";

const EVA = ZeropsUserId.make("eva");
const JAN = ZeropsUserId.make("jan");

const GONE: SignOutEnd = { anew: false, left: [] };
const STAYS: SignOutEnd = { anew: false, left: ["credential"] };
const RUNS_ON: SignOutEnd = { anew: false, left: ["sessions"] };

/** Lets what was started beside go on. */
const turns = Effect.gen(function* () {
  for (let turn = 0; turn < 10; turn++) yield* Effect.yieldNow;
});

const login = (
  id: string,
  state: ZeropsLogin["state"],
  patch: Partial<ZeropsLogin> = {},
): ZeropsLogin => ({
  id,
  agent: "claude-code",
  label: "",
  kind: "subscription",
  default: false,
  state,
  token: false,
  ...patch,
});

/**
 * A Mate whose claude-code login Eva signed in, with a sign-out that answers `ends` in turn and
 * the last one from then on, and keeps the time each was asked to stop only the sessions before.
 */
const evasMate = (input: {
  readonly ends: ReadonlyArray<SignOutEnd>;
  /** In memory without. */
  readonly signIns?: SignInStore;
}) =>
  Effect.gen(function* () {
    const signIns = input.signIns ?? (yield* memorySignInStore());
    const { signers } = yield* makeProjectSigners.pipe(
      Effect.provideService(ZeropsSignIns, signIns),
    );
    const owner = yield* Ref.make(EVA);
    const heard = yield* Ref.make<Record<string, "left" | "may">>({});
    const signInOn = yield* Ref.make<
      { readonly startedBy: ZeropsUserId; readonly startedAt: DateTime.Utc } | undefined
    >(undefined);
    const asked = yield* Ref.make<ReadonlyArray<string | undefined>>([]);
    const { checkNow, repeatOwed } = yield* make({
      signers,
      owner: Ref.get(owner),
      signIns,
      logins: Effect.succeed([]),
      endSignInsOf: () => Effect.void,
      signInOn: () => Ref.get(signInOn),
      takeHeard: Ref.getAndSet(heard, {}),
      signOut: (_target, asker) =>
        Ref.getAndUpdate(asked, (all) => [
          ...all,
          isOffboarder(asker) ? asker.sessionsBefore : undefined,
        ]).pipe(
          Effect.map(({ length }) => input.ends[Math.min(length, input.ends.length - 1)] ?? GONE),
        ),
    });
    return {
      checkNow,
      repeatOwed,
      signIns,
      owner,
      heard,
      signInOn,
      asked: Effect.map(Ref.get(asked), ({ length }) => length),
      askedBefore: Ref.get(asked),
    };
  });

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | Effect.sleep(owedAgain( → Effect.andThen(Effect.never, owedAgain(
it.effect(
  "RH-OWED: A login whose credential could not be removed at a hand-over is signed out again 1 minute and then 5 minutes later, until it is gone, and never after; breaks: the former owner's account stays in a container somebody else works in",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS, STAYS, GONE] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* Effect.forkScoped(
        keepChecking({
          checkNow: mate.checkNow,
          repeatOwed: mate.repeatOwed,
          owed: mate.signIns.owed,
          changed: Effect.never,
        }),
      );
      yield* TestClock.adjust("59 seconds");
      expect(yield* mate.asked).toBe(1);
      expect(yield* mate.signIns.offboardedOwner).toBe(JAN);
      yield* TestClock.adjust("1 second");
      expect(yield* mate.asked).toBe(2);
      yield* TestClock.adjust("4 minutes");
      expect(yield* mate.asked).toBe(2);
      yield* TestClock.adjust("1 minute");
      expect(yield* mate.asked).toBe(3);
      expect(yield* mate.signIns.owed).toEqual([]);
      yield* TestClock.adjust("1 hour");
      expect(yield* mate.asked).toBe(3);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/zeropsSignIns.ts | Effect.andThen(Ref.set(owed, all), owedKeep.write(all)) → Effect.as(Ref.set(owed, all), true)
it.effect(
  "RH-OWED-RESTART: A login a hand-over left signed in is signed out by the first check after a restart, with the new owner already remembered; breaks: a restart forgets the former owner's account",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mate-offboarding-" });
      const before = yield* evasMate({ ends: [STAYS], signIns: yield* signInStoreAt(directory) });
      yield* before.signIns.save("claude-code", { by: EVA });
      yield* before.checkNow;
      yield* Ref.set(before.owner, JAN);
      expect(yield* before.checkNow).toBe(0);

      const after = yield* evasMate({ ends: [GONE], signIns: yield* signInStoreAt(directory) });
      yield* Ref.set(after.owner, JAN);
      expect(yield* after.signIns.offboardedOwner).toBe(JAN);
      expect(yield* after.checkNow).toBe(1);

      expect(yield* (yield* signInStoreAt(directory)).owed).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (!moved(item.because)) → if (false)
it.effect(
  "RH-OWED-LEFT: A login of a person HQ said left is signed out again without HQ saying it a second time, also while HQ still names them the owner, until HQ says they may; breaks: one failed sign-out leaves a departed person's account until the next turn asks",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.heard, { [EVA]: "left" } as Record<string, "left">);
      yield* mate.checkNow;
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(2);
      yield* Ref.set(mate.heard, { [EVA]: "may" } as Record<string, "may">);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(2);
      expect(yield* mate.signIns.owed).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (now.signer !== item.signer) { → if (false) {
it.effect(
  "RH-OWED-ANEW: A login still owed that the new owner signed in meanwhile stays, and nothing is owed; breaks: the new owner is signed out by the former owner's hand-over",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      yield* mate.signIns.save("claude-code", { by: JAN });
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(1);
      expect(yield* mate.signIns.owed).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | item.signer === now.owner ? → item.signer === "" ?
it.effect(
  "RH-OWED-BACK: A former owner who gets the Mate back before their login is gone keeps it, and nothing is owed; breaks: the owner is signed out of their own Mate",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, EVA);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(1);
      expect(yield* mate.signIns.owed).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | moved(before) && !moved(now) && now !== "other-organization" → false
it.effect(
  "RH-OWED-BOTH: A login owed for a hand-over stays owed when HQ says its signer left and later that they may; breaks: a former owner who keeps access to the project keeps their account in the Mate",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      yield* Ref.set(mate.heard, { [EVA]: "left" } as Record<string, "left">);
      yield* mate.checkNow;
      yield* Ref.set(mate.heard, { [EVA]: "may" } as Record<string, "may">);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(3);
      expect(yield* mate.signIns.owed).toMatchObject([{ because: "handed-over", tries: 3 }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (written) yield* remember; → yield* remember;
it.effect(
  "RH-OWED-UNWRITTEN: A hand-over whose owed sign-outs could not be written keeps the former owner remembered, so a restart finds it again, until nothing is owed; breaks: a full disk forgets the former owner's account",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const mate = yield* evasMate({
        ends: [STAYS, GONE],
        signIns: {
          ...signIns,
          keepOwed: (owed) => Effect.as(signIns.keepOwed(owed), false),
        },
      });
      yield* signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(1);
      expect(yield* signIns.offboardedOwner).toBe(EVA);
      yield* mate.repeatOwed;
      expect(yield* signIns.offboardedOwner).toBe(JAN);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | !asker.ends(running.startedBy) → asker.ends(running.startedBy)
it.effect(
  "RH-OWED-WAITS: A repeated sign-out waits while the new owner is signing in on that login, or anyone who began after it was owed; breaks: its logout takes the credential their sign-in has just written",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS, GONE] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      const before = yield* DateTime.now;
      yield* TestClock.adjust("1 minute");
      yield* Ref.set(mate.signInOn, { startedBy: JAN, startedAt: before });
      yield* mate.repeatOwed;
      expect(yield* mate.asked).toBe(1);
      yield* Ref.set(mate.signInOn, { startedBy: EVA, startedAt: yield* DateTime.now });
      yield* mate.repeatOwed;
      expect(yield* mate.asked).toBe(1);
      yield* Ref.set(mate.signInOn, undefined);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(2);
      expect(yield* mate.signIns.owed).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | sessionsBefore: later ? item.sessionsBefore : signedAt → sessionsBefore: signedAt
it.effect(
  "RH-OWED-SESSIONS: Sessions that stayed are stopped alone, also once the new owner signed in: those opened before the credential went, or before that sign-in; breaks: the former owner's running work goes on in the Mate, or the new owner's work or credential is taken to end it",
  () =>
    Effect.gen(function* () {
      for (const [stays, before] of [
        [RUNS_ON, "1970-01-01T00:00:00.000Z"],
        [{ anew: false, left: ["sessions", "credential"] }, "1970-01-01T00:01:00.000Z"],
      ] as const) {
        const mate = yield* evasMate({ ends: [stays, GONE] });
        yield* mate.signIns.save("claude-code", { by: EVA });
        yield* mate.checkNow;
        yield* Ref.set(mate.owner, JAN);
        yield* mate.checkNow;
        yield* TestClock.adjust("1 minute");
        yield* mate.signIns.save("claude-code", { by: JAN });
        yield* mate.repeatOwed;
        expect(yield* mate.askedBefore).toEqual([undefined, before]);
        expect(yield* mate.signIns.owed).toEqual([]);
        yield* TestClock.setTime(0);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsSignOut.ts | (end.anew ? left === "sessions" : KEEPS_LOGIN.has(left)) → (end.anew ? false : KEEPS_LOGIN.has(left))
it.effect(
  "RH-OWED-ANEW-SESSIONS: A sign-out the new owner signed in during still owes the former owner's sessions that did not stop, and those alone; breaks: their running work is forgotten",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [{ anew: true, left: ["sessions"] }, GONE] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      yield* mate.signIns.save("claude-code", { by: JAN });
      yield* mate.repeatOwed;
      expect(yield* mate.askedBefore).toEqual([undefined, "1970-01-01T00:00:00.000Z"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | (yield* Ref.get(takenUp)) ?? remembered → remembered
it.effect(
  "RH-OWED-RETURNED: A Mate handed back before the first hand-over could be written signs the second owner out; breaks: a full disk leaves their account in a Mate that is no longer theirs",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const mate = yield* evasMate({
        ends: [STAYS],
        signIns: { ...signIns, keepOwed: (owed) => Effect.as(signIns.keepOwed(owed), false) },
      });
      yield* signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.owner, JAN);
      yield* mate.checkNow;
      yield* signIns.save("claude-code", { by: JAN });
      yield* Ref.set(mate.owner, EVA);
      yield* mate.checkNow;
      expect(yield* signIns.owed).toMatchObject([{ signer: JAN, because: "handed-over" }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | const written = owed.size === 0 && kept.length === 0 ? true : yield* keepOwed; → const written = true;
it.effect(
  "RH-OWED-DIES: A server that dies in a hand-over's sign-out finds it owed at its next start, with the new owner remembered; breaks: a login whose sign-out was cut short stays",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const before = yield* evasMate({ ends: [GONE], signIns });
      yield* signIns.save("claude-code", { by: EVA });
      yield* before.checkNow;
      const signedOut = yield* Deferred.make<void>();
      const dying = yield* make({
        signers: Effect.succeed({ "claude-code": EVA }),
        owner: Effect.succeed(JAN),
        signIns,
        logins: Effect.succeed([]),
        endSignInsOf: () => Effect.void,
        signOut: () => Effect.andThen(Deferred.succeed(signedOut, undefined), Effect.never),
      });
      const pass = yield* Effect.forkChild(dying.checkNow);
      yield* Deferred.await(signedOut);
      yield* Fiber.interrupt(pass);
      expect(yield* signIns.offboardedOwner).toBe(JAN);

      const after = yield* evasMate({ ends: [GONE], signIns });
      yield* Ref.set(after.owner, JAN);
      expect(yield* after.checkNow).toBe(1);
      expect(yield* signIns.owed).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | const heard = owedOnly ? {} : yield* takeHeard; → const heard = yield* takeHeard;
it.effect(
  "RH-OWED-REPEAT: A repeat leaves what HQ says meanwhile to the next check; breaks: a person HQ named while a repeat ran is never signed out",
  () =>
    Effect.gen(function* () {
      const mate = yield* evasMate({ ends: [STAYS] });
      yield* mate.signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      yield* Ref.set(mate.heard, { [EVA]: "left" } as Record<string, "left">);
      yield* mate.repeatOwed;
      expect(yield* mate.asked).toBe(0);
      yield* mate.checkNow;
      expect(yield* mate.asked).toBe(1);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (login.state === "not-authorized" || !ends(signer)) continue; → if (true) continue;
it.effect(
  "RH4: On hand-over every personal login still present or marked on the project and not signed in by the new owner, including a credential without a recorded signer, is signed out once; the new owner's login, project tokens, API keys and an absent login remain",
  () =>
    Effect.gen(function* () {
      const owner = yield* Ref.make(EVA);
      const signIns = yield* memorySignInStore();
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const logins = [
        login("claudeAgent", "authorized", { default: true }),
        login("outside-registering", "registering"),
        login("outside-reconnect", "reconnect"),
        login("outside-expired", "needs-reauth"),
        login("absent", "not-authorized"),
        login("mine", "authorized", { signedInBy: JAN }),
        login("project-token", "authorized", { default: true, agent: "grok", token: true }),
        login("project-key", "authorized", { kind: "apiKey" }),
      ];
      const service = yield* make({
        signers: Effect.succeed({ codex: EVA }),
        owner: Ref.get(owner),
        signIns,
        logins: Effect.succeed(logins),
        endSignInsOf: () => Effect.void,
        signOut: (target) =>
          Ref.update(signedOut, (current) => [...current, target]).pipe(Effect.as(GONE)),
      });

      expect(yield* service.checkNow).toBe(0);
      yield* Ref.set(owner, JAN);
      expect(yield* service.checkNow).toBe(5);
      expect(yield* Ref.get(signedOut)).toEqual([
        { agentId: "codex" },
        { agentId: "claude-code" },
        { loginId: "outside-registering" },
        { loginId: "outside-reconnect" },
        { loginId: "outside-expired" },
      ]);
      expect(yield* service.checkNow).toBe(0);
    }),
);

// witness: apps/server/src/zerops/zeropsSignIns.ts | if (kept.kind === "read") return kept.value; → if (kept.kind === "read") return undefined;
it.effect(
  "RH5: An owner change while the Mate is stopped signs out an inherited personal login on the first check after boot, by the signers the Mate recorded before it stopped",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mate-offboarding-" });
      const owner = yield* Ref.make(EVA);
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const boot = Effect.gen(function* () {
        const signIns = yield* signInStoreAt(directory);
        const { signers } = yield* makeProjectSigners.pipe(
          Effect.provideService(ZeropsSignIns, signIns),
        );
        const service = yield* make({
          signers,
          owner: Ref.get(owner),
          signIns,
          logins: Effect.succeed([login("terminal", "authorized"), login("owned", "authorized")]),
          endSignInsOf: () => Effect.void,
          signOut: (target) =>
            Ref.update(signedOut, (current) => [...current, target]).pipe(Effect.as(GONE)),
        });
        return { service, signIns };
      });

      const before = yield* boot;
      yield* before.signIns.save("owned", { by: JAN });
      expect(yield* before.service.checkNow).toBe(0);
      yield* Ref.set(owner, JAN);

      const after = yield* boot;
      expect(yield* after.service.checkNow).toBe(1);
      expect(yield* Ref.get(signedOut)).toEqual([{ loginId: "terminal" }]);
      expect(yield* after.service.checkNow).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | const lost = owner === null ? previous : undefined; → const lost = undefined;
it.effect(
  "RH-OWNER-LOST: An owner HQ takes from the Mate, naming nobody, has their personal logins and those without a recorded signer signed out before another owner is named, also when the Mate was stopped meanwhile; the API key they added goes with them; a colleague's login or API key, one nobody is recorded for and project tokens remain, and an owner HQ has not said signs nobody out",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mate-offboarding-" });
      const owner = yield* Ref.make<typeof EVA | null | undefined>(EVA);
      const meanwhile = yield* Ref.make<typeof EVA | null | undefined>(undefined);
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const boot = Effect.gen(function* () {
        const signIns = yield* signInStoreAt(directory);
        const { signers } = yield* makeProjectSigners.pipe(
          Effect.provideService(ZeropsSignIns, signIns),
        );
        const service = yield* make({
          signers,
          owner: Ref.get(owner),
          signIns,
          logins: Effect.succeed([
            login("evas", "authorized"),
            login("jans", "authorized"),
            login("terminal", "authorized"),
            login("project-token", "authorized", { default: true, agent: "grok", token: true }),
            login("evas-key", "authorized", { kind: "apiKey" }),
            login("jans-key", "authorized", { kind: "apiKey" }),
            login("project-key", "authorized", { kind: "apiKey" }),
          ]),
          endSignInsOf: () => Effect.void,
          signOut: (target) =>
            Effect.andThen(
              Ref.update(signedOut, (current) => [...current, target]),
              Effect.flatMap(Ref.getAndSet(meanwhile, undefined), (next) =>
                next === undefined ? Effect.void : Ref.set(owner, next),
              ),
            ).pipe(Effect.as(GONE)),
        });
        return { service, signIns };
      });

      const before = yield* boot;
      yield* before.signIns.save("evas", { by: EVA });
      yield* before.signIns.save("jans", { by: JAN });
      yield* before.signIns.save("evas-key", { by: EVA });
      yield* before.signIns.save("jans-key", { by: JAN });
      expect(yield* before.service.checkNow).toBe(0);
      yield* Ref.set(owner, undefined);
      expect(yield* before.service.checkNow).toBe(0);

      yield* Ref.set(owner, null);
      const after = yield* boot;
      expect(yield* after.service.checkNow).toBe(3);
      expect(yield* Ref.get(signedOut)).toEqual([
        { loginId: "evas" },
        { loginId: "evas-key" },
        { loginId: "terminal" },
      ]);

      // Lost again while the hand-over to them still signs logins out: theirs go next, not Eva's.
      yield* Ref.set(owner, JAN);
      yield* Ref.set(meanwhile, null);
      yield* after.service.checkNow;
      yield* Ref.set(signedOut, []);
      yield* after.service.checkNow;
      expect(yield* Ref.get(signedOut)).toEqual([
        { loginId: "jans" },
        { loginId: "jans-key" },
        { loginId: "terminal" },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | Effect.catchCause((cause) => → Effect.catch((cause) =>
it.effect(
  "RH-SIGN-OUT-DIES: A login whose sign-out dies, as when settings cannot be written, is not counted, and the person's other logins are signed out all the same",
  () =>
    Effect.gen(function* () {
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const service = yield* make({
        signers: Effect.succeed({ "evas-key": EVA, evas: EVA }),
        owner: Effect.succeed(JAN),
        signIns: yield* memorySignInStore(),
        logins: Effect.succeed([]),
        endSignInsOf: () => Effect.void,
        signOut: (target) =>
          "loginId" in target && target.loginId === "evas-key"
            ? Effect.die(new Error("settings.json: no space left on device"))
            : Ref.update(signedOut, (current) => [...current, target]).pipe(Effect.as(GONE)),
        takeHeard: Effect.succeed({ [EVA]: "left" as const }),
      });
      expect(yield* service.checkNow).toBe(1);
      expect(yield* Ref.get(signedOut)).toEqual([{ loginId: "evas" }]);
    }),
);

/** Eva's Mate, hers in both organizations, with every kind of login; `signIns` outlives a server. */
const movedMate = (input: {
  readonly signIns: SignInStore;
  readonly end?: () => SignOutEnd;
  readonly left?: Array<string>;
  /** Whether each hold of the project's token lasts, in turn. */
  readonly holds?: Array<boolean>;
}) =>
  Effect.gen(function* () {
    let onToken = true;
    const signedOut: Array<string> = [];
    const { signers } = yield* makeProjectSigners.pipe(
      Effect.provideService(ZeropsSignIns, input.signIns),
    );
    const service = yield* make({
      signers,
      owner: Effect.succeed(EVA),
      signIns: input.signIns,
      logins: Effect.sync(() => [
        login("evas-key", "authorized", { kind: "apiKey", signedInBy: EVA }),
        login("terminal", "authorized"),
        login("project", "authorized", { token: onToken }),
      ]),
      ...(input.holds === undefined
        ? {}
        : {
            holdTokens: Effect.sync(() => {
              const lasts = input.holds?.shift() === true;
              if (lasts) onToken = false;
              return lasts;
            }),
          }),
      endSignInsOf: () => Effect.void,
      signOut: (target) =>
        Effect.sync(() => {
          signedOut.push("agentId" in target ? target.agentId : target.loginId);
          return input.end?.() ?? GONE;
        }),
      takeHeard: Effect.succeed({ [EVA]: "may" as const }),
      computers: {
        kept: Effect.succeed([{ id: "studio", person: EVA }]),
        leave: ({ id }) => Effect.sync(() => void input.left?.push(id)),
      },
    });
    /** HQ's welcome names `orgId`; whether a pass ran for it. */
    const welcomed = (orgId: string) =>
      Effect.gen(function* () {
        const pass = yield* service.organizationHeard(orgId);
        if (pass !== undefined) yield* pass;
        yield* turns;
        return pass !== undefined;
      });
    return { ...service, welcomed, signedOut };
  });

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (last === undefined || last === orgId) return undefined; → if (last !== orgId) return undefined;
it.effect(
  "RH-ORG: Another organization at HQ's welcome ends every login a person made, the owner's too, with API keys and computers, once; the first one named and the same again end none, and a login on a token is not signed out as a person's; breaks: a Mate in its new organization works on the accounts of the old one, or a restart signs everyone out",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mate-organization-" });
      const left: Array<string> = [];
      const started = Effect.flatMap(signInStoreAt(directory), (signIns) =>
        movedMate({ signIns, left }),
      );
      const before = yield* started;
      yield* (yield* signInStoreAt(directory)).save("claude-code", { by: EVA });
      expect(yield* before.welcomed("org-1")).toBe(false);
      const restarted = yield* started;
      expect(yield* restarted.welcomed("org-1")).toBe(false);
      yield* restarted.checkNow;
      expect([...restarted.signedOut, ...left]).toEqual([]);

      yield* TestClock.adjust("1 minute");
      expect(yield* restarted.welcomed("org-2")).toBe(true);
      expect([...restarted.signedOut].sort()).toEqual(["claude-code", "evas-key", "terminal"]);
      expect(left).toEqual(["studio"]);
      expect(yield* restarted.welcomed("org-2")).toBe(false);
      expect(yield* (yield* started).welcomed("org-2")).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (move !== undefined && held) { → if (move !== undefined) {
it.effect(
  "RH-ORG-TOKEN: The project's token is held before the logins are read, so the account under it is signed out too, and a move whose hold did not last is taken up again at the next welcome; breaks: the old organization's token, or the account it stood over, works on in the new one",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const holds = [false, true, true];
      const mate = yield* movedMate({ signIns, holds });
      yield* mate.welcomed("org-1");
      expect(holds.length).toBe(3);
      yield* mate.welcomed("org-2");
      expect(yield* signIns.organization).toBe("org-1");
      expect(mate.signedOut).not.toContain("project");
      yield* mate.welcomed("org-2");
      expect(yield* signIns.organization).toBe("org-2");
      expect(mate.signedOut).toContain("project");
      yield* mate.welcomed("org-2");
      expect(holds).toEqual([true]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (item.because === "other-organization") return item; → if (false) return item;
it.effect(
  "RH-ORG-OWED: A login a move could not sign out stays owed though HQ says its person may and names them the owner, until they sign in again; breaks: one failed sign-out leaves the old organization's account in the new one, or a fresh sign-in is taken away",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      const mate = yield* movedMate({ signIns, end: () => STAYS });
      yield* signIns.save("claude-code", { by: EVA });
      yield* mate.welcomed("org-1");
      yield* TestClock.adjust("1 minute");
      yield* mate.welcomed("org-2");
      yield* mate.checkNow;
      const owedLogins = Effect.map(signIns.owed, (owed) => owed.map((item) => item.login).sort());
      expect(yield* owedLogins).toEqual(["claude-code", "evas-key", "terminal"]);
      yield* TestClock.adjust("1 minute");
      yield* signIns.save("claude-code", { by: EVA });
      yield* mate.checkNow;
      expect(yield* owedLogins).toEqual(["evas-key", "terminal"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (!signedInThere) owe( → if (true) owe(
it.effect(
  "RH-ORG-DIES: A server that dies before it keeps what a move owes repeats the pass at its next welcome, and a sign-in made after a welcome stays through its pass; breaks: a crash leaves the old organization's accounts signed in, or the first sign-in in the new one is lost",
  () =>
    Effect.gen(function* () {
      const signIns = yield* memorySignInStore();
      yield* signIns.save("claude-code", { by: EVA });
      yield* signIns.rememberOrganization("org-1");
      yield* TestClock.adjust("1 minute");
      const dying = yield* movedMate({ signIns: { ...signIns, keepOwed: () => Effect.never } });
      const pass = yield* Effect.forkChild(dying.welcomed("org-2"));
      yield* turns;
      yield* Fiber.interrupt(pass);
      expect(dying.signedOut).toEqual([]);

      const after = yield* movedMate({ signIns });
      const repeated = yield* after.organizationHeard("org-2");
      yield* TestClock.adjust("1 second");
      yield* signIns.save("claude-code", { by: EVA });
      yield* repeated ?? Effect.die("the move is forgotten");
      expect([...after.signedOut].sort()).toEqual(["evas-key", "terminal"]);
      expect(yield* signIns.organization).toBe("org-2");
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | person === undefined || → person === null ||
it.effect(
  "RH-COMPUTER: A connected computer leaves with its person: when the Mate is handed over or loses its owner, and when HQ says they left; a word that names the same owner again keeps it, and one that names nobody stays and is made nobody's",
  () =>
    Effect.gen(function* () {
      const about = {
        name: "Studio",
        system: "mac",
        version: "27.0",
        confined: true,
        apps: "on",
        missing: [],
      } as const;
      const owner = yield* Ref.make<typeof EVA | null | undefined>(undefined);
      const heard = yield* Ref.make<Record<string, "left" | "no_access">>({});
      const kept = yield* Ref.make<ReadonlyArray<ComputerRecord>>([]);
      const stuck = yield* Ref.make(false);
      const signIns = yield* memorySignInStore();
      const connected = (id: string, person?: string | null) =>
        Ref.update(kept, (all) => [
          ...all,
          { id, computer: about, ...(person === undefined ? {} : { person }) },
        ]);
      const service = yield* make({
        signers: Effect.succeed({}),
        owner: Ref.get(owner),
        signIns,
        logins: Effect.succeed([]),
        endSignInsOf: () => Effect.void,
        signOut: () => Effect.succeed(GONE),
        takeHeard: Ref.getAndSet(heard, {}),
        computers: {
          kept: Ref.get(kept),
          leave: ({ id }) =>
            Effect.flatMap(Ref.get(stuck), (full) =>
              full
                ? Effect.die("the disk is full")
                : Ref.update(kept, (all) => all.filter((one) => one.id !== id)),
            ),
        },
      });
      const after = (next: typeof EVA | null | undefined) =>
        Effect.gen(function* () {
          yield* Ref.set(owner, next);
          yield* service.checkNow;
          yield* turns;
          return (yield* Ref.get(kept)).map(({ id, person }) => [id, person] as const);
        });
      const old = ["old", undefined] as const;

      yield* connected("old");
      yield* connected("nobody", null);
      yield* connected("evas", EVA);
      // Nothing is judged before HQ first names an owner.
      expect(yield* after(undefined)).toEqual([old, ["nobody", null], ["evas", EVA]]);
      expect(yield* after(EVA)).toEqual([old, ["evas", EVA]]);
      expect(yield* after(EVA)).toEqual([old, ["evas", EVA]]);
      // One that cannot leave at once leaves at the next pass, and the logins' hand-over is over.
      yield* connected("jans", JAN);
      yield* Ref.set(stuck, true);
      expect(yield* after(JAN)).toEqual([old, ["evas", EVA], ["jans", JAN]]);
      expect(yield* signIns.offboardedOwner).toBe(JAN);
      yield* Ref.set(stuck, false);
      expect(yield* after(JAN)).toEqual([old, ["jans", JAN]]);
      // Without an owner, for anyone the project opens for.
      expect(yield* after(null)).toEqual([old]);
      yield* connected("meanwhile", null);
      expect(yield* after(null)).toEqual([old, ["meanwhile", null]]);
      expect(yield* after(EVA)).toEqual([old]);
      yield* connected("evas", EVA);
      yield* Ref.set(heard, { [EVA]: "left" } as Record<string, "left">);
      expect(yield* after(EVA)).toEqual([old]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | Effect.forkDetach, → Effect.asVoid,
it.effect(
  "RH-COMPUTER-SLOW: A computer slow to answer holds no pass: an owner HQ names and takes back meanwhile is seen, and only their API key goes",
  () =>
    Effect.gen(function* () {
      const owner = yield* Ref.make<typeof EVA | null>(EVA);
      const answered = yield* Deferred.make<void>();
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const heard = yield* Ref.make<Record<string, "left">>({});
      const signers = yield* Ref.make<Record<string, ZeropsUserId>>({
        codex: ZeropsUserId.make("xena"),
        "evas-key": EVA,
        "jans-key": JAN,
      });
      const service = yield* make({
        signers: Ref.get(signers),
        owner: Ref.get(owner),
        signIns: yield* memorySignInStore(),
        logins: Effect.succeed([
          login("evas-key", "authorized", { kind: "apiKey", signedInBy: EVA }),
          login("jans-key", "authorized", { kind: "apiKey", signedInBy: JAN }),
        ]),
        // Handed over to Jan while the login of someone who left is signed out.
        endSignInsOf: () => Effect.void,
        signOut: (target) =>
          Effect.andThen(
            Ref.update(signedOut, (current) => [...current, target]),
            "agentId" in target
              ? Effect.andThen(
                  Ref.set(signers, { "evas-key": EVA, "jans-key": JAN }),
                  Ref.set(owner, JAN),
                )
              : Effect.void,
          ).pipe(Effect.as(GONE)),
        takeHeard: Ref.getAndSet(heard, {}),
        computers: {
          kept: Effect.succeed([
            {
              id: "evas",
              person: EVA,
              computer: {
                name: "Studio",
                system: "mac",
                version: "27.0",
                confined: true,
                apps: "on",
                missing: [],
              },
            },
          ]),
          leave: () => Deferred.await(answered),
        },
      });
      yield* service.checkNow;
      yield* Ref.set(heard, { xena: "left" } as Record<string, "left">);
      const first = yield* Effect.forkChild(service.checkNow);
      yield* turns;
      // Woken by Jan's name, then HQ names nobody.
      const second = yield* Effect.forkChild(service.checkNow);
      yield* turns;
      yield* Ref.set(owner, null);
      yield* Deferred.succeed(answered, undefined);
      yield* Fiber.join(first);
      yield* Fiber.join(second);
      yield* service.checkNow;
      expect(yield* Ref.get(signedOut)).toEqual([{ agentId: "codex" }, { loginId: "jans-key" }]);
    }),
);
