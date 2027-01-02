export { sharedHq } from "./anchor.ts";
export type { ReadAccessRequest } from "@t3tools/contracts";
export {
  HQ_WRITE_UNCERTAIN,
  HqError,
  hqAccountChanged,
  makeHqApi,
  type HqAccessChange,
  type HqApi,
  type HqCreateBirth,
  type HqMate,
  type MateAsks,
  type HqEndpoint,
  type HqEnvironmentStart,
  type HqKeys,
  type HqParts,
  type HqBirthLeft,
  type HqLinkRefusal,
  type HqOperation,
  type HqPlaceOperation,
  type HqProposalApproval,
  type HqProposalEffect,
  type HqSocket,
  type HqStructure,
  type HqVaultRestartsStart,
  type HqAppContents,
  type OpenHqSocket,
} from "./client.ts";
export {
  deployAnswerFollowing,
  deployAnswerSaid,
  deployNoteSaid,
  type DeployAnswerJob,
} from "./deployAnswer.ts";
export type {
  HqDeletionChoice,
  HqDeletionFate,
  HqDeletionPart,
  HqDeletionPlan,
} from "./deletionPlan.ts";
export { deployStand } from "./deployEnd.ts";
export {
  followHandedOver,
  keepHandedOver,
  updateSaid,
  type AppDeployRollout,
} from "./deployHandover.logic.ts";
export {
  deployLogTarget,
  deployLogProcess,
  inspectDeployLog,
  type DeployLogTarget,
} from "./deployLog.ts";
export {
  birthFaceOf,
  heldOf,
  hqMateOffers,
  placedMenuRows,
  placedNames,
  placeListing,
  placeProjects,
  placementsOf,
  type HqMateOfferStates,
  type HqPlacement,
} from "./placement.ts";
export { hqStructureOf, type HqMates } from "./structure.ts";
export {
  type CanonicalHqEnvironment,
  UNREAD_ENVIRONMENT_LINE,
  unreadEnvironmentsWords,
  type UnreadEnvironment,
  jobInFlight,
  readNavigationEnvironments,
  type HqJob,
  type HqNavigationDeliveryEnvironment,
} from "./environments.ts";
export {
  artifactRefusalWords,
  birthRefusalWords,
  couldntRead,
  githubSendRefusalWords,
  halfMergedWords,
  HQ_NOT_OPEN,
  hqMergeOfferWords,
  hqOfferWords,
  hqRefusalWords,
  knownRefusalWords,
  CHANGED_SINCE_SEEN,
  KEPT_CODE_PLACE,
  projectNameHiddenHolder,
  ASK_CHANGED_WORDS,
  MERGE_TOO_LARGE,
  mergeLimitWords,
  MERGERS_WRITERS,
  mergeTooLargeWords,
  NOBODY_RELEASES,
  NOBODY_ROLLS_BACK,
  projectNameWords,
  hqDisagreesOn,
} from "./refusals.ts";
export { EMPTY_REGISTRY, registryFromHq, type ZeropsRegistry } from "./registry.ts";

export { selectGitCredentials, type GitCredentialSnapshot } from "./gitCredentialStore.ts";
export {
  HqProposalDecision,
  type HqVaultOffer,
  type HqProposalDecisionWrite,
  type HqRevealRecord,
} from "./chief.ts";

export { environmentFindings, problemPresentation, problemSaid, problemsFix } from "./problems.ts";
