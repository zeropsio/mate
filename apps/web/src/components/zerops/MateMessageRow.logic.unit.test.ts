import { mateMessageNoticeHeading } from "@t3tools/contracts";
import { failedTryOnMain } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { noticeStackLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import { noticeChanges, repairNotice } from "../../design/mate-notice.fixtures.ts";
import { mateNoticeLook, noticePersonSentence } from "./MateMessageRow.logic.ts";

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

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts |     settled === undefined && →     true &&
it("MN-CHECKSETTLED: A settled check notice says how its change moved on, never the failure it no longer tells; breaks: a person reads a Preview build failure under a check mark after a Retry replaced it", () => {
  const { previewBuild } = failedTryOnMain;
  const { item } = noticeStackLiterals.previewFailure;
  const notice = {
    ...item,
    about: { ...item.about, buildId: previewBuild.id },
    settled: "obsolete" as const,
  };
  const heading = mateNoticeLook(notice, failedTryOnMain).heading;
  expect([heading.includes("no longer current"), heading.includes(previewBuild.reason)]).toEqual([
    true,
    false,
  ]);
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

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts |         : `"${named}" did not build on the Preview`; →         : `"${named}" did not pass on the Preview`;
it("MN-STAGECHECK: A delivered repair notice of HQ's stage check says the Draft did not pass its build check once its build is read, and before that only that it did not build, never that an Accept failed; breaks: a person reads a refused Accept they never made", () => {
  const { previewBuild } = failedTryOnMain;
  const { item } = noticeStackLiterals.previewFailure;
  const notice = { ...item, about: { ...item.about, buildId: previewBuild.id } };
  const checked = {
    ...failedTryOnMain,
    previewBuild: { ...previewBuild, origin: "describe" as const },
  };
  expect([
    mateNoticeLook(notice, checked).heading.includes("did not pass its build check"),
    mateNoticeLook(notice, undefined).heading.includes("did not build on the Preview"),
  ]).toEqual([true, true]);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | const outdated = "refused" in about && moved != null && moved !== about.head; → const outdated = false;
it("MN-REFUSALHEAD: A refusal notice is drawn while its change stands at the head HQ refused, or is not read yet, and not once a push moved the change's branch on; a conflict notice keeps its own settlement; breaks: the person reads that HQ couldn't merge a change whose new head HQ has not judged yet", () => {
  const head = "a".repeat(40);
  const refusal = {
    id: "setup-refused",
    kind: "notice",
    about: {
      appId: "app",
      repo: "group",
      number: 13,
      branch: "keeps-secrets",
      head,
      refused: "too_large",
    },
  } as const;
  const at = (moved: string | null) => ({ repos: [{ repo: "group", head: moved }] });
  const outdated = (
    item: Parameters<typeof mateNoticeLook>[0],
    change: Parameters<typeof mateNoticeLook>[1],
  ) => mateNoticeLook(item, change).outdated;
  expect({
    atItsHead: outdated(refusal, at(head)),
    unread: outdated(refusal, undefined),
    noHead: outdated(refusal, at(null)),
    pushed: outdated(refusal, at("b".repeat(40))),
    conflict: outdated(repairNotice.item, at("b".repeat(40))),
  }).toEqual({ atItsHead: false, unread: false, noHead: false, pushed: true, conflict: false });
});
