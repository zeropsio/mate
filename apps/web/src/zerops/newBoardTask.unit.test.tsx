// @vitest-environment happy-dom

import type { BoardOffers, TaskWriteAction } from "@t3tools/client-runtime/data";
import type { MateBarCrew, MateBarRow } from "@t3tools/client-runtime/zerops/mateBar";
import { EnvironmentId } from "@t3tools/contracts";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vite-plus/test";

const reads = vi.hoisted(() => ({
  put: undefined as boolean | undefined,
  draft: "",
  sent: { kind: "idle" } as TaskWriteAction,
  /** HQ's answer to a put, as the case gives it. */
  answer: (): Promise<{ made: boolean; taskId: string } | null> => Promise.resolve(null),
  /** What the crew's card says where its task will stand. */
  rests: "give",
}));
vi.mock("~/zerops/crew/useCrew", async (original) => ({
  ...(await original<object>()),
  useCrewsOfMate: () => [
    { crewId: "crew", crew: { current: true, snapshot: { attention: [], crewmates: [] } } },
  ],
}));
vi.mock("~/zerops/useAskMate", () => ({ useAskMate: () => () => {} }));
vi.mock("~/zerops/crew/useCrewAccess", () => ({
  useCrewAccess: () => ({ crew: null, reading: false }),
}));
vi.mock("@t3tools/client-runtime/zerops/crew/crewTabLine", async (original) => ({
  ...(await original<object>()),
  crewTabLine: () => ({ kind: reads.rests, off: null }),
}));
vi.mock("~/zerops/useBoardTasks", async (original) => ({
  ...(await original<object>()),
  useBoardOffers: () => ({ put: reads.put, putFrom: [], tasks: {} }) as unknown as BoardOffers,
}));
vi.mock("~/zerops/useTaskSourceSettings", async (original) => ({
  ...(await original<object>()),
  useAppTaskSource: () => ({ read: { setting: { state: "reading" } } }),
  useBoardTaskWrites: () => ({ put: () => reads.answer() }),
  useAppTaskPut: () => reads.sent,
}));
vi.mock("~/zerops/useTaskSession", async (original) => ({
  ...(await original<object>()),
  useMateAppId: () => "app",
}));
vi.mock("~/zerops/accountEnvironments", async (original) => ({
  ...(await original<object>()),
  useMateOfEnvironment: () => ({ projectId: "mate" }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useLocation: () => false,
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

import { TasksPanel } from "~/components/chat/appBar/TasksPanel";
import { tasksPanelView } from "~/components/chat/appBar/tasksPanel.logic";
import { CrewRestingOver } from "~/components/zerops/crew/CrewRestingTask";
import {
  NewBoardTaskDialog,
  NewBoardTaskOver,
} from "~/components/zerops/projectAutomation/NewBoardTask";

const reading = { backlog: 1, panel: true, app: "app" };

/** The Board's page: New task stands at the Backlog's head, or in its empty state. */
function BoardPlace() {
  return (
    <NewBoardTaskOver appId={reading.app}>
      {(newTask) => (
        <>
          {reading.backlog === 0 ? <div>{newTask.press("backlog")}</div> : newTask.press("lane")}
          {newTask.dialog}
        </>
      )}
    </NewBoardTaskOver>
  );
}

/** The Mate's panel over its conversation, its Backlog unfolded by the test. */
function PanelPlace() {
  const row = {
    key: "t:held",
    title: "Held",
    stop: 0,
    open: { kind: "task", taskId: "held" },
  } as unknown as MateBarRow;
  const backlog = reading.backlog === 0 ? [] : [row];
  return (
    <NewBoardTaskOver appId="app">
      {(newTask) => (
        <TasksPanel
          content={{
            rowOf: (each) => ({ ...each, said: null, onOpen: () => {} }),
            press: () => null,
            assign: () => null,
            detail: () => null,
            places: () => null,
            onPlace: () => {},
            onBoard: () => {},
            newTask,
          }}
          face={() => null}
          from={null}
          mateName="Mate"
          onOpenChange={() => {}}
          open={reading.panel}
          release={null}
          view={tasksPanelView({
            ...{ inProgress: [], inReview: [], backlog, others: [], merged: [], live: [] },
            unread: undefined,
          })}
          working={false}
        />
      )}
    </NewBoardTaskOver>
  );
}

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

const AT_REST = { id: "crew", name: "Crew", seats: [] } as unknown as MateBarCrew;

/** The crews' card: the crew's slot while it rests, and its task's line once it has one. */
function CrewsCardPlace() {
  return (
    <CrewRestingOver
      crew={AT_REST}
      environmentId={EnvironmentId.make("mate")}
      mateName="Mate"
      onCrew={null}
      threadRef={null}
    >
      {(slot) => (reads.rests === "at-work" ? <p>At its task</p> : slot)}
    </CrewRestingOver>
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

/** A title and a picture written in the dialog on screen. */
async function written() {
  const title = titleOf();
  expect(title === null ? "no dialog" : "a dialog").toBe("a dialog");
  if (title === null) return;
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
}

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
    useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  });
  return read;
}

const PLACES = [
  ["the Board", () => <BoardPlace />, "Put on board"],
  ["a crew", () => <CrewPlace />, "Give to Crew"],
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx |       mayPut === true ? ( →       mayPut !== false ? (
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
    await written();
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

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | ${waits ?? "Try again or cancel."} → Try again or cancel.
// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | waits ?? <Failure cause={put.words} → <Failure cause={put.words}
it.each([
  ["a lost answer", { kind: "unresolved" }, "It may have gone through. ", "Try again or cancel."],
  ["a refusal", { kind: "failed", words: "HQ could not put it." }, "", "HQ could not put it."],
] as const)(
  "PJ-PUTLOST: After a put that did not land, New task asks for another press only while the reader may put, and else says why they cannot; breaks: the dialog says to try again beside a dead press (%s)",
  async (_, sent, kept, again) => {
    const read = await opened(() => <BoardPlace />);
    onTestFinished(() => void Object.assign(reads, { sent: { kind: "idle" } }));
    await read(true);
    await act(async () => pressOf("New task")?.click());
    reads.sent = sent as TaskWriteAction;
    const line = () => document.querySelector("form p")?.textContent;
    for (const [put, words] of [
      [true, again],
      [undefined, "Checking your access…"],
      [false, "Only developers here can put tasks."],
    ] as const) {
      await read(put);
      expect([put, line()]).toEqual([put, kept + words]);
    }
  },
);

const BACKLOGS = [
  ["the Board", () => <BoardPlace />],
  ["the Mate's panel", () => <PanelPlace />],
] as const;

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | if (!putting) onOpenChange(false); → if (!putting) cancel();
// witness: apps/web/src/components/chat/appBar/TasksPanel.tsx | {list.content.newTask.dialog} → {null}
it.each(BACKLOGS)(
  "PJ-PUTSTAYS: A task being written stays, words and pictures, while the Backlog fills and empties under it, and waits closed for the next New task; breaks: a teammate's task landing closes the dialog and throws away what the person wrote (%s)",
  async (_, place) => {
    const read = await opened(place);
    onTestFinished(() => void Object.assign(reading, { backlog: 1, panel: true }));
    reading.backlog = 0;
    const unfold = () =>
      act(async () => document.querySelector<HTMLElement>('[data-board-fold="queued"]')?.click());
    const press = () => act(async () => pressOf("Add task to backlog")?.click());
    const stands = () => [titleOf()?.value, pictures()];
    const draft = ["Mend the door", ["shot"]];
    await read(true);
    await unfold();
    await press();
    await written();
    for (const backlog of [1, 0]) {
      reading.backlog = backlog;
      await read(true);
      expect([backlog, stands()]).toEqual([backlog, draft]);
    }
    await act(async () =>
      titleOf()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(titleOf()).toBeNull();
    // Closed, it waits through the Backlog's turns, and through the panel's own close.
    for (const turn of [{ backlog: 1 }, { panel: false }, { backlog: 0, panel: true }]) {
      Object.assign(reading, turn);
      await read(true);
    }
    if (pressOf("Add task to backlog") === undefined) await unfold();
    await press();
    expect(stands()).toEqual(draft);
  },
);

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | else if (gone.current) settleNewTask(id, sent); →
// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx |     dropNewTask(id); →
it("PJ-PUTLEFT: A New task whose page is left stands in the next one as it was written, until the Board took it, the page left meanwhile too, or it is cancelled; breaks: a page left throws away the title, or a task already on the Board is offered to be put again", async () => {
  const visits = async (act_: () => Promise<void>) => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    reads.put = true;
    await act(async () => root.render(<BoardPlace />));
    await act(async () => pressOf("New task")?.click());
    await act_();
    await act(async () => root.unmount());
  };
  const stands = () => [titleOf()?.value, pictures()];
  let answers: (answer: { made: boolean; taskId: string }) => void = () => {};
  reads.answer = () => new Promise((resolve) => (answers = resolve));
  onTestFinished(() => {
    reads.answer = () => Promise.resolve(null);
    useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  });
  await visits(written);
  await visits(async () => {
    expect(stands()).toEqual(["Mend the door", ["shot"]]);
    await act(async () => pressOf("Put on board")?.click());
  });
  expect(pictures()).toEqual(["shot"]);
  await act(async () => answers({ made: true, taskId: "task-1" }));
  await visits(async () => {
    expect(stands()).toEqual(["", undefined]);
    await written();
    await act(async () => pressOf("Cancel")?.click());
  });
  await visits(async () => expect(stands()).toEqual(["", undefined]));
});

// witness: apps/web/src/zerops/crew/useCrewResting.ts | const at = (resting: CrewResting) => ({ resting, newTask }); → const at = (resting: CrewResting) => ({ resting, newTask: resting.kind === "give" ? newTask : null });
it("PJ-PUTCREW: A task being written for a crew in the crews' card stays, words and picture, when the crew gets a task or is set up under it; breaks: the crew starts on another task and the dialog goes with what the person wrote", async () => {
  const read = await opened(() => <CrewsCardPlace />);
  onTestFinished(() => void Object.assign(reads, { rests: "give" }));
  await read(true);
  await act(async () => pressOf("Give it a task")?.click());
  await act(async () => pressOf("New task…")?.click());
  await written();
  for (const rests of ["setup", "at-work", "give"]) {
    reads.rests = rests;
    await read(true);
    expect([rests, titleOf()?.value, pictures()]).toEqual([rests, "Mend the door", ["shot"]]);
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/NewBoardTask.tsx | if (openOver !== null && appId !== null && openOver !== appId) setOpenOver(null); →
it("PJ-PUTOTHER: New task left open on one application is closed once the reader comes back from another, what they wrote waiting in it alone; breaks: the way back to a Board opens a dialog nobody asked for, or one Board's task is written over another's", async () => {
  const read = await opened(() => <BoardPlace />);
  onTestFinished(() => void Object.assign(reading, { app: "app" }));
  await read(true);
  await act(async () => pressOf("New task")?.click());
  await written();
  for (const app of ["other", "app"]) {
    reading.app = app;
    await read(true);
    expect([app, titleOf()]).toEqual([app, null]);
  }
  for (const [app, title] of [
    ["app", "Mend the door"],
    ["other", ""],
  ] as const) {
    reading.app = app;
    await read(true);
    await act(async () => pressOf("New task")?.click());
    expect([app, titleOf()?.value]).toEqual([app, title]);
  }
});
