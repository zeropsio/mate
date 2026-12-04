import { useAtomValue } from "@effect/atom-react";
import {
  draftModeHintWrite,
  saveDraftModeHint,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { changePressWords } from "@t3tools/client-runtime/zerops";
import { draftModeRows, type DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { HqDraftMode, HqDraftModeValue } from "@t3tools/shared/hqModes";
import { useEffect, useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { PanelBar } from "~/components/ui/panel-bar";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";

import { WorkDetailFrame } from "./WorkDetailFrame";

type ModeRow = DraftModeRows["rows"][number];

export interface WorkDraftModes {
  readonly draftMode: HqDraftMode | undefined;
  readonly save: ((row: ModeRow) => Promise<void>) | undefined;
  readonly recordMerge: () => void;
}

export function useWorkDraftModes(appId: string): WorkDraftModes {
  const orgId = useAccountDataOptional()?.orgId;
  const operations = useAccountOperationsOptional();
  const draftMode = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === appId)?.draftMode,
  );
  const target = orgId == null ? undefined : { orgId, appId };
  return {
    draftMode,
    save:
      target === undefined || operations === null
        ? undefined
        : (row) => saveDraftModeHint(operations.run, target, row),
    recordMerge: () => {
      if (target === undefined || operations === null) return;
      const { intent, requestId } = draftModeHintWrite(target);
      void operations.submit(intent, requestId).catch(() => undefined);
    },
  };
}

export const WORK_DRAFT_MODE_TITLE = "How your next work reaches main";
export const WORK_DRAFT_MODE_LINK = "Next time, should Accept merge too? Choose ›";
const automaticMode = (mode: HqDraftModeValue) =>
  mode === "changes-by-themselves" || mode === "straight-to-main";

export function WorkDraftModeStep({
  modes,
  mateName,
  onBack,
  page,
}: {
  readonly modes: WorkDraftModes;
  readonly mateName: string;
  readonly onBack: () => void;
  readonly page?: { readonly label: string; readonly close: () => void } | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [picked, setPicked] = useState<HqDraftModeValue>();
  const [automatic, setAutomatic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const choices =
    draftModeRows(modes.draftMode, undefined)?.rows.filter(({ offered }) => offered) ?? [];
  const selected =
    picked === undefined
      ? choices.find(({ chosen }) => chosen)
      : choices.find(({ mode }) => mode === picked);
  const showAutomatic = automatic || (selected !== undefined && automaticMode(selected.mode));

  async function save() {
    if (selected === undefined || modes.save === undefined || saving) return;
    setSaving(true);
    setRefusal(undefined);
    try {
      await modes.save(selected);
      onBack();
    } catch (cause) {
      setRefusal(cause instanceof Error ? cause.message : "HQ did not confirm your choice.");
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <>
      <RadioGroup
        aria-label={WORK_DRAFT_MODE_TITLE}
        disabled={saving}
        layout="list"
        onValueChange={(value) => setPicked(choices.find(({ mode }) => mode === value)?.mode)}
        value={selected?.mode}
      >
        {choices
          .filter(({ mode }) => showAutomatic || !automaticMode(mode))
          .map(({ mode }) => {
            const words = changePressWords(mode, { mateName });
            return (
              <RadioRow
                key={mode}
                line={words.sentence}
                lineWraps
                title={words.label}
                value={mode}
              />
            );
          })}
      </RadioGroup>
      {!showAutomatic && choices.some(({ mode }) => automaticMode(mode)) ? (
        <div>
          <InlineButton onClick={() => setAutomatic(true)}>
            Let {mateName} do it by itself…
          </InlineButton>
        </div>
      ) : null}
      <Text render={<p />} variant="note">
        For you in this application. Change it later in Settings.
      </Text>
      {selected?.lowering === true ? (
        <Text render={<p />} variant="description">
          Changes waiting to merge by themselves will wait for a Merge.
        </Text>
      ) : null}
      {refusal === undefined ? null : <Failure cause={refusal} role="alert" size="line" />}
    </>
  );
  const buttons = (
    <PanelBar className="justify-end" edge="top">
      {page === undefined ? (
        <Button onClick={onBack} size="sm" variant="secondary">
          Cancel
        </Button>
      ) : null}
      <Button
        aria-busy={saving}
        disabled={saving || selected === undefined || modes.save === undefined}
        onClick={() => void save()}
        size="sm"
        variant="primary"
      >
        {saving ? "Saving…" : "Save"}
      </Button>
    </PanelBar>
  );
  if (page !== undefined) {
    return (
      <WorkDetailFrame
        back={{ label: page.label, press: onBack }}
        bar={buttons}
        focusBack
        onBack={page.close}
        surface="work-draft-mode"
        title={undefined}
        titleEditor={WORK_DRAFT_MODE_TITLE}
      >
        <div className="grid min-w-0 gap-2">{form}</div>
      </WorkDetailFrame>
    );
  }
  return (
    <section
      aria-label={WORK_DRAFT_MODE_TITLE}
      className="shrink-0 border-t border-rule"
      data-zerops-surface="work-draft-mode"
    >
      <div className="grid max-h-[45dvh] min-w-0 gap-2 overflow-y-auto px-4 py-3">
        <Text ref={heading} render={<h3 tabIndex={-1} />} variant="heading">
          {WORK_DRAFT_MODE_TITLE}
        </Text>
        {form}
      </div>
      {buttons}
    </section>
  );
}
