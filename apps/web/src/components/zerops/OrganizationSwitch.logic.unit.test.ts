import { expect, it } from "vite-plus/test";

import {
  organizationAriaKey,
  organizationDigit,
  organizationGroups,
  organizationKey,
} from "./OrganizationSwitch.logic";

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
  expect(listed(9, "", { o1: 2, o7: 1, o4: 0 })).toEqual([
    ["Need you", "17"],
    ["Last used", "3"],
    ["All others", "865420"],
  ]);
  expect(listed(8, "", { o7: 1 })).toEqual([[null, "01234567"]]);
  expect(listed(9, " o x")).toEqual([[null, "2"]]);
  expect(listed(9, "atelier")).toEqual([]);
});
