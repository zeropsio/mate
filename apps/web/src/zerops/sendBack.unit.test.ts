import type { OperationProgress } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { sendBackOf, sendBackUntilAnswered } from "./sendBack";

const refused = (code: string): OperationProgress => ({
  stage: "refused",
  reason: "HQ's reason",
  code,
});

// witness: apps/web/src/zerops/sendBack.ts | if (!input.ready()) { → if (false) {
it("CDS-SENDBACK: A change goes back once HQ can be written to, again while HQ has not answered, and a refusal its person should know is said; breaks: right after a reload HQ is not read yet and never hears of it", async () => {
  const lost: OperationProgress = { stage: "unsent", next: "send-again" };
  const accepted: OperationProgress = { stage: "accepted", operationId: "op-1" };
  const cells: ReadonlyArray<readonly [ReadonlyArray<OperationProgress>, string | undefined]> = [
    [[accepted], undefined],
    [[lost, accepted], undefined],
    [[refused("forbidden")], "HQ's reason"],
  ];
  for (const [answers, said] of cells) {
    const left = [...answers];
    let waits = 0;
    const why = await sendBackUntilAnswered({
      open: () => true,
      ready: () => waits >= 2,
      press: async () => {
        expect(waits).toBeGreaterThanOrEqual(2);
        return { progress: left.shift()! };
      },
      pause: async () => void (waits += 1),
    });
    expect([why, left]).toEqual([said, []]);
  }
  let pressed = false;
  await sendBackUntilAnswered({
    open: () => false,
    ready: () => true,
    press: async () => ((pressed = true), { progress: accepted }),
    pause: async () => undefined,
  });
  expect(pressed).toBe(false);
});

// witness: apps/web/src/zerops/sendBack.ts | const OVER = new Set(["revision_moved", "draft_not_ready"]); → const OVER = new Set<string>();
it("CDS-SENDBACKOVER: A change that moved on or was sent back already says nothing; breaks: a change sent back already is said to have failed", async () => {
  const said = [];
  for (const code of ["revision_moved", "draft_not_ready"])
    said.push(
      await sendBackUntilAnswered({
        open: () => true,
        ready: () => true,
        press: async () => ({ progress: refused(code) }),
        pause: async () => undefined,
      }),
    );
  expect(said).toEqual([undefined, undefined]);
});

// witness: apps/web/src/zerops/sendBack.ts |   if (write.kind !== "send-back-draft") return undefined; →
it("CDS-SENDBACKOF: What a message keeps of the offer is the Send back of the revision on screen, and of nothing else; breaks: another act of the change goes with the person's words", () => {
  const link = { appId: "app-1", number: 7 };
  const pin = { expectedHeads: { web: "a".repeat(40) }, expectedText: "text-1" };
  const back = { press: "send-back", write: { kind: "send-back-draft", link, ...pin } } as const;
  expect(sendBackOf(back, "org-1")).toEqual({ ...back.write, orgId: "org-1" });
  expect(sendBackOf(back, null)).toBeUndefined();
  const drop = { press: "drop", write: { kind: "close-reviewed-change", link, ...pin } } as const;
  expect(sendBackOf(drop, "org-1")).toBeUndefined();
});
