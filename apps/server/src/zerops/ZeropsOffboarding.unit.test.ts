import { expect, it } from "@effect/vitest";
import type { ZeropsLogin } from "@t3tools/contracts";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

import { make } from "./ZeropsOffboarding.ts";
import type { SignOutTarget } from "./ZeropsSignOut.ts";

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
  "RH+3: On hand-over every personal login still present or marked on the project and not signed in by the new owner, including one signed in outside Mate, is signed out once; the new owner's login, project tokens, API keys and an absent login remain",
  () =>
    Effect.gen(function* () {
      const owner = yield* Ref.make(EVA);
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
