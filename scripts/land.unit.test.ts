// @effect-diagnostics nodeBuiltinImport:off -- compare native flock descriptors by inode.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { numberLocalEntries, unnumberList } from "./check-sentences.ts";
import { requireHqMain } from "./hq-ref.ts";
import { lockedFetch } from "./land-fetch.ts";
import { landingArguments, landingGateCommand, numberedMessage } from "./land.ts";

// witness: scripts/check-sentences.ts | return new Map(entries.map((entry, index) => [sentenceKey(entry), `${prefix}${start + index}`])); → return new Map(entries.map((entry, index) => [sentenceKey(entry), `${prefix}${start + index + 1}`]));
it("GA2: A landing numbers a branch's lane-local sentence from the list's next number without requiring a declared delta", () => {
  expect(() => landingArguments([])).not.toThrow();
  expect(() => landingArguments(["--unknown"])).toThrow();
  expect([
    ...numberLocalEntries([{ id: "AB+1", local: true, sentence: "A branch adds this" }], "AB", 7),
  ]).toEqual([[JSON.stringify(["AB+1", "A branch adds this"]), "AB7"]]);
});

// witness: scripts/check-sentences.ts |     if (text === undefined) renamed.set(numberedKey(entry), `${prefix}+${++local}`); →     if (text !== entry.sentence) renamed.set(numberedKey(entry), `${prefix}+${++local}`);
it("GA54: The gate's autofix gives a list back its base's next: line and turns each id the branch numbered itself into the list's next lane-local id, leaving every sentence's text and every id the base holds; breaks: a branch that numbered its own sentence goes back to its builder for a round, or the autofix renames a landed id", () => {
  const base = "next: AB7\n\n- AB5 — A landed sentence\n- AB6 — Another landed one\n";
  const branch =
    "next: AB9\n\n- AB5 — A landed sentence\n- AB6 — Another landed one, reworded\n- AB+1 — A lane-local one\n- AB7 — A branch adds this\n- AB8 — And this\n";
  const fixed = unnumberList(base, branch, "SENTENCES.md");
  expect(fixed.text).toBe(
    "next: AB7\n\n- AB5 — A landed sentence\n- AB6 — Another landed one, reworded\n- AB+1 — A lane-local one\n- AB+2 — A branch adds this\n- AB+3 — And this\n",
  );
  expect([...fixed.renamed]).toEqual([
    [JSON.stringify(["AB7", "A branch adds this"]), "AB+2"],
    [JSON.stringify(["AB8", "And this"]), "AB+3"],
  ]);
  expect(
    unnumberList(undefined, "next: CD2\n\n- CD1 — A new list's first\n", "SENTENCES.md").text,
  ).toBe("next: CD+\n\n- CD+1 — A new list's first\n");
  expect(unnumberList(base, base, "SENTENCES.md").text).toBe(base);
});

// witness: scripts/check-sentences.ts |     else if (text !== entry.sentence && stands.has(entry.id)) →     else if (text !== entry.sentence && stands.has(entry.sentence))
it("GA+1: The gate's autofix turns a sentence the branch numbered with an id main has since given another sentence back into a lane-local id, leaving main's sentence and its case as they stand; breaks: two branches that numbered the same id are refused at landing, or the autofix renumbers main's sentence", () => {
  const main = "next: AB8\n\n- AB6 — A landed sentence\n- AB7 — Main's own\n";
  // The branch numbered its sentence AB7 on an older main; the rebase kept both lines.
  const rebased =
    "next: AB8\n\n- AB6 — A landed sentence\n- AB7 — Main's own\n- AB7 — The branch's own\n";
  const fixed = unnumberList(main, rebased, "SENTENCES.md");
  expect(fixed.text).toBe(
    "next: AB8\n\n- AB6 — A landed sentence\n- AB7 — Main's own\n- AB+1 — The branch's own\n",
  );
  expect([...fixed.renamed]).toEqual([[JSON.stringify(["AB7", "The branch's own"]), "AB+1"]]);
});

// witness: scripts/land-fetch.ts | const path = NodePath.join(common, "land-fetch.lock"); → const path = NodePath.join(repo, "land-fetch.lock");
it("GA15: Concurrent landing fetches from linked worktrees both advance the shared tracking ref in turn", async () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "land-fetch-"));
  try {
    const checkout = NodePath.join(root, "checkout");
    const worktree = NodePath.join(root, "worktree");
    const common = NodePath.join(checkout, ".git");
    NodeFS.mkdirSync(common, { recursive: true });
    NodeFS.mkdirSync(worktree);

    let ref = "base";
    let firstLock: number | undefined;
    const firstStarted = Promise.withResolvers<void>();
    const letFirstFinish = Promise.withResolvers<void>();
    const firstFinished = Promise.withResolvers<void>();
    const commands =
      (before: string, after: "first" | "second"): Parameters<typeof lockedFetch>[2] =>
      async (command, args, { lockFd }) => {
        if (command === "flock") {
          const inode = NodeFS.fstatSync(lockFd!).ino;
          if (after === "first") firstLock = inode;
          else if (firstLock === inode) {
            letFirstFinish.resolve();
            await firstFinished.promise;
          }
        } else if (args.includes("--git-common-dir")) {
          return { status: 0, stdout: `${common}\n` };
        } else if (args[0] === "rev-parse") {
          return { status: 0, stdout: `${ref}\n` };
        } else if (args[0] === "fetch") {
          if (after === "first") {
            firstStarted.resolve();
            await letFirstFinish.promise;
          }
          if (ref !== before) return { status: 1, stdout: "" };
          ref = after;
        }
        return { status: 0, stdout: "" };
      };

    const first = lockedFetch(checkout, "main", commands("base", "first")).finally(
      firstFinished.resolve,
    );
    await Promise.race([firstStarted.promise, first]);
    const second = lockedFetch(worktree, "main", commands("first", "second")).finally(
      letFirstFinish.resolve,
    );
    expect((await Promise.all([first, second])).map((result) => result.status)).toEqual([0, 0]);
    expect(ref).toBe("second");
  } finally {
    NodeFS.rmSync(root, { force: true, recursive: true });
  }
});

// witness: scripts/hq-ref.ts | const ancestry = await git(["merge-base", "--is-ancestor", ref, sha], checkout); → const ancestry = await git(["merge-base", "--is-ancestor", ref, "FETCH_HEAD"], checkout);
it("GA17: A landing refuses a pin that joins HQ main only after the landing's fetch", async () => {
  const checkout = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "land-hq-pin-"));
  const firstMain = "1".repeat(40);
  const pin = "2".repeat(40);
  let fetchHead = firstMain;
  try {
    const fetched = await lockedFetch(checkout, "main", async (command, args) => {
      if (command === "git" && args[0] === "rev-parse") {
        const value = args.includes("--git-common-dir") ? checkout : fetchHead;
        return { status: 0, stdout: `${value}\n` };
      }
      return { status: 0, stdout: "" };
    });
    const hq = { checkout, sha: fetched.stdout.trim() };
    expect(hq.sha).toBe(firstMain);

    // Another fetch now sees the pin at the tip of HQ main.
    fetchHead = pin;
    const git = (args: ReadonlyArray<string>) => {
      const tip = args.at(-1);
      return { status: (tip === "FETCH_HEAD" ? fetchHead : tip) === pin ? 0 : 1 };
    };
    const accepted = await requireHqMain(pin, hq, git).then(
      () => true,
      () => false,
    );
    expect(accepted).toBe(false);
  } finally {
    NodeFS.rmSync(checkout, { force: true, recursive: true });
  }
});

// witness: scripts/land.ts |     ...(passed === undefined && reused ? [] : ["--full"]), →     ...(reused ? [] : ["--full"]),
it("GA56: A landing's gate reuses passed stages only before the lock and only when the board passed the change; the gate under the lock and every other landing run --full; breaks: a hand landing or the gate under the lock takes a stage's verdict from a cache", () => {
  expect(landingGateCommand("/checkout", "base", undefined, true)).not.toContain("--full");
  expect(landingGateCommand("/checkout", "base", undefined, false)).toContain("--full");
  expect(landingGateCommand("/checkout", "base", "verified", true)).toContain("--full");
});

// witness: scripts/land.ts |   return trailers → return false
it("GA63: A landing's numbering paragraph stands before the message's closing trailer block, which stays the last paragraph; breaks: a numbered commit's Ratchet-grows or Drops-test-file trailers are no longer read as trailers", () => {
  expect(
    numberedMessage(
      "fix: a thing\n\nWhy it was so.\n\nRatchet-grows: a.json - why\nClaude-Session: s\n",
      ["scripts: GA+1 → GA62"],
    ),
  ).toBe(
    "fix: a thing\n\nWhy it was so.\n\nNumbered on landing:\nscripts: GA+1 → GA62\n\nRatchet-grows: a.json - why\nClaude-Session: s",
  );
});
