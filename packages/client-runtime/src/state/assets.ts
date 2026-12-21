import { AssetResource, EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { withBasePath } from "@t3tools/shared/basePath";

class InvalidAssetCollectionKeyError extends Schema.TaggedError<InvalidAssetCollectionKeyError>()(
  "InvalidAssetCollectionKeyError",
  {
    key: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Invalid asset collection atom key: ${JSON.stringify(this.key)}.`;
  }
}

const decodeAssetCollectionKey = Schema.decodeUnknownSync(
  Schema.Tuple([EnvironmentId, Schema.Array(AssetResource)]),
);

export function parseAssetCollectionKey(
  key: string,
): readonly [EnvironmentId, ReadonlyArray<AssetResource>] {
  try {
    return decodeAssetCollectionKey(JSON.parse(key));
  } catch (cause) {
    throw new InvalidAssetCollectionKeyError({ key, cause });
  }
}

/**
 * The server hands back root-absolute asset routes (`/api/assets/...`), so the
 * route is joined onto the environment's base URL: resolving it with a plain
 * `new URL` would discard the prefix the environment is proxied under.
 */
export function resolveAssetUrl(httpBaseUrl: string, relativeUrl: string): string | null {
  try {
    return withBasePath(httpBaseUrl, relativeUrl);
  } catch {
    return null;
  }
}
