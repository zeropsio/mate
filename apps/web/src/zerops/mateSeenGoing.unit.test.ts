import { expect, it } from "vite-plus/test";

import { mateNoticeVoice } from "./mateNoticeVoice";
import { mateSeenGoing } from "./mateSeenGoing";

const ENV = "env-wren";
const now = { environmentId: ENV, projectId: "p", name: "Wren", going: false, placed: true };
const seen = { environmentId: ENV, projectId: "p", name: "Wren" };
const spoken = (deletion: "deleting" | "deleted" | undefined, mateName: string) => {
  const voice = mateNoticeVoice({
    reachability: { kind: "gone", because: "complete-scope-omits-verified" },
    conversationShown: false,
    mateName,
    nowMs: 0,
    deletion,
  });
  return voice.surface === "none" ? undefined : voice.text;
};

// witness: apps/web/src/zerops/mateSeenGoing.ts | return { ...seen, state: "deleted" }; → return null;
it("CDS-MATE-SEEN-GOING: A Mate deleted while its conversation is open reads as being deleted and then as deleted, by its name, once HQ and Zerops name it no more; breaks: a colleague reads that Zerops has not confirmed their access beside a menu row that says Deleting", () => {
  const going = mateSeenGoing(null, { ...now, going: true });
  expect(going).toEqual({ ...seen, state: "deleting" });
  const gone = mateSeenGoing(going, { ...now, name: undefined, placed: false });
  expect(gone).toEqual({ ...seen, state: "deleted" });
  // HQ not read says nothing; a deletion that stopped leaves the Mate standing.
  expect(mateSeenGoing(going, { ...now, placed: null })).toBe(going);
  expect(mateSeenGoing(going, now)).toBeNull();
  // Another conversation's Mate, and one that only left the listing, are no deletion.
  expect(mateSeenGoing(going, { ...now, environmentId: "env-other", placed: false })).toBeNull();
  expect(mateSeenGoing(null, { ...now, placed: false })).toBeNull();
  expect(spoken(going?.state, "Wren")).toMatch(/^Wren is being deleted\./);
  expect(spoken(gone?.state, "Wren")).toMatch(/^Wren's project was deleted\./);
  expect(spoken(undefined, "Wren")).toMatch(/isn't listed for this account/);
});
