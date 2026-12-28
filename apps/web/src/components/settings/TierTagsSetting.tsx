/**
 * How Mates work › Upkeep: whether HQ tags the stages and productions it creates on Platform with
 * their tier, and the word for each (`@t3tools/shared/hqTierTags`). Each word saves as it is left;
 * one HQ would refuse is said on the row and stays in its field to be fixed.
 */
import { useState } from "react";

import type { useOrgTierTags } from "~/zerops/useOrgTierTags";

import { Button } from "../ui/button";
import { DraftInput } from "../ui/draft-input";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

const TITLE = "Tag new stages and productions on Platform";

type Word = "stage" | "production";

/** The row, its save, what changed words would keep or why HQ would refuse them, a read again. */
type TierTags = ReturnType<typeof useOrgTierTags>;

export function TierTagsSetting({ row, save, again, wordsRequest }: TierTags) {
  const shown = row.kind === "shown" ? row : null;
  // A word HQ would refuse, kept in its field with the reason, until it is fixed.
  const [refused, setRefused] = useState<{
    readonly word: Word;
    readonly value: string;
    readonly problem: string;
  } | null>(null);
  const commit = (word: Word, value: string) => {
    if (shown === null || !shown.editable) return;
    const tags = shown.tags;
    const request = wordsRequest(tags, {
      stage: tags.stage,
      production: tags.production,
      [word]: value,
    });
    if (request === null) return setRefused(null);
    if ("problem" in request) return setRefused({ word, value, problem: request.problem });
    setRefused(null);
    save(request.request);
  };
  const field = (word: Word) => (
    <span className="w-28 max-sm:w-auto max-sm:min-w-20 max-sm:flex-1">
      <DraftInput
        aria-invalid={refused?.word === word ? true : undefined}
        aria-label={word === "stage" ? "Stage tag" : "Production tag"}
        autoComplete="off"
        disabled={shown === null}
        maxLength={50}
        onCommit={(next) => commit(word, next)}
        readOnly={shown === null || !shown.editable}
        size="sm"
        value={refused?.word === word ? refused.value : (shown?.tags[word] ?? "")}
      />
    </span>
  );
  const line =
    row.kind === "failed" ? (
      <span role="alert">{row.words}</span>
    ) : refused !== null ? (
      <Text role="alert" variant="error">
        {refused.problem}
      </Text>
    ) : shown?.alert != null ? (
      <Text role="alert" variant="error">
        {shown.alert}
      </Text>
    ) : shown?.keeper === true && shown.note !== null ? (
      shown.note
    ) : (
      "Only those made from now on; a tag removed there stays removed"
    );
  return (
    <SettingsRow
      {...searchableSetting("zerops-tier-tags")}
      control={
        row.kind === "failed" ? (
          <Button onClick={again} size="sm" variant="secondary">
            Retry read
          </Button>
        ) : (
          <span className="relative flex items-center gap-2 max-sm:w-full">
            {shown?.saving === true ? (
              <span className="absolute -start-6 flex" role="status">
                <Spinner size="md" tone="muted" />
                <span className="sr-only">Saving…</span>
              </span>
            ) : null}
            {field("stage")}
            {field("production")}
            <Switch
              aria-label={TITLE}
              checked={shown?.tags.auto ?? false}
              disabled={shown === null || !shown.editable}
              onCheckedChange={(auto) => {
                if (shown !== null && shown.editable) save({ ...shown.tags, auto });
              }}
            />
          </span>
        )
      }
      description={line}
      title={TITLE}
      titleWraps
    />
  );
}
