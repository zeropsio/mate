import { workspaceQuery, workspaceCommand, vcsStatus } from "./workspace";
export const vcsEnvironment = {
  listRefs: workspaceQuery("refs"),
  status: vcsStatus,
  refreshStatus: workspaceCommand("mate-vcs-refresh-status"),
};
