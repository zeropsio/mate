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

// witness: apps/server/src/engine/domain/decide.runs.ts | ...(run.principal.kind === "mate" ? { serving: run.principal.messageId } : {}), → ...{},
it("ED-SERVING: A run serving an HQ Mate message sends its turn naming that message, and a person's run names none; breaks: the agent's ask to another Mate joins the chain of a message it does not serve, and HQ refuses it as too many hops (2026-12-20)", () => {
  const mate = play([{ command: send("Fido asks"), by: fido }, prepared(1), opened(1)]);
  expect(servingOf(mate)).toEqual([fido.kind === "mate" ? fido.messageId : ""]);
  const person = play([send("go"), prepared(1), opened(1)]);
  expect(servingOf(person)).toEqual([undefined]);
});
