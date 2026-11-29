import { useAtomValue } from "@effect/atom-react";
import { draftModeWrite, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { draftModeRows, type DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { HqAutomaticSteps, HqAutomaticStepsValue, HqDraftMode } from "@t3tools/shared/hqModes";
import { useRef, useState } from "react";

import { useAccountOperationsOptional } from "./accountOperations";

type Setting = "mode" | "switch";
type ModeRow = DraftModeRows["rows"][number];
type Answer<Value> = { readonly over: Value | undefined; readonly now: Value };

export interface AppDraftModeControls {
  readonly blocked: boolean;
  readonly away: boolean;
  readonly refusal?: { readonly setting: Setting; readonly words: string } | undefined;
  readonly choose: (row: ModeRow, answer?: "confirm" | "cancel") => void;
  readonly setAutomatic: (value: HqAutomaticStepsValue) => void;
}

/** Each write's answer is visible until HQ sends the next value of that setting. */
export function useAppDraftModes(
  appId: string,
  heldMode: HqDraftMode | undefined,
  heldAutomatic: HqAutomaticSteps | undefined,
) {
  const orgId = useAtomValue(shownHqNavigationAtom, (read) => read.orgId);
  const away = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind !== "live");
  const operations = useAccountOperationsOptional();
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<AppDraftModeControls["refusal"]>();
  const [draft, setDraft] = useState<Answer<HqDraftMode> | null>(null);
  const [automatic, setAutomatic] = useState<Answer<HqAutomaticSteps> | null>(null);
  if (draft !== null && draft.over !== heldMode) setDraft(null);
  if (automatic !== null && automatic.over !== heldAutomatic) setAutomatic(null);
  const rows = draftModeRows(
    draft !== null && draft.over === heldMode ? draft.now : heldMode,
    automatic !== null && automatic.over === heldAutomatic ? automatic.now : heldAutomatic,
  );
  const blocked = away || saving || operations === null || orgId === null;

  const save = async (setting: Setting, send: () => Promise<void>) => {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setRefusal(undefined);
    try {
      await send();
    } catch (cause) {
      setRefusal({
        setting,
        words: cause instanceof Error ? cause.message : "HQ did not confirm the setting.",
      });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const controls: AppDraftModeControls = {
    blocked,
    away,
    refusal,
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
  };
  return { rows, controls };
}
