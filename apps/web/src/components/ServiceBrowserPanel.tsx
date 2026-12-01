import type { MateAddress } from "@t3tools/client-runtime/zerops/mateAddresses";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { serviceForPreview } from "@t3tools/client-runtime/zerops/serviceBrowserPolicy";
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  AppWindowIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  RotateCwIcon,
} from "lucide-react";
import type { RightPanelSurface } from "../rightPanelStore";
import { PanelBar } from "./ui/panel-bar";
import { Button, InlineButton } from "./ui/button";
import { Text } from "~/components/ui/text";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { previewFrameSandbox, previewKey } from "~/zerops/previewFrame";
import { previewWindowLocation } from "./zerops/previewWindow/previewWindow.logic";
import { addressForSite } from "./zerops/browserSites.logic";
import { AddressVersionWords } from "./zerops/YourAppVersionWords";

/**
 * The Preview's link, copied whole. Its mark keeps room for the version line.
 */
function CopyLink({ url }: { readonly url: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "link" });
  return (
    <Button
      aria-label={isCopied ? "Link copied" : "Copy link"}
      variant="ghost"
      size="icon-sm"
      title="Copy link"
      onClick={() => copyToClipboard(url, undefined)}
    >
      {isCopied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

/**
 * What tells the version a service runs from the next: when it went live. The
 * topology carries no version id; a pushed frame names the times but not the
 * name, so the name is only the fallback — joining both would read one deploy
 * as two as the frames alternate. Undefined while nothing names a version.
 */
export function deployedVersionKey(deploy: ZeropsTopologyService["deploy"]): string | undefined {
  return deploy?.activatedAt ?? deploy?.name;
}

/** A frame that names no version keeps the one named last rather than reloading the page. */
export function nextHeldVersion(
  held: string | undefined,
  incoming: string | undefined,
): string | undefined {
  return incoming ?? held;
}

/**
 * Public websites run in the user's browser, independently of the agent's
 * browser session.
 *
 * It used to carry a permanent footer — "Page not showing? Some sites block
 * embedded previews." — under every preview, with a second *Open in new tab*
 * in it. Whether a frame painted cannot be read from here: measured in Chrome
 * 2026-09-19, a site that refuses framing and a site that does not both fire
 * `load` and both throw `SecurityError` on a cross-origin read, so the line
 * could never become conditional. A sentence that is wrong almost every time
 * it is shown, under a strip of preview it costs, is worse than the escape
 * hatch it duplicated — so the escape hatch keeps its words and the apology
 * goes.
 *
 * The cookie note is the opposite case: it is true of every preview. A
 * `*.zerops.app` host is its own site (the public suffix list), so the frame
 * is cross-site wherever Mate runs, and a browser keeps out the cookies a
 * site sets without `SameSite=None` — measured 2026-09-29, Chrome refused a
 * Medusa storefront's cookie in the frame and stored it top-level. So sign-ins
 * and carts fail here. It is said on the way out, *Open in new tab*'s hover, never as a row over
 * the site: the panel is the address row and the site, edge to edge (the owner, 2026-10-18).
 */
function ServiceBrowserPanel({
  service,
  url,
  deployedVersion,
  address,
  viewGroupId,
}: {
  service: string;
  url: string;
  address?: MateAddress | undefined;
  /** The application of the site, where it has a window with Mate's bar. */
  viewGroupId?: string | undefined;
  /** {@link deployedVersionKey} of the service; a change reloads the page. */
  deployedVersion?: string | undefined;
}) {
  const [revision, setRevision] = useState(0);
  const [heldVersion, setHeldVersion] = useState(deployedVersion);
  const version = nextHeldVersion(heldVersion, deployedVersion);
  if (version !== heldVersion) setHeldVersion(version);
  if (!isBrowsableUrl(url)) return null;
  const role = address?.role;
  return (
    <section
      className="flex h-full min-h-0 flex-col bg-background"
      aria-label={`${service} preview`}
    >
      {/* The panel's one row above the page: where it is, reload, and the way out to a tab. */}
      <PanelBar data-site-address-row>
        {role === undefined ? (
          <>
            <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 text-caption">
              <InlineButton
                tone="muted"
                className="max-w-full"
                render={<a href={url} target="_blank" rel="noreferrer" />}
              >
                <span className="truncate font-normal">
                  {url.replace(/^https?:\/\//u, "").replace(/\/$/u, "")}
                </span>
              </InlineButton>
            </span>
          </>
        ) : (
          <AddressVersionWords role={role} version={address?.version} />
        )}
        <div className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Reload ${service}`}
            onClick={() => setRevision((value) => value + 1)}
          >
            <RotateCwIcon />
          </Button>
          {/* The one control that survives a frame the site refused to draw, so
              it says what it is rather than making a person hover an icon over a
              blank page to find out. */}
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 text-muted-foreground"
            title="Browsers block most cookies here, so sign-ins and carts need a new tab."
            render={<a href={url} target="_blank" rel="noreferrer" />}
          >
            <ExternalLinkIcon />
            Open in new tab
          </Button>
          {viewGroupId === undefined ? null : (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Open with Mate bar"
              title="Open with Mate bar"
              render={
                <Link
                  {...previewWindowLocation(viewGroupId, new URL(url).hostname)}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              <AppWindowIcon />
            </Button>
          )}
          {role === "preview" ? <CopyLink url={url} /> : null}
        </div>
      </PanelBar>
      <iframe
        key={previewKey(version, revision)}
        title={`${service} live preview`}
        src={url}
        className="min-h-0 w-full flex-1 border-0 bg-background"
        sandbox={previewFrameSandbox(url)}
        referrerPolicy="no-referrer"
      />
    </section>
  );
}

const NO_ADDRESSES: ReadonlyArray<MateAddress> = [];

const hostnameOf = (href: string): string | null => {
  try {
    return new URL(href).hostname;
  } catch {
    return null;
  }
};

/** Keep each page mounted while switching tabs, preserving forms and in-page navigation. */
export function ServiceBrowserPanels({
  surfaces,
  activeSurfaceId,
  services,
  addresses = NO_ADDRESSES,
  addressesKnown = true,
  viewGroupId,
}: {
  surfaces: RightPanelSurface[];
  activeSurfaceId: string | null;
  services: readonly ZeropsTopologyService[] | undefined;
  /** The Mate's list of addresses, including its application's places. */
  addresses?: ReadonlyArray<MateAddress>;
  /** Whether the account has read every project those addresses come from. */
  addressesKnown?: boolean;
  viewGroupId?: string | undefined;
}) {
  return surfaces.map((surface) => {
    if (surface.kind !== "browser" || !("url" in surface)) return null;
    const owner = serviceForPreview(surface.url, services);
    const host = hostnameOf(surface.url);
    const known =
      owner !== null ||
      (host !== null && addresses.some((address) => hostnameOf(address.url) === host));
    // A restored tab waits for what decides it rather than refusing and then loading.
    const deciding = !known && (services === undefined || !addressesKnown);
    return (
      <div
        key={`${surface.id}:${surface.url}`}
        className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}
      >
        {deciding ? null : known ? (
          <ServiceBrowserPanel
            service={surface.service}
            url={surface.url}
            viewGroupId={viewGroupId}
            address={addressForSite(addresses, surface.url)}
            deployedVersion={
              owner === null
                ? undefined
                : deployedVersionKey(
                    services?.find((service) => service.hostname === owner)?.deploy,
                  )
            }
          />
        ) : (
          <Text className="p-4" render={<p />} variant="description">
            Preview is available only for known service domains.{" "}
            <InlineButton render={<a href={surface.url} rel="noreferrer" target="_blank" />}>
              Open in new tab
            </InlineButton>
          </Text>
        )}
      </div>
    );
  });
}
