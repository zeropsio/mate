import { EnvironmentId, MessageId, ThreadId, type CrewTask } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { expect, it } from "vite-plus/test";

import type { ChatMessage } from "../../types";
import { beginCrewSending, crewSendingOf } from "./crewSending";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const ref = (name: string) => scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make(name));
const at = "2026-01-01T10:00:00.000Z";
const item = (id: string, text: string, more: Partial<ChatMessage> = {}): ChatMessage => ({
  ...{ id: MessageId.make(id), role: "user", text, turnId: null, streaming: false },
  ...{ createdAt: at, updatedAt: at, ...more },
});
const press = (thread: ReturnType<typeof ref>, text: string, drawn: ReadonlyArray<ChatMessage>) =>
  beginCrewSending(thread, {
    ...{ messageId: MessageId.make(`press:${text}`), text, drawn },
    ...{ images: [], files: [] },
  });

// witness: apps/web/src/components/chat/crewSending.ts | .filter((send) => !isOver(send, drawn, pieces)) → .filter(({ message }) => message.sending !== true)
it("CS-SENDINGSHOWN: A message to a crewmate stands in the conversation as sending from its press until its answer, and as sent until the crew writes it there; breaks: its words are nowhere while a lost answer has it sent again for most of a minute", () => {
  const thread = ref("shown");
  const before = [item("m1", "Fix the footer")];
  const send = press(thread, "Fix the footer", before);
  const [shown] = crewSendingOf(thread, before);
  expect(shown).toMatchObject({ text: "Fix the footer", role: "user", sending: true });
  const rows = deriveMessagesTimelineRows({
    timelineEntries: [{ kind: "message", id: "press", createdAt: at, message: shown! }],
    isWorking: false,
    activeTurnStartedAt: null,
    runCards: {},
  });
  expect(rows).toContainEqual(expect.objectContaining({ kind: "message", receipt: "sending" }));
  send.taken();
  send.end();
  expect(crewSendingOf(thread, before)).toMatchObject([
    { text: "Fix the footer", sending: undefined },
  ]);
  expect(crewSendingOf(thread, [...before, item("m2", "Fix the footer")])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | .slice(last + 1) → .slice(0)
it("CS-SENDINGHELD: Words the crew took stand until the crew's own copy of them is drawn: neither an older page of the conversation nor another device's message ends them; breaks: they vanish while a builder's copy is being made, and the person sends them again", () => {
  const thread = ref("held");
  const before = [item("m1", "Hello"), item("m2", "Make it red")];
  const send = press(thread, "Fix the footer", before);
  send.taken();
  send.end();
  const words = (drawn: ReadonlyArray<ChatMessage>) =>
    crewSendingOf(thread, drawn).map(({ text }) => text);
  expect(words([item("m0", "Fix the footer"), ...before])).toEqual(["Fix the footer"]);
  expect(words([...before, item("m3", "Another device's words")])).toEqual(["Fix the footer"]);
  expect(words([...before, item("m3", "Other"), item("m4", "Fix the footer")])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | spaced(withoutAttachmentLabels(text)) → spaced(text)
it("CS-SENDINGPICTURE: A message with a picture gives way to the crew's copy of it also where its picture has another number there; breaks: the same words stand twice until the page is reloaded", () => {
  const thread = ref("picture");
  const send = press(thread, "Like this:\n[Picture 1]\nbut blue", []);
  send.taken();
  const drawn = item("m1", "Earlier:\n[Picture 1]\n\nLike this:\n[Picture 2]\nbut blue");
  expect(crewSendingOf(thread, [])).toHaveLength(1);
  expect(crewSendingOf(thread, [drawn])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | plain(message.text) === "" ? spaced : plain → plain
it("CS-SENDINGWORDLESS: A message that is only a picture stands until the crew's copy of it is drawn, not until any other message is; breaks: a colleague's message takes the picture off the screen while it is sent again", () => {
  const thread = ref("wordless");
  press(thread, "[Picture 1]", []);
  expect(crewSendingOf(thread, [item("m1", "Another device's words")])).toHaveLength(1);
  // Another message without words, a file alone, is not its copy either.
  expect(crewSendingOf(thread, [item("m1", "")])).toHaveLength(1);
  expect(crewSendingOf(thread, [item("m1", "[Picture 1]")])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | `${text}\n\n${crewCard?.why ?? ""}` → text
it("CS-SENDINGONCE: While its answer is lost, the crew's own copy takes the sending one's place, alone, joined with other words or in a task's card, and nobody else's message does; breaks: the same words stand twice, or another message hides them", () => {
  const thread = ref("once");
  press(thread, "Fix the footer", []);
  const words = (drawn: ReadonlyArray<ChatMessage>) =>
    crewSendingOf(thread, drawn).map(({ text }) => text);
  expect(words([item("m1", "Another device's words")])).toEqual(["Fix the footer"]);
  expect(words([item("m1", "Kept words\n\nFix the  footer")])).toEqual([]);
  expect(words([item("m1", "Fix the footer on mobile")])).toEqual(["Fix the footer"]);
  const why = "Fix the footer";
  const card = { taskId: null, number: null, title: "Footer", why, doneWhen: null, links: [] };
  expect(words([item("m1", "", { crewCard: { kind: "message", ...card } })])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | message.id !== id || message.sending !== true → message.id !== id || true
it("CS-SENDINGOVER: A send nobody took leaves the conversation with its end, where its words stand elsewhere, and a repeat under the same id stands once; breaks: refused words stand both as sending and in the composer", () => {
  const thread = ref("over");
  press(thread, "Fix the footer", []);
  const again = press(thread, "Fix the footer", []);
  expect(crewSendingOf(thread, [])).toHaveLength(1);
  again.end();
  expect(crewSendingOf(thread, [])).toEqual([]);
});

// witness: apps/web/src/components/chat/crewSending.ts | crewPieceRead(piece).discarded && piece.attempts === 0 → false
it("CS-SENDINGUNREAD: Words whose piece was taken off before its builder began it say in place that nobody read them, and words of another piece do not, nor of one its builder began; breaks: they stand as sent until the page is reloaded, and then they are gone", () => {
  const thread = ref("unread");
  const texts = ["Fix the footer", "Make it red", "Say it shorter"];
  for (const text of texts) press(thread, text, []).taken();
  const piece = (text: string, state: CrewTask["state"], attempts = 0) => ({
    ...{ id: `task:${text}`, state, attempts, pressId: `press:${text}` },
  });
  const shown = crewSendingOf(
    thread,
    [],
    [
      piece("Fix the footer", "discarded"),
      piece("Make it red", "queued"),
      // Begun before it was taken off, its card in turns this page has not loaded.
      piece("Say it shorter", "discarded", 1),
    ],
  );
  const rows = deriveMessagesTimelineRows({
    timelineEntries: shown.map((message) => ({
      ...{ kind: "message" as const, id: message.id, createdAt: at, message },
    })),
    isWorking: false,
    activeTurnStartedAt: null,
    runCards: {},
  });
  expect(
    rows.flatMap((row) => (row.kind === "message" ? [[row.message.text, row.receipt]] : [])),
  ).toEqual([
    ["Fix the footer", "undelivered"],
    ["Make it red", "sent"],
  ]);
});

// witness: apps/web/src/components/chat/crewSending.ts | crewCard?.taskId === piece.id → false
it("CS-SENDINGEDITED: A piece's card takes the place of the message that opened it also where its brief was rewritten meanwhile; breaks: the first words stand under the piece as still on their way", () => {
  const thread = ref("edited");
  press(thread, "Fix the footer", []).taken();
  const card = { number: 1, title: "Footer", why: "Fix the header", doneWhen: null, links: [] };
  const drawn = item("m1", "", { crewCard: { kind: "task", taskId: "task-1", ...card } });
  const piece = {
    id: "task-1",
    state: "working" as const,
    attempts: 1,
    pressId: "press:Fix the footer",
  };
  expect(crewSendingOf(thread, [drawn], [])).toHaveLength(1);
  expect(crewSendingOf(thread, [drawn], [piece])).toEqual([]);
});
