import { mateMessageNoticeHeading } from "@t3tools/contracts";
import { failedTryOnMain } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { noticeStackLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import { noticeChanges, repairNotice } from "../../design/mate-notice.fixtures.ts";
import { mateNoticeLook, noticeChecksOf, noticePersonSentence } from "./MateMessageRow.logic.ts";

// witness: packages/contracts/src/mateMessage.ts | if (previewBuild && github) → if (previewBuild || github)
it("MN116: A delivered check notice names which checks failed, whether the change has a title or only a number; breaks: a Preview build failure looks like a GitHub failure", () => {
  const failures = [
    {
      failed: ["preview-build"],
      named: 'Preview build failed with "Guestbook"',
      numbered: 'Preview build failed with "#57"',
    },
    {
      failed: ["github"],
      named: "GitHub's checks failed on Guestbook",
      numbered: "GitHub's checks failed on #57",
    },
    {
      failed: ["preview-build", "github"],
      named: "Preview build failed, and GitHub's checks failed, on Guestbook",
      numbered: "Preview build failed, and GitHub's checks failed, on #57",
    },
  ] as const;
  for (const failure of failures) {
    const about = { number: 57, failed: failure.failed };
    expect({
      named: mateMessageNoticeHeading(about, "Guestbook"),
      numbered: mateMessageNoticeHeading(about),
    }).toEqual({
      named: failure.named,
      numbered: failure.numbered,
    });
  }
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | `${mate} was told.` → `${mate} is fixing it.`
it("MN262: A delivered check notice says only that the Mate was told; breaks: delivery promises a repair that never started", () => {
  expect(noticePersonSentence("Abel")).toBe("Abel was told.");
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | const [, name = "", conclusion = "", url] = match; → const [, conclusion = "", name = "", url] = match;
it("MN362: A delivered check notice names each failed check its words list, with how it ended and its page on GitHub; breaks: a check reads under another's name or opens another's page", () => {
  const words =
    "GitHub's checks failed on change #7 (repository code, branch work): pull request #8 https://github.com/pr/8, commit 1234567890abcdef1234567890abcdef12345678.\n- build: failure, check run 101, https://github.com/check/101\n- test: timed_out, check run 102, https://github.com/check/102";
  expect(noticeChecksOf(words)).toEqual([
    { name: "build", conclusion: "failure", url: "https://github.com/check/101" },
    { name: "test", conclusion: "timed_out", url: "https://github.com/check/102" },
  ]);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | mateMessageNoticeHeading(item.about, title, settled) → mateMessageNoticeHeading(item.about, undefined, settled)
it("MN190: A delivered conflict notice settles when HQ says its change merged or was dropped and uses the title when known and the number otherwise; breaks: a settled notice loses its change title", () => {
  const { item } = repairNotice;
  const number = `#${item.about.number}`;

  expect(mateNoticeLook(item, noticeChanges.conflict).settled).toBeUndefined();
  for (const [change, settled] of [
    [noticeChanges.merged, "merged"],
    [noticeChanges.dropped, "closed"],
  ] as const) {
    const named = mateNoticeLook(item, change);
    expect(named.settled).toBe(settled);
    expect(named.heading).toContain(change.title);
    expect(named.heading).not.toContain(number);
    expect(mateNoticeLook({ ...item, settled }, undefined).heading).toContain(number);
  }
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | build?.state === "failed" && build.id === item.about.buildId → build?.state === "failed"
it("MN319: A delivered repair notice reads failure details only from the build it names.", () => {
  const { previewBuild } = failedTryOnMain;
  const { item } = noticeStackLiterals.previewFailure;
  const notice = { ...item, about: { ...item.about, buildId: previewBuild.id } };
  const newer = { ...failedTryOnMain, previewBuild: { ...previewBuild, id: "another-try" } };
  expect(mateNoticeLook(notice, failedTryOnMain).heading).toContain(previewBuild.reason);
  expect(mateNoticeLook(notice, newer).heading).not.toContain(previewBuild.reason);
});
