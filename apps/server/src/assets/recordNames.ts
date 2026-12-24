/**
 * The names a conversation's Markdown gives files, read as the chat reads them (CommonMark, remark).
 *
 * @module assets/recordNames
 */
import {
  classifyMarkdownImageSource,
  pictureNameOf,
} from "@t3tools/client-runtime/markdown-images";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** An HTML source or link written raw in a record's Markdown (the chat draws raw HTML). */
const HTML_DESTINATION = /\b(?:src|href)\s*=\s*(?:"([^"\n]+)"|'([^'\n]+)')/gi;

/** The source of a picture written as raw HTML, quoted or bare. */
const HTML_PICTURE = /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"'>]+))/gi;

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

interface MarkdownNode {
  readonly type: string;
  readonly url?: string;
  readonly value?: string;
  readonly identifier?: string;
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

/** A picture an answer shows from a file: its name as the chat reads it, and where that file lies. */
export interface ShownPicture {
  readonly target: string;
  readonly path: string;
}

/**
 * The pictures a text shows from the Mate's files, inline, by reference or as raw HTML, each once
 * by its name. A relative one lies in `folder`, where the chat joins it; one from a site or the
 * asset store is none.
 */
export const shownPictures = (text: string, folder: string): ReadonlyArray<ShownPicture> => {
  if (!/!\[|<img\b/i.test(text)) return [];
  const sources: Array<string> = [];
  const wanted: Array<string> = [];
  const defined = new Map<string, string>();
  const visit = (node: MarkdownNode) => {
    if (node.type === "image" && node.url !== undefined) sources.push(node.url);
    if (node.type === "imageReference" && node.identifier !== undefined)
      wanted.push(node.identifier);
    if (node.type === "definition" && node.identifier !== undefined && node.url !== undefined)
      if (!defined.has(node.identifier)) defined.set(node.identifier, node.url);
    if (node.type === "html" && node.value !== undefined)
      for (const match of node.value.matchAll(HTML_PICTURE))
        sources.push(match[1] ?? match[2] ?? match[3] ?? "");
    node.children?.forEach(visit);
  };
  visit(markdown.parse(text) as MarkdownNode);
  const shown = new Map<string, ShownPicture>();
  for (const source of [...sources, ...wanted.flatMap((id) => defined.get(id) ?? [])]) {
    const file = classifyMarkdownImageSource(source, folder);
    const target = pictureNameOf(source);
    if (file._tag !== "WorkspaceFile" || target === null || file.path.startsWith("mate-asset:"))
      continue;
    if (!shown.has(target)) shown.set(target, { target, path: file.path });
  }
  return [...shown.values()];
};
