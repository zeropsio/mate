/**
 * Which organization of the signed-in person holds what the page's address names: the question of
 * `openingAhead.ts`, asked with the access of the app's own Zerops client. Apart from it, because the
 * boot entry's script carries none of the data layer.
 */
import { zeropsAccessToken } from "@t3tools/client-runtime/data";
import type { ZeropsApiClient } from "@t3tools/client-runtime/zerops";

import { addressHolder, type AddressHolder } from "./openingAhead";

export const addressOrganization = (
  userId: string,
  client: ZeropsApiClient,
): AddressHolder | null => addressHolder(userId, zeropsAccessToken(client));
