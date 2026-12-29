import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { HELD_SEND_WAIT_MS } from "../../composerHeldSends";
import {
  heldSettingsKey,
  LEFT_SEND_WHY,
  leftQueuedStep,
  leftSendSettings,
  leftSendStep,
} from "./leftSend.logic";

type Facts = Parameters<typeof leftSendStep>[0];
type Route = NonNullable<Facts["route"]>;
const route = (kind: Route["kind"], why = "") => ({ kind, why }) as unknown as Route;
const READY: Facts = {
  readOnly: false,
  uploadFailed: false,
  attachmentsWait: false,
  route: route("turn"),
  question: false,
  unreadMs: 0,
};

// The table of the decision: a send whose person left, in every state its conversation can stand in.
const CELLS: ReadonlyArray<readonly [state: string, facts: Partial<Facts>, end: string]> = [
  ["its conversation is read, nothing runs", {}, "go"],
  ["a run is at work", { route: route("queue") }, "go"],
  ["it is a crewmate's conversation", { route: route("crew") }, "go"],
  ["the link or the conversation is on its way", { route: null }, "wait"],
  [
    "still not read after a minute",
    { route: null, unreadMs: HELD_SEND_WAIT_MS + 1 },
    LEFT_SEND_WHY.late,
  ],
  ["a picture is still uploading", { attachmentsWait: true }, "wait"],
  ["a picture did not upload", { uploadFailed: true }, LEFT_SEND_WHY.upload],
  [
    "the Mate asks something",
    { route: route("refused", "Answer first."), question: true },
    "Answer first.",
  ],
  [
    "it asks while a picture uploads",
    { route: route("refused", "Answer first."), question: true, attachmentsWait: true },
    "Answer first.",
  ],
  ["the Mate cannot take it", { route: route("refused", "Signed out.") }, "Signed out."],
  ["the reader may not write to it", { readOnly: true, route: null }, LEFT_SEND_WHY["read-only"]],
  ["the words are the composer's own command", { route: route("mcp") }, LEFT_SEND_WHY.command],
];

// witness: apps/web/src/components/chat/leftSend.logic.ts | input.unreadMs > HELD_SEND_WAIT_MS ? → false ?
it("CS-LEFTSENDSTATES: A send whose person left goes, waits, or is given back with why, one answer in each state; breaks: it is lost unsaid, or answers a question nobody saw", () => {
  const said = (step: ReturnType<typeof leftSendStep>) =>
    typeof step === "string" ? step : step.back;
  expect(
    CELLS.map(([state, facts]) => `${state}: ${said(leftSendStep({ ...READY, ...facts }))}`),
  ).toEqual(CELLS.map(([state, , end]) => `${state}: ${end}`));
});

// witness: apps/web/src/components/chat/leftSend.logic.ts | modelSelection: pressed?.[0] ?? thread.modelSelection → modelSelection: thread.modelSelection
it("CS-LEFTSENDSETTINGS: It goes with the model and mode of its press where those were kept, else the conversation's; breaks: a send goes to another model than the person chose", () => {
  const model = (name: string) => ({
    instanceId: ProviderInstanceId.make("claudeAgent"),
    model: name,
  });
  const thread = { modelSelection: model("opus"), runtimeMode: "full-access" as const };
  const pressed = heldSettingsKey(model("sonnet"), "approval-required");
  expect(leftSendSettings({ settingsKey: pressed }, thread)).toEqual({
    modelSelection: model("sonnet"),
    runtimeMode: "approval-required",
  });
  expect(leftSendSettings({ settingsKey: null }, thread)).toEqual(thread);
});

// witness: apps/web/src/components/chat/leftSend.logic.ts | input.blocked || input.nowMs < (input.againAt ?? 0) → input.blocked
it("CS-LEFTQUEUEDSTEP: A message that goes again by itself while its person is elsewhere waits for its time, its Mate, what the Mate asks and its attachments, and a crew's waits for its page; breaks: it never goes, answers a question nobody saw, or a crew's lead reads it twice", () => {
  const ready: Parameters<typeof leftQueuedStep>[0] = {
    againAt: 10,
    nowMs: 10,
    blocked: false,
    uploadFailed: false,
    attachmentsWait: false,
    route: route("turn"),
  };
  const cells: ReadonlyArray<readonly [Partial<typeof ready>, ReturnType<typeof leftQueuedStep>]> =
    [
      [{}, "go"],
      [{ route: route("queue"), againAt: undefined }, "go"],
      [{ nowMs: 9 }, "wait"],
      [{ route: null }, "wait"],
      [{ route: route("crew") }, "wait"],
      [{ route: route("refused", "Signed out.") }, "wait"],
      [{ blocked: true }, "wait"],
      [{ attachmentsWait: true }, "wait"],
      [{ uploadFailed: true, attachmentsWait: true }, "upload-failed"],
    ];
  expect(cells.map(([facts]) => leftQueuedStep({ ...ready, ...facts }))).toEqual(
    cells.map(([, step]) => step),
  );
});
