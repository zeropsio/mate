import { expect, it } from "vite-plus/test";
import { changedUnderneathLine, hiddenUnderneath, savedUnderneath } from "./vault/vault.logic";

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | : "tell"; → : "follow";
it("MN-UNDERNEATH: An open vault row nobody typed in follows a value saved by somebody else, one with typed words says what it was changed to before Save replaces it, and the person's own save is no change to tell; breaks: two people edit one value and the second Save drops the first one's without a word", () => {
  const rows = [
    // Nothing changed.
    [{ from: "one", saved: "one", typed: "mine", sent: null }, "same"],
    // Somebody saved, nothing typed here.
    [{ from: "one", saved: "theirs", typed: "one", sent: null }, "follow"],
    // Somebody saved over typed words, also after an own save.
    [{ from: "one", saved: "theirs", typed: "mine", sent: null }, "tell"],
    [{ from: "mine", saved: "theirs", typed: "mine too", sent: "mine" }, "tell"],
    // The own save arrived, typing went on.
    [{ from: "one", saved: "mine", typed: "mine too", sent: "mine" }, "follow"],
    // Both typed the same.
    [{ from: "one", saved: "mine", typed: "mine", sent: null }, "follow"],
  ] as const;
  for (const [row, answer] of rows) expect(savedUnderneath(row)).toBe(answer);
  expect(changedUnderneathLine("theirs", false)).toBe(
    "It was changed to “theirs” while you were editing. Save replaces that.",
  );
  expect(changedUnderneathLine("theirs", true)).not.toContain("theirs");
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | return row.typed && !row.sent ? "tell" : "follow"; → return "follow";
it("MN-UNDERHIDDEN: A hidden value written by somebody else under typed words is told before Save replaces it, never what it is; an empty or only shown field follows it, and so does the person's own save; breaks: two people replace one secret and the second Save drops the first one's without a word", () => {
  const before = "2026-12-25T01:00:00Z";
  const after = "2026-12-25T01:00:09Z";
  const rows = [
    [{ from: before, changedAt: before, typed: true, sent: false }, "same"],
    [{ from: before, changedAt: after, typed: false, sent: false }, "follow"],
    [{ from: before, changedAt: after, typed: true, sent: false }, "tell"],
    [{ from: before, changedAt: after, typed: true, sent: true }, "follow"],
  ] as const;
  for (const [row, answer] of rows) expect(hiddenUnderneath(row)).toBe(answer);
  expect(changedUnderneathLine(null, false)).toBe(
    "It was changed while you were editing. Save replaces that.",
  );
});
