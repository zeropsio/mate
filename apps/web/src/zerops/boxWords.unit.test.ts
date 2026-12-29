import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "../composerDraftStore";
import { keepBoxWords, setBoxWords } from "./boxWords";
import { holdMateWords, useHeldWords } from "./heldWords";

const threadRef = scopeThreadRef(EnvironmentId.make("env-ada"), ThreadId.make("talk-ada"));
const words = (text: string) => ({
  projectId: "p-ada",
  name: "Ada",
  threadRef,
  text,
  close: () => {},
});
const draft = () => useComposerDraftStore.getState().getComposerDraft(threadRef)?.prompt ?? "";
afterEach(() => {
  setBoxWords(null);
  useHeldWords.setState({ byProject: {} });
  useComposerDraftStore.getState().setPrompt(threadRef, "");
});

// witness: apps/web/src/zerops/heldWords.ts | `${typed}\n\n${text}` → text
it("CDS-BOXWORDS-DRAFT: Words left in the jump box wait in their Mate's message, under a draft already there, once; breaks: a pressed notification or another organization loses a message half written, or the draft it lands on.", () => {
  setBoxWords(words("Check the totals"));
  keepBoxWords();
  expect(draft()).toBe("Check the totals");
  keepBoxWords();
  expect(draft()).toBe("Check the totals");
  setBoxWords(words("als"));
  keepBoxWords();
  expect(draft()).toBe("Check the totals\n\nals");
});

// witness: apps/web/src/zerops/boxWords.ts | next.threadRef ?? typed?.threadRef ?? null → next.threadRef
it("CDS-BOXWORDS-LEFT: Words go to the conversation they were typed for, also once the menu no longer says which; breaks: the organization changes under the box and its words have nowhere to go.", () => {
  setBoxWords(words("Check"));
  setBoxWords({ ...words("Check the totals"), threadRef: null });
  keepBoxWords();
  expect(draft()).toBe("Check the totals");
});

// witness: apps/web/src/zerops/boxWords.ts | words.projectId)?.text === text → words.projectId)?.text === null
it("CDS-BOXWORDS-SENT: Words already on their way to the Mate are not left in its message too; breaks: a message sent from the jump box goes a second time from the conversation.", () => {
  setBoxWords(words("Check the totals"));
  holdMateWords({
    projectId: "p-ada",
    name: "Ada",
    threadId: "talk-ada",
    text: "Check the totals",
  });
  keepBoxWords();
  expect(draft()).toBe("");
});
