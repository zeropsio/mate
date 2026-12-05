import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";

/** The same repositories the Board and project page use for their settings. */
export function useSettingsRepositories(groupId: string) {
  useHqAppDetailHold([groupId]);
  const flow = useCompactProjectFlows([groupId]).flows.get(groupId);
  return flow?.codeRepos ?? flow?.repos;
}
