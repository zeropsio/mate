import { expect, it } from "vite-plus/test";

import {
  innerDocumentOf,
  newestPages,
  PAGE_PICTURES_MAX,
  PAGE_PICTURES_MAX_CHARS,
  pageDocument,
  readPageMessage,
  themeMessage,
  type PageTheme,
} from "./publishedPage.ts";

const theme: PageTheme = {
  scheme: "dark",
  vars: { "--background": "#000", "--foreground": "#fff" },
};

/** A document's own Content-Security-Policy, directive by directive. */
function policyOf(document: string): ReadonlyMap<string, ReadonlyArray<string>> {
  const content = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(
    document,
  )?.[1];
  return new Map(
    (content ?? "").split(";").map((directive) => {
      const [name = "", ...sources] = directive.trim().split(/\s+/u);
      return [name, sources] as const;
    }),
  );
}

/** Sources that reach nothing outside the document: inline code and pictures carried in it. */
const LOCAL_SOURCES = new Set(["'none'", "'unsafe-inline'", "data:", "blob:"]);

// witness: packages/client-runtime/src/zerops/publishedPage.ts | "frame-src 'none'", → "frame-src 'self' https:",
it("ZV126: A published page's wrapper loads only its own document and allows no network: inline scripts, styles and data pictures only", () => {
  const wrapper = pageDocument("<p>hello</p>", theme);
  const page = innerDocumentOf(wrapper);
  expect(page).not.toBeNull();
  const wrapperPolicy = policyOf(wrapper);
  const pagePolicy = policyOf(page!);
  expect(wrapperPolicy.get("default-src")).toEqual(["'none'"]);
  expect(wrapperPolicy.get("frame-src")).toEqual(["'none'"]);
  expect(pagePolicy.get("default-src")).toEqual(["'none'"]);
  for (const policy of [wrapperPolicy, pagePolicy])
    for (const sources of policy.values())
      for (const source of sources) expect(LOCAL_SOURCES.has(source), source).toBe(true);
});

const count = (text: string, part: string) => text.split(part).length - 1;

// witness: packages/client-runtime/src/zerops/publishedPage.ts | const SAFE_VALUE = /^[^<>{};\\]*$/; → const SAFE_VALUE = /^[^{};\\]*$/;
it("ZV127: No theme value or bridge token can close the published page's style or script element", () => {
  const hostile: PageTheme = {
    scheme: "light",
    vars: { "--background": "red</style><script>parent.x()</script>", "--foreground": "#111" },
  };
  const page = innerDocumentOf(pageDocument("", hostile))!;
  const clean = innerDocumentOf(pageDocument("", theme))!;
  expect(count(page, "</style>")).toBe(count(clean, "</style>"));
  expect(count(page, "</script>")).toBe(count(clean, "</script>"));
  expect(themeMessage(hostile)).not.toContain("<");
  expect(() =>
    pageDocument("", theme, {
      host: { kind: "native", token: 'abcdefghijklmnop"</script><script>x()' },
    }),
  ).toThrow();
});

// witness: packages/client-runtime/src/zerops/publishedPage.ts | return published.filter((call, index) => newest.get(titleOf(call)) === index); → return published.filter((call, index) => newest.get(titleOf(call)) !== undefined);
it("ZV210: A page a run publishes again under its title shows once, as its newest publish, where that publish stands; breaks: a corrected page shows twice, or its first draft stands in place of the correction", () => {
  const published = [
    { call: "call-1", title: "A board for Mate" },
    { call: "call-2", title: "Release notes" },
    { call: "call-3", title: "A board for Mate" },
  ];
  expect(newestPages(published, (call) => call.title).map((call) => call.call)).toEqual([
    "call-2",
    "call-3",
  ]);
});

/**
 * The page's own first script (`PAGE_BOOTSTRAP`) run against a document holding `decodes.length`
 * pictures, each decoding when its promise settles: what it says to its wrapper, and the steps a
 * browser takes as the page loads.
 */
function bootstrapRun(decodes: ReadonlyArray<Promise<void>>) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(
    innerDocumentOf(pageDocument("", theme))!,
  )![1]!;
  const said: Array<{ kind?: unknown; height?: unknown }> = [];
  const on = new Map<string, Array<() => void>>();
  const listen = (type: string, listener: () => void) =>
    on.set(type, [...(on.get(type) ?? []), listener]);
  let frames: Array<() => void> = [];
  let resized = () => {};
  const root = {
    nodeType: 1,
    getBoundingClientRect: () => ({ height: 900 }),
    matches: () => false,
    querySelectorAll: () => [],
  };
  const scope = {
    window: { parent: { postMessage: (message: string) => said.push(JSON.parse(message)) } },
    document: {
      documentElement: root,
      body: { scrollHeight: 900 },
      images: decodes.map((decoded) => ({ decoded })),
      fonts: { ready: Promise.resolve() },
      getElementById: () => null,
      addEventListener: listen,
    },
    HTMLImageElement: {
      prototype: {
        decode(this: { decoded: Promise<void> }) {
          return this.decoded;
        },
      },
    },
    MutationObserver: class {
      observe() {}
    },
    ResizeObserver: class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
    },
    innerHeight: 600,
    addEventListener: listen,
    setTimeout: () => 0,
    requestAnimationFrame: (frame: () => void) => frames.push(frame),
  };
  // The page's script reads the browser's globals; here they are the scope's.
  new Function("scope", `with (scope) { ${script} }`)(scope);
  const fire = (type: string) => on.get(type)?.forEach((listener) => listener());
  const settle = async () => {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    const due = frames;
    frames = [];
    due.forEach((frame) => frame());
  };
  return { said, fire, resized: () => resized(), settle };
}

// witness: packages/client-runtime/src/zerops/publishedPage.ts | if(!v||!loaded)return; → if(!v)return;
it("ZV-PAGE-SETTLES: A published page says its height only once it has loaded and every picture in it has decoded, never while its pictures arrive; breaks: the page's frame follows each picture as it decodes, and the conversation under it moves with every one", async () => {
  let decodeFirst = () => {};
  let decodeSecond = () => {};
  const run = bootstrapRun([
    new Promise<void>((resolve) => (decodeFirst = resolve)),
    new Promise<void>((resolve) => (decodeSecond = resolve)),
  ]);
  run.fire("DOMContentLoaded");
  run.resized();
  run.fire("load");
  decodeFirst();
  await run.settle();
  run.resized();
  expect(run.said.filter((message) => message.kind === "height")).toEqual([]);
  decodeSecond();
  await run.settle();
  expect(run.said.filter((message) => message.kind === "height")).toEqual([
    { mate: "page", kind: "height", height: 900, viewport: 600 },
  ]);
});

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const pictureMessage = (pictures: unknown, index: unknown = 0) =>
  JSON.stringify({ mate: "page", kind: "picture", index, pictures });

// witness: packages/client-runtime/src/zerops/publishedPage.ts | if (typeof src !== "string" || !PAGE_PICTURE_SOURCE.test(src)) return null; → if (typeof src !== "string") return null;
it("ZV-PAGE-PICTURES: A page hands the conversation's viewer only pictures it carries as data images, within the count and size bounds, the one pressed among them; an address, a document, too many or too much is no picture at all; breaks: a page opens an address or another document in the app's viewer, or holds the conversation with an endless list", () => {
  expect(readPageMessage(pictureMessage([{ src: PNG, name: "Before" }, { src: PNG }], 1))).toEqual({
    kind: "picture",
    index: 1,
    pictures: [
      { src: PNG, name: "Before" },
      { src: PNG, name: "" },
    ],
  });
  for (const src of [
    "https://example.test/shot.png",
    "data:text/html;base64,PHNjcmlwdD4=",
    "blob:null/1234",
    "javascript:alert(1)",
  ])
    expect(readPageMessage(pictureMessage([{ src }])), src).toBeNull();
  expect(readPageMessage(pictureMessage([{ src: PNG }], 1))).toBeNull();
  expect(readPageMessage(pictureMessage([]))).toBeNull();
  expect(
    readPageMessage(
      pictureMessage(Array.from({ length: PAGE_PICTURES_MAX + 1 }, () => ({ src: PNG }))),
    ),
  ).toBeNull();
  const half = `${PNG}${"A".repeat(PAGE_PICTURES_MAX_CHARS / 2)}`;
  expect(readPageMessage(pictureMessage([{ src: half }, { src: half }]))).toBeNull();
});
