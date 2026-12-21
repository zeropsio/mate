/**
 * How changes move (`follow.logic`): one titled block, the same at the organization, a project and a
 * Mate. Each rule shows every choice in place with its effect, the built-in one tagged, the one in
 * force chosen; under its question where that value comes from and one press between this level
 * and the one above. A choice saves in place, its refusal beside it.
 */
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { List } from "~/components/ui/list";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { type ReactNode, useRef } from "react";
import {
  FOLLOW_BLOCK_TITLE,
  followAdvancedTitle,
  type FollowLevel,
  type FollowRow,
  type FollowRows,
  type FollowValue,
  pickIsChosen,
} from "~/zerops/follow.logic";
import { useFollowSettings } from "~/zerops/useFollowSettings";

import { searchableSetting } from "../settings/settingsSearch";

function statusOf(rows: FollowRows): string | null {
  if (rows.kind === "reading") return "Waiting for HQ…";
  if (rows.kind === "failed") return rows.words;
  return null;
}

function FollowSettingCard({
  row,
  rows,
  onPick,
  organisation,
}: {
  readonly row: FollowRow;
  readonly rows: Extract<FollowRows, { kind: "shown" }>;
  readonly onPick: (value: FollowValue | null) => void;
  /** Settings › Zerops: its search finds each setting. */
  readonly organisation: boolean;
}) {
  // Set by the last pointer press or key; the arrow keys move the focus and save nothing.
  const chosen = useRef(false);
  const { press } = row;
  return (
    <Card
      data-follow-setting={row.setting}
      id={
        organisation
          ? searchableSetting(
              row.setting === "afterAccept" ? "zerops-follow-accept" : "zerops-follow-merge",
            ).id
          : undefined
      }
      size="rows"
    >
      <List>
        <Row
          line={
            <>
              {row.question}
              <Text
                className={row.question === undefined ? "block" : "block pt-1"}
                data-follow-source=""
                render={<span />}
                variant="note"
              >
                {row.source}
                {press === null ? null : (
                  <>
                    {" · "}
                    <Button
                      disabled={!rows.editable}
                      onClick={() => onPick(press.value)}
                      size="2xs"
                      variant="link"
                    >
                      {press.label}
                    </Button>
                  </>
                )}
              </Text>
            </>
          }
          lineWraps
          meta={rows.saving ? "Saving…" : undefined}
          size="sm"
          title={row.title}
        />
      </List>
      <RadioGroup
        aria-label={row.title}
        disabled={!rows.editable}
        layout="list"
        onKeyDown={(event) => {
          chosen.current = pickIsChosen(event);
        }}
        onPointerDown={(event) => {
          chosen.current = pickIsChosen(event);
        }}
        onValueChange={(picked) => {
          if (!chosen.current || picked === row.value) return;
          chosen.current = false;
          onPick(picked as FollowValue);
        }}
        value={row.value}
      >
        {row.choices.map((choice) => (
          <RadioRow
            key={choice.value}
            line={choice.effect}
            lineWraps
            meta={choice.builtIn ? "Built-in" : undefined}
            title={choice.label}
            value={choice.value}
          />
        ))}
      </RadioGroup>
      {row.after === null ? null : (
        <Text className="block px-3 pb-3" render={<p />} variant="note">
          {row.after}
        </Text>
      )}
    </Card>
  );
}

/**
 * The organization's (Settings › Zerops), a project's (its settings) or a Mate's (its page): one block
 * with both rules. `advanced` (a project's and a Mate's page) folds it shut under Advanced, its
 * heading naming each rule in force that differs from the built-in (`followAdvancedTitle`), and
 * folds `children` in after it: what else that page keeps out of sight (a project's own name and
 * Delete), each section on the page's 48 px rhythm.
 */
export function FollowSettingsBlock(
  props:
    | { readonly level: FollowLevel; readonly advanced?: false }
    | { readonly level: FollowLevel; readonly advanced: true; readonly children?: ReactNode },
) {
  const { level } = props;
  const { rows, save, again } = useFollowSettings(level);
  if (props.advanced !== true) {
    return <FollowBlock again={again} level={level} rows={rows} save={save} />;
  }
  return (
    <Collapsible
      className="flex min-w-0 flex-col gap-3"
      data-follow-advanced=""
      render={<section />}
    >
      <SectionHeader folds title={followAdvancedTitle(rows)} />
      <CollapsiblePanel>
        <div className="flex min-w-0 flex-col gap-12">
          <FollowBlock again={again} heading={3} level={level} rows={rows} save={save} />
          {props.children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function FollowBlock({
  level,
  rows,
  save,
  again,
  heading,
}: {
  readonly level: FollowLevel;
  readonly heading?: 3;
} & ReturnType<typeof useFollowSettings>) {
  return (
    <Section data-follow-block="" level={heading} title={FOLLOW_BLOCK_TITLE}>
      {rows.kind !== "shown" ? (
        <Card size="rows">
          <List>
            <Row
              control={
                rows.kind === "failed" ? (
                  <Button onClick={again} size="sm" variant="secondary">
                    Retry read
                  </Button>
                ) : undefined
              }
              line={statusOf(rows)}
              lineWraps
              size="sm"
              title={FOLLOW_BLOCK_TITLE}
            />
          </List>
        </Card>
      ) : (
        <>
          {rows.note === null && rows.alert === null ? null : (
            <Text className="px-1" render={<p />} variant="note">
              {rows.note}
              {rows.alert === null ? null : <span role="alert"> {rows.alert}</span>}
            </Text>
          )}
          {rows.rows.map((row) => (
            <FollowSettingCard
              key={row.setting}
              onPick={(value) => save({ setting: row.setting, value })}
              organisation={level.level === "organisation"}
              row={row}
              rows={rows}
            />
          ))}
        </>
      )}
    </Section>
  );
}
