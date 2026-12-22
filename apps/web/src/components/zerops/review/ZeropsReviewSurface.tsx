/**
 * The parts a review's sheet is built from, every read already done and handed in, so a harness
 * and a test can show every state of them: a section folded to its one row, a failure with its
 * way out, the files and their diff, where it deploys, and the steps through several changes
 * reviewed together. The sheet itself is `WorkCardSheet`'s.
 */
import type { ChangeDiffFile } from "@t3tools/client-runtime/zerops";
import { changeFileParts } from "@t3tools/client-runtime/zerops";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FileIcon,
  FileImageIcon,
  FolderIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton } from "~/components/ui/skeleton";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Button } from "~/components/ui/button";
import { GitBrowserLink, type GitLink } from "../gitBrowser/GitBrowserLink";
import { ZeropsDeployAnswer, type DeployWhereRow } from "../ZeropsDeployAnswer";
import { changeFileLetter, diffFold, type ReleaseChangeRow } from "./ZeropsReview.logic";
import {
  changeFileGroups,
  changeFileKind,
  fileEntries,
  FILE_GROUP_WORDS,
  type FileEntry,
} from "./changeFiles.logic";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";
import { Loading } from "~/components/ui/loading";
import { DiffStat } from "~/components/ui/diff-stat";
import { SectionHeader } from "~/components/ui/section";

export interface ReviewFaceProps {
  readonly tint: MateTintId;
  /** The shape its person picked; its tint's own when absent. */
  readonly shape?: MateShapeId | undefined;
  readonly state?: MateMarkState;
}

export interface ReviewButton {
  readonly label: string;
  readonly onPress: () => void;
}

/**
 * Several changes reviewed together (`reviewQueue.logic`): where the person stands — "1/3" — and
 * the steps to the change before and after, said quietly in the top line.
 */
export interface ReviewQueueLine {
  /** "1/3"; once every change is done, what was done: "#7 and #8 merged". */
  readonly words: string;
  readonly onPrevious?: (() => void) | undefined;
  readonly onNext?: (() => void) | undefined;
  /** How this change was reached: its review comes in from that side. */
  readonly arrived?: "next" | "previous" | undefined;
}

/** A section folded to its one row: open or not, and the press that turns it. */
export interface ReviewFoldState {
  readonly open: boolean;
  readonly onToggle: () => void;
}

/**
 * One section: its label (the kit's quiet `SectionHeader`) with what it counts beside it and its state or
 * press at the line's end, and what it holds. Folded, its label is the press that opens it —
 * "Files · 4 changed · +163 −12 ⌄" — and what it holds stays drawn, hidden, so nothing it read or
 * was typed into it is lost while it is shut.
 */
export function ReviewSection({
  title,
  count,
  action,
  fold,
  titleShown = true,
  children,
}: {
  readonly title: string;
  /** What it counts, said beside its title. */
  readonly count?: ReactNode;
  /** Its own state or press, at its label's end. */
  readonly action?: ReactNode;
  readonly fold?: ReviewFoldState | undefined;
  /** Whether its label is seen; one what it holds already says is kept for screen readers only. */
  readonly titleShown?: boolean | undefined;
  readonly children: ReactNode;
}) {
  if (fold !== undefined) {
    return (
      <Collapsible
        onOpenChange={fold.onToggle}
        open={fold.open}
        render={<section className={SECTION} />}
      >
        <SectionHeader action={action} count={count} folds level={3} size="panel" title={title} />
        <CollapsiblePanel className="mt-3" keepMounted>
          {children}
        </CollapsiblePanel>
      </Collapsible>
    );
  }
  return (
    <section className={SECTION}>
      {titleShown || action !== undefined ? (
        <SectionHeader
          action={action}
          count={titleShown ? count : undefined}
          level={3}
          size="panel"
          title={titleShown ? title : <span className="sr-only">{title}</span>}
        />
      ) : (
        <h3 className="sr-only">{title}</h3>
      )}
      {children}
    </section>
  );
}

/**
 * A section's label hugs what it names, sections 24 apart; one with nothing under its label says
 * nothing and is not drawn. A state at its label's end (`data-section-state`) takes the label's
 * next line where it is too long for its own.
 */
const SECTION =
  "has-[>[data-slot=section-header]:only-child]:hidden [&>[data-slot=section-header]]:mb-1.5 [&>[data-slot=section-header]:has([data-section-state])]:flex-wrap [&>[data-slot=section-header]:has([data-section-state])]:gap-y-0.5";

/** A fold of the review's own, shut until it is opened. */
export function useReviewFold(initiallyOpen = false): ReviewFoldState & {
  readonly show: () => void;
} {
  const [open, setOpen] = useState(initiallyOpen);
  return {
    open,
    onToggle: () => {
      setOpen((current) => !current);
    },
    show: () => {
      setOpen(true);
    },
  };
}

/**
 * What could not be read, said where it would have stood, with *Try again*: a failure never
 * blanks its section.
 */
export function ReviewFailed({
  what,
  reason,
  onRetry,
}: {
  /** What could not be read: "The files couldn't be read." */
  readonly what: string;
  /** Why, in HQ's words. */
  readonly reason: string;
  readonly onRetry: (() => void) | undefined;
}) {
  return (
    <div>
      <Failure
        action={
          onRetry === undefined ? undefined : (
            <Button onClick={onRetry} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
        cause={what}
      >
        {reason}
      </Failure>
    </div>
  );
}

/** Lines standing in for words still being read. */
export function ReviewSkeleton({ lines }: { readonly lines: number }) {
  return (
    <div aria-hidden="true" className="grid gap-2.5 py-1.25">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          className={index === lines - 1 ? "h-3 w-[62%]" : "h-3"}
          key={index}
          shape="pill"
          surface="card"
        />
      ))}
    </div>
  );
}

interface ReviewFileRow {
  readonly path: string;
  readonly status: string;
  readonly additions: number;
  readonly deletions: number;
  readonly previousPath?: string | undefined;
}

/**
 * A file's diff: read, still reading, or why it could not be. `cut` where the file's diff was too
 * long to read here: no lines of it are held.
 */
export type ReviewDiffState =
  | { readonly kind: "reading" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "read"; readonly file: ChangeDiffFile | undefined; readonly cut: boolean };

/**
 * The files it changes, in their groups (`changeFileGroups`): what was built first, its pictures
 * next, the files that set it up last, each group under its name with how many files and what they
 * add and take, a long one folded by folder (`fileEntries`). A file's row (its mark, its folder
 * quiet, its name, what it adds and takes) opens its diff in place, a picture opens as the picture,
 * and under it the whole file in the Git browser where the change still has it. A row holds the
 * list's place while it is read.
 */
export function ReviewFiles({
  files,
  failed,
  diffOf,
  fileAt,
  pictureOf,
  notRecorded,
  onOpen,
  onRetry,
  initiallyOpen,
}: {
  readonly files: ReadonlyArray<ReviewFileRow> | undefined;
  /** Where a file is read whole in the Git browser; absent, a diff is all there is. */
  readonly fileAt?: ((path: string) => GitLink) | undefined;
  /** A picture the change holds, drawn from its bytes; absent, a picture shows as its diff does. */
  readonly pictureOf?: ((path: string) => ReactNode) | undefined;
  /** Why the files could not be read, where they could not. */
  readonly failed?: string | undefined;
  readonly diffOf: (path: string) => ReviewDiffState;
  /** HQ has not recorded the files yet: said as that, with a press that reads them where offered. */
  readonly notRecorded?: { readonly onShow: (() => void) | undefined } | undefined;
  /** A file was unfolded: where its diff is read on demand. */
  readonly onOpen?: ((path: string) => void) | undefined;
  /** Reads what could not be read again. */
  readonly onRetry?: (() => void) | undefined;
  readonly initiallyOpen?: ReadonlyArray<string> | undefined;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(initiallyOpen ?? []));
  // The files it opens on, which it learns once its files are read, until the person opens or
  // shuts one; they read their diffs as a press on them would.
  const [touched, setTouched] = useState(false);
  const [openedFirst, setOpenedFirst] = useState(() => initiallyOpen ?? []);
  if (
    !touched &&
    initiallyOpen !== undefined &&
    initiallyOpen.join("\n") !== openedFirst.join("\n")
  ) {
    setOpenedFirst(initiallyOpen);
    setOpen(new Set(initiallyOpen));
  }
  useEffect(() => {
    for (const path of openedFirst) onOpen?.(path);
  }, [onOpen, openedFirst]);
  if (failed !== undefined) {
    return (
      <Card size="rows" variant="flat">
        <div className="px-2 py-1.5">
          <ReviewFailed onRetry={onRetry} reason={failed} what="The files couldn't be read." />
        </div>
      </Card>
    );
  }
  if (notRecorded !== undefined) {
    return (
      <Card size="rows" variant="flat">
        <p className={DIFF_NOTE}>The files are not known yet.</p>
        {notRecorded.onShow === undefined ? null : (
          <Button onClick={notRecorded.onShow} size="sm" variant="link">
            Show files
          </Button>
        )}
      </Card>
    );
  }
  if (files === undefined) {
    return (
      <Card size="rows" variant="flat">
        <Loading label="The files">
          {[40, 64, 52].map((width) => (
            <div className="flex h-10 items-center gap-2.5 px-2.5" key={width}>
              <Skeleton className="size-4 shrink-0" surface="card" />
              <Skeleton
                className="h-2.5"
                shape="pill"
                style={{ width: `${String(width)}%` }}
                surface="card"
              />
            </div>
          ))}
        </Loading>
      </Card>
    );
  }
  const toggle = (path: string) => {
    setTouched(true);
    if (!open.has(path)) onOpen?.(path);
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };
  const entry = (each: FileEntry<ReviewFileRow>): ReactNode =>
    each.kind === "folder" ? (
      <FolderRow
        expanded={open.has(each.path)}
        folder={each}
        key={each.path}
        onToggle={() => toggle(each.path)}
      >
        {fileEntries(each.files, each.path).map(entry)}
      </FolderRow>
    ) : (
      <FileRow
        diff={open.has(each.file.path) ? diffOf(each.file.path) : undefined}
        expanded={open.has(each.file.path)}
        file={each.file}
        key={each.file.path}
        onRetry={onRetry}
        // A file the change deletes is in none of its commits any more.
        open={changeFileLetter(each.file.status) === "D" ? undefined : fileAt?.(each.file.path)}
        onToggle={() => toggle(each.file.path)}
        picture={
          pictureOf === undefined || changeFileKind(each.file.path) !== "pictures"
            ? undefined
            : pictureOf
        }
      />
    );
  return (
    <div className="grid min-w-0 gap-7" data-review-files="">
      {changeFileGroups(files).map((group) => (
        <section
          className="grid min-w-0 gap-2"
          data-review-file-group={group.kind}
          key={group.kind}
        >
          <div className="flex min-w-0 items-baseline gap-2">
            <Text render={<h3 />} variant="label">
              {FILE_GROUP_WORDS[group.kind]}
            </Text>
            {group.files.length < 2 ? null : (
              <span className="ms-auto flex shrink-0 items-baseline gap-2.5">
                <Text variant="meta">{`${String(group.files.length)} files`}</Text>
                <DiffStat additions={group.additions} deletions={group.deletions} />
              </span>
            )}
          </div>
          <Card size="rows" variant="flat">
            {group.entries.map(entry)}
          </Card>
        </section>
      ))}
    </div>
  );
}

/** A row of the files' list, open or shut: its mark, its words, its end, and a chevron that turns. */
const FILE_ROW =
  "grid h-10 w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto_16px] items-center gap-x-2.5 rounded-control px-2.5 text-start text-body outline-none transition-colors duration-150 hover:bg-item-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
const CHEVRON =
  "flex text-muted-foreground transition-[rotate] duration-200 ease-out-strong in-aria-expanded:rotate-90 motion-reduce:transition-none";

/** A folder of a long list, folded: its files open under it, folded again where they are many. */
function FolderRow({
  folder,
  expanded,
  onToggle,
  children,
}: {
  readonly folder: Extract<FileEntry<ReviewFileRow>, { readonly kind: "folder" }>;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Collapsible onOpenChange={onToggle} open={expanded}>
      <CollapsibleTrigger className={FILE_ROW} data-review-folder={folder.path}>
        <FolderIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        <span className="truncate">{folder.path}</span>
        <span className="flex items-baseline gap-2.5">
          <Text variant="meta">{`${String(folder.files.length)} files`}</Text>
          <DiffStat additions={folder.additions} deletions={folder.deletions} />
        </span>
        <span className={CHEVRON}>
          <ChevronRightIcon aria-hidden="true" className="size-3.5" />
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="grid min-w-0 ps-4">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function FileRow({
  file,
  expanded,
  diff,
  open,
  picture,
  onToggle,
  onRetry,
}: {
  readonly file: ReviewFileRow;
  readonly open: GitLink | undefined;
  readonly expanded: boolean;
  readonly diff: ReviewDiffState | undefined;
  /** A picture opens as the picture. */
  readonly picture: ((path: string) => ReactNode) | undefined;
  readonly onToggle: () => void;
  readonly onRetry: (() => void) | undefined;
}) {
  const { dir, name } = changeFileParts(file.path);
  const Mark = changeFileKind(file.path) === "pictures" ? FileImageIcon : FileIcon;
  return (
    // A file's row opens its diff under it: the kit's disclosure, its row the review's own.
    <Collapsible onOpenChange={onToggle} open={expanded}>
      <CollapsibleTrigger className={FILE_ROW} data-review-file={file.path}>
        <Mark aria-hidden="true" className="size-4 text-muted-foreground" />
        {/* A long path gives way from its folder first: the file's own name stays in sight. */}
        <TooltipWhole render={<span className="flex min-w-0" />} whole={file.path}>
          <span className="min-w-0 shrink-[100] truncate text-muted-foreground">{dir}</span>
          <span className="min-w-0 truncate">{name}</span>
        </TooltipWhole>
        {/* Its own cell, even where it draws nothing (a picture): the chevron keeps its column. */}
        <span className="flex justify-end">
          <DiffStat additions={file.additions} deletions={file.deletions} />
        </span>
        <span className={CHEVRON}>
          <ChevronRightIcon aria-hidden="true" className="size-3.5" />
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="mx-1 mt-0.5 mb-2 overflow-hidden rounded-control">
          {picture !== undefined && changeFileLetter(file.status) !== "D" ? (
            <div className="grid justify-items-start gap-1 bg-code p-3">{picture(file.path)}</div>
          ) : diff === undefined ? null : (
            <ReviewDiff
              diff={diff}
              onRetry={onRetry}
              open={open}
              previousPath={file.previousPath}
            />
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/**
 * One file's diff: hunk headers, numbers, + green and − red; a long line wraps under its code,
 * so nothing ever scrolls sideways. What is too long to show here says so. Under it, *Open file*
 * reads the whole file in the Git browser — one press away however little the diff can show.
 */
function ReviewDiff({
  diff,
  previousPath,
  open,
  onRetry,
}: {
  readonly diff: ReviewDiffState;
  readonly previousPath?: string | undefined;
  readonly open?: GitLink | undefined;
  readonly onRetry?: (() => void) | undefined;
}) {
  const [all, setAll] = useState(false);
  const opener =
    open === undefined ? null : (
      <p className={DIFF_NOTE}>
        <GitBrowserLink to={open}>Open file</GitBrowserLink>
      </p>
    );
  if (diff.kind === "reading") {
    return (
      <div className={DIFF}>
        <Loading label="The diff">
          <ReviewSkeleton lines={3} />
        </Loading>
        {opener}
      </div>
    );
  }
  if (diff.kind === "failed") {
    return (
      <div className={DIFF}>
        <div className="ps-15 pe-1.5">
          <ReviewFailed onRetry={onRetry} reason={diff.reason} what="The diff couldn't be read." />
        </div>
        {opener}
      </div>
    );
  }
  const file = diff.file;
  if (file === undefined && diff.cut) {
    return (
      <div className={DIFF}>
        <p className={DIFF_NOTE}>Too long to read here.</p>
        {opener}
      </div>
    );
  }
  if (file === undefined || file.binary || file.hunks.length === 0) {
    const note =
      file?.binary === true
        ? "A binary file: nothing here to read."
        : previousPath !== undefined
          ? `Renamed from ${previousPath}, nothing else changed.`
          : "Nothing to show for this file.";
    return (
      <div className={DIFF}>
        <p className={DIFF_NOTE}>{note}</p>
        {opener}
      </div>
    );
  }
  const rows: Array<{
    readonly key: string;
    readonly kind: "hunk" | "context" | "add" | "del";
    readonly n: number | null;
    readonly text: string;
  }> = [];
  file.hunks.forEach((hunk, hunkIndex) => {
    rows.push({ key: `h${String(hunkIndex)}`, kind: "hunk", n: null, text: hunk.header });
    hunk.lines.forEach((line, lineIndex) => {
      rows.push({
        key: `h${String(hunkIndex)}l${String(lineIndex)}`,
        kind: line.kind,
        n: line.kind === "del" ? line.oldLine : line.newLine,
        text: line.text,
      });
    });
  });
  const { shown, rest } = diffFold({ total: rows.length, all });
  return (
    <div className={DIFF}>
      <div className="grid grid-cols-1">
        {rows.slice(0, shown).map((row) => (
          <div className={DIFF_LINE[row.kind]} key={row.key}>
            <span className="pe-2 text-right text-muted-foreground tabular-nums opacity-70">
              {row.n ?? ""}
            </span>
            <span className={DIFF_SIGN[row.kind]}>
              {row.kind === "add" ? "+" : row.kind === "del" ? "−" : " "}
            </span>
            <span>{row.text}</span>
          </div>
        ))}
      </div>
      {rest?.kind === "show" ? (
        <Button
          className="mt-1 mb-0.5 ml-15 self-start"
          onClick={() => {
            setAll(true);
          }}
          size="sm"
          variant="link"
        >
          {rest.label}
        </Button>
      ) : null}
      {rest?.kind === "cut" ? <p className={DIFF_NOTE}>{rest.words}</p> : null}
      {opener}
    </div>
  );
}

/** A file's diff, open under its row: numbered lines on the code ground, at the person's code size. */
const DIFF =
  "bg-code py-1.5 font-mono text-(length:--font-size-code,var(--text-line)) leading-5 text-code-foreground [tab-size:4]";
/**
 * A long line wraps inside its own column and hangs under its code: the number and the sign keep
 * theirs, so the gutter stays one straight edge.
 */
const DIFF_LINE: Record<"hunk" | "context" | "add" | "del", string> = {
  hunk: "grid grid-cols-[44px_16px_minmax(0,1fr)] pe-3 whitespace-pre-wrap wrap-anywhere text-muted-foreground",
  context: "grid grid-cols-[44px_16px_minmax(0,1fr)] pe-3 whitespace-pre-wrap wrap-anywhere",
  add: "grid grid-cols-[44px_16px_minmax(0,1fr)] pe-3 whitespace-pre-wrap wrap-anywhere bg-diff-addition/12",
  del: "grid grid-cols-[44px_16px_minmax(0,1fr)] pe-3 whitespace-pre-wrap wrap-anywhere bg-diff-deletion/11",
};
const DIFF_SIGN: Record<"hunk" | "context" | "add" | "del", string | undefined> = {
  hunk: undefined,
  context: undefined,
  add: "text-diff-addition-foreground",
  del: "text-diff-deletion-foreground",
};
/** A quiet sentence in the diff's column, under the code's edge. */
const DIFF_NOTE = "py-1 ps-15 pe-3 font-sans text-body text-muted-foreground";

export type ReviewReleaseRow = ReleaseChangeRow & {
  readonly face?: ReviewFaceProps;
  /** Its Mate, by name, where it has one. */
  readonly mate?: string;
  readonly sub: string;
};

/** Where it goes: the planned deploy, replaced by HQ's answer after the press. */
export function ReviewWhere({
  rows,
  answer,
}: {
  readonly rows?: ReadonlyArray<DeployWhereRow> | undefined;
  readonly answer?: Parameters<typeof ZeropsDeployAnswer>[0]["answer"];
}) {
  return <ZeropsDeployAnswer answer={answer} rows={rows} />;
}

/**
 * The top line's "‹ 1/3 ›": the change before and after, each its own press — nothing merges
 * from here. A step lands the focus on the same step in the review it brings, so the arrows walk on.
 */
export function ReviewQueueSteps({ queue }: { readonly queue: ReviewQueueLine }) {
  const previous = useRef<HTMLButtonElement | null>(null);
  const next = useRef<HTMLButtonElement | null>(null);
  const { arrived } = queue;
  useLayoutEffect(() => {
    if (arrived === undefined) return;
    // The step pressed went with the review it stood in; a merge's own move leaves the focus where
    // the person put it.
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected) return;
    const step = arrived === "next" ? next.current : previous.current;
    if (step !== null && !step.disabled) step.focus({ preventScroll: true });
    else step?.closest<HTMLElement>("[data-review-sheet]")?.focus({ preventScroll: true });
  }, [arrived]);
  return (
    // Loose in the top line, as its other presses are: the last of them alone hugs the edge.
    <>
      <Button
        aria-label="Previous change"
        disabled={queue.onPrevious === undefined}
        onClick={queue.onPrevious}
        ref={previous}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ChevronLeftIcon aria-hidden="true" />
      </Button>
      <span aria-live="polite" className="px-1 text-line text-muted-foreground tabular-nums">
        {queue.words}
      </span>
      <Button
        aria-label="Next change"
        disabled={queue.onNext === undefined}
        onClick={queue.onNext}
        ref={next}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ChevronRightIcon aria-hidden="true" />
      </Button>
    </>
  );
}
