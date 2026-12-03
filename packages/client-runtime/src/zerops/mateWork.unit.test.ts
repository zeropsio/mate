import { expect, it } from "vite-plus/test";

import { draftChatWorking } from "./mateWork.ts";
import { mateWorkLiterals as literal } from "./standingLiterals.ts";

const [footer] = literal.footer.lines;
const [, rin] = literal.list.lines;
const [joined] = literal.twoBranches.lines;
const searchHelper = { ...joined, branch: "helper/search", kind: "helper" } as const;

// witness: packages/client-runtime/src/zerops/mateWork.ts | line.repo === repo && line.change === number && → line.repo === repo && line.change !== undefined &&
it("ZV373: A Draft's chat works only while the conversation that holds that Draft's copy works; breaks: a ready Draft says its Mate is working when another chat is", () => {
  const held = { ...footer, change: 1, holder: { conversationId: "chat-1" } };
  const other = {
    ...footer,
    branch: "search-box",
    change: 2,
    holder: { conversationId: "chat-2" },
  };
  const writing = { ...held, writes: held.branch };
  const { holder: _holder, ...unheld } = held;
  const taskOnly = { ...rin, change: 1, holder: { taskId: "task-1" } };
  const crewmate = { ...joined, change: 1 };
  const helper = { ...searchHelper, change: 1, holder: { conversationId: "chat-1" } };
  const rows = [
    ["its chat works", [held], ["chat-1"], "web", 1, true],
    ["its chat is idle", [held], [], "web", 1, undefined],
    ["no report", undefined, ["chat-1"], "web", 1, undefined],
    ["no line for the change", [footer], ["chat-1"], "web", 1, undefined],
    ["no holder", [unheld], ["chat-1"], "web", 1, undefined],
    ["a crewmate holds it", [crewmate], ["chat-1"], "web", 1, undefined],
    ["a task holds it", [taskOnly], ["chat-1"], "web", 1, undefined],
    ["a helper's copy", [helper], ["chat-1"], "web", 1, undefined],
    ["two Drafts, the working chat's", [held, other], ["chat-2"], "web", 2, true],
    ["two Drafts, the idle chat's", [held, other], ["chat-2"], "web", 1, undefined],
    ["the same branch in another repository", [held], ["chat-1"], "api", 1, undefined],
    ["writes names it, its chat idle", [writing], ["chat-2"], "web", 1, undefined],
  ] as const;
  for (const [label, lines, working, repo, number, expected] of rows) {
    const chats: ReadonlyArray<string> = working;
    const answer = draftChatWorking(lines, repo, number, (id) => chats.includes(id));
    expect(answer, label).toBe(expected);
  }
});
