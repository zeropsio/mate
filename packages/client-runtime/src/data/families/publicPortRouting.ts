/**
 * Zerops public port routings: each port a project opens straight to the internet on its own IP
 * address (a database client's way in), with who may connect. One project's, observed by a filtered
 * registration pair while its Addresses page or a port write needs them: the `listStream` hears a
 * port opened or gone, the `updateStream` its changes. Zerops has no plain read of them
 * (`GET /project/{id}/public-port-routing` answers 404, 2026-12-23).
 *
 * The search is refused to a viewer without organization read (as the domain routings' is, read
 * 2026-10-14): that refusal is this listing's alone.
 *
 * @module data/families/publicPortRouting
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

/** One open port as its row says it. */
export interface PublicPortRoutingValue {
  readonly projectId?: string;
  readonly serviceStackId: string;
  /** `IP_V6`, the project's own and free, or `IP_V4`, the project's own paid IPv4. */
  readonly publicIpType: string;
  readonly publicPort: number;
  readonly internalPort: number;
  /** `tcp` or `udp`. */
  readonly internalProtocol: string;
  /** `WHITELIST`: only the ranges may connect; `BLACKLIST`: everyone but them. */
  readonly firewallPolicy: string;
  readonly firewallIpRanges: ReadonlyArray<string>;
  /** When Zerops last changed it: a write's end is read only from what came after it. */
  readonly lastUpdate?: string;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly publicPortRouting: PublicPortRoutingValue;
  }
}

const Said = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(Schema.Union([schema, Schema.Null]));

const Row = Schema.Struct({
  id: Schema.String,
  projectId: Schema.optionalKey(Schema.String),
  serviceStackId: Schema.String,
  publicIpType: Schema.String,
  publicPort: Schema.Finite,
  internalPort: Schema.Finite,
  internalProtocol: Schema.String,
  firewallPolicy: Said(Schema.String),
  firewallIpRanges: Said(Schema.Array(Schema.String)),
  lastUpdate: Said(Schema.String),
  _version: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.Null])),
});
const decodeRow = Schema.decodeUnknownOption(Row);

/** What a surface demands for one project's open ports. */
export const PROJECT_PORTS_LISTING = "projectPorts";

export const publicPortRoutingFamily: FamilySpec<"publicPortRouting"> = {
  family: "publicPortRouting",
  authority: "zerops",
  scope: { source: "zerops", suffix: "portRoutings", leaving: "removed", demand: "detail" },
  zerops: {
    entity: "public-port-routing",
    decode: (raw) =>
      Option.match(decodeRow(raw), {
        onNone: () => null,
        onSome: ({ id, _version, projectId, firewallPolicy, firewallIpRanges, ...row }) => ({
          id,
          version: _version ?? null,
          value: {
            ...(projectId === undefined ? {} : { projectId }),
            serviceStackId: row.serviceStackId,
            publicIpType: row.publicIpType,
            publicPort: row.publicPort,
            internalPort: row.internalPort,
            internalProtocol: row.internalProtocol,
            // No policy said is nobody kept out: the platform's own default.
            firewallPolicy: firewallPolicy ?? "BLACKLIST",
            firewallIpRanges: firewallIpRanges ?? [],
            ...(row.lastUpdate == null ? {} : { lastUpdate: row.lastUpdate }),
          },
        }),
      }),
  },
  details: [
    {
      suffix: PROJECT_PORTS_LISTING,
      leaving: "removed",
      zerops: {
        subscription: ({ orgId, ownerId }) => [
          { name: "clientId", operator: "eq", value: orgId },
          { name: "projectId", operator: "eq", value: ownerId },
        ],
      },
    },
  ],
};

/** One project's open ports: every member of it is one. */
export const projectPortsScope = (orgId: string, projectId: string): ScopeKey =>
  `zerops:${orgId}:${PROJECT_PORTS_LISTING}:${projectId}`;
