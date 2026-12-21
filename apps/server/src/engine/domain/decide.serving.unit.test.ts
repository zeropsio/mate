import { expect, it } from "vite-plus/test";
import type { Principal } from "@t3tools/contracts";
import type { EffectDraft } from "./command.ts";
import { opened, play, prepared, send } from "../testing/scene.ts";

const fido: Principal = {
  kind: "mate",
  messageId: "5e6ea4bc-0000-4000-8000-000000000001",
  ownerUserId: "ana",
} as Principal;
const servingOf = (scene: { readonly effects: ReadonlyArray<EffectDraft> }) =>
  scene.effects.flatMap((effect) =>
    effect.kind === "provider.send" ? [(effect.payload as { serving?: string }).serving] : [],
  );
const asksOf = (scene: { readonly effects: ReadonlyArray<EffectDraft> }) =>
  scene.effects.flatMap((effect) =>
    effect.kind === "provider.send"
      ? [(effect.payload as { servingAsk?: true }).servingAsk === true]
      : [],
  );
const fromFido = (kind: "ask" | "answer") => ({
  from: {
    kind: "mate" as const,
    message: {
      id: fido.kind === "mate" ? fido.messageId : "",
      kind,
      from: { projectId: "p-fido", projectName: "Shop", mateName: "Fido" },
    },
  },
});

// witness: apps/server/src/engine/domain/decide.runs.ts | ...(run.principal.kind === "mate" ? { serving: run.principal.messageId } : {}), → ...{},
it("ED-SERVING: A run serving an HQ Mate message sends its turn naming that message, and a person's run names none; breaks: the agent's ask to another Mate joins the chain of a message it does not serve, and HQ refuses it as too many hops (2026-12-20)", () => {
  const mate = play([{ command: send("Fido asks"), by: fido }, prepared(1), opened(1)]);
  expect(servingOf(mate)).toEqual([fido.kind === "mate" ? fido.messageId : ""]);
  const person = play([send("go"), prepared(1), opened(1)]);
  expect(servingOf(person)).toEqual([undefined]);
});

// witness: apps/server/src/engine/domain/decide.runs.ts | run.personBody.from.message.kind === "ask" → run.personBody.from.message.kind !== "ask"
it("ED-SERVING-ASK: A run answering another Mate's ask says so beside the message it serves, and a run woken by a Mate's answer names its message only; breaks: zcp takes a start for a person who is at the keyboard and was never asked (review of b88)", () => {
  const ask = play([
    { command: send("Fido asks", fromFido("ask")), by: fido },
    prepared(1),
    opened(1),
  ]);
  expect(asksOf(ask)).toEqual([true]);
  const answer = play([
    { command: send("Fido answers", fromFido("answer")), by: fido },
    prepared(1),
    opened(1),
  ]);
  expect(servingOf(answer)).toEqual([fido.kind === "mate" ? fido.messageId : ""]);
  expect(asksOf(answer)).toEqual([false]);
});
