/**
 * HTML pasted from elsewhere (a web page, a mail, a document) cleaned as a page of the web is: laid
 * out once at the screen's width in an unseen sandboxed frame where nothing of its own runs (a
 * policy lets only the snapshot's script in), snapshotted (`snapshotScript`) and written in the
 * file's Tailwind words (`snapshotToHtml`). Pictures it carries as data go into the design; one at
 * an address stays at its address.
 */
import {
  PAGE_PICTURE,
  snapshotToHtml,
  type SnapshotNode,
} from "@t3tools/shared/design/io/snapshot";
import { snapshotScript } from "@t3tools/shared/design/io/snapshotScript";

import type { DesignSessionStore } from "../designSession";

const PROTOCOL = "mate-design-clean/1";
/** How long a paste is read at most: past it, what was pasted comes as it is. */
const CLEAN_TIMEOUT_MS = 4000;

const nonce = () => Math.random().toString(36).slice(2);

/** Pasted markup without what acts: scripts, frames, handlers, script addresses. */
const inert = (html: string) =>
  html
    .replace(/<(script|iframe|object|embed|noscript|template)\b[\s\S]*?<\/\1\s*>/giu, "")
    .replace(/<(script|iframe|object|embed|link|meta|base)\b[^>]*>/giu, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/giu, "");

/** A data address as a file; null for any other address. */
function fileOfData(url: string, index: number): File | null {
  const match = /^data:(image\/[\w+.-]+);base64,(.*)$/su.exec(url);
  if (!match) return null;
  const binary = atob(match[2]!);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
  const extension = match[1]!.split("/")[1]!.replace("jpeg", "jpg").replace("svg+xml", "svg");
  return new File([bytes], `pasted-${index + 1}.${extension}`, { type: match[1]! });
}

/** The pasted piece in the screen's words, and the size it stands at. */
export interface CleanPaste {
  readonly html: string;
  readonly width: number;
  readonly height: number;
}

/** The pasted HTML in the screen's words; null when it draws nothing. */
export async function cleanPastedHtml(
  store: DesignSessionStore,
  html: string,
  width: number,
): Promise<CleanPaste | null> {
  const key = nonce();
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${width}px`,
    height: "900px",
    opacity: "0",
    zIndex: "-1",
    border: "0",
    pointerEvents: "none",
  });
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${key}'"></head><body style="margin:0">${inert(html)}<script nonce="${key}">(()=>{const read=()=>{const r=[...document.body.children].map(e=>e.getBoundingClientRect()).filter(b=>b.width>0||b.height>0);const size=r.length?{width:Math.max(...r.map(b=>b.right))-Math.min(...r.map(b=>b.left)),height:Math.max(...r.map(b=>b.bottom))-Math.min(...r.map(b=>b.top))}:null;parent.postMessage({protocol:${JSON.stringify(PROTOCOL)},key:${JSON.stringify(key)},size,snapshot:${snapshotScript(null, 3000).replaceAll("</", "<\\/")}},"*")};Promise.race([document.fonts.ready,new Promise(t=>setTimeout(t,800))]).then(()=>setTimeout(read,30))})()</script></body></html>`;
  // Read as soon as it is laid out, its faces given a moment: never its pictures' whole load, which
  // for a piece copied from a page can take seconds.
  let size: { width: number; height: number } | null = null;
  const answer = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => done(null), CLEAN_TIMEOUT_MS);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        protocol?: string;
        key?: string;
        snapshot?: unknown;
        size?: unknown;
      };
      if (event.source !== frame.contentWindow || data?.protocol !== PROTOCOL || data.key !== key)
        return;
      const given = data.size as { width?: unknown; height?: unknown } | null | undefined;
      if (given && typeof given.width === "number" && typeof given.height === "number")
        size = { width: given.width, height: given.height };
      done(typeof data.snapshot === "string" ? data.snapshot : null);
    };
    const done = (value: string | null) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      frame.remove();
      resolve(value);
    };
    window.addEventListener("message", onMessage);
    document.body.append(frame);
  });
  if (answer === null) return null;
  const read = JSON.parse(answer) as { snapshot?: SnapshotNode | null };
  if (!read.snapshot) return null;
  // The body itself is the screen's: its children come in. A browser's bare defaults on it (Times,
  // black) are no look of the piece: the screen's own words take their place.
  const root = read.snapshot;
  const bare: Record<string, RegExp> = {
    "font-family": /^(Times|"Times New Roman"|serif)\b/u,
    color: /^(rgb\(0, 0, 0\)|canvastext)$/u,
  };
  const body =
    "children" in root
      ? {
          ...root,
          tag: "div",
          styles: Object.fromEntries(
            Object.entries(root.styles).filter(([name, value]) => !bare[name]?.test(value)),
          ),
        }
      : root;
  const { html: written, pictures } = snapshotToHtml(body);
  if (written.trim() === "") return null;
  const names = await Promise.all(
    pictures.map(async (url, index) => {
      const file = fileOfData(url, index);
      return file ? store.getState().putAsset(file) : url;
    }),
  );
  const placed = written.replace(
    new RegExp(`${PAGE_PICTURE}(\\d+)`, "gu"),
    (_whole, index: string) => names[Number(index)] ?? "",
  );
  const measured = size as { width: number; height: number } | null;
  return {
    html: placed,
    width: Math.ceil(measured?.width ?? width),
    height: Math.ceil(measured?.height ?? 0),
  };
}
