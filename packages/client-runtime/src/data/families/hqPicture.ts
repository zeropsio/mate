/**
 * Immutable pictures HQ keeps — a change's, read while its description is drawn, and a task's,
 * read while its brief is drawn — each as the person.
 */
import { hqPicturePath, type HqPictureLink } from "@t3tools/shared/taskPictures";

import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { FamilySpec } from "./spec.ts";
import { scopeOf } from "./spec.ts";

export interface HqPictureKey {
  readonly orgId: string;
  readonly link: HqPictureLink;
}

const ownerParts = (link: HqPictureLink) =>
  "repo" in link ? [link.appId, link.repo, link.number, link.id] : [link.appId, link.id];

export const pictureOwner = (link: HqPictureLink): string => JSON.stringify(ownerParts(link));
export const pictureId = ({ orgId, link }: HqPictureKey): string =>
  JSON.stringify([orgId, ...ownerParts(link)]);

const decodeOwner = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Tuple([
        Schema.String,
        Schema.String,
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        Schema.String,
      ]),
      Schema.Tuple([Schema.String, Schema.String]),
    ]),
  ),
);

export function pictureLink(owner: string): HqPictureLink | null {
  const value = Option.getOrNull(decodeOwner(owner));
  if (value === null) return null;
  return value.length === 2
    ? { appId: value[0], id: value[1] }
    : { appId: value[0], repo: value[1], number: value[2], id: value[3] };
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqPicture: Blob;
  }
}

export const hqPictureFamily: FamilySpec<"hqPicture"> = {
  family: "hqPicture",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-picture", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => {
      const link = pictureLink(ownerId);
      if (link === null) throw new Error("Invalid HQ picture identity.");
      return hqPicturePath(link);
    },
    decode: (raw) => (raw instanceof Blob ? raw : null),
    freshMs: null,
  },
};

export const pictureScope = ({ orgId, link }: HqPictureKey) =>
  scopeOf(hqPictureFamily, orgId, pictureOwner(link));
