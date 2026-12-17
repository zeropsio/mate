import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import {
  draftSettingRows,
  followMainAsk,
  type FollowMainAsk,
} from "@t3tools/client-runtime/zerops/draftSettings";
import type {
  HqDropDeletesBranch,
  HqNewWorkStart,
  HqNewWorkStartValue,
  HqPreviewsFollowMain,
} from "@t3tools/shared/hqModes";
import { useRef, useState } from "react";

import { actView } from "./act";
import { useAccountOperationsOptional } from "./accountOperations";
import { useSecondsNowMs } from "./useNowMs";
import { failureWords } from "@t3tools/shared/failureWords";

type Setting = "new-work-start" | "drop-branch" | "previews";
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
  readonly setPreviewsFollowMain: (value: boolean) => void;
  /** Asked once Previews follow main, while accepted changes stand Behind main: update them now or leave them for main's next move. */
  readonly followAsk?: FollowMainAsk | undefined;
  readonly updateBehind: () => void;
  readonly leaveBehind: () => void;
}

const NO_APP_CHANGES: ReadonlyArray<never> = [];

/** Each write's answer is visible until HQ sends the next value of that setting. */
export function useAppDraftSettings(
  appId: string,
  heldStart: HqNewWorkStart | undefined,
  heldDrop: HqDropDeletesBranch | undefined,
  heldPreviews?: HqPreviewsFollowMain | undefined,
) {
  const orgId = useAtomValue(shownHqNavigationAtom, (read) => read.orgId);
  const operations = useAccountOperationsOptional();
  const appChanges = useAtomValue(
    shownHqAppChangesAtom,
    (changes) => changes[appId] ?? NO_APP_CHANGES,
  );
  const [followAsk, setFollowAsk] = useState<FollowMainAsk | undefined>();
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
  const [previews, setPreviews] = useState<Answer<HqPreviewsFollowMain> | null>(null);
  if (previews !== null && previews.over !== heldPreviews) setPreviews(null);
  const rows = draftSettingRows(
    start !== null && start.over === heldStart ? start.now : heldStart,
    drop !== null && drop.over === heldDrop ? drop.now : heldDrop,
    previews !== null && previews.over === heldPreviews ? previews.now : heldPreviews,
  );
  const blocked = saving !== null || operations === null || orgId === null;
  const savingView =
    saving === null
      ? null
      : actView(
          {
            label: "",
            working: saving.word ?? SETTING_SAVING,
            waitsOn: "HQ",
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
        words: failureWords(cause, "HQ did not confirm the setting."),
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
    setPreviewsFollowMain: (value) => {
      if (orgId === null || operations === null) return;
      void save("previews", async () => {
        const { previewsFollowMain } = await operations.run(
          { kind: "set-previews-follow-main", orgId, appId, value },
          {
            orgId,
            unobserved:
              "HQ did not confirm whether Previews follow main. Check it when HQ returns.",
          },
        );
        setPreviews({ over: heldPreviews, now: previewsFollowMain });
        if (previewsFollowMain.value) setFollowAsk(followMainAsk(appChanges));
      });
    },
    followAsk,
    leaveBehind: () => setFollowAsk(undefined),
    updateBehind: () => {
      const ask = followAsk;
      setFollowAsk(undefined);
      if (ask === undefined || orgId === null || operations === null) return;
      void save(
        "previews",
        async () => {
          const refused: string[] = [];
          for (const { number, expectedVersion } of ask.behind) {
            try {
              await operations.run(
                { kind: "rebuild-version", orgId, link: { appId, number }, expectedVersion },
                {
                  orgId,
                  unobserved: `HQ did not confirm the update of #${number}'s Preview. Check it when HQ returns.`,
                },
              );
            } catch (cause) {
              refused.push(`#${number}: ${failureWords(cause, "HQ did not update its Preview.")}`);
            }
          }
          if (refused.length > 0) throw new Error(refused.join(" "));
        },
        ask.working,
      );
    },
  };
  return { rows, controls };
}
