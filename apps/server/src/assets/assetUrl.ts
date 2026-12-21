import {
  type AssetCreateUrlInput,
  type AssetResource,
  AssetAttachmentNotFoundError,
  AssetImageAccessError,
  AssetWorkspaceAssetNotFoundError,
  AssetWorkspaceContextNotFoundError,
  AssetWorkspaceContextResolutionError,
} from "@t3tools/contracts";
import type { MateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { resolveAssetContext } from "../engineSessionDirectory.ts";
import type { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";
import { isWorkspaceImagePreviewPath } from "@t3tools/shared/filePreview";

import { issueAssetUrl } from "./AssetAccess.ts";
import { resolveImageAsset } from "./ImageAsset.ts";
import {
  parseThreadSegmentFromAttachmentId,
  PENDING_ATTACHMENT_THREAD_SEGMENT,
} from "../attachmentStore.ts";

interface CreateAssetUrlDeps {
  readonly projectionSnapshotQuery: ProjectionSnapshotQuery["Service"];
  /** Who asks: a person without the work door opens only what {@link readerMayOpen} allows. */
  readonly reach?: Effect.Effect<MateReach>;
}

/** An HTML source or link written raw in a record's Markdown (the chat draws raw HTML). */
const HTML_DESTINATION = /\b(?:src|href)\s*=\s*(?:"([^"\n]+)"|'([^'\n]+)')/gi;

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** Every string a stored record holds, at any depth. */
const stringsOf = (value: unknown, into: Array<string> = []): Array<string> => {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, into);
  else if (typeof value === "object" && value !== null)
    for (const entry of Object.values(value)) stringsOf(entry, into);
  return into;
};

interface MarkdownNode {
  readonly type: string;
  readonly url?: string;
  readonly value?: string;
  readonly children?: ReadonlyArray<MarkdownNode>;
}

const markdown = unified().use(remarkParse);

/**
 * Each destination a Markdown text names, parsed as the chat parses it (CommonMark, remark): a
 * picture's or link's, inline or by reference (its definition), and an HTML source or link in
 * raw HTML. A destination holding parentheses (`docs/plot(2).png`) is read whole.
 */
const markdownDestinations = (text: string, into: (raw: string) => void) => {
  const visit = (node: MarkdownNode) => {
    if (
      (node.type === "image" || node.type === "link" || node.type === "definition") &&
      typeof node.url === "string"
    )
      into(node.url);
    if (node.type === "html" && typeof node.value === "string")
      for (const match of node.value.matchAll(HTML_DESTINATION)) into(match[1] ?? match[2] ?? "");
    node.children?.forEach(visit);
  };
  visit(markdown.parse(text) as MarkdownNode);
};

/**
 * What a record's strings name as a file: each Markdown or HTML destination in its text, and a
 * whole string that is one path (a row's picture, `imagePath`), as the chat reads them (query
 * and fragment dropped, percent-escapes decoded, `file://` read as its path).
 */
export const recordDestinations = (texts: ReadonlyArray<string>): ReadonlyArray<string> => {
  const found = new Set<string>();
  const add = (raw: string | undefined) => {
    if (raw === undefined) return;
    let target = raw.trim().replace(/[?#].*$/, "");
    if (/^file:\/\//i.test(target)) target = target.replace(/^file:\/\/(?:localhost)?/i, "");
    target = safeDecode(target);
    if (target !== "") found.add(target);
  };
  for (const text of texts) {
    if (/[\]<]/.test(text)) markdownDestinations(text, add);
    if (!/\s/.test(text.trim())) add(text);
  }
  return [...found];
};

/**
 * What a person who only reads a conversation may open of its files: what its record shows
 * (Jan's re-audit L-1). A picture it stored (`mate-asset:`) is bound to its conversation by its
 * occurrence (`ImageAsset.ts`); any other path opens only when the conversation's record shows
 * it: a person's message or the Mate's note by any picture or link in its words, any other row
 * (a call, its result, an ask) only by a picture it holds, never by a file it read or wrote.
 * Absolute, or relative to the conversation's code folder as the chat joins it
 * (`packages/client-runtime/src/markdownImages.ts`, `conversationCodeFolder`). Neither the workspace's folder nor a copy
 * kept when a worker opened a file opens anything to a reader: the container's files are the
 * work door's (mate-hq spec/sign-in.md, "Read only").
 */
export const readerMayOpen = Effect.fnUntraced(function* (
  resource: Extract<AssetResource, { readonly _tag: "media-file" | "workspace-file" }>,
  context: {
    readonly workspaceRoot: string;
    /**
     * The folder the chat joins a relative picture to (`conversationCodeFolder`: a conversation's
     * sole lease's checkout, else its workspace); the workspace when absent.
     */
    readonly markdownRoot?: string;
    readonly recordTexts?: (
      needles: ReadonlyArray<string>,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly text: string; readonly words: boolean; readonly plain?: true }>
    >;
  },
) {
  if (/^mate-asset:[a-f0-9-]{36}(?::[a-z-]+)?$/.test(resource.path)) return true;
  if (context.recordTexts === undefined) return false;
  const path = yield* Path.Path;
  const root = path.resolve(context.workspaceRoot);
  const requested = path.resolve(root, resource.path);
  const markdownRoot = path.resolve(context.markdownRoot ?? context.workspaceRoot);
  const name = path.basename(requested);
  if (name === "" || requested === root) return false;
  const picture = isWorkspaceImagePreviewPath(name);
  const needles = [...new Set([name, encodeURIComponent(name), encodeURI(name)])];
  const shown = (yield* context.recordTexts(needles)).flatMap((record) => {
    if (!record.words && !picture) return [];
    if (record.plain) return [record.text];
    try {
      return stringsOf(JSON.parse(record.text));
    } catch {
      return [record.text];
    }
  });
  return recordDestinations(shown).some((target) => {
    if (target.startsWith("mate-asset:")) return false;
    if (path.isAbsolute(target)) return path.resolve(target) === requested;
    const relative = path.normalize(target);
    if (relative.startsWith("..")) return false;
    return path.resolve(markdownRoot, relative) === requested;
  });
});

export const createAssetUrl =
  ({ projectionSnapshotQuery, reach }: CreateAssetUrlDeps) =>
  (input: AssetCreateUrlInput) =>
    Effect.gen(function* () {
      if (input.resource._tag === "attachment") {
        // A reader opens what a conversation claimed, never an upload still waiting for one.
        if (
          reach !== undefined &&
          !(yield* reach).work &&
          parseThreadSegmentFromAttachmentId(input.resource.attachmentId) ===
            PENDING_ATTACHMENT_THREAD_SEGMENT
        ) {
          return yield* new AssetAttachmentNotFoundError({ resource: input.resource });
        }
        const image =
          input.imageMode === "reference"
            ? yield* resolveImageAsset(input).pipe(
                Effect.mapError(
                  (cause) =>
                    new AssetImageAccessError({
                      code:
                        "code" in cause &&
                        typeof cause.code === "string" &&
                        [
                          "source-missing",
                          "source-changed",
                          "storage-full",
                          "object-missing",
                          "unsupported",
                          "persistence-failed",
                          "preview-unavailable",
                        ].includes(cause.code)
                          ? (cause.code as AssetImageAccessError["code"])
                          : "persistence-failed",
                      status:
                        "code" in cause && cause.code === "storage-full"
                          ? 507
                          : "code" in cause && cause.code === "object-missing"
                            ? 404
                            : 422,
                    }),
                ),
              )
            : null;
        return image ?? (yield* issueAssetUrl({ resource: input.resource }));
      }
      if (input.resource._tag === "project-favicon") {
        const project = yield* projectionSnapshotQuery
          .getActiveProjectByWorkspaceRoot(input.resource.cwd)
          .pipe(
            Effect.mapError(
              (cause) =>
                new AssetWorkspaceContextResolutionError({
                  resource: input.resource,
                  cause,
                }),
            ),
          );
        if (Option.isNone(project)) {
          return yield* new AssetWorkspaceContextNotFoundError({
            resource: input.resource,
          });
        }
        const image =
          input.imageMode === "reference"
            ? yield* resolveImageAsset({
                ...input,
                projectId: project.value.id,
                ...(project.value.faviconPath
                  ? { projectFaviconPath: project.value.faviconPath }
                  : {}),
              }).pipe(
                Effect.mapError(
                  (cause) =>
                    new AssetImageAccessError({
                      code:
                        "code" in cause &&
                        typeof cause.code === "string" &&
                        [
                          "source-missing",
                          "source-changed",
                          "storage-full",
                          "object-missing",
                          "unsupported",
                          "persistence-failed",
                          "preview-unavailable",
                        ].includes(cause.code)
                          ? (cause.code as AssetImageAccessError["code"])
                          : "persistence-failed",
                      status:
                        "code" in cause && cause.code === "storage-full"
                          ? 507
                          : "code" in cause && cause.code === "object-missing"
                            ? 404
                            : 422,
                    }),
                ),
              )
            : null;
        if (image !== null) return image;
        return yield* issueAssetUrl({
          resource: input.resource,
          ...(project.value.faviconPath ? { projectFaviconPath: project.value.faviconPath } : {}),
        });
      }
      const context = yield* resolveAssetContext(input.resource.threadId).pipe(
        Effect.mapError(
          (cause) => new AssetWorkspaceContextResolutionError({ resource: input.resource, cause }),
        ),
      );
      if (context === undefined) {
        return yield* new AssetWorkspaceContextNotFoundError({ resource: input.resource });
      }
      const reader = reach !== undefined && !(yield* reach).work;
      if (reader && !(yield* readerMayOpen(input.resource, context))) {
        return yield* new AssetWorkspaceAssetNotFoundError({ resource: input.resource });
      }
      const image =
        input.imageMode === "reference"
          ? yield* resolveImageAsset({
              ...input,
              ...context,
            }).pipe(
              Effect.mapError(
                (cause) =>
                  new AssetImageAccessError({
                    code:
                      "code" in cause &&
                      typeof cause.code === "string" &&
                      [
                        "source-missing",
                        "source-changed",
                        "storage-full",
                        "object-missing",
                        "unsupported",
                        "persistence-failed",
                        "preview-unavailable",
                      ].includes(cause.code)
                        ? (cause.code as AssetImageAccessError["code"])
                        : "persistence-failed",
                    status:
                      "code" in cause && cause.code === "storage-full"
                        ? 507
                        : "code" in cause && cause.code === "object-missing"
                          ? 404
                          : 422,
                  }),
              ),
            )
          : null;
      if (image !== null) return image;
      return yield* issueAssetUrl({
        resource: input.resource,
        workspaceRoot: context.workspaceRoot,
        ...(reader ? { exactFile: true } : {}),
      });
    });
