import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";
import { joinFile } from "@t3tools/shared/design/join";
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Invite</title>\n<body>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
const told = mateNamedFiles();
const source = (text: string): DesignSource => ({
  path: "app/design/invite",
  state: "live",
  files: new Map([[HOME, told(HOME, text)]]),
  assets: new Map(),
  mayEdit: true,
  order: { seat: "juno", clock: 0 },
  hands: [],
  write: () => new Promise(() => {}),
  putAsset: () => Promise.reject(new Error("no pictures here")),
});
const session = (text: string) => {
  const store = createDesignSession(source(text));
  store.getState().sync(source(text));
  return store;
};
const line = (text: string, words: string) =>
  [...readScreen(text).nodes.values()].find((node) => node.text === words)?.id;

// witness: apps/web/src/components/zerops/designs/designSession.ts | return { editingText: { ...editingText, gone: byMe ? "mine" : "theirs" }, boxes }; → return stays;
it("PPL-TYPEDLINE: The line I write in stays mine to write in while others put lines before it, and taken away by somebody it is gone, never the line that stands there next; breaks: my sentence wipes a line I never touched", () => {
  const store = session(page("Saturday", "Dress warm", "RSVP"));
  store
    .getState()
    .setEditingText({ screen: HOME, node: line(page("Saturday", "Dress warm"), "Dress warm")! });

  const later = page("Hello", "Saturday", "Dress warm", "RSVP");
  store.getState().sync(source(later));
  expect(store.getState().editingText).toMatchObject({ node: line(later, "Dress warm") });
  expect(store.getState().editingText?.gone).toBeUndefined();

  store.getState().sync(source(page("Hello", "Saturday", "RSVP")));
  expect(store.getState().editingText?.gone).toBe("theirs");
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | again.met.length === 0 && → true &&
it("PPL-BRINGBACK: A change of mine somebody else's stands in place of is offered back until I answer or the same thing changes again, whatever else changes meanwhile, and brought back it is one step of my own that leaves the rest as it is; breaks: bringing my words back takes later work with it, or an old offer writes over newer words", () => {
  const [mine, stands] = [page("Mine", "RSVP"), page("Theirs", "RSVP")];
  const offered = () => {
    const store = session(stands);
    store.getState().offerBack({
      who: "Ben",
      what: "the words",
      line: "Ben changed the words as you did, and theirs stands.",
      change: {
        file: HOME,
        theirs: stands,
        mine: joinFile(HOME, page("Both", "RSVP"), stands, mine)!.text,
      },
    });
    return store;
  };

  const store = offered();
  store.getState().sync(source(page("Theirs", "RSVP by Friday")));
  const [offer] = store.getState().offers;
  store.getState().answerOffer(offer!.id, true);
  expect(store.getState().files.get(HOME)?.text).toBe(page("Mine", "RSVP by Friday"));
  expect(store.getState().offers).toEqual([]);
  store.getState().undoChange();
  expect(store.getState().files.get(HOME)?.text).toBe(page("Theirs", "RSVP by Friday"));

  const again = offered();
  again.getState().sync(source(page("Newer", "RSVP")));
  expect(again.getState().offers).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | set(offers.length === 0 ? { offers, brought: null } : { offers }); → set({ offers });
it("PPL-BROUGHTBACK: Somebody bringing the design back to what it was is said to me by name for as long as something of mine that went with it is offered back, whatever else is said meanwhile, and goes once I answered; breaks: the page changes under the line I write and I am told only that my words did not stand", () => {
  const [mine, stands] = [page("Mine", "RSVP"), page("Theirs", "RSVP")];
  const store = session(page("Before", "RSVP"));
  const ben = { kind: "person", id: "ben", name: "Ben" } as const;
  const back = "2026-12-01T09:00:00.000Z";
  const brought = { file: HOME, text: stands, revision: "b", by: "project", who: [ben], back };
  store.getState().sync({ ...source(stands), files: new Map([[HOME, brought as DesignText]]) });
  store.getState().offerBack({
    who: "Ben",
    what: "the words",
    line: "Ben changed the words as you did, and theirs stands.",
    change: { file: HOME, theirs: stands, mine },
  });
  expect(store.getState().brought).toMatch(/^Ben brought the design back as it was .+\.$/u);
  store.getState().answerOffer(store.getState().offers[0]!.id, false);
  expect(store.getState().brought).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | ? (change.typing !== undefined && last.typing === change.typing) || → ? false ||
it("PPL-TYPINGSTEP: However often one typing is saved while its field is open, Undo takes all of it back in one step, and what somebody else changed meanwhile in another line stays and shows at once; breaks: taking back a sentence takes as many presses as I paused in it", () => {
  const between = "The garden is open from noon until the last lamp goes out by the gate";
  const invite = (day: string, last: string) => page(day, between, last);
  const store = session(invite("Saturday", "RSVP"));
  const type = (typing: number, words: string) =>
    store.getState().changeDesign({
      screen: {
        file: HOME,
        edits: [{ kind: "words", node: line(page("Saturday"), "Saturday")!, runs: [words] }],
      },
      typing,
    });
  type(1, "Sunday");
  type(1, "Sunday, at noon");
  type(2, "Sunday, at one");
  store.getState().sync(source(invite("Saturday", "RSVP to Ana")));
  store.getState().undoChange();
  // My first typing still waits: its line stands as I typed it, the other line as it is now.
  expect(store.getState().files.get(HOME)?.text).toBe(invite("Sunday, at noon", "RSVP to Ana"));
  store.getState().undoChange();
  expect(store.getState().files.get(HOME)?.text).toBe(invite("Saturday", "RSVP to Ana"));
});

// witness: apps/web/src/components/zerops/designs/designSession.ts | one.step.file === was → false
it("PPL-NEWNAME: When another person's new screen took the name mine was made under, what I have open, selected and on its way stays with my screen under its new name, and Undo with it; breaks: the text I add next lands in the other person's screen", () => {
  const NEW = "screen-3.html";
  const [mine, theirs] = [page("Mine"), page("Theirs")];
  const design = (files: Readonly<Record<string, Partial<DesignText> & { text: string }>>) => ({
    ...source(page("Home")),
    files: new Map(
      Object.entries(files).map(([file, one]) => [file, { ...told(file, one.text), ...one }]),
    ),
  });
  const first = told(NEW, mine);
  const store = createDesignSession(design({ [NEW]: first }));
  store.getState().sync(design({ [NEW]: first }));
  const node = line(mine, "Mine")!;
  store.getState().select({ kind: "nodes", screen: NEW, nodes: [node] });
  store.getState().setEditingText({ screen: NEW, node });
  store.getState().edit(NEW, { kind: "words", node, runs: ["Mine still"] });

  store
    .getState()
    // The Mate renames the page; its elements keep their ids.
    .sync(
      design({
        [NEW]: { text: theirs },
        "screen-4.html": { text: mine, was: NEW, ...(first.ids ? { ids: first.ids } : {}) },
      }),
    );
  const state = store.getState();
  expect([...state.files].map(([file, { text }]) => [file, text])).toEqual([
    ["screen-4.html", page("Mine still")],
    [NEW, theirs],
  ]);
  expect(state.selection).toMatchObject({ screen: "screen-4.html", nodes: [node] });
  expect(state.editingText).toMatchObject({ screen: "screen-4.html", node });
  state.undoChange();
  expect(store.getState().files.get("screen-4.html")?.text).toBe(mine);
  expect(store.getState().files.get(NEW)?.text).toBe(theirs);
});

/** Home with the elements given, each named by the id given, as a Mate names them. */
const named = (elements: ReadonlyArray<readonly [id: string, html: string]>) => {
  const text = `<title>Invite</title>\n<body>\n${elements.map(([, html]) => `  ${html}\n`).join("")}</body>\n`;
  return {
    ...source(text),
    files: new Map([
      [
        HOME,
        {
          file: HOME,
          revision: elements.map(([id]) => id).join("."),
          text,
          ids: elements.map(([id]) => id),
        },
      ],
    ]),
  };
};
const HEADING = ["h", "<h1>Saturday</h1>"] as const;
const BOX = [
  "b1",
  `<div class="absolute left-[10px] top-[20px] size-10 bg-red-500" data-name="Box"></div>`,
] as const;
const CARD = [
  "b2",
  `<div class="absolute left-[90px] top-[20px] size-10 bg-sky-500" data-name="Card"></div>`,
] as const;
const NEW = ["n", "<p>Dress warm</p>"] as const;
const deletedOffer = {
  who: "Ana",
  what: "2 things, which Ana deleted",
  line: "Ana deleted 2 things, which you changed.",
  press: "Bring them back",
  change: {
    file: HOME,
    theirs: named([HEADING]).files.get(HOME)!.text,
    mine: named([HEADING, BOX, CARD]).files.get(HOME)!.text,
  },
  deleted: ["b1", "b2"],
};

// witness: apps/web/src/components/zerops/designs/designSession.ts |   return deleted.every((id) => file.ids?.includes(id) === true); →   return deleted.some((id) => file.ids?.includes(id) === true);
it("PPL-BACKSTANDS: A note that Ana deleted things I changed stays while some of them are still gone, and goes by itself once all of them stand on the page again, whoever brought them back and whatever else changed meanwhile; breaks: the note goes with the first thing back and the other is lost unseen, or it stays over things that stand again", () => {
  const store = createDesignSession(named([HEADING]));
  store.getState().sync(named([HEADING]));
  store.getState().offerBack(deletedOffer);
  store.getState().sync(named([HEADING, BOX, NEW]));
  expect(store.getState().offers.map((offer) => offer.line)).toEqual([deletedOffer.line]);
  store.getState().sync(named([HEADING, BOX, CARD, NEW]));
  expect(store.getState().offers).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |         if (standsAgain(offer, get().files) || !bringsBack(offer, get().files)) return; →         if (standsAgain(offer, get().files)) return;
it("PPL-BACKLATELOOK: My change offered back when the page holds it again already (what set it otherwise was taken back before the offer came) is never shown, and an offer still shown goes once the page holds it; breaks: Ben is offered his nudge back though Ana's spread over it was taken back and his value stands (all 116 #u1a)", () => {
  const [mine, theirs] = [page("Mine", "RSVP"), page("Theirs", "RSVP")];
  const offer = {
    who: "Ana",
    what: "the words",
    line: "Ana changed the words after you.",
    change: { file: HOME, theirs, mine },
  };
  const late = session(mine);
  late.getState().offerBack(offer);
  expect(late.getState().offers).toEqual([]);
  const shown = session(theirs);
  shown.getState().offerBack(offer);
  expect(shown.getState().offers.map((one) => one.line)).toEqual([offer.line]);
  shown.getState().sync(source(mine));
  expect(shown.getState().offers).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/designSession.ts |         if (standsAgain(offer, get().files) || !bringsBack(offer, get().files)) return; →         if (false) return;
it("PPL-BACKLATE: A note that Ana deleted things I changed, told when she had already brought them back, is never shown; breaks: I am offered to bring back what stands on the page, and the press puts a second one in", () => {
  const store = createDesignSession(named([HEADING, BOX, CARD]));
  store.getState().sync(named([HEADING, BOX, CARD]));
  store.getState().offerBack(deletedOffer);
  expect(store.getState().offers).toEqual([]);
});
