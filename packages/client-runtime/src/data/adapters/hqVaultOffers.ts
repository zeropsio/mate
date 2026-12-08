/**
 * What HQ offers the viewer on a project's Zerops Vault, read where Settings draws the Vault's
 * presses (`HqApi.vaultOffers`): each id the client names with its editability, answered with
 * whether the viewer may edit it and show its hidden value. HQ alone decides from the viewer's
 * role; the client joins the answer to its Zerops rows by id.
 *
 * @module data/adapters/hqVaultOffers
 */
import type { HqApi } from "../../zerops/hq/client.ts";

/** HQ's offers for each id named, through the organization's official HQ; rejects where HQ did not answer. */
export function readVaultOffers(api: Pick<HqApi, "vaultOffers">): HqApi["vaultOffers"] {
  return (projectId, editable, signal) => api.vaultOffers(projectId, editable, signal);
}
