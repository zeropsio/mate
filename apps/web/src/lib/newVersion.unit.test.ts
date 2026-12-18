import { expect, it } from "vite-plus/test";
import { newVersionNotice, wireReload } from "./newVersion.logic.ts";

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
    [{ page: PAGE, reloadedFrom: null }, "reload"],
    [{ page: NEWER, reloadedFrom: PAGE }, "reload"],
    [{ page: PAGE, reloadedFrom: PAGE }, "notice"],
    [{ page: PAGE, reloadedFrom: "unkept" }, "notice"],
  ] as const;
  expect(rows.map(([heard]) => wireReload(heard))).toEqual(rows.map(([, does]) => does));
});
