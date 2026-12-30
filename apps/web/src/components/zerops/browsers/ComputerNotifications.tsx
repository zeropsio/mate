import { useState } from "react";
import { useBellDevices } from "~/zerops/bellSettings";
import { offersBell } from "./browserDisplay";
import { NotificationOffer } from "./NotificationOffer";

export function ComputerNotifications({ close }: { readonly close: () => void }) {
  const [asked, setAsked] = useState(false);
  const { here } = useBellDevices();
  if (!here || !offersBell(here, asked)) return null;
  return (
    <NotificationOffer
      here={here}
      turnOn={() => {
        setAsked(true);
        here.onSet(true);
      }}
      close={close}
    />
  );
}
