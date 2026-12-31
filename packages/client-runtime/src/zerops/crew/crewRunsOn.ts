/**
 * What a crewmate runs on, as the Mate's logins name it: their models and effort levels, the words
 * a page says it in (`crewRunsOn`), and the mark with its words that a card listing who is at what
 * draws for each crewmate (`crewRunsOnMarks`).
 */
import {
  driverKindForAgent,
  type Crewmate,
  type ProviderDriverKind,
  type ProviderOptionDescriptor,
  type ServerProvider,
} from "@t3tools/contracts";

import { crewRunsOnLine, crewRunsOnNote } from "./phrases.ts";

export function crewModelOptions(
  providers: ReadonlyArray<ServerProvider>,
  loginId: string,
): ReadonlyArray<{ readonly slug: string; readonly name: string }> {
  const provider = providers.find((candidate) => candidate.instanceId === loginId);
  return (provider?.models ?? []).map((model) => ({ slug: model.slug, name: model.name }));
}

/** A level its login's catalog does not name yet, as a word: "high" is "High". */
const named = (level: string): string => level.charAt(0).toUpperCase() + level.slice(1);

/**
 * What a crewmate runs on, named as its login's catalog names them: the login,
 * then the model and effort it sets (`null` where it keeps the login's default).
 */
export function crewRunsOn(
  crewmate: Pick<Crewmate, "login" | "model" | "effort">,
  providers: ReadonlyArray<ServerProvider>,
): { readonly login: string; readonly model: string | null; readonly effort: string | null } {
  const model =
    crewmate.model === null
      ? null
      : (crewModelOptions(providers, crewmate.login.id).find(
          (option) => option.slug === crewmate.model,
        )?.name ?? crewmate.model);
  const effort =
    crewmate.effort === null
      ? null
      : (crewEffortOptions(providers, crewmate.login.id, crewmate.model).find(
          (option) => option.id === crewmate.effort,
        )?.label ?? named(crewmate.effort));
  return { login: crewmate.login.label, model, effort };
}

/**
 * The model option each agent's effort is (the one a crewmate's effort sets
 * on the server): Claude's `effort`, Codex's and Grok's `reasoningEffort`,
 * Cursor's `reasoning`, OpenCode's `variant`.
 */
const EFFORT_OPTION_IDS: ReadonlySet<string> = new Set([
  "effort",
  "reasoningEffort",
  "reasoning",
  "variant",
]);

type SelectDescriptor = Extract<ProviderOptionDescriptor, { type: "select" }>;

/** A model's effort option as the catalog describes it; `undefined` where the model has none. */
export const crewEffortDescriptor = (
  providers: ReadonlyArray<ServerProvider>,
  loginId: string,
  modelSlug: string | null,
): SelectDescriptor | undefined => {
  if (modelSlug === null) return undefined;
  const model = providers
    .find((candidate) => candidate.instanceId === loginId)
    ?.models.find((candidate) => candidate.slug === modelSlug);
  const descriptor = model?.capabilities?.optionDescriptors?.find(
    (candidate) => candidate.type === "select" && EFFORT_OPTION_IDS.has(candidate.id),
  );
  return descriptor?.type === "select" ? descriptor : undefined;
};

/** A model's effort levels: the choices of its effort option, its default marked. */
export function crewEffortOptions(
  providers: ReadonlyArray<ServerProvider>,
  loginId: string,
  modelSlug: string | null,
): ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly description: string | undefined;
  readonly isDefault: boolean;
}> {
  return (crewEffortDescriptor(providers, loginId, modelSlug)?.options ?? []).map((option) => ({
    id: option.id,
    label: option.label,
    description: option.description,
    isDefault: option.isDefault === true,
  }));
}

/**
 * The model and the level a crewmate really runs at, by their ids: its own, else its login's default
 * model and that model's default level, which the server starts it on. `null` where the catalog
 * names no default, or its model has no levels.
 */
export function crewRunsAt(
  providers: ReadonlyArray<ServerProvider>,
  runsOn: { readonly login: string; readonly model: string | null; readonly effort: string | null },
): { readonly model: string | null; readonly effort: string | null } {
  const models = providers.find((candidate) => candidate.instanceId === runsOn.login)?.models ?? [];
  const model =
    runsOn.model ??
    models.find((candidate) => candidate.isDefault)?.slug ??
    models[0]?.slug ??
    null;
  const effort =
    runsOn.effort ??
    crewEffortOptions(providers, runsOn.login, model).find((option) => option.isDefault)?.id ??
    null;
  return { model, effort };
}

export interface CrewRunsOnMark {
  readonly driver: ProviderDriverKind;
  /** "Codex · GPT-6.3-Astra · High". */
  readonly words: string;
  /** The model it really runs (`crewRunsAt`), named alone: "GPT-6.3-Astra"; its login where none is known. */
  readonly name: string;
  /** The same beside the mark, which names the agent: "GPT-6.3-Astra High"; `null` for its default. */
  readonly model: string | null;
  /** The same under its name in a line-up, its login's where it keeps the default model. */
  readonly note: string;
  /** How hard it thinks (`crewRunsAt`), as its model names the level: "High"; `null` where it has none. */
  readonly effort: string | null;
}

/** By handle; none for a crewmate whose agent neither the Mate's logins nor its own login name. */
export type CrewRunsOnMarks = Readonly<Record<string, CrewRunsOnMark>>;

/** One agent of a crew's line: its mark, and what those of the crew on it run. */
export interface CrewRunsSaid {
  readonly mark: CrewRunsOnMark;
  /** "GPT-6.3-Astra · High"; every model it runs where they differ: "Opus 5.6, Sonnet 5.6 · High". */
  readonly words: string;
  /** How hard they think differs and is not in `words`: it stands under each one's name. */
  readonly apart: boolean;
}

const distinct = <T>(all: ReadonlyArray<T>): ReadonlyArray<T> => [...new Set(all)];

/**
 * What a crew runs on, each agent once with its models, and with how hard they think where all on
 * it think alike. Where they don't, that stands under their names (`underNames`), or, with no room
 * there, each level once beside the models.
 */
export function crewRunsSaid(
  marks: ReadonlyArray<CrewRunsOnMark | undefined>,
  underNames: boolean,
): ReadonlyArray<CrewRunsSaid> {
  const known = marks.filter((mark) => mark !== undefined);
  return distinct(known.map(({ driver }) => driver)).map((driver) => {
    const on = known.filter((mark) => mark.driver === driver);
    const models = distinct(on.map(({ name }) => name));
    const efforts = distinct(on.map(({ effort }) => effort));
    const apart = underNames && efforts.length > 1;
    const levels = apart ? [] : efforts;
    return {
      mark: on[0]!,
      words: [models.join(", "), levels.filter((level) => level !== null).join(", ")]
        .filter((part) => part !== "")
        .join(" \u00b7 "),
      apart,
    };
  });
}

export const crewRunsOnMarks = (
  crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "login" | "model" | "effort">>,
  providers: ReadonlyArray<ServerProvider>,
): CrewRunsOnMarks =>
  Object.fromEntries(
    crewmates.flatMap((crewmate) => {
      const { id, agent } = crewmate.login;
      const driver =
        providers.find((provider) => provider.instanceId === id)?.driver ??
        (agent === undefined ? undefined : driverKindForAgent(agent));
      if (driver === undefined) return [];
      const runsOn = crewRunsOn(crewmate, providers);
      const at = crewRunsAt(providers, { ...crewmate, login: id });
      const { model, effort } = crewRunsOn({ ...crewmate, ...at }, providers);
      return [
        [
          crewmate.handle,
          {
            driver,
            words: crewRunsOnLine({ ...runsOn, effort }),
            name: model ?? runsOn.login,
            model: runsOn.model === null ? null : crewRunsOnNote(runsOn),
            note: crewRunsOnNote(runsOn),
            effort,
          },
        ] as const,
      ];
    }),
  );
