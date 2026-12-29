/**
 * The Code page as it draws, given what it reads: one row of tools, then the files in their card,
 * one plain list, each folded to its row (`ChangedFileLine`, a change's sheet's own) until it opens
 * in place to its lines. The list is the code view's own, so a long diff stays virtualized.
 */
import type { FileDiffMetadata } from "@pierre/diffs";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ChevronDownIcon, FileCodeIcon, SlidersHorizontalIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import type { DraftId } from "../composerDraftId";
import type { DiffRenderMode } from "../diffPanelStore";
import { getDiffLineStat } from "../lib/diffRendering";
import { diffChoiceCount, type DiffChoice } from "./DiffPanel.logic";
import { AnnotatableCodeView } from "./diffs/AnnotatableCodeView";
import {
  CHANGED_FILE_LINE_HEIGHT,
  ChangedFileLine,
  type ChangedFileLetter,
} from "./diffs/ChangedFileLine";
import { PanelPageBody, PanelTools } from "./sidePanel/PanelPageParts";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { DiffStat } from "./ui/diff-stat";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "./ui/menu";
import { Skeleton } from "./ui/skeleton";
import { Text } from "./ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";

/** One changed file, folded unless opened. */
export interface CodeFile {
  readonly fileDiff: FileDiffMetadata;
  readonly fileKey: string;
  readonly filePath: string;
  readonly collapsed: boolean;
  /** Its changes are not committed, in a list that has committed ones beside it. */
  readonly notCommitted: boolean;
}

export const choiceValue = (choice: DiffChoice) => `${choice.repository.name}:${choice.scope}`;

/** What a choice is called in the picker: with its repository's name where there are several. */
export function choiceLabel(choice: DiffChoice | null, choices: ReadonlyArray<DiffChoice>) {
  if (choice === null) return "What changed";
  const many = new Set(choices.map((entry) => entry.repository.name)).size > 1;
  return many ? `${choice.repository.label} · ${choice.label}` : choice.label;
}

/**
 * The page's tools: what it shows (a repository's changes not committed, or everything not on
 * main), what that is compared with, how much changed, and one menu of how it is drawn.
 */
export function CodeChangesToolbar({
  choices,
  reading,
  shown,
  onChoose,
  compare,
  stat,
  refresh,
  collapse,
  view,
}: {
  readonly choices: ReadonlyArray<DiffChoice>;
  /** The choices are being read: the line keeps its place. */
  readonly reading: boolean;
  readonly shown: DiffChoice | null;
  readonly onChoose: (value: string) => void;
  /** What the branch is compared with (`CodeCompare`); none outside the branch. */
  readonly compare: ReactNode;
  readonly stat: { readonly additions: number; readonly deletions: number } | null;
  /** Reads the changes again, last on the line; none where they follow by themselves. */
  readonly refresh: ReactNode;
  readonly collapse: { readonly allCollapsed: boolean; readonly onToggle: () => void } | null;
  readonly view: {
    readonly mode: DiffRenderMode;
    readonly onMode: (mode: DiffRenderMode) => void;
    readonly wrap: boolean;
    readonly onWrap: (wrap: boolean) => void;
    readonly ignoreWhitespace: boolean;
    readonly onIgnoreWhitespace: (ignore: boolean) => void;
  };
}) {
  if (choices.length === 0)
    return reading ? (
      <PanelTools>
        <Skeleton className="h-7 w-28" />
      </PanelTools>
    ) : null;
  const label = choiceLabel(shown, choices);
  const repositories = [
    ...new Map(choices.map(({ repository }) => [repository.name, repository])).values(),
  ];
  return (
    <PanelTools>
      <Menu>
        <MenuTrigger
          render={
            <Button
              aria-label={`Shows ${label}. Change it`}
              className="min-w-0 shrink"
              size="sm"
              variant="secondary"
            />
          }
        >
          <span className="truncate">{label}</span>
          <ChevronDownIcon />
        </MenuTrigger>
        <MenuPopup align="start">
          <MenuRadioGroup onValueChange={onChoose} value={shown === null ? "" : choiceValue(shown)}>
            {repositories.map(({ name, label: repositoryLabel }) => (
              <MenuGroup key={name}>
                {repositories.length > 1 ? (
                  <MenuGroupLabel>{repositoryLabel}</MenuGroupLabel>
                ) : null}
                {choices
                  .filter((choice) => choice.repository.name === name)
                  .map((choice) => (
                    <MenuRadioItem
                      closeOnClick
                      key={choiceValue(choice)}
                      value={choiceValue(choice)}
                    >
                      <span className="flex w-full items-center gap-3">
                        <span>{choice.label}</span>
                        <Text className="ms-auto" variant="meta">
                          {diffChoiceCount(choice)}
                        </Text>
                      </span>
                    </MenuRadioItem>
                  ))}
              </MenuGroup>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      {compare}
      {/* How much, and how it is drawn, while there is a diff to draw. */}
      {shown === null ? null : (
        <span className="ms-auto flex shrink-0 items-center gap-1">
          {stat === null ? null : (
            <Text render={<span />} variant="meta">
              <DiffStat additions={stat.additions} compact deletions={stat.deletions} />
            </Text>
          )}
          <Menu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <MenuTrigger
                    render={
                      <Button aria-label="How it is shown" size="icon-sm" variant="ghost-muted" />
                    }
                  />
                }
              >
                <SlidersHorizontalIcon />
              </TooltipTrigger>
              <TooltipPopup>How it is shown</TooltipPopup>
            </Tooltip>
            <MenuPopup align="end">
              <MenuRadioGroup
                onValueChange={(value) => {
                  if (value === "stacked" || value === "split") view.onMode(value);
                }}
                value={view.mode}
              >
                <MenuRadioItem value="stacked">One column</MenuRadioItem>
                <MenuRadioItem value="split">Side by side</MenuRadioItem>
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuCheckboxItem
                checked={view.wrap}
                onCheckedChange={(checked) => view.onWrap(checked)}
              >
                Wrap long lines
              </MenuCheckboxItem>
              <MenuCheckboxItem
                checked={view.ignoreWhitespace}
                onCheckedChange={(checked) => view.onIgnoreWhitespace(checked)}
              >
                Hide whitespace changes
              </MenuCheckboxItem>
              {collapse === null ? null : (
                <>
                  <MenuSeparator />
                  <MenuItem onClick={collapse.onToggle}>
                    {collapse.allCollapsed ? "Open every file" : "Close every file"}
                  </MenuItem>
                </>
              )}
            </MenuPopup>
          </Menu>
          {refresh}
        </span>
      )}
    </PanelTools>
  );
}

/** What the branch is compared with, its own name on hover: `against <picker>`. */
export function CodeCompare({
  head,
  base,
  children,
}: {
  readonly head: string;
  readonly base: string;
  /** The base's picker. */
  readonly children: ReactNode;
}) {
  return (
    // Short of room, what it is compared with gives way before what it shows; on a phone, where
    // nothing of its name would be left, it takes a line of its own under the counts.
    <span
      className="flex min-w-0 shrink-[1000] items-center max-sm:order-last max-sm:basis-full"
      data-code-compare=""
      aria-label={`${head} compared with ${base}`}
    >
      <Tooltip>
        <TooltipTrigger render={<Text render={<span />} variant="note" />}>against</TooltipTrigger>
        <TooltipPopup>{`${head} compared with ${base}`}</TooltipPopup>
      </Tooltip>
      {children}
    </span>
  );
}

const LETTER: Readonly<Record<FileDiffMetadata["type"], ChangedFileLetter>> = {
  new: "A",
  deleted: "D",
  change: "M",
  "rename-pure": "R",
  "rename-changed": "R",
};

export function CodePage({
  toolbar,
  notices,
  state,
  files,
  options,
  viewKey,
  sectionId,
  sectionTitle,
  composerDraftTarget,
  onToggleFile,
  onOpenFile,
}: {
  readonly toolbar: ReactNode;
  /** What the diff could not be: cut at the preview limit, a read again that failed. */
  readonly notices: ReactNode;
  /** The whole page where it has no files to show (`PanelEmpty` and its kind); `null` with files. */
  readonly state: ReactNode;
  readonly files: ReadonlyArray<CodeFile>;
  readonly options: ComponentProps<typeof AnnotatableCodeView>["options"];
  /** The code view's identity: a new one mounts afresh (another diff, every file folded). */
  readonly viewKey: string;
  readonly sectionId: string;
  readonly sectionTitle: string;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly onToggleFile: (fileKey: string) => void;
  /** Opens the file itself, whole. */
  readonly onOpenFile?: ((filePath: string) => void) | undefined;
}) {
  const filesByKey = new Map(files.map((file) => [file.fileKey, file]));
  const header = (fileKey: string): ReactNode => {
    const file = filesByKey.get(fileKey);
    if (file === undefined) return null;
    const { additions, deletions } = getDiffLineStat([file.fileDiff]);
    const letter = LETTER[file.fileDiff.type];
    // A deleted file is nowhere to open; a binary or a renamed one has no lines to unfold.
    const open =
      onOpenFile === undefined || letter === "D" ? undefined : () => onOpenFile(file.filePath);
    const lines = file.fileDiff.hunks.length > 0;
    const line = (
      <ChangedFileLine
        additions={additions}
        deletions={deletions}
        does={lines ? "unfolds" : open === undefined ? "none" : "opens"}
        letter={letter}
        note={file.notCommitted ? "Not committed" : undefined}
        path={file.filePath}
        prevName={file.fileDiff.prevName}
      />
    );
    return (
      <div className="relative bg-card" data-code-file={file.filePath}>
        {lines ? (
          <Button
            aria-expanded={!file.collapsed}
            className="flex w-full"
            onClick={() => onToggleFile(fileKey)}
            variant="bare"
          >
            {line}
          </Button>
        ) : open === undefined ? (
          line
        ) : (
          <Button className="flex w-full" onClick={open} variant="bare">
            {line}
          </Button>
        )}
        {/* Unfolded, a file offers itself whole, over its counts. */}
        {!lines || file.collapsed || open === undefined ? null : (
          <span className="absolute inset-y-0 end-9 flex items-center bg-card ps-2">
            <Button onClick={open} size="xs" variant="ghost-muted">
              <FileCodeIcon />
              Open file
            </Button>
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-zerops-surface="code-page">
      {toolbar}
      {state ?? (
        <PanelPageBody fill>
          {notices}
          <Card className="min-h-0 overflow-hidden" variant="flat">
            <AnnotatableCodeView
              className="min-h-0 flex-1 overflow-auto [--code-background:var(--color-card)]"
              codeViewKey={viewKey}
              composerDraftTarget={composerDraftTarget}
              files={files}
              headerHeight={CHANGED_FILE_LINE_HEIGHT}
              key={viewKey}
              options={options}
              renderFileHeader={header}
              sectionId={sectionId}
              sectionTitle={sectionTitle}
            />
          </Card>
        </PanelPageBody>
      )}
    </div>
  );
}
