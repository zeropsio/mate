import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { ZeropsLogin } from "@t3tools/contracts";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Ref from "effect/Ref";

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

// witness: apps/server/src/zerops/ZeropsOffboarding.ts | if (login.state === "not-authorized" || signer === newOwner) continue; → if (true) continue;
it.effect(
  "RH4: On hand-over every personal login still present or marked on the project and not signed in by the new owner, including a credential without a recorded signer, is signed out once; the new owner's login, project tokens, API keys and an absent login remain",
  () =>
    Effect.gen(function* () {
      const owner = yield* Ref.make(EVA);
      const signIns = yield* memorySignInStore();
      yield* signIns.heard({});
      const signedOut = yield* Ref.make<ReadonlyArray<SignOutTarget>>([]);
      const logins = [
        login("claudeAgent", "authorized", { default: true }),
        login("outside-registering", "registering"),
        login("outside-reconnect", "reconnect"),
        login("outside-expired", "needs-reauth"),
        login("absent", "not-authorized"),
        login("mine", "authorized", { signedInBy: JAN }),
        login("project-token", "authorized", { default: true, agent: "cursor", token: true }),
        login("project-key", "authorized", { kind: "apiKey" }),
      ];
      const service = yield* make({
        signers: Effect.succeed({ codex: EVA }),
        owner: Ref.get(owner),
        signIns,
        logins: Effect.succeed(logins),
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
  "RH5: An owner change while the Mate is stopped signs out an inherited personal login once HQ names the new owner and supplies its signers after boot",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "mate-offboarding-" });
      const owner = yield* Ref.make<typeof EVA | null>(EVA);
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
          signOut: (target) => Ref.update(signedOut, (current) => [...current, target]),
        });
        return { service, signIns };
      });

      const before = yield* boot;
      expect(yield* before.service.checkNow).toBe(0);
      yield* Ref.set(owner, null);
      expect(yield* before.service.checkNow).toBe(0);
      yield* Ref.set(owner, JAN);

      const after = yield* boot;
      expect(yield* after.service.checkNow).toBe(0);
      yield* after.signIns.heard({ owned: JAN });
      expect(yield* after.service.checkNow).toBe(1);
      expect(yield* Ref.get(signedOut)).toEqual([{ loginId: "terminal" }]);
      expect(yield* after.service.checkNow).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
