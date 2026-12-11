import { workspaceQuery, workspaceCommand, vcsStatus } from "./workspace";
export const vcsEnvironment = {
  listRefs: workspaceQuery("refs"),
  status: vcsStatus,
  pull: workspaceCommand("mate-vcs-pull"),
  refreshStatus: workspaceCommand("mate-vcs-refresh-status"),
};
