import { RegistryContext } from "@effect/atom-react";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ChatMarkdown, {
  MarkdownPictureSizesContext,
  WordsOfAnotherMateContext,
} from "../ChatMarkdown";
import { mateMessageNoticeHeading, mateMessageSenderName } from "@t3tools/contracts";
import { failedTryOnMain } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { noticeStackLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";
import {
  mergedChecksNotices,
  noticeChanges,
  repairNotice,
} from "../../design/mate-notice.fixtures.ts";
import { MateMessageRunLine } from "./MateMessageRow.tsx";
import {
  approvedByWords,
  assistantForWords,
  conflictNoticeFiles,
  mateNoticeLook,
  noticePersonSentence,
} from "./MateMessageRow.logic.ts";

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | touched < 2 && →
it("MN-CLASHREPOS: A conflict notice names the repository of each file where its change touches several or it clashes in several, and none where there is one; breaks: a file of the second repository reads as the first's", () => {
  const { about } = repairNotice.item;
  const clashes = [{ repo: "web", paths: ["src/nav.ts"] }];
  const conflict = { version: 0, paths: ["src/nav.ts"], clashes };
  expect(conflictNoticeFiles({ ...about, conflict }, 2)).toEqual([
    { repo: "web", path: "src/nav.ts" },
  ]);
  expect(conflictNoticeFiles({ ...about, conflict }, 1)).toEqual([{ path: "src/nav.ts" }]);
  expect(conflictNoticeFiles(about, 2)).toEqual(about.conflict.paths.map((path) => ({ path })));
});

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

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | mateMessageNoticeHeading(about, title, settled) → mateMessageNoticeHeading(about, undefined, settled)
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

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | if (settled === undefined && → if (true &&
it("MN-CHECKSETTLED: A settled check notice says how its change moved on, never the failure it no longer tells; breaks: a person reads a Preview build failure under a check mark after a Retry replaced it", () => {
  const { previewBuild } = failedTryOnMain;
  const { item } = noticeStackLiterals.previewFailure;
  const notice = {
    ...item,
    about: { ...item.about, buildId: previewBuild.id },
    settled: "obsolete" as const,
  };
  const heading = mateNoticeLook(notice, failedTryOnMain).heading;
  expect([heading.includes("changed after"), heading.includes(previewBuild.reason)]).toEqual([
    true,
    false,
  ]);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | build?.state === "failed" && build.id === about.buildId → build?.state === "failed"
it("MN319: A delivered repair notice reads failure details only from the build it names.", () => {
  const { previewBuild } = failedTryOnMain;
  const { item } = noticeStackLiterals.previewFailure;
  const notice = { ...item, about: { ...item.about, buildId: previewBuild.id } };
  const newer = { ...failedTryOnMain, previewBuild: { ...previewBuild, id: "another-try" } };
  expect(mateNoticeLook(notice, failedTryOnMain).heading).toContain(previewBuild.reason);
  expect(mateNoticeLook(notice, newer).heading).not.toContain(previewBuild.reason);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts |     ("refused" in about && moved != null && moved !== about.head) || →
it("MN-REFUSALHEAD: A refusal notice is drawn while its change stands at the head HQ refused, or is not read yet, and not once a push moved the change's branch on or the change merged; a conflict notice keeps its own settlement; breaks: the person reads that HQ couldn't merge a change whose new head HQ has not judged yet", () => {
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
  const hidden = (
    item: Parameters<typeof mateNoticeLook>[0],
    change: Parameters<typeof mateNoticeLook>[1],
  ) => mateNoticeLook(item, change).hidden;
  expect({
    atItsHead: hidden(refusal, at(head)),
    unread: hidden(refusal, undefined),
    merged: hidden(refusal, {
      ...at(head),
      standing: noticeChanges.merged.standing,
    }),
    noHead: hidden(refusal, at(null)),
    pushed: hidden(refusal, at("b".repeat(40))),
    conflict: hidden(repairNotice.item, at("b".repeat(40))),
  }).toEqual({
    atItsHead: false,
    unread: false,
    merged: true,
    noHead: false,
    pushed: true,
    conflict: false,
  });
});

// witness: apps/web/src/components/zerops/MateMessageRow.tsx | {mateMessageVerb(item)} → {mateMessageVerb({ kind: item.kind })}
it("MN-NOANSWER: The conversation says whether the sender answered, even when a removal ends the wait", () => {
  const from = { projectId: "p", projectName: "", mateName: "" };
  for (const [end, verb] of [
    ["declined", "did not answer"],
    ["answered", "answered"],
  ] as const) {
    const item = { id: "reply", kind: "answer", inReplyTo: "ask", from, end } as const;
    const row = renderToStaticMarkup(createElement(MateMessageRunLine, { item, line: "" }));
    expect(row).toContain(verb);
  }
});

// witness: packages/contracts/src/mateMessage.ts | return message.assistant.name.trim() || "An assistant"; → return "Another Mate";
it('MN-ASSISTANT: A connected assistant\'s ask names the assistant by its own name ("An assistant" where it gave none), and says "for you" only to the person who connected it, names that person to a colleague, and no one where they are unknown; breaks: ChatGPT\'s ask reads as another Mate\'s', () => {
  const ask = { id: "m-1", kind: "ask", assistant: { name: "ChatGPT" } } as const;
  expect(mateMessageSenderName(ask)).toBe("ChatGPT");
  expect(mateMessageSenderName({ ...ask, assistant: { name: " " } })).toBe("An assistant");
  expect(assistantForWords("you")).toBe("for you");
  expect(assistantForWords("Ada K.")).toBe("for Ada K.");
  expect(assistantForWords(null)).toBeNull();
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | settled !== undefined && → settled !== undefined && settled !== "not-asked" &&
it("MN-REFUSALNOTASKED: A refusal notice settled as never its Mate's is not drawn, though its change still stands at the head HQ refused; breaks: a line under the change's card repeats that HQ couldn't merge it, beside the card that already says why", () => {
  const head = "a".repeat(40);
  const refusal = {
    id: "merge-refused",
    kind: "notice",
    about: {
      appId: "app",
      repo: "web",
      number: 31,
      branch: "greeting",
      head,
      refused: "main_moved",
    },
  } as const;
  const at = { repos: [{ repo: "web", head }] };
  expect([
    mateNoticeLook(refusal, at).hidden,
    mateNoticeLook({ ...refusal, settled: "not-asked" }, at).hidden,
  ]).toEqual([false, true]);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | "commentId" in about || → "commentId" in item ||
it("MN-COMMENT: A comment's notice draws no row of its own; breaks: the conversation says twice that a person commented on a change", () => {
  const about = {
    appId: "app",
    repo: "web",
    number: 31,
    branch: "greeting",
    head: "a".repeat(40),
    commentId: "comment",
  };
  expect(mateNoticeLook({ id: "comment", kind: "notice", about }, undefined).hidden).toBe(true);
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | `approved by ${approver}` → "approved by you"
it('MN-APPROVEDBY: A request another Mate sent with a person\'s approval says "approved by you" only to the approver, names a colleague who approved it, and names no one where the approver is unknown; breaks: every reader reads approved by you', () => {
  expect(approvedByWords("you")).toBe("approved by you");
  expect(approvedByWords("Ana")).toBe("approved by Ana");
  expect(approvedByWords(null)).toBe("approved");
});

// witness: apps/web/src/components/zerops/MateMessageRow.logic.ts | settled !== undefined && → settled !== undefined && settled !== "obsolete" &&
it("MN-NOTICEENDED: A notice of a change that merged, was dropped or moved on is not drawn, whether it was settled so before its Mate was told or its change ended since, while GitHub's checks on a forced Merge stay said; breaks: a lone line under a merged change's card repeats that it merged", () => {
  const { item } = repairNotice;
  const checks = noticeStackLiterals.previewFailure.item;
  expect({
    waits: mateNoticeLook(item, noticeChanges.conflict).hidden,
    mergedSince: mateNoticeLook(item, noticeChanges.merged).hidden,
    droppedSince: mateNoticeLook(item, noticeChanges.dropped).hidden,
    checksMergedFirst: mateNoticeLook({ ...checks, settled: "merged" }, undefined).hidden,
    checksDroppedFirst: mateNoticeLook({ ...checks, settled: "closed" }, undefined).hidden,
    movedOn: mateNoticeLook({ ...checks, settled: "obsolete" }, undefined).hidden,
    forcedMerge: mateNoticeLook(
      { ...mergedChecksNotices.failed.item, settled: "merged" } as Parameters<
        typeof mateNoticeLook
      >[0],
      noticeChanges.merged,
    ).hidden,
  }).toEqual({
    waits: false,
    mergedSince: true,
    droppedSince: true,
    checksMergedFirst: true,
    checksDroppedFirst: true,
    movedOn: true,
    forcedMerge: false,
  });
});

// witness: apps/web/src/components/ChatMarkdown.tsx |       namesWritersOwnPicture(srcString) && →       false &&
it("MN-PICTUREELSEWHERE: In another Mate's words a picture of its own (a kept id, a file) is never asked for here: its caption stands on a line of its own, with where it is, and a picture by address stands as written; breaks: Juno's answer names its shot-75 and the reader is shown the reader's own shot-75, an old page of another design, as Juno's proof", () => {
  const words = [
    "The phone version is in photos-phone.html.",
    "",
    "![Add photos on a phone, light](shot-75)",
    "![](screens/dark.png)",
  ].join("\n");
  const markup = renderToStaticMarkup(
    createElement(
      RegistryContext,
      { value: AtomRegistry.make() },
      createElement(
        WordsOfAnotherMateContext,
        { value: "Juno" },
        createElement(ChatMarkdown, {
          cwd: "/var/www",
          text: words,
          threadRef: { environmentId: "env-reader", threadId: "thread-reader" } as never,
          variant: "answer",
        }),
      ),
    ),
  );
  expect([
    markup.includes("Add photos on a phone, light · in Juno&#x27;s conversation"),
    markup.includes("A picture · in Juno&#x27;s conversation"),
    markup.includes("<img"),
    markup.includes('shot-75"'),
  ]).toEqual([true, true, false, false]);
});

// witness: apps/web/src/components/ChatMarkdown.tsx |       toldOfPicture(kept, { source: srcString, path: srcString })?.asset === undefined →       true
it("MN-PICTURECAME: In another Mate's words a picture of its own that came with them is drawn from the copy kept here, and one that did not keeps its caption; breaks: Juno's answer carries its screenshot and the reader still sees only its caption", () => {
  const markup = renderToStaticMarkup(
    createElement(
      RegistryContext,
      { value: AtomRegistry.make() },
      createElement(
        WordsOfAnotherMateContext,
        { value: "Juno" },
        createElement(
          MarkdownPictureSizesContext,
          { value: [{ target: "shot-75", asset: "mate-asset:kept-75", width: 390, height: 844 }] },
          createElement(ChatMarkdown, {
            cwd: "/var/www",
            text: "![Add photos on a phone](shot-75)\n\n![Cart](shot-76)",
            threadRef: { environmentId: "env-reader", threadId: "thread-reader" } as never,
            variant: "answer",
          }),
        ),
      ),
    ),
  );
  expect([
    markup.includes("Add photos on a phone · in Juno&#x27;s conversation"),
    markup.includes("Cart · in Juno&#x27;s conversation"),
  ]).toEqual([false, true]);
});
