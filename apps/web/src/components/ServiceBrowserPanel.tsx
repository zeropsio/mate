import { addressAtUrl, offered, type AppAddress } from "@t3tools/client-runtime/zerops";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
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
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { previewWindowLocation } from "./zerops/previewWindow/previewWindow.logic";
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
  url,
  address,
  viewGroupId,
}: {
  url: string;
  address: AppAddress;
  /** The application of the site, where it has a window with Mate's bar. */
  viewGroupId?: string | undefined;
}) {
  const [revision, setRevision] = useState(0);
  const { host, line, place, tab, versionKey } = address;
  return (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label={tab}>
      {/* The panel's one row above the page: where it is, reload, and the way out to a tab. */}
      <PanelBar data-site-address-row>
        {place === undefined ? (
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
          <AddressVersionWords line={line} />
        )}
        <div className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Reload ${tab}`}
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
                  {...previewWindowLocation(viewGroupId, host)}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              <AppWindowIcon />
            </Button>
          )}
          {place === "preview" ? <CopyLink url={url} /> : null}
        </div>
      </PanelBar>
      <iframe
        key={previewKey(versionKey, revision)}
        title={tab}
        src={url}
        className="min-h-0 w-full flex-1 border-0 bg-background"
        sandbox={previewFrameSandbox(url)}
        referrerPolicy="no-referrer"
      />
    </section>
  );
}

/** Keep each page mounted while switching tabs, preserving forms and in-page navigation. */
export function ServiceBrowserPanels({
  surfaces,
  activeSurfaceId,
  addresses,
  read = "ready",
  viewGroupId,
}: {
  surfaces: RightPanelSurface[];
  activeSurfaceId: string | null;
  addresses: ReadonlyArray<AppAddress>;
  read?: AppAddressesRead;
  viewGroupId?: string | undefined;
}) {
  return surfaces.map((surface) => {
    if (surface.kind !== "browser" || !("url" in surface)) return null;
    const address = addressAtUrl(addresses, surface.url);
    const deciding = address === undefined && read === "reading";
    return (
      <div
        key={`${surface.id}:${surface.url}`}
        className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}
      >
        {deciding ? null : address !== undefined && offered(address) ? (
          <ServiceBrowserPanel url={surface.url} viewGroupId={viewGroupId} address={address} />
        ) : (
          <Text className="p-4" render={<p />} variant="description">
            {address === undefined
              ? "Preview is available only for known service domains."
              : address.line.join(" · ")}
            {address === undefined && isBrowsableUrl(surface.url) ? (
              <>
                {" "}
                <InlineButton render={<a href={surface.url} rel="noreferrer" target="_blank" />}>
                  Open in new tab
                </InlineButton>
              </>
            ) : null}
          </Text>
        )}
      </div>
    );
  });
}
