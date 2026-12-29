import { expect, it } from "vite-plus/test";

import {
  neededElsewhereWords,
  organizationAriaKey,
  organizationDigit,
  organizationGroups,
  organizationKey,
  organizationWord,
  rememberSaid,
} from "./OrganizationSwitch.logic";

const wait = (count: number | "unknown") => ({ count, muted: false });

const chord = (held: Partial<Parameters<typeof organizationDigit>[0]>) => ({
  code: "Digit2",
  ctrlKey: true,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});

// witness: apps/web/src/components/zerops/OrganizationSwitch.logic.ts | event.shiftKey === !mac → true
it("MN-ORGKEYS: Control with a digit opens an organization on a Mac and Control with Shift elsewhere, for the first nine; breaks: Ctrl+2 on Windows switches the organization instead of the browser's tab", () => {
  expect(organizationDigit(chord({}), true)).toBe(2);
  expect(organizationDigit(chord({ code: "Numpad9" }), true)).toBe(9);
  expect(organizationDigit(chord({ shiftKey: true }), true)).toBeNull();
  expect(organizationDigit(chord({}), false)).toBeNull();
  expect(organizationDigit(chord({ shiftKey: true }), false)).toBe(2);
  expect(organizationDigit(chord({ altKey: true }), true)).toBeNull();
  expect(organizationDigit(chord({ code: "Digit0" }), true)).toBeNull();
  expect([organizationKey(1, true), organizationAriaKey(1, false)]).toEqual([
    "⌃2",
    "Control+Shift+2",
  ]);
  expect(organizationKey(9, true)).toBeNull();
});

// witness: apps/web/src/components/zerops/OrganizationSwitch.logic.ts | !used.includes(entry) → true
it("MN-ORGLIST: Up to eight organizations keep their membership order; more start with those that need the person, then the last used, then the others by name, and are found by a part of the name; breaks: an organization stands in the list twice, or the one that needs the person is out of sight", () => {
  const named = (count: number) =>
    Array.from({ length: count }, (_, at) => ({
      id: `o${String(at)}`,
      membershipId: String(at),
      name: `Studio ${String.fromCharCode(90 - at)}`,
    }));
  const listed = (count: number, words = "", waits = {}) =>
    organizationGroups(named(count), ["3", "gone", "1"], waits, words).map(({ label, rows }) => [
      label,
      rows.map(({ membershipId }) => membershipId).join(""),
    ]);
  expect(listed(8)).toEqual([[null, "01234567"]]);
  expect(listed(9)).toEqual([
    ["Last used", "31"],
    ["All others", "8765420"],
  ]);
  expect(
    listed(9, "", {
      o1: wait(2),
      o7: wait(1),
      o4: wait(0),
      o5: { count: 3, muted: true },
    }),
  ).toEqual([
    ["Need you", "17"],
    ["Last used", "3"],
    ["All others", "865420"],
  ]);
  expect(listed(8, "", { o7: wait(1) })).toEqual([[null, "01234567"]]);
  expect(listed(9, " o x")).toEqual([[null, "2"]]);
  expect(listed(9, "atelier")).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/hqOtherWaits.ts | said !== undefined && !said.muted && said.count !== "unknown" && said.count > 0 → said !== undefined
it("MN-ORGDOT: The dot stands only while something waits in another organization that is not muted, and a screen reader hears where; breaks: a muted organization, or one HQ has not counted, lights the dot", () => {
  const organizations = ["Atelier Fox", "Leaf Studio", "Sandbox"].map((name, at) => ({
    id: `o${String(at)}`,
    name,
  }));
  const words = (waits: Parameters<typeof neededElsewhereWords>[1]) =>
    neededElsewhereWords(organizations, waits);
  expect(words({})).toBeNull();
  expect(
    words({ o0: { count: 4, muted: true }, o1: wait("unknown"), o2: wait(0), gone: wait(2) }),
  ).toBeNull();
  expect(words({ o0: wait(4) })).toBe("Something needs you in Atelier Fox");
  expect(words({ o0: wait(4), o2: wait(1) })).toBe(
    "Something needs you in Atelier Fox and Sandbox",
  );
  expect(words({ o0: wait(4), o1: wait(1), o2: wait(1) })).toBe(
    "Something needs you in 3 other organizations",
  );
});

// witness: apps/web/src/components/zerops/OrganizationSwitch.logic.ts | if (wait.count === "unknown") → if (false)
it("MN-ORGWORD: A row says how much waits, that HQ has not counted it, that it is muted, and while the list stands open that nothing waits any more or that the person lost the organization; breaks: an organization HQ could not count reads as one where nothing waits", () => {
  let said = rememberSaid({}, { a: wait(2), b: wait(0) });
  expect(rememberSaid(said, { a: wait(1), b: wait(0) })).toBe(said);
  said = rememberSaid(said, { a: wait(0), b: wait(0) });
  const word = (id: string, now?: Parameters<typeof organizationWord>[0]) =>
    organizationWord(now, said[id], true);
  expect(word("a", wait(2))).toEqual({ kind: "needs", count: 2 });
  expect(word("a", wait(0))).toEqual({ kind: "quiet", words: "Nothing now" });
  expect(word("a")).toEqual({ kind: "lost" });
  expect(word("b", wait(0))).toBeNull();
  expect(word("b", wait("unknown"))).toEqual({ kind: "quiet", words: "Not known yet" });
  expect(word("b", { count: 3, muted: true })).toEqual({ kind: "quiet", words: "Muted" });
  expect(word("c")).toBeNull();
});

// witness: apps/web/src/components/zerops/OrganizationSwitch.logic.ts | whole && before !== undefined → before !== undefined
it("MN-ORGWORDWHOLE: While HQ has not named every organization, one missing from its answer reads as no word at all; breaks: right after a change of organization the open list says of every other one that the person lost it", () => {
  const said = rememberSaid({}, { a: wait(2), b: wait(0) });
  expect(organizationWord(undefined, said.a, false)).toBeNull();
  expect(organizationWord(undefined, said.b, false)).toBeNull();
  expect(organizationWord(undefined, said.a, true)).toEqual({ kind: "lost" });
});
