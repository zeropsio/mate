/**
 * A page the Mate published for the person (`zerops_publish_page`), drawn in its conversation:
 * the documents its frames show, what the frames hear from it, and the frame's height.
 *
 * The page runs two frames deep. The conversation's frame, sandboxed with scripts alone (never the
 * same origin), holds a fixed wrapper document whose policy is `frame-src 'none'`; the page is the
 * wrapper's own `srcdoc` frame, sandboxed the same, behind a policy that lets it request nothing —
 * no fetch, script, style, picture, font, media or form submission from anywhere. Both run in
 * opaque origins, so the page reaches neither the Mate's server, the person's session nor the
 * conversation around it. Loading `about:srcdoc` fetches nothing, so the page loads; any later
 * navigation of its frame — http(s), `data:`, `blob:`, by script, refresh, link or named target —
 * is a request the wrapper's `frame-src` refuses before it leaves (measured in Chromium, WebKit and
 * Firefox). The wrapper, which the page cannot reach, also takes the page down on any load after
 * its first. WebRTC and DNS prefetch are governed by no policy: they carry only what the page holds.
 *
 * The page talks to the conversation only through the wrapper, by JSON strings it builds with
 * functions captured before the page's own scripts run: its height, a link the person clicked and a
 * picture the person pressed. The page's own script can say the same; the conversation reads each
 * message as the page's, never as the wrapper's word (`readPageMessage`).
 */
import {
  CallResultPage,
  PAGE_HEIGHTS_KEPT,
  PAGE_WIDTH_MAX,
  PAGE_WIDTH_MIN,
  type PageHeight,
} from "@t3tools/contracts";
import {
  ARTIFACT_SOURCE_MAX,
  ARTIFACT_TITLE_MAX,
  type HqArtifact,
  type HqArtifactUpload,
} from "@t3tools/shared/hqArtifacts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { readRecord } from "./cards/decode.ts";
import type { ZeropsOperation } from "./model/types.ts";
import { browserCheckUrl } from "./operations/phrases.ts";

const decodePage = Schema.decodeUnknownOption(CallResultPage);
/** Each record's page, read once: a record read again gives the page it gave before. */
const pagesRead = new WeakMap<object, CallResultPage | undefined>();

/**
 * The page a call's record says it published (`data.zerops.page`), read the same by every client;
 * one that does not decode is none.
 */
export function readCallPage(payload: unknown): CallResultPage | undefined {
  const data = readRecord(readRecord(payload)?.data);
  const raw = data !== undefined ? readRecord(data.zerops)?.page : undefined;
  if (typeof raw !== "object" || raw === null) return undefined;
  if (!pagesRead.has(raw)) pagesRead.set(raw, Option.getOrUndefined(decodePage(raw)));
  return pagesRead.get(raw);
}

/**
 * The file zcp keeps a published page in, as the publish's result names it (`page.file`): the
 * Mate's own browser opens it there to look at what it published.
 */
export function publishedPageFile(resultText: string | undefined): string | null {
  if (resultText === undefined) return null;
  try {
    const file = readRecord(readRecord(JSON.parse(resultText))?.page)?.file;
    return typeof file === "string" && file.length > 0 ? file : null;
  } catch {
    return null;
  }
}

/**
 * Whether a browser check opened one of the files published pages are kept in: a look the Mate
 * took at its own page, which the conversation already draws whole.
 */
export function checksPublishedPage(check: ZeropsOperation, files: ReadonlySet<string>): boolean {
  const address = browserCheckUrl(check);
  if (address === null) return false;
  if (address.protocol !== "file:") return false;
  try {
    return files.has(decodeURIComponent(address.pathname));
  } catch {
    return false;
  }
}

/**
 * The pages one run published, as its person sees them, from its calls in the order they ran: a
 * page is named by its title (`zerops_publish_page` takes one), so a later publish under the same
 * title is that page updated, and only the newest stands, where it was published.
 */
export function newestPages<T>(published: ReadonlyArray<T>, titleOf: (call: T) => string): T[] {
  const newest = new Map<string, number>();
  published.forEach((call, index) => newest.set(titleOf(call), index));
  return published.filter((call, index) => newest.get(titleOf(call)) === index);
}

/** Everything the page may load: what it carries inline, nothing from anywhere. */
export const PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

/** The conversation's colours, as the page reads them: CSS variables and a colour scheme. */
export interface PageTheme {
  readonly scheme: "light" | "dark";
  readonly vars: Readonly<Record<string, string>>;
}

/** The conversation's variables a page may read (the Mate's instructions name the main ones). */
export const PAGE_THEME_VARS = [
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--muted",
  "--muted-foreground",
  "--border",
  "--primary",
  "--primary-foreground",
  "--accent",
  "--accent-foreground",
  "--destructive",
  "--font-sans",
  "--font-mono",
] as const;

/** A value that cannot leave the declaration it is written into. */
const SAFE_VALUE = /^[^<>{};\\]*$/;

/** The page's `:root` rule for the theme: its variables and its colour scheme. */
function themeRule(theme: PageTheme): string {
  const declarations = Object.entries(theme.vars)
    .filter(([name, value]) => /^--[\w-]+$/.test(name) && SAFE_VALUE.test(value))
    .map(([name, value]) => `${name}:${value.trim()};`)
    .join("");
  return `:root{${declarations}color-scheme:${theme.scheme};}`;
}

/**
 * The longest a page is waited for to settle before it says its height anyway: a picture that
 * never arrives holds its load for good, and one that never decodes its decoding.
 */
const PAGE_LOAD_BOUND_MS = 8000;

/**
 * The most pictures a press hands the viewer, and the most characters they carry together: room for
 * every picture a page can carry, twice over, and a bound on what a page's script can draw.
 */
export const PAGE_PICTURES_MAX = 200;
export const PAGE_PICTURES_MAX_CHARS = 16 * 1024 * 1024;
/** The least a picture stands, square, for a press on it to open it: an icon is not a picture. */
const PAGE_PICTURE_MIN = 48;
/** The longest picture name the viewer shows. */
const PAGE_PICTURE_NAME_MAX = 200;
/** What a page's picture is to the viewer: an image the page carries, never an address. */
const PAGE_PICTURE_SOURCE = /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)[;,]/i;

/**
 * What runs in the page before the page does: it says the page's height, and the viewport it was
 * laid out in, whenever either changes — even one alone, so a frame asking whether the page grows
 * with its viewport always hears back (`pageFitHeard`) — never before it has a viewport: a frame
 * its wrapper has not laid out yet is no viewport tall, and the page said a height of nothing
 * there, which took its frame down to a line from the height it stood at (2,014 px to 48, the
 * owner 2026-11-11) — and never before the page has settled: loaded, every picture in it decoded
 * and its fonts ready, or `PAGE_LOAD_BOUND_MS` gone by without that. Until then the frame stands
 * where it stood. A page's pictures arrive one by one, each pushing what is under it down, and the
 * frame followed each (a gallery of screenshots grew in five steps of 300 to 1,000 px under the
 * reader's eye, the owner 2026-12-14: "the images inside load async"). A picture the page asks to
 * load lazily loads at once: the page carries it already, and a lazy one loaded only as the
 * conversation scrolled to it, growing the page after it settled. It also hands a link the person
 * clicked (http and https only) to the conversation, and takes the conversation's colours and its
 * screen when they change. Every function it needs is captured first, and its messages are JSON
 * strings of literals: a page's own script can neither replace what it calls nor reach into what
 * it says through a prototype.
 *
 * It also pins the page's viewport units to a screen of the conversation (`pageScreenHeight`), as
 * the page's styles arrive and change: `vh` and its kin in every rule and `style` attribute, and
 * percentages of height on the root element, which also read the viewport, become a share of
 * `--mate-vh`. The page's frame stands at the page's own height, and the page's viewport is the
 * frame: unpinned, `min-height: 100vh` with any padding grew without end as its frame grew to meet
 * it (8,942 px to 11,783 in nine seconds), and slides of `100vh` grew with it, so they stood a
 * screen tall in all and scrolled inside. Pinned, each slide is a screen and the page stands at
 * all of them. Values inside `url()` and strings are left as they are; a rule a script inserts
 * through the CSSOM is not seen.
 */
const PAGE_BOOTSTRAP = `(function(){
var host=window.parent,send=host.postMessage.bind(host),stringify=JSON.stringify,parse=JSON.parse;
var root=document.documentElement,last=-1,lastView=-1,loaded=false,all=Promise.all.bind(Promise);
var decode=HTMLImageElement.prototype.decode,fonts=document.fonts;
var themeStyle=document.getElementById("mate-page-theme"),screenStyle=document.getElementById("mate-page-screen");
var units=/url\\([^)]*\\)|"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|(^|[^\\w.-])(-?(?:\\d*\\.)?\\d+)([sld]?)(vh|vb|vmin|vmax)(?![\\w-])/gi;
var shares=/(^|[^\\w.-])(-?(?:\\d*\\.)?\\d+)%/g;
var tall={"height":1,"min-height":1,"max-height":1,"block-size":1,"min-block-size":1,"max-block-size":1};
var unit=function(m,b,n,_,u){if(n===undefined)return m;u=u.toLowerCase();
return b+"calc("+n+(u==="vmin"?" * min(1vw, var(--mate-vh)))":u==="vmax"?" * max(1vw, var(--mate-vh)))":" * var(--mate-vh))");};
var share=function(m,b,n){return b+"calc("+n+" * var(--mate-vh))";};
var pin=function(s,onRoot){var names=[],i,p,v,w;for(i=0;i<s.length;i++)names.push(s[i]);
for(i=0;i<names.length;i++){p=names[i];v=s.getPropertyValue(p);if(!v)continue;w=v.replace(units,unit);
if(onRoot&&tall[p]===1)w=w.replace(shares,share);if(w!==v)s.setProperty(p,w,s.getPropertyPriority(p));}};
var pinRules=function(rules){for(var i=0;i<rules.length;i++){var r=rules[i],onRoot=false;
if(r.selectorText)try{onRoot=root.matches(r.selectorText)}catch(_){}
if(r.style)pin(r.style,onRoot);if(r.cssRules)pinRules(r.cssRules);}};
var pinSheet=function(el){if(el===themeStyle||el===screenStyle||!el.sheet)return;var rules;
try{rules=el.sheet.cssRules}catch(_){return}pinRules(rules);};
var pinElement=function(el){if(el.tagName==="STYLE")pinSheet(el);if(el.style&&el.hasAttribute("style"))pin(el.style,el===root);
if(el.tagName==="IMG"&&el.getAttribute("loading")==="lazy")el.setAttribute("loading","eager");};
var pinTree=function(n){if(n.nodeType!==1)return;pinElement(n);var found=n.querySelectorAll("style,[style],img[loading]");
for(var i=0;i<found.length;i++)pinElement(found[i]);};
new MutationObserver(function(records){for(var i=0;i<records.length;i++){var r=records[i];
if(r.type==="attributes"){pinElement(r.target);continue;}
var t=r.type==="characterData"?r.target.parentNode:r.target;if(t&&t.tagName==="STYLE")pinSheet(t);
for(var j=0;j<r.addedNodes.length;j++)pinTree(r.addedNodes[j]);}})
.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["style"]});
var measure=function(){var b=document.body,v=innerHeight;if(!v||!loaded)return;
var h=Math.ceil(Math.max(root.getBoundingClientRect().height,b?b.scrollHeight:0));
if(h!==last||v!==lastView){last=h;lastView=v;send(stringify({mate:"page",kind:"height",height:h,viewport:v}),"*");}};
var done=function(){if(loaded)return;loaded=true;measure();};
var settle=function(){var waits=[],images=document.images,i;
for(i=0;i<images.length;i++)waits.push(decode.call(images[i]).then(null,function(){}));
if(fonts&&fonts.ready)waits.push(fonts.ready.then(null,function(){}));
all(waits).then(function(){requestAnimationFrame(done);});};
var ro=new ResizeObserver(measure);ro.observe(root);addEventListener("resize",function(){requestAnimationFrame(measure);});
document.addEventListener("DOMContentLoaded",function(){pinTree(root);if(document.body)ro.observe(document.body);});
addEventListener("load",settle);setTimeout(done,${PAGE_LOAD_BOUND_MS});
document.addEventListener("click",function(e){if(!e.isTrusted||e.defaultPrevented)return;
var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;
var u;try{u=new URL(a.getAttribute("href"),document.baseURI)}catch(_){return}
if(u.protocol!=="http:"&&u.protocol!=="https:")return;
e.preventDefault();send(stringify({mate:"page",kind:"open",url:u.href}),"*");},true);
addEventListener("message",function(e){if(e.source!==host||typeof e.data!=="string")return;var d;
try{d=parse(e.data)}catch(_){return}if(!d)return;
if(d.mate==="page-theme"&&typeof d.rule==="string"){if(themeStyle)themeStyle.textContent=d.rule;}
else if(d.mate==="page-screen"&&typeof d.height==="number"&&d.height>0&&d.height<1e6){if(screenStyle)screenStyle.textContent=":root{--mate-vh:"+d.height/100+"px}";}});
})();`;

/**
 * What runs in the page before the page does, where the conversation shows its pictures: a press
 * on a picture the page carries — an `<img>` at least `PAGE_PICTURE_MIN` square, or a link to a
 * picture — hands the conversation that picture and the page's others in order, those it shows at
 * that size now, for its own viewer over the whole window. A page's frame is its viewer's whole
 * world: its own lightbox stood centred in a box of the conversation (the owner, 2026-12-14). It
 * listens on the window in the capture phase, registered before any of the page's scripts, so it
 * hears the press first and stops it there: the page's own lightbox never opens under the app's.
 * A picture in a link elsewhere is the link's.
 */
const PAGE_PICTURES_BOOTSTRAP = `(function(){
var host=window.parent,send=host.postMessage.bind(host),stringify=JSON.stringify;
var source=${PAGE_PICTURE_SOURCE.toString()},most=${PAGE_PICTURES_MAX},room=${PAGE_PICTURES_MAX_CHARS},named=${PAGE_PICTURE_NAME_MAX};
var shown=function(img){var r=img.getBoundingClientRect();return r.width>=${PAGE_PICTURE_MIN}&&r.height>=${PAGE_PICTURE_MIN};};
var pictureOf=function(img){var a=img.closest("a[href]"),href=a?a.getAttribute("href")||"":null;
if(href!==null)return source.test(href)?href:null;var src=img.currentSrc||img.src;return source.test(src)?src:null;};
var nameOf=function(img){return (img&&img.alt||"").slice(0,named);};
var pictures=function(){var out=[],seen={},used=0,images=document.images,i,img,src;
for(i=0;i<images.length&&out.length<most;i++){img=images[i];if(!shown(img))continue;src=pictureOf(img);
if(src===null||seen[src]===1||used+src.length>room)continue;seen[src]=1;used+=src.length;out.push({src:src,name:nameOf(img)});}
return out;};
addEventListener("click",function(e){if(!e.isTrusted||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
var t=e.target,img=t&&t.closest?t.closest("img"):null,src=null,a,href,list,at=-1,i;
if(img!==null&&shown(img))src=pictureOf(img);
else if(t&&t.closest){a=t.closest("a[href]");href=a?a.getAttribute("href")||"":"";if(source.test(href))src=href;}
if(src===null)return;list=pictures();for(i=0;i<list.length;i++)if(list[i].src===src){at=i;break;}
if(at<0){list=[{src:src,name:nameOf(img)}];at=0;}
e.preventDefault();e.stopImmediatePropagation();
send(stringify({mate:"page",kind:"picture",index:at,pictures:list}),"*");},true);
})();`;

/**
 * The page's `:root` rule for the screen its viewport units read: a hundredth of it. Without one
 * (a phone's web view, a page shown full size), the frame's own viewport.
 */
function screenRule(screen: number | null): string {
  return `:root{--mate-vh:${screen === null ? "1vh" : `${screen / 100}px`}}`;
}

/**
 * The page's document: its policy, theme, screen and bootstrap first — with its pictures' where the
 * conversation shows them — then the page whole.
 */
function pageInner(
  html: string,
  theme: PageTheme,
  screen: number | null,
  pictures: boolean,
): string {
  return (
    "<!doctype html><html><head>" +
    `<meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}">` +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<style id="mate-page-theme">${themeRule(theme)}</style>` +
    `<style id="mate-page-screen">${screenRule(screen)}</style>` +
    `<style>html,body{background:var(--background);color:var(--foreground);font-family:var(--font-sans,system-ui,sans-serif);}body{margin:0;}</style>` +
    `<script>${PAGE_BOOTSTRAP}</script>` +
    (pictures ? `<script>${PAGE_PICTURES_BOOTSTRAP}</script>` : "") +
    html
  );
}

/**
 * What the wrapper lets load: its own inline script and style, no frame but `about:srcdoc` — and
 * what the page carries inline. The page's frame is the wrapper's `about:srcdoc`, which keeps the
 * wrapper's policy as well as its own: a picture both do not allow never shows (the owner,
 * 2026-10-13, of a page's screens drawn as broken images: "why are these not loading?").
 */
export const WRAPPER_POLICY = [
  "default-src 'none'",
  "frame-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
].join("; ");

/**
 * Who the wrapper talks to. On the web, the conversation's frame: the wrapper's parent window. In
 * a phone's web view, the app, through its bridge — which the web view also lets any frame of the
 * document call, the page's own among them. The app then reads only messages carrying the token
 * this wrapper was written with: the page runs in another origin and cannot read the wrapper's
 * script, so it cannot say it. The app's own messages reach the wrapper from no window at all.
 */
type PageHost = { readonly kind: "frame" } | { readonly kind: "native"; readonly token: string };

const FRAME_HOST: PageHost = { kind: "frame" };

/** A token that cannot leave the string it is written into. */
const SAFE_TOKEN = /^[\w-]{16,}$/;

/** The wrapper's link to its host: how it sends, and how it knows its host's own messages. */
function hostLink(host: PageHost): string {
  if (host.kind === "frame")
    return `var host=window.parent,post=host.postMessage.bind(host),stringify=JSON.stringify,parse=JSON.parse;
var send=function(m){post(stringify(m),"*");},fromHost=function(e){return e.source===host;};`;
  if (!SAFE_TOKEN.test(host.token))
    throw new Error("A page's token is letters, digits and dashes.");
  return `var bridge=window.ReactNativeWebView,post=bridge.postMessage.bind(bridge),stringify=JSON.stringify,parse=JSON.parse,token="${host.token}";
var send=function(m){m.token=token;post(stringify(m));},fromHost=function(e){return e.source===null;};`;
}

/**
 * The wrapper: the page in its frame, and a relay the page cannot reach. It passes the page's
 * height, links and pictures up as JSON strings it rebuilds, the conversation's colours and screen
 * down, and says the page left on any load of its frame after the first, taking the frame away. It
 * listens as a message passes it on the way down, where a web view's bridge delivers to the
 * document too.
 */
function wrapperScript(host: PageHost): string {
  return `(function(){
${hostLink(host)}
var frame=document.getElementById("page"),loads=0,gone=false;
var leave=function(){if(gone)return;gone=true;frame.remove();send({mate:"page",kind:"left"});};
frame.addEventListener("load",function(){loads++;if(loads>1)leave();});
addEventListener("message",function(e){if(typeof e.data!=="string")return;var d;
try{d=parse(e.data)}catch(_){return}if(!d||typeof d!=="object")return;
if(fromHost(e)){if(d.mate==="page-theme"&&typeof d.rule==="string"&&!gone&&frame.contentWindow){
if(d.scheme==="light"||d.scheme==="dark")document.documentElement.style.colorScheme=d.scheme;
frame.contentWindow.postMessage(stringify({mate:"page-theme",rule:d.rule}),"*");}
else if(d.mate==="page-screen"&&typeof d.height==="number"&&!gone&&frame.contentWindow)
frame.contentWindow.postMessage(stringify({mate:"page-screen",height:d.height}),"*");return;}
if(gone||e.source!==frame.contentWindow||d.mate!=="page")return;
if(d.kind==="height"&&typeof d.height==="number")send({mate:"page",kind:"height",height:d.height,viewport:typeof d.viewport==="number"?d.viewport:null});
else if(d.kind==="open"&&typeof d.url==="string")send({mate:"page",kind:"open",url:d.url});
else if(d.kind==="picture"&&typeof d.index==="number"&&Array.isArray(d.pictures))send({mate:"page",kind:"picture",index:d.index,pictures:d.pictures});},true);
})();`;
}

const asAttribute = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/**
 * The document the conversation's frame shows — or a phone's web view: the wrapper, the page whole
 * in its own frame. What the page writes after its head opens — its doctype, its own `<html>` and
 * `<head>` — the parser folds into that head, so nothing of the page runs or loads before its
 * policy holds.
 */
export function pageDocument(
  html: string,
  theme: PageTheme,
  options: {
    readonly host?: PageHost;
    /** The screen its viewport units read (`pageScreenHeight`); null for its frame's own. */
    readonly screen?: number | null;
    /** The conversation opens the page's pictures in its own viewer (`PAGE_PICTURES_BOOTSTRAP`). */
    readonly pictures?: boolean;
  } = {},
): string {
  const { host = FRAME_HOST, screen = null, pictures = false } = options;
  const script = wrapperScript(host);
  return (
    "<!doctype html><html><head>" +
    `<meta http-equiv="Content-Security-Policy" content="${WRAPPER_POLICY}">` +
    '<meta charset="utf-8">' +
    `<style>:root{color-scheme:${theme.scheme};}html,body{margin:0;height:100%;overflow:hidden;background:transparent;}iframe{display:block;width:100%;height:100%;border:0;}</style>` +
    `</head><body><iframe id="page" sandbox="allow-scripts" title="page" srcdoc="${asAttribute(pageInner(html, theme, screen, pictures))}"></iframe>` +
    `<script>${script}</script></body></html>`
  );
}

/**
 * A page at its public link, as anyone who holds the link opens it: its own HTML under the
 * conversation's colours and screen as they stood when it was sent, since nothing gives them there,
 * and none of the frame's scripts — no height, link, picture or theme message has anyone to hear it.
 */
export function publicPageDocument(html: string, theme: PageTheme, title: string): string {
  return (
    "<!doctype html><html><head>" +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${asText(title)}</title>` +
    `<style id="mate-page-theme">${themeRule(theme)}</style><style>${screenRule(null)}</style>` +
    `<style>html,body{background:var(--background);color:var(--foreground);font-family:var(--font-sans,system-ui,sans-serif);}body{margin:0;}</style>` +
    html
  );
}

const asText = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** A field as HQ keeps it (`mate-hq spec/artifacts.md`): trimmed, at most `max` characters. */
function kept(value: string, max: number): string {
  return [...value.trim()].slice(0, max).join("").trimEnd();
}

/** What a page's link is made of, and which version of it, as HQ keeps them. */
export interface PageLinkMade {
  readonly title: string;
  /** `page:<the Mate's project id>:<page title>`: a page is named by its title (`newestPages`). */
  readonly source: string;
  /** The page's content (`pageLinkVersion`): a page published again under its title is another. */
  readonly version: string;
}

/**
 * Which version of a page this is, as its Mate names it too when it gives out the link itself: the
 * first 16 hexadecimal digits of the SHA-256 of its HTML (`mate-hq spec/artifacts.md`).
 */
export async function pageLinkVersion(html: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html));
  return [...new Uint8Array(digest, 0, 8)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The one place a page's link is named on the web: its title, what it is of and its version. The
 * page's Mate names it the same way, so the two find one link.
 */
export function pageLinkMade(mateProjectId: string, title: string, version: string): PageLinkMade {
  return {
    title: kept(title, ARTIFACT_TITLE_MAX) || "Page",
    source: kept(`page:${mateProjectId}:${title}`, ARTIFACT_SOURCE_MAX),
    version,
  };
}

/**
 * A design's link, named as a page's is: its name; `design:<folder>`, the design's own folder name,
 * which is the same from every Mate of the project, so whoever shares it meets the link there is
 * (HQ keeps one link a source); and the design's state (`designLinkVersion`) as its version, so a
 * link made before a change reads as changed.
 */
export function designLinkMade(design: {
  readonly path: string;
  readonly name: string;
  readonly version: string;
}): PageLinkMade {
  const folder = design.path.replace(/\/+$/u, "").split("/").at(-1) ?? design.path;
  return {
    title: kept(design.name, ARTIFACT_TITLE_MAX) || "Design",
    source: kept(`design:${folder}`, ARTIFACT_SOURCE_MAX),
    version: design.version,
  };
}

/**
 * The page's link among the application's, the newest made of it, and whether the page changed
 * since: the link holds another version than the page shows now. `null` for none.
 */
export function pageLinkOf(
  links: ReadonlyArray<HqArtifact>,
  made: PageLinkMade,
): { readonly link: HqArtifact; readonly changed: boolean } | null {
  const link = links.find((each) => each.source === made.source);
  return link === undefined ? null : { link, changed: link.version !== made.version };
}

/** The upload that puts the page at its link: one `index.html`, the page as `publicPageDocument` writes it. */
export function pageLinkUpload(
  made: PageLinkMade,
  html: string,
  theme: PageTheme,
): HqArtifactUpload & { readonly title: string } {
  return {
    title: made.title,
    source: made.source,
    version: made.version,
    files: [
      {
        path: "index.html",
        bytes: new Blob([publicPageDocument(html, theme, made.title)], {
          type: "text/html;charset=utf-8",
        }),
      },
    ],
  };
}

/** The page inside the wrapper, as its frame's `srcdoc` holds it (for a test to read). */
export function innerDocumentOf(document: string): string | null {
  const match = /<iframe id="page" sandbox="allow-scripts" title="page" srcdoc="([^"]*)">/.exec(
    document,
  );
  return match === null ? null : match[1]!.replaceAll("&quot;", '"').replaceAll("&amp;", "&");
}

/** A picture a page carries, as its viewer shows it: the image itself and its name, if any. */
export interface PagePicture {
  readonly src: string;
  readonly name: string;
}

/**
 * What a page said to the conversation: its height once settled, with the viewport it was laid out
 * in (null from a page that says none); a link the person clicked; a picture the person pressed,
 * among the page's pictures in order; its leaving.
 */
type PageMessage =
  | { readonly kind: "height"; readonly height: number; readonly viewport: number | null }
  | { readonly kind: "open"; readonly url: string }
  | {
      readonly kind: "picture";
      readonly index: number;
      readonly pictures: ReadonlyArray<PagePicture>;
    }
  | { readonly kind: "left" };

/**
 * The pictures a page handed over, or null for anything but images it carries, within bounds: at
 * most `PAGE_PICTURES_MAX`, `PAGE_PICTURES_MAX_CHARS` together, each a `data:` image, the one
 * pressed among them. Any page's script can say this; nothing in it is anything but a picture.
 */
function readPagePictures(
  index: unknown,
  pictures: unknown,
): Extract<PageMessage, { kind: "picture" }> | null {
  if (!Array.isArray(pictures) || pictures.length === 0 || pictures.length > PAGE_PICTURES_MAX)
    return null;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return null;
  if (index >= pictures.length) return null;
  const read: PagePicture[] = [];
  let used = 0;
  for (const picture of pictures as ReadonlyArray<unknown>) {
    const { src, name } = (readRecord(picture) ?? {}) as { src?: unknown; name?: unknown };
    if (typeof src !== "string" || !PAGE_PICTURE_SOURCE.test(src)) return null;
    used += src.length;
    if (used > PAGE_PICTURES_MAX_CHARS) return null;
    read.push({ src, name: typeof name === "string" ? name.slice(0, PAGE_PICTURE_NAME_MAX) : "" });
  }
  return { kind: "picture", index, pictures: read };
}

/**
 * A message from the wrapper, or null for anything else: another window's, one not from an opaque
 * origin, one not a JSON string the wrapper built, a malformed one. In a phone's web view, whose
 * messages carry no origin, it is the wrapper's only when it carries the wrapper's `token`.
 */
export function readPageMessage(
  data: unknown,
  origin = "null",
  token: string | null = null,
): PageMessage | null {
  if (origin !== "null" || typeof data !== "string") return null;
  let message: {
    mate?: unknown;
    kind?: unknown;
    height?: unknown;
    viewport?: unknown;
    url?: unknown;
    index?: unknown;
    pictures?: unknown;
    token?: unknown;
  };
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed !== "object" || parsed === null) return null;
    message = parsed as typeof message;
  } catch {
    return null;
  }
  if (message.mate !== "page" || (token !== null && message.token !== token)) return null;
  if (message.kind === "left") return { kind: "left" };
  if (message.kind === "height")
    return typeof message.height === "number" && Number.isFinite(message.height)
      ? {
          kind: "height",
          height: Math.max(0, Math.ceil(message.height)),
          viewport:
            typeof message.viewport === "number" && Number.isFinite(message.viewport)
              ? Math.max(0, Math.round(message.viewport))
              : null,
        }
      : null;
  if (message.kind === "picture") return readPagePictures(message.index, message.pictures);
  if (message.kind === "open" && typeof message.url === "string") {
    try {
      const url = new URL(message.url);
      return url.protocol === "http:" || url.protocol === "https:"
        ? { kind: "open", url: url.href }
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** The colours the conversation hands a page as they change, as the wrapper reads them. */
export function themeMessage(theme: PageTheme): string {
  return JSON.stringify({ mate: "page-theme", scheme: theme.scheme, rule: themeRule(theme) });
}

/** The screen the conversation hands a page as it changes (`pageScreenHeight`), for the wrapper. */
export function screenMessage(screen: number): string {
  return JSON.stringify({ mate: "page-screen", height: screen });
}

/** Where a page's message came from, and what the person was doing as it came. */
interface PagePress {
  readonly fromFrame: boolean;
  readonly focused: boolean;
  readonly activated: boolean;
}

/**
 * Whether a page's ask is the person's own: the message came from this page's frame, the frame is
 * where the person pressed, and the press is still the person's (their activation). A page's
 * script asking on its own opens nothing.
 */
export function pressedByPerson(input: PagePress): boolean {
  return input.fromFrame && input.focused && input.activated;
}

/** The link a page asks to open, when the person clicked it (`pressedByPerson`). */
export function linkToOpen(
  message: Extract<PageMessage, { kind: "open" }>,
  input: PagePress,
): string | null {
  return pressedByPerson(input) ? message.url : null;
}

/** The least a frame stands: a line, so an empty page is still a page. */
const PAGE_MIN_HEIGHT = 48;

/**
 * Where a page's frame stands on its very first landing, before any client measured it: a modest
 * box it glides from, once, to the page's own height.
 */
export const PAGE_FIRST_HEIGHT = 240;

/**
 * The frame's height for a height the page says: its own, however tall, at least a line. Null
 * while it says none.
 */
export function pageFrameHeight(content: number | null): number | null {
  return content === null ? null : Math.max(PAGE_MIN_HEIGHT, content);
}

/**
 * How far past its frame a page is laid out while the frame asks whether the page grows with its
 * viewport: the frame's own edge hides it, so the asking never shows.
 */
export const PAGE_PROBE = 64;

/**
 * What a frame knows of the page it holds. A page its content sizes stands at its own height,
 * however tall, following it up and down — slides of `100vh` among them, whose viewport units read
 * a screen (`PAGE_BOOTSTRAP`). A page its viewport sizes some other way — a script sizing it from
 * its window's height — has no height of its own: each time its frame grew it would grow again,
 * without end, so it stands a screen tall (`pageScreenHeight`) and scrolls inside.
 */
export interface PageFit {
  /** The height the page says it stands at; null until it says one. */
  readonly content: number | null;
  /** What sizes the page, once the frame asked; null until a page outgrew its frame. */
  readonly sizedBy: "content" | "viewport" | null;
  /** While the frame asks: the height the page said before its viewport reached past the frame. */
  readonly asking: number | null;
  /**
   * While the frame asks: the page grew as its viewport reached past the frame. Its viewport is
   * back at the frame then, for the page to show it follows it back down.
   */
  readonly grew: boolean;
}

export const PAGE_FIT_START: PageFit = { content: null, sizedBy: null, asking: null, grew: false };

/** Whether the frame lays its page out past its edge now: asking, before the page grew. */
export function pageFitReaches(fit: PageFit): boolean {
  return fit.asking !== null && !fit.grew;
}

/**
 * The fit once the page says `said` while its frame stands at `standing`, the same fit when it
 * changes nothing. A page that says it is taller than its frame, before anything sized it, is
 * asked first: its viewport reaches `PAGE_PROBE` past the frame, which stands still. One that grows
 * by less than half of that settles where its frame meets it, as any page does; so does one that
 * only fills the viewport it was given (`min-height: 100vh` over content shorter than it), at the
 * height it said before. One that grows by half or more is asked once more, its viewport back at
 * the frame: it grows with its viewport only when it comes back down to where it stood. A page
 * says its height only once it has settled (`PAGE_BOOTSTRAP`): one that grows after that — a
 * switch in it pressed — is followed, never asked again.
 */
export function pageFitHeard(
  fit: PageFit,
  said: { readonly height: number; readonly viewport: number | null },
  standing: number,
): PageFit {
  if (fit.sizedBy === "viewport") return fit;
  if (fit.asking !== null && !fit.grew) {
    // A height said before the viewport reached past the frame answers nothing yet.
    if (said.viewport === null || Math.abs(said.viewport - (standing + PAGE_PROBE)) > 1) return fit;
    if (said.height <= said.viewport + 1) return contentFit(fit.asking);
    return said.height - fit.asking >= PAGE_PROBE / 2
      ? { ...fit, grew: true }
      : contentFit(said.height);
  }
  if (fit.asking !== null) {
    // A height said before the viewport came back to the frame answers nothing yet.
    if (said.viewport === null || Math.abs(said.viewport - standing) > 1) return fit;
    if (said.height <= fit.asking + 1)
      return { content: null, sizedBy: "viewport", asking: null, grew: false };
    return contentFit(said.height);
  }
  if (said.height > standing && fit.sizedBy === null && said.viewport !== null)
    return { ...fit, asking: said.height };
  return said.height === fit.content ? fit : { ...fit, content: said.height };
}

/** A page its content sizes, standing at `height`. */
function contentFit(height: number): PageFit {
  return { content: height, sizedBy: "content", asking: null, grew: false };
}

/**
 * A screen of the conversation: four fifths of its view. What a page's viewport units read, and
 * the height of a page its viewport sizes.
 */
export function pageScreenHeight(visible: number): number {
  return Math.max(PAGE_FIRST_HEIGHT, Math.round(visible * 0.8));
}

/**
 * Where a fitted page's frame stands: a screen for a page its viewport sizes (`screen`), else as
 * `pageStandHeight` places it — its own height once it says one, never moved while it is asked.
 */
export function pageFitStand(input: {
  readonly fit: PageFit;
  readonly heights: ReadonlyArray<PageHeight>;
  readonly width: number;
  readonly screen: number;
}): number {
  return input.fit.sizedBy === "viewport"
    ? input.screen
    : pageStandHeight({ content: input.fit.content, heights: input.heights, width: input.width });
}

/** The height recorded at the width nearest `width`; null when none is recorded. */
function recordedPageHeight(
  heights: ReadonlyArray<PageHeight> | undefined,
  width: number,
): number | null {
  let nearest: PageHeight | null = null;
  for (const height of heights ?? [])
    if (nearest === null || Math.abs(height[0] - width) < Math.abs(nearest[0] - width))
      nearest = height;
  return nearest === null ? null : pageFrameHeight(nearest[1]);
}

/**
 * Where a page's frame stands before its width is read, in its first draw: the height last
 * recorded, the likeliest at its width; null when none is. A list measures a row as it is first
 * drawn, and a page reloaded in its first box was measured 129 px short (run 9: the conversation
 * landed 320 px short of its end and glided there).
 */
export function pageFirstDrawHeight(heights: ReadonlyArray<PageHeight> | undefined): number | null {
  const last = heights?.at(-1);
  return last === undefined ? null : pageFrameHeight(last[1]);
}

/**
 * The heights this client laid pages out at while it runs, by the page's call: a frame mounted
 * again before its record carries them paints at them too. Memory only, never stored.
 */
const measured = new Map<string, Array<PageHeight>>();

/** What this client measured a page's call at, with what its record carries. */
export function knownPageHeights(
  itemId: string,
  recorded: ReadonlyArray<PageHeight> | undefined,
): ReadonlyArray<PageHeight> {
  const own = measured.get(itemId) ?? [];
  return [...(recorded ?? []).filter(([width]) => !own.some(([at]) => at === width)), ...own];
}

/**
 * Where a page's frame stands: the height the page says once it says one; before that the height
 * recorded at the nearest width, so a page measured once paints at it from its first frame; else,
 * on its very first landing, `PAGE_FIRST_HEIGHT`.
 */
export function pageStandHeight(input: {
  readonly content: number | null;
  readonly heights: ReadonlyArray<PageHeight>;
  readonly width: number;
}): number {
  return (
    pageFrameHeight(input.content) ??
    recordedPageHeight(input.heights, input.width) ??
    PAGE_FIRST_HEIGHT
  );
}

/**
 * The `[width, height]` to record for a page laid out at `width` standing at `content`: its frame's
 * width and height, rounded; null when what is known at that width already says it.
 * Remembered in memory as it is decided, so a frame mounted again paints at it.
 */
export function pageHeightToRecord(input: {
  readonly itemId: string;
  readonly heights: ReadonlyArray<PageHeight>;
  readonly width: number;
  readonly content: number;
}): PageHeight | null {
  const width = Math.round(input.width);
  const height = pageFrameHeight(Math.round(input.content))!;
  if (width < PAGE_WIDTH_MIN || width > PAGE_WIDTH_MAX) return null;
  if (input.heights.some(([at, tall]) => at === width && tall === height)) return null;
  const own = (measured.get(input.itemId) ?? []).filter(([at]) => at !== width);
  measured.set(input.itemId, [...own, [width, height] as const].slice(-PAGE_HEIGHTS_KEPT));
  return [width, height];
}
