import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";

import { createDesignSession, type FramePort } from "../designSession";
import type { ToFrame } from "../frame/protocol";
import type { DesignSource } from "../source";
import { valueChange } from "../system/variables.logic";

const THEME = `@theme {\n  --color-sky: #bae6fd;\n  --color-pine: #14532d;\n}\n`;
const page = (title: string, uses: string) =>
  `<title>${title}</title>\n<body>\n  <main class="${uses} p-4">${title}</main>\n</body>\n`;

/** A canvas of three pages, two in the sky's colour, each frame telling what it was sent. */
const canvas = () => {
  const told = mateNamedFiles();
  const source: DesignSource = {
    path: "app/design/lodge",
    state: "live",
    files: new Map([
      ["theme.css", told("theme.css", THEME)],
      ["home.html", told("home.html", page("Home", "bg-sky"))],
      ["rooms.html", told("rooms.html", page("Rooms", "bg-sky"))],
      ["about.html", told("about.html", page("About", "bg-pine"))],
    ]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  const sent = new Map<string, Array<Extract<ToFrame, { kind: "carried" }>>>();
  for (const screen of ["home.html", "rooms.html", "about.html"]) {
    sent.set(screen, []);
    const port: FramePort = {
      post: (message) => {
        if (message.kind === "carried") sent.get(screen)!.push(message);
      },
      hit: () => Promise.resolve([]),
      looks: () => Promise.resolve([]),
      page: () => Promise.resolve(null),
      still: () => Promise.resolve(null),
      focus: () => {},
      typing: () => () => {},
      drawn: () => null,
    };
    store.getState().registerFrame(screen, port);
  }
  return { store, sent };
};
const shown = (one: Extract<ToFrame, { kind: "carried" }> | undefined) =>
  one === undefined ? undefined : Object.values(one.looks ?? {}).map((set) => set["--color-sky"]);

// witness: apps/web/src/components/zerops/designs/designSession.ts |         ...new Set([...heardTones.values()].flatMap(({ awake }) => [...awake.keys()])), →         ...new Set<string>(),
it("CNV-TONEHEARD: A theme's value another person drags shows on every page here that uses it, each person's apart, never on a page that does not; let go into a change it is held until that page draws anew, a moment at most; broken off or gone, it goes; breaks: Ben drags the sky's hue and Ana's pages stand still until he lets go, then jump", () => {
  const { store, sent } = canvas();
  store.getState().setViewport({ width: 1600, height: 900 });
  store.getState().setView({ x: 0, y: 0, zoom: 0.13 });
  // Three values of Ben's as he drags.
  for (const value of ["#7dd3fc", "#60c5fa", "#38bdf8"])
    store.getState().hearTone("ben", { name: "--color-sky", theme: null, value, kept: false });
  store.getState().hearTone("mira", {
    name: "--color-sky",
    theme: null,
    value: "#0ea5e9",
    kept: false,
  });
  const last = (screen: string) => sent.get(screen)!.at(-1);
  // Far out, every page in sight: those it shows on come live, one more with each value heard, and
  // stand over their pictures while it goes.
  expect(store.getState().toned.toSorted()).toEqual(["home.html", "rooms.html"]);
  expect([shown(last("home.html")), shown(last("rooms.html"))]).toEqual([["#0ea5e9"], ["#0ea5e9"]]);
  expect([...new Set(sent.get("home.html")!.map((one) => one.who))]).toEqual([
    "ben\u0000tone",
    "mira\u0000tone",
  ]);
  expect(sent.get("about.html")).toEqual([]);
  // Let go into a change: held until the page draws that change.
  store.getState().hearTone("ben", {
    name: "--color-sky",
    theme: null,
    value: "#38bdf8",
    kept: true,
  });
  expect(typeof last("home.html")?.landing).toBe("number");
  // Broken off: gone at once.
  store.getState().hearTone("mira", null);
  expect([last("home.html")?.who, last("home.html")?.looks]).toEqual(["mira\u0000tone", {}]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |               const kept = get().files.get(THEME_FILE)?.text !== themeAtTone; →               const kept = true;
it("CNV-TONESAID: The theme's value a person drags is told for the room as it goes, and as let go into a change where the theme changed in the same moment, broken off where it did not; breaks: Ana closes the colour picker with Escape and the others' pages keep her colour until it times out, as if she had set it", async () => {
  const { store } = canvas();
  const drag = (value: string | null) => store.getState().previewToken("--color-sky", null, value);
  drag("#7dd3fc");
  drag("#38bdf8");
  expect(store.getState().handTone).toEqual({
    name: "--color-sky",
    theme: null,
    value: "#38bdf8",
    ended: null,
  });
  drag(null);
  await Promise.resolve();
  expect(store.getState().handTone?.ended).toBe("dropped");
  drag("#0ea5e9");
  store.getState().changeDesign({ files: [valueChange("--color-sky", null, "#0ea5e9")] });
  drag(null);
  await Promise.resolve();
  expect(store.getState().handTone?.ended).toBe("kept");
});
