import type { OperationProgress } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import {
  sendBackAnswer,
  sendBackNoteKey,
  sendBackOf,
  sendBackUntilAnswered,
  setSendBackNote,
  useSendBackNotes,
} from "./sendBack";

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
    [[{ stage: "uncertain", next: "asking-owner" }, accepted], undefined],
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

// witness: apps/web/src/zerops/sendBack.ts | draftMoved(progress.code) → false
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

// witness: apps/web/src/zerops/sendBack.ts | link.number, heads, expectedText → link.number, heads
it("CDS-SENDBACKNOTE: Reopening Send back restores the note for that change and revision until cancelled or sent; breaks: leaving the review loses the note or shows it on another revision", () => {
  const link = { appId: "app-1", number: 7 };
  const expectedHeads = { web: "a".repeat(40), api: "b".repeat(40) };
  const write = { kind: "send-back-draft" as const, link, expectedHeads, expectedText: "v1" };
  const key = (revision = write, org = "org-1") =>
    sendBackNoteKey({ press: "send-back", write: revision }, org)!;
  const text = "  Keep the heading.\n";
  setSendBackNote(key(), text);
  const notes = useSendBackNotes.getState();
  for (const other of [
    key(write, "org-2"),
    key({ ...write, link: { ...link, number: 8 } }),
    key({ ...write, expectedHeads: { ...expectedHeads, web: "c".repeat(40) } }),
    key({ ...write, expectedText: "v2" }),
  ]) {
    expect(notes.get(other)).toBeUndefined();
  }
  const { web, api } = expectedHeads;
  expect(notes.get(key({ ...write, expectedHeads: { api, web } }))?.text).toBe(text);
  const send = () =>
    sendBackAnswer({ press: "send-back", write: { ...write, note: text.trim() } }, "org-1")!;
  send()(refused("forbidden"));
  expect(useSendBackNotes.getState().get(key())?.text).toBe(text);
  const accepted = { stage: "accepted", operationId: "op-1" } as const;
  const answered = send();
  setSendBackNote(key(), "Keep both headings.");
  answered(accepted);
  expect(useSendBackNotes.getState().get(key())?.text).toBe("Keep both headings.");
  setSendBackNote(key(), "");
  expect(useSendBackNotes.getState().has(key())).toBe(false);
  setSendBackNote(key(), text);
  send()(accepted);
  expect(useSendBackNotes.getState().has(key())).toBe(false);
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

// witness: apps/web/src/zerops/sendBack.ts | progress.stage !== "unsent" && receipt.kind !== "not-sent" → receipt.kind !== "retry" && receipt.kind !== "not-sent"
it("CDS-SENDBACKLOST: A lost Send back cannot become another message or a new press", async () => {
  let sends = 0;
  await sendBackUntilAnswered({
    open: () => sends < 2,
    ready: () => true,
    pause: async () => {},
    press: async () => {
      sends++;
      return { progress: { stage: "uncertain", next: "ask-owner-again" } };
    },
  });
  expect(sends).toBe(1);
});
