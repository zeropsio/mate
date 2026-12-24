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
import { broughtClassesFor } from "@t3tools/shared/design/io/brought";
import { snapshotScript } from "@t3tools/shared/design/io/snapshotScript";
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { readTokens, setToken } from "@t3tools/shared/design/tokens";

import type { DesignSessionStore, FileChange } from "../designSession";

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
  /**
   * A whole page's ground as the screen's own body classes: what a browser spreads over the
   * whole window, past where the page's body ends. Empty for a piece of a page.
   */
  readonly ground: string;
  /** Its page's custom properties as the design's variables, written with the piece; null for none. */
  readonly theme: FileChange | null;
}

/** A custom property of the pasted page, as its frame read it. */
interface PageVariable {
  /** As the page names it: `--ink`. */
  readonly name: string;
  /** As written for the page's own light: `#14213D`. */
  readonly value: string;
  /** As written for its dark (a `prefers-color-scheme: dark` or `.dark` rule); null for none. */
  readonly dark: string | null;
  readonly kind: "color" | "font" | "other";
  /** A colour's or a face's value as the page computes it, which the snapshot reads. */
  readonly computed: string | null;
}

/**
 * The page's custom properties (`:root`, `html` or `body` rules; a dark scheme's or a `.dark` /
 * `[data-theme=dark]` rule's for dark), each as written and, a colour's or a face's, as computed.
 * Runs in the paste's frame: it names nothing outside itself.
 */
function pageVariables(): ReadonlyArray<PageVariable> {
  const roots = /^(?::root|html|body)$/u;
  const darks =
    /^(?:(?::root|html|body)?(?:\.dark|\[data-theme=["']?dark["']?\])|(?:\.dark|\[data-theme=["']?dark["']?\])\s+(?::root|html|body))$/u;
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  const take = (rules: CSSRuleList, inDark: boolean) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule) {
        take(rule.cssRules, inDark || /prefers-color-scheme:\s*dark/u.test(rule.conditionText));
        continue;
      }
      if (!(rule instanceof CSSStyleRule)) continue;
      const selectors = rule.selectorText.split(",").map((each) => each.trim());
      const isDark = selectors.every((each) => darks.test(each));
      if (!isDark && !selectors.every((each) => roots.test(each))) continue;
      for (const name of rule.style)
        if (name.startsWith("--"))
          (inDark || isDark ? dark : light).set(name, rule.style.getPropertyValue(name).trim());
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      take(sheet.cssRules, false);
    } catch {
      // A sheet of another origin cannot be read: its variables stay its own.
    }
  }
  const probe = document.createElement("i");
  document.body.append(probe);
  const read = getComputedStyle(document.documentElement);
  const out = [...light].map(([name, written]): PageVariable => {
    const value = read.getPropertyValue(name).trim() || written;
    const kind = CSS.supports("color", value)
      ? "color"
      : /font|face|family|serif|sans/iu.test(`${name} ${value}`) &&
          !/\d(?:px|rem|em)\b/u.test(value)
        ? "font"
        : "other";
    let computed: string | null = null;
    if (kind === "color") {
      probe.style.color = value;
      computed = getComputedStyle(probe).color;
    } else if (kind === "font") {
      probe.style.fontFamily = value;
      computed = getComputedStyle(probe).fontFamily;
    }
    return { name, value, dark: dark.get(name) ?? null, kind, computed };
  });
  probe.remove();
  return out;
}

/** Every class a screen of the design can use a colour or a face variable by. */
const USES =
  "bg|text|border(?:-[xytrblse])?|fill|stroke|outline|ring|decoration|from|via|to|divide|accent|caret|shadow|font";

/**
 * The page's variables as the design's, by the names the page gave them (`--ink` a colour
 * `--color-ink`, a face `--font-…`), light and dark; one the design holds already with
 * another value and uses on a screen keeps its own, the page's taking the next free name. With
 * the map the snapshot says those values by (`rgb(20, 33, 61)` → `--color-ink`).
 */
function themeOf(
  store: DesignSessionStore,
  variables: ReadonlyArray<PageVariable>,
): { readonly theme: FileChange | null; readonly said: ReadonlyMap<string, string> } {
  if (variables.length === 0) return { theme: null, said: new Map() };
  const state = store.getState();
  const before = state.files.get(THEME_FILE)?.text ?? "";
  const held = new Map(readTokens(before).tokens.map((token) => [token.name, token.value]));
  const texts = [...state.files.values()]
    .filter((each) => ["screen", "part"].includes(designFileKind(each.file)))
    .map((each) => each.text)
    .join("\n");
  const used = (name: string) => {
    const bare = name.replace(/^--(?:color|font)-/u, "").replace(/^--/u, "");
    const escaped = bare.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return new RegExp(
      `(?<![\\w-])(?:[\\w-]+:)*(?:${USES})-${escaped}(?![\\w-])|var\\(${name}\\)`,
      "u",
    ).test(texts);
  };
  const renamed = new Map<string, string>();
  const said = new Map<string, string>();
  let text = before;
  for (const variable of variables) {
    const bare = variable.name.replace(/^--/u, "").replace(/^(?:color|font)-/u, "");
    const base =
      variable.kind === "color"
        ? `--color-${bare}`
        : variable.kind === "font"
          ? `--font-${bare}`
          : `--${bare}`;
    let name = base;
    for (let n = 2; held.has(name) && held.get(name) !== variable.value && used(name); n++)
      name = `${base}-${n}`;
    renamed.set(variable.name, name);
    if (variable.computed !== null) said.set(variable.computed, name);
  }
  // A value that names another of the page's variables names it as the design does now.
  const named = (value: string) =>
    value.replace(/var\(\s*(--[\w-]+)\s*\)/gu, (whole, name: string) =>
      renamed.has(name) ? `var(${renamed.get(name)!})` : whole,
    );
  for (const variable of variables) {
    const name = renamed.get(variable.name)!;
    if (held.get(name) !== variable.value)
      text = setToken(text, { name, theme: null, value: named(variable.value) });
    if (variable.dark !== null)
      text = setToken(text, { name, theme: "dark", value: named(variable.dark) });
  }
  if (text === before) return { theme: null, said };
  return {
    theme: {
      file: THEME_FILE,
      apply: (current) =>
        current === before || (current === null && before === "") ? text : undefined,
      refused: "The design's variables changed meanwhile, so the page's came without them.",
    },
    said,
  };
}

/** A page's own start: the comments before it and its doctype, which keep it out of quirks. */
const DOCTYPE = /^(?:\s*<!--[\s\S]*?-->)*\s*<!doctype[^>]*>/iu;

/** The window a pasted page is laid out in, as tall as the window of the width it is read at. */
const WINDOW_HEIGHT = 900;

/**
 * The pasted HTML in the screen's words; null when it draws nothing. `page`: a whole page's file,
 * laid out as the page itself (its body's own margins and rules, in a window of `width`); else a
 * piece of a page, laid out in a bare body.
 */
export async function cleanPastedHtml(
  store: DesignSessionStore,
  html: string,
  width: number,
  page = false,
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
    height: `${WINDOW_HEIGHT}px`,
    opacity: "0",
    zIndex: "-1",
    border: "0",
    pointerEvents: "none",
  });
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${key}'">`;
  const read = `<script nonce="${key}">(()=>{const read=()=>{const r=[...document.body.children].map(e=>e.getBoundingClientRect()).filter(b=>b.width>0||b.height>0);const size=r.length?{width:Math.max(...r.map(b=>b.right))-Math.min(...r.map(b=>b.left)),height:Math.max(...r.map(b=>b.bottom))-Math.min(...r.map(b=>b.top))}:null;const root=getComputedStyle(document.documentElement);parent.postMessage({protocol:${JSON.stringify(PROTOCOL)},key:${JSON.stringify(key)},size,rootPaints:root.backgroundColor!=="rgba(0, 0, 0, 0)"||root.backgroundImage!=="none",snapshot:${snapshotScript(null, 3000).replaceAll("</", "<\\/")},variables:(${String(pageVariables).replaceAll("</", "<\\/")})()},"*")};Promise.race([document.fonts.ready,new Promise(t=>setTimeout(t,800))]).then(()=>setTimeout(read,30))})()</script>`;
  // A whole page is its own document, our policy first in its head; its doctype (or none, an old
  // page's quirks) stays its own. A piece stands in a bare body.
  const inertHtml = inert(html);
  const doctype = page ? (DOCTYPE.exec(inertHtml)?.[0] ?? "") : "";
  frame.srcdoc = page
    ? `${doctype}${head}${inertHtml.slice(doctype.length)}${read}`
    : `<!doctype html><html><head>${head}</head><body style="margin:0">${inertHtml}${read}</body></html>`;
  // Read as soon as it is laid out, its faces given a moment: never its pictures' whole load, which
  // for a piece copied from a page can take seconds.
  let size: { width: number; height: number } | null = null;
  let variables: ReadonlyArray<PageVariable> = [];
  let rootPaints = false;
  const answer = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => done(null), CLEAN_TIMEOUT_MS);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        protocol?: string;
        key?: string;
        snapshot?: unknown;
        size?: unknown;
        variables?: unknown;
        rootPaints?: unknown;
      };
      if (event.source !== frame.contentWindow || data?.protocol !== PROTOCOL || data.key !== key)
        return;
      const given = data.size as { width?: unknown; height?: unknown } | null | undefined;
      if (given && typeof given.width === "number" && typeof given.height === "number")
        size = { width: given.width, height: given.height };
      if (Array.isArray(data.variables)) variables = data.variables as ReadonlyArray<PageVariable>;
      rootPaints = data.rootPaints === true;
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
  const answered = JSON.parse(answer) as {
    snapshot?: SnapshotNode | null;
    ground?: string | null;
  };
  if (!answered.snapshot) return null;
  // The body itself is the screen's: its children come in. A browser's bare defaults on it (Times,
  // black) are no look of the piece: the screen's own words take their place.
  const root = answered.snapshot;
  const bare: Record<string, RegExp> = {
    "font-family": /^(Times|"Times New Roman"|serif)\b/u,
    color: /^(rgb\(0, 0, 0\)|canvastext)$/u,
  };
  const own = "children" in root ? root.styles : {};
  // A whole page's ground covers the whole window: the page's own (`html`), which leaves its
  // body's on the body's box, else its body's, which the browser spreads over the window.
  const ground = new Map<string, string>();
  if (page && "children" in root) {
    const colour = answered.ground ?? "";
    if (/^rgba?\(/u.test(colour)) ground.set("background-color", colour);
    const image = own["background-image"];
    if (!rootPaints && image !== undefined && !/url\(/u.test(image))
      for (const [name, value] of Object.entries(own))
        if (name.startsWith("background-") && name !== "background-color") ground.set(name, value);
  }
  // What went to the window is not said again on the body's own box.
  const lifted = (name: string) => !rootPaints && ground.has(name);
  const body =
    "children" in root
      ? {
          ...root,
          tag: "div",
          styles: Object.fromEntries(
            Object.entries(root.styles).filter(
              ([name, value]) => !bare[name]?.test(value) && !(page && lifted(name)),
            ),
          ),
        }
      : root;
  const { theme, said } = themeOf(store, variables);
  const { html: written, pictures } = snapshotToHtml(body, said);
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
    // A page is as wide as the window it was read in; a piece as wide as it stands.
    width: page ? width : Math.ceil(measured?.width ?? width),
    height: page ? 0 : Math.ceil(measured?.height ?? 0),
    ground: [...ground].flatMap(([name, value]) => broughtClassesFor(name, value)).join(" "),
    theme,
  };
}
