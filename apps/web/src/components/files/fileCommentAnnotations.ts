import type { LineAnnotation, SelectedLineRange } from "@pierre/diffs";

import {
  fileLines,
  fileReviewCommentMatches,
  type ReviewCommentContext,
} from "~/reviewCommentContext";

export interface FileCommentAnnotationEntry {
  id: string;
  kind: "draft" | "comment";
  startLine: number;
  endLine: number;
  text: string;
  /**
   * The lines and text a comment being written was opened on, once the file was read again with
   * other text there: sending it quotes what the person saw when they started.
   */
  openedOn?: { readonly startLine: number; readonly endLine: number; readonly contents: string };
}

export interface FileCommentAnnotationGroup {
  entries: FileCommentAnnotationEntry[];
}

export type FileCommentLineAnnotation = LineAnnotation<FileCommentAnnotationGroup>;

let fileCommentSequence = 0;

export function nextFileCommentId(): string {
  fileCommentSequence += 1;
  return `file-comment-${Date.now()}-${fileCommentSequence}`;
}

export function normalizeFileCommentRange(range: SelectedLineRange): {
  startLine: number;
  endLine: number;
} {
  return {
    startLine: Math.min(range.start, range.end),
    endLine: Math.max(range.start, range.end),
  };
}

export function formatFileCommentRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine} to L${endLine}`;
}

export function remapFileCommentAnnotations(
  annotations: ReadonlyArray<FileCommentLineAnnotation>,
): FileCommentLineAnnotation[] {
  return annotations.map((annotation) => ({
    ...annotation,
    metadata: {
      entries: annotation.metadata.entries.map((entry) => {
        const lineCount = entry.endLine - entry.startLine;
        return {
          ...entry,
          endLine: annotation.lineNumber,
          startLine: Math.max(1, annotation.lineNumber - lineCount),
        };
      }),
    },
  }));
}

/**
 * The prompt's comments on this file, shown again when it opens. One whose code moved or changed is
 * left out: shown, the next edit would requote it from whatever its lines hold now.
 */
export function restoreFileCommentAnnotations(
  reviewComments: ReadonlyArray<ReviewCommentContext>,
  filePath: string,
  contents: string,
): FileCommentLineAnnotation[] {
  const entriesByLine = new Map<number, FileCommentAnnotationEntry[]>();
  for (const comment of reviewComments) {
    if (comment.sectionId !== `file:${filePath}` || comment.text.length === 0) continue;
    if (!fileReviewCommentMatches(comment, contents)) continue;
    const endLine = comment.endIndex + 1;
    const entry: FileCommentAnnotationEntry = {
      id: comment.id,
      kind: "comment",
      startLine: comment.startIndex + 1,
      endLine,
      text: comment.text,
    };
    entriesByLine.set(endLine, [...(entriesByLine.get(endLine) ?? []), entry]);
  }
  return Array.from(entriesByLine, ([lineNumber, entries]) => ({
    lineNumber,
    metadata: { entries },
  }));
}

/**
 * The comments that still stand after the file was read again with other text (an agent's write,
 * the Mate's version taken). One whose lines changed leaves the view, so the next edit does not
 * requote it in the prompt. One still being written stays open with its words and keeps the lines
 * and text it was opened on, on the nearest line that still exists.
 */
export function keepUnchangedFileComments(
  annotations: ReadonlyArray<FileCommentLineAnnotation>,
  before: string,
  after: string,
): FileCommentLineAnnotation[] {
  const lastLine = Math.max(0, ...annotations.map((annotation) => annotation.lineNumber));
  const linesBefore = fileLines(before, 1, lastLine);
  const linesAfter = fileLines(after, 1, lastLine);
  const stands = (entry: FileCommentAnnotationEntry) => {
    if (entry.endLine > linesAfter.length) return false;
    const start = entry.startLine - 1;
    return linesBefore
      .slice(start, entry.endLine)
      .every((line, index) => line === linesAfter[start + index]);
  };
  const lineCount = Math.max(1, fileLines(after, 1, Number.MAX_SAFE_INTEGER).length);
  // The editor keys annotations by place, so one dropped before an open form would remount it
  // and lose its words: while a form is open the places stay, empty ones drawing nothing.
  const hasDraft = annotations.some(({ metadata }) =>
    metadata.entries.some((entry) => entry.kind === "draft"),
  );
  return annotations.flatMap((annotation) => {
    const entries = annotation.metadata.entries.flatMap((entry) => {
      if (entry.kind === "comment") return stands(entry) ? [entry] : [];
      if (entry.openedOn !== undefined || stands(entry)) return [entry];
      return [
        {
          ...entry,
          openedOn: { startLine: entry.startLine, endLine: entry.endLine, contents: before },
        },
      ];
    });
    const lineNumber = Math.min(annotation.lineNumber, lineCount);
    return entries.length > 0 || hasDraft ? [{ lineNumber, metadata: { entries } }] : [];
  });
}
