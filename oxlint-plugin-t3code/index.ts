import { definePlugin } from "@oxlint/plugins";

import crewBoundary from "./rules/crew-boundary.ts";
import clipboardOwner from "./rules/clipboard-owner.ts";
import failureWordsOwner from "./rules/failure-words-owner.ts";
import noticeDoor from "./rules/notice-door.ts";
import dateWordsOwner from "./rules/date-words-owner.ts";
import listWordsOwner from "./rules/list-words-owner.ts";
import toneMeaning from "./rules/tone-meaning.ts";
import clockOwner from "./rules/clock-owner.ts";
import accountMemoryOwner from "./rules/account-memory-owner.ts";
import confirmOwner from "./rules/confirm-owner.ts";
import portedZoneBoundary from "./rules/ported-zone-boundary.ts";
import zcpVerbList from "./rules/zcp-verb-list.ts";
import noOldProductName from "./rules/no-old-product-name.ts";
import noBasenameCollision from "./rules/no-basename-collision.ts";
import engineBoundary from "./rules/engine-boundary.ts";
import engineDomainPure from "./rules/engine-domain-pure.ts";
import namespaceNodeImports from "./rules/namespace-node-imports.ts";
import noAllowedFold from "./rules/no-allowed-fold.ts";
import noArbitraryValues from "./rules/no-arbitrary-values.ts";
import noEnvironmentAsProject from "./rules/no-environment-as-project.ts";
import noFailureToEmpty from "./rules/no-failure-to-empty.ts";
import noFramePerTick from "./rules/no-frame-per-tick.ts";
import noGlobalProcessRuntime from "./rules/no-global-process-runtime.ts";
import noHermesUnsupportedApis from "./rules/no-hermes-unsupported-apis.ts";
import noInfiniteMotion from "./rules/no-infinite-motion.ts";
import noInlineSchemaCompile from "./rules/no-inline-schema-compile.ts";
import noLegacyNoticeApi from "./rules/no-legacy-notice-api.ts";
import noLegacyNoticePolicy from "./rules/no-legacy-notice-policy.ts";
import noLegacyVocabulary from "./rules/no-legacy-vocabulary.ts";
import noManualEffectRuntimeInTests from "./rules/no-manual-effect-runtime-in-tests.ts";
import noNativeTitleTooltip from "./rules/no-native-title-tooltip.ts";
import noTestInLoop from "./rules/no-test-in-loop.ts";
import noTooltipRepeat from "./rules/no-tooltip-repeat.ts";
import noPlatformGlobals from "./rules/no-platform-globals.ts";
import noHqSessionCode from "./rules/no-hq-session-code.ts";
import noRawControls from "./rules/no-raw-controls.ts";
import preferItemGrounds from "./rules/prefer-item-grounds.ts";
import preferFailure from "./rules/prefer-failure.ts";
import preferCodeBlock from "./rules/prefer-code-block.ts";
import noHandPopup from "./rules/no-hand-popup.ts";
import preferMarks from "./rules/prefer-marks.ts";
import preferMeter from "./rules/prefer-meter.ts";
import pageTitleIsPageHeader from "./rules/page-title-is-page-header.ts";
import kitModuleShown from "./rules/kit-module-shown.ts";
import surfaceInFlow from "./rules/surface-in-flow.ts";
import flowRendersOnly from "./rules/flow-renders-only.ts";
import preferText from "./rules/prefer-text.ts";
import noSizedSlotIcon from "./rules/no-sized-slot-icon.ts";
import noHandDrawnBox from "./rules/no-hand-drawn-box.ts";
import noHandDrawnRules from "./rules/no-hand-drawn-rules.ts";
import noRemoteDataInBrowserStorage from "./rules/no-remote-data-in-browser-storage.ts";
import noRemoteIoOutsideDataLayer from "./rules/no-remote-io-outside-data-layer.ts";
import noRetiredMechanism from "./rules/no-retired-mechanism.ts";
import noRestyle from "./rules/no-restyle.ts";
import noUnguardedStorageWrite from "./rules/no-unguarded-storage-write.ts";
import noUpwardComponentsImport from "./rules/no-upward-components-import.ts";
import noUpwardDataImport from "./rules/no-upward-data-import.ts";
import reducedMotionHome from "./rules/reduced-motion-home.ts";
import protectedRootsRenderOnly from "./rules/protected-roots-render-only.ts";
import knownValueInRuntime from "./rules/known-value-in-runtime.ts";
import ownerMap from "./rules/owner-map.ts";
import zeropsRuntimeZones from "./rules/zerops-runtime-zones.ts";
import routeNesting from "./rules/route-nesting.ts";
import storedStateOwner from "./rules/stored-state-owner.ts";
import noUnknownClasses from "./rules/no-unknown-classes.ts";
import noThemeEscapeHatches from "./rules/no-theme-escape-hatches.ts";
import runAdmissionDoor from "./rules/run-admission-door.ts";
import pressDoor from "./rules/press-door.ts";
import requireStaticClasses from "./rules/require-static-classes.ts";
import noUnscopedHas from "./rules/no-unscoped-has.ts";
import preferCatchTags from "./rules/prefer-catch-tags.ts";
import requireSuppressionReason from "./rules/require-suppression-reason.ts";

export default definePlugin({
  meta: {
    name: "t3code",
  },
  rules: {
    "crew-boundary": crewBoundary,
    "clipboard-owner": clipboardOwner,
    "failure-words-owner": failureWordsOwner,
    "notice-door": noticeDoor,
    "date-words-owner": dateWordsOwner,
    "list-words-owner": listWordsOwner,
    "tone-meaning": toneMeaning,
    "clock-owner": clockOwner,
    "account-memory-owner": accountMemoryOwner,
    "confirm-owner": confirmOwner,
    "ported-zone-boundary": portedZoneBoundary,
    "zcp-verb-list": zcpVerbList,
    "no-old-product-name": noOldProductName,
    "no-basename-collision": noBasenameCollision,
    "engine-boundary": engineBoundary,
    "engine-domain-pure": engineDomainPure,
    "namespace-node-imports": namespaceNodeImports,
    "no-allowed-fold": noAllowedFold,
    "no-arbitrary-values": noArbitraryValues,
    "no-environment-as-project": noEnvironmentAsProject,
    "no-failure-to-empty": noFailureToEmpty,
    "no-frame-per-tick": noFramePerTick,
    "no-global-process-runtime": noGlobalProcessRuntime,
    "no-hermes-unsupported-apis": noHermesUnsupportedApis,
    "no-infinite-motion": noInfiniteMotion,
    "no-inline-schema-compile": noInlineSchemaCompile,
    "no-legacy-notice-api": noLegacyNoticeApi,
    "no-legacy-notice-policy": noLegacyNoticePolicy,
    "no-legacy-vocabulary": noLegacyVocabulary,
    "no-manual-effect-runtime-in-tests": noManualEffectRuntimeInTests,
    "no-native-title-tooltip": noNativeTitleTooltip,
    "no-test-in-loop": noTestInLoop,
    "no-tooltip-repeat": noTooltipRepeat,
    "no-platform-globals": noPlatformGlobals,
    "no-hq-session-code": noHqSessionCode,
    "no-raw-controls": noRawControls,
    "prefer-item-grounds": preferItemGrounds,
    "prefer-failure": preferFailure,
    "prefer-code-block": preferCodeBlock,
    "no-hand-popup": noHandPopup,
    "prefer-marks": preferMarks,
    "prefer-meter": preferMeter,
    "page-title-is-page-header": pageTitleIsPageHeader,
    "kit-module-shown": kitModuleShown,
    "surface-in-flow": surfaceInFlow,
    "flow-renders-only": flowRendersOnly,
    "prefer-text": preferText,
    "no-sized-slot-icon": noSizedSlotIcon,
    "no-hand-drawn-box": noHandDrawnBox,
    "no-hand-drawn-rules": noHandDrawnRules,
    "no-remote-data-in-browser-storage": noRemoteDataInBrowserStorage,
    "no-remote-io-outside-data-layer": noRemoteIoOutsideDataLayer,
    "no-restyle": noRestyle,
    "no-retired-mechanism": noRetiredMechanism,
    "no-unknown-classes": noUnknownClasses,
    "no-unguarded-storage-write": noUnguardedStorageWrite,
    "no-upward-components-import": noUpwardComponentsImport,
    "no-upward-data-import": noUpwardDataImport,
    "reduced-motion-home": reducedMotionHome,
    "protected-roots-render-only": protectedRootsRenderOnly,
    "known-value-in-runtime": knownValueInRuntime,
    "owner-map": ownerMap,
    "zerops-runtime-zones": zeropsRuntimeZones,
    "route-nesting": routeNesting,
    "stored-state-owner": storedStateOwner,
    "no-theme-escape-hatches": noThemeEscapeHatches,
    "require-static-classes": requireStaticClasses,
    "no-unscoped-has": noUnscopedHas,
    "require-suppression-reason": requireSuppressionReason,
    "prefer-catch-tags": preferCatchTags,
    "run-admission-door": runAdmissionDoor,
    "press-door": pressDoor,
  },
});
