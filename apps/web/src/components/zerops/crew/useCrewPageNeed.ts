import type { CrewAccess } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewmateNeed } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import type { CrewSnapshot } from "@t3tools/contracts";
import type { HourClock } from "@t3tools/shared/dateWords";
import { useEffect, useRef } from "react";

import type { CrewTabView } from "~/zerops/crew/crewTab";
import { crewDeliveryFix } from "./CrewRows.logic";

export function useCrewPageNeed(
  snapshot: CrewSnapshot | null,
  current: boolean,
  view: CrewTabView | null,
  setView: (view: CrewTabView) => void,
  access: CrewAccess,
  mateName: string,
  clock: HourClock,
) {
  const delivery =
    view?.handle == null || snapshot === null
      ? null
      : crewDeliveryFix(snapshot, view.handle, view.deliveryId, mateName, clock);
  const resolved = useRef<CrewTabView | null>(null);
  const found = delivery !== null;
  useEffect(() => {
    if (view?.deliveryId === undefined) return;
    if (found) resolved.current = view;
    else if (current && snapshot !== null && resolved.current === view) {
      const { deliveryId: _cleared, ...page } = view;
      setView(page);
    }
  }, [current, found, setView, snapshot, view]);

  const action = delivery?.action;
  const fix = action && access.command(action.command) === null ? action : null;
  const pageNeed =
    view?.handle == null || view.deliveryId !== undefined || snapshot === null
      ? null
      : crewmateNeed(
          { crewId: snapshot.crewId, needs: snapshot.attention, crewmates: snapshot.crewmates },
          view.handle,
        );
  return { delivery, fix, pageNeed };
}
