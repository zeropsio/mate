/**
 * What became of the changes a call's conversation made, as the call tells it aloud: each thing once,
 * and of several that came at once only the furthest.
 */
import type { CallNews } from "./callEngine";
import { toldText } from "./callWork";

const WHY_CHARS = 200;

/** What is true of a change and worth a sentence as it begins to be. */
export type ChangeTruth =
  | { readonly is: "live"; readonly tag?: string | undefined }
  | { readonly is: "release-failed" | "merged" }
  | { readonly is: "not-merged"; readonly why?: string | undefined }
  | {
      readonly is: "check";
      /** The build that was checked: the next one is told anew. */
      readonly build: string;
      readonly passed: boolean;
      /** Its Preview is there to open. */
      readonly runs: boolean;
      readonly why?: string | undefined;
      /** Asked for already: once it passes it merges by itself. */
      readonly mergesAlone: boolean;
    };

export interface ChangeStands {
  readonly number: number;
  readonly title: string;
  /** The furthest first. */
  readonly truths: ReadonlyArray<ChangeTruth>;
}

/** What stands around a call: its picture in words, and what became of the changes made here. */
export interface CallAround {
  /** For the voice. */
  readonly text: string;
  /** For the head, as it asks: with numbers and with how long ago. */
  readonly head: () => string;
  readonly app: string | undefined;
  /** `null` while it is not known how they stand. */
  readonly changes: ReadonlyArray<ChangeStands> | null;
}

const keyOf = (truth: ChangeTruth): string => {
  switch (truth.is) {
    case "live":
      return `live:${truth.tag ?? ""}`;
    case "release-failed":
    case "merged":
      return truth.is;
    case "not-merged":
      return `not-merged:${truth.why ?? ""}`;
    case "check":
      return `check:${truth.build}:${truth.passed ? "passed" : "failed"}`;
  }
};

function words(title: string, truth: ChangeTruth, czech: boolean): string {
  const it = `"${toldText(title)}"`;
  const why =
    "why" in truth && truth.why !== undefined
      ? `: ${toldText(truth.why)
          .replace(/\s+/gu, " ")
          .slice(0, WHY_CHARS)
          .replace(/[\s.]+$/u, "")}`
      : "";
  switch (truth.is) {
    case "live":
      return czech
        ? `Změna ${it} je v produkci${truth.tag === undefined ? "" : `, vydaná jako ${truth.tag}`}.`
        : `The change ${it} is live${truth.tag === undefined ? "" : `, released as ${truth.tag}`}.`;
    case "release-failed":
      return czech
        ? `Vydání se změnou ${it} se nepovedlo.`
        : `The release with the change ${it} failed.`;
    case "merged":
      return czech ? `Změna ${it} je sloučená.` : `The change ${it} is merged.`;
    case "not-merged":
      return czech
        ? `Změna ${it} prošla kontrolou, ale sloučit se nepovedla${why}.`
        : `The change ${it} passed its check, but could not be merged${why}.`;
    case "check": {
      const alone = !truth.mergesAlone
        ? ""
        : czech
          ? truth.passed
            ? " Teď se sama sloučí."
            : " Po opravě se sama sloučí."
          : truth.passed
            ? " It merges by itself now."
            : " Once repaired it merges by itself.";
      if (truth.passed)
        return czech
          ? `Změna ${it} prošla kontrolou${truth.runs ? " a její Preview běží" : ""}.${alone}`
          : `The change ${it} passed its check${truth.runs ? " and its Preview runs" : ""}.${alone}`;
      return czech
        ? `Změna ${it} neprošla kontrolou${why}.${alone}`
        : `The change ${it} did not pass its check${why}.${alone}`;
    }
  }
}

/** Compares how the changes stand with how they stood; what stands as each is first seen is no news. */
export function changesTold(czech: boolean) {
  let of: string | undefined;
  let seen = new Map<number, Set<string>>();
  return (
    app: string | undefined,
    changes: ReadonlyArray<ChangeStands>,
  ): ReadonlyArray<CallNews> => {
    if (app !== of) {
      of = app;
      seen = new Map();
    }
    return changes.flatMap(({ number, title, truths }) => {
      const now = truths.map(keyOf);
      const before = seen.get(number);
      const [furthest] = truths;
      const fresh =
        furthest !== undefined && before?.has(keyOf(furthest)) === false ? furthest : undefined;
      // A merge or a release that failed may fail once more: only those are ever forgotten.
      const kept = [...(before ?? [])].filter(
        (key) => !/^(?:not-merged|release-failed)/u.test(key),
      );
      seen.set(number, new Set([...kept, ...now]));
      if (fresh === undefined) return [];
      return [
        {
          kind: "say" as const,
          change: { of: `${app}#${number}`, is: keyOf(fresh) },
          text: `${words(title, fresh, czech)} ${
            czech
              ? "Řekni mu to jednou větou. Co už od tebe slyšel, neopakuj."
              : "Tell them in one sentence. Do not repeat what they heard from you already."
          }`,
        },
      ];
    });
  };
}

/** What is true of each now, for news of it that still waits. */
export const stillTrue = (
  app: string | undefined,
  changes: ReadonlyArray<ChangeStands>,
): NonNullable<CallNews["still"]> =>
  changes.map(({ number, truths }) => ({ of: `${app}#${number}`, are: truths.map(keyOf) }));
