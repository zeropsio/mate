/**
 * Which release this program is, written into it by the build that publishes it
 * (`scripts/lib/connector-release.ts`): its version and the digest of the tunnel it goes with on each kind
 * of computer. A program from a Mate's own bundle is none, and takes the live one over.
 *
 * @module computer/host/release
 */
import type { ConnectorRelease } from "@t3tools/shared/connectorReleases";

declare const __CONNECTOR_RELEASE__: ConnectorRelease | undefined;

export const RELEASE: ConnectorRelease | undefined =
  typeof __CONNECTOR_RELEASE__ === "undefined" ? undefined : __CONNECTOR_RELEASE__;
