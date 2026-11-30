/**
 * Whether a name may be a project's here, before HQ is asked: HQ holds an application's name once
 * in an organization (`hq_app`), 1 to 100 characters, the space around it dropped and its letters'
 * case kept. Read against the applications HQ's navigation lists, so what it calls free HQ may
 * still refuse: HQ's word stands.
 *
 * @module data/projections/projectNameCheck
 */

/** The longest name HQ takes, in UTF-16 units, as HQ counts them. */
const PROJECT_NAME_MAX = 100;

export type ProjectNameCheck =
  | { readonly kind: "ok" }
  | { readonly kind: "empty" }
  | { readonly kind: "too_long" }
  | {
      readonly kind: "taken";
      /** The application that holds the name. */
      readonly appId: string;
      readonly name: string;
      /** Whether the menu draws it: one it does not has no Mate. */
      readonly drawn: boolean;
    };

/** Why a typed name holds its press; a name not typed yet is asked for on the press instead. */
export type ProjectNameProblem = Extract<ProjectNameCheck, { kind: "too_long" | "taken" }>;

export function projectNameCheck(input: {
  /** The name as it would be sent. */
  readonly name: string;
  /** The applications HQ's navigation lists, drawn or not; undefined while unread. */
  readonly apps: ReadonlyArray<{ readonly id: string; readonly name: string }> | undefined;
  /** The application being renamed: its own name is free to it. */
  readonly renaming?: string | undefined;
  /** The applications the menu draws. */
  readonly drawn: ReadonlySet<string>;
}): ProjectNameCheck {
  const name = input.name.trim();
  if (name.length === 0) return { kind: "empty" };
  if (name.length > PROJECT_NAME_MAX) return { kind: "too_long" };
  const holder = input.apps?.find((app) => app.name === name && app.id !== input.renaming);
  return holder === undefined
    ? { kind: "ok" }
    : { kind: "taken", appId: holder.id, name: holder.name, drawn: input.drawn.has(holder.id) };
}
