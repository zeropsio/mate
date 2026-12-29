import { expect, it } from "vite-plus/test";
import { newVersionNotice, unsentField, wireReload } from "./newVersion.logic.ts";

const PAGE = "0.15.101+2352cd8";
const NEWER = "0.15.101+f2a4852";
const NEWEST = "0.15.102+9c41d07";

// witness: apps/web/src/lib/newVersion.logic.ts | worker === null || worker === page || worker === raised → worker === null || worker === page
it("WL16: A tab whose build a newer one replaced says so once per newer build and offers Reload; a tab on the live build, or one whose worker did not answer, says nothing; breaks: a person on an old build is never told, or a current tab is told to reload", () => {
  const rows = [
    [{ page: PAGE, worker: NEWER, raised: null }, "raise"],
    [{ page: PAGE, worker: PAGE, raised: null }, "nothing"],
    [{ page: PAGE, worker: null, raised: null }, "nothing"],
    [{ page: PAGE, worker: NEWER, raised: NEWER }, "nothing"],
    [{ page: PAGE, worker: NEWEST, raised: NEWER }, "raise"],
    [{ page: "", worker: "", raised: null }, "nothing"],
  ] as const;
  expect(rows.map(([heard]) => newVersionNotice(heard))).toEqual(rows.map(([, says]) => says));
});

// witness: apps/web/src/lib/newVersion.logic.ts | reloadedFrom === page || reloadedFrom === "unkept" → reloadedFrom === "unkept"
it("WL-RELOADONCE: A tab HQ asks to reload reloads once per build: one a reload brought back on the same build, or one that cannot keep what it reloaded from, says a new version is out instead; breaks: a tab whose reload lands on the same build reloads forever", () => {
  const rows = [
    [{ page: PAGE, reloadedFrom: null, unsent: false }, "reload"],
    [{ page: NEWER, reloadedFrom: PAGE, unsent: false }, "reload"],
    [{ page: PAGE, reloadedFrom: PAGE, unsent: false }, "notice"],
    [{ page: PAGE, reloadedFrom: "unkept", unsent: false }, "notice"],
  ] as const;
  expect(rows.map(([heard]) => wireReload(heard))).toEqual(rows.map(([, does]) => does));
});

// witness: apps/web/src/lib/newVersion.logic.ts | return unsent ? "hold" : "reload"; → return "reload";
it("WL-RELOADUNSENT: A tab HQ asks to reload while it holds words a person typed and has not sent says a new version is out and holds its reload until they are sent or emptied; breaks: raising HQ's wire reloads an open form and its words are lost", () => {
  const rows = [
    [{ page: PAGE, reloadedFrom: null, unsent: true }, "hold"],
    [{ page: NEWER, reloadedFrom: PAGE, unsent: true }, "hold"],
    [{ page: PAGE, reloadedFrom: PAGE, unsent: true }, "notice"],
    [{ page: PAGE, reloadedFrom: "unkept", unsent: true }, "notice"],
  ] as const;
  expect(rows.map(([heard]) => wireReload(heard))).toEqual(rows.map(([, does]) => does));
});

// witness: apps/web/src/lib/newVersion.logic.ts | (typed || !disabled) → !disabled
it("WL-RELOADSAVING: A field a person typed into holds the reload while its form is being saved, and one that is read-only, empty or was never theirs to type in does not; breaks: the page reloads under a save HQ then refuses, and the words are lost", () => {
  const field = { words: "My brief", readOnly: false, disabled: false, typed: true };
  const rows = [
    [field, true],
    [{ ...field, disabled: true }, true],
    [{ ...field, typed: false }, true],
    [{ ...field, disabled: true, typed: false }, false],
    [{ ...field, readOnly: true }, false],
    [{ ...field, words: "  " }, false],
  ] as const;
  expect(rows.map(([heard]) => unsentField(heard))).toEqual(rows.map(([, holds]) => holds));
});
