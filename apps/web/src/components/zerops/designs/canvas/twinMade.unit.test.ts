import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import { chosenIn, createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const TWIN = `<p class="shrink-0 w-fit">Text</p>`;
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;

/**
 * A canvas on one page, its elements named as a Mate names them; `made`: the ids of those another
 * person put in earlier, by their place (`s:<seat>:<clock>:<n>`).
 */
const canvasOn = (text: string, made: ReadonlyArray<string | undefined> = []) => {
  const told = mateNamedFiles()(HOME, text);
  const source: DesignSource = {
    path: "app/design/invite",
    state: "live",
    files: new Map([[HOME, { ...told, ids: told.ids!.map((id, at) => made[at] ?? id) }]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 5 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  return store;
};

/** Each element's id with its own markup, in the page's order. */
const standing = (store: ReturnType<typeof canvasOn>) => {
  const file = store.getState().files.get(HOME)!;
  const tree = readScreen(file.text);
  return elementOrder(tree).map((node, at) => {
    const [from, to] = tree.nodes.get(node)!.range;
    return [file.ids![at], file.text.slice(from, to)] as const;
  });
};

/** What stands selected, by its ids. */
const chosenIds = (store: ReturnType<typeof canvasOn>) => {
  const { selection, files } = store.getState();
  const file = files.get(HOME)!;
  const order = elementOrder(readScreen(file.text));
  return selection.kind === "nodes"
    ? selection.nodes.map((node) => file.ids![order.indexOf(node)])
    : [];
};

const treeNow = (store: ReturnType<typeof canvasOn>) =>
  readScreen(store.getState().files.get(HOME)!.text);
const chosen = (store: ReturnType<typeof canvasOn>) => {
  const { selection } = store.getState();
  return selection.kind === "nodes" ? selection.nodes : [];
};
/** The page's first element of a tag. */
const first = (store: ReturnType<typeof canvasOn>, tag: string) =>
  elementOrder(treeNow(store)).find((node) => treeNow(store).nodes.get(node)!.tag === tag)!;
const CARD = [
  '<main class="flex gap-2">',
  '  <div class="card">',
  "    <p>Text</p>",
  "  </div>",
  "</main>",
];

// witness: apps/web/src/components/zerops/designs/designSession.ts | : pageNow(screen.file, page, [step]); → : pageNow(screen.file, page, [{ ...step, seat: "", clock: 0 }]);
it("CNV-TWINMADE: What a person makes beside an identical twin is what stands chosen, typed into, moved and deleted, by the ids its ops gave it, never by a likeness: a text before, after or between twins, a card's copy, a paste of two beside their original; breaks: Ana places a text before an untouched twin, types, and her words go into the twin", () => {
  const cases: ReadonlyArray<{
    lines: ReadonlyArray<string>;
    made?: ReadonlyArray<string>;
    make: (store: ReturnType<typeof canvasOn>) => ScreenEdit;
    words: boolean;
  }> = [
    // A new text before its twin, after it, between two.
    {
      lines: [TWIN],
      make: (store) => ({ kind: "insert", parent: treeNow(store).body, index: 0, html: TWIN }),
      words: true,
    },
    {
      lines: [TWIN],
      make: (store) => ({ kind: "insert", parent: treeNow(store).body, index: 1, html: TWIN }),
      words: true,
    },
    {
      lines: [TWIN, TWIN],
      make: (store) => ({ kind: "insert", parent: treeNow(store).body, index: 1, html: TWIN }),
      words: true,
    },
    // Right before a text Ana put in at the same place a moment earlier: both are put in after
    // the same element, and the order of their steps says which stands first.
    {
      lines: [TWIN],
      made: ["s:ana:1:0"],
      make: (store) => ({ kind: "insert", parent: treeNow(store).body, index: 0, html: TWIN }),
      words: true,
    },
    // ⌘D on a card: its copy right after it.
    {
      lines: CARD,
      make: (store) => ({ kind: "duplicate", nodes: [first(store, "div")] }),
      words: false,
    },
    {
      lines: CARD,
      make: (store) => ({
        kind: "insert",
        parent: first(store, "main"),
        index: 0,
        html: '<div class="card">\n  <p>Text</p>\n</div>',
      }),
      words: false,
    },
    {
      lines: CARD,
      make: (store) => ({
        kind: "insert",
        parent: first(store, "main"),
        index: 1,
        html: '<div class="card">\n  <p>Text</p>\n</div>',
      }),
      words: false,
    },
    {
      lines: [
        '<main class="flex">',
        '  <div class="card">',
        '    <div class="card">',
        "      <p>Text</p>",
        "    </div>",
        "  </div>",
        "</main>",
      ],
      make: (store) => ({
        kind: "duplicate",
        nodes: [
          elementOrder(treeNow(store)).filter(
            (n) => treeNow(store).nodes.get(n)!.tag === "div",
          )[1]!,
        ],
      }),
      words: false,
    },
    {
      lines: ['<main class="flex">', `  ${TWIN}${TWIN}`, "</main>"],
      make: (store) => ({
        kind: "duplicate",
        nodes: [first(store, "p")],
      }),
      words: true,
    },
    {
      lines: ['<main class="flex">', `  ${TWIN}`, "</main>"],
      make: (store) => ({
        kind: "insert",
        parent: first(store, "main"),
        index: 0,
        html: `${TWIN}\n${TWIN}`,
      }),
      words: true,
    },
    // A paste of two texts right after their original.
    {
      lines: ['<main class="flex">', `  ${TWIN}`, "</main>"],
      make: (store) => ({
        kind: "insert",
        parent: first(store, "main"),
        index: 1,
        html: `${TWIN}${TWIN}`,
      }),
      words: true,
    },
  ];
  for (const { lines, made, make, words } of cases) {
    const store = canvasOn(page(...lines), made);
    const before = standing(store);
    const was = new Map(before);
    const applied = store.getState().edit(HOME, make(store))!;
    // What is new, by the ids it stands with; what stands inside one of them comes with it.
    const all = standing(store).flatMap(([id]) => (id === undefined || was.has(id) ? [] : [id]));
    const idOf = (node: NodeId) =>
      store.getState().files.get(HOME)!.ids![elementOrder(treeNow(store)).indexOf(node)]!;
    const fresh = all.filter((id) => {
      const node = elementOrder(treeNow(store))[
        store.getState().files.get(HOME)!.ids!.indexOf(id)
      ]!;
      return !all.includes(idOf(treeNow(store).nodes.get(node)!.parent!));
    });
    expect(fresh.length).toBeGreaterThan(0);
    // The new ones stand chosen, in the selection and in what the edit hands on alike.
    expect(chosenIds(store)).toEqual(fresh);
    expect(applied.ids).toEqual(fresh);
    expect(chosenIn(store.getState().files.get(HOME), applied)).toEqual(chosen(store));
    // Its names and its ids say the same elements: one edit, one answer.
    expect(applied.selection).toEqual(chosen(store));
    /** Every element that stood before stands as it was; what holds them takes what comes in. */
    const untouched = () => {
      const now = new Map(standing(store));
      for (const [id, html] of before)
        if (!/^<(body|main)\b/.test(html)) expect([id, now.get(id)]).toEqual([id, html]);
    };

    // Typed into, the new one takes the words, the older ones none.
    if (words) {
      for (const node of chosen(store))
        store.getState().edit(HOME, { kind: "words", node, runs: ["Fresh bread"] });
      untouched();
      expect(fresh.map((id) => new Map(standing(store)).get(id))).toEqual(
        fresh.map(() => TWIN.replace(">Text<", ">Fresh bread<")),
      );
      store.getState().select({
        kind: "nodes",
        screen: HOME,
        nodes: elementOrder(treeNow(store)).filter((_, at) =>
          fresh.includes(store.getState().files.get(HOME)!.ids![at]!),
        ),
      });
    }

    // Moved to the page's end, the new ones go there and the older ones keep their places.
    const tree = treeNow(store);
    store.getState().edit(HOME, {
      kind: "move",
      nodes: [...chosen(store)],
      parent: tree.body,
      index: tree.nodes.get(tree.body)!.children.length,
    });
    expect(chosenIds(store)).toEqual(fresh);
    untouched();
    expect(
      treeNow(store)
        .nodes.get(treeNow(store).body)!
        .children.slice(-fresh.length)
        .map(
          (node) =>
            store.getState().files.get(HOME)!.ids![elementOrder(treeNow(store)).indexOf(node)],
        ),
    ).toEqual(fresh);

    // Deleted, the new ones alone go.
    store.getState().edit(HOME, { kind: "remove", nodes: [...chosen(store)] });
    expect(standing(store).map(([id]) => id)).toEqual(before.map(([id]) => id));
    untouched();
  }
});
