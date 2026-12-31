import type { Op, OpStep } from "@t3tools/shared/design/ops";
import { assert, it } from "@effect/vitest";

import {
  agentCalled,
  changedAfter,
  goneWith,
  keptLines,
  remadeAfter,
  wroteWhole,
} from "./designSteps.ts";

const PART = "parts/button.html";
const BUTTON = "s:id-Juno:13:1";
const nameOf = (key: string) => (key === "k" ? PART : null);

// witness: apps/server/src/zerops/design/designSteps.ts |   ops.some((op) => op.op === "delete" || op.op === "drop"); →   ops.length > 0;
it("DG-CHANGEDTOLD: An agent's page another's agent changed without reading it, every element left standing (one class of a component), is told as changed since it wrote it; one that took elements away is told as written whole; breaks: an agent told its page was written whole in place of its own writes it again over the other's one-class change", () => {
  const oneClass: ReadonlyArray<Op> = [
    { op: "class", id: BUTTON, name: "rounded-full", to: true, from: false },
    { op: "class", id: BUTTON, name: "rounded-md", to: false, from: true },
  ];
  const takenAway = [
    { op: "delete", id: BUTTON, was: "<button></button>", ids: [], parent: "body", after: null },
  ] as unknown as ReadonlyArray<Op>;
  assert.deepStrictEqual([wroteWhole(oneClass), wroteWhole(takenAway)], [false, true]);
  assert.deepStrictEqual(
    keptLines(
      { k: { who: [], cut: false, removal: false, changed: ["another Mate's agent"] } },
      nameOf,
    ),
    [
      "Another Mate's agent changed parts/button.html since you wrote it. Read it before you write it again.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |           `On ${page} your write changed what ${over.join(" and ")} changed there, and yours stands. If you meant to keep theirs, put it back.`, →           `On ${page} your write changed what ${over.join(" and ")} changed after you read the page, and yours stands. If you meant to keep theirs, put it back.`,
it("DG-OVERUNREAD: An agent whose write changed what another's agent changed is told so without a reading it may never have made; breaks: an agent that never read the page is told it read it, and trusts a reading it does not have", () => {
  assert.deepStrictEqual(
    keptLines({ k: { who: [], cut: false, removal: false, over: ["Mira's agent"] } }, nameOf),
    [
      "On parts/button.html your write changed what Mira's agent changed there, and yours stands. If you meant to keep theirs, put it back.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts | ): string => (mate === own ? OWN_CONVERSATION : `${called.get(mate) ?? "another Mate"}'s agent`); → ): string => (mate === own ? OWN_CONVERSATION : `${called.get(mate) ?? "Another Mate"}'s agent`);
it("DG-AGENTCALLED: Another's agent is named to an agent by its Mate's name where known here, as another conversation of its own for this Mate's, else as another Mate's in the middle of a sentence; breaks: a line says “what Another Mate's agent changed”", () => {
  const called = new Map([["id-Mira", "Mira"]]);
  assert.deepStrictEqual(
    [
      agentCalled("id-Mira", "id-Juno", called),
      agentCalled("id-Juno", "id-Juno", called),
      agentCalled("id-Elsewhere", "id-Juno", called),
    ],
    ["Mira's agent", "another conversation of yours", "another Mate's agent"],
  );
  assert.deepStrictEqual(
    keptLines(
      {
        k: {
          who: [],
          cut: false,
          removal: false,
          over: [agentCalled("id-Elsewhere", "id-Juno", called)],
        },
      },
      nameOf,
    ),
    [
      "On parts/button.html your write changed what another Mate's agent changed there, and yours stands. If you meant to keep theirs, put it back.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |               ? `${upperFirst(wroteGone.by)} took away ${wroteGone.page}; what you wrote stands as a new page.` →               ? `${wroteGone.page} was written.`
it("DG-GONETOLD: An agent whose write met a page another had taken away hears what became of it: made anew where an agent took it away, made anew where it had been moved on, not gone in where a person took it away; the one who took a page away or moved it on hears that it was made again there; breaks: an agent's page made anew or refused is said to nobody, and the one who took it away believes it gone", () => {
  const word = (one: object) => ({ k: { who: [], cut: false, removal: false, ...one } });
  assert.deepStrictEqual(
    [
      keptLines(
        word({ wroteGone: { by: "Mira's agent", page: "plans.html", stands: true } }),
        () => null,
      ),
      keptLines(
        word({
          wroteGone: {
            by: "another conversation of yours",
            page: "home.html",
            to: "pJuno7.html",
            stands: true,
          },
        }),
        () => null,
      ),
      keptLines(word({ wroteGone: { by: "Ana", page: "plans.html", stands: false } }), () => null),
      keptLines(word({ remade: { by: "Juno's agent", page: "plans.html" } }), () => null),
      keptLines(
        word({
          remade: { by: "another conversation of yours", page: "home.html", to: "pJuno7.html" },
        }),
        () => null,
      ),
    ],
    [
      ["Mira's agent took away plans.html; what you wrote stands as a new page."],
      ["home.html had been moved to pJuno7.html; your write made it anew."],
      ["Ana took away plans.html, and that stands; what you wrote there did not go in."],
      ["Juno's agent made plans.html anew after you took it away."],
      ["Another conversation of yours made home.html again after you moved it to pJuno7.html."],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     if (drop === undefined || conversation === undefined || drop.by?.kind === "person") return []; →     if (drop === undefined) return [];
it("DG-REMADE: A page a conversation here took away or moved on, made again at that name by another Mate's agent or another conversation, is told to the conversation that took it away, once, with where it moved it; never one a person took away, nor its own making; breaks: the agent that removed a page believes it gone while another's page stands under its name", () => {
  const PAGE = "<!doctype html>\n<html><body><p>x</p></body></html>\n";
  const drop = (seat: string, clock: number, file: string): OpStep => ({
    seat,
    clock,
    file,
    ops: [{ op: "drop", file, was: PAGE }],
  });
  const make = (seat: string, clock: number, file: string, text = PAGE): OpStep => ({
    seat,
    clock,
    file,
    ops: [{ op: "make", file, text }],
  });
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
  const steps = [
    { step: drop("id-Juno", 5, "plans.html"), conversation: "c2" },
    { step: drop("id-Juno", 7, "home.html"), conversation: "c1" },
    { step: make("id-Juno", 7, "pJuno7.html"), conversation: "c1" },
    { step: drop("id-Juno", 8, "notes.html"), by: ana },
    { step: make("id-Mira", 9, "plans.html", "<p>Mira</p>") },
    { step: make("id-Juno", 10, "home.html", "<p>mem</p>"), conversation: "c3" },
    { step: make("id-Mira", 11, "notes.html", "<p>n</p>") },
  ];
  const came = steps.slice(4).map((one) => ({ ...one, at: 0 }));
  const told = new Set<string>();
  const hand = ({ step }: { readonly step: OpStep }) =>
    step.seat === "id-Juno" ? "another conversation of yours" : "Mira's agent";
  const first = remadeAfter(came, steps, "id-Juno", hand, told, 0);
  assert.deepStrictEqual(
    [
      first.map(({ conversation, word }) => [conversation, word]),
      remadeAfter(came, steps, "id-Juno", hand, told, 0),
    ],
    [
      [
        ["c2", { by: "Mira's agent", page: "plans.html" }],
        ["c1", { by: "another conversation of yours", page: "home.html", to: "pJuno7.html" }],
      ],
      [],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |       if (its.some(({ step: other }) => other.ops.some((op) => op.op === "make"))) return []; →       return [];
it("DG-GONEWITH: A page another took away is told, once, to each conversation here whose change of it went with it, by what it did there (added to it, or changed it); never to its maker (told as the maker), or to the one that took it away; breaks: Juno's agent added a line to plans.html, Mira's agent took the page away, and Juno's agent believes its line stands", () => {
  const PAGE = "<!doctype html>\n<html><body><p>x</p></body></html>\n";
  const step = (seat: string, clock: number, file: string, ops: OpStep["ops"]): OpStep => ({
    seat,
    clock,
    file,
    ops,
  });
  const make = step("id-Juno", 1, "plans.html", [{ op: "make", file: "plans.html", text: PAGE }]);
  const line = step("id-Juno", 3, "plans.html", [
    { op: "insert", id: "s:id-Juno:3:0", parent: "body", after: null, html: "<p>Line</p>" },
  ]);
  const look = step("id-Juno", 4, "plans.html", [
    { op: "class", id: "s:id-Juno:1:0", name: "red", to: true, from: false },
  ]);
  const drop = step("id-Mira", 6, "plans.html", [{ op: "drop", file: "plans.html", was: PAGE }]);
  const steps = [
    { step: make, conversation: "c0" },
    { step: line, conversation: "c1" },
    { step: look, conversation: "c2" },
    { step: drop },
  ];
  const told = new Set<string>();
  const hand = () => "Mira's agent";
  const said = goneWith([{ step: drop, at: 0 }], steps, "id-Juno", hand, told, 0);
  assert.deepStrictEqual(
    [
      said.map(({ conversation, word }) => [conversation, word.how]),
      said
        .slice(0, 1)
        .flatMap(({ word }) =>
          keptLines({ k: { who: [], cut: false, removal: false, goneWith: word } }, () => null),
        ),
      goneWith([{ step: drop, at: 0 }], steps, "id-Juno", hand, told, 0),
    ],
    [
      [
        ["c1", "added to"],
        ["c2", "changed"],
      ],
      ["Mira's agent took away plans.html, where you had added to it."],
      [],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |           along.to === undefined →           true
it("DG-MOVEDWITH: A page another moved on to a new name is told, once, to each conversation here that changed it, by what it did there and where the page stands now, its changes with it; breaks: Juno's agent changed nJuno5.html, another conversation renamed it to pJuno16.html, and Juno's agent's copy still holds nJuno5.html at its turn's end with nothing said", () => {
  const PAGE = "<!doctype html>\n<html><body><p>x</p></body></html>\n";
  const step = (seat: string, clock: number, file: string, ops: OpStep["ops"]): OpStep => ({
    seat,
    clock,
    file,
    ops,
  });
  const make = step("id-Mira", 1, "nJuno5.html", [{ op: "make", file: "nJuno5.html", text: PAGE }]);
  const words = step("id-Juno", 3, "nJuno5.html", [
    { op: "text", id: "s:id-Mira:1:0", to: "Its words", from: "x" },
  ]);
  const away = step("id-Juno", 6, "nJuno5.html", [{ op: "drop", file: "nJuno5.html", was: PAGE }]);
  const into = step("id-Juno", 6, "pJuno16.html", [
    { op: "make", file: "pJuno16.html", text: PAGE },
  ]);
  const steps = [
    { step: make },
    { step: words, conversation: "c1" },
    { step: away, conversation: "c2" },
    { step: into, conversation: "c2" },
  ];
  const said = goneWith(
    [{ step: away, at: 0, conversation: "c2" }],
    steps,
    "id-Juno",
    () => "another conversation of yours",
    new Set(),
    0,
  );
  assert.deepStrictEqual(
    said.flatMap(({ conversation, word }) => [
      conversation,
      ...keptLines({ k: { who: [], cut: false, removal: false, goneWith: word } }, () => null),
    ]),
    [
      "c1",
      "Another conversation of yours renamed nJuno5.html, where you had changed it, to pJuno16.html.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   const was = thing.last.get(one.does); →   const was = undefined;
it("DG-TOLDPASTLOOKS: Ben types in home.html's heading at Mira; another agent changes the heading's look; an agent that showed the page whole after that writes the heading with other words: his words go lawfully, and his Mate tells him once, by the hand that took them, whoever changed the look between; breaks: Ben's words go and nobody tells him, because an agent's class step stood between his typing and the write", () => {
  const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
  const h1 = "c:1:1";
  const juno = { kind: "mate" as const, id: "juno", name: "Juno" };
  const came = (seat: string, clock: number, ops: OpStep["ops"], by: DesignByOf) => ({
    step: { seat, clock, file: "home.html", ops },
    by,
    at: 0,
  });
  const typed = came(
    "mira.b",
    10,
    [{ op: "text", id: h1, from: "Home", to: "Ben43 benheadline43" }],
    ben,
  );
  const look = came(
    "fern",
    12,
    [{ op: "class", id: h1, name: "text-6xl", to: true, from: false }],
    {
      kind: "mate",
      id: "fern",
      name: "Fern",
    },
  );
  const write = came(
    "juno",
    14,
    [{ op: "text", id: h1, from: "Ben43 benheadline43", to: "Whole Juno19" }],
    juno,
  );
  const told = new Set<string>();
  const last = new Map();
  const said = [typed, look, write, write].flatMap((one) =>
    changedAfter(last, [one], "mira", told, 0),
  );
  assert.deepStrictEqual(
    said.map((one) => [one.mine.by?.name, one.after, one.by?.seat]),
    [["Ben", "both", "juno"]],
  );
});

type DesignByOf =
  | { readonly kind: "person"; readonly id: string; readonly name: string; readonly mate: string }
  | { readonly kind: "mate"; readonly id: string; readonly name: string };
