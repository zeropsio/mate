import type { HqApi } from "../../zerops/hq/client.ts";
import type { AccountStore } from "../store.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import type { PressPort } from "../operations/coordinator.ts";
import { makeMateEntries } from "./hqMateEntries.ts";
import { makeActivity } from "./hqActivity.ts";
import { makeBrowsers } from "./hqBrowsers.ts";
import { makeBell } from "./hqBellDevices.ts";
import { makeArtifacts } from "./hqArtifacts.ts";
import { makeAutomationSettings } from "./hqAutomation.ts";
import { makeGitBrowseReads } from "./hqGitBrowse.ts";
import { makeGitCredentials } from "./hqGitCredentials.ts";
import { makeNewProjectAccess } from "./hqNewProjectAccess.ts";
import { makeObserveCredential } from "./hqObserveCredential.ts";
import { makeReadAccessRequests } from "./hqReadAccess.ts";
import { makeRepoGovernance } from "./hqRepoGovernance.ts";
import { makeRollbackPlans } from "./hqRollbackPlan.ts";
import { makeSettingsAccess } from "./hqSettingsAccess.ts";
import { makeSettingsReadHosts, type SettingsReadScope } from "./hqSettingsReads.ts";
import { makeTakeOver } from "./hqTakeOver.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";
import { makeTierTags } from "./hqTierTags.ts";
import { makeFollow } from "./hqFollow.ts";
import { makeVoiceUsage } from "./hqVoiceUsage.ts";
import { makeMadeUsage } from "./hqMadeUsage.ts";
import { makeAssistantRequest } from "./hqAssistantRequest.ts";

const factories = {
  activity: makeActivity,
  mateEntries: makeMateEntries,
  artifacts: makeArtifacts,
  automation: makeAutomationSettings,
  bell: makeBell,
  browsers: makeBrowsers,
  gitBrowse: ({ store, api }: { store: AccountStore; api: HqApi }) =>
    makeGitBrowseReads(store, api),
  gitCredentials: makeGitCredentials,
  newProjectAccess: makeNewProjectAccess,
  observeCredential: makeObserveCredential,
  readAccessRequests: makeReadAccessRequests,
  repoGovernance: makeRepoGovernance,
  rollbackPlan: makeRollbackPlans,
  access: makeSettingsAccess,
  takeOver: makeTakeOver,
  taskSources: makeTaskSourceSettings,
  tierTags: makeTierTags,
  follow: makeFollow,
  voiceUsage: makeVoiceUsage,
  madeUsage: makeMadeUsage,
  assistantRequest: makeAssistantRequest,
};

export type SettingsReadKind = keyof typeof factories;
type SettingsReadHosts = { [Kind in SettingsReadKind]: ReturnType<(typeof factories)[Kind]> };
export type AccountSettingsReads = SettingsReadScope<SettingsReadHosts>;

export function makeAccountSettingsReads(
  store: AccountStore,
  makeId: () => string,
  signals: PlatformSignals,
  presses?: PressPort,
) {
  return makeSettingsReadHosts<SettingsReadHosts>(store, makeId, signals, factories, presses);
}
