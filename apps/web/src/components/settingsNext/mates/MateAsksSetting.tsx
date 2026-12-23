/**
 * "Who can ask <Mate>" on a Mate's page: two cards, the one in force chosen; its owner picks, which
 * saves at once with its refusal under the title; another reader reads it. As `FollowRules`, which
 * every choice of a rule is drawn as; its owner's alone.
 */
import type { MateAsks } from "@t3tools/client-runtime/zerops/hq";
import { useRef } from "react";

import { SettingsGroup } from "~/components/settings/settingsLayout";
import { RadioMark } from "~/components/settings/settingsParts";
import { RadioCard, RadioGroup } from "~/components/ui/radio-group";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { pickIsChosen } from "~/zerops/follow.logic";
import { useMateAsksSetting } from "~/zerops/useMateAsks";

import { mateAsksWords } from "./mateAsks.logic";

export interface MateAsksSettingViewProps {
  readonly name: string;
  readonly project: string | undefined;
  readonly asks: MateAsks;
  readonly mine: boolean;
  readonly saving: boolean;
  /** Why the last pick did not save; none when it did. */
  readonly trouble: string | null;
  readonly onPick: (asks: MateAsks) => void;
}

/** The section, pure, so the design flow draws it with fixtures. */
export function MateAsksSettingView(props: MateAsksSettingViewProps) {
  const words = mateAsksWords(props.name, props.project, props.mine);
  // Set by the last pointer press or key; the arrow keys move the focus and save nothing.
  const chosen = useRef(false);
  return (
    <SettingsGroup
      action={
        props.saving ? (
          <span className="flex" role="status">
            <Spinner size="sm" tone="muted" />
            <span className="sr-only">Saving…</span>
          </span>
        ) : words.note === null ? undefined : (
          <Text variant="note">{words.note}</Text>
        )
      }
      bare
      line={
        <>
          {words.line}
          {props.trouble === null ? null : (
            <Text role="alert" variant="error">
              {" "}
              {props.trouble}
            </Text>
          )}
        </>
      }
      title={words.title}
    >
      <RadioGroup
        aria-label={words.title}
        data-mate-asks=""
        disabled={!props.mine || props.saving}
        layout="columns"
        onKeyDown={(event) => {
          chosen.current = pickIsChosen(event);
        }}
        onPointerDown={(event) => {
          chosen.current = pickIsChosen(event);
        }}
        onValueChange={(picked) => {
          if (!chosen.current || picked === props.asks) return;
          chosen.current = false;
          props.onPick(picked as MateAsks);
        }}
        value={props.asks}
      >
        {words.choices.map((choice) => (
          <RadioCard
            key={choice.value}
            title={
              <>
                <RadioMark on={choice.value === props.asks} />
                <span className="min-w-0 truncate">{choice.label}</span>
              </>
            }
            value={choice.value}
          >
            <span className="ps-5.5">{choice.effect}</span>
          </RadioCard>
        ))}
      </RadioGroup>
    </SettingsGroup>
  );
}

/** The section over HQ's record: none until HQ places the project as a Mate. */
export function MateAsksSetting({
  projectId,
  name,
}: {
  readonly projectId: string;
  readonly name: string;
}) {
  const read = useMateAsksSetting(projectId);
  if (read === undefined) return null;
  return (
    <MateAsksSettingView
      asks={read.asks}
      mine={read.mine}
      name={name}
      onPick={read.pick}
      project={read.project}
      saving={read.saving}
      trouble={read.trouble}
    />
  );
}
