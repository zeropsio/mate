import { expect, it } from "vite-plus/test";

import { readScreen } from "../tree.ts";
import {
  conditionEdits,
  conditionFields,
  conditionHolds,
  conditionOf,
  keepsMemory,
  newFieldName,
  pressTaken,
  readMemoryName,
  staysExplained,
} from "./conditions.ts";
import { screenOf } from "./play.ts";

const attributes = (record: Record<string, string>) => new Map(Object.entries(record));

// witness: packages/shared/src/design/io/conditions.ts | return met !== condition.not; → return met;
it("DIO-PLAYIF: A condition names a field alone or with a value, and holds when that field is given anything (filled in, ticked, pressed) or the value named, in any case; data-if-not holds when it does not", () => {
  const email = conditionOf(attributes({ "data-if": "email" }))!;
  expect(email).toEqual({ name: "email", value: null, not: false });
  expect(conditionHolds(email, ["ana@hearth.example"])).toBe(true);
  expect(conditionHolds(email, ["  "])).toBe(false);
  expect(conditionHolds(email, [])).toBe(false);
  const pro = conditionOf(attributes({ "data-if": "plan = Pro" }))!;
  expect(pro).toEqual({ name: "plan", value: "Pro", not: false });
  expect(conditionHolds(pro, ["pro"])).toBe(true);
  expect(conditionHolds(pro, ["team"])).toBe(false);
  const empty = conditionOf(attributes({ "data-if-not": "cart" }))!;
  expect(empty.not).toBe(true);
  expect(conditionHolds(empty, [])).toBe(true);
  expect(conditionHolds(empty, ["on"])).toBe(false);
  expect(conditionOf(attributes({ "data-if": " " }))).toBeNull();
});

// witness: packages/shared/src/design/io/conditions.ts | if (!opens && !otherwise) return null; → if (!opens && !otherwise) return own;
it("DIO-PLAYELSE: A press whose condition holds goes on as itself; one whose condition does not goes to its otherwise, a screen or back, moving as the press would, or opens its otherwise over this one where the press places it, and with none it stays", () => {
  const press = {
    href: "cart.html",
    "data-if": "cart",
    "data-else": "cart-empty.html",
    "data-motion": "slide",
  };
  expect(pressTaken(press, true)).toEqual({ href: "cart.html", "data-motion": "slide" });
  expect(pressTaken(press, false)).toEqual({
    "data-go": "cart-empty.html",
    "data-motion": "slide",
  });
  expect(pressTaken({ "data-go": "done", "data-if": "form", "data-else": "back" }, false)).toEqual({
    "data-go": "back",
  });
  expect(pressTaken({ "data-go": "done", "data-if": "form" }, false)).toBeNull();
  const opens = {
    "data-go": "checkout.html",
    "data-if": "email",
    "data-else-open": "sign-in.html",
    "data-place": "right",
    "data-keep": "",
  };
  expect(pressTaken(opens, false)).toEqual({
    "data-open": "sign-in.html",
    "data-place": "right",
    "data-keep": "",
  });
  expect(pressTaken(opens, true)).toEqual({
    "data-go": "checkout.html",
    "data-place": "right",
    "data-keep": "",
  });
});

// witness: packages/shared/src/design/io/conditions.ts | ["data-if", condition !== null && !condition.not ? writtenCondition(condition) : null], → ["data-if", condition !== null ? writtenCondition(condition) : null],
it("DIO-PLAYIFEDIT: Setting a condition writes data-if, or data-if-not for its opposite, with its value, and data-else for its otherwise; taking it away removes all three", () => {
  const node = { id: "n1", attributes: attributes({ "data-go": "done", "data-if": "email" }) };
  expect(conditionEdits(node, { name: "plan", value: "pro", not: true }, { kind: "back" })).toEqual(
    [
      { kind: "attribute", nodes: ["n1"], name: "data-if", value: null },
      { kind: "attribute", nodes: ["n1"], name: "data-if-not", value: "plan=pro" },
      { kind: "attribute", nodes: ["n1"], name: "data-else", value: "back" },
    ],
  );
  expect(
    conditionEdits(
      { id: "n1", attributes: attributes({ "data-if-not": "cart", "data-else": "home.html" }) },
      null,
      null,
    ),
  ).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "data-if-not", value: null },
    { kind: "attribute", nodes: ["n1"], name: "data-else", value: null },
  ]);
});

// witness: packages/shared/src/design/io/conditions.ts | if (!taken.has(plain)) return plain; → return plain;
it("DIO-PLAYNAME: A field named from its words never takes a name another element of the design has", () => {
  expect(newFieldName("Gift wrap", new Set())).toBe("gift-wrap");
  expect(newFieldName("Gift wrap", new Set(["gift-wrap", "gift-wrap-2"]))).toBe("gift-wrap-3");
  expect(newFieldName("Form", new Set())).not.toBe("form");
});

// witness: packages/shared/src/design/io/conditions.ts | if (isSecretField(node.attributes) || type === "hidden") kind = null; → if (type === "hidden") kind = null;
it("DIO-PLAYFIELDS: A condition can name each named field of the design once, a group of radios as one with its options, named or standing together unnamed, by the question it answers, and the unnamed fields of this screen and of every screen that leads to it, this screen's first; never a password or a card's number, nor an unnamed button that leads somewhere", () => {
  const checkout = readScreen(
    '<body><form><label>Email <input name="email" type="email"></label><input name="pass" type="password"><input name="card" autocomplete="cc-number"><label><input type="checkbox"> Gift wrap</label><label><input type="radio" name="plan" value="pro"> Pro</label><label><input type="radio" name="plan" value="team"> Team</label><button>Pay</button></form><button data-go="home.html">Home</button><button type="button">Add note</button></body>',
  );
  const signIn = readScreen(
    '<body><input name="email" placeholder="Your email"><input placeholder="Code"></body>',
  );
  const fields = conditionFields(
    [
      { screen: "checkout.html", tree: checkout },
      { screen: "sign-in.html", tree: signIn },
    ],
    "checkout.html",
    (node) => node.attributes.has("data-go"),
  );
  expect(fields.map((field) => [field.name, field.kind, field.words])).toEqual([
    ["email", "text", "Email"],
    [null, "check", "Gift wrap"],
    ["plan", "choice", "Plan"],
    [null, "button", "Add note"],
  ]);
  expect(fields[2]!.options).toEqual([
    { value: "pro", words: "Pro" },
    { value: "team", words: "Team" },
  ]);
  const book = readScreen(
    '<body><div><p>Which boat?</p><label><input type="radio"> Morning</label><label><input type="radio" value="late"> Evening</label></div><fieldset><legend>Meal</legend><label><input type="radio" name="meal" value="fish"> Fish</label></fieldset></body>',
  );
  const [boat, meal] = conditionFields(
    [{ screen: "book.html", tree: book }],
    "book.html",
    () => false,
  );
  expect([boat!.name, boat!.kind, boat!.words, boat!.options]).toEqual([
    null,
    "choice",
    "Which boat?",
    [
      { value: "morning", words: "Morning" },
      { value: "late", words: "Evening" },
    ],
  ]);
  expect(boat!.group?.map((each) => [each.value, each.written])).toEqual([
    ["morning", false],
    ["late", true],
  ]);
  expect([meal!.name, meal!.words]).toEqual(["meal", "Meal"]);
  const ticket = readScreen('<body><label><input type="checkbox"> Remind me</label></body>');
  const trees = [
    { screen: "book.html", tree: book },
    { screen: "ticket.html", tree: ticket },
  ];
  const words = (before: ReadonlySet<string>) =>
    conditionFields(trees, "ticket.html", () => false, before).map((field) => field.words);
  expect(words(new Set())).toEqual(["Remind me", "Meal"]);
  expect(words(new Set(["book.html"]))).toEqual(["Remind me", "Which boat?", "Meal"]);
});

// witness: packages/shared/src/design/io/conditions.ts | (condition.value === null && (field?.kind === "text" || field?.kind === "check"))); → (condition.value === null && field !== null));
it("DIO-PLAYSTAY: A press stays without an otherwise only where the browser says why: a form not complete, a field not filled in, a box not ticked; never a button not pressed, an option not chosen or the opposite of any", () => {
  const field = (kind: "text" | "check" | "choice" | "button") => ({
    name: "x",
    kind,
    words: "X",
    options: [],
    screen: "a.html",
    node: "n1",
  });
  const plain = { name: "x", value: null, not: false };
  expect(staysExplained({ name: "form", value: null, not: false }, null)).toBe(true);
  expect(staysExplained(plain, field("text"))).toBe(true);
  expect(staysExplained(plain, field("check"))).toBe(true);
  expect(staysExplained(plain, field("button"))).toBe(false);
  expect(staysExplained({ name: "x", value: "pro", not: false }, field("choice"))).toBe(false);
  expect(staysExplained({ ...plain, not: true }, field("text"))).toBe(false);
});

// witness: packages/shared/src/design/io/play.ts | const plain = address.trim().split(/[?#]/u)[0]!.replace(/^\.\//u, ""); → const plain = address.trim().split(/[?#]/u)[0]!.replace(/^.*\//u, "");
it("DIO-PLAYKEEP: What was typed goes along only to another page of the design or a place on this one, and back only after a press of the design brought the page; another site, an address of the host, the canvas's index or mail forget it first", () => {
  const screens = ["checkout.html", "order placed.html"];
  const leads = (way: string) => screenOf(way, screens) !== null;
  for (const way of [
    "checkout.html",
    "./checkout",
    "checkout.html?x=1#top",
    "order%20placed.html",
    "#top",
  ])
    expect(keepsMemory(way, leads, false)).toBe(true);
  for (const way of [
    "https://other.example/checkout.html",
    "//other.example/checkout.html",
    "/checkout.html",
    "index.html",
    "mailto:ana@hearth.example",
    "javascript:alert(1)",
    "gone.html",
  ])
    expect(keepsMemory(way, leads, true)).toBe(false);
  expect(keepsMemory("back", leads, true)).toBe(true);
  expect(keepsMemory("back", leads, false)).toBe(false);
});

// witness: packages/shared/src/design/io/conditions.ts | if (!name.startsWith(prefix)) continue; → if (!name.startsWith(prefix.split(":")[0]!)) continue;
it("DIO-PLAYMARK: A window's name is read as a design's memory only when it carries that design's mark and reads as one; any other name is somebody else's", () => {
  expect(readMemoryName('design-memory:d1:{"email":["ana@hearth.example"]}', "d1")).toEqual({
    over: false,
    memory: { email: ["ana@hearth.example"] },
  });
  expect(readMemoryName('design-over:d1:{"cart":["fig"]}', "d1")?.over).toBe(true);
  for (const name of [
    "",
    "service-frame",
    'design-memory:d2:{"email":["x"]}',
    "design-memory:d1:not json",
    'design-memory:d1:{"email":"x"}',
    "design-memory:d1:[]",
  ])
    expect(readMemoryName(name, "d1")).toBeNull();
});
