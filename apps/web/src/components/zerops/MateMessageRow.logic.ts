import { mateMessageNoticeHeading, type MateMessageItem } from "@t3tools/contracts";
import { buildWords, previewBuildFailure } from "@t3tools/client-runtime/zerops";
import { changeRepoWords } from "@t3tools/client-runtime/zerops/projectFlow";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { HqChange } from "@t3tools/shared/hqChanges";

/** What delivery of a check notice proves to the person. */
export const noticePersonSentence = (mate: string): string => `${mate} was told.`;

/**
 * A notice its change's card already answers for, so it draws nothing: the change merged, was
 * dropped or moved on (`obsolete`) before its Mate was told, or HQ never asked its Mate
 * (`not-asked`). A forced Merge's checks, however they settled, and a service that built since are
 * said nowhere else and stay.
 */
export const noticeMoot = (
  about: Extract<MateMessageItem, { kind: "notice" }>["about"],
  settled: Extract<MateMessageItem, { kind: "notice" }>["settled"],
): boolean =>
  !("mergedChecks" in about) &&
  settled !== undefined &&
  !(settled === "obsolete" && "service" in about);

/**
 * A conflict or refusal notice follows the change's current standing after it was delivered; it names the
 * change by the Work title on its own record (`workTitleOf`) once the change is read. A refusal
 * notice is of the head HQ refused (`about.head`): once the change's branch there stands at another
 * head, the push ended that refusal and it is `hidden`; before the change is read it stands. One
 * its change's card answers for is hidden too (`noticeMoot`), and so is a comment's: the conversation says
 * who commented and that the Mate was told, and the turn it woke quotes it.
 */
export function mateNoticeLook(
  item: Extract<MateMessageItem, { kind: "notice" }>,
  change:
    | {
        readonly standing?: HqChange["standing"] | undefined;
        readonly previewBuild?: HqChange["previewBuild"] | undefined;
        readonly work?: HqChange["work"] | undefined;
        /** Its repositories, with its head there: a detail record's `head`, a listed row's `headSha`. */
        readonly repos?: ReadonlyArray<{
          readonly repo: string;
          readonly head?: string | null | undefined;
          readonly headSha?: string | undefined;
        }>;
      }
    | undefined,
) {
  const { about } = item;
  if ("service" in about)
    return { heading: mateMessageNoticeHeading(about), settled: item.settled, hidden: false };
  const there = change?.repos?.find(({ repo }) => repo === about.repo);
  const moved = there?.head ?? there?.headSha;
  const standing = change?.standing?.change?.kind;
  let settled = item.settled;
  if ("conflict" in about || "refused" in about) {
    if (standing === "merged") settled = "merged";
    if (standing === "dropped") settled = "closed";
  }
  const hidden =
    "commentId" in about ||
    ("refused" in about && moved != null && moved !== about.head) ||
    noticeMoot(about, settled);
  const title = change === undefined ? undefined : workTitleOf(about.number, change.work);
  // A settled check notice says how its change moved on, not the failure it no longer tells.
  if (settled === undefined && "failed" in about && about.failed.includes("preview-build")) {
    const build = change?.previewBuild;
    const named = title ?? `#${about.number}`;
    // Before its build is read, what queued it (an Accept or a Rebuild) is
    // unknown: the line says only that it did not build.
    const preview =
      build?.state === "failed" && build.id === about.buildId
        ? buildWords({ place: "preview", title: named, ...previewBuildFailure(build) }).line
        : `"${named}" did not build on the Preview`;
    const heading = about.failed.includes("github")
      ? `${preview} · GitHub's checks failed`
      : preview;
    return { heading, settled, hidden };
  }
  return { heading: mateMessageNoticeHeading(about, title, settled), settled, hidden };
}

/**
 * The files of a conflict notice, each with its repository where the change touches several or the
 * notice clashes in several: the same path may stand in two.
 */
export function conflictNoticeFiles(
  about: Extract<Extract<MateMessageItem, { kind: "notice" }>["about"], { conflict: unknown }>,
  touched: number,
): ReadonlyArray<{ readonly repo?: string; readonly path: string }> {
  const { clashes, paths } = about.conflict;
  if (clashes === undefined || (touched < 2 && clashes.length < 2))
    return paths.map((path) => ({ path }));
  return clashes.flatMap((clash) =>
    clash.paths.map((path) => ({ repo: changeRepoWords(clash.repo), path })),
  );
}

/** How a check ended, where its mark alone does not say it: none for a plain failure. */
export function noticeCheckWord(conclusion: string): string | null {
  switch (conclusion) {
    case "failure":
      return null;
    case "timed_out":
      return "timed out";
    case "action_required":
      return "needs action";
    case "startup_failure":
      return "didn't start";
    default:
      return conclusion.replaceAll("_", " ");
  }
}

/**
 * Who approved a request another Mate sent, as its row says it: "you" only to the approver, a
 * colleague by name, and no one where the approver is unknown (an earlier row, a person the member
 * list does not hold).
 */
export const approvedByWords = (approver: "you" | string | null): string =>
  approver === null ? "approved" : `approved by ${approver}`;

/**
 * For whom a connected assistant asked, where a Mate's row says its project: "for you" only to the
 * person who connected it, a colleague by name, and nothing where that person is unknown.
 */
export const assistantForWords = (person: "you" | string | null): string | null =>
  person === null ? null : `for ${person}`;
