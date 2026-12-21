import { expect, it } from "vite-plus/test";
import type { FollowRead } from "@t3tools/client-runtime/data";
import { HqFollow, type HqFollowSetting } from "@t3tools/shared/hqFollow";
import { Schema } from "effect";

import { followAdvancedTitle, followFromWords, followRows, pickIsChosen } from "./follow.logic";

const names = (id: string) => (id === "v1" ? "Jana" : undefined);
const setting = (over: Partial<HqFollowSetting>): HqFollowSetting => ({
  set: null,
  value: "build-once",
  from: "default",
  setBy: null,
  setAt: null,
  choices: ["build-once", "follow-main"],
  ...over,
});
const follow = (afterAccept: HqFollowSetting, may: string[] = ["set"]): HqFollow => ({
  afterAccept,
  afterMerge: setting({ value: "every-push", choices: ["every-push", "manual"] }),
  may,
});
const known = (value: HqFollow, action: FollowRead["action"] = { kind: "idle" }): FollowRead => ({
  follow: { state: "known", follow: value, stale: false },
  action,
});

// witness: apps/web/src/zerops/follow.logic.ts |   const own = setting.from === level; →   const own = true;
it("CDS-FOLLOW-WORDS: Each level says where the value in force comes from, relative to itself, naming who set it", () => {
  const table = [
    ["organisation", { from: "default", setBy: null }, "Using the default"],
    ["organisation", { from: "organisation", setBy: "v1" }, "Set by Jana"],
    ["application", { from: "organisation", setBy: "v1" }, "From the organization · set by Jana"],
    ["application", { from: "application", setBy: "v1" }, "Set on this project by Jana"],
    ["application", { from: "application", setBy: "v2" }, "Set on this project"],
    ["mate", { from: "application", setBy: "v2" }, "From the project"],
    ["mate", { from: "default", setBy: null }, "Using the default"],
    ["mate", { from: "mate", setBy: "v1" }, "Set on this Mate by Jana"],
  ] as const;
  for (const [level, held, words] of table) expect(followFromWords(level, held, names)).toBe(words);
});

// witness: apps/web/src/zerops/follow.logic.ts |         checked: held.value === value, →         checked: held.set === value,
it("CDS-FOLLOW-CHOICES: Every level shows the setting's choices with their effects, the built-in one tagged and the value in force chosen, also when it comes from above", () => {
  const app = followRows(
    known(follow(setting({ value: "follow-main", from: "organisation", setBy: "v1" }))),
    "application",
    names,
  );
  expect(app.kind === "shown" && app.rows[0]).toMatchObject({
    title: "After Accept",
    source: "From the organization · set by Jana",
    after: "Changing this rechecks every accepted change open now.",
    choices: [
      {
        value: "build-once",
        label: "Build once",
        effect:
          "Nothing builds again by itself. When other changes merge, the passing Preview still counts for Merge.",
        builtIn: true,
        checked: false,
      },
      {
        value: "follow-main",
        label: "Build again on each merge",
        effect:
          "The Preview builds again each time another change merges. Merge waits until it passes.",
        builtIn: false,
        checked: true,
      },
    ],
  });
  const org = followRows(known(follow(setting({}))), "organisation", names);
  expect(org.kind === "shown" && org.rows[1]?.choices.map((c) => [c.label, c.checked])).toEqual([
    ["Each change to main", true],
    ["Only manually", false],
  ]);
});

// witness: apps/web/src/zerops/follow.logic.ts |   if (held.set === null) return { label: `Keep ${words} for ${HERE[level]}`, value: held.value }; →   if (held.set === null) return null;
it("CDS-FOLLOW-PRESS: Under a value from above the press keeps it on this level by writing it; under this level's own the press writes null to take the level above's; the organization's goes back to the default only when set", () => {
  const press = (
    level: "organisation" | "application" | "mate",
    held: Partial<HqFollowSetting>,
  ) => {
    const rows = followRows(known(follow(setting(held))), level, names);
    return rows.kind === "shown" ? rows.rows[0]?.press : undefined;
  };
  expect(press("application", { from: "organisation" })).toEqual({
    label: "Keep Build once for this project",
    value: "build-once",
  });
  expect(press("mate", { set: "follow-main", value: "follow-main", from: "mate" })).toEqual({
    label: "Use the project's setting",
    value: null,
  });
  expect(press("application", { set: "build-once", from: "application" })).toEqual({
    label: "Use the organization's setting",
    value: null,
  });
  expect(press("organisation", {})).toBeNull();
  expect(
    press("organisation", { set: "follow-main", value: "follow-main", from: "organisation" }),
  ).toEqual({
    label: "Use the default",
    value: null,
  });
});

// witness: apps/web/src/zerops/follow.logic.ts | const writer = follow.follow.may.includes("set"); → const writer = true;
it("CDS-FOLLOW-READONLY: A reader who may not set the level sees the value, every choice and who changes it, with no press; a refused save shows HQ's words", () => {
  const reader = followRows(known(follow(setting({}), [])), "application", names);
  expect(reader).toMatchObject({
    kind: "shown",
    editable: false,
    note: "Owners and Admins change these rules.",
  });
  expect(
    reader.kind === "shown" && reader.rows.map((row) => [row.choices.length, row.press]),
  ).toEqual([
    [2, null],
    [2, null],
  ]);
  const refused = followRows(
    known(follow(setting({})), {
      kind: "failed",
      verb: "save",
      words: "HQ refused.",
    } as FollowRead["action"]),
    "mate",
    names,
  );
  expect(refused).toMatchObject({ kind: "shown", alert: "HQ refused.", editable: true });
  expect(
    followRows(
      { follow: { state: "failed", words: "HQ is down." }, action: { kind: "idle" } },
      "organisation",
      names,
    ),
  ).toEqual({
    kind: "failed",
    words: "HQ is down.",
  });
});

// witness: apps/web/src/zerops/follow.logic.ts |   return event.type === "pointerdown" || (event.type === "keydown" && event.key === " "); →   return true;
it("CDS-FOLLOW-PICK: A pointer press or Space on a choice saves it; the arrow keys and other keys only move the focus", () => {
  expect(pickIsChosen({ type: "pointerdown" })).toBe(true);
  expect(pickIsChosen({ type: "keydown", key: " " })).toBe(true);
  expect(pickIsChosen({ type: "keydown", key: "ArrowDown" })).toBe(false);
  expect(pickIsChosen({ type: "keydown", key: "Tab" })).toBe(false);
});

// witness: apps/web/src/zerops/follow.logic.ts |     .filter((row) => row.value !== FOLLOW_DEFAULTS[row.setting]) →     .filter((row) => row.value === FOLLOW_DEFAULTS[row.setting])
it("CDS-FOLLOW-ADVANCED: The closed Advanced fold names each rule in force that differs from the built-in, wherever it is set, and only those", () => {
  const manual = setting({
    value: "manual",
    from: "mate",
    setBy: "v1",
    choices: ["every-push", "manual"],
  });
  const builtIn = followRows(known(follow(setting({}))), "mate", names);
  const fromAbove = followRows(
    known(follow(setting({ value: "follow-main", from: "organisation", setBy: "v1" }))),
    "application",
    names,
  );
  const both = followRows(
    known({
      ...follow(setting({ value: "follow-main", from: "application" })),
      afterMerge: manual,
    }),
    "mate",
    names,
  );
  expect(followAdvancedTitle(builtIn)).toBe("Advanced");
  expect(followAdvancedTitle(fromAbove)).toBe("Advanced · Build again on each merge");
  expect(followAdvancedTitle(both)).toBe("Advanced · Build again on each merge, Only manually");
  expect(followAdvancedTitle({ kind: "reading" })).toBe("Advanced");
});

// witness: packages/shared/src/hqFollow.ts |   "own-merges", →   "own-merge",
it("CDS-FOLLOW-OWN-MERGES: An After merge read that offers Only my Mate's merges decodes and shows it as a choice with its effect; breaks: HQ's third value fails the whole read", () => {
  const decoded = (() => {
    try {
      return Schema.decodeUnknownSync(HqFollow)({
        afterAccept: setting({}),
        afterMerge: setting({
          value: "own-merges",
          from: "mate",
          choices: ["every-push", "own-merges", "manual"],
        }),
        may: ["set"],
      });
    } catch {
      return undefined;
    }
  })();
  const rows = decoded === undefined ? undefined : followRows(known(decoded), "mate", names);
  expect(rows?.kind === "shown" && rows.rows[1]?.choices.map((c) => [c.label, c.checked])).toEqual([
    ["Each change to main", false],
    ["Only my Mate's merges", true],
    ["Only manually", false],
  ]);
});
