import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { VoiceInputController } from "@t3tools/client-runtime/voice-input";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { readComposerDraftWords, useComposerDraftStore } from "~/composerDraftStore";

import { draftBehind } from "./draftBehind";

const answering = { owner: "talk q2", open: true, drawn: true };

// witness: apps/web/src/zerops/voice/draftBehind.ts | text.slice(0, at) + insertion + text.slice(at) → insertion
it("VW-HOMELESS: An answer dictated to a question that is no longer in the field lands in the conversation's draft, after what stands there", async () => {
  let talks = 0;
  for (const gone of [
    { owner: "talk q1", open: true, drawn: true },
    { owner: "talk ", open: true, drawn: true },
    { ...answering, open: false },
    { ...answering, drawn: false },
  ]) {
    for (const [written, after] of [
      ["", "the blue one"],
      ["Then ship it.", "Then ship it. the blue one"],
    ] as const) {
      const target = scopeThreadRef(
        EnvironmentId.make("mate"),
        ThreadId.make(`homeless-${++talks}`),
      );
      useComposerDraftStore.getState().setPrompt(target, written);
      const started = { owner: answering.owner, target };
      let field = answering;
      let answer = "";
      const controller = new VoiceInputController<string>({
        recorder: { start: async () => {}, stop: async () => "sound", discard: () => {} },
        transcribe: async () => {
          field = gone;
          return "the blue one";
        },
        readDraft: () =>
          draftBehind(started, field)?.read() ?? {
            owner: field.owner,
            text: answer,
            cursor: answer.length,
          },
        insert: (at, spoken) => {
          const draft = draftBehind(started, field);
          if (draft === null) answer += spoken.insertion;
          else draft.insert(at, spoken);
        },
        onChange: () => {},
      });
      await controller.start();
      await controller.finish();
      expect(readComposerDraftWords(target)).toBe(after);
      expect(answer).toBe("");
    }
  }
  expect(draftBehind({ owner: answering.owner, target: "x" as never }, answering)).toBeNull();
});
