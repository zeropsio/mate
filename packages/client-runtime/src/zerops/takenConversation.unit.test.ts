import { MessageId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  strandedTakes,
  takeLandsIn,
  takeMainOf,
  takenBriefOf,
  takenBriefTurn,
} from "./takenConversation.ts";

const REPOT = { id: "task-repot", title: "Repot the ferns" };
const WRAP = { id: "task-wrap", title: "Offer gift wrapping" };

// witness: packages/client-runtime/src/zerops/takenConversation.ts | if (!conversations.listed || !conversations.namesTaken) return NONE; → if (!conversations.listed) return NONE;
it("ZV221: A task the reader took for their Mate is stranded, offering to send its brief again, only where that Mate's conversations are read whole here from a server that names each one's taken task; breaks: a Mate on an older server, or one whose rows are still arriving, offers a second conversation for every task it took", () => {
  const carried = ["task-other"];
  expect(strandedTakes([REPOT], undefined)).toEqual([]);
  expect(strandedTakes([REPOT], { listed: true, namesTaken: false, carried })).toEqual([]);
  expect(strandedTakes([REPOT], { listed: false, namesTaken: true, carried })).toEqual([]);
  expect(strandedTakes([REPOT], { listed: true, namesTaken: true, carried })).toEqual([REPOT]);
});

// witness: packages/client-runtime/src/zerops/takenConversation.ts | const stranded = taken.filter((task) => !carried.has(task.id)); → const stranded = taken.filter((task) => carried.has(task.id));
it("ZV222: A taken task one of its Mate's conversations carries is not stranded, and one none of them carries is; breaks: a task whose conversation opened still offers to open it again, or a Take whose conversation never opened offers no way to open it", () => {
  const conversations = {
    listed: true,
    namesTaken: true,
    carried: [WRAP.id],
  };
  expect(strandedTakes([REPOT, WRAP], conversations)).toEqual([REPOT]);
  expect(strandedTakes([WRAP], conversations)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/takenConversation.ts | return takesIntoMain && main !== undefined → return main !== undefined
it("ZV223: A Take sends its brief into the Mate's main conversation where its server takes a brief into a conversation under way, and opens a new conversation for the task on an older server or for a Mate with no conversation yet; breaks: every Take strands on a Mate not yet updated, whose engine refuses a brief into its main conversation", () => {
  const main = { id: "c-main" };
  expect({
    updated: takeLandsIn(true, main),
    older: takeLandsIn(false, main),
    none: takeLandsIn(true, undefined),
  }).toEqual({
    updated: { kind: "main", conversationId: "c-main" },
    older: { kind: "new" },
    none: { kind: "new" },
  });
});

// witness: packages/client-runtime/src/zerops/takenConversation.ts | if (!read.listed || !read.shellArrived) return undefined; → if (!read.listed) return undefined;
it("ZV371: A Take finds its Mate's main conversation only once the Mate's conversations are listed whole and its shell has arrived here, and finds none for a Mate with no conversation; breaks: a Take pressed on a page that never opened the Mate reads it as having no conversation and opens a new one for every task", () => {
  const spoken = {
    id: "c-main",
    archivedAt: null,
    createdAt: "2026-11-01T08:00:00.000Z",
    updatedAt: "2026-11-29T23:12:00.000Z",
    latestUserMessageAt: "2026-11-29T23:12:00.000Z",
  };
  expect({
    unlisted: takeMainOf({ listed: false, shellArrived: true, conversations: [spoken] }),
    arriving: takeMainOf({ listed: true, shellArrived: false, conversations: [] }),
    read: takeMainOf({ listed: true, shellArrived: true, conversations: [spoken] }),
    none: takeMainOf({ listed: true, shellArrived: true, conversations: [] }),
  }).toEqual({
    unlisted: undefined,
    arriving: undefined,
    read: { main: spoken },
    none: { main: undefined },
  });
});

// witness: packages/client-runtime/src/zerops/takenConversation.ts |     taken, →
it("ZV225: A Take sends its task's brief into its Mate's main conversation itself, as a turn of that conversation's own model and modes that carries the task; breaks: a brief taken while the Mate works is steered into the turn under way, or never names its task there, so the task stands stranded on the Board", () => {
  const main = {
    id: ThreadId.make("c-main"),
    modelSelection: { instanceId: ProviderInstanceId.make("claude"), model: "claude-sonnet" },
    runtimeMode: "full-access" as const,
    interactionMode: "default" as const,
  };
  const taken = {
    taskId: "task-repot",
    source: { kind: "board" as const, putBy: "u-dana", title: "Repot the ferns" },
  };
  expect(
    takenBriefTurn(
      main,
      { text: "Repot every fern.", attachments: [] },
      taken,
      MessageId.make("m-1"),
      "2026-11-28T10:00:00.000Z",
    ),
  ).toEqual({
    threadId: "c-main",
    message: { messageId: "m-1", role: "user", text: "Repot every fern.", attachments: [] },
    modelSelection: { instanceId: "claude", model: "claude-sonnet" },
    runtimeMode: "full-access",
    interactionMode: "default",
    taken: {
      taskId: "task-repot",
      source: { kind: "board", putBy: "u-dana", title: "Repot the ferns" },
    },
    createdAt: "2026-11-28T10:00:00.000Z",
  });
});

// witness: packages/client-runtime/src/zerops/takenConversation.ts | return picture == null ? [] : [picture]; → return picture == null ? [] : [handed[0]!];
it("ZV404: A Take sends its brief's pictures that reached the Mate as its turn's pictures in the brief's order, its words naming each where it stood, and one that could not be read as a line saying so, never holding the brief back; breaks: the agent's picture n is another picture, or a picture HQ would not hand over strands the task", () => {
  const app = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
  const at = (id: string) => `/api/apps/${app}/tasks/attachments/${id}`;
  const brief = [
    "Repot like this:",
    `![Picture 1](${at("9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a4")})`,
    `![Picture 2](${at("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d")})`,
    `![Picture 3](${at("1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e")})`,
  ].join("\n");
  const picture = (id: string) => ({
    type: "image" as const,
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 10,
  });
  expect(takenBriefOf(brief, [picture("pot"), null, picture("soil")])).toEqual({
    text: [
      "Repot like this:",
      "[Picture 1]",
      "[A picture stood here; it could not be read]",
      "[Picture 2]",
    ].join("\n"),
    attachments: [picture("pot"), picture("soil")],
  });
});
