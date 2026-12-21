import type { RecordedChangeFile } from "@t3tools/shared/hqChanges";
import { countWords } from "@t3tools/shared/listWords";
import { Alert } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { PanelPageBar } from "~/components/sidePanel/PanelPageParts";
import { resolveDiffThemeName } from "~/lib/diffPresentation";
import { AssetImage } from "~/assets/AssetImage";
import type {
  EditorId,
  EnvironmentId,
  ResolvedKeybindingsConfig,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { isWorkspaceImagePreviewPath } from "@t3tools/shared/filePreview";
import type { SelectedLineRange } from "@pierre/diffs";
import { Editor } from "@pierre/diffs/editor";
import { EditProvider, File, Virtualizer } from "@pierre/diffs/react";
import { DiffWorkerPoolProvider } from "../DiffWorkerPoolProvider";
import { CheckIcon, ChevronRight, Code2, CopyIcon, Eye, FolderTree } from "lucide-react";
import * as Schema from "effect/Schema";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAssetUrlState } from "~/assets/assetUrls";
import ChatMarkdown from "~/components/ChatMarkdown";
import { filesTarget } from "~/components/chat/fileWrites.logic";
import { OpenInPicker } from "~/components/chat/OpenInPicker";
import { useRemoteOpenState } from "~/remoteOpen";
import { useClientSettings } from "~/hooks/useSettings";
import { useTheme } from "~/hooks/useTheme";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { storedValue } from "~/lib/storedState";
import { cn, isMacPlatform } from "~/lib/utils";
import { resolvePathLinkTarget } from "~/terminal-links";
import { Failure } from "../ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Button } from "~/components/ui/button";
import { Toggle } from "~/components/ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { DraftId } from "~/composerDraftId";
import { buildFileReviewComment, type ReviewCommentContext } from "~/reviewCommentContext";
import { usePrimaryEnvironmentId } from "~/state/environments";

import { ChangedFiles, changedFileMarks } from "./ChangedFiles";
import FileBrowserPanel from "./FileBrowserPanel";
import WrittenFilePanel from "./WrittenFilePanel";
import {
  type FileCommentAnnotationEntry,
  type FileCommentAnnotationGroup,
  type FileCommentLineAnnotation,
  formatFileCommentRange,
  nextFileCommentId,
  normalizeFileCommentRange,
  remapFileCommentAnnotations,
} from "./fileCommentAnnotations";
import { installFileEditorDismissal } from "./fileEditorDismissal";
import {
  FILE_LINK_REVEAL_UNSAFE_CSS,
  useFileLineReveal,
  type FilePostRender,
} from "./useFileLineReveal";
import { DiffCommentAnnotation } from "../diffs/DiffCommentAnnotation";
import { projectFileCacheKey, projectFileEditorCacheKey } from "./fileContentRevision";
import { fileBreadcrumbs } from "./filePath";
import { isMarkdownPreviewFile, setMarkdownTaskChecked } from "./filePreviewMode";
import { useFileSaveCoordinator } from "./useFileSaveCoordinator";
import {
  getProjectFileDraft,
  setProjectFileDraft,
  useProjectFileQuery,
  useUnsavedFiles,
} from "./projectFilesQueryState";
import { noticeDoor } from "~/lib/notices";

interface FilePreviewPanelProps {
  environmentId: EnvironmentId;
  cwd: string;
  workspaceRoot: string;
  projectName: string;
  relativePath: string | null;
  threadRef: ScopedThreadRef;
  composerDraftTarget: ScopedThreadRef | DraftId;
  keybindings: ResolvedKeybindingsConfig;
  availableEditors: ReadonlyArray<EditorId> | undefined;
  revealLine: number | null;
  revealRequestId: number;
  onOpenFile: (relativePath: string) => void;
  /** Drops the open tab's line reveal while it is still `revealRequestId`. */
  onSettleReveal: (revealRequestId: number) => void;
  /** What the Draft heading the panel changed, as its change lists them; none for another version. */
  changes?: { readonly number: number; readonly files: ReadonlyArray<RecordedChangeFile> } | null;
  /** What the folder says while it holds nothing. */
  empty?: ReactNode;
}

const fileExplorerPreference = storedValue("t3code.fileExplorerOpen", Schema.Boolean, true);
const renderMarkdownPreference = storedValue("t3code.renderMarkdown", Schema.Boolean, false);

function WorkspaceImagePreview(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly absolutePath: string;
  readonly alt: string;
}) {
  const assetUrl = useAssetUrlState(props.environmentId, {
    _tag: "workspace-file",
    threadId: props.threadRef.threadId,
    path: props.absolutePath,
  });
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (assetUrl._tag === "Failure" || (assetUrl._tag === "Success" && failedUrl === assetUrl.url)) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center">
        <Failure cause="This image couldn't be loaded." role="alert" size="line" />
      </div>
    );
  }

  return assetUrl._tag === "Success" ? (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
      <AssetImage
        loading="lazy"
        decoding="async"
        className="max-h-full max-w-full object-contain"
        style={{
          width: "100%",
          aspectRatio: assetUrl.imageDimensions
            ? `${assetUrl.imageDimensions.width} / ${assetUrl.imageDimensions.height}`
            : "16 / 9",
        }}
        src={assetUrl.url}
        alt={props.alt}
        onError={() => setFailedUrl(assetUrl.url)}
      />
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
      <Spinner size="lg" />
    </div>
  );
}

interface EditableFileSurfaceProps {
  environmentId: EnvironmentId;
  cwd: string;
  relativePath: string;
  commentFilePath: string;
  composerDraftTarget: ScopedThreadRef | DraftId;
  contents: string;
  /** The Mate says the file is gone or no longer text: what is typed here is not saved. */
  gone: boolean;
  resolvedTheme: "light" | "dark";
  revealRequestId: number;
  wordWrap: boolean;
  onPostRender: FilePostRender;
}

interface FileSelectionOverride {
  revealRequestId: number;
  range: SelectedLineRange | null;
}

const NO_REVIEW_COMMENTS: ReadonlyArray<ReviewCommentContext> = [];

function EditableFileSurface({
  environmentId,
  cwd,
  relativePath,
  commentFilePath,
  composerDraftTarget,
  contents,
  gone,
  resolvedTheme,
  revealRequestId,
  wordWrap,
  onPostRender,
}: EditableFileSurfaceProps) {
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const removeReviewComment = useComposerDraftStore((store) => store.removeReviewComment);
  // A comment is shown while it is in the prompt; sent or removed there, it is gone here too.
  const promptReviewComments = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.reviewComments ?? NO_REVIEW_COMMENTS,
  );
  const promptCommentIds = useMemo(
    () => new Set(promptReviewComments.map((comment) => comment.id)),
    [promptReviewComments],
  );
  const [lineAnnotations, setLineAnnotations] = useState<FileCommentLineAnnotation[]>([]);
  const [selectionOverride, setSelectionOverride] = useState<FileSelectionOverride | null>(null);
  const selectedRange =
    selectionOverride?.revealRequestId === revealRequestId ? selectionOverride.range : null;
  const setSelectedRange = useCallback(
    (range: SelectedLineRange | null) => {
      setSelectionOverride({ revealRequestId, range });
    },
    [revealRequestId],
  );
  const surfaceRef = useRef<HTMLDivElement>(null);
  const selectionFrameRef = useRef<number | null>(null);
  const saveCoordinator = useFileSaveCoordinator({
    environmentId,
    cwd,
    relativePath,
    gone,
  });
  const editor = useMemo(
    () =>
      new Editor<FileCommentAnnotationGroup>({
        persistState: true,
        persistStateStorage: "inMemory",
        onChange: (file, nextLineAnnotations) => {
          setProjectFileDraft(environmentId, cwd, relativePath, file.contents);
          saveCoordinator.change(file.contents);
          if (nextLineAnnotations) {
            const remapped = remapFileCommentAnnotations(
              nextLineAnnotations as FileCommentLineAnnotation[],
            );
            setLineAnnotations(remapped);
            // Only comments still in the prompt follow their lines there: re-adding a sent one
            // would put it back in the next message on every keystroke.
            const inPrompt = new Set(
              (
                useComposerDraftStore.getState().getComposerDraft(composerDraftTarget)
                  ?.reviewComments ?? NO_REVIEW_COMMENTS
              ).map((comment) => comment.id),
            );
            for (const annotation of remapped) {
              for (const entry of annotation.metadata.entries) {
                if (entry.kind !== "comment" || !inPrompt.has(entry.id)) continue;
                addReviewComment(
                  composerDraftTarget,
                  buildFileReviewComment({
                    id: entry.id,
                    filePath: commentFilePath,
                    startLine: entry.startLine,
                    endLine: entry.endLine,
                    text: entry.text,
                    contents: file.contents,
                  }),
                );
              }
            }
          }
        },
      }),
    [
      addReviewComment,
      commentFilePath,
      composerDraftTarget,
      cwd,
      environmentId,
      relativePath,
      saveCoordinator,
    ],
  );

  useEffect(
    () => () => {
      editor.cleanUp();
    },
    [editor],
  );

  const removeAnnotationEntry = useCallback(
    (entryId: string) => {
      setSelectedRange(null);
      removeReviewComment(composerDraftTarget, entryId);
      setLineAnnotations((current) => {
        return current.flatMap((annotation) => {
          const entries = annotation.metadata.entries.filter((entry) => entry.id !== entryId);
          return entries.length > 0 ? [{ ...annotation, metadata: { entries } }] : [];
        });
      });
    },
    [composerDraftTarget, removeReviewComment, setSelectedRange],
  );

  const submitAnnotationEntry = useCallback(
    (entryId: string, text: string) => {
      setSelectedRange(null);
      const entry = lineAnnotations
        .flatMap((annotation) => annotation.metadata.entries)
        .find((candidate) => candidate.id === entryId);
      if (entry) {
        addReviewComment(
          composerDraftTarget,
          buildFileReviewComment({
            id: entry.id,
            filePath: commentFilePath,
            startLine: entry.startLine,
            endLine: entry.endLine,
            text,
            contents,
          }),
        );
      }
      setLineAnnotations((current) =>
        current.map((annotation) => ({
          ...annotation,
          metadata: {
            entries: annotation.metadata.entries.map((annotationEntry) =>
              annotationEntry.id === entryId
                ? { ...annotationEntry, kind: "comment", text }
                : annotationEntry,
            ),
          },
        })),
      );
    },
    [
      addReviewComment,
      commentFilePath,
      composerDraftTarget,
      contents,
      lineAnnotations,
      setSelectedRange,
    ],
  );

  const beginComment = useCallback(
    (range: SelectedLineRange) => {
      editor.setSelections([]);
      editor.blur();
      const { startLine, endLine } = normalizeFileCommentRange(range);
      const draftEntry: FileCommentAnnotationEntry = {
        id: nextFileCommentId(),
        kind: "draft",
        startLine,
        endLine,
        text: "",
      };
      setLineAnnotations((current) => {
        const withoutDraft = current.flatMap((annotation) => {
          const entries = annotation.metadata.entries.filter((entry) => entry.kind !== "draft");
          return entries.length > 0 ? [{ ...annotation, metadata: { entries } }] : [];
        });
        const existingIndex = withoutDraft.findIndex(
          (annotation) => annotation.lineNumber === endLine,
        );
        if (existingIndex < 0) {
          return [
            ...withoutDraft,
            {
              lineNumber: endLine,
              metadata: { entries: [draftEntry] },
            },
          ];
        }
        return withoutDraft.map((annotation, index) =>
          index === existingIndex
            ? {
                ...annotation,
                metadata: { entries: [...annotation.metadata.entries, draftEntry] },
              }
            : annotation,
        );
      });
    },
    [editor],
  );
  const hasOpenCommentForm = lineAnnotations.some((annotation) =>
    annotation.metadata.entries.some((entry) => entry.kind === "draft"),
  );
  useEffect(() => {
    const root = surfaceRef.current;
    if (!root) return;
    return installFileEditorDismissal({
      root,
      editor,
      isBlocked: () => hasOpenCommentForm,
      onDismiss: () => setSelectedRange(null),
    });
  }, [editor, hasOpenCommentForm, setSelectedRange]);
  const handleLineSelectionEnd = useCallback(
    (range: SelectedLineRange | null) => {
      setSelectedRange(range);
      if (range) {
        beginComment(range);
      }
    },
    [beginComment, setSelectedRange],
  );

  const handlePostRender = useCallback<FilePostRender>(
    (fileContainer, instance, phase) => {
      onPostRender(fileContainer, instance, phase);

      if (selectionFrameRef.current !== null) {
        cancelAnimationFrame(selectionFrameRef.current);
        selectionFrameRef.current = null;
      }
      if (phase === "unmount") return;

      selectionFrameRef.current = requestAnimationFrame(() => {
        selectionFrameRef.current = null;
        if (!fileContainer.isConnected) return;
        instance.setSelectedLines(selectedRange, { notify: false });
      });
    },
    [onPostRender, selectedRange],
  );

  return (
    <EditProvider editor={editor}>
      <div
        ref={surfaceRef}
        className="flex min-h-0 flex-1 [--file-touch-size:max(16px,var(--diffs-font-size,13px))]"
      >
        {/* Typed into by touch, text under 16px makes iOS zoom the page. */}
        <Virtualizer
          className="file-preview-virtualizer min-h-0 flex-1 overflow-auto pointer-coarse:[--diffs-font-size:var(--file-touch-size)]"
          config={{
            overscrollSize: 600,
            intersectionObserverMargin: 1200,
          }}
        >
          <File<FileCommentAnnotationGroup>
            file={{
              name: relativePath,
              contents,
              cacheKey: projectFileEditorCacheKey(
                environmentId,
                cwd,
                relativePath,
                contents,
                editor.getFile(),
              ),
            }}
            options={{
              disableFileHeader: true,
              enableGutterUtility: !hasOpenCommentForm,
              enableLineSelection: !hasOpenCommentForm,
              onGutterUtilityClick: setSelectedRange,
              onLineSelectionChange: setSelectedRange,
              onLineSelectionEnd: handleLineSelectionEnd,
              overflow: wordWrap ? "wrap" : "scroll",
              theme: resolveDiffThemeName(resolvedTheme),
              themeType: resolvedTheme,
              unsafeCSS: FILE_LINK_REVEAL_UNSAFE_CSS,
              onPostRender: handlePostRender,
            }}
            selectedLines={selectedRange}
            lineAnnotations={lineAnnotations}
            renderAnnotation={(annotation) => {
              const entries = annotation.metadata.entries.filter(
                (entry) => entry.kind === "draft" || promptCommentIds.has(entry.id),
              );
              if (entries.length === 0) return null;
              return (
                <div className="py-1">
                  {entries.map((entry) => (
                    <DiffCommentAnnotation
                      key={entry.id}
                      kind={entry.kind}
                      rangeLabel={formatFileCommentRange(entry.startLine, entry.endLine)}
                      text={entry.text}
                      onCancel={() => removeAnnotationEntry(entry.id)}
                      onComment={(text) => submitAnnotationEntry(entry.id, text)}
                      onDelete={() => removeAnnotationEntry(entry.id)}
                    />
                  ))}
                </div>
              );
            }}
            className="min-h-full"
            contentEditable
          />
        </Virtualizer>
      </div>
    </EditProvider>
  );
}

/** Select all in a rendered file selects the file, not the whole page around it. */
function selectRenderedContentOnSelectAll(event: ReactKeyboardEvent<HTMLElement>) {
  const mac = isMacPlatform(navigator.platform);
  const selectAll =
    event.key.toLowerCase() === "a" &&
    (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) &&
    !event.shiftKey &&
    !event.altKey;
  // React bubbles keys from portaled children (a picture's dialog) through this surface.
  if (
    !selectAll ||
    !(event.target instanceof Node) ||
    !event.currentTarget.contains(event.target)
  ) {
    return;
  }
  event.preventDefault();
  window.getSelection()?.selectAllChildren(event.currentTarget);
}

function RenderedMarkdownSurface({
  environmentId,
  cwd,
  codeFolder,
  relativePath,
  contents,
  gone,
  threadRef,
}: Pick<
  EditableFileSurfaceProps,
  "environmentId" | "cwd" | "relativePath" | "contents" | "gone"
> & {
  codeFolder: string;
  threadRef: ScopedThreadRef;
}) {
  const saveCoordinator = useFileSaveCoordinator({
    environmentId,
    cwd,
    relativePath,
    gone,
  });

  return (
    <ScrollArea className="min-h-0 flex-1" onKeyDown={selectRenderedContentOnSelectAll}>
      <ChatMarkdown
        text={contents}
        cwd={codeFolder}
        threadRef={threadRef}
        className="mx-auto max-w-4xl px-6 py-5"
        onTaskListChange={({ markerOffset, checked }) => {
          const currentContents = saveCoordinator.draftContents() ?? contents;
          const nextContents = setMarkdownTaskChecked(currentContents, markerOffset, checked);
          if (nextContents === currentContents) return;
          setProjectFileDraft(environmentId, cwd, relativePath, nextContents);
          saveCoordinator.change(nextContents);
        }}
      />
    </ScrollArea>
  );
}

/** Why the file could not be shown, with the path it tried and the folder it looked in. */
function FileReadFailure({ message }: { readonly message: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      <Failure cause="This file couldn't be read." details={message} />
    </div>
  );
}

/**
 * Relative tabs read from the conversation's code folder. Absolute tabs inside
 * the workspace read from its root. Files outside it use the conversation's write record.
 */
export default function FilePreviewPanel(props: FilePreviewPanelProps) {
  const { relativePath, cwd, workspaceRoot, onOpenFile } = props;
  const tabPath = useCallback(
    (path: string) => {
      const absolutePath = `${workspaceRoot.replace(/[\\/]+$/u, "")}/${path}`;
      const target = filesTarget(absolutePath, cwd);
      return target?.kind === "workspace" ? target.path : absolutePath;
    },
    [cwd, workspaceRoot],
  );
  const openRootFile = useCallback(
    (path: string) => onOpenFile(tabPath(path)),
    [onOpenFile, tabPath],
  );
  if (relativePath !== null && filesTarget(relativePath, null)?.kind === "outside") {
    const target = filesTarget(relativePath, workspaceRoot);
    if (target?.kind === "workspace") {
      return (
        <WorkspaceFilePreviewPanel
          {...props}
          key="workspace-root"
          cwd={workspaceRoot}
          codeFolder={cwd}
          relativePath={target.path}
          commentFilePath={tabPath(target.path)}
          onOpenFile={openRootFile}
        />
      );
    }
    return (
      <WrittenFilePanel
        key={relativePath}
        environmentId={props.environmentId}
        path={relativePath}
        threadRef={props.threadRef}
      />
    );
  }
  return <WorkspaceFilePreviewPanel {...props} />;
}

function WorkspaceFilePreviewPanel({
  environmentId,
  cwd,
  codeFolder = cwd,
  projectName,
  relativePath,
  commentFilePath,
  threadRef,
  composerDraftTarget,
  keybindings,
  availableEditors,
  revealLine,
  revealRequestId,
  onOpenFile,
  onSettleReveal,
  changes = null,
  empty,
}: FilePreviewPanelProps & { codeFolder?: string; commentFilePath?: string }) {
  const unsaved = useUnsavedFiles(environmentId, cwd);
  const changed = useMemo(
    () => (changes === null ? undefined : changedFileMarks(changes.files)),
    [changes],
  );
  // What was typed here and not written yet: said on the page's bar, whichever file is open.
  const unsavedBadge =
    unsaved.length === 0 ? null : (
      <Badge data-files-unsaved="" dot tone="warning">
        {`${countWords(unsaved.length, "file")} not saved`}
      </Badge>
    );
  const { resolvedTheme } = useTheme();
  const wordWrap = useClientSettings((settings) => settings.wordWrap);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const remoteOpenState = useRemoteOpenState(environmentId);
  // Images render from their absolute path, so their contents are never shown.
  // The read still runs: a folder named `assets.png` is only knowable as a
  // folder from the read failure, and the server stats before reading.
  const file = useProjectFileQuery(environmentId, cwd, relativePath);
  // A chat link cannot tell a folder from a file, so a folder arrives here as a
  // file surface and the read fails. Keep the breadcrumbs, drop the preview
  // pane, and let the tree fill the surface with the folder revealed.
  const isDirectory = file.isNotFile;
  // Everything preview-related keys off previewPath; a folder has no preview.
  const previewPath = isDirectory ? null : relativePath;
  // The code view draws only the lines on screen, so select all there copies a part: this copies
  // the file whole. A preview limited to its first megabyte offers none.
  const copyableContents =
    previewPath !== null &&
    !isWorkspaceImagePreviewPath(previewPath) &&
    file.data &&
    !file.data.truncated &&
    file.data.contents.length > 0
      ? file.data.contents
      : null;
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: "file",
    onError: (error) =>
      noticeDoor.add({ type: "error", title: "Could not copy file", description: error.message }),
  });
  const isImage = previewPath !== null && isWorkspaceImagePreviewPath(previewPath);
  const [explorerOpen, setExplorerOpen] = useState(fileExplorerPreference.read);
  // Reading markdown rendered is a preference, not a property of one file. Keeping
  // it on the panel meant a thread switch dropped it and forced source back.
  const [renderMarkdownPreferred, setRenderMarkdownPreferred] = renderMarkdownPreference.useValue();
  const breadcrumbRef = useRef<HTMLDivElement>(null);
  const isMarkdown = previewPath ? isMarkdownPreviewFile(previewPath) : false;
  // A reveal still wins over the preference: the line only exists in the source.
  const renderMarkdown = isMarkdown && renderMarkdownPreferred && revealLine === null;
  const absolutePath = relativePath ? resolvePathLinkTarget(relativePath, cwd) : null;
  const breadcrumbs = useMemo(
    () => (relativePath ? fileBreadcrumbs(projectName, relativePath) : []),
    [projectName, relativePath],
  );
  const onFilePostRender = useFileLineReveal(relativePath, revealLine, revealRequestId);

  useEffect(() => {
    const currentCrumb = breadcrumbRef.current?.querySelector<HTMLElement>(
      "[data-current-file-crumb='true']",
    );
    currentCrumb?.scrollIntoView({ block: "nearest", inline: "end" });
  }, [relativePath]);

  const toggleExplorer = () => {
    setExplorerOpen((current) => {
      const next = !current;
      fileExplorerPreference.write(next);
      return next;
    });
  };

  const markdownToggle = isMarkdown ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            className="shrink-0"
            pressed={renderMarkdown}
            onPressedChange={(pressed) => {
              setRenderMarkdownPreferred(pressed);
              // Showing it rendered dismisses the line it was opened at, so it stays
              // rendered once the panel remounts.
              if (pressed && revealLine !== null) onSettleReveal(revealRequestId);
            }}
            aria-label={renderMarkdown ? "Show markdown source" : "Show rendered markdown"}
            variant="ghost"
            size="sm"
          >
            {renderMarkdown ? <Code2 className="size-3.5" /> : <Eye className="size-3.5" />}
          </Toggle>
        }
      />
      <TooltipPopup>
        {renderMarkdown ? "Show markdown source" : "Show rendered markdown"}
      </TooltipPopup>
    </Tooltip>
  ) : null;
  const copyPress =
    copyableContents !== null ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              className="shrink-0"
              size="icon-sm"
              variant="ghost"
              aria-label={isCopied ? "Copied" : "Copy contents"}
              onClick={() =>
                copyToClipboard(
                  // What the editor shows, unsaved edits included.
                  (relativePath === null
                    ? undefined
                    : getProjectFileDraft(environmentId, cwd, relativePath)?.contents) ??
                    copyableContents,
                )
              }
            >
              {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            </Button>
          }
        />
        <TooltipPopup>{isCopied ? "Copied" : "Copy contents"}</TooltipPopup>
      </Tooltip>
    ) : null;
  const explorerToggle =
    previewPath !== null ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              className="shrink-0"
              pressed={explorerOpen}
              onPressedChange={toggleExplorer}
              aria-label={explorerOpen ? "Hide file explorer" : "Show file explorer"}
              variant="ghost"
              size="sm"
            >
              <FolderTree className="size-3.5" />
            </Toggle>
          }
        />
        <TooltipPopup>{explorerOpen ? "Hide file explorer" : "Show file explorer"}</TooltipPopup>
      </Tooltip>
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {relativePath ? (
        <PanelPageBar
          end={
            <>
              {unsavedBadge}
              {absolutePath &&
              (environmentId === primaryEnvironmentId || remoteOpenState.mode !== "local-exec") ? (
                <OpenInPicker
                  environmentId={environmentId}
                  keybindings={keybindings}
                  availableEditors={availableEditors}
                  openInCwd={absolutePath}
                  compact
                  enableShortcut={false}
                />
              ) : null}
              {markdownToggle}
              {copyPress}
              {explorerToggle}
            </>
          }
        >
          <ScrollArea
            radius="none"
            ref={breadcrumbRef}
            hideScrollbars
            scrollFade
            className="min-w-0 flex-1"
            data-file-breadcrumbs
          >
            <div className="flex h-full w-max min-w-full items-center text-caption">
              {breadcrumbs.map((crumb, index) => (
                <div
                  key={crumb.path || "project"}
                  className="flex min-w-0 shrink-0 items-center"
                  data-current-file-crumb={crumb.kind === "file"}
                >
                  {index > 0 ? (
                    <ChevronRight className="mx-1 size-3.5 shrink-0 text-muted-foreground/60" />
                  ) : null}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span
                          className={cn(
                            "max-w-40 truncate",
                            crumb.kind === "file"
                              ? "font-medium text-foreground"
                              : "text-muted-foreground",
                          )}
                        />
                      }
                    >
                      {crumb.label}
                    </TooltipTrigger>
                    <TooltipPopup side="top">{crumb.path || projectName}</TooltipPopup>
                  </Tooltip>
                </div>
              ))}
            </div>
          </ScrollArea>
        </PanelPageBar>
      ) : null}
      {previewPath && file.data?.truncated ? (
        <Alert className="shrink-0" surface="band" variant="warning">
          Only the first 1 MB of this {file.data.byteLength.toLocaleString()} byte file is shown.
        </Alert>
      ) : null}
      {previewPath && file.isGone && file.data ? (
        <Alert className="shrink-0" surface="band" variant="warning">
          This file was removed or replaced. What you typed stays here and is not saved.
        </Alert>
      ) : null}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className={cn("min-w-0 flex-1 flex-col overflow-hidden", previewPath ? "flex" : "hidden")}
        >
          {isDirectory ? null : relativePath && isImage && absolutePath ? (
            <WorkspaceImagePreview
              key={absolutePath}
              environmentId={environmentId}
              threadRef={threadRef}
              absolutePath={absolutePath}
              alt={relativePath}
            />
          ) : relativePath && file.error && file.data === null ? (
            <FileReadFailure message={file.error} />
          ) : relativePath && file.data === null ? (
            <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
              <Spinner size="lg" />
            </div>
          ) : relativePath && file.data ? (
            isMarkdown && renderMarkdown ? (
              // Markdown reconciles in place across text updates, so a file
              // switch needs a new key or the previous file's disclosure and
              // wrap state carries into the next document.
              <RenderedMarkdownSurface
                key={relativePath}
                environmentId={environmentId}
                cwd={cwd}
                codeFolder={codeFolder}
                relativePath={relativePath}
                threadRef={threadRef}
                contents={file.data.contents}
                gone={file.isGone}
              />
            ) : file.data.truncated ? (
              <DiffWorkerPoolProvider>
                <Virtualizer
                  key={`${relativePath}:${resolvedTheme}:${file.data.byteLength}`}
                  className="file-preview-virtualizer min-h-0 flex-1 overflow-auto"
                  config={{
                    overscrollSize: 600,
                    intersectionObserverMargin: 1200,
                  }}
                >
                  <File
                    file={{
                      name: relativePath,
                      contents: file.data.contents,
                      cacheKey: projectFileCacheKey(cwd, relativePath, file.data.contents),
                    }}
                    options={{
                      disableFileHeader: true,
                      overflow: wordWrap ? "wrap" : "scroll",
                      theme: resolveDiffThemeName(resolvedTheme),
                      themeType: resolvedTheme,
                      unsafeCSS: FILE_LINK_REVEAL_UNSAFE_CSS,
                      onPostRender: onFilePostRender,
                    }}
                    className="min-h-full"
                  />
                </Virtualizer>
              </DiffWorkerPoolProvider>
            ) : (
              <DiffWorkerPoolProvider>
                <EditableFileSurface
                  key={`${relativePath}:${resolvedTheme}`}
                  environmentId={environmentId}
                  cwd={cwd}
                  relativePath={relativePath}
                  commentFilePath={commentFilePath ?? relativePath}
                  composerDraftTarget={composerDraftTarget}
                  contents={file.data.contents}
                  gone={file.isGone}
                  resolvedTheme={resolvedTheme}
                  revealRequestId={revealRequestId}
                  wordWrap={wordWrap}
                  onPostRender={onFilePostRender}
                />
              </DiffWorkerPoolProvider>
            )
          ) : null}
        </div>
        {explorerOpen || previewPath === null ? (
          <aside
            className={cn(
              "flex min-h-0 shrink-0 bg-background",
              previewPath
                ? // The code is what the person came for: the tree keeps a
                  // third of a narrow panel, not half of it.
                  "w-[min(18rem,32%)] min-w-40 border-l border-border/60"
                : "min-w-0 flex-1",
            )}
          >
            <FileBrowserPanel
              above={
                changes === null || changes.files.length === 0 ? null : (
                  <ChangedFiles
                    files={changes.files}
                    number={changes.number}
                    onOpenFile={onOpenFile}
                  />
                )
              }
              barEnd={unsavedBadge}
              changed={changed}
              empty={empty}
              page={previewPath === null}
              key={`${environmentId}:${cwd}`}
              environmentId={environmentId}
              cwd={cwd}
              projectName={projectName}
              selectedPath={relativePath}
              selectedPathRevealId={revealRequestId}
              onOpenFile={onOpenFile}
              {...(previewPath && !isImage ? { onRefreshSelectedFile: file.refresh } : {})}
            />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
