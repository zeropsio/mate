import { useSettingsForTarget } from "../../hooks/useSettings";
import { useEnvironment, usePrimaryEnvironmentId } from "../../state/environments";
import { useLastRouteEnvironmentId, useMateHeld } from "../../zerops/accountEnvironments";
import { useMateReach, useReadOnlyMates } from "../../zerops/useMateReadOnly";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { generalSettingsEnvironment, generalSettingsTarget } from "./SettingsPanels.logic";

/** The settings Settings › General shows, and the Mate its server settings are saved in. */
export function useGeneralSettings() {
  const directory = useZeropsMateDirectory();
  const readOnly = useReadOnlyMates();
  const id = generalSettingsEnvironment(
    useLastRouteEnvironmentId(),
    usePrimaryEnvironmentId(),
    directory,
    readOnly,
  );
  useMateHeld(id);
  const environment = useEnvironment(id);
  const mate = id === null ? null : directory.get(id);
  const { operate } = useMateReach(id);
  const target = generalSettingsTarget(
    environment,
    operate && (mate?.projectId === undefined || !readOnly.has(mate.projectId)),
    mate?.name ?? environment?.label,
  );
  return { ...useSettingsForTarget(target.editable), target };
}
