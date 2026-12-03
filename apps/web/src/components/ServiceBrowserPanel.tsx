import { addressAtUrl, offered, type AppAddress } from "@t3tools/client-runtime/zerops";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { previewWindowLocation, type PreviewWindowSource } from "~/zerops/previewWindowLocation";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import type { RightPanelSurface } from "../rightPanelStore";
import type { PreviewLocation } from "./zerops/preview/PreviewFoot";
import { PreviewFrame } from "./zerops/preview/PreviewFrame";
import { AddressVersionWords } from "./zerops/YourAppVersionWords";

function ServiceBrowserPanel({
  address,
  fullPage,
  onBack,
}: {
  readonly address: AppAddress;
  readonly fullPage: PreviewLocation | undefined;
  readonly onBack: () => void;
}) {
  return (
    <PreviewFrame
      back={{ label: "Conversation", go: onBack }}
      fullPage={fullPage}
      size="panel"
      version={<AddressVersionWords line={address.line} />}
      view={{ kind: "target", target: address }}
    />
  );
}

/** Keep each page mounted while switching tabs, preserving forms and in-page navigation. */
export function ServiceBrowserPanels({
  surfaces,
  activeSurfaceId,
  addresses,
  crewCopies = [],
  read = "ready",
  viewGroupId,
  source,
  onCloseSurface,
}: {
  surfaces: RightPanelSurface[];
  activeSurfaceId: string | null;
  addresses: ReadonlyArray<AppAddress>;
  crewCopies?: ReadonlyArray<AppAddress>;
  read?: AppAddressesRead;
  viewGroupId?: string | undefined;
  source?: PreviewWindowSource | undefined;
  onCloseSurface: (surface: RightPanelSurface) => void;
}) {
  return surfaces.map((surface) => {
    if (surface.kind !== "browser" || !("url" in surface)) return null;
    const listed = addressAtUrl(addresses, surface.url);
    const address = listed ?? addressAtUrl(crewCopies, surface.url);
    const deciding = address === undefined && read === "reading";
    return (
      <div
        key={`${surface.id}:${surface.url}`}
        className={surface.id === activeSurfaceId ? "flex h-full min-h-0 flex-col" : "hidden"}
      >
        {deciding ? null : address !== undefined && offered(address) ? (
          <ServiceBrowserPanel
            address={{ ...address, url: surface.url }}
            fullPage={
              listed !== undefined && viewGroupId !== undefined
                ? previewWindowLocation(viewGroupId, surface.url, source)
                : undefined
            }
            onBack={() => onCloseSurface(surface)}
          />
        ) : (
          <Text className="p-4" render={<p />} variant="description">
            {address === undefined
              ? "Preview is available only for known service domains."
              : address.line.join(" · ")}
            {address === undefined && isBrowsableUrl(surface.url) ? (
              <>
                {" "}
                <InlineButton render={<a href={surface.url} rel="noreferrer" target="_blank" />}>
                  New tab
                </InlineButton>
              </>
            ) : null}
          </Text>
        )}
      </div>
    );
  });
}
