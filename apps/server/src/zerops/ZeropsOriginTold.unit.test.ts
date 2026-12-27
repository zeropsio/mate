import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { ConversationId, type RejectionReason } from "@t3tools/contracts";

import { unkeptRefusal } from "../engine/MateEngine.ts";
import { makeOriginTold, type OriginToldDeps } from "./ZeropsOriginTold.ts";

const a = ConversationId.make("a");
const b = ConversationId.make("b");
const origin = { url: "https://github.com/acme/kiln", mode: "github", main: "copied" };

const tell = (
  listed: { conversationIds: ReadonlyArray<ConversationId>; complete: boolean },
  refuses?: ConversationId,
  refusal?: RejectionReason,
) => {
  const told: Array<string> = [];
  const deps: OriginToldDeps = {
    asks: (repo, url) =>
      Effect.succeed(
        repo === "app" && url === origin.url ? listed : { conversationIds: [], complete: true },
      ),
    unkept: unkeptRefusal,
    deliver: (conversationId, command, commandId) =>
      conversationId === refuses
        ? refusal === undefined
          ? Effect.fail({ message: "unrecorded" })
          : Effect.succeed({ _tag: "Rejected", rejection: { reason: refusal } })
        : Effect.sync(() => {
            told.push(`${commandId} ${command.repo} ${command.origin?.main}`);
            return { _tag: "Accepted", seq: 1 };
          }),
  };
  return Effect.map(
    makeOriginTold(deps)({ repo: "app", origin, delivery: "d1" as never }),
    (ack) => ({
      ack,
      told,
    }),
  );
};

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | let recorded = complete; → let recorded = true;
it.effect(
  "RH-ORIGINTOLD: HQ's origin delivery is told to every conversation holding an ask of its repository, each under one id of the delivery and the conversation, and may be acked only once each one recorded it and every record was read; breaks: an answer waits on a tab, a delivery told again acts twice, or one a conversation missed is acked and lost",
  () =>
    Effect.gen(function* () {
      const all = yield* tell({ conversationIds: [a, b], complete: true });
      assert.deepStrictEqual(all, {
        ack: true,
        told: ["origin:d1:a app copied", "origin:d1:b app copied"],
      });
      assert.strictEqual((yield* tell({ conversationIds: [a], complete: false })).ack, false);
      const missed = yield* tell({ conversationIds: [a, b], complete: true }, a);
      assert.deepStrictEqual(missed, { ack: false, told: ["origin:d1:b app copied"] });
    }),
);

// witness: apps/server/src/zerops/ZeropsOriginTold.ts | return unkept === undefined → return true
it.effect(
  "RH-ORIGINUPDATE: An origin told while the Mate drains for an update is not acked, and one a conversation refuses for good is; breaks: the answer is lost to the update, or told again on every link",
  () =>
    Effect.gen(function* () {
      const both = { conversationIds: [a, b], complete: true };
      assert.strictEqual((yield* tell(both, a, "unknown")).ack, false);
      assert.strictEqual((yield* tell(both, a, "archived")).ack, true);
    }),
);
