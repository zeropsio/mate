import { useId, useState } from "react";
import { changePressWords, type ApplicationLadder } from "@t3tools/client-runtime/zerops";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { HqDraftModeValue } from "@t3tools/shared/hqModes";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import type { AppDraftModeControls } from "~/zerops/useAppDraftModes";

import { PAGE_GROUP } from "../project/pageLayout";
import { draftModeReason, DRAFT_MODE_HASH } from "./projectMerging.logic";

export function ProjectAutomaticSteps({
  automatic,
  controls,
  setBy,
}: {
  readonly automatic: NonNullable<DraftModeRows["switch"]>;
  readonly controls: AppDraftModeControls;
  readonly setBy: string | undefined;
}) {
  const heading = useId();
  return (
    <div>
      <Row
        line={setBy === undefined ? undefined : `Set by ${setBy}.`}
        lineWraps
        size="sm"
        title={<span id={heading}>Automatic steps</span>}
      />
      <RadioGroup
        aria-labelledby={heading}
        disabled={controls.blocked || !automatic.offered}
        layout="list"
        onValueChange={(value) => {
          if ((value === "allowed" || value === "off") && value !== automatic.value)
            controls.setAutomatic(value);
        }}
        value={automatic.value}
      >
        <RadioRow title="Allowed" value="allowed" />
        <RadioRow title="Off" value="off" line="Everyone accepts and merges by hand." lineWraps />
      </RadioGroup>
      {controls.refusal?.setting === "switch" ? (
        <Failure cause={controls.refusal.words} className="mx-3 mb-2.5" role="alert" size="line" />
      ) : null}
    </div>
  );
}

export function ProjectDraftModes({
  modes,
  controls,
  ladder,
  mergers,
  nameOf,
  setBy,
}: {
  readonly modes: DraftModeRows;
  readonly controls: AppDraftModeControls;
  readonly ladder?: ApplicationLadder | undefined;
  readonly mergers: ReadonlyArray<string> | null;
  readonly nameOf: (id: string) => string | undefined;
  readonly setBy: string | undefined;
}) {
  const personalHeading = useId();
  const modeHeading = useId();
  const startHeading = useId();
  const [pending, setPending] = useState<HqDraftModeValue>();
  const confirmation = modes.rows.find(
    (row) => row.mode === pending && row.lowering && !row.chosen,
  );
  if (pending !== undefined && confirmation === undefined) setPending(undefined);
  const { blocked, refusal } = controls;
  const answer = (value: "confirm" | "cancel") => {
    if (confirmation !== undefined) controls.choose(confirmation, value);
    setPending(undefined);
  };
  return (
    <section aria-labelledby={personalHeading} className={PAGE_GROUP}>
      <SectionHeader id={personalHeading} level={3} size="panel" title="Only for you" />
      <List edges>
        <div className="outline-none" id={DRAFT_MODE_HASH} tabIndex={-1}>
          <Row size="sm" title={<span id={modeHeading}>How your drafts move</span>} />
          <RadioGroup
            aria-labelledby={modeHeading}
            disabled={blocked}
            layout="list"
            onValueChange={(value) => {
              const choice = modes.rows.find(
                (row) => row.mode === value && row.offered && !row.chosen,
              );
              if (choice === undefined) return;
              if (choice.lowering) setPending(choice.mode);
              else controls.choose(choice);
            }}
            value={modes.rows.find(({ chosen }) => chosen)?.mode}
          >
            {modes.rows.map((row) => {
              const words = changePressWords(row.mode, ladder);
              const reason = draftModeReason(row.reasonKey, mergers, nameOf, setBy);
              return (
                <RadioRow
                  key={row.mode}
                  disabled={!row.offered}
                  line={
                    <>
                      {words.sentence}
                      {reason === undefined ? null : <span className="block">{reason}</span>}
                    </>
                  }
                  lineWraps
                  title={words.label}
                  value={row.mode}
                />
              );
            })}
          </RadioGroup>
          <Text className="px-3 pb-2.5" render={<p />} variant="note">
            A first version is always yours to accept. Production always needs your release.
          </Text>
          {refusal?.setting === "mode" ? (
            <Failure cause={refusal.words} className="mx-3 mb-2.5" role="alert" size="line" />
          ) : null}
        </div>
        {modes.newWorkStart === undefined ? null : (
          <div>
            <Row size="sm" title={<span id={startHeading}>New work while a change waits</span>} />
            <RadioGroup
              aria-labelledby={startHeading}
              disabled={blocked}
              layout="list"
              onValueChange={(value) => {
                if (
                  (value === "ask" || value === "newest" || value === "main") &&
                  value !== modes.newWorkStart
                )
                  controls.setNewWorkStart(value);
              }}
              value={modes.newWorkStart}
            >
              <RadioRow title="Ask me" value="ask" />
              <RadioRow title="Build on the newest" value="newest" />
              <RadioRow title="Start from main" value="main" />
            </RadioGroup>
            {refusal?.setting === "new-work-start" ? (
              <Failure cause={refusal.words} className="mx-3 mb-2.5" role="alert" size="line" />
            ) : null}
          </div>
        )}
      </List>
      <Dialog
        open={confirmation !== undefined}
        onOpenChange={(open) => {
          if (!open) answer("cancel");
        }}
      >
        <DialogPopup size="sm">
          <DialogHeader>
            <DialogTitle>Change how your drafts move?</DialogTitle>
            <DialogDescription>
              Changes waiting to merge by themselves will wait for a Merge.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => answer("cancel")} size="sm" variant="secondary">
              Cancel
            </Button>
            <Button disabled={blocked} onClick={() => answer("confirm")} size="sm">
              Confirm
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </section>
  );
}
