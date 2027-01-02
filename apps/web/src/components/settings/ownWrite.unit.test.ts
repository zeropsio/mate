// @vitest-environment happy-dom

import type { AutomationAction } from "@t3tools/client-runtime/data";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { BOARD_BRIEF_MAX, BOARD_MESSAGE_MAX } from "@t3tools/shared/hqIntake";
import { act, createElement, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { briefOverBy } from "../../zerops/boardBrief";
import { BoardAskCardView } from "../zerops/board/BoardAskCard";
import { BoardPlanCardView } from "../zerops/board/BoardPlanCard";
import { BoardTaskFields } from "../zerops/board/BoardTaskFields";
import { AnswerField } from "../zerops/board/BoardTaskRow";
import {
  boardAnswerState,
  boardAskState,
  boardPlanState,
  workAlreadyThere,
} from "../zerops/board/boardAsk.logic";
import { taskLife } from "../zerops/board/taskLife.logic";
import { TasksFromView, useSourcesReadOnReturn } from "../zerops/automation/TasksFrom";
import { sourceRows } from "../zerops/projectAutomation/projectAutomation.logic";
import {
  AppChannelView,
  AppIntakeView,
  AppSchedulesView,
  AppWebhooksView,
} from "../zerops/projectAutomation/sourceForms";
import { OrganizationKeyView } from "./AutomatedMatesSettings";
import { OpenCodeProviderKeyRow } from "./OpenCodeProviderKeys";
import { DiscordSettingsView, SlackSettingsView } from "./TaskSourcesSettings";

type Action = AutomationAction<never>;
type Field = HTMLInputElement | HTMLTextAreaElement;

async function inPage(
  run: (host: HTMLElement, show: (page: ReactElement) => Promise<void>) => Promise<void>,
) {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    await run(host, (page) => act(async () => root.render(page)));
  } finally {
    await act(async () => root.unmount());
    host.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
}

const fieldOf = (host: HTMLElement, name: string): Field | null => {
  const label = [...host.querySelectorAll("label")].find((one) => one.textContent === name);
  return label === undefined
    ? host.querySelector<Field>(`[aria-label="${name}"]`)
    : host.querySelector<Field>(`#${CSS.escape(label.htmlFor)}`);
};

async function type(field: Field, words: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const controls = (held: unknown, action: Action, write: () => void = () => {}) =>
  ({
    read: { setting: { state: "known", held, checking: false }, action, revealed: null },
    write,
    again: () => {},
  }) as never;

const forms: ReadonlyArray<{
  readonly form: string;
  readonly page: (action: Action, write: () => void) => ReactElement;
  readonly typed: Readonly<Record<string, string>>;
}> = [
  {
    form: "a schedule",
    page: (action, write) =>
      createElement(AppSchedulesView, { name: "Shop", controls: controls([], action, write) }),
    typed: { "Shop's new schedule": "Weekly", Brief: "Update the dependencies." },
  },
  {
    form: "a webhook",
    page: (action, write) =>
      createElement(AppWebhooksView, { name: "Shop", controls: controls([], action, write) }),
    typed: { "Shop's new webhook": "alerts" },
  },
  {
    form: "Slack's keys",
    page: (action, write) =>
      createElement(SlackSettingsView, {
        controls: controls({ connected: false, workspace: null, eventsUrl: "" }, action, write),
        manifest: controls("", { kind: "idle" }),
        defaultOpen: true,
      }),
    typed: {
      "Bot token": "xoxb-1-2-abcdefghijklmnop",
      "Signing secret": "0123456789abcdef0123456789abcdef",
    },
  },
  {
    form: "Discord's keys",
    page: (action, write) =>
      createElement(DiscordSettingsView, {
        controls: controls(
          { connected: false, interactionsUrl: "", inviteUrl: null },
          action,
          write,
        ),
        defaultOpen: true,
      }),
    typed: {
      "Application ID": "123456789012345678",
      "Public key": "ab".repeat(32),
      "Bot token": `${"M".repeat(24)}.${"a".repeat(6)}.${"b".repeat(30)}`,
    },
  },
  {
    form: "the model key",
    page: (action, write) =>
      createElement(OrganizationKeyView, {
        provider: OPENCODE_KEY_PROVIDERS[0]!,
        read: { keys: { state: "known", keys: [], stale: false }, action },
        onSet: write,
        onRemove: () => {},
        onAgain: () => {},
      }),
    typed: { [`${OPENCODE_KEY_PROVIDERS[0]!.name} API key`]: "sk-typed" },
  },
];

const done = { kind: "done", verb: "x" } as unknown as Action;
const working = { kind: "working", verb: "x" } as unknown as Action;
const ends = [
  ["refused", { kind: "failed", words: "HQ refused it." }, true],
  ["never answered", { kind: "unresolved", words: "No answer." }, true],
  ["accepted", { kind: "done", verb: "x" } as unknown as Action, false],
] as const;

// witness: apps/web/src/components/settings/useOwnWrite.ts | if (action.kind === "done") from.accepted?.(); → from.accepted?.();
it("TI-KEPT-TYPED: Every form of tasks and automation keeps what a person typed while its write is under way and after it is refused or never answered, and empties once that very write is accepted, an earlier one's done still shown; breaks: a schedule's brief is gone because its time zone was misspelled, or a key has to be found again", async () => {
  for (const { form, page, typed } of forms)
    for (const [how, end, kept] of ends)
      await inPage(async (host, show) => {
        let sent = 0;
        const write = () => {
          sent += 1;
        };
        await show(page(done, write));
        if (fieldOf(host, Object.keys(typed)[0]!) === null)
          await act(async () => host.querySelector("button")?.click());
        for (const [name, words] of Object.entries(typed)) await type(fieldOf(host, name)!, words);
        await act(async () => host.querySelector("form")?.requestSubmit());
        expect([form, sent]).toEqual([form, 1]);
        const last = Object.keys(typed).at(-1)!;
        const holds = () => fieldOf(host, last)?.value ?? "";
        expect([form, "sent", holds()]).toEqual([form, "sent", typed[last]]);
        await show(page(working, write));
        expect([form, "under way", holds()]).toEqual([form, "under way", typed[last]]);
        await show(page(end, write));
        expect([form, how, holds()]).toEqual([form, how, kept ? typed[last] : ""]);
      });
});

// witness: apps/web/src/components/settings/useOwnWrite.ts | (now === sent ? "" : now) → ""
it("TI-KEPT-NEXT: What a person types while an earlier write is under way stays when that write is accepted; breaks: the next webhook's name or schedule's brief is wiped under their hands", async () => {
  for (const { page, typed } of forms.slice(0, 2))
    await inPage(async (host, show) => {
      const last = () => fieldOf(host, Object.keys(typed).at(-1)!)!;
      await show(page({ kind: "idle" }, () => {}));
      for (const [name, words] of Object.entries(typed)) await type(fieldOf(host, name)!, words);
      await act(async () => host.querySelector("form")?.requestSubmit());
      await show(page(working, () => {}));
      await type(last(), "billing");
      await show(page(done, () => {}));
      expect(last().value).toBe("billing");
    });
});

const ASKED = "2026-12-30T01:00:00Z";
const answer = (
  action: Parameters<typeof boardAnswerState>[0],
  onSend: (text: string) => void,
  wait = { appId: "app", taskId: "task", at: ASKED },
) => {
  const props = {
    wait,
    label: "Your answer",
    placeholder: "Answer Sol…",
    sendLabel: "Send the answer",
    sent: "Sent.",
    state: boardAnswerState(action, wait.at),
    max: BOARD_MESSAGE_MAX,
    onSend,
  };
  return createElement(AnswerField, props);
};
const press = (host: HTMLElement) =>
  act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Send the answer"]')?.click());

// witness: apps/web/src/components/zerops/board/BoardTaskRow.tsx | value={taken ? "" : text} → value={closed ? "" : text}
it("TI-ANSWER-KEPT: An answer to a Mate's question stays in its box until HQ has it, then the box is empty and closed; breaks: a refused answer has to be written again, or a second one is typed into a box that sends it nowhere", async () => {
  await inPage(async (host, show) => {
    const sent: string[] = [];
    const send = (text: string) => void sent.push(text);
    const box = () => fieldOf(host, "Your answer")!;
    await show(answer(undefined, send));
    await type(box(), "Use the blue one.");
    await press(host);
    expect(sent).toEqual(["Use the blue one."]);
    const verb = "task-message" as const;
    const seen = [];
    for (const action of [
      { kind: "working", verb, askedAt: ASKED },
      { kind: "failed", words: "No.", verb, askedAt: ASKED },
      { kind: "done", verb, askedAt: ASKED },
    ] as const) {
      await show(answer(action, send));
      seen.push([action.kind, box().value, box().disabled]);
    }
    expect(seen).toEqual([
      ["working", "Use the blue one.", true],
      ["failed", "Use the blue one.", false],
      ["done", "", true],
    ]);
  });
});

// witness: apps/web/src/components/zerops/board/BoardTaskRow.tsx | wait.taskId, wait.at → wait.taskId
it("TI-ANSWER-RETURN: Leaving the page keeps an unfinished answer for its own Board question until it is sent or erased; breaks: returning to the question loses the draft or shows another answer", async () => {
  await inPage(async (host, show) => {
    const first = { appId: "app", taskId: "first", at: ASKED };
    const box = () => fieldOf(host, "Your answer")!;
    const open = (wait = first) => show(answer(undefined, () => {}, wait));
    await open();
    const words = "  Keep both.\n";
    await type(box(), words);
    await show(createElement("div"));
    await open();
    expect(box().value).toBe(words);
    for (const other of [
      { ...first, taskId: "second" },
      { ...first, at: "2026-12-30T02:00:00Z" },
    ]) {
      await open(other);
      expect(box().value).toBe("");
      await type(box(), "Discard this.");
      await type(box(), "");
      await open();
      expect(box().value).toBe(words);
      await open(other);
      expect(box().value).toBe("");
    }
    const done = { kind: "done", verb: "task-message", askedAt: ASKED } as const;
    await show(answer(done, () => {}, first));
    await show(createElement("div"));
    await open();
    expect(box().value).toBe("");
  });
});

// witness: apps/web/src/components/zerops/board/BoardTaskRow.tsx | && over === null; → ;
it("TI-ANSWER-LIMIT: An answer past what HQ takes says by how much and is not sent; breaks: a long answer is sent, refused and read as broken", async () => {
  await inPage(async (host, show) => {
    let sent = 0;
    await show(answer(undefined, () => void (sent += 1)));
    await type(fieldOf(host, "Your answer")!, "a".repeat(8_002));
    await press(host);
    expect([sent, host.querySelector('[role="alert"]')?.textContent]).toEqual([
      0,
      "2 characters past the 8,000 an answer holds.",
    ]);
    await type(fieldOf(host, "Your answer")!, `${"a".repeat(8_000)} `);
    await press(host);
    expect([sent, host.querySelector('[role="alert"]')]).toEqual([1, null]);
  });
});

// witness: apps/web/src/components/zerops/board/BoardPlanCard.tsx | !ready || over → !ready
it("TI-PLAN-LIMIT: A plan's title or brief past what HQ takes is kept whole, says by how much, and holds Put on board and Try again until it fits; breaks: the end of a long pasted brief is gone without a word", async () => {
  await inPage(async (host, show) => {
    const puts: string[] = [];
    const page = (title: string, brief: string, failed: boolean) =>
      createElement(BoardPlanCardView, {
        requestId: "plan",
        appName: "Shop",
        mateName: "Sol",
        tasks: [{ key: "a", title, brief, after: null, task: null }],
        state: failed ? { kind: "failed", words: "No." } : { kind: "waiting" },
        editable: true,
        ready: true,
        onTitle: () => {},
        onBrief: () => {},
        onPut: () => void puts.push(brief),
        onNotNow: () => {},
        put: false,
      });
    const pressed = (words: string) =>
      act(async () =>
        [...host.querySelectorAll("button")].find((one) => one.textContent === words)?.click(),
      );
    const alert = () => host.querySelector('li [role="alert"]')?.textContent;
    const long = "a".repeat(BOARD_BRIEF_MAX + 2);
    await show(page("Sell cards", long, false));
    await pressed("Edit");
    const brief = fieldOf(host, "Brief of task 1")!;
    expect([brief.value.length, brief.maxLength]).toEqual([BOARD_BRIEF_MAX + 2, -1]);
    expect(fieldOf(host, "Title of task 1")?.maxLength).toBe(-1);
    expect(alert()).toBe("2 characters past the 8,000 a brief holds.");
    await pressed("Put on board");
    await show(page("Sell cards", long, true));
    await pressed("Try again");
    await show(page("a".repeat(121), "Do it.", true));
    expect(alert()).toBe("1 character past the 120 a title holds.");
    await pressed("Try again");
    expect(puts).toEqual([]);
    await show(page("Sell cards", "Do it.", true));
    expect(alert()).toBeUndefined();
    await pressed("Try again");
    expect(puts).toEqual(["Do it."]);
  });
});

// witness: apps/web/src/components/zerops/board/BoardTaskFields.tsx | room === "card" ? brief : "" → ""
it("TI-TASK-LIMIT: A task's title past what HQ takes is kept whole and says by how much, and a single proposal says it of its brief too; breaks: the end of a pasted title is gone without a word, and Put on board waits without a reason", async () => {
  await inPage(async (host, show) => {
    const titles: string[] = [];
    const page = (room: "card" | "dialog", title: string, brief: string) =>
      createElement(BoardTaskFields, {
        room,
        title,
        brief,
        disabled: false,
        onTitle: (next) => void titles.push(next),
        onBrief: () => {},
        onSubmit: () => {},
      });
    const alert = () => host.querySelector('[role="alert"]')?.textContent;
    const long = "a".repeat(BOARD_BRIEF_MAX + 2);
    for (const room of ["card", "dialog"] as const) {
      await show(page(room, "Sell cards", "Do it."));
      expect(alert()).toBeUndefined();
      const title = fieldOf(host, "Title")!;
      expect(title.maxLength).toBe(-1);
      await type(title, `${"a".repeat(120)}\nb`);
      expect(titles.pop()).toBe(`${"a".repeat(120)} b`);
      await show(page(room, "a".repeat(121), "Do it."));
      expect(alert()).toBe("1 character past the 120 a title holds.");
    }
    await show(page("card", "Sell cards", long));
    expect(alert()).toBe("2 characters past the 8,000 a brief holds.");
    // New task's own footer says it of the brief, its pictures counted.
    await show(page("dialog", "Sell cards", long));
    expect(alert()).toBeUndefined();
  });
});

// witness: apps/web/src/zerops/boardBrief.ts | put.length - BOARD_BRIEF_MAX → put.length - BOARD_BRIEF_MAX - 1
it("TI-TASK-HOLD: A single proposal whose title or brief is past what HQ takes holds Put on board and, after a refusal, Try again until it fits; breaks: the press sends a task HQ refuses, and its line says nothing of the title", async () => {
  await inPage(async (host, show) => {
    const puts: string[] = [];
    const page = (title: string, brief: string, failed: boolean) =>
      createElement(BoardAskCardView, {
        requestId: "one",
        title,
        brief,
        state: failed ? { kind: "failed", words: "No." } : { kind: "waiting" },
        editable: true,
        ready: briefOverBy(brief) === 0,
        life: taskLife({ proposal: "asking", row: null, holder: null, mood: null }),
        mark: null,
        putBy: null,
        question: null,
        press: null,
        onTitle: () => {},
        onBrief: () => {},
        onPut: () => void puts.push(title),
        onNotNow: () => {},
      });
    const pressed = (words: string) =>
      act(async () => {
        const press = [...host.querySelectorAll("button")].find((one) => one.textContent === words);
        expect(press).toBeDefined();
        press?.click();
      });
    const full = "b".repeat(BOARD_BRIEF_MAX);
    for (const failed of [false, true]) {
      const button = failed ? "Try again" : "Put on board";
      const title = "a".repeat(120);
      await show(page(title + "a", "Do it.", failed));
      await pressed(button);
      await show(page(title, full + "b", failed));
      await pressed(button);
      expect(puts).toEqual([]);
      await show(page(title, full, failed));
      await pressed(button);
      expect(puts.splice(0)).toEqual([title]);
    }
  });
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts | return { kind: "already", words: alreadyWords("task", input.edited === true) }; → return { kind: "failed", words: alreadyWords("task", input.edited === true) };
it("TI-USEDCARD: A card whose work is already on the Board, whoever put it, says so without an error, opens that work and keeps what the reader changed; breaks: the changed words vanish as if they went, or Put on board stands though it can put nothing", async () => {
  await inPage(async (host, show) => {
    const opened: string[] = [];
    const at = {
      state: "put" as const,
      put: { kind: "done" as const, verb: "task-put" as const },
      already: true,
      edited: true,
      refusal: null,
      by: null,
      at: null,
    };
    const quiet = { onTitle: () => {}, onBrief: () => {}, onPut: () => {}, onNotNow: () => {} };
    const presses = () => [...host.querySelectorAll("button")].map((one) => one.textContent);
    const press = (words: string) =>
      act(async () =>
        [...host.querySelectorAll("button")].find((one) => one.textContent === words)?.click(),
      );
    await show(
      createElement(BoardAskCardView, {
        ...quiet,
        requestId: "one",
        title: "Sell gift cards",
        brief: "My changed brief",
        state: boardAskState(at),
        already: true,
        editable: true,
        ready: false,
        life: taskLife({ proposal: null, row: null, holder: null, mood: null }),
        mark: null,
        putBy: null,
        question: null,
        press: null,
        onOpenTask: () => void opened.push("task"),
      }),
    );
    expect(host.textContent).toContain(
      "This task is already on the Board. What you wrote here isn't in it.",
    );
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(presses()).not.toContain("Put on board");
    expect(fieldOf(host, "Title")?.value).toBe("Sell gift cards");
    expect(presses()).not.toContain("Try again");
    await press("Open task");
    expect(opened).toEqual(["task"]);

    await show(
      createElement(BoardPlanCardView, {
        ...quiet,
        requestId: "plan",
        appName: "Store",
        mateName: "Lark",
        tasks: ["Model them", "Sell my way"].map((title, index) => ({
          key: String(index),
          title,
          brief: "Do it.",
          after: null,
          task: null,
        })),
        state: boardPlanState({ ...at, tasks: [null, null] }),
        already: true,
        editable: true,
        ready: true,
        put: true,
      }),
    );
    expect(host.textContent).toContain(
      "These tasks are already on the Board. What you wrote here isn't in them.",
    );
    expect(host.querySelector('[role="alert"]')).toBeNull();
    // Their names stand in the fields alone.
    expect(host.textContent).not.toContain("Sell my way");
    await press("Open tasks");
    expect(fieldOf(host, "Title of task 2")).toBeFalsy();
    await press("Back to my draft");
    expect(fieldOf(host, "Title of task 2")?.value).toBe("Sell my way");
    expect(boardAskState({ ...at, edited: false })).toEqual({
      kind: "already",
      words: "This task is already on the Board.",
    });
  });
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts | return input.edited && (input.put.kind === "idle" || input.put.kind === "failed"); → return false;
it("TI-PUTELSEWHERE: A card put in another window while this one holds changed words keeps them and says the task is there, under that task's own title; breaks: what the reader wrote vanishes without a word, or the heading gives the task a title it does not have", async () => {
  const verb = "task-put" as const;
  const at = { recorded: "put" as const, answered: null, edited: true };
  expect(workAlreadyThere({ ...at, put: { kind: "idle" } })).toBe(true);
  expect(workAlreadyThere({ ...at, put: { kind: "failed", words: "No.", verb } })).toBe(true);
  // This window's own press may be what put it.
  expect(workAlreadyThere({ ...at, put: { kind: "working", verb } })).toBe(false);
  expect(workAlreadyThere({ ...at, put: { kind: "done", verb } })).toBe(false);
  expect(workAlreadyThere({ ...at, answered: "made", put: { kind: "idle" } })).toBe(false);
  expect(workAlreadyThere({ ...at, answered: "found", put: { kind: "done", verb } })).toBe(true);
  // Nothing changed here, so nothing is lost: the card follows the task as anywhere.
  expect(workAlreadyThere({ ...at, edited: false, put: { kind: "idle" } })).toBe(false);
  expect(workAlreadyThere({ ...at, recorded: "open", put: { kind: "idle" } })).toBe(false);

  await inPage(async (host, show) => {
    await show(
      createElement(BoardAskCardView, {
        requestId: "one",
        title: "Sell gift cards my way",
        taskTitle: "Sell gift cards",
        brief: "My changed brief",
        state: { kind: "already", words: "This task is already on the Board." },
        already: true,
        editable: true,
        ready: false,
        life: taskLife({ proposal: null, row: null, holder: null, mood: null }),
        mark: null,
        putBy: null,
        question: null,
        press: null,
        onTitle: () => {},
        onBrief: () => {},
        onPut: () => {},
        onNotNow: () => {},
        onOpenTask: () => {},
      }),
    );
    expect(host.querySelector('[aria-label^="Open task"]')?.getAttribute("aria-label")).toBe(
      "Open task Sell gift cards",
    );
    expect(fieldOf(host, "Title")?.value).toBe("Sell gift cards my way");
  });
});

// witness: apps/web/src/components/zerops/board/boardAsk.logic.ts | write.askedAt !== at → false
it("TI-ANSWER-ITS-QUESTION: A Mate's next question opens with its own empty answer, whatever became of the last one or of another write; breaks: a new question reads as answered, or as refused for a stop that failed", () => {
  const verb = "task-message" as const;
  const earlier = "2026-12-30T00:30:00Z";
  expect(boardAnswerState({ kind: "done", verb, askedAt: earlier }, ASKED)).toEqual({
    kind: "idle",
  });
  expect(boardAnswerState({ kind: "failed", words: "No.", verb: "task-stop" }, ASKED)).toEqual({
    kind: "idle",
  });
  expect(boardAnswerState({ kind: "failed", words: "No.", verb, askedAt: ASKED }, ASKED)).toEqual({
    kind: "refused",
    words: "No.",
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | label.trim().toLowerCase() === BLOCKED_LABEL → label === BLOCKED_LABEL
it("TI-LABEL-RESERVED: The label HQ itself puts on an issue that waits for an answer is no label to take tasks by: the form says so, keeps it and sends nothing; breaks: every question a Mate asks on an issue starts another task", async () => {
  await inPage(async (host, show) => {
    let sent = 0;
    await show(
      createElement(AppIntakeView, {
        appId: "app",
        name: "Shop",
        choices: ["northwind/shop"],
        reposRead: true,
        read: { intake: null, action: { kind: "idle" }, answer: null },
        onSet: () => void (sent += 1),
        onStop: () => {},
        onReadAgain: undefined,
      }),
    );
    const label = () => fieldOf(host, "Label")!;
    await type(label(), " Mate:Blocked ");
    await act(async () => host.querySelector("form")?.requestSubmit());
    expect([sent, label().value, host.querySelector('[role="alert"]')?.textContent]).toEqual([
      0,
      " Mate:Blocked ",
      "Mate puts mate:blocked on an issue that waits for an answer. Choose another label.",
    ]);
    await type(label(), "mate");
    await act(async () => host.querySelector("form")?.requestSubmit());
    expect(sent).toBe(1);
  });
});

// witness: apps/web/src/components/settings/OpenCodeProviderKeys.tsx | if (want) setEditing(true); →
it("TI-KEPT-OPENCODE: A model key the Mate's server refuses opens again in its field with the reason, and one it takes leaves no trace in the page; breaks: a key has to be found and pasted again because the Mate was briefly away", async () => {
  await inPage(async (host, show) => {
    const provider = OPENCODE_KEY_PROVIDERS[0]!;
    const answers = ["The key could not be saved.", null];
    const press = (words: string) =>
      act(async () =>
        [...host.querySelectorAll("button")].find((one) => one.textContent === words)?.click(),
      );
    await show(
      createElement(OpenCodeProviderKeyRow, {
        provider,
        keySet: false,
        readOnly: false,
        onSave: async () => answers.shift() ?? null,
        onRemove: async () => null,
      }),
    );
    const field = () => fieldOf(host, `${provider.name} API key`);
    await press("Add key");
    await type(field()!, "sk-typed");
    await act(async () => host.querySelector("form")?.requestSubmit());
    expect([field()?.value, host.querySelector('[role="alert"]')?.textContent]).toEqual([
      "sk-typed",
      "The key could not be saved.",
    ]);
    await act(async () => host.querySelector("form")?.requestSubmit());
    expect([field(), host.textContent?.includes("saving key…")]).toEqual([null, true]);
  });
});

// witness: apps/web/src/components/settings/TaskSourcesSettings.tsx | Basic users and above in the project, once they link their Discord. → Anyone in this organization who linked their Discord.
it("TI-DISCORD-WHO: Discord's settings say that a task takes a role in the project and that one held for approval is read by the channel, and promise a private answer of /mate link alone; breaks: somebody types a task they meant for nobody else, and its first line names a public thread", async () => {
  await inPage(async (host, show) => {
    const connected = {
      connected: true,
      connectedAt: "2026-12-30T00:00:00Z",
      connectedBy: "u-1",
      application: "Mate",
      applicationId: "123456789012345678",
      interactionsUrl: "https://hq.example.com/api/discord/interactions",
      inviteUrl: "https://discord.example.com/invite",
      guilds: [],
    };
    await show(
      createElement(DiscordSettingsView, {
        controls: controls(connected, { kind: "idle" }),
        defaultOpen: true,
      }),
    );
    const who = [...host.querySelectorAll("p")].find((one) =>
      one.textContent.includes("/mate link"),
    );
    expect(who?.textContent).toBe(
      "Basic users and above in the project, once they link their Discord. /mate link answers them alone with the link. Anyone else's task is refused, or waits for approval in the channel, where others can read it, as the project sets.",
    );
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | answeredBy === undefined && → answeredBy !== undefined &&
it("TI-SCHEDULEANSWER: An answered schedule keeps the edited brief for copying and blocks another submission.", async () => {
  for (const by of ["An Owner or Admin", "You"])
    await inPage(async (host, show) => {
      let writes = 0;
      const initial = {
        card: "schedule:p:t:k",
        name: "Updates",
        brief: "Check updates",
        rule: { every: "day", at: "09:00", timeZone: "UTC" },
      } as const;
      const page = (answeredBy?: string, action: Action = { kind: "idle" }) =>
        createElement(AppSchedulesView, {
          name: "App",
          initial,
          answeredBy,
          controls: controls([], action, () => {
            writes++;
          }),
        });
      await show(page());
      if (by === "You") {
        await act(async () => host.querySelector("form")!.requestSubmit());
        await show(page(undefined, working));
      }
      await type(fieldOf(host, "Brief")!, "Review open changes");
      await show(page(by, by === "You" ? done : { kind: "idle" }));
      expect(fieldOf(host, "App's new schedule")?.value).toBe(initial.name);
      expect(fieldOf(host, "Brief")?.value).toBe("Review open changes");
      expect(host.querySelector('button[type="submit"]')).toBeNull();
      expect(host.textContent).toContain(
        `${by} already added this schedule. Your changes aren't in it.`,
      );
      await act(async () => host.querySelector("form")!.requestSubmit());
      expect(writes).toBe(by === "You" ? 1 : 0);
    });
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | if (initial?.card) return setHeld(typed); → if (initial?.card) return;
it("TI-SCHEDULECLOSE: An answered schedule form closes by itself only when it holds nothing unsent.", async () => {
  for (const edited of [false, true])
    await inPage(async (host, show) => {
      let closed = 0;
      const page = (answeredBy?: string, action: Action = { kind: "idle" }) =>
        createElement(AppSchedulesView, {
          name: "App",
          initial: {
            card: "schedule:p:t:k",
            name: "Updates",
            brief: "Check updates",
            rule: { every: "day", at: "09:00", timeZone: "UTC" },
          },
          answeredBy,
          onAnswered: () => {
            closed++;
          },
          controls: controls([], action, () => {}),
        });
      await show(page());
      await type(fieldOf(host, "Brief")!, "Review open changes");
      await act(async () => host.querySelector("form")!.requestSubmit());
      await show(page(undefined, working));
      if (edited) await type(fieldOf(host, "Brief")!, "Review every change");
      await show(page("You", done));
      expect(closed).toBe(edited ? 0 : 1);
    });
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | answeredBy !== undefined && typed === held → answeredBy !== undefined
it("TI-SCHEDULELOST: Of two admins who edit one proposal and both press Add schedule, the one HQ refuses keeps the edited brief to copy, whichever arrives first, its refusal or the other's approval, and one who changed nothing has nothing to keep; breaks: the sheet closes and the brief its admin wrote is nowhere", async () => {
  for (const [edited, refusedFirst] of [
    [true, true],
    [true, false],
    [false, true],
  ] as const)
    await inPage(async (host, show) => {
      let closed = 0;
      const page = (answeredBy?: string, action: Action = { kind: "idle" }) =>
        createElement(AppSchedulesView, {
          name: "App",
          initial: {
            card: "schedule:p:t:k",
            name: "Updates",
            brief: "Check updates",
            rule: { every: "day", at: "09:00", timeZone: "UTC" },
          },
          answeredBy,
          onAnswered: () => {
            closed++;
          },
          controls: controls([], action, () => {}),
        });
      const refused = { kind: "failed", words: "It was decided already." } as unknown as Action;
      await show(page());
      if (edited) await type(fieldOf(host, "Brief")!, "Review open changes");
      await act(async () => host.querySelector("form")!.requestSubmit());
      await show(page(undefined, working));
      await show(refusedFirst ? page(undefined, refused) : page("Ada", working));
      await show(page("Ada", refused));
      expect(closed).toBe(edited ? 0 : 1);
      expect(fieldOf(host, "Brief")?.value).toBe(edited ? "Review open changes" : "Check updates");
    });
});

// witness: apps/web/src/components/zerops/automation/TasksFrom.tsx | if (previous.current === open) return; → if (previous.current !== open) return;
it("TI-SOURCEENTRY: A Discord channel changed elsewhere reaches both the opened form and the list on return.", async () => {
  let current = "help";
  const nothing = () => {};
  function Page({ open }: { open: boolean }) {
    const [name, setName] = useState(current);
    const held = { channel: { appId: "app", channelId: "id", channel: name } };
    const sources = sourceRows({
      intake: null,
      discord: { state: "known", held, checking: false, stale: false },
      slack: { state: "withheld" },
      webhooks: { state: "withheld" },
      schedules: { state: "withheld" },
      slackConnected: true,
      discordConnected: true,
    });
    const admin = {
      onReadAgain: (kind: string) => {
        if (kind === "discord") setName(current);
      },
      onEdit: nothing,
      onTakeFrom: nothing,
    };
    // The Automation page reads its sources again as it comes back from a form, or goes to one.
    useSourcesReadOnReturn(open ? "discord" : undefined, admin.onReadAgain);
    return open
      ? createElement(AppChannelView, {
          source: "discord",
          controls: controls(held, { kind: "idle" }),
        })
      : createElement(TasksFromView, {
          sources,
          admin,
          board: createElement("a"),
          waiting: 0,
        });
  }
  await inPage(async (host, show) => {
    await show(createElement(Page, { open: false }));
    expect(host.textContent).toContain("#help");
    current = "ideas";
    await show(createElement(Page, { open: true }));
    expect(host.textContent).toContain("#ideas");
    current = "bugs";
    await show(createElement(Page, { open: false }));
    expect(host.textContent).toContain("#bugs");
  });
});
