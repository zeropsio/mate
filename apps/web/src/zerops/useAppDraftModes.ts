import { useAtomValue } from "@effect/atom-react";
import { draftModeWrite, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { draftModeRows, type DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type {
  HqAutomaticSteps,
  HqAutomaticStepsValue,
  HqDraftMode,
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqNewWorkStartValue,
} from "@t3tools/shared/hqModes";
import { useRef, useState } from "react";

import { actView } from "./act";
import { useAccountOperationsOptional } from "./accountOperations";
import { useSecondsNowMs } from "./useNowMs";
import { failureWords } from "@t3tools/shared/failureWords";

type Setting = "mode" | "switch" | "new-work-start" | "drop-branch";
type ModeRow = DraftModeRows["rows"][number];
type Answer<Value> = { readonly over: Value | undefined; readonly now: Value };

/** A setting saved on choice, said while HQ answers it (§9 Answered). */
export const SETTING_SAVING = "Saving…";

export interface AppDraftModeControls {
  readonly blocked: boolean;
  /** The setting HQ is answering: its working word, and past a second the wait cue. */
  readonly working?:
    | { readonly setting: Setting; readonly word: string; readonly cue: boolean }
    | undefined;
  readonly refusal?: { readonly setting: Setting; readonly words: string } | undefined;
  readonly choose: (row: ModeRow, answer?: "confirm" | "cancel") => void;
  readonly setAutomatic: (value: HqAutomaticStepsValue) => void;
  readonly setNewWorkStart: (value: HqNewWorkStartValue) => void;
  readonly setDropDeletesBranch: (value: boolean) => void;
}

/** Each write's answer is visible until HQ sends the next value of that setting. */
export function useAppDraftModes(
  appId: string,
  heldMode: HqDraftMode | undefined,
  heldAutomatic: HqAutomaticSteps | undefined,
  heldStart: HqNewWorkStart | undefined,
  heldDrop: HqDropDeletesBranch | undefined,
) {
  const orgId = useAtomValue(shownHqNavigationAtom, (read) => read.orgId);
  const operations = useAccountOperationsOptional();
  const inFlight = useRef(false);
  const [saving, setSaving] = useState<{
    readonly setting: Setting;
    readonly sinceMs: number;
  } | null>(null);
  const nowMs = useSecondsNowMs(saving !== null);
  const [refusal, setRefusal] = useState<AppDraftModeControls["refusal"]>();
  const [draft, setDraft] = useState<Answer<HqDraftMode> | null>(null);
  const [automatic, setAutomatic] = useState<Answer<HqAutomaticSteps> | null>(null);
  const [start, setStart] = useState<Answer<HqNewWorkStart> | null>(null);
  if (draft !== null && draft.over !== heldMode) setDraft(null);
  if (automatic !== null && automatic.over !== heldAutomatic) setAutomatic(null);
  if (start !== null && start.over !== heldStart) setStart(null);
  const [drop, setDrop] = useState<Answer<HqDropDeletesBranch> | null>(null);
  if (drop !== null && drop.over !== heldDrop) setDrop(null);
  const rows = draftModeRows(
    draft !== null && draft.over === heldMode ? draft.now : heldMode,
    automatic !== null && automatic.over === heldAutomatic ? automatic.now : heldAutomatic,
    start !== null && start.over === heldStart ? start.now : heldStart,
    drop !== null && drop.over === heldDrop ? drop.now : heldDrop,
  );
  const blocked = saving !== null || operations === null || orgId === null;
  const savingView =
    saving === null
      ? null
      : actView(
          {
            label: "",
            working: SETTING_SAVING,
            waitsOn: "HQ",
            unconfirmed: "",
            failed: () => "",
          },
          { stage: "working", sinceMs: saving.sinceMs },
          nowMs,
        );

  const save = async (setting: Setting, send: () => Promise<void>) => {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    setSaving({ setting, sinceMs: Date.now() });
    setRefusal(undefined);
    try {
      await send();
    } catch (cause) {
      setRefusal({
        setting,
        words: failureWords(cause, "HQ did not confirm the setting."),
      });
    } finally {
      inFlight.current = false;
      setSaving(null);
    }
  };
  const controls: AppDraftModeControls = {
    blocked,
    refusal,
    working:
      saving === null || savingView === null
        ? undefined
        : { setting: saving.setting, word: savingView.word, cue: savingView.cue },
    choose: (row, confirm) => {
      if (orgId === null || operations === null) return;
      const intent = draftModeWrite({ orgId, appId }, row, confirm);
      if (intent === undefined) return;
      void save("mode", async () => {
        const { draftMode } = await operations.run(intent, {
          orgId,
          unobserved: "HQ did not confirm your draft mode. Check it when HQ returns.",
        });
        setDraft({ over: heldMode, now: draftMode });
      });
    },
    setAutomatic: (value) => {
      if (orgId === null || operations === null) return;
      void save("switch", async () => {
        const { automaticSteps } = await operations.run(
          { kind: "set-automatic-steps", orgId, appId, value },
          { orgId, unobserved: "HQ did not confirm automatic steps. Check it when HQ returns." },
        );
        setAutomatic({ over: heldAutomatic, now: automaticSteps });
      });
    },
    setNewWorkStart: (value) => {
      if (orgId === null || operations === null) return;
      void save("new-work-start", async () => {
        const { newWorkStart } = await operations.run(
          { kind: "set-new-work-start", orgId, appId, value },
          {
            orgId,
            unobserved: "HQ did not confirm where new work starts. Check it when HQ returns.",
          },
        );
        setStart({ over: heldStart, now: newWorkStart });
      });
    },
    setDropDeletesBranch: (value) => {
      if (orgId === null || operations === null) return;
      void save("drop-branch", async () => {
        const { dropDeletesBranch } = await operations.run(
          { kind: "set-drop-deletes-branch", orgId, appId, value },
          {
            orgId,
            unobserved:
              "HQ did not confirm what Drop does to the GitHub branch. Check it when HQ returns.",
          },
        );
        setDrop({ over: heldDrop, now: dropDeletesBranch });
      });
    },
  };
  return { rows, controls };
}
