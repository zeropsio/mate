/** A change's record with the review HQ recorded of it: no repository is read for it. */
import { ChangeMetadataResponse, changeQuerySuffix } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { changeReadRequest } from "./hqChangeRead.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";
const decode = Schema.decodeUnknownOption(ChangeMetadataResponse);
declare module "../model.ts" {
  interface FamilyValues {
    readonly hqChangeMetadata: ChangeMetadataResponse;
  }
}
export const hqChangeMetadataFamily: FamilySpec<"hqChangeMetadata"> = {
  family: "hqChangeMetadata",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-change-metadata",
    leaving: "removed",
    demand: "detail",
    // A change's page stands whole on a return; its next hold reads it again (`hqNavigationLink`).
    released: "kept",
  },
  sampled: {
    path: ({ ownerId }) => {
      const request = changeReadRequest(ownerId);
      if (request === null) throw new Error("Invalid change identity.");
      const { appId, number } = request.link;
      const repo = request.snapshot?.repo;
      return `/api/apps/${encodeURIComponent(appId)}/changes/${number}/metadata${changeQuerySuffix(repo === undefined ? {} : { repo })}`;
    },
    freshMs: null,
    decode: (raw) => Option.getOrNull(decode(raw)),
  },
};
export const changeMetadataScope = (orgId: string, owner: string) =>
  scopeOf(hqChangeMetadataFamily, orgId, owner);
