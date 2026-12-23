import { useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { draftSettingRows } from "@t3tools/client-runtime/zerops/draftSettings";
import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqNewWorkStartValue,
} from "@t3tools/shared/hqModes";
import { useRef, useState } from "react";

import { actView } from "./act";
import { useAccountOperationsOptional } from "./accountOperations";
import { useSecondsNowMs } from "./useNowMs";
import { failureWords } from "@t3tools/shared/failureWords";

type Setting = "new-work-start" | "drop-branch";
type Answer<Value> = { readonly over: Value | undefined; readonly now: Value };

/** A setting saved on choice, said while HQ answers it (§9 Answered). */
export const SETTING_SAVING = "Saving…";

export interface AppDraftSettingControls {
  readonly blocked: boolean;
  /** The setting HQ is answering: its working word, and past a second the wait cue. */
  readonly working?:
    | { readonly setting: Setting; readonly word: string; readonly cue: boolean }
    | undefined;
  readonly refusal?: { readonly setting: Setting; readonly words: string } | undefined;
  readonly setNewWorkStart: (value: HqNewWorkStartValue) => void;
  readonly setDropDeletesBranch: (value: boolean) => void;
}

/** Each write's answer is visible until HQ sends the next value of that setting. */
export function useAppDraftSettings(
  appId: string,
  heldStart: HqNewWorkStart | undefined,
  heldDrop: HqDropDeletesBranch | undefined,
) {
  const orgId = useAtomValue(shownHqNavigationAtom, (read) => read.orgId);
  const operations = useAccountOperationsOptional();
  const inFlight = useRef(false);
  const [saving, setSaving] = useState<{
    readonly setting: Setting;
    readonly sinceMs: number;
    readonly word?: string;
  } | null>(null);
  const nowMs = useSecondsNowMs(saving !== null);
  const [refusal, setRefusal] = useState<AppDraftSettingControls["refusal"]>();
  const [start, setStart] = useState<Answer<HqNewWorkStart> | null>(null);
  if (start !== null && start.over !== heldStart) setStart(null);
  const [drop, setDrop] = useState<Answer<HqDropDeletesBranch> | null>(null);
  if (drop !== null && drop.over !== heldDrop) setDrop(null);
  const rows = draftSettingRows(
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
            working: saving.word ?? SETTING_SAVING,
            waitsOn: "Mate's servers",
            unconfirmed: "",
            failed: () => "",
          },
          { stage: "working", sinceMs: saving.sinceMs },
          nowMs,
        );

  const save = async (setting: Setting, send: () => Promise<void>, word?: string) => {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    setSaving({ setting, sinceMs: Date.now(), ...(word === undefined ? {} : { word }) });
    setRefusal(undefined);
    try {
      await send();
    } catch (cause) {
      setRefusal({
        setting,
        words: failureWords(cause, "The setting isn't confirmed."),
      });
    } finally {
      inFlight.current = false;
      setSaving(null);
    }
  };
  const controls: AppDraftSettingControls = {
    blocked,
    refusal,
    working:
      saving === null || savingView === null
        ? undefined
        : { setting: saving.setting, word: savingView.word, cue: savingView.cue },
    setNewWorkStart: (value) => {
      if (orgId === null || operations === null) return;
      void save("new-work-start", async () => {
        const { newWorkStart } = await operations.run(
          { kind: "set-new-work-start", orgId, appId, value },
          {
            orgId,
            unobserved:
              "It isn't confirmed where new work starts. Check it before changing it again.",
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
              "It isn't confirmed what Drop does to the GitHub branch. Check it before changing it again.",
          },
        );
        setDrop({ over: heldDrop, now: dropDeletesBranch });
      });
    },
  };
  return { rows, controls };
}
