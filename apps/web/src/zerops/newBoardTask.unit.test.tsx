// @vitest-environment happy-dom

import type { BoardOffers } from "@t3tools/client-runtime/data";
import { EnvironmentId } from "@t3tools/contracts";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vite-plus/test";

const reads = vi.hoisted(() => ({ put: undefined as boolean | undefined, draft: "" }));
vi.mock("~/zerops/useBoardTasks", async (original) => ({
  ...(await original<object>()),
  useBoardOffers: () => ({ put: reads.put, putFrom: [], tasks: {} }) as unknown as BoardOffers,
}));
vi.mock("~/zerops/useTaskSourceSettings", async (original) => ({
  ...(await original<object>()),
  useAppTaskSource: () => ({ read: { setting: { state: "reading" } } }),
  useBoardTaskWrites: () => ({}),
  useAppTaskPut: () => ({ kind: "idle" }),
}));
vi.mock("~/zerops/useTaskSession", async (original) => ({
  ...(await original<object>()),
  useMateAppId: () => "app",
}));
vi.mock("~/zerops/accountEnvironments", async (original) => ({
  ...(await original<object>()),
  useMateOfEnvironment: () => ({ projectId: "mate" }),
}));
vi.mock("~/components/ComposerPromptEditor", () => ({ ComposerPromptEditor: () => null }));
vi.mock("~/components/chat/useComposerPictures", async (original) => {
  const real = await original<typeof import("~/components/chat/useComposerPictures")>();
  return {
    ...real,
    useComposerPictures: (input: Parameters<typeof real.useComposerPictures>[0]) => {
      reads.draft = input.draftTarget as string;
      return real.useComposerPictures(input);
    },
  };
});

import { DraftId } from "~/composerDraftId";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useCrewGiving } from "~/zerops/crew/useCrewGiving";

import {
  NewBoardTask,
  NewBoardTaskDialog,
} from "~/components/zerops/projectAutomation/NewBoardTask";

function CrewPlace() {
  const { giving, newTask } = useCrewGiving({
    environmentId: EnvironmentId.make("mate"),
    crewId: "crew",
    crewName: "Crew",
    meter: "plan",
    hasLead: true,
    mateName: "Mate",
    landing: undefined,
    onAskMate: () => Promise.resolve(null),
    onFailure: () => {},
  });
  return (
    <>
      {giving.onNewTask === null ? null : <button onClick={giving.onNewTask}>New task</button>}
      {newTask === null ? null : <NewBoardTaskDialog {...newTask} />}
    </>
  );
}

const pressOf = (words: string) =>
  [...document.querySelectorAll("button")].find((press) => press.textContent?.trim() === words);
const titleOf = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Title"]');
/** The pictures waiting in the draft on screen. */
const pictures = () =>
  useComposerDraftStore
    .getState()
    .getComposerDraft(DraftId.make(reads.draft))
    ?.images.map((image) => image.id);

async function opened(place: () => ReactElement) {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const read = (put: boolean | undefined) => {
    reads.put = put;
    return act(async () => root.render(place()));
  };
  onTestFinished(async () => {
    await act(async () => root.unmount());
    host.remove();
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  });
  return read;
}

const PLACES = [
  ["the Board", () => <NewBoardTask appId="app" at="lane" />, "Put on board"],
  ["a crew", () => <CrewPlace />, "Give to Crew"],
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | {mayPut === true ? ( → {mayPut !== false ? (
// witness: apps/web/src/zerops/crew/useCrewGiving.ts | onNewTask: newTask === null || mayPut !== true ? null → onNewTask: newTask === null ? null
it.each(PLACES)(
  "PJ-PUTUNREAD: New task is offered once HQ says the reader may put, on the Board and in a crew; breaks: a Reader is offered a press that vanishes as the answer lands (%s)",
  async (_, place) => {
    const read = await opened(place);
    for (const [put, offered] of [
      [undefined, false],
      [true, true],
      [undefined, false],
      [false, false],
    ] as const) {
      await read(put);
      expect([put, pressOf("New task") !== undefined]).toEqual([put, offered]);
    }
  },
);

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | manual.ready && mayPut === true → manual.ready
// witness: apps/web/src/zerops/crew/useCrewGive.ts | newTaskMate: writes === null || mateProjectId === undefined ? null → newTaskMate: writes === null || offers?.put !== true || mateProjectId === undefined ? null
it.each(PLACES)(
  "PJ-PUTDRAFT: A task being written keeps its words and pictures while the right to put it is read again, and its press waits; breaks: a lost connection throws away what the person wrote (%s)",
  async (_, place, putWords) => {
    const read = await opened(place);
    await read(true);
    await act(async () => pressOf("New task")?.click());
    const title = titleOf();
    if (title === null) throw new Error("New task opened no dialog");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
        title,
        "Mend the door",
      );
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const file = new File(["pasted"], "shot.png", { type: "image/png" });
    await act(async () => {
      const store = useComposerDraftStore.getState();
      store.addImages(DraftId.make(reads.draft), [
        {
          ...{ type: "image", id: "shot", name: "shot.png", mimeType: "image/png", sizeBytes: 6 },
          ...{ previewUrl: "data:,1", file },
        },
      ]);
    });
    for (const [put, waits] of [
      [true, false],
      [undefined, true],
      [true, false],
    ] as const) {
      await read(put);
      expect([titleOf()?.value, pictures(), pressOf(putWords)?.disabled]).toEqual([
        "Mend the door",
        ["shot"],
        waits,
      ]);
    }
  },
);

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | waits={putWaits(mayPut)} → waits={null}
// witness: apps/web/src/zerops/crew/useCrewGive.ts | mayPut: offers?.put, → mayPut: offers?.put === true,
it.each(PLACES)(
  "PJ-PUTWHY: New task's held press says whether the right to put is being read or is not the reader's, on the Board and in a crew; breaks: the press is dead and nothing says why (%s)",
  async (_, place, putWords) => {
    const read = await opened(place);
    await read(true);
    await act(async () => pressOf("New task")?.click());
    const reading = "Checking your access…";
    const refused = "Only developers here can put tasks.";
    for (const [put, why] of [
      [undefined, [reading]],
      [false, [refused]],
      [true, []],
    ] as const) {
      await read(put);
      const said = [reading, refused].filter((words) => document.body.textContent?.includes(words));
      expect([said, pressOf(putWords)?.disabled]).toEqual([why, why.length > 0]);
    }
  },
);
