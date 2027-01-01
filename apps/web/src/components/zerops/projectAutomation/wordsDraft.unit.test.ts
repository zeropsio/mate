// @vitest-environment happy-dom

import { RegistryContext } from "@effect/atom-react";
import type { TaskWriteAnswer } from "@t3tools/client-runtime/data";
import { AtomRegistry } from "effect/reactivity";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { taskWordsPress } from "./taskBoard.logic";
import { saveKeptWords, useKeptWords, wordsDraftOf } from "./wordsDraft";

const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
});
afterAll(() => {
  if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

const TEA = { title: "Tea", brief: "Old", wordsMark: "m-1" };

// witness: apps/web/src/components/zerops/projectAutomation/wordsDraft.ts | setKept((now) => (now && typed(now) ? now : null)); → setKept((now) => now ?? fresh(row));
it("WRD-KEPT: What a person typed into a task's fields is there when its panel opens again, with the words it was typed over, until they cancel, and fields nobody typed in follow the task; breaks: a save refused after the panel closed leaves the person to write it all again, or Edit opened once writes the old words over newer ones", async () => {
  const registry = AtomRegistry.make();
  let words: ReturnType<typeof useKeptWords> | undefined;
  const Fields = ({ row }: { readonly row: typeof TEA }) => {
    words = useKeptWords(wordsDraftOf("org", "kept"), row);
    return null;
  };
  const panel = async (row: typeof TEA, press: () => void) => {
    const root = createRoot(document.createElement("div"));
    await act(() =>
      root.render(
        createElement(RegistryContext, { value: registry }, createElement(Fields, { row })),
      ),
    );
    await act(() => words?.open());
    await act(press);
    const shown = { title: words?.title, brief: words?.brief, over: words?.kept?.opened.wordsMark };
    await act(() => root.unmount());
    return shown;
  };
  const rewritten = { title: "Tea", brief: "Theirs", wordsMark: "m-2" };
  expect([
    await panel(TEA, () => {}),
    await panel(rewritten, () => {}),
    await panel(rewritten, () => words?.type({ title: "Tee" })),
    await panel(TEA, () => words?.type({ title: "Tea", brief: "Theirs" })),
    await panel(TEA, () => words?.type({ brief: "Mine" })),
    await panel(rewritten, () => {}),
    await panel(rewritten, () => words?.drop()),
  ]).toEqual([
    { title: "Tea", brief: "Old", over: undefined },
    { title: "Tea", brief: "Theirs", over: undefined },
    { title: "Tee", brief: "Theirs", over: "m-2" },
    { title: "Tea", brief: "Theirs", over: "m-2" },
    { title: "Tea", brief: "Mine", over: "m-1" },
    { title: "Tea", brief: "Mine", over: "m-1" },
    { title: "Tea", brief: "Theirs", over: undefined },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | saving: action?.kind === "working" && action.verb === "task-edit", → saving: edit?.kind === "working" && edit.verb === "task-edit",
it("WRD-SAVING: Fields opened again while their save is under way say so, and an older write's refusal is not theirs; breaks: a second Save goes over the first, or Edit opens on a Take's refusal", () => {
  const fields = (action: Parameters<typeof taskWordsPress>[0]["action"], sent = false) =>
    taskWordsPress({ taskId: "tea", open: { taskId: "tea", kind: "editing", sent }, action });
  const failed = { kind: "failed", verb: "task-edit", words: "No." } as const;
  expect([
    fields({ kind: "working", verb: "task-edit" }),
    fields({ kind: "working", verb: "task-take" }),
    fields(failed),
    fields(failed, true),
  ]).toEqual([
    { kind: "editing", saving: true, refused: null },
    { kind: "editing", saving: false, refused: null },
    { kind: "editing", saving: false, refused: null },
    { kind: "editing", saving: false, refused: "No." },
  ]);
});

// witness: apps/web/src/components/zerops/projectAutomation/wordsDraft.ts | if (answer?.kind !== "done" || registry.get(draft) !== sent) return; → if (answer?.kind !== "done") return;
it("WRD-LATE: A saved task's fields close and keep nothing, unless the person typed on before the answer came or it was a refusal; breaks: a late answer throws away what was typed since", async () => {
  const ended = async (id: string, answer: TaskWriteAnswer, typedOn: boolean) => {
    const registry = AtomRegistry.make();
    const draft = wordsDraftOf("org", id);
    const late = Promise.withResolvers<TaskWriteAnswer>();
    registry.set(draft, { opened: TEA, title: "Tea", brief: "Mine" });
    let closed = false;
    const saved = saveKeptWords(
      registry,
      draft,
      () => late.promise,
      () => {
        closed = true;
      },
    );
    if (typedOn) registry.set(draft, { opened: TEA, title: "Tea", brief: "Mine, and more" });
    late.resolve(answer);
    await saved;
    return [closed, registry.get(draft)?.brief];
  };
  expect({
    saved: await ended("saved", { kind: "done" }, false),
    typedOn: await ended("typed", { kind: "done" }, true),
    refused: await ended("refused", { kind: "refused", words: "No." }, false),
  }).toEqual({
    saved: [true, undefined],
    typedOn: [false, "Mine, and more"],
    refused: [false, "Mine"],
  });
});
