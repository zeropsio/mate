import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { ZeropsUserId } from "@t3tools/contracts";
import { encodeVaultRestartAsk } from "@t3tools/shared/mateLink";

import { makeVaultRestarted } from "./ZeropsVaultRestarted.ts";

const ASK = encodeVaultRestartAsk({
  conversationId: "c-moss",
  requestId: "c-moss/r/1/q/1",
  names: { "s-api": "api" },
})!;
const TOLD = {
  ask: ASK,
  projectId: "p-own",
  keys: ["STRIPE_SECRET_KEY"],
  restarted: ["s-api"],
  stopped: [],
  failed: null,
  by: "u-mara",
  delivery: "d-1",
};

/** What the delivery does under owner `owner`: whether it acks and what it told the engine. */
const run = (
  owner: string | null | undefined,
  ends: "accepted" | "rejected" | "fails" = "accepted",
  told: typeof TOLD = TOLD,
) => {
  const said: Array<unknown> = [];
  return makeVaultRestarted({
    owner: Effect.succeed(typeof owner === "string" ? ZeropsUserId.make(owner) : owner),
    projectId: "p-own",
    deliver: (conversationId, command, commandId, principal) =>
      ends === "fails"
        ? Effect.fail({ message: "store down" })
        : Effect.sync(() => {
            said.push({ conversationId, command, commandId, principal });
            return { _tag: ends === "rejected" ? "Rejected" : "Accepted" };
          }),
  })(told).pipe(Effect.map((acked) => ({ acked, said })));
};

// witness: apps/server/src/zerops/ZeropsVaultRestarted.ts | ownProject: told.projectId === deps.projectId, → ownProject: true,
it.effect(
  "RH-VAULTRESTARTED: HQ's vault-restarted is told to the conversation its ask names, as the person who saved when that person may act there, with the services' names the ask carried, and acked once recorded; another person's, or restarts this Mate's card did not name, are acked untold; one the engine refused or could not record is left for the next link; breaks: a save's restarts answer the ask only while its tab stays open",
  () =>
    Effect.gen(function* () {
      expect(yield* run("u-mara")).toEqual({
        acked: true,
        said: [
          {
            conversationId: "c-moss",
            command: {
              _tag: "VaultRestartedTold",
              requestId: "c-moss/r/1/q/1",
              projectId: "p-own",
              ownProject: true,
              keys: ["STRIPE_SECRET_KEY"],
              restarted: ["s-api"],
              stopped: [],
              failed: null,
              names: { "s-api": "api" },
            },
            commandId: "vault-restarted:d-1",
            principal: { kind: "person", subject: "zerops-user:u-mara" },
          },
        ],
      });
      expect(yield* run("u-olga")).toEqual({ acked: true, said: [] });
      expect(yield* run("u-mara", "accepted", { ...TOLD, ask: "not ours" })).toEqual({
        acked: true,
        said: [],
      });
      const elsewhere = yield* run("u-mara", "accepted", { ...TOLD, projectId: "p-stage" });
      expect(elsewhere.said).toMatchObject([{ command: { ownProject: false } }]);
      expect((yield* run("u-mara", "rejected")).acked).toBe(false);
      expect((yield* run("u-mara", "fails")).acked).toBe(false);
    }),
);

// witness: packages/shared/src/mateLink.ts | if (named.length <= VAULT_RESTART_ASK_MAX) return named; → return named;
it("RH-VAULTRESTARTASK: the ask a save's restarts carry fits HQ's 256 characters, leaving the names out when they do not fit and naming nothing when even the ask does not; breaks: HQ refuses the start as invalid/tell", () => {
  const long = Object.fromEntries(
    Array.from({ length: 12 }, (_, at) => [`service-id-${at}-xxxxxxxxxx`, `host${at}`]),
  );
  const bare = encodeVaultRestartAsk({ conversationId: "c", requestId: "c/r/1/q/1", names: long });
  expect(bare).toBe(JSON.stringify({ c: "c", r: "c/r/1/q/1" }));
  expect(
    encodeVaultRestartAsk({ conversationId: "c".repeat(300), requestId: "r", names: {} }),
  ).toBeNull();
});
