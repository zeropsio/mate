/**
 * Names the change and the version or history page a caller asked HQ to read.
 */
import { ChangeDetailQuery, type ChangeLink } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
export interface ChangeReadRequest {
  readonly link: ChangeLink;
  readonly snapshot?: ChangeDetailQuery;
  readonly versionsAfter?: string;
}
export const changeReadOwner = (request: ChangeReadRequest): string => JSON.stringify(request);
const Owner = Schema.fromJsonString(
  Schema.Struct({
    link: Schema.Struct({ appId: Schema.String, repo: Schema.String, number: Schema.Int }),
    snapshot: Schema.optionalKey(ChangeDetailQuery),
    versionsAfter: Schema.optionalKey(Schema.String),
  }),
);
const decodeOwner = Schema.decodeUnknownOption(Owner);
export const changeReadRequest = (owner: string): ChangeReadRequest | null =>
  Option.getOrNull(decodeOwner(owner));
export const changeReadId = (orgId: string, owner: string): string =>
  JSON.stringify([orgId, owner]);
