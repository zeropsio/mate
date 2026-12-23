/**
 * A project's own variables — the vault's Shared scope — by `GET /project/{id}/env`: read while a
 * screen shows the project's vault, after our own write to it, and when a process of that project
 * ends. A sensitive value's content is never kept: Zerops answers `REDACTED` for it, even to its
 * owner.
 *
 * @module data/families/projectVariables
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { projectProcessEnded } from "./process.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** One variable row as the vault keeps it: never a sensitive one's content. */
export interface VariableRow {
  readonly id: string;
  readonly key: string;
  /** `USER`, the person's; `SYSTEM`, the platform's. */
  readonly type: string;
  readonly editable: boolean;
  readonly sensitive: boolean;
  /** The plain content; `null` for a sensitive one. */
  readonly value: string | null;
  readonly created: string | null;
  readonly lastUpdate: string | null;
}

interface ProjectVariablesValue {
  readonly rows: ReadonlyArray<VariableRow>;
  /** Whether every row was readable: a damaged one is left out, and its absence proves nothing. */
  readonly complete: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly projectVariables: ProjectVariablesValue;
  }
}

const Time = Schema.optional(Schema.NullOr(Schema.String));
/** The fields of a variable row both reads answer with. */
export const VariableFields = Schema.Struct({
  id: Schema.NonEmptyString,
  key: Schema.NonEmptyString,
  content: Schema.optionalKey(Schema.NullOr(Schema.String)),
  type: Schema.String,
  editable: Schema.optionalKey(Schema.Boolean),
  sensitive: Schema.optionalKey(Schema.Boolean),
  created: Time,
  lastUpdate: Time,
});

/** A variable row as kept: a sensitive one's content (`REDACTED`, or anything) is dropped. */
export const keptRow = (row: typeof VariableFields.Type): VariableRow => {
  const sensitive = row.sensitive === true;
  return {
    id: row.id,
    key: row.key,
    type: row.type,
    editable: row.editable === true,
    sensitive,
    value: sensitive ? null : (row.content ?? null),
    created: row.created ?? null,
    lastUpdate: row.lastUpdate ?? null,
  };
};

const Answer = Schema.Struct({ items: Schema.Array(Schema.Unknown) });
const decodeAnswer = Schema.decodeUnknownOption(Answer);
/** The project's one row: its answer under the id it was asked by. */
const ProjectRow = Schema.Struct({ id: Schema.NonEmptyString, ...Answer.fields });
const decodeProject = Schema.decodeUnknownOption(ProjectRow);
const decodeVariable = Schema.decodeUnknownOption(VariableFields);

export const projectVariablesFamily: FamilySpec<"projectVariables"> = {
  family: "projectVariables",
  authority: "zerops",
  scope: { source: "zerops", suffix: "project-variables", leaving: "removed", demand: "detail" },
  zeropsReads: {
    read: ({ ownerId }, get) =>
      Effect.map(get(`/project/${encodeURIComponent(ownerId)}/env`), (answer) =>
        Option.match(decodeAnswer(answer), {
          onNone: () => null,
          onSome: ({ items }) => [{ id: ownerId, items }],
        }),
      ),
    refreshOn: ({ ownerId }, row, previous) => projectProcessEnded(ownerId, row, previous),
    decode: (raw) =>
      Option.match(decodeProject(raw), {
        onNone: () => null,
        onSome: (project) => {
          // A damaged row is refused alone: its neighbours are kept, the answer incomplete.
          const rows = project.items.flatMap((raw) =>
            Option.match(decodeVariable(raw), {
              onNone: () => [],
              onSome: (row) => [keptRow(row)],
            }),
          );
          return {
            id: project.id,
            version: null,
            value: { rows, complete: rows.length === project.items.length },
          };
        },
      }),
  },
};

/** One project's Shared variables, read while demanded; the owner is the project's id. */
export const projectVariablesScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(projectVariablesFamily, orgId, projectId);
