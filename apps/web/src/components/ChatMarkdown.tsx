import { useImageIntent } from "~/assets/MateImages";
import { useMateImageSize } from "~/assets/mateImageSize";
import type { ShownPictureSize } from "../types";
import { AssetImage } from "~/assets/AssetImage";
import { DesignFileLink } from "./zerops/designs/app/DesignFileLink";
import { foldSaid } from "./zerops/designs/app/saidFold";
import { ServiceBrowserLink, useLinkDestination } from "./ServiceBrowserLink";
import { renderBareChangeNumbers } from "./zerops/BareChangeNumber";
import { ChangeToken } from "./zerops/ChangeToken";
import { namesChangeElsewhere } from "./chat/changeMentions";
import { useTimelineRowReading } from "./chat/timelineRowReads";
import { ZeropsChangeLinkChip } from "./zerops/ZeropsChangeLinkChip";
import { AgentCardFence } from "./ask/AgentCardFence";
import { ExpressDesignLinkChip } from "./express/ExpressDesignLinkChip";
import { useAtomValue } from "@effect/atom-react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronRightIcon,
  CodeIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  ImageIcon,
  PlayIcon,
  TriangleAlertIcon,
  WorkflowIcon,
  WrapTextIcon,
} from "lucide-react";
import type {
  EnvironmentId,
  ScopedThreadRef,
  ServerProviderSkill,
  ThreadLinkedPullRequest,
} from "@t3tools/contracts";
import { faviconUrlForOrigin } from "@t3tools/shared/favicon";
import { isAgentCard } from "@t3tools/shared/agentCards";
import { GITHUB_ALERT_WORDS } from "@t3tools/shared/messagePreview";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  classifyMarkdownImageSource,
  toldOfPicture,
} from "@t3tools/client-runtime/markdown-images";
import { isWorkspaceFilmPreviewPath, namesWritersOwnPicture } from "@t3tools/shared/filePreview";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import React, {
  Children,
  Suspense,
  type ClipboardEvent as ReactClipboardEvent,
  type MouseEvent as ReactMouseEvent,
  isValidElement,
  use,
  useCallback,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import type {
  Components,
  ExtraProps as ReactMarkdownExtraProps,
  Options as ReactMarkdownOptions,
} from "react-markdown";
import { toHtml } from "hast-util-to-html";
import { createIncrementalMarkdownPlugin } from "../markdown-incremental";
import type { PluggableList } from "unified";
import { defaultUrlTransform } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { MARKDOWN_SANITIZE_SCHEMA } from "./markdownSanitizeSchema";
import { ticksTask } from "./markdownTaskBox";
import { markdownWhileWritten } from "./markdownWhileWritten";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { bareUrlLabel } from "../markdown-bare-urls";
import { remarkGithubAlerts } from "../markdown-github-alerts";
import { isPictureRow, remarkPictureRows } from "../markdown-picture-rows";
import { remarkProseAutolinks } from "../markdown-prose-autolinks";
import { createMarkdownRenderer } from "./chat/markdownRenderer";
import { renderSkillInlineMarkdownChildren } from "./chat/SkillInlineText";
import { usePanelDraws } from "./chat/conversationWatch";
import { CHAT_FILE_TAG_CHIP_CLASS_NAME, FileTagChipContent } from "./chat/FileTagChip";
import { linkedFilesPath } from "./chat/fileWrites.logic";
import { PierreEntryIcon } from "./chat/PierreEntryIcon";
import type { ExpandedImagePreview } from "./chat/ExpandedImagePreview";
import {
  revealInFileExplorerLabelForKind,
  revealInFileExplorerLabelForOs,
} from "../lib/fileExplorerLabel";
import {
  resolveExternalWebLinkHost,
  showExternalLinkContextMenu,
} from "./chat/externalLinkContextMenu";
import { hasSpecificPierreIconForFileName, syntheticFileNameForLanguageId } from "../pierre-icons";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { Button, InlineButton } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./ui/collapsible";
import { ScrollArea } from "./ui/scroll-area";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu";
import { CodeFrame } from "./ui/code-block";
import { PictureFrame } from "./ui/picture-frame";
import { Toolbar } from "./ui/toolbar";
import { Text } from "./ui/text";
import {
  PreferredEditorEnvironmentRequiredError,
  useOpenInPreferredEditor,
  usePreferredEditor,
} from "../editorPreferences";
import { openInEditorMenuLabel } from "../editorLabels";
import { fnv1a32, resolveDiffThemeName, type DiffThemeName } from "../lib/diffPresentation";
import { LRUCache } from "../lib/lruCache";
import { getSyntaxHighlighterPromise } from "../lib/syntaxHighlighting";
import { GitHubIcon } from "./Icons";
import { createIncrementalHighlightedDocument } from "../lib/incrementalHighlighting";
import { HighlightedCodeLines } from "./chat/HighlightedCodeLines";
import { RenderErrorBoundary } from "./RenderErrorBoundary";
import { MermaidSvg, useMermaidDiagram } from "./chat/MermaidDiagram";
import { mermaidFrame } from "./chat/mermaidDiagram.logic";
import { useTheme } from "../hooks/useTheme";
import { getClientSettings } from "../hooks/useSettings";
import {
  chatMarkdownClipboardPayload,
  markdownImage,
  serializeTableElementToCsv,
  serializeTableElementToMarkdown,
} from "../markdown-clipboard";
import { remarkNormalizeListItemIndentation } from "../markdown-list-indentation";
import {
  extractMarkdownLinkHrefs,
  isMarkdownFileLinkLabel,
  normalizeMarkdownLinkDestination,
  resolveInlineCodeFileLinkMeta,
  resolveMarkdownFileLinkMeta,
  rewriteMarkdownFileUriHref,
  shouldOpenMarkdownFileLinkInEditor,
  type MarkdownFileLinkMeta,
} from "../markdown-links";
import { readLocalApi } from "../localApi";
import { useAssetUrlState } from "../assets/assetUrls";
import { useOwnPictureOrigins } from "../assets/ownPictureOrigins";
import { cn } from "../lib/utils";
import { useRemoteOpenResolution, type RemoteOpenMode } from "../remoteOpen";
import { useRightPanelStore } from "../rightPanelStore";
import { readThreadShell, useProjects } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { shellEnvironment } from "../state/shell";
import { useAtomCommand } from "../state/use-atom-command";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { useAtomQueryRunner } from "../state/use-atom-query-runner";
import { projectEnvironment } from "../state/projects";
import { threadEnvironment } from "../state/threads";
import {
  claimWorkspaceBasenameLookup,
  needsWorkspaceBasenameLookup,
  pickWorkspaceBasenameMatch,
  WORKSPACE_BASENAME_LOOKUP_LIMIT,
} from "../workspaceBasenameLookup";
import {
  findProjectForChangeRequest,
  matchesLinkedPullRequestUrl,
  parseChangeRequestUrl,
  useOpenChangeRequestLink,
} from "~/lib/openPullRequestLink";
import { useCopyToClipboard, writeTextToClipboard } from "../hooks/useCopyToClipboard";
import { resolvePathLinkTarget } from "../terminal-links";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

/** A markdown heading's level under its message's author (for the accessibility tree only). */
export const MESSAGE_HEADING_LEVEL = 3;

interface ChatMarkdownProps {
  text: string;
  cwd: string | undefined;
  threadRef?: ScopedThreadRef | undefined;
  /** Environment that owns non-thread markdown, such as a pull request panel. */
  environmentId?: EnvironmentId | undefined;
  onTaskListChange?: ((input: { markerOffset: number; checked: boolean }) => void) | undefined;
  isStreaming?: boolean;
  skills?: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  className?: string;
  /** Treat single newlines as hard breaks — chat-style user input. */
  lineBreaks?: boolean;
  /** Parse sanitized raw HTML instead of displaying its source text. */
  parseRawHtml?: boolean;
  onRunShellCommand?: ((command: string) => void) | undefined;
  /** Levels added to each markdown heading in the accessibility tree so the
      text nests under the heading that introduces it, such as a chat message's
      author. Rendered tags and their styling are unchanged. */
  headingLevelOffset?: number | undefined;
  /** How the text reads. `"answer"` is a reply set to be read: the prose
      size (`--text-prose`) in the full foreground, from the stylesheet. `"person"` is the person's own
      words at the same size, in their bubble's ink. `"quoted"` is words the conversation
      quotes under a line of its own (what a notice told the Mate): the same size in the quiet
      ink, so they never read as the Mate's answer. `"log"` — narration, tool
      output, anything around the answers — keeps the smaller muted body. `"remark"` is what a
      Mate says it changed, under a work sheet's What changed: the line size in the full
      foreground. Headings, lists, tables and code scale with whichever body they sit in. */
  variant?: ChatMarkdownVariant | undefined;
  /** The Mate's own prose in a log can link changes just like its answer. */
  linkChangeNumbers?: boolean | undefined;
  /** Opens a picture in the image viewer, the text's other pictures beside it. */
  onOpenImage?: ((preview: ExpandedImagePreview) => void) | undefined;
}

type ChatMarkdownVariant = "answer" | "person" | "quoted" | "log" | "remark";

function canUseMarkdownFileShellActions(
  environmentId: EnvironmentId | null,
  remoteOpenMode: RemoteOpenMode,
  isRemoteOpenResolved: boolean,
): boolean {
  return environmentId !== null && isRemoteOpenResolved && remoteOpenMode === "local-exec";
}

function hasMarkdownFilePrimaryAction(input: {
  canOpenInEditor: boolean;
  canOpenInPanel: boolean;
}): boolean {
  return input.canOpenInEditor || input.canOpenInPanel;
}

const EMPTY_MARKDOWN_SKILLS: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">> = [];

const CODE_FENCE_LANGUAGE_REGEX = /(?:^|\s)language-([^\s]+)/;
const WINDOWS_DRIVE_PATH_REGEX = /^[A-Za-z]:[\\/]/;
const MAX_HIGHLIGHT_CACHE_ENTRIES = 500;
const MAX_HIGHLIGHT_CACHE_MEMORY_BYTES = 50 * 1024 * 1024;

interface MarkdownActionFailureContext {
  readonly operation: string;
  readonly target?: string;
  readonly format?: "markdown" | "csv";
  readonly language?: string;
  readonly fenceTitle?: string;
  readonly copyTarget?: string;
}

function reportMarkdownActionFailure(context: MarkdownActionFailureContext, cause: unknown): void {
  console.error("[chat-markdown] action failed", context, cause);
}

const highlightedCodeCache = new LRUCache<string>(
  MAX_HIGHLIGHT_CACHE_ENTRIES,
  MAX_HIGHLIGHT_CACHE_MEMORY_BYTES,
);

function findTaskListMarkerOffset(markdown: string, listItemStart: number): number | null {
  const firstLineEnd = markdown.indexOf("\n", listItemStart);
  const firstLine = markdown.slice(
    listItemStart,
    firstLineEnd === -1 ? markdown.length : firstLineEnd,
  );
  const match = firstLine.match(/^(?:\s*(?:[-+*]|\d+[.)])\s+)(\[[ xX]\])/);
  if (!match?.[1]) return null;
  return listItemStart + firstLine.indexOf(match[1]);
}

// Native word selection stops at hyphens and dots, so a double-click takes the whole span.
function selectInlineCode(event: ReactMouseEvent<HTMLElement>) {
  window.getSelection()?.selectAllChildren(event.currentTarget);
}

/**
 * The default `1.25rem` marker gutter (`.chat-markdown ol`) fits markers up to
 * two characters wide. Once a marker reaches three characters (item 100+),
 * `list-style-position: outside` paints it wider than that gutter and clips
 * the leading character against the item's own overflow. Rather than widening
 * the gutter for every list, only lists whose widest marker is 3+ characters
 * get a wider `--list-gutter`. The width includes a negative marker's minus
 * sign, the period, and the trailing space.
 */
function orderedListGutterStyle(
  itemValues: ReadonlyArray<unknown>,
  start: unknown,
): { "--list-gutter": string } | undefined {
  const parsedStart = Number.parseInt(String(start ?? 1), 10);
  // An item's own `value` restarts the count from the number written on it.
  let number = Number.isNaN(parsedStart) ? 1 : parsedStart;
  let markerWidth = String(number).length;
  for (const value of itemValues) {
    const written = Number.parseInt(String(value ?? ""), 10);
    if (!Number.isNaN(written)) number = written;
    markerWidth = Math.max(markerWidth, String(number).length);
    number += 1;
  }
  if (markerWidth <= 2) return undefined;
  return { "--list-gutter": `${markerWidth + 2}ch` };
}

type MarkdownHtmlAstNode = {
  type?: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: MarkdownHtmlAstNode[];
};

/** Keep unmatched inline `<A>` placeholders from opening an HTML link over later blocks. */
function rehypePreserveBareAnchorPlaceholders() {
  return (tree: MarkdownHtmlAstNode) => {
    const anchors: Array<MarkdownHtmlAstNode | null> = [];
    let rawTextTag: string | undefined;
    const visit = (node: MarkdownHtmlAstNode) => {
      if (node.type === "raw" && typeof node.value === "string") {
        // Raw blocks can contain several tags. Consume whole tags, quoted attributes,
        // and comments so text resembling a closing anchor cannot pair a placeholder.
        const tags = /<!--[\s\S]*?(?:-->|$)|<\/?[A-Za-z](?:[^"'<>]|"[^"]*"|'[^']*')*>/g;
        let offset = 0;
        while (rawTextTag !== "plaintext") {
          // Raw text ends at its closing tag even inside comment-looking text.
          const matcher = rawTextTag ? new RegExp(`</${rawTextTag}\\s*>`, "gi") : tags;
          matcher.lastIndex = offset;
          const match = matcher.exec(node.value);
          if (!match) break;
          const [tag] = match;
          offset = matcher.lastIndex;
          if (rawTextTag) {
            rawTextTag = undefined;
            continue;
          }
          if (tag.startsWith("<!--")) continue;
          const closing = /^<\/([a-z]+)\s*>$/i.exec(tag)?.[1]?.toLowerCase();
          const opening = /^<([a-z]+)(?:\s|\/?>)/i.exec(tag)?.[1]?.toLowerCase();
          if (
            opening &&
            /^(?:script|style|textarea|title|xmp|iframe|noembed|noframes|plaintext)$/.test(opening)
          ) {
            rawTextTag = opening;
          } else if (opening === "a") {
            anchors.push(node.value === tag && /^<a\s*\/?>$/i.test(tag) ? node : null);
          } else if (closing === "a") {
            anchors.pop();
          }
        }
      }
      node.children?.forEach(visit);
    };

    visit(tree);
    for (const anchor of anchors) {
      if (anchor) anchor.type = "text";
    }
  };
}

/** Preserve Windows drive paths through the protocol allowlist in rehype-sanitize. */
function rehypeNormalizeWindowsImageSrc() {
  return (tree: MarkdownHtmlAstNode) => {
    const visit = (node: MarkdownHtmlAstNode) => {
      const src = node.properties?.src;
      if (
        node.type === "element" &&
        node.tagName === "img" &&
        typeof src === "string" &&
        WINDOWS_DRIVE_PATH_REGEX.test(src)
      ) {
        node.properties = {
          ...node.properties,
          src: `file:///${src.replaceAll("\\", "/")}`,
        };
      }
      node.children?.forEach(visit);
    };

    visit(tree);
  };
}

const CHAT_MARKDOWN_REMARK_PLUGINS = [
  remarkGfm,
  remarkProseAutolinks,
  remarkGithubAlerts,
  remarkNormalizeListItemIndentation,
  remarkPreserveCodeMeta,
  remarkNormalizeLinksAndTagInlineCode,
  remarkPictureRows,
] satisfies NonNullable<ReactMarkdownOptions["remarkPlugins"]>;

const CHAT_MARKDOWN_REMARK_PLUGINS_WITH_BREAKS = [
  remarkGfm,
  remarkProseAutolinks,
  remarkGithubAlerts,
  remarkNormalizeListItemIndentation,
  remarkBreaks,
  remarkPreserveCodeMeta,
  remarkNormalizeLinksAndTagInlineCode,
  remarkPictureRows,
] satisfies NonNullable<ReactMarkdownOptions["remarkPlugins"]>;

const CHAT_MARKDOWN_REHYPE_PLUGINS = [
  rehypePreserveBareAnchorPlaceholders,
  rehypeRaw,
  rehypeNormalizeWindowsImageSrc,
  [rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA],
] satisfies NonNullable<ReactMarkdownOptions["rehypePlugins"]>;

function extractFenceLanguage(className: string | undefined): string {
  const match = className?.match(CODE_FENCE_LANGUAGE_REGEX);
  const raw = match?.[1] ?? "text";
  // Shiki doesn't bundle a gitignore grammar; ini is a close match (#685)
  return raw === "gitignore" ? "ini" : raw;
}

const FENCE_TITLE_ATTR_REGEX = /(?:^|\s)(?:title|file(?:name)?)=(?:"([^"]+)"|'([^']+)'|(\S+))/i;
// A file name in any script, under an absolute path or `./` and `../`.
const FENCE_FILENAME_TOKEN_REGEX =
  /^(?:\/|(?:\.{1,2}\/)*)[\p{L}\p{N}_@][\p{L}\p{M}\p{N}_@./-]*\.[A-Za-z0-9]+$/u;
// A dotfile (`.env`, `./.npmrc`), only when no ordinary file name is there: `.NET` must not hide
// `app.cs`.
const FENCE_DOTFILE_TOKEN_REGEX = /^(?:\/|(?:\.{1,2}\/)*)\.[\p{L}][\p{L}\p{M}\p{N}_.-]*$/u;

/** Pulls a filename out of fence meta: ```ts title="x.ts" / ```ts src/main.ts / ```sh .env */
function extractFenceTitle(meta: string | undefined): string | null {
  if (!meta) return null;
  const attrMatch = FENCE_TITLE_ATTR_REGEX.exec(meta);
  const attrTitle = attrMatch?.[1] ?? attrMatch?.[2] ?? attrMatch?.[3];
  if (attrTitle) return attrTitle;
  const tokens = meta.split(/\s+/);
  return (
    tokens.find((candidate) => FENCE_FILENAME_TOKEN_REGEX.test(candidate)) ??
    tokens.find((candidate) => FENCE_DOTFILE_TOKEN_REGEX.test(candidate)) ??
    null
  );
}

function isClosedCodeFence(node: ReactMarkdownExtraProps["node"], text: string): boolean {
  const start = node?.position?.start.offset;
  const end = node?.position?.end.offset;
  if (start === undefined || end === undefined) return false;
  const source = text.slice(start, end);
  const opening = /^(?:`{3,}|~{3,})/.exec(source)?.[0];
  // One class for the blockquote prefix: nested quantifiers here backtrack
  // exponentially on code lines that start with many `> ` markers.
  const closing = /(?:^|\n)[ \t>]*(`{3,}|~{3,})[ \t\r]*$/.exec(source)?.[1];
  return (
    opening !== undefined &&
    closing !== undefined &&
    opening[0] === closing[0] &&
    closing.length >= opening.length
  );
}

function extractPreCodeMeta(node: unknown): string | undefined {
  const children = (
    node as
      | {
          children?: Array<{
            type?: string;
            tagName?: string;
            data?: { meta?: unknown };
            properties?: { dataCodeMeta?: unknown };
          }>;
        }
      | undefined
  )?.children;
  const codeNode = children?.find((child) => child?.type === "element" && child.tagName === "code");
  const meta = codeNode?.properties?.dataCodeMeta ?? codeNode?.data?.meta;
  return typeof meta === "string" && meta.trim().length > 0 ? meta.trim() : undefined;
}

type MarkdownAstNode = {
  type?: string;
  meta?: unknown;
  url?: string;
  data?: {
    hProperties?: Record<string, unknown>;
  };
  children?: MarkdownAstNode[];
};

type PositionedAstNode = MarkdownAstNode & {
  value?: string;
  position?: { start?: { offset?: number }; end?: { offset?: number } };
  children?: PositionedAstNode[];
};

/** Where emphasis may open in what a person typed: a line's start, a space, a bracket or quote. */
const PERSON_EMPHASIS_OPENS = /[\s([{"'“‘]/u;

/**
 * A person's message shows what they typed: an asterisk inside a word or against punctuation
 * ("rc-*.txt or probe-*.txt", "5*3") is the asterisk, never emphasis; `*really*` between spaces
 * stays emphasis (engine recheck on 0.15.44).
 */
function remarkPersonAsterisks() {
  return (tree: PositionedAstNode, file: { value?: unknown }) => {
    const source = typeof file.value === "string" ? file.value : String(file.value ?? "");
    const literal = (node: PositionedAstNode): boolean => {
      const start = node.position?.start?.offset;
      const end = node.position?.end?.offset;
      if (start === undefined || end === undefined || source[start] !== "*") return false;
      const before = start === 0 ? undefined : source[start - 1];
      const after = source[end];
      const opens = before === undefined || PERSON_EMPHASIS_OPENS.test(before);
      const closes = after === undefined || !/[\p{L}\p{N}_*]/u.test(after);
      return !(opens && closes);
    };
    const visit = (node: PositionedAstNode) => {
      if (node.children === undefined) return;
      node.children.forEach(visit);
      node.children = node.children.flatMap((child) => {
        if ((child.type !== "emphasis" && child.type !== "strong") || !literal(child))
          return [child];
        const mark = child.type === "strong" ? "**" : "*";
        return [
          { type: "text", value: mark },
          ...(child.children ?? []),
          { type: "text", value: mark },
        ];
      });
    };
    visit(tree);
  };
}

function remarkPreserveCodeMeta() {
  return (tree: MarkdownAstNode) => {
    const visit = (node: MarkdownAstNode) => {
      if (node.type === "code" && typeof node.meta === "string" && node.meta.trim().length > 0) {
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            dataCodeMeta: node.meta.trim(),
          },
        };
      }
      node.children?.forEach(visit);
    };

    visit(tree);
  };
}

/**
 * Preserve Windows drive links as allowed `file:` URLs before sanitization.
 * The same traversal tags inline code while it can still be distinguished
 * from fenced code. Code inside links stays untagged to avoid nested anchors.
 */
function remarkNormalizeLinksAndTagInlineCode() {
  return (tree: MarkdownAstNode) => {
    const visit = (node: MarkdownAstNode, insideLink: boolean) => {
      if (
        (node.type === "link" || node.type === "definition") &&
        typeof node.url === "string" &&
        WINDOWS_DRIVE_PATH_REGEX.test(node.url)
      ) {
        node.url = `file:///${node.url.replaceAll("\\", "/")}`;
      }
      if (node.type === "inlineCode" && !insideLink) {
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            dataInlineCode: "",
          },
        };
      }
      const childInsideLink = insideLink || node.type === "link" || node.type === "linkReference";
      node.children?.forEach((child) => visit(child, childInsideLink));
    };

    visit(tree, false);
  };
}

function nodeToPlainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((child) => nodeToPlainText(child)).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return nodeToPlainText(node.props.children);
  }
  return "";
}

function extractCodeBlock(
  children: ReactNode,
): { className: string | undefined; code: string } | null {
  const childNodes = Children.toArray(children);
  if (childNodes.length !== 1) {
    return null;
  }

  const onlyChild = childNodes[0];
  if (
    !isValidElement<{ className?: string; children?: ReactNode; node?: { tagName?: string } }>(
      onlyChild,
    )
  ) {
    return null;
  }
  // With a custom `code` component the child's type is that component, not
  // the "code" tag — the hast node react-markdown attaches still names it.
  if (onlyChild.type !== "code" && onlyChild.props.node?.tagName !== "code") {
    return null;
  }

  return {
    className: onlyChild.props.className,
    code: nodeToPlainText(onlyChild.props.children),
  };
}

function createHighlightCacheKey(code: string, language: string, themeName: DiffThemeName): string {
  return `${fnv1a32(code).toString(36)}:${code.length}:${language}:${themeName}`;
}

function estimateHighlightedSize(html: string, code: string): number {
  return Math.max(html.length * 2, code.length * 3);
}

function readInitialWordWrapSetting(): boolean {
  return getClientSettings().wordWrap;
}

/**
 * Cells wrap at word boundaries, so a table is as wide as the column unless its
 * words alone are wider; only then does it scroll sideways.
 */
function MarkdownTable({ children, ...props }: React.ComponentProps<"table">) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { copyToClipboard, isCopied: copied } = useCopyToClipboard<"markdown" | "csv">({
    timeout: 1200,
    target: "table",
    onError: (cause, format) =>
      reportMarkdownActionFailure({ operation: "copy-table", format }, cause),
  });
  const copyLabel = copied ? "Copied" : "Copy table";

  const handleCopy = useCallback(
    (format: "markdown" | "csv") => {
      const table = containerRef.current?.querySelector("table");
      if (!table) return;
      copyToClipboard(
        format === "markdown"
          ? serializeTableElementToMarkdown(table)
          : serializeTableElementToCsv(table),
        format,
      );
    },
    [copyToClipboard],
  );

  return (
    <div ref={containerRef} className="chat-markdown-table-container group/table relative">
      <ScrollArea
        radius="none"
        chainVerticalScroll
        scrollFade
        hideScrollbars
        className="w-full max-w-full"
      >
        <table {...props}>{children}</table>
      </ScrollArea>
      {/* The copy stands on the table's top-right corner, over its header, and
          shows while the table is under the pointer or holds the focus (always
          on a touch screen). On a line of its own under every table it cost
          the answer a row of air for one icon. */}
      <div className="absolute end-0 top-1 flex opacity-0 transition-opacity duration-150 select-none group-hover/table:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-coarse:opacity-100">
        <Toolbar aria-label="Table">
          <Menu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <MenuTrigger
                    render={
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={copyLabel} />
                    }
                  />
                }
              >
                {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
              </TooltipTrigger>
              <TooltipPopup side="top">{copyLabel}</TooltipPopup>
            </Tooltip>
            <MenuPopup align="end">
              <MenuItem onClick={() => handleCopy("markdown")}>Copy as Markdown</MenuItem>
              <MenuItem onClick={() => handleCopy("csv")}>Copy as CSV</MenuItem>
            </MenuPopup>
          </Menu>
        </Toolbar>
      </div>
    </div>
  );
}

function MarkdownDetails({
  children,
  open = false,
}: Pick<React.ComponentProps<"details">, "children" | "open">) {
  const [isOpen, setIsOpen] = useState(open);
  const childNodes = Children.toArray(children);
  const summaryIndex = childNodes.findIndex(
    (child) => isValidElement(child) && child.type === "summary",
  );
  const summaryNode = summaryIndex >= 0 ? childNodes[summaryIndex] : null;
  const summary =
    isValidElement<{ children?: ReactNode }>(summaryNode) && summaryNode.props.children
      ? summaryNode.props.children
      : "Details";
  const content = childNodes.filter((_, index) => index !== summaryIndex);

  return (
    <div className="my-2 border-y border-rule">
      <Collapsible
        defaultOpen={open}
        onOpenChange={setIsOpen}
        data-markdown-details=""
        data-markdown-details-open={isOpen ? "true" : "false"}
      >
        <CollapsibleTrigger
          className="flex w-full items-center gap-2 py-2 text-left text-body font-medium text-foreground data-panel-open:[&_svg]:rotate-90"
          data-markdown-details-summary=""
        >
          <ChevronRightIcon
            className="size-4 shrink-0 text-muted-foreground transition-transform"
            aria-hidden
          />
          <span>{summary}</span>
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div
            className="pb-3 ps-6 text-foreground/[calc(80%+var(--appearance-contrast-boost)/5)]"
            data-markdown-details-content=""
          >
            {content}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

/**
 * Filename titles render icon + text; language-only titles render just the
 * icon (redundant next to its own name) and fall back to the language text
 * when no specific icon exists or it fails to load.
 */
function MarkdownCodeBlockTitleContent({
  fenceTitle,
  language,
  theme,
}: {
  fenceTitle: string | null;
  language: string;
  theme: "light" | "dark";
}) {
  if (fenceTitle) {
    return (
      <>
        <PierreEntryIcon pathValue={fenceTitle} kind="file" theme={theme} className="size-3.5" />
        <span className="truncate">{fenceTitle}</span>
      </>
    );
  }

  const fileName = syntheticFileNameForLanguageId(language);
  if (!hasSpecificPierreIconForFileName(fileName)) {
    return <span className="truncate">{language}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="inline-flex shrink-0 rounded-mark"
            aria-label={`Language: ${language}`}
          />
        }
      >
        <PierreEntryIcon pathValue={fileName} kind="file" theme={theme} className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="top">{language}</TooltipPopup>
    </Tooltip>
  );
}

function MarkdownCodeBlock({
  code,
  language,
  fenceTitle,
  theme,
  onRunShellCommand,
  isStreaming,
  leadingActions,
  canWrap = true,
  children,
}: {
  code: string;
  language: string;
  fenceTitle: string | null;
  theme: "light" | "dark";
  onRunShellCommand?: ((command: string) => void) | undefined;
  isStreaming: boolean;
  /** Actions before the block's own, on its toolbar. */
  leadingActions?: ReactNode;
  canWrap?: boolean;
  children: ReactNode;
}) {
  const [wrapped, setWrapped] = useState(readInitialWordWrapSetting);
  const wrapLabel = wrapped ? "Disable line wrap" : "Wrap lines";
  const command = code.trim();
  const canRun =
    onRunShellCommand !== undefined &&
    !isStreaming &&
    /^(?:sh|bash|zsh|fish|shell|powershell|pwsh)$/.test(language) &&
    code.endsWith("\n") &&
    command.length > 0 &&
    !command.endsWith("\\") &&
    // Control and invisible format characters (bidi overrides, zero-width) can
    // make the rendered command differ from what the terminal would receive.
    !/[\p{Cc}\p{Cf}]/u.test(code.slice(0, -1));

  const { copyToClipboard, isCopied: copied } = useCopyToClipboard({
    timeout: 1200,
    target: "code",
    onError: (cause) =>
      reportMarkdownActionFailure(
        { operation: "copy-code-block", language, ...(fenceTitle ? { fenceTitle } : {}) },
        cause,
      ),
  });
  const handleCopy = useCallback(() => copyToClipboard(code), [code, copyToClipboard]);
  const copyLabel = copied ? "Copied" : "Copy code";

  return (
    <CodeFrame className="my-2.5" data-language={language}>
      <div className="chat-markdown-codeblock-header flex items-center justify-between gap-2 pt-1.5 pr-1.5 pb-0 pl-3 select-none">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-2xs">
          <MarkdownCodeBlockTitleContent
            fenceTitle={fenceTitle}
            language={language}
            theme={theme}
          />
        </span>
        <span className="flex items-center gap-0.5" role="toolbar" aria-label="Code block actions">
          {leadingActions}
          {canWrap ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-pressed={wrapped}
                    data-pressed={wrapped ? "" : undefined}
                    onClick={() => setWrapped((value) => !value)}
                    aria-label={wrapLabel}
                  />
                }
              >
                <WrapTextIcon className="size-3" />
              </TooltipTrigger>
              <TooltipPopup side="top">{wrapLabel}</TooltipPopup>
            </Tooltip>
          ) : null}
          {canRun ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    // Its word in the neighbours' grey and weight; the hairline says it is a press.
                    variant="ghost-muted"
                    size="sm"
                    onClick={() => onRunShellCommand(command)}
                    aria-label="Run in terminal"
                  />
                }
              >
                <PlayIcon className="size-3" />
                Run
              </TooltipTrigger>
              <TooltipPopup side="top">Run in terminal</TooltipPopup>
            </Tooltip>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleCopy}
                  aria-label={copyLabel}
                />
              }
            >
              {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
            </TooltipTrigger>
            <TooltipPopup side="top">{copyLabel}</TooltipPopup>
          </Tooltip>
        </span>
      </div>
      <div className="chat-markdown-codeblock leading-snug" data-wrap={wrapped ? "true" : "false"}>
        {children}
      </div>
    </CodeFrame>
  );
}

/**
 * A Mermaid fence: its diagram once the answer settles, its source while it
 * streams or when asked. Every state sits in one fixed frame, so the answer
 * never moves when the diagram is drawn, on a reload, or when a diagram that
 * cannot be drawn falls back to its source.
 */
function MarkdownMermaidCodeBlock({
  code,
  fenceTitle,
  theme,
  isStreaming,
  children,
}: {
  code: string;
  fenceTitle: string | null;
  theme: "light" | "dark";
  isStreaming: boolean;
  children: ReactNode;
}) {
  const [showCode, setShowCode] = useState(false);
  const open = use(MarkdownImageOpenerContext);
  const drawable = !isStreaming && code.trim().length > 0;
  const result = useMermaidDiagram(code, theme, drawable);
  const frame = mermaidFrame({ streaming: isStreaming, showCode, source: code, result });
  const toggleLabel = showCode ? "Show diagram" : "Show code";
  return (
    <MarkdownCodeBlock
      code={code}
      language="mermaid"
      fenceTitle={fenceTitle}
      theme={theme}
      isStreaming={isStreaming}
      canWrap={frame === "source" || frame === "fallback"}
      leadingActions={
        drawable && result?.status !== "error" ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setShowCode((value) => !value)}
                  aria-label={toggleLabel}
                />
              }
            >
              {showCode ? <WorkflowIcon className="size-3" /> : <CodeIcon className="size-3" />}
            </TooltipTrigger>
            <TooltipPopup side="top">{toggleLabel}</TooltipPopup>
          </Tooltip>
        ) : result?.status === "error" && frame === "fallback" ? (
          // The cause, on the header's own line, so the frame keeps its height.
          <Tooltip>
            <TooltipTrigger
              render={<span className="me-1 truncate text-2xs text-muted-foreground" />}
            >
              Could not draw this diagram
            </TooltipTrigger>
            <TooltipPopup side="top">{result.message}</TooltipPopup>
          </Tooltip>
        ) : null
      }
    >
      {/* Painted inside its frame: nothing in a diagram can lay itself over the window. */}
      <div className="h-112 overflow-auto contain-paint" data-diagram-frame={frame}>
        {frame === "diagram" && result?.status === "rendered" ? (
          <div className="size-full p-3">
            <RenderErrorBoundary fallback={children}>
              <MermaidSvg
                svg={result.svg}
                onExpand={
                  open === null
                    ? null
                    : (src) => open({ images: [{ src, name: "Mermaid diagram" }], index: 0 })
                }
              />
            </RenderErrorBoundary>
          </div>
        ) : frame === "drawing" ? (
          <div className="size-full" aria-busy />
        ) : (
          children
        )}
      </div>
    </MarkdownCodeBlock>
  );
}

interface SuspenseShikiCodeBlockProps {
  className: string | undefined;
  code: string;
  themeName: DiffThemeName;
  isStreaming: boolean;
}

function SuspenseShikiCodeBlock({
  className,
  code,
  themeName,
  isStreaming,
}: SuspenseShikiCodeBlockProps) {
  const [hasStreamed, setHasStreamed] = useState(isStreaming);
  if (isStreaming && !hasStreamed) setHasStreamed(true);
  const language = extractFenceLanguage(className);
  const cacheKey = createHighlightCacheKey(code, language, themeName);
  // Once lines are mounted individually, keep that renderer when streaming
  // finishes so switching to cached HTML cannot clear an existing selection.
  const cachedHighlightedHtml =
    !isStreaming && !hasStreamed ? highlightedCodeCache.get(cacheKey) : null;

  if (cachedHighlightedHtml != null) {
    return (
      <div
        className="chat-markdown-shiki"
        dangerouslySetInnerHTML={{ __html: cachedHighlightedHtml }}
      />
    );
  }

  return (
    <UncachedShikiCodeBlock
      code={code}
      language={language}
      themeName={themeName}
      cacheKey={cacheKey}
      isStreaming={isStreaming}
      preserveLines={isStreaming || hasStreamed}
    />
  );
}

interface UncachedShikiCodeBlockProps {
  code: string;
  language: string;
  themeName: DiffThemeName;
  cacheKey: string;
  isStreaming: boolean;
  preserveLines: boolean;
}

function UncachedShikiCodeBlock({
  code,
  language,
  themeName,
  cacheKey,
  isStreaming,
  preserveLines,
}: UncachedShikiCodeBlockProps) {
  const highlighter = use(getSyntaxHighlighterPromise(language));
  const incrementalHighlight = useMemo(
    () =>
      preserveLines ? createIncrementalHighlightedDocument(highlighter, language, themeName) : null,
    [highlighter, preserveLines, language, themeName],
  );
  const highlighted = useMemo(() => {
    try {
      if (incrementalHighlight) return incrementalHighlight(code);
      return preserveLines
        ? highlighter.codeToHast(code, { lang: language, theme: themeName })
        : highlighter.codeToHtml(code, { lang: language, theme: themeName });
    } catch (error) {
      // Log highlighting failures for debugging while falling back to plain text
      console.warn(
        `Code highlighting failed for language "${language}", falling back to plain text.`,
        failureWords(error, String(error)),
      );
      // If highlighting fails for this language, render as plain text
      return preserveLines
        ? highlighter.codeToHast(code, { lang: "text", theme: themeName })
        : highlighter.codeToHtml(code, { lang: "text", theme: themeName });
    }
  }, [code, highlighter, incrementalHighlight, language, preserveLines, themeName]);

  useEffect(() => {
    if (!isStreaming) {
      const highlightedHtml = typeof highlighted === "string" ? highlighted : toHtml(highlighted);
      highlightedCodeCache.set(
        cacheKey,
        highlightedHtml,
        estimateHighlightedSize(highlightedHtml, code),
      );
    }
  }, [cacheKey, code, highlighted, isStreaming]);

  return typeof highlighted === "string" ? (
    <div className="chat-markdown-shiki" dangerouslySetInnerHTML={{ __html: highlighted }} />
  ) : (
    <div className="chat-markdown-shiki">
      <HighlightedCodeLines root={highlighted} />
    </div>
  );
}

interface MarkdownFileLinkProps {
  href: string;
  targetPath: string;
  iconPath: string;
  displayPath: string;
  workspaceRelativePath: string | null;
  filesPath: string | null;
  line?: number | undefined;
  label: string;
  copyMarkdown: string;
  theme: "light" | "dark";
  threadRef?: ScopedThreadRef | undefined;
  onOpen?: ((targetPath: string) => Promise<AtomCommandResult<unknown, unknown>>) | undefined;
  onOpenInPanel: (filesPath: string, line: number | undefined) => void;
  openInEditorMenuLabel: string;
  onReveal?: (() => Promise<AtomCommandResult<unknown, unknown>>) | undefined;
  /** Platform-specific menu label ("Reveal in Finder", ...); required for the
      reveal item to show. */
  revealLabel?: string | undefined;
  className?: string | undefined;
}

const MARKDOWN_FILE_CHIP_CLASS_NAME = "chat-markdown-file-link";
const MARKDOWN_FILE_LINK_CLASS_NAME = `${MARKDOWN_FILE_CHIP_CLASS_NAME} cursor-pointer transition-colors hover:bg-item-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70`;

function pathParentSegments(path: string): string[] {
  const normalized = path.replaceAll("\\", "/");
  const segments = normalized.split("/").filter((segment) => segment.length > 0);
  return segments.slice(0, -1);
}

function buildFileLinkParentSuffixByPath(filePaths: ReadonlyArray<string>): Map<string, string> {
  const groups = new Map<string, Set<string>>();
  for (const filePath of filePaths) {
    const normalizedPath = filePath.replaceAll("\\", "/");
    const pathSegments = normalizedPath.split("/").filter((segment) => segment.length > 0);
    const basename = pathSegments[pathSegments.length - 1];
    if (!basename) continue;
    const group = groups.get(basename) ?? new Set<string>();
    group.add(normalizedPath);
    groups.set(basename, group);
  }

  const suffixByPath = new Map<string, string>();
  for (const group of groups.values()) {
    const uniquePaths = [...group];
    if (uniquePaths.length < 2) continue;

    const parentSegmentsByPath = new Map(
      uniquePaths.map((filePath) => [filePath, pathParentSegments(filePath)]),
    );
    const minUniqueDepthByPath = new Map<string, number>();

    for (const filePath of uniquePaths) {
      const segments = parentSegmentsByPath.get(filePath) ?? [];
      let resolvedDepth = segments.length;
      for (let depth = 1; depth <= segments.length; depth += 1) {
        const candidate = segments.slice(-depth).join("/");
        const collision = uniquePaths.some((otherPath) => {
          if (otherPath === filePath) return false;
          const otherSegments = parentSegmentsByPath.get(otherPath) ?? [];
          return otherSegments.slice(-depth).join("/") === candidate;
        });
        if (!collision) {
          resolvedDepth = depth;
          break;
        }
      }
      minUniqueDepthByPath.set(filePath, resolvedDepth);
    }

    for (const filePath of uniquePaths) {
      const segments = parentSegmentsByPath.get(filePath) ?? [];
      if (segments.length === 0) continue;
      const minUniqueDepth = minUniqueDepthByPath.get(filePath) ?? 1;
      const suffixDepth = Math.min(segments.length, Math.max(minUniqueDepth, 2));
      suffixByPath.set(filePath, segments.slice(-suffixDepth).join("/"));
    }
  }

  return suffixByPath;
}

const FENCED_CODE_SEGMENT_PATTERN = /(```[\s\S]*?(?:```|$))/;
const INLINE_CODE_SPAN_PATTERN = /`([^`\n]+)`/g;

function extractInlineCodeSpans(text: string): string[] {
  const spans: string[] = [];
  const segments = text.split(FENCED_CODE_SEGMENT_PATTERN);
  for (let index = 0; index < segments.length; index += 2) {
    for (const match of (segments[index] ?? "").matchAll(INLINE_CODE_SPAN_PATTERN)) {
      const span = match[1]?.trim();
      if (span) spans.push(span);
    }
  }
  return spans;
}

function normalizeMarkdownLinkHrefKey(href: string): string {
  const normalizedHref = normalizeMarkdownLinkDestination(href);
  const rewrittenHref = rewriteMarkdownFileUriHref(normalizedHref) ?? normalizedHref;
  return WINDOWS_DRIVE_PATH_REGEX.test(rewrittenHref)
    ? rewrittenHref.replaceAll("\\", "/")
    : rewrittenHref;
}

// Inline-level and selectable: triple-click selection stops at block-level and select-none boxes.
const MARKDOWN_LINK_FAVICON_CLASS_NAME = "inline-block size-[14px] [vertical-align:-0.125em]";

/** Hosts whose favicon request already failed this session — skip straight to the globe. */
const failedFaviconHosts = new Set<string>();

/** Sites whose brand mark (drawn in `currentColor`) replaces the fetched favicon so it follows the theme. */
function brandLinkIcon(host: string): typeof GitHubIcon | null {
  const hostname = host.toLowerCase();
  if (hostname === "github.com" || hostname.endsWith(".github.com")) return GitHubIcon;
  return null;
}

/**
 * The mark a web link leads with: the site's own, or — for a service of this
 * project, which the side panel opens — the globe the panel wears beside the
 * same address. A service's page has no favicon worth fetching: the favicon
 * service answers a fresh subdomain with its default globe, drawn blurry at
 * this size (the owner, 2026-09-30). A Zerops subdomain (`*.zerops.app`) of any
 * project is the same fresh page: the favicon service answers it with a 404,
 * a console error on every conversation that links one, so it gets the globe too.
 */
const MarkdownLinkFavicon = memo(function MarkdownLinkFavicon({
  host,
  service = false,
  newTab = false,
}: {
  host: string;
  service?: boolean;
  /** An address of the application the browser never frames (Production): it reads ↗. */
  newTab?: boolean;
}) {
  const [failedHost, setFailedHost] = useState<string | null>(null);
  const BrandIcon = brandLinkIcon(host);
  const zeropsSubdomain = host.toLowerCase().endsWith(".zerops.app");
  const faviconUrl = service || zeropsSubdomain ? null : faviconUrlForOrigin(`https://${host}`);
  return (
    <span className="me-[0.25em]" aria-hidden>
      {newTab ? (
        <ExternalLinkIcon
          className={cn(MARKDOWN_LINK_FAVICON_CLASS_NAME, "text-muted-foreground")}
        />
      ) : BrandIcon ? (
        <BrandIcon className={MARKDOWN_LINK_FAVICON_CLASS_NAME} />
      ) : faviconUrl === null || failedHost === host || failedFaviconHosts.has(host) ? (
        <GlobeIcon className={cn(MARKDOWN_LINK_FAVICON_CLASS_NAME, "text-muted-foreground")} />
      ) : (
        // Loaded at once, never left to the browser's lazy loading: a picture waiting on
        // `loading="lazy"` is an observer of the browser's own, and for as long as one waits
        // anywhere on the page every animation costs the main thread a frame per tick
        // (`restingIntersections.ts`); one link scrolled out of a conversation was enough. At
        // once also means a conversation kept warm has them before it opens, and a row drawn
        // again paints its mark in the same frame.
        <img
          src={faviconUrl}
          alt=""
          loading="eager"
          decoding="async"
          draggable={false}
          className={cn(MARKDOWN_LINK_FAVICON_CLASS_NAME, "rounded-mark")}
          onError={() => {
            failedFaviconHosts.add(host);
            setFailedHost(host);
          }}
        />
      )}
    </span>
  );
});

/** The picture stands in a row of pictures (`isPictureRow`): at the row's height, at its shape. */
const MarkdownPictureRowContext = React.createContext(false);

/**
 * A row's height: a picture's room, 16:9 at its widest (30rem). Each picture of a row stands this
 * tall, as wide as its shape makes it.
 */
const PICTURE_ROW_HEIGHT = "16.875rem";

const CHAT_MARKDOWN_IMAGE_SIZE_CLASS_NAME =
  "h-auto w-auto max-h-[30rem] max-w-[min(100%,30rem)] object-contain";

/**
 * A picture's shape once it has been seen, by where it came from. A picture
 * without one takes no room until its bytes come, and the list draws a row
 * again whenever it recycles it: opening a conversation, its pictures grew
 * from nothing one by one and everything under the pointer jumped with them
 * (Juno, 2026-09-29). Known, a picture holds its room from its first frame.
 */
const knownImageSizes = new Map<
  string,
  {
    readonly width: number;
    readonly height: number;
    /**
     * It was fitted to the room it held when first seen: every later mount draws that same box. A
     * row drawn again from its size alone stood 480 px wide where it had stood 432, 30 px taller.
     */
    readonly roomed: boolean;
  }
>();
const KNOWN_IMAGE_SIZES_MAX = 256;

/**
 * The room a picture takes before it has loaded, and what it learns as it
 * does. Seen before, it takes the width it will stand at — its own, at most
 * 30rem either way — so its size attributes' ratio gives its height before a
 * byte has come (a plain `w-auto` let a picture with no bytes yet take none).
 * Seen for the first time, a picture that holds a place (a workspace one)
 * takes the room a picture usually takes, 16:9 across the text, its opener
 * as wide as that room: a width in percent inside a button that shrinks to
 * its content is no width at all. Once its Mate has told its size it stands
 * at its shape within that room, its bytes still to come. Decoded pixels are
 * revealed by AssetImage.
 */
function useImageRoom(
  key: string,
  holdsPlace: boolean,
  /** Its size as the text gives it (its width and height): it stands at that size, up to 30rem. */
  given?: { readonly width: number; readonly height: number },
  /**
   * Its size as its Mate read it from the file's header: its box before its bytes, fitted to the
   * room it holds, so it stands the same whether its size came before its first frame or after.
   */
  read?: { readonly width: number; readonly height: number },
) {
  const row = use(MarkdownPictureRowContext);
  const givenSize = given !== undefined && given.width > 0 && given.height > 0 ? given : undefined;
  const readSize = read !== undefined && read.width > 0 && read.height > 0 ? read : undefined;
  const fresh = () => {
    const known = knownImageSizes.get(key);
    return {
      key,
      size: known === undefined ? undefined : { width: known.width, height: known.height },
      loaded: false,
      // First drawn with no size known, it holds the 16:9 room: the picture that comes is fitted
      // to that room, never past it, and stays fitted to it wherever it is drawn again.
      roomed: holdsPlace && (known === undefined ? givenSize === undefined : known.roomed),
    };
  };
  const [room, setRoom] = useState(fresh);
  // Another picture in the same place starts from what is known of it.
  const current = room.key === key ? room : fresh();
  if (current !== room) setRoom(current);
  const { loaded } = current;
  const size = current.size ?? givenSize ?? readSize;
  const placeholder = holdsPlace && size === undefined && !loaded;
  return {
    width: size?.width,
    height: size?.height,
    style:
      size === undefined
        ? undefined
        : {
            width: row
              ? // In a row, at the row's height and its own shape, never past its own size.
                `min(${size.width}px, 30rem, calc(${PICTURE_ROW_HEIGHT} * ${size.width / size.height}))`
              : current.roomed
                ? // Within the room it stood in before its size was known, at its own shape: bytes
                  // read for a dense screen came twice the room's size, and a picture drawn at
                  // their size stood 480 px wide and 300 px tall in a 270 px room: its row grew
                  // by 31 px as it loaded.
                  `min(100%, 30rem, ${size.width}px, calc(min(100%, 30rem) * ${(9 / 16) * (size.width / size.height)}))`
                : `min(${size.width}px, 30rem, calc(30rem * ${size.width / size.height}))`,
            // Its box is its size's, to the pixel, whatever its bytes say of their own shape: a
            // picture fitted to its room came 432 px wide and 270.75 px tall, and its row grew
            // by 0.75 px as it loaded.
            aspectRatio: `${size.width} / ${size.height}`,
          },
    className: cn(
      // Its room stands at its size while its bytes come, nothing painted in it.
      placeholder && "aspect-video w-full rounded-control",
    ),
    // The room's own width stays its opener's while the picture stands in it: the picture's width
    // is a share of it, and a button that shrinks to its content gives a share nothing to be of
    // (a picture came 390 px wide where 432 fitted, its row 26 px shorter).
    // In a row, a picture whose shape is known stands at it: the row's others take the room left.
    openerRoomed: placeholder || (current.roomed && !row),
    onLoad: (event: React.SyntheticEvent<HTMLImageElement>) => {
      const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
      const natural = width > 0 && height > 0 ? { width, height } : undefined;
      if (natural !== undefined) {
        if (!knownImageSizes.has(key) && knownImageSizes.size >= KNOWN_IMAGE_SIZES_MAX) {
          const oldest = knownImageSizes.keys().next();
          if (!oldest.done) knownImageSizes.delete(oldest.value);
        }
        knownImageSizes.set(key, {
          ...natural,
          roomed: current.roomed || knownImageSizes.get(key)?.roomed === true,
        });
      }
      // The size it stands at stays the one it was drawn with while its bytes have that shape:
      // other bytes at the same place (a file written again) are another picture's.
      const same =
        size !== undefined &&
        natural !== undefined &&
        Math.abs(size.width / size.height - width / height) <= 0.01 * (width / height);
      setRoom({
        key,
        size: same || natural === undefined ? size : natural,
        loaded: true,
        roomed: current.roomed,
      });
    },
  };
}

// block! outranks the unlayered `.chat-markdown img { display: inline-block }`
// rule, keeping workspace images on the same block layout as their placeholder.
const CHAT_MARKDOWN_WORKSPACE_IMAGE_CLASS_NAME = cn(
  CHAT_MARKDOWN_IMAGE_SIZE_CLASS_NAME,
  "my-1 block! rounded-control border border-border/40",
);

/**
 * A text's picture that cannot be shown: its own frame, saying so, never a room left as if it were
 * still loading. An address a browser opens stays a way to it.
 */
function ChatMarkdownImageFallback(props: { readonly alt: string; readonly href?: string }) {
  return (
    <PictureFrame className="my-1 inline-flex max-w-full" size="control">
      <Text className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1" variant="note">
        <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
        {props.alt.length > 0 ? `Picture couldn't load · ${props.alt}` : "Picture couldn't load"}
        {props.href === undefined ? null : (
          <InlineButton render={<a href={props.href} rel="noreferrer" target="_blank" />}>
            Open
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        )}
      </Text>
    </PictureFrame>
  );
}

/** The address of a picture a browser opens by itself; none for one only the app reads. */
function openableAddress(url: string): string | undefined {
  return /^https?:\/\//iu.test(url) ? url : undefined;
}

/** A picture's frame while it has no size: as wide as the room it stands in (`AssetImage`). */
const PICTURE_FRAME_FULL_WIDTH = { width: "100%" } as const;

/**
 * The room a text's picture stood in, kept while its file is read and once it cannot be shown,
 * the words that say so in it: nothing under it moves when it comes or never does. It is the
 * picture's own box, box for box — its opener's width, its frame (`AssetImage`), and inside the
 * frame the picture's edge and margins: a room of its own, its margins meeting the paragraph's,
 * stood 8 px shorter than the picture it took over from.
 */
function PictureRoom({
  room,
  reading,
  alt,
  placeRef,
  children,
}: {
  readonly room: ReturnType<typeof useImageRoom>;
  /** Where it stands (`useTimelineRowReading`). */
  readonly placeRef?: Ref<HTMLElement>;
  readonly reading: boolean;
  readonly alt: string;
  readonly children?: ReactNode;
}) {
  const row = use(MarkdownPictureRowContext);
  return (
    <span
      ref={placeRef}
      {...(reading
        ? { role: "status", "aria-busy": true, "aria-label": alt || "The picture" }
        : {})}
      className={cn(
        "block max-w-full",
        room.openerRoomed && (row ? "w-120" : "w-full max-w-[30rem]"),
      )}
    >
      <span
        className="inline-block max-w-full align-top"
        style={room.style ?? PICTURE_FRAME_FULL_WIDTH}
      >
        <span
          className={cn(
            CHAT_MARKDOWN_WORKSPACE_IMAGE_CLASS_NAME,
            room.className,
            // At the room's height whatever it says: words taller than a small picture stay in it.
            "flex! items-center justify-center overflow-hidden border-transparent",
          )}
          style={room.style === undefined ? undefined : { ...room.style, width: "100%" }}
        >
          {children}
        </span>
      </span>
    </span>
  );
}

/** Opens a text's pictures in the image viewer; none where nothing opens them. */
const MarkdownImageOpenerContext = React.createContext<
  ((preview: ExpandedImagePreview) => void) | null
>(null);

/** A text's picture from an address of its own, as the text's host is handed it. */
export interface MarkdownPicture {
  readonly uri: string;
  readonly alt: string;
  readonly width: string | number | undefined;
  readonly height: string | number | undefined;
}

/**
 * Draws a text's pictures that come from an address of their own, where the text's host reads
 * them its own way: a change's description reads its pictures from HQ as the person, sized to its
 * column. Absent, they load as any page's pictures do.
 */
export const MarkdownPictureContext = React.createContext<
  ((picture: MarkdownPicture) => ReactNode) | null
>(null);

/**
 * Words another Mate wrote, by its name as their row heads them; null for words of this Mate's
 * own. A picture they name by a file or an id of that Mate's (`namesWritersOwnPicture`) is never
 * looked up here, where a picture of that name is another: its caption stands, and where it is.
 */
export const WordsOfAnotherMateContext = React.createContext<string | null>(null);

/** A picture of another Mate's own, in its words: what it shows, and in whose conversation. */
function PictureElsewhere({ alt, writer }: { readonly alt: string; readonly writer: string }) {
  return (
    <Text className="flex min-w-0 items-start gap-1.5" render={<span />} variant="note">
      <ImageIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0">{`${alt.trim() || "A picture"} · in ${writer}'s conversation`}</span>
    </Text>
  );
}

/**
 * The sizes of a text's pictures as its record tells them, by the target the text names: each holds
 * its room from its first frame with nothing asked. One not among them asks for its size.
 */
export const MarkdownPictureSizesContext = React.createContext<
  ReadonlyArray<ShownPictureSize> | undefined
>(undefined);

/** A file a text names, drawn as a link by a host that can open it ({@link MarkdownFileContext}). */
export interface MarkdownFileElsewhere {
  /** Its path in the workspace the text's `cwd` names. */
  readonly path: string;
  readonly line: number | undefined;
  /** The file's chip, the link's content. */
  readonly chip: ReactNode;
  readonly className: string;
  readonly copyMarkdown: string;
}

/**
 * Opens a file a text names where there is no chat to open it in: a change's description, on its
 * review, opens it in the Git browser at the change's head. Absent, such a mention opens nothing.
 */
export const MarkdownFileContext = React.createContext<
  ((file: MarkdownFileElsewhere) => ReactNode) | null
>(null);

/** The picture clicked, among every picture of the text it stands in. */
function openMarkdownImage(button: HTMLElement, open: (preview: ExpandedImagePreview) => void) {
  const clicked = button.querySelector("img");
  const text = button.closest(".chat-markdown") ?? button;
  const images = [...text.querySelectorAll<HTMLImageElement>("img[data-markdown-image]")];
  const index = clicked === null ? -1 : images.indexOf(clicked);
  if (index < 0) return;
  open({
    images: images.map((image) => ({
      src: image.dataset.imageSrc || image.currentSrc || image.src,
      name:
        image.alt ||
        (image.currentSrc || image.dataset.imageSrc || image.src).split("/").pop()?.split("?")[0] ||
        "Image",
    })),
    index,
  });
}

/** A picture in a text that opens it large; a plain picture where nothing opens it. */
function OpenableMarkdownImage({
  alt,
  source,
  block = false,
  roomed,
  placeRef,
  children,
}: {
  readonly alt: string;
  /** Where it stands (`useTimelineRowReading`). */
  readonly placeRef?: Ref<HTMLElement>;
  /**
   * The picture's address as the message wrote it: a copy gives it back, never the drawn one (a
   * `blob:` or asset address). The picture itself carries it too (`data-markdown-src`).
   */
  readonly source: string;
  readonly block?: boolean;
  /** It holds its picture's room (30rem at most) before it loads, when the picture cannot give it. */
  readonly roomed: boolean;
  readonly children: ReactNode;
}) {
  const intent = useImageIntent();
  const open = use(MarkdownImageOpenerContext);
  const row = use(MarkdownPictureRowContext);
  if (open === null) return children;
  return (
    <Button
      ref={placeRef as Ref<HTMLButtonElement>}
      aria-label={alt.length > 0 ? `Open ${alt}` : "Open the picture"}
      className={cn(
        // A picture narrower than its room stands on the words' edge, not centred in it.
        "max-w-full cursor-zoom-in text-start align-top",
        block ? "block" : "inline-block",
        // In a row the room is its own width, never the row's: the row's others stand beside it.
        roomed && (row ? "w-120" : "w-full max-w-[30rem]"),
      )}
      data-markdown-copy={markdownImage(alt, source)}
      data-markdown-image-opener
      data-markdown-image-block={block || undefined}
      {...intent}
      onClick={(event) => openMarkdownImage(event.currentTarget, open)}
      variant="bare"
    >
      {children}
    </Button>
  );
}

/** A file of the conversation's a text shows: a film plays in its place, a picture stands in it. */
const ChatMarkdownWorkspaceMedia = memo(function ChatMarkdownWorkspaceMedia(props: {
  readonly threadRef: ScopedThreadRef;
  readonly path: string;
  readonly alt: string;
  readonly source: string;
}) {
  const { alt, path, source } = props;
  const film = isWorkspaceFilmPreviewPath(path);
  const told = toldOfPicture(use(MarkdownPictureSizesContext), props);
  const assetUrl = useAssetUrlState(
    props.threadRef.environmentId,
    {
      _tag: "workspace-file",
      threadId: props.threadRef.threadId,
      path: told?.asset ?? path,
    },
    film,
  );
  const file = {
    alt,
    source,
    url: assetUrl._tag === "Success" ? assetUrl.url : undefined,
    reading: assetUrl._tag === "Loading",
  };
  return film ? (
    <ChatMarkdownFilm {...file} />
  ) : (
    <ChatMarkdownWorkspaceImage {...file} path={path} />
  );
});

/** A file a text shows: its address once read; with none and no read on, it could not be. */
interface MarkdownWorkspaceFile {
  readonly alt: string;
  readonly source: string;
  readonly url: string | undefined;
  readonly reading: boolean;
}

/** Locally authored pictures demand their bytes through the account image projection. */
function ChatMarkdownWorkspaceImage(props: MarkdownWorkspaceFile & { readonly path: string }) {
  const { reading, url } = props;
  const told = toldOfPicture(use(MarkdownPictureSizesContext), props);
  // The address whose picture could not be shown: its room says so (`AssetImage`). Its size is
  // asked for then too: a Mate that tells it later has the picture again, so it is drawn anew.
  const [unshown, setUnshown] = useState<string>();
  const size = useMateImageSize(told === undefined || unshown !== undefined ? url : undefined);
  const [sizeKind, setSizeKind] = useState(size.kind);
  if (sizeKind !== size.kind) {
    setSizeKind(size.kind);
    if (sizeKind === "reading" && size.kind === "known") setUnshown(undefined);
  }
  const room = useImageRoom(
    // Two answers may draw two pictures of one path, each at its own shape.
    told?.asset ?? props.path,
    true,
    undefined,
    told?.width !== undefined && told.height !== undefined
      ? { width: told.width, height: told.height }
      : size.kind === "known"
        ? size
        : undefined,
  );
  // Drawn before its Mate has told its size, it would take its shape under the reader once shown:
  // the conversation is placed out of sight until it has (`useTimelineRowReading`). A row drawn
  // far from the view reads its size too, so it holds the conversation only for that read.
  const placeRef = useRef<HTMLElement>(null);
  const [place] = useState(() => () => placeRef.current);
  useTimelineRowReading(
    told === undefined &&
      unshown === undefined &&
      room.width === undefined &&
      (size.kind === "reading" || reading),
    place,
  );
  // A room drawn while its picture was read stays when the read fails, the words that say so in
  // it. Taken down to the words' line after the conversation had shown, two rooms took 236 px
  // off their row, and the list, sizing its rows anew for it, stood the rows under a page
  // 2,786 px lower and glided back for 1.9 s. A read already failed when first drawn holds none.
  const [roomDrawn, setRoomDrawn] = useState(false);
  if (reading && !roomDrawn) setRoomDrawn(true);
  if (url === undefined && !reading && !roomDrawn)
    return <ChatMarkdownImageFallback alt={props.alt} />;
  if (url === undefined || unshown === url) {
    // Reserve the size already observed for this conversation occurrence.
    return (
      <PictureRoom alt={props.alt} placeRef={placeRef} reading={reading} room={room}>
        {reading ? null : (
          <ChatMarkdownImageFallback
            alt={props.alt}
            {...(url !== undefined && openableAddress(url) !== undefined ? { href: url } : {})}
          />
        )}
      </PictureRoom>
    );
  }
  return (
    <OpenableMarkdownImage
      alt={props.alt}
      placeRef={placeRef}
      source={props.source}
      block
      roomed={room.openerRoomed}
    >
      <AssetImage
        src={url}
        alt={props.alt}
        data-markdown-src={props.source}
        loading="lazy"
        decoding="async"
        draggable={false}
        className={cn(CHAT_MARKDOWN_WORKSPACE_IMAGE_CLASS_NAME, room.className)}
        // From an address of its own its frame holds the room too: without it a picture coming into
        // view went 181, 24 and 278 px tall before its own height.
        reserved
        data-markdown-image
        height={room.height}
        onError={() => setUnshown(url)}
        onUnavailable={() => setUnshown(url)}
        onLoad={room.onLoad}
        style={room.style}
        width={room.width}
      />
    </OpenableMarkdownImage>
  );
}

/**
 * A film a text shows as it shows a picture (`![The walk](/tmp/walk.mp4)`): it plays in its place,
 * read as it plays. Its room is a picture's, 16:9 across the text, before its bytes, while they
 * come and when they never do, so nothing under it moves.
 */
function ChatMarkdownFilm({ alt, source, url, reading }: MarkdownWorkspaceFile) {
  // The address whose film the browser could not play.
  const [unplayed, setUnplayed] = useState<string>();
  const label = alt || "The film";
  return (
    <span
      {...(reading ? { role: "status", "aria-busy": true, "aria-label": label } : {})}
      className="my-1 flex aspect-video w-full max-w-[30rem] items-center justify-center overflow-hidden rounded-control border border-border/40"
      data-markdown-copy={markdownImage(alt, source)}
    >
      {url !== undefined && unplayed !== url ? (
        <video
          aria-label={label}
          className="size-full object-contain"
          controls
          onError={() => setUnplayed(url)}
          playsInline
          preload="metadata"
          src={url}
        />
      ) : reading ? null : (
        <Text className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1" variant="note">
          <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
          {alt.length > 0 ? `Film couldn't load · ${alt}` : "Film couldn't load"}
        </Text>
      )}
    </span>
  );
}

/** A picture from an address of its own, holding its room as a workspace picture does. */
function DirectMarkdownImage({
  uri,
  alt,
  source,
  className,
  ...props
}: Omit<React.ComponentProps<"img">, "src" | "alt"> & {
  readonly uri: string;
  readonly alt: string;
  readonly source: string;
}) {
  // A picture from an address of its own is as often a badge as a
  // screenshot. Mate assets reserve a box; external badges keep their own size.
  const mateAsset = uri.includes("/api/assets/");
  const width = Number(props.width);
  const height = Number(props.height);
  const room = useImageRoom(
    uri,
    mateAsset,
    width > 0 && height > 0 ? { width, height } : undefined,
  );
  // The address whose picture could not be shown: it says so, in the room it held.
  const [unshown, setUnshown] = useState<string>();
  if (unshown === uri) {
    // A badge often stands inside a link of its own: it offers no second one in it.
    return mateAsset ? (
      <PictureRoom alt={alt} reading={false} room={room}>
        <ChatMarkdownImageFallback
          alt={alt}
          {...(openableAddress(uri) === undefined ? {} : { href: uri })}
        />
      </PictureRoom>
    ) : (
      <ChatMarkdownImageFallback alt={alt} />
    );
  }
  return (
    <OpenableMarkdownImage alt={alt} source={source} block={mateAsset} roomed={room.openerRoomed}>
      <AssetImage
        {...props}
        src={uri}
        alt={alt}
        data-markdown-src={source}
        loading="lazy"
        decoding="async"
        // A Mate's own picture stands as its workspace pictures do, its room the same box
        // (`PictureRoom`), held while its bytes come: its frame never shrinks to the bytes it has
        // not got (a room 181 px tall stood 10 px for the frame its address was set).
        className={cn(
          className,
          mateAsset
            ? CHAT_MARKDOWN_WORKSPACE_IMAGE_CLASS_NAME
            : CHAT_MARKDOWN_IMAGE_SIZE_CLASS_NAME,
          room.className,
        )}
        reserved={mateAsset}
        data-markdown-image
        height={room.height ?? props.height}
        onError={() => setUnshown(uri)}
        onUnavailable={() => setUnshown(uri)}
        onLoad={room.onLoad}
        style={room.style ?? props.style}
        width={room.width ?? props.width}
      />
    </OpenableMarkdownImage>
  );
}

/**
 * Pictures from another site the person asked to see, by address, for as long as the page is open:
 * a message scrolled away and back keeps the one they asked for.
 */
const shownRemotePictures = new Set<string>();

/**
 * A picture on another site: nothing is asked of that site until the person asks for it, since
 * the request alone would tell it who reads the text and when. Then it is drawn as any picture from
 * an address, sending no referrer.
 */
function RemoteMarkdownImage({
  host,
  ...picture
}: React.ComponentProps<typeof DirectMarkdownImage> & { readonly host: string }) {
  const [shown, setShown] = useState(() => shownRemotePictures.has(picture.uri));
  if (shown) return <DirectMarkdownImage {...picture} referrerPolicy="no-referrer" />;
  return (
    <PictureFrame className="my-1 inline-flex max-w-full" size="control">
      <Text className="inline-flex min-w-0 items-start gap-1.5 px-2 py-1" variant="note">
        <ImageIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span className="min-w-0">
          {`Picture from ${host} not loaded, so that site doesn't learn who's reading. `}
          <InlineButton
            aria-label={picture.alt.length > 0 ? `Show ${picture.alt}` : "Show the picture"}
            onClick={(event) => {
              // A badge often stands inside a link: showing it does not follow the link.
              event.preventDefault();
              event.stopPropagation();
              shownRemotePictures.add(picture.uri);
              setShown(true);
            }}
          >
            Show
          </InlineButton>
        </span>
      </Text>
    </PictureFrame>
  );
}

function plainHastText(node: unknown): string | null {
  if (!node || typeof node !== "object" || !("children" in node) || !Array.isArray(node.children)) {
    return null;
  }
  const parts = node.children.map((child) => {
    if (
      child &&
      typeof child === "object" &&
      "type" in child &&
      child.type === "text" &&
      "value" in child &&
      typeof child.value === "string"
    ) {
      return child.value;
    }
    return null;
  });
  return parts.every((part) => part !== null) ? parts.join("") : null;
}

/**
 * Whether the link carries any words of its own. An anchor that is only an image — a badge, a
 * "Fix in Cursor" button — already shows its identity, and a favicon bolted on in front of it
 * is a stray logo rather than a hint.
 */
function hastHasText(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  if (
    "type" in node &&
    node.type === "text" &&
    "value" in node &&
    typeof node.value === "string" &&
    node.value.trim().length > 0
  ) {
    return true;
  }
  return "children" in node && Array.isArray(node.children) && node.children.some(hastHasText);
}

const SANITIZED_FRAGMENT_PREFIX = "user-content-";

function decodeMarkdownFragmentId(href: string): string {
  const encodedId = href.slice(1);
  try {
    return decodeURIComponent(encodedId);
  } catch {
    return encodedId;
  }
}

function normalizeSanitizedFragmentId(id: string): string {
  let normalizedId = id;
  while (normalizedId.startsWith(SANITIZED_FRAGMENT_PREFIX)) {
    normalizedId = normalizedId.slice(SANITIZED_FRAGMENT_PREFIX.length);
  }
  return normalizedId;
}

function findMarkdownFragmentTarget(anchor: HTMLAnchorElement, href: string): HTMLElement | null {
  const decodedId = decodeMarkdownFragmentId(href);
  const normalizedId = normalizeSanitizedFragmentId(decodedId);
  const matchesFragment = (element: HTMLElement) =>
    element.id === decodedId || normalizeSanitizedFragmentId(element.id) === normalizedId;
  const markdownRoot = anchor.closest<HTMLElement>(".chat-markdown");
  if (markdownRoot) {
    const localTargets = Array.from(markdownRoot.querySelectorAll<HTMLElement>("[id]"));
    const localTarget = localTargets.find(matchesFragment);
    if (localTarget) return localTarget;
  }

  return (
    document.getElementById(decodedId) ??
    Array.from(document.querySelectorAll<HTMLElement>("[id]")).find(matchesFragment) ??
    null
  );
}

function handleMarkdownFragmentClick(event: ReactMouseEvent<HTMLAnchorElement>, href: string) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  const target = findMarkdownFragmentTarget(event.currentTarget, href);
  if (!target) return;

  event.preventDefault();
  const nextUrl = new URL(window.location.href);
  nextUrl.hash = href.slice(1);
  window.history.pushState(window.history.state, "", nextUrl);
  target.scrollIntoView({ block: "nearest" });
}

/**
 * The favicon holds on to the link's first letter, so it never ends a line
 * alone. The rest wraps as text does: at word boundaries, and inside a token
 * only when the token cannot fit a line (the stylesheet's `anywhere` on links).
 */
function MarkdownExternalLinkContent({
  host,
  service,
  newTab = false,
  children,
}: {
  host: string;
  service: boolean;
  newTab?: boolean;
  children: ReactNode;
}) {
  const [firstChild, ...rest] = Children.toArray(children);

  if (typeof firstChild === "string" && firstChild.length > 0) {
    const [firstLetter = ""] = firstChild;
    return (
      <>
        <span className="whitespace-nowrap">
          <MarkdownLinkFavicon host={host} service={service} newTab={newTab} />
          {firstLetter}
        </span>
        {firstChild.slice(firstLetter.length)}
        {rest}
      </>
    );
  }

  return (
    <>
      <span className="whitespace-nowrap">
        <MarkdownLinkFavicon host={host} service={service} newTab={newTab} />
        {firstChild}
      </span>
      {rest}
    </>
  );
}

const MarkdownFileLink = memo(function MarkdownFileLink({
  href,
  targetPath,
  iconPath,
  displayPath,
  workspaceRelativePath,
  filesPath,
  line,
  label,
  copyMarkdown,
  theme,
  threadRef,
  onOpen,
  onOpenInPanel,
  openInEditorMenuLabel,
  onReveal,
  revealLabel,
  className,
}: MarkdownFileLinkProps) {
  const openElsewhere = use(MarkdownFileContext);
  const opensFile = usePanelDraws({ kind: "file" });
  const handleOpenInEditor = useCallback(() => {
    if (!onOpen) {
      return;
    }
    void (async () => {
      try {
        const result = await onOpen(targetPath);
        if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
          return;
        }
        reportMarkdownActionFailure(
          { operation: "open-file-in-editor", target: targetPath },
          result.cause,
        );
        const error = squashAtomCommandFailure(result);
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Unable to open file",
            description: failureWords(error, "An error occurred."),
          }),
        );
      } catch (cause) {
        reportMarkdownActionFailure(
          { operation: "open-file-in-editor", target: targetPath },
          cause,
        );
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Unable to open file",
            description: failureWords(cause, "An error occurred."),
          }),
        );
      }
    })();
  }, [onOpen, targetPath]);

  const handleOpenInFilePreview = useCallback(() => {
    if (!threadRef || !filesPath) {
      handleOpenInEditor();
      return;
    }
    onOpenInPanel(filesPath, line);
  }, [filesPath, handleOpenInEditor, line, onOpenInPanel, threadRef]);

  const handleRevealInFileManager = useCallback(() => {
    if (!onReveal) {
      return;
    }
    void (async () => {
      try {
        const result = await onReveal();
        if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
          return;
        }
        reportMarkdownActionFailure(
          { operation: "reveal-file-in-file-manager", target: targetPath },
          result.cause,
        );
        const error = squashAtomCommandFailure(result);
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Unable to reveal file",
            description: failureWords(error, "An error occurred."),
          }),
        );
      } catch (cause) {
        reportMarkdownActionFailure(
          { operation: "reveal-file-in-file-manager", target: targetPath },
          cause,
        );
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Unable to reveal file",
            description: failureWords(cause, "An error occurred."),
          }),
        );
      }
    })();
  }, [onReveal, targetPath]);

  const handleCopy = useCallback(
    (value: string, title: string) => {
      void writeTextToClipboard(value, title.toLowerCase()).then(
        () => {
          noticeDoor.add({
            type: "success",
            title: `${title} copied`,
            description: value,
          });
        },
        (error) => {
          reportMarkdownActionFailure(
            { operation: "copy-file-path", target: targetPath, copyTarget: title },
            error,
          );
          noticeDoor.add(
            noticeDoor.stacked({
              type: "error",
              title: `Failed to copy ${title.toLowerCase()}`,
              description: failureWords(error, "An error occurred."),
            }),
          );
        },
      );
    },
    [targetPath],
  );

  const showFileContextMenu = useCallback(
    async (position: { x: number; y: number }) => {
      const api = readLocalApi();
      if (!api) return;

      try {
        const clicked = await api.contextMenu.show(
          [
            ...(onOpen ? ([{ id: "open", label: openInEditorMenuLabel }] as const) : []),
            ...(onReveal && revealLabel ? ([{ id: "reveal", label: revealLabel }] as const) : []),
            { id: "copy-relative", label: "Copy relative path" },
            { id: "copy-full", label: "Copy full path" },
          ] as const,
          position,
        );

        if (clicked === "open") {
          handleOpenInEditor();
          return;
        }
        if (clicked === "reveal") {
          handleRevealInFileManager();
          return;
        }
        if (clicked === "copy-relative") {
          handleCopy(displayPath, "Relative path");
          return;
        }
        if (clicked === "copy-full") {
          handleCopy(targetPath, "Full path");
        }
      } catch (cause) {
        reportMarkdownActionFailure(
          { operation: "show-file-context-menu", target: targetPath },
          cause,
        );
      }
    },
    [
      displayPath,
      handleCopy,
      handleOpenInEditor,
      handleRevealInFileManager,
      onOpen,
      onReveal,
      openInEditorMenuLabel,
      revealLabel,
      targetPath,
    ],
  );

  const handleContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const position =
        event.clientX === 0 && event.clientY === 0
          ? (() => {
              const bounds = event.currentTarget.getBoundingClientRect();
              return { x: bounds.left, y: bounds.bottom };
            })()
          : { x: event.clientX, y: event.clientY };
      void showFileContextMenu(position);
    },
    [showFileContextMenu],
  );

  const canOpenInEditor = onOpen !== undefined;
  const canOpenInPanel = threadRef !== undefined && Boolean(filesPath);
  if (openElsewhere !== null && threadRef === undefined && workspaceRelativePath) {
    return openElsewhere({
      path: workspaceRelativePath,
      line,
      chip: <FileTagChipContent path={iconPath} label={label} theme={theme} selectable />,
      className: cn(CHAT_FILE_TAG_CHIP_CLASS_NAME, MARKDOWN_FILE_LINK_CLASS_NAME, className),
      copyMarkdown,
    });
  }
  const hasPrimaryAction = hasMarkdownFilePrimaryAction({
    canOpenInEditor,
    canOpenInPanel,
  });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          !opensFile ? (
            <span
              className={cn(
                CHAT_FILE_TAG_CHIP_CLASS_NAME,
                MARKDOWN_FILE_CHIP_CLASS_NAME,
                className,
              )}
              data-markdown-copy={copyMarkdown}
            >
              <FileTagChipContent path={iconPath} label={label} theme={theme} selectable />
            </span>
          ) : hasPrimaryAction ? (
            <a
              href={href}
              className={cn(
                CHAT_FILE_TAG_CHIP_CLASS_NAME,
                MARKDOWN_FILE_LINK_CLASS_NAME,
                className,
              )}
              data-markdown-copy={copyMarkdown}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (onOpen && shouldOpenMarkdownFileLinkInEditor(event)) {
                  handleOpenInEditor();
                  return;
                }
                handleOpenInFilePreview();
              }}
              onContextMenu={handleContextMenu}
            >
              <FileTagChipContent path={iconPath} label={label} theme={theme} selectable />
            </a>
          ) : (
            <button
              type="button"
              aria-label={`File options for ${label}`}
              aria-haspopup="menu"
              className={cn(
                CHAT_FILE_TAG_CHIP_CLASS_NAME,
                MARKDOWN_FILE_LINK_CLASS_NAME,
                "select-text",
                className,
              )}
              data-markdown-copy={copyMarkdown}
              onClick={handleContextMenu}
              onContextMenu={handleContextMenu}
            >
              <FileTagChipContent path={iconPath} label={label} theme={theme} selectable />
            </button>
          )
        }
      />
      <TooltipPopup side="top" variant="code">
        {/* The full path: the chip already shows the shortened form, and a link
            to the workspace root collapses to a bare label that repeats it. */}
        <div className="overflow-x-auto whitespace-nowrap scrollbar-thumb-border/78 scrollbar-track-transparent [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/78 [&::-webkit-scrollbar-track]:bg-transparent">
          {targetPath}
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}, areMarkdownFileLinkPropsEqual);

function areMarkdownFileLinkPropsEqual(
  previous: Readonly<MarkdownFileLinkProps>,
  next: Readonly<MarkdownFileLinkProps>,
): boolean {
  return (
    previous.href === next.href &&
    previous.targetPath === next.targetPath &&
    previous.iconPath === next.iconPath &&
    previous.displayPath === next.displayPath &&
    previous.workspaceRelativePath === next.workspaceRelativePath &&
    previous.filesPath === next.filesPath &&
    previous.line === next.line &&
    previous.label === next.label &&
    previous.copyMarkdown === next.copyMarkdown &&
    previous.theme === next.theme &&
    previous.threadRef === next.threadRef &&
    previous.onOpen === next.onOpen &&
    previous.onOpenInPanel === next.onOpenInPanel &&
    previous.openInEditorMenuLabel === next.openInEditorMenuLabel &&
    previous.onReveal === next.onReveal &&
    previous.revealLabel === next.revealLabel &&
    previous.className === next.className
  );
}

type ChatMarkdownStateProps = Omit<
  ChatMarkdownProps,
  "className" | "lineBreaks" | "parseRawHtml" | "variant" | "onOpenImage"
>;

function useChatMarkdownState({
  text,
  cwd,
  threadRef,
  environmentId: explicitEnvironmentId,
  onTaskListChange,
  isStreaming = false,
  skills = EMPTY_MARKDOWN_SKILLS,
  onRunShellCommand,
  headingLevelOffset = 0,
}: ChatMarkdownStateProps) {
  const { resolvedTheme } = useTheme();
  const searchProjectEntries = useAtomQueryRunner(projectEnvironment.searchEntries, {
    reportFailure: false,
  });
  const updateThreadMetadata = useMateCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const environmentId = threadRef?.environmentId ?? explicitEnvironmentId ?? null;
  const remoteOpen = useRemoteOpenResolution(environmentId);
  const canUseShellActions = canUseMarkdownFileShellActions(
    environmentId,
    remoteOpen.state.mode,
    remoteOpen.isResolved,
  );
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const ownOrigins = useOwnPictureOrigins(environmentId);
  const projects = useProjects();
  const availableEditors = serverConfig?.availableEditors;
  const [preferredEditor] = usePreferredEditor(availableEditors);
  const preferredEditorMenuLabel = openInEditorMenuLabel(preferredEditor);
  const openInPreferredEditor = useOpenInPreferredEditor(environmentId, availableEditors);
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, {
    reportFailure: false,
  });
  const revealInFileManagerLabel =
    environmentId !== null &&
    serverConfig?.shellRevealInFileManager === true &&
    serverConfig.availableEditors.includes("file-manager")
      ? serverConfig.shellRevealInFileManagerKind === undefined
        ? revealInFileExplorerLabelForOs(serverConfig.environment.platform.os)
        : revealInFileExplorerLabelForKind(serverConfig.shellRevealInFileManagerKind)
      : undefined;
  const revealFileInFileManager = useCallback(
    (filePath: string) => {
      if (environmentId === null) {
        return Promise.resolve(
          AsyncResult.failure<void, PreferredEditorEnvironmentRequiredError>(
            Cause.fail(new PreferredEditorEnvironmentRequiredError({ targetPath: filePath })),
          ),
        );
      }
      return openInEditor({
        environmentId,
        input: { cwd: filePath, editor: "file-manager", reveal: true },
      });
    },
    [environmentId, openInEditor],
  );
  const diffThemeName = resolveDiffThemeName(resolvedTheme);
  const markdownFileLinkMetaByHref = useMemo(() => {
    const metaByHref = new Map<
      string,
      NonNullable<ReturnType<typeof resolveMarkdownFileLinkMeta>>
    >();
    for (const href of extractMarkdownLinkHrefs(text)) {
      const normalizedHref = normalizeMarkdownLinkHrefKey(href);
      if (metaByHref.has(normalizedHref)) continue;
      const meta = resolveMarkdownFileLinkMeta(normalizedHref, cwd);
      if (meta) {
        metaByHref.set(normalizedHref, meta);
      }
    }
    return metaByHref;
  }, [cwd, text]);
  const inlineCodeFileLinkMetaByText = useMemo(() => {
    const metaByText = new Map<string, MarkdownFileLinkMeta>();
    for (const span of extractInlineCodeSpans(text)) {
      if (metaByText.has(span)) continue;
      const meta = resolveInlineCodeFileLinkMeta(span, cwd);
      if (meta) {
        metaByText.set(span, meta);
      }
    }
    return metaByText;
  }, [cwd, text]);
  const fileLinkParentSuffixByPath = useMemo(() => {
    const filePaths = [
      ...[...markdownFileLinkMetaByHref.values()].map((meta) => meta.filePath),
      ...[...inlineCodeFileLinkMetaByText.values()].map((meta) => meta.filePath),
    ];
    return buildFileLinkParentSuffixByPath(filePaths);
  }, [inlineCodeFileLinkMetaByText, markdownFileLinkMetaByHref]);
  // Re-emit highlighted content as markdown so copying out of the rendered
  // view keeps links, emphasis, lists, and code fences intact.
  const handleCopy = useCallback((event: ReactClipboardEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !event.clipboardData) return;
    const payload = chatMarkdownClipboardPayload(selection);
    if (!payload) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", payload.text);
    event.clipboardData.setData("text/html", payload.html);
  }, []);
  const openChangeRequestLink = useOpenChangeRequestLink();
  const resolveThreadPullRequest = useCallback(
    (href: string): ThreadLinkedPullRequest | null => {
      if (threadRef === undefined || readThreadShell(threadRef) === null) return null;
      const parsed = parseChangeRequestUrl(href);
      if (parsed === null) return null;
      const project = findProjectForChangeRequest(
        projects.filter((candidate) => candidate.environmentId === threadRef.environmentId),
        parsed,
      );
      if (project === undefined) return null;
      return {
        projectId: project.id,
        repository: project.repositoryIdentity?.displayName ?? parsed.repository,
        number: parsed.number,
        url: href,
      };
    },
    [projects, threadRef],
  );
  const updateThreadPullRequestLink = useCallback(
    async (href: string, linked: boolean) => {
      if (threadRef === undefined) return;
      const linkedPullRequest = linked ? resolveThreadPullRequest(href) : null;
      if (linked && linkedPullRequest === null) {
        throw new Error("The pull request is not available in this environment.");
      }
      if (!linked) {
        const currentPullRequest = readThreadShell(threadRef)?.linkedPullRequest;
        if (currentPullRequest == null || !matchesLinkedPullRequestUrl(currentPullRequest, href)) {
          return;
        }
      }
      const result = await updateThreadMetadata({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, linkedPullRequest },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        throw squashAtomCommandFailure(result);
      }
    },
    [resolveThreadPullRequest, threadRef, updateThreadMetadata],
  );
  const findWorkspaceBasenameMatch = useCallback(
    async (workspaceRelativePath: string) => {
      if (!cwd || environmentId === null || !needsWorkspaceBasenameLookup(workspaceRelativePath)) {
        return null;
      }
      const result = await searchProjectEntries({
        environmentId,
        input: {
          cwd,
          query: workspaceRelativePath,
          limit: WORKSPACE_BASENAME_LOOKUP_LIMIT,
          kind: "file",
        },
      });
      return result._tag === "Success"
        ? pickWorkspaceBasenameMatch(workspaceRelativePath, result.value.entries)
        : null;
    },
    [cwd, environmentId, searchProjectEntries],
  );
  // A bare filename resolves to the workspace root, which is rarely where the
  // file is, so ask the index before opening.
  const openFileInPanel = useCallback(
    (workspaceRelativePath: string, line: number | undefined) => {
      if (!threadRef) return;
      // Claimed on every open so a synchronous one supersedes a lookup already
      // in flight.
      const isLatestLookup = claimWorkspaceBasenameLookup();
      const openAt = (path: string) =>
        useRightPanelStore.getState().openFile(threadRef, path, line);
      if (!cwd || !needsWorkspaceBasenameLookup(workspaceRelativePath)) {
        openAt(workspaceRelativePath);
        return;
      }
      void (async () => {
        const match = await findWorkspaceBasenameMatch(workspaceRelativePath);
        if (!isLatestLookup()) return;
        openAt(match ?? workspaceRelativePath);
      })();
    },
    [cwd, findWorkspaceBasenameMatch, threadRef],
  );
  const revealMarkdownFileInFileManager = useCallback(
    async (fileLinkMeta: MarkdownFileLinkMeta) => {
      const workspaceRelativePath = fileLinkMeta.workspaceRelativePath;
      const match = workspaceRelativePath
        ? await findWorkspaceBasenameMatch(workspaceRelativePath)
        : null;
      const filePath = match && cwd ? resolvePathLinkTarget(match, cwd) : fileLinkMeta.filePath;
      return revealFileInFileManager(filePath);
    },
    [cwd, findWorkspaceBasenameMatch, revealFileInFileManager],
  );
  const fileLinkChip = useCallback(
    (fileLinkMeta: MarkdownFileLinkMeta, copyMarkdown: string, className?: string) => {
      const filesPath = linkedFilesPath(fileLinkMeta, cwd);
      const parentSuffix = fileLinkParentSuffixByPath.get(
        fileLinkMeta.filePath.replaceAll("\\", "/"),
      );
      const labelParts = [fileLinkMeta.basename];
      if (typeof parentSuffix === "string" && parentSuffix.length > 0) {
        labelParts.push(parentSuffix);
      }
      if (fileLinkMeta.line) {
        labelParts.push(
          `L${fileLinkMeta.line}${fileLinkMeta.column ? `:C${fileLinkMeta.column}` : ""}`,
        );
      }

      const link = (
        <MarkdownFileLink
          href={fileLinkMeta.targetPath}
          targetPath={fileLinkMeta.targetPath}
          iconPath={fileLinkMeta.filePath}
          displayPath={fileLinkMeta.displayPath}
          workspaceRelativePath={fileLinkMeta.workspaceRelativePath}
          filesPath={filesPath}
          line={fileLinkMeta.line}
          label={labelParts.join(" · ")}
          copyMarkdown={copyMarkdown}
          theme={resolvedTheme}
          threadRef={threadRef}
          {...(canUseShellActions ? { onOpen: openInPreferredEditor } : {})}
          onOpenInPanel={openFileInPanel}
          openInEditorMenuLabel={preferredEditorMenuLabel}
          onReveal={
            canUseShellActions && revealInFileManagerLabel !== undefined
              ? () => revealMarkdownFileInFileManager(fileLinkMeta)
              : undefined
          }
          revealLabel={revealInFileManagerLabel}
          className={className}
        />
      );
      return link;
    },
    [
      canUseShellActions,
      cwd,
      fileLinkParentSuffixByPath,
      openFileInPanel,
      openInPreferredEditor,
      preferredEditorMenuLabel,
      resolvedTheme,
      revealInFileManagerLabel,
      revealMarkdownFileInFileManager,
      threadRef,
    ],
  );

  const componentState = useMemo(
    () => ({
      cwd,
      diffThemeName,
      fileLinkChip,
      headingLevelOffset,
      inlineCodeFileLinkMetaByText,
      isStreaming,
      markdownFileLinkMetaByHref,
      onRunShellCommand,
      onTaskListChange,
      openChangeRequestLink,
      ownOrigins,
      resolveThreadPullRequest,
      resolvedTheme,
      skills,
      text,
      threadRef,
      updateThreadPullRequestLink,
    }),
    [
      cwd,
      diffThemeName,
      fileLinkChip,
      headingLevelOffset,
      inlineCodeFileLinkMetaByText,
      isStreaming,
      markdownFileLinkMetaByHref,
      onRunShellCommand,
      onTaskListChange,
      openChangeRequestLink,
      ownOrigins,
      resolveThreadPullRequest,
      resolvedTheme,
      skills,
      text,
      threadRef,
      updateThreadPullRequestLink,
    ],
  );
  return { componentState, handleCopy };
}

/** The words a chip at `offset` of the source follows in its line, as a person reads them. */
function wordsBefore(text: string, offset: number | undefined): string {
  if (offset === undefined) return "";
  const line =
    text
      .slice(Math.max(0, offset - 120), offset)
      .split("\n")
      .at(-1) ?? "";
  return line.replace(/[*_`[\]]/gu, "");
}

/** Who wrote the markdown: a person's message draws a Mate's fences as the code they are. */
const ChatMarkdownVariantContext = React.createContext<ChatMarkdownVariant>("log");
const ChatMarkdownChangeNumbersContext = React.createContext(false);

const ChatMarkdownRendererContext = React.createContext<
  ReturnType<typeof useChatMarkdownState>["componentState"]
>(null!);

// Screen readers take a heading's level from its tag, which would let a `#` in a
// message outrank the heading placed above it. Override only the exposed level:
// the tag keeps driving the stylesheet and copy-as-markdown. `data-md-heading` is what the
// stylesheet's "block after a heading" rule keys on (index.css, "Why no rule in this sheet…").
function markdownHeadingRenderer(level: 1 | 2 | 3 | 4 | 5 | 6) {
  const Tag = `h${level}` as const;
  return function MarkdownHeading({
    node: _node,
    children,
    ...props
  }: ComponentProps<typeof Tag> & ReactMarkdownExtraProps) {
    const { headingLevelOffset } = use(ChatMarkdownRendererContext);
    const linkChangeNumbers = use(ChatMarkdownChangeNumbersContext);
    return (
      <Tag
        {...props}
        data-md-heading=""
        aria-level={headingLevelOffset > 0 ? Math.min(level + headingLevelOffset, 6) : undefined}
      >
        {renderBareChangeNumbers(children, linkChangeNumbers)}
      </Tag>
    );
  };
}

function markdownTableCellRenderer(Tag: "th" | "td") {
  return function MarkdownTableCell({
    node: _node,
    children,
    ...props
  }: ComponentProps<typeof Tag> & ReactMarkdownExtraProps) {
    const linkChangeNumbers = use(ChatMarkdownChangeNumbersContext);
    return <Tag {...props}>{renderBareChangeNumbers(children, linkChangeNumbers)}</Tag>;
  };
}

// Keep component types stable when streaming changes the message state.
const CHAT_MARKDOWN_COMPONENTS = {
  h1: markdownHeadingRenderer(1),
  h2: markdownHeadingRenderer(2),
  h3: markdownHeadingRenderer(3),
  h4: markdownHeadingRenderer(4),
  h5: markdownHeadingRenderer(5),
  h6: markdownHeadingRenderer(6),
  p: function MarkdownParagraph({ node, children, ...props }) {
    const { skills } = use(ChatMarkdownRendererContext);
    const linkChangeNumbers = use(ChatMarkdownChangeNumbersContext);
    // Pictures written one after another stand side by side, wrapping where they do not fit.
    if (isPictureRow(node))
      return (
        <MarkdownPictureRowContext value>
          <p {...props} className={cn(props.className, "flex flex-wrap items-start gap-2")}>
            {children}
          </p>
        </MarkdownPictureRowContext>
      );
    return (
      <p {...props}>
        {renderSkillInlineMarkdownChildren(
          renderBareChangeNumbers(foldSaid(children), linkChangeNumbers, skills),
          skills,
        )}
      </p>
    );
  },
  blockquote: function MarkdownBlockquote({ node: _node, children, ...props }) {
    const kind = String((props as Record<string, unknown>)["data-alert"] ?? "");
    // GitHub's five alert kinds, drawn as callouts: the word run into the first line
    // says the urgency, the tone says it again. The word is the one every plain
    // reading of a message keeps (`quoteWords`); the tones are the product's status
    // grammar and live in the stylesheet (`.chat-markdown-callout[data-alert]`).
    const label = GITHUB_ALERT_WORDS.get(kind);
    if (label === undefined) {
      return <blockquote {...props}>{children}</blockquote>;
    }
    // Still a quote underneath, so copying it out gives back `> [!KIND]` and
    // its lines: the label copies as the marker it replaced.
    return (
      <blockquote {...props} role="note" className="chat-markdown-callout">
        <p
          className="chat-markdown-callout-label"
          data-markdown-copy={`[!${kind.toUpperCase()}]\n`}
        >
          {label}
        </p>
        {children}
      </blockquote>
    );
  },
  ol: function MarkdownOrderedList({ node, start, style, ...props }) {
    const itemValues =
      node?.children?.flatMap((child) =>
        child.type === "element" && child.tagName === "li" ? [child.properties.value] : [],
      ) ?? [];
    const gutterStyle = orderedListGutterStyle(itemValues, start);
    return (
      <ol {...props} start={start} style={gutterStyle ? { ...style, ...gutterStyle } : style} />
    );
  },
  li: function MarkdownListItem({ node, children, ...props }) {
    const { text, skills } = use(ChatMarkdownRendererContext);
    const linkChangeNumbers = use(ChatMarkdownChangeNumbersContext);
    const listItemStart = node?.position?.start.offset;
    const markerOffset =
      typeof listItemStart === "number" ? findTaskListMarkerOffset(text, listItemStart) : null;
    return (
      // `data-md-li` is what the stylesheet's "item after an item" rules key on (index.css).
      <li {...props} data-md-li="" data-task-marker-offset={markerOffset ?? undefined}>
        {renderSkillInlineMarkdownChildren(
          renderBareChangeNumbers(foldSaid(children), linkChangeNumbers, skills),
          skills,
        )}
      </li>
    );
  },
  // The sanitizer lets an input through only as a checkbox (`defaultSchema`): a task item's own,
  // or one written as HTML.
  input: function MarkdownTaskBox({ node, checked }) {
    const { onTaskListChange } = use(ChatMarkdownRendererContext);
    // `data-task` is the step's state wherever it is drawn: the copy reads it back as `[x]`.
    const task = checked ? "done" : "open";
    // A list the person may tick keeps its checkboxes; one the Mate wrote is its steps, drawn as
    // marks (index.css), never as boxes that look pressable and are not; so is a checkbox written
    // as HTML (`ticksTask`).
    if (!onTaskListChange || !ticksTask(node)) {
      return <span aria-label={checked ? "Done" : "To do"} data-task={task} role="img" />;
    }
    return (
      <Checkbox
        aria-label="Toggle task"
        checked={checked === true}
        data-task={task}
        onCheckedChange={(next, details) => {
          const target = details.event.target;
          const item = target instanceof Element ? target.closest("li") : null;
          const markerOffset = Number(item?.dataset.taskMarkerOffset);
          if (!Number.isSafeInteger(markerOffset)) return;
          onTaskListChange({ markerOffset, checked: next });
        }}
      />
    );
  },
  a: function MarkdownAnchor({ node, href, children, title: _title, ...props }) {
    const {
      cwd,
      markdownFileLinkMetaByHref,
      threadRef,
      openChangeRequestLink,
      resolveThreadPullRequest,
      updateThreadPullRequestLink,
      fileLinkChip,
      text,
    } = use(ChatMarkdownRendererContext);
    // A Mate's answer in its conversation: a change link there opens the change's sheet.
    const inAnswer = use(ChatMarkdownChangeNumbersContext);
    const {
      destination,
      href: resolvedHref,
      addressLink,
    } = useLinkDestination(href, {
      appAddressesOnly: true,
    });
    const normalizedHref = href ? normalizeMarkdownLinkHrefKey(href) : "";
    const fileLinkMeta = normalizedHref
      ? (markdownFileLinkMetaByHref.get(normalizedHref) ??
        resolveMarkdownFileLinkMeta(normalizedHref, cwd))
      : null;
    // A link to the conversation's own Draft is its change's token, never the Draft's host; a
    // copy keeps the address as written. Where the message names that Draft already, the link
    // keeps its own words: the Draft is said once.
    if (
      addressLink?.change !== undefined &&
      !namesChangeElsewhere(text, addressLink.change.number, plainHastText(node) ?? "")
    ) {
      const { change: drafted } = addressLink;
      return (
        <ChangeToken appId={drafted.groupId} data-markdown-copy={href} number={drafted.number} />
      );
    }
    if (!fileLinkMeta) {
      const faviconHost = resolveExternalWebLinkHost(resolvedHref);
      const isSameDocumentLink = href?.startsWith("#") ?? false;
      const onClick = props.onClick;
      const plainText = plainHastText(node);
      // A pasted address shows where it goes; its href, tooltip and copy keep all of it.
      const bareUrl = href && plainText !== null ? bareUrlLabel(plainText, href) : null;
      const link = (
        <ServiceBrowserLink
          {...props}
          appAddressesOnly
          data-markdown-copy={bareUrl === null ? undefined : resolvedHref}
          href={href}
          // In a sentence the link's leading mark says where it goes; a mark
          // after its words would sit between them and the full stop.
          indicator="words"
          target={isSameDocumentLink ? undefined : "_blank"}
          rel={isSameDocumentLink ? undefined : "noopener noreferrer"}
          onClick={(event) => {
            onClick?.(event);
            if (isSameDocumentLink && href) {
              handleMarkdownFragmentClick(event, href);
              return;
            }
            // Modified clicks and links outside a conversation retain external opening.
            if (href) openChangeRequestLink(event, href);
          }}
          onContextMenu={(event) => {
            if (!resolvedHref || !faviconHost) return;
            event.preventDefault();
            event.stopPropagation();
            const api = readLocalApi();
            if (!api) return;
            const pullRequest = resolveThreadPullRequest(resolvedHref);
            const currentPullRequest =
              threadRef === undefined ? null : readThreadShell(threadRef)?.linkedPullRequest;
            const threadLinkAction =
              currentPullRequest != null &&
              matchesLinkedPullRequestUrl(currentPullRequest, resolvedHref)
                ? "unlink-from-thread"
                : pullRequest === null
                  ? undefined
                  : "link-to-thread";
            void showExternalLinkContextMenu({
              href: resolvedHref,
              threadLinkAction,
              position: { x: event.clientX, y: event.clientY },
              showContextMenu: (items, position) => api.contextMenu.show(items, position),
              openExternal: (target) => api.shell.openExternal(target),
              copyLink: (target) => writeTextToClipboard(target, "link"),
              updateThreadLink: updateThreadPullRequestLink,
              reportFailure: (operation, cause) => {
                reportMarkdownActionFailure({ operation, target: resolvedHref }, cause);
                if (
                  operation === "link-pull-request-to-thread" ||
                  operation === "unlink-pull-request-from-thread"
                ) {
                  noticeDoor.add(
                    noticeDoor.stacked({
                      type: "error",
                      title:
                        operation === "link-pull-request-to-thread"
                          ? "Unable to link pull request"
                          : "Unable to unlink pull request",
                      description: failureWords(cause, "The request failed."),
                    }),
                  );
                }
              },
            });
          }}
        >
          {faviconHost && hastHasText(node) ? (
            <MarkdownExternalLinkContent
              host={faviconHost}
              service={destination === "preview"}
              newTab={addressLink?.kind === "new-tab"}
            >
              {bareUrl ?? plainText ?? children}
            </MarkdownExternalLinkContent>
          ) : (
            children
          )}
        </ServiceBrowserLink>
      );
      // The chips wrap whichever link this would have been: each renders that
      // link back unchanged for every address it cannot claim.
      return (
        <ExpressDesignLinkChip href={href} words={bareUrl === null ? children : undefined}>
          <ZeropsChangeLinkChip
            href={href}
            inAnswer={inAnswer}
            words={bareUrl === null ? children : undefined}
          >
            {!faviconHost || !resolvedHref ? (
              link
            ) : (
              <Tooltip>
                <TooltipTrigger render={link} />
                <TooltipPopup side="top">{resolvedHref}</TooltipPopup>
              </Tooltip>
            )}
          </ZeropsChangeLinkChip>
        </ExpressDesignLinkChip>
      );
    }

    // A label that only names the file is the chip's own; any other is the
    // agent's prose, kept beside the chip, and a copy keeps the link as written.
    const label = nodeToPlainText(children);
    const start = node?.position?.start.offset;
    const end = node?.position?.end.offset;
    const source = start !== undefined && end !== undefined ? text.slice(start, end) : "";
    const copyMarkdown =
      source.startsWith("[") && source.includes("](")
        ? source
        : `[${(label || fileLinkMeta.basename).replace(/[\\[\]]/g, "\\$&")}](${normalizedHref})`;
    const labelled = !isMarkdownFileLinkLabel(label, fileLinkMeta);
    // A file of the Mate's design is its screen's name with the design's sign, which the words
    // before it may say already.
    const chip = fileLinkChip(fileLinkMeta, copyMarkdown, props.className);
    return (
      <DesignFileLink
        line={fileLinkMeta.line}
        path={fileLinkMeta.filePath}
        {...(labelled
          ? { words: children }
          : { saidBefore: wordsBefore(text, start), unknown: null })}
      >
        {labelled ? (
          <span data-markdown-copy={copyMarkdown}>
            {children} {chip}
          </span>
        ) : (
          chip
        )}
      </DesignFileLink>
    );
  },
  code: function MarkdownCode({ node, children, className, ...props }) {
    const { cwd, fileLinkChip, inlineCodeFileLinkMetaByText, text } = use(
      ChatMarkdownRendererContext,
    );
    if (node?.properties?.dataInlineCode != null) {
      const codeText = nodeToPlainText(children);
      const fileLinkMeta =
        inlineCodeFileLinkMetaByText.get(codeText.trim()) ??
        resolveInlineCodeFileLinkMeta(codeText, cwd);
      if (fileLinkMeta) {
        return (
          <DesignFileLink
            line={fileLinkMeta.line}
            path={fileLinkMeta.filePath}
            saidBefore={wordsBefore(text, node.position?.start.offset)}
            unknown={null}
          >
            {fileLinkChip(fileLinkMeta, `\`${codeText}\``)}
          </DesignFileLink>
        );
      }
      return (
        <code {...props} className={className} onDoubleClick={selectInlineCode}>
          {children}
        </code>
      );
    }
    return (
      <code {...props} className={className}>
        {children}
      </code>
    );
  },
  img: function MarkdownImage({ node: _node, title: _title, src, alt, ...props }) {
    const { cwd, threadRef, ownOrigins } = use(ChatMarkdownRendererContext);
    const drawPicture = use(MarkdownPictureContext);
    const writer = use(WordsOfAnotherMateContext);
    const kept = use(MarkdownPictureSizesContext);
    const srcString = typeof src === "string" ? normalizeMarkdownLinkDestination(src) : "";
    const altText = alt ?? "";
    // One that came with the words is kept here, and drawn as this Mate's own are.
    if (
      writer !== null &&
      namesWritersOwnPicture(srcString) &&
      toldOfPicture(kept, { source: srcString, path: srcString })?.asset === undefined
    )
      return <PictureElsewhere alt={altText} writer={writer} />;
    const imageSource = classifyMarkdownImageSource(srcString, cwd, ownOrigins);
    if (imageSource._tag === "Remote" && drawPicture === null) {
      return (
        <RemoteMarkdownImage
          {...props}
          alt={altText}
          host={imageSource.host}
          source={srcString}
          uri={imageSource.uri}
        />
      );
    }
    // A host drawing pictures its own way decides about another site's itself (a change's
    // description links to it).
    if (imageSource._tag === "Direct" || imageSource._tag === "Remote") {
      return drawPicture === null ? (
        <DirectMarkdownImage {...props} alt={altText} source={srcString} uri={imageSource.uri} />
      ) : (
        drawPicture({
          uri: imageSource.uri,
          alt: altText,
          width: props.width,
          height: props.height,
        })
      );
    }
    if (imageSource._tag === "WorkspaceFile" && threadRef) {
      return (
        <ChatMarkdownWorkspaceMedia
          threadRef={threadRef}
          path={imageSource.path}
          alt={altText}
          source={srcString}
        />
      );
    }
    return <ChatMarkdownImageFallback alt={altText} />;
  },
  table: function MarkdownTableRenderer({ node: _node, ...props }) {
    return <MarkdownTable {...props} />;
  },
  th: markdownTableCellRenderer("th"),
  td: markdownTableCellRenderer("td"),
  details: function MarkdownDetailsRenderer({ node: _node, children, open: detailsOpen }) {
    return <MarkdownDetails open={detailsOpen}>{children}</MarkdownDetails>;
  },
  pre: function MarkdownPre({ node, children, ...props }) {
    const {
      diffThemeName,
      isStreaming,
      onRunShellCommand,
      onTaskListChange,
      resolvedTheme,
      text,
      threadRef,
    } = use(ChatMarkdownRendererContext);
    const variant = use(ChatMarkdownVariantContext);
    const codeBlock = extractCodeBlock(children);
    if (!codeBlock) {
      return <pre {...props}>{children}</pre>;
    }

    const language = extractFenceLanguage(codeBlock.className);
    const fenceTitle = extractFenceTitle(extractPreCodeMeta(node));
    const highlightedCode = (
      <RenderErrorBoundary fallback={<pre {...props}>{children}</pre>}>
        {/* Reserve the block's height but stay hidden until Shiki has colored
            it, so plain text never flashes before the highlighted version. */}
        <Suspense
          fallback={
            <pre {...props} className="invisible" aria-hidden>
              {children}
            </pre>
          }
        >
          <SuspenseShikiCodeBlock
            className={codeBlock.className}
            code={codeBlock.code}
            themeName={diffThemeName}
            isStreaming={isStreaming}
          />
        </Suspense>
      </RenderErrorBoundary>
    );
    // A card the Mate drew for the person: a crew, work for it, a schedule, a picture. A file that
    // shows one (its tasks are the reader's to tick) keeps the code it holds.
    if (
      isAgentCard(language) &&
      variant !== "person" &&
      threadRef !== undefined &&
      onTaskListChange === undefined
    ) {
      return isStreaming ? null : (
        <AgentCardFence code={codeBlock.code} kind={language} threadRef={threadRef} />
      );
    }
    if (language === "mermaid") {
      return (
        <MarkdownMermaidCodeBlock
          code={codeBlock.code}
          fenceTitle={fenceTitle}
          theme={resolvedTheme}
          isStreaming={isStreaming}
        >
          {highlightedCode}
        </MarkdownMermaidCodeBlock>
      );
    }
    return (
      <MarkdownCodeBlock
        code={codeBlock.code}
        language={language}
        fenceTitle={fenceTitle}
        theme={resolvedTheme}
        onRunShellCommand={
          onRunShellCommand && !isStreaming && isClosedCodeFence(node, text)
            ? onRunShellCommand
            : undefined
        }
        isStreaming={isStreaming}
      >
        {highlightedCode}
      </MarkdownCodeBlock>
    );
  },
} satisfies Components;

function markdownUrlTransform(href: string) {
  return rewriteMarkdownFileUriHref(href) ?? defaultUrlTransform(href);
}

const NO_REHYPE_PLUGINS: PluggableList = [];

// Shared lists, so every message with the same options shares a processor and its parse cache.
const CHAT_MARKDOWN_REMARK_PLUGIN_SETS = {
  plain: CHAT_MARKDOWN_REMARK_PLUGINS,
  breaks: CHAT_MARKDOWN_REMARK_PLUGINS_WITH_BREAKS,
  person: [...CHAT_MARKDOWN_REMARK_PLUGINS, remarkPersonAsterisks],
  personBreaks: [...CHAT_MARKDOWN_REMARK_PLUGINS_WITH_BREAKS, remarkPersonAsterisks],
} satisfies Record<string, PluggableList>;

const markdownRenderers = new WeakMap<
  PluggableList,
  WeakMap<PluggableList, ReturnType<typeof createMarkdownRenderer>>
>();

function sharedMarkdownRenderer(remarkPlugins: PluggableList, rehypePlugins: PluggableList) {
  let byRehype = markdownRenderers.get(remarkPlugins);
  if (!byRehype) markdownRenderers.set(remarkPlugins, (byRehype = new WeakMap()));
  let renderer = byRehype.get(rehypePlugins);
  if (!renderer) {
    renderer = createMarkdownRenderer({
      remarkPlugins,
      rehypePlugins,
      components: CHAT_MARKDOWN_COMPONENTS,
      urlTransform: markdownUrlTransform,
    });
    byRehype.set(rehypePlugins, renderer);
  }
  return renderer;
}

function ChatMarkdown({
  text: written,
  className,
  lineBreaks = false,
  parseRawHtml = true,
  variant = "log",
  linkChangeNumbers = false,
  onOpenImage,
  ...props
}: ChatMarkdownProps) {
  const text = props.isStreaming === true ? markdownWhileWritten(written) : written;
  const { componentState, handleCopy } = useChatMarkdownState({
    text,
    ...props,
  });
  const incrementalParsing = props.isStreaming === true && /(?:^|\n) {0,3}(?:`{3}|~{3})/.test(text);
  const sharedRemarkPlugins =
    CHAT_MARKDOWN_REMARK_PLUGIN_SETS[
      variant === "person"
        ? lineBreaks
          ? "personBreaks"
          : "person"
        : lineBreaks
          ? "breaks"
          : "plain"
    ];
  const rehypePlugins = parseRawHtml ? CHAT_MARKDOWN_REHYPE_PLUGINS : NO_REHYPE_PLUGINS;
  // The incremental parser keeps its cache across renders of this message, so it lives as long as
  // the stream does, and its output is never shared.
  const incrementalRemarkPlugins = useMemo(
    () => (incrementalParsing ? [...sharedRemarkPlugins, createIncrementalMarkdownPlugin()] : null),
    [incrementalParsing, sharedRemarkPlugins],
  );
  const sharedRenderer = sharedMarkdownRenderer(sharedRemarkPlugins, rehypePlugins);
  // The stream ending leaves the text as it was: its element stays, parsed once. Each chunk of an
  // incremental parse gets a processor of its own: unified sets a plugin up once per processor,
  // and the incremental plugin keeps a chunk's state in that setup, beside its cache.
  const rendered = useMemo(
    () =>
      incrementalRemarkPlugins
        ? createMarkdownRenderer({
            remarkPlugins: incrementalRemarkPlugins,
            rehypePlugins,
            components: CHAT_MARKDOWN_COMPONENTS,
            urlTransform: markdownUrlTransform,
          })(text)
        : sharedRenderer(text),
    [incrementalRemarkPlugins, rehypePlugins, sharedRenderer, text],
  );
  // A remount of a finished text (a thread switch, a row scrolled back into view) reuses its element
  // instead of parsing again; a text still streaming would only fill the cache with its prefixes.
  const cacheable = incrementalRemarkPlugins === null && props.isStreaming !== true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembering during render would tie the element to the streaming flag and parse the final text twice
  useEffect(() => {
    if (cacheable) sharedRenderer.remember(text, rendered);
  }, [cacheable, rendered, sharedRenderer, text]);

  // Its words streamed in while it stood here: they keep the lines they were read on.
  const [streamed, setStreamed] = useState(componentState.isStreaming);
  if (componentState.isStreaming && !streamed) setStreamed(true);

  // Unparsed HTML nodes render as text, as react-markdown's skipHtml={false} does: literal mode
  // depends on escaping the complete source token instead of dropping it from the message.
  return (
    <div
      className={cn(
        "chat-markdown w-full min-w-0",
        // The log's body is these utilities. An answer's is the stylesheet's
        // `[data-variant="answer"]` rule, which no utility can override.
        variant === "log" &&
          "text-body leading-relaxed text-foreground/[calc(80%+var(--appearance-contrast-boost)/5)]",
        className,
      )}
      data-variant={variant}
      // Gates the fade-in for blocks that arrive while the response streams.
      data-streaming={componentState.isStreaming ? "" : undefined}
      data-streamed={streamed ? "" : undefined}
      onCopy={handleCopy}
    >
      <ChatMarkdownRendererContext value={componentState}>
        <ChatMarkdownVariantContext value={variant}>
          <ChatMarkdownChangeNumbersContext value={variant === "answer" || linkChangeNumbers}>
            <MarkdownImageOpenerContext value={onOpenImage ?? null}>
              {rendered}
            </MarkdownImageOpenerContext>
          </ChatMarkdownChangeNumbersContext>
        </ChatMarkdownVariantContext>
      </ChatMarkdownRendererContext>
    </div>
  );
}

export default memo(ChatMarkdown);
