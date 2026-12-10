/**
 * The one addresses sheet, over whatever is on screen: the place the last door opened
 * (`useAddressesSheet`), until the person closes it. It holds that place's addresses page
 * (`PlaceAddressesPage`), which reads what it needs only while the sheet stands.
 */
import { useState } from "react";

import { Dialog, DialogPopup } from "~/components/ui/dialog";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAddressesSheet } from "~/zerops/addressesSheet";

import { PlaceAddressesPage } from "./PlaceAddressesPage";

export function AddressesSheetHost() {
  const target = useAddressesSheet((state) => state.target);
  const close = useAddressesSheet((state) => state.close);
  const [shown, setShown] = useState(target);
  if (target !== null && target !== shown) setShown(target);
  const application = useApplicationPlaces(shown?.groupId ?? "");
  const line = application.places.find((each) => each.projectId === shown?.projectId);
  const place =
    shown?.place ??
    (line === undefined
      ? { name: "This project", kind: "production" as const }
      : {
          name: line.name,
          kind: line.kind === "stage" ? ("stage" as const) : ("production" as const),
        });
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onOpenChangeComplete={(open) => {
        if (!open && useAddressesSheet.getState().target === null) setShown(null);
      }}
      open={target !== null}
    >
      {shown === null ? null : (
        <DialogPopup
          aria-label={`${place.name}'s addresses`}
          // As tall as what it holds, up to the window, with even margins above and below.
          className="max-h-[min(55.5rem,calc(100dvh-3rem))] max-w-[48.75rem] overflow-y-auto"
          data-zerops-surface="addresses-sheet"
          key={`${shown.orgId}/${shown.projectId}/${shown.intent ?? ""}`}
          placement="center"
        >
          <PlaceAddressesPage
            domain={shown.domain}
            intent={shown.intent}
            orgId={shown.orgId}
            place={place}
            projectId={shown.projectId}
          />
        </DialogPopup>
      )}
    </Dialog>
  );
}
