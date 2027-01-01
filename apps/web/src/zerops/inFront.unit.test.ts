import { afterEach, expect, it } from "vite-plus/test";
import {
  conversationAsked,
  openMessage,
  ringOf,
  seenAsk,
  seesMessage,
} from "../appShell/bell.logic";
import { hearWorker } from "../appShell/notificationPress";
import { coverConversation, crewsAskIn, hidesConversation, mayFold } from "./inFront";

const browser = Object.getOwnPropertyDescriptor(globalThis, "window");
afterEach(() => {
  if (browser) Object.defineProperty(globalThis, "window", browser);
  else Reflect.deleteProperty(globalThis, "window");
});

const panel = (holds: string | null) => ({
  querySelector: (asked: string) => (asked === holds ? {} : null),
});

// witness: apps/web/src/zerops/inFront.ts | panel?.querySelector("iframe") == null → true
it("CDS-FRAMEDWORDS: What stands open folds for a shared photo or a pressed notification unless it was written in or frames a page, whose typed words cannot be seen; breaks: sharing a photo to the open Mate loses the text typed in its Browser", () => {
  expect(mayFold(false, null)).toBe(true);
  expect(mayFold(false, panel(null))).toBe(true);
  expect(mayFold(true, panel(null))).toBe(false);
  expect(mayFold(false, panel("iframe"))).toBe(false);
});

// witness: apps/web/src/zerops/inFront.ts | surface === "menu" ? mobile : surface === "sheet" || maximized → mobile
it("CDS-PANELCOVER: A sheet or a maximized panel hides the conversation at any width; breaks: a question stays silent behind a tablet's panel.", () => {
  const table = [
    ["menu", true, false, true],
    ["menu", false, false, false],
    ["sheet", true, false, true],
    ["sheet", false, false, true],
    ["inline", false, false, false],
    ["inline", false, true, true],
  ] as const;
  for (const [surface, mobile, maximized, hidden] of table) {
    expect(hidesConversation(surface, mobile, maximized)).toBe(hidden);
  }
});

// witness: apps/web/src/zerops/inFront.ts | reveal && useInFront.subscribe(reveal) → reveal
it("CDS-PANELPRESS: Pressing a notification reveals the open conversation only while the panel covers it", () => {
  const path = "/org/o/env/talk";
  const maximize: (restore: () => void) => () => void = coverConversation;
  const restored: string[] = [];
  const uncover = maximize(() => restored.push("terminal"));
  const press = () => {
    hearWorker({ data: openMessage(path), ports: [] }, () => {});
    return restored.splice(0);
  };
  const covered = press();
  uncover();
  expect([covered, press()]).toEqual([["terminal"], []]);
});

// witness: apps/web/src/zerops/inFront.ts | covers === 0 && → covers >= 0 &&
it("CDS-RINGSCOVERED: A notification stays quiet only over the conversation the person sees; breaks: a question comes without a sound behind the phone's open menu.", () => {
  const says = (page: string, over: number, conversation = "env/talk") => {
    const window = { location: { pathname: page } };
    Object.defineProperty(globalThis, "window", { configurable: true, value: window });
    const back = Array.from({ length: over }, coverConversation);
    const said: unknown[] = [];
    const port = { postMessage: (answer: unknown) => said.push(answer) } as unknown as MessagePort;
    hearWorker({ data: seesMessage(conversation), ports: [port] }, () => {});
    for (const uncover of back) uncover();
    return said[0] === true ? "quiet" : "rings";
  };
  const table = [
    ["its conversation", says("/org/o/env/talk", 0)],
    ["its conversation, the menu over it", says("/org/o/env/talk", 1)],
    ["its conversation, a panel and the menu over it", says("/org/o/env/talk", 2)],
    ["its conversation, the menu closed again", says("/org/o/env/talk", 0)],
    ["another conversation", says("/org/o/env/next", 0)],
    ["another conversation, the menu over it", says("/org/o/env/next", 1)],
    ["its conversation, a push of none", says("/org/o/env/talk", 0, "")],
  ];
  expect(table.map((row) => row.join(" | ")).join("\n")).toBe(
    [
      "its conversation | quiet",
      "its conversation, the menu over it | rings",
      "its conversation, a panel and the menu over it | rings",
      "its conversation, the menu closed again | quiet",
      "another conversation | rings",
      "another conversation, the menu over it | rings",
      "its conversation, a push of none | rings",
    ].join("\n"),
  );
  expect(conversationAsked({ type: "mate-bell-open", conversation: "env/talk" })).toBeNull();
});

// witness: apps/web/src/appShell/bell.logic.ts | if (conversation.startsWith("crew/")) → if (false)
it("CDS-CREWCOVERED: HQ's push of a crew's ask stays quiet over the chat of its Mate where the crew asks, and rings over any other and where the page does not say; breaks: it rings in front of a person who reads the very question", () => {
  const { tag } = ringOf({ title: "Lark", kind: "wait", orgId: "o", tag: "crew:lark" });
  const over = (page: string, covers: number) => {
    const window = { location: { pathname: page } };
    Object.defineProperty(globalThis, "window", { configurable: true, value: window });
    const ask = seenAsk(tag, page);
    if (ask === null) return "rings";
    const back = Array.from({ length: covers }, () => coverConversation());
    const said: unknown[] = [];
    const port = { postMessage: (answer: unknown) => said.push(answer) } as unknown as MessagePort;
    hearWorker({ data: seesMessage(ask.conversation), ports: [port] }, () => {});
    for (const uncover of back) uncover();
    return said[0] === true ? "quiet" : "rings";
  };
  const unknown = over("/org/o/env/main", 0);
  crewsAskIn(new Map([["lark", "env/main"]]));
  expect({
    unknown,
    "its Mate's main chat": over("/org/o/env/main", 0),
    "the menu over it": over("/org/o/env/main", 1),
    "another chat": over("/org/o/env/next", 0),
    "no answer": seenAsk(tag, "/org/o/env/main")?.unanswered,
  }).toEqual({
    unknown: "rings",
    "its Mate's main chat": "quiet",
    "the menu over it": "rings",
    "another chat": "rings",
    "no answer": false,
  });
  crewsAskIn(new Map());
});
