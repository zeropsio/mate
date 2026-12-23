/**
 * Every variable of a project's services, one fact per row, by `GET /service-stack/{id}/user-data`
 * of each service the project lists: read while a screen shows the project's vault, after our own
 * write to it, and when a process of that project ends. A runtime service's own values are `USER`
 * and editable; its deployed zerops.yml `run.envVariables` are `USER` and not editable, their
 * templates unresolved; the platform's are `SYSTEM` (a database's credentials among them). A
 * sensitive value's content is never kept, nor is a row Zerops marks as its own (`internal`).
 *
 * @module data/families/serviceVariables
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { keptRow, VariableFields, type VariableRow } from "./projectVariables.ts";
import { projectProcessEnded } from "./process.ts";
import { listedServices, projectServicesPath } from "./service.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** One service's variable row: whose it is, the rest as `VariableRow` says. */
export interface ServiceVariableValue extends Omit<VariableRow, "id"> {
  readonly serviceId: string;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly serviceVariable: ServiceVariableValue;
  }
}

/** The rows asked of one service: Zerops answers 20 when a read names no number. */
const LIMIT = 1000;
/** How many services are read at once. */
const AT_ONCE = 6;

const Answer = Schema.Struct({ list: Schema.Array(Schema.Unknown), total: Schema.Number });
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const isInternal = (row: unknown) =>
  typeof row === "object" && row !== null && "internal" in row && row.internal === true;

const Row = Schema.Struct({
  ...VariableFields.fields,
  serviceStackId: Schema.NonEmptyString,
});
const decodeRow = Schema.decodeUnknownOption(Row);

export const serviceVariableFamily: FamilySpec<"serviceVariable"> = {
  family: "serviceVariable",
  authority: "zerops",
  scope: { source: "zerops", suffix: "variables", leaving: "removed", demand: "detail" },
  zeropsReads: {
    read: ({ ownerId }, get) =>
      Effect.gen(function* () {
        const services = listedServices(yield* get(projectServicesPath(ownerId)));
        if (services === undefined) return null;
        const answers = yield* Effect.forEach(
          services,
          (id) =>
            // A service deleted since the list named it has no variables.
            get(`/service-stack/${encodeURIComponent(id)}/user-data?limit=${LIMIT}`, {
              body: { list: [], total: 0 },
            }),
          { concurrency: AT_ONCE },
        );
        const rows: unknown[] = [];
        for (const answer of answers) {
          const read = Option.getOrUndefined(decodeAnswer(answer));
          if (read === undefined || read.list.length < read.total) return null;
          rows.push(...read.list.filter((row) => !isInternal(row)));
        }
        return rows;
      }),
    refreshOn: ({ ownerId }, row, previous) => projectProcessEnded(ownerId, row, previous),
    decode: (raw) =>
      Option.match(decodeRow(raw), {
        onNone: () => null,
        onSome: (row) => {
          const { id, ...kept } = keptRow(row);
          return { id, version: null, value: { serviceId: row.serviceStackId, ...kept } };
        },
      }),
  },
};

/** One project's services' variables, read while demanded; the owner is the project's id. */
export const serviceVariablesScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(serviceVariableFamily, orgId, projectId);
