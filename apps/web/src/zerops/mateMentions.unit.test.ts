import { expect, it } from "vite-plus/test";

import {
  type MentionableMate,
  mateMentionMatcher,
  mateMentionNotes,
  namesUnknownMate,
} from "./mateMentions";

// Nova's person names two of their other Mates: Quill works on Nova's app, Wren on another one.
const QUILL: MentionableMate = {
  projectId: "p-quill",
  name: "Quill",
  project: "Plant shop",
  appId: "app-plants",
  tint: "violet",
  shape: "gem",
};
const WREN: MentionableMate = {
  projectId: "p-wren",
  name: "Wren",
  project: "Billing",
  appId: "app-billing",
  tint: "olive",
  shape: "clover",
};

// witness: apps/web/src/zerops/mateMentions.ts |     ownAppId !== undefined && mate.appId === ownAppId →     ownAppId !== undefined && mate.appId !== ownAppId
it("CDS-MENTION-SAME-APP: A Mate the person names with @ is told to the Mate as working on the same app when it does, and by its project when it works on another; breaks: the Mate reads a colleague on its own app as a stranger whose project may differ and answers for it", () => {
  const [quill, wren] = mateMentionNotes(
    "@Quill and @Wren, which columns?",
    [QUILL, WREN],
    "app-plants",
  );
  expect(quill).toContain("working on the same app as you");
  expect(quill).toContain("projectId p-quill");
  expect(wren).not.toContain("same app");
  expect(wren).toContain('in the project "Billing"');
});

// witness: apps/web/src/zerops/mateMentions.ts | if (!known.has(index) && standsAsWord(text, index, index + token.length)) return true; → if (!known.has(index)) return true;
it("CDS-NAMEUNKNOWN: Words that name somebody else than the person's own Mates have the colleagues' read, a path or an address does not; breaks: opening any conversation asks HQ, or a colleague's name stays plain words", () => {
  const own = mateMentionMatcher([QUILL, WREN]);
  for (const text of ["ask @Kei, please", '@"Quill (Docs)" which one?', "@Quill and @Žofie."])
    expect(namesUnknownMate(text, own), text).toBe(true);
  for (const text of [
    "@Quill, which columns?",
    "read @src/main.ts and @README.md",
    "write to ada@kei.dev",
    "no name at all",
  ])
    expect(namesUnknownMate(text, own), text).toBe(false);
});
