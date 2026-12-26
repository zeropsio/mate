import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { ZeropsLogin } from "@t3tools/contracts";
import { VoiceError, ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { make as makeVoiceKeys, type StoredVoiceKey } from "../voice/VoiceKeys.ts";
import { make } from "./ZeropsOffboarding.ts";
import { make as makeProjectSigners } from "./ZeropsProjectSigners.ts";
import type { SignOutTarget } from "./ZeropsSignOut.ts";
import { memorySignInStore, signInStoreAt, ZeropsSignIns } from "./zeropsSignIns.ts";

const EVA = ZeropsUserId.make("eva");
const JAN = ZeropsUserId.make("jan");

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
        signOut: (target) => Ref.update(signedOut, (current) => [...current, target]),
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

// witness: apps/server/src/zerops/zeropsSignIns.ts | Effect.flatMap(decodeOwner), → Effect.as(undefined),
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
          signOut: (target) => Ref.update(signedOut, (current) => [...current, target]),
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
          signOut: (target) => Ref.update(signedOut, (current) => [...current, target]),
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
            : Ref.update(signedOut, (current) => [...current, target]),
        takeHeard: Effect.succeed({ [EVA]: "left" as const }),
      });
      expect(yield* service.checkNow).toBe(1);
      expect(yield* Ref.get(signedOut)).toEqual([{ loginId: "evas" }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | (owner !== undefined && !ownsMate(owner, voiceHolder)) || → false ||
it.effect(
  "RH-VOICE: The voice key leaves with its person: any pass removes a key kept for someone HQ does not name the owner, also after a removal that failed, and when HQ says they left; before HQ first sent an owner none is removed",
  () =>
    Effect.gen(function* () {
      const owner = yield* Ref.make<typeof EVA | null | undefined>(undefined);
      const holder = yield* Ref.make<string | undefined>(`zerops-user:${EVA}`);
      const removed = yield* Ref.make(0);
      const heard = yield* Ref.make<Record<string, "left" | "no_access">>({});
      const service = yield* make({
        signers: Effect.succeed({}),
        owner: Ref.get(owner),
        signIns: yield* memorySignInStore(),
        logins: Effect.succeed([]),
        endSignInsOf: () => Effect.void,
        signOut: () => Effect.succeed(true),
        takeHeard: Ref.getAndSet(heard, {}),
        voiceKey: { holder: Ref.get(holder), remove: Ref.update(removed, (n) => n + 1) },
      });
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(0);
      yield* Ref.set(owner, EVA);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(0);
      yield* Ref.set(holder, `zerops-user:${JAN}`);
      yield* Ref.set(owner, JAN);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(0);
      yield* Ref.set(holder, `zerops-user:${EVA}`);
      yield* Ref.set(owner, EVA);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(0);
      yield* Ref.set(owner, JAN);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(1);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(2);
      yield* Ref.set(owner, null);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(3);
      yield* Ref.set(owner, EVA);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(3);
      const left: Record<string, "left" | "no_access"> = { [EVA]: "left" };
      yield* Ref.set(heard, left);
      yield* service.checkNow;
      expect(yield* Ref.get(removed)).toBe(4);
    }),
);

// witness: apps/server/src/voice/VoiceKeys.ts | keptFor: Effect.map(store.read, → keptFor: Effect.map(Effect.map(SubscriptionRef.get(state), (now) => now.stored),
it.effect(
  "RH-VOICE-UNREAD: A key the start could not read is still removed when the Mate is handed over; while it cannot be read then either, it stays kept, the logins are signed out all the same, and the next pass removes it",
  () =>
    Effect.gen(function* () {
      const kept = yield* Ref.make(
        Option.some<StoredVoiceKey>({
          key: "sk-test-key",
          addedBy: `zerops-user:${EVA}`,
          addedAt: "2026-12-21T20:00:00.000Z",
          language: "cs",
        }),
      );
      const unread = yield* Ref.make(true);
      const keys = yield* makeVoiceKeys({
        tidy: Effect.void,
        read: Effect.flatMap(Ref.get(unread), (fails) =>
          fails
            ? Effect.fail(new VoiceError({ refusal: "storage-failed", detail: "sudo timed out" }))
            : Ref.get(kept),
        ),
        write: (stored) => Ref.set(kept, Option.some(stored)),
        remove: Ref.set(kept, Option.none()),
      });
      const signedOut = yield* Ref.make(0);
      const service = yield* make({
        signers: Effect.succeed({ "claude-code": EVA }),
        owner: Effect.succeed(JAN),
        signIns: yield* memorySignInStore(),
        logins: Effect.succeed([]),
        endSignInsOf: () => Effect.void,
        signOut: () =>
          Effect.as(
            Ref.update(signedOut, (n) => n + 1),
            true,
          ),
        takeHeard: Effect.succeed({ [EVA]: "left" as const }),
        voiceKey: { holder: keys.keptFor, remove: keys.remove },
      });
      yield* service.checkNow;
      expect(Option.isSome(yield* Ref.get(kept))).toBe(true);
      expect(yield* Ref.get(signedOut)).toBe(1);
      yield* Ref.set(unread, false);
      yield* service.checkNow;
      expect(Option.isNone(yield* Ref.get(kept))).toBe(true);
    }),
);
