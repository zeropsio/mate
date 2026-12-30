/**
 * How changes move (`follow.logic`), the same at the organization, a project and a Mate: when an
 * accepted change is checked again, and when a Mate's own copy of the merged app is brought up to
 * date.
 *
 * Each rule is a choice of cards, each card drawn as what happens on one line of five stops: blue
 * is a press of yours or your Mate's, a ring somebody else's merge, a green check what happens by
 * itself. The same stop stands in the same place on every card of a rule; one that does not happen
 * is a gap. Beside its title where the value in force comes from and one press between this level
 * and the one above. A choice saves in place, its refusal under the title.
 *
 * `FollowSettings` is the two rules on a settings page: the organization's, a project's, a Mate's.
 */
import { CheckIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { RadioCard, RadioGroup } from "~/components/ui/radio-group";
import { SectionHeader } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { againWhileShown } from "~/zerops/againWhileShown";
import {
  FOLLOW_ADVANCED_TITLE,
  FOLLOW_TITLES,
  type FollowLevel,
  type FollowLevelName,
  type FollowRow,
  type FollowValue,
  pickIsChosen,
} from "~/zerops/follow.logic";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { useFollowSettings } from "~/zerops/useFollowSettings";

import { SettingsGroup, SettingsRow } from "../settings/settingsLayout";
import { RadioMark } from "../settings/settingsParts";
import { searchableSetting } from "../settings/settingsSearch";

/** One stop of a track: whose it is and its word; `null` where nothing happens at that place. */
export type TrackStop = readonly ["yours" | "theirs" | "done", string] | null;

/** The line's five places: a card's stops by place, the same place on every card of a rule. */
const PLACES = ["first", "second", "third", "fourth", "fifth"] as const;

/** Each choice as what happens, in order. */
const STOPS: { readonly [V in FollowValue]: ReadonlyArray<TrackStop> } = {
  "build-once": [
    ["yours", "Accept"],
    ["done", "checked"],
    ["theirs", "another"],
    null,
    ["yours", "Merge"],
  ],
  "follow-main": [
    ["yours", "Accept"],
    ["done", "checked"],
    ["theirs", "another"],
    ["done", "again"],
    ["yours", "Merge"],
  ],
  "every-push": [
    ["theirs", "another"],
    ["done", "updated"],
    ["yours", "its own"],
    ["done", "updated"],
    null,
  ],
  "own-merges": [["theirs", "another"], null, ["yours", "its own"], ["done", "updated"], null],
  manual: [
    ["theirs", "another"],
    null,
    ["yours", "its own"],
    ["yours", "Update"],
    ["done", "updated"],
  ],
};

const STOP_MARK = {
  yours: <span className="size-3.5 rounded-full bg-primary" />,
  theirs: <span className="size-3 rounded-full border-2 border-muted-foreground bg-card" />,
  done: (
    <span className="grid size-4 place-items-center rounded-full bg-status-ok text-card">
      <CheckIcon className="size-2.5" strokeWidth={3.5} />
    </span>
  ),
} as const;

/** A card's five stops on one line, a gap where one does not happen: also a Stage's After Merge. */
export function Track({ stops }: { readonly stops: ReadonlyArray<TrackStop> }) {
  return (
    <span aria-hidden="true" className="relative mt-3 grid grid-cols-5">
      <span className="absolute inset-x-[10%] top-2 h-0.5 -translate-y-1/2 bg-border" />
      {PLACES.map((place, at) => {
        const stop = stops[at] ?? null;
        return (
          <span className="relative grid justify-items-center gap-1.5" key={place}>
            <span className="grid h-4 place-items-center">
              {stop === null ? null : STOP_MARK[stop[0]]}
            </span>
            <Text variant="note">{stop?.[1] ?? "\u00a0"}</Text>
          </span>
        );
      })}
    </span>
  );
}

/** Both rules at a level, each its own heading and its cards; `heading` where they stand in a fold. */
export function FollowRules({
  level,
  heading,
  rows,
  save,
  again,
}: {
  readonly level: FollowLevelName;
  readonly heading?: 3;
} & ReturnType<typeof useFollowSettings>) {
  // Another person may change a rule while this screen stands open; HQ tells nobody.
  useEffect(() => againWhileShown(again), [again]);
  // Settings' search finds the organization's.
  const idOf = (setting: FollowRow["setting"]) =>
    level === "organisation"
      ? searchableSetting(
          setting === "afterAccept" ? "zerops-follow-accept" : "zerops-follow-merge",
        ).id
      : undefined;
  if (rows.kind !== "shown")
    return (
      <>
        {(["afterAccept", "afterMerge"] as const).map((setting) => (
          <SettingsGroup
            bare={rows.kind === "reading"}
            id={idOf(setting)}
            key={setting}
            level={heading}
            title={FOLLOW_TITLES[setting]}
          >
            {rows.kind === "reading" ? (
              // Its cards' height: one row of them, on a phone one card under another (118 px
              // each, 8 px apart): After Accept has two, After Merge three.
              <Loading
                className={
                  setting === "afterAccept" ? "h-31.5 max-sm:h-61" : "h-31.5 max-sm:h-92.5"
                }
                label="The rules"
                shape="area"
              />
            ) : (
              <SettingsRow
                control={
                  <Button onClick={again} size="sm" variant="secondary">
                    Retry read
                  </Button>
                }
                description={<span role="alert">{rows.words}</span>}
                title="No answer"
              />
            )}
          </SettingsGroup>
        ))}
      </>
    );
  const { note } = rows;
  return (
    <>
      {rows.rows.map((row, at) => (
        <FollowRule
          editable={rows.editable}
          heading={heading}
          id={idOf(row.setting)}
          key={row.setting}
          onPick={(value) => save({ setting: row.setting, value })}
          row={row}
          saving={rows.saving}
          said={
            at === 0 && (note !== null || rows.alert !== null) ? (
              <>
                {note}
                {rows.alert === null ? null : (
                  <Text role="alert" variant="error">
                    {note === null ? null : " "}
                    {rows.alert}
                  </Text>
                )}
              </>
            ) : null
          }
        />
      ))}
    </>
  );
}

function FollowRule({
  row,
  id,
  heading,
  editable,
  saving,
  said,
  onPick,
}: {
  readonly row: FollowRow;
  readonly id: string | undefined;
  readonly heading: 3 | undefined;
  readonly editable: boolean;
  readonly saving: boolean;
  /** A stale read's note or a refused write's words, over the cards. */
  readonly said: ReactNode;
  readonly onPick: (value: FollowValue | null) => void;
}) {
  // Set by the last pointer press or key; the arrow keys move the focus and save nothing.
  const chosen = useRef(false);
  const { press } = row;
  // Beside a press there is no room for both on a phone: where it comes from stands under the title.
  const phone = useIsMobile();
  return (
    <SettingsGroup
      action={
        <span className="flex items-center gap-2">
          {saving ? (
            <span className="flex" role="status">
              <Spinner size="sm" tone="muted" />
              <span className="sr-only">Saving…</span>
            </span>
          ) : null}
          {phone ? null : (
            <Text data-follow-source="" variant="description">
              {row.source}
            </Text>
          )}
          {press === null ? null : (
            // Its words end on the cards' edge.
            <Button
              className="-me-2.5"
              disabled={!editable}
              onClick={() => onPick(press.value)}
              size="sm"
              variant="ghost"
            >
              {press.label}
            </Button>
          )}
        </span>
      }
      bare
      id={id}
      level={heading}
      line={said === null ? (phone ? row.source : undefined) : said}
      title={row.title}
    >
      <RadioGroup
        aria-label={row.title}
        className={row.choices.length >= 3 ? "sm:grid-cols-3" : undefined}
        data-follow-setting={row.setting}
        disabled={!editable}
        layout="columns"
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
          <RadioCard
            key={choice.value}
            title={
              <>
                <RadioMark on={choice.checked} />
                <span className="min-w-0 truncate">{choice.label}</span>
              </>
            }
            value={choice.value}
          >
            <span className="ps-5.5">{choice.effect}</span>
            <Track stops={STOPS[choice.value]} />
          </RadioCard>
        ))}
      </RadioGroup>
    </SettingsGroup>
  );
}

/** A level's two rules on its settings page, each a section of the page. */
export function FollowSettings({ level }: { readonly level: FollowLevel }) {
  return <FollowRules level={level.level} {...useFollowSettings(level)} />;
}

/**
 * A project's or a Mate's rules on its page, folded shut under Advanced with `children` after them,
 * each section on the page's 48 px rhythm. Goes once the project's page and the Mate's settings page
 * no longer draw it: their settings pages draw `FollowSettings`.
 */
export function FollowSettingsFold({
  level,
  children,
}: {
  readonly level: FollowLevel;
  readonly children?: ReactNode;
}) {
  const follow = useFollowSettings(level);
  return (
    <Collapsible
      className="flex min-w-0 flex-col gap-3"
      data-follow-advanced=""
      render={<section />}
    >
      <SectionHeader folds title={FOLLOW_ADVANCED_TITLE} />
      <CollapsiblePanel>
        <div className="flex min-w-0 flex-col gap-12">
          <FollowRules heading={3} level={level.level} {...follow} />
          {children}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
