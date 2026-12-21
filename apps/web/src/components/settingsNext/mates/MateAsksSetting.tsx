/**
 * "Who can ask <Mate>" on a Mate's page: two choices in place, the one in force chosen; its owner
 * picks, which saves at once with its refusal beside it; another reader reads it. Pattern: as
 * `FollowSettingCard` (a titled card of radio rows saving in place); differs: one setting, the owner's.
 */
import type { MateAsks } from "@t3tools/client-runtime/zerops/hq";
import { useRef } from "react";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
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
    <Section data-mate-asks="" title="Asks from other Mates">
      <Card size="rows">
        <List>
          <Row
            line={
              <>
                {words.line}
                {props.trouble === null ? null : (
                  <Text className="block pt-1" render={<span role="alert" />} variant="note">
                    {props.trouble}
                  </Text>
                )}
              </>
            }
            lineWraps
            meta={props.saving ? "Saving…" : undefined}
            size="sm"
            title={words.title}
          />
        </List>
        <RadioGroup
          aria-label={words.title}
          disabled={!props.mine || props.saving}
          layout="list"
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
            <RadioRow
              key={choice.value}
              line={choice.effect}
              lineWraps
              title={choice.label}
              value={choice.value}
            />
          ))}
        </RadioGroup>
        {words.note === null ? null : (
          <Text className="block px-3 pb-3" render={<p />} variant="note">
            {words.note}
          </Text>
        )}
      </Card>
    </Section>
  );
}

/** The section over HQ's record: none until HQ places the project as a Mate. */
export function MateAsksSetting({
  projectId,
  name,
  project,
}: {
  readonly projectId: string;
  readonly name: string;
  readonly project: string | undefined;
}) {
  const read = useMateAsksSetting(projectId);
  if (read === undefined) return null;
  return (
    <MateAsksSettingView
      asks={read.asks}
      mine={read.mine}
      name={name}
      onPick={read.pick}
      project={project}
      saving={read.saving}
      trouble={read.trouble}
    />
  );
}
