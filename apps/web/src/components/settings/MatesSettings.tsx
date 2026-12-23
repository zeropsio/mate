/**
 * How the organization's Mates work: when an accepted change is checked again and when a Mate's own
 * copy of the merged app is brought up to date (the organization's level of How changes move), the
 * personas a Mate can start from, and the upkeep that keeps Mates and HQ running.
 *
 * Each rule is a choice of cards, each card drawn as what happens on one line of five stops: blue
 * is a press of yours or your Mate's, a ring somebody else's merge, a green check what happens by
 * itself. The same stop stands in the same place on every card of a rule; one that does not happen
 * is a gap.
 */
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { CheckIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useRef } from "react";

import { cn } from "~/lib/utils";
import { useAccountOperations } from "~/zerops/accountOperations";
import {
  type FollowRequest,
  type FollowRow,
  type FollowRows,
  type FollowValue,
  pickIsChosen,
  FOLLOW_VALUE_WORDS,
} from "~/zerops/follow.logic";
import { useAutoUpdatePolicy } from "~/zerops/useAutoUpdatePolicy";
import { useFollowSettings } from "~/zerops/useFollowSettings";
import { useOrgTierTags } from "~/zerops/useOrgTierTags";
import { useOrgPersonaTemplates, usePersonaTemplateWriter } from "~/zerops/usePersonaTemplates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { EmptyState } from "../ui/empty";
import { Loading } from "../ui/loading";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { ZeropsHqCard } from "../zerops/ZeropsHqCard";
import { AttentionLine } from "./IntegrationRow";
import { PersonaTemplatesView } from "./PersonaTemplatesSettings";
import { SettingsGroup, SettingsLines, SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { TierTagsSetting } from "./TierTagsSetting";

export function MatesSettings() {
  const { activeOrganization } = useZeropsSession();
  // Keyed by organization: a draft or a write's state never carries into another one.
  return activeOrganization === null ? (
    <MatesSettingsView organization={null} />
  ) : (
    <WiredMatesSettings key={activeOrganization.id} orgId={activeOrganization.id} />
  );
}

function WiredMatesSettings({ orgId }: { readonly orgId: string }) {
  const { activeOrganization } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const follow = useFollowSettings({ level: "organisation" });
  const personas = useOrgPersonaTemplates();
  const writer = usePersonaTemplateWriter();
  const { policy, again } = useAutoUpdatePolicy(admin);
  const operations = useAccountOperations();
  const tierTags = useOrgTierTags(admin);
  const setAutoUpdate = (enabled: boolean) =>
    void operations.submit({ kind: "set-auto-update-policy", orgId, enabled }, policy.requestId);
  return (
    <MatesSettingsView
      organization={{
        follow,
        personas: {
          read: personas,
          write: writer.write,
          onSave: writer.save,
          onDelete: writer.remove,
          onReset: writer.reset,
          onAskAgain: writer.askAgain,
        },
        autoUpdate: {
          enabled: policy.policy.kind === "known" ? policy.policy.enabled : null,
          editable: policy.editable,
          pending: policy.pending,
          words: policy.words,
          error: policy.error,
          retryRead: policy.retryRead,
          recoverable: policy.recoverable,
          again,
          onSet: setAutoUpdate,
        },
        tierTags,
        hq: <ZeropsHqCard look="row" />,
      }}
    />
  );
}

export interface MatesSettingsParts {
  readonly follow: {
    readonly rows: FollowRows;
    readonly save: (request: FollowRequest) => void;
    readonly again: () => void;
  };
  readonly personas: ComponentProps<typeof PersonaTemplatesView>;
  /** Whether Mates update themselves, as HQ's policy and its last change stand. */
  readonly autoUpdate: {
    /** `null` while HQ's policy is not known. */
    readonly enabled: boolean | null;
    readonly editable: boolean;
    /** A change is on its way, or HQ did not confirm it. */
    readonly pending: boolean;
    /** Where it stands in words: On, Off, an old read, an unconfirmed change, why it is unknown. */
    readonly words: string;
    readonly error: string | null;
    readonly retryRead: boolean;
    /** HQ did not confirm a change: a new one may be sent. */
    readonly recoverable: boolean;
    readonly again: () => void;
    /** Sends the policy HQ should hold; a new change of an unconfirmed one as well. */
    readonly onSet: (enabled: boolean) => void;
  };
  readonly tierTags: ComponentProps<typeof TierTagsSetting>;
  /** HQ's row (`HqRow`). */
  readonly hq: ReactNode;
}

/** The page; `organization` is `null` while none is chosen. */
export function MatesSettingsView({
  organization,
}: {
  readonly organization: MatesSettingsParts | null;
}) {
  if (organization === null)
    return (
      <SettingsPageContainer>
        <SettingsLines>
          <EmptyState size="row">Choose an organization to see how its Mates work.</EmptyState>
        </SettingsLines>
      </SettingsPageContainer>
    );
  const { follow, personas, autoUpdate, tierTags, hq } = organization;
  return (
    <SettingsPageContainer>
      <FollowRules {...follow} />
      <PersonaTemplatesView {...personas} />
      <SettingsGroup title="Upkeep">
        <AutoUpdateRow {...autoUpdate} />
        <TierTagsSetting {...tierTags} />
        {hq}
      </SettingsGroup>
    </SettingsPageContainer>
  );
}

// ── the rules: After Accept, After Merge ─────────────────────────────────────────────────────

type Stop = readonly ["yours" | "theirs" | "done", string] | null;

/** The line's five places: a card's stops by place, the same place on every card of a rule. */
const PLACES = ["first", "second", "third", "fourth", "fifth"] as const;

/**
 * Each choice as its card says it: its name, its one line, and its five stops. The words are this
 * page's, for the organization's level; a project's and a Mate's page say the same rules at length.
 */
const WAYS: { readonly [V in FollowValue]: { title: string; line: string; stops: Stop[] } } = {
  "build-once": {
    title: FOLLOW_VALUE_WORDS["build-once"],
    line: "Only a clash with main checks it again.",
    stops: [
      ["yours", "Accept"],
      ["done", "checked"],
      ["theirs", "another"],
      null,
      ["yours", "Merge"],
    ],
  },
  "follow-main": {
    title: FOLLOW_VALUE_WORDS["follow-main"],
    line: "Merge waits until it passes again.",
    stops: [
      ["yours", "Accept"],
      ["done", "checked"],
      ["theirs", "another"],
      ["done", "again"],
      ["yours", "Merge"],
    ],
  },
  "every-push": {
    title: FOLLOW_VALUE_WORDS["every-push"],
    line: "Also a push on GitHub.",
    stops: [
      ["theirs", "another"],
      ["done", "updated"],
      ["yours", "its own"],
      ["done", "updated"],
      null,
    ],
  },
  "own-merges": {
    title: FOLLOW_VALUE_WORDS["own-merges"],
    line: "Everything else waits for Update.",
    stops: [["theirs", "another"], null, ["yours", "its own"], ["done", "updated"], null],
  },
  manual: {
    title: FOLLOW_VALUE_WORDS.manual,
    line: "It says Out of date till then.",
    stops: [
      ["theirs", "another"],
      null,
      ["yours", "its own"],
      ["yours", "Update"],
      ["done", "updated"],
    ],
  },
};

/** What After Merge's heading says under it; After Accept's says what changing it does. */
const AFTER_MERGE_LINE = "When a Mate's own copy of the merged app is brought up to date.";

const STOP_MARK = {
  yours: <span className="size-3.5 rounded-full bg-primary" />,
  theirs: <span className="size-3 rounded-full border-2 border-muted-foreground bg-card" />,
  done: (
    <span className="grid size-4 place-items-center rounded-full bg-status-ok text-card">
      <CheckIcon className="size-2.5" strokeWidth={3.5} />
    </span>
  ),
} as const;

/** A card's five stops on one line, a gap where one does not happen. */
function Track({ stops }: { readonly stops: ReadonlyArray<Stop> }) {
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

/** The radio's mark on a card's first line: the card's own outline says the pick too. */
function RadioMark({ on }: { readonly on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full border transition-colors duration-150 ease-out-strong",
        on ? "border-primary bg-primary" : "border-input bg-field",
      )}
    >
      {on ? (
        <span className="flex text-primary-foreground">
          <Dot size="sm" tone="current" />
        </span>
      ) : null}
    </span>
  );
}

function FollowRules({ rows, save, again }: MatesSettingsParts["follow"]) {
  if (rows.kind !== "shown")
    return (
      <>
        {(["afterAccept", "afterMerge"] as const).map((setting) => (
          <SettingsGroup
            bare={rows.kind === "reading"}
            id={
              searchableSetting(
                setting === "afterAccept" ? "zerops-follow-accept" : "zerops-follow-merge",
              ).id
            }
            key={setting}
            line={setting === "afterMerge" ? AFTER_MERGE_LINE : undefined}
            title={setting === "afterAccept" ? "After Accept" : "After Merge"}
          >
            {rows.kind === "reading" ? (
              <Loading count={setting === "afterAccept" ? 2 : 3} label="The rules" shape="cards" />
            ) : (
              <SettingsRow
                control={
                  <Button onClick={again} size="sm" variant="secondary">
                    Retry read
                  </Button>
                }
                description={<span role="alert">{rows.words}</span>}
                title="HQ didn't answer"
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
  editable,
  saving,
  said,
  onPick,
}: {
  readonly row: FollowRow;
  readonly editable: boolean;
  readonly saving: boolean;
  /** A stale read's note or a refused write's words, over the cards. */
  readonly said: ReactNode;
  readonly onPick: (value: FollowValue | null) => void;
}) {
  // Set by the last pointer press or key; the arrow keys move the focus and save nothing.
  const chosen = useRef(false);
  const { press } = row;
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
          {/* Nobody set it: the chosen card's own tag says it is built in. */}
          {press === null ? null : (
            <Text data-follow-source="" variant="note">
              {row.source}
            </Text>
          )}
          {press === null ? null : (
            <Button
              disabled={!editable}
              onClick={() => onPick(press.value)}
              size="xs"
              variant="ghost"
            >
              {press.label}
            </Button>
          )}
        </span>
      }
      bare
      id={
        searchableSetting(
          row.setting === "afterAccept" ? "zerops-follow-accept" : "zerops-follow-merge",
        ).id
      }
      line={
        <>
          {row.after ?? AFTER_MERGE_LINE}
          {said === null ? null : <> {said}</>}
        </>
      }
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
        {row.choices.map((choice) => {
          const way = WAYS[choice.value];
          return (
            <RadioCard
              key={choice.value}
              title={
                <>
                  <RadioMark on={choice.checked} />
                  <span className="min-w-0 truncate">{way.title}</span>
                  {choice.builtIn ? <Badge>Built-in</Badge> : null}
                </>
              }
              value={choice.value}
            >
              <span className="ps-5.5">{way.line}</span>
              <Track stops={way.stops} />
            </RadioCard>
          );
        })}
      </RadioGroup>
    </SettingsGroup>
  );
}

// ── upkeep ──────────────────────────────────────────────────────────────────────────────────

const AUTO_UPDATE = "Keep Mates up to date";

function AutoUpdateRow({ again, onSet, ...policy }: MatesSettingsParts["autoUpdate"]) {
  const { enabled } = policy;
  // The switch says On and Off; the words say what else there is: an old read, a change HQ did
  // not confirm, or why it is not known.
  const words = /^(On|Off|Saving…)$/u.test(policy.words) ? null : policy.words;
  return (
    <SettingsRow
      {...searchableSetting("zerops-auto-update")}
      control={
        <span className="flex items-center gap-2">
          {policy.pending ? (
            <span className="flex" role="status">
              <Spinner size="md" tone="muted" />
              <span className="sr-only">Saving…</span>
            </span>
          ) : null}
          {policy.retryRead ? (
            <Button onClick={again} size="sm" variant="secondary">
              Retry read
            </Button>
          ) : null}
          {policy.recoverable && enabled !== null ? (
            <Button onClick={() => onSet(!enabled)} size="sm" variant="secondary">
              Send new change: {enabled ? "Off" : "On"}
            </Button>
          ) : null}
          <Switch
            aria-label={AUTO_UPDATE}
            checked={enabled ?? false}
            disabled={!policy.editable}
            onCheckedChange={(enabled) => {
              if (policy.editable) onSet(enabled);
            }}
          />
        </span>
      }
      description={
        <>
          Only while a Mate rests; it goes back if the new version fails
          {words === null ? null : <span className="block">{words}</span>}
          {policy.error === null ? null : (
            <span className="block" role="alert">
              <AttentionLine>{policy.error}</AttentionLine>
            </span>
          )}
        </>
      }
      title={AUTO_UPDATE}
    />
  );
}
