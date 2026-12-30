/**
 * The model picker's agents: the one whose models it lists at its head, and under the models every
 * other agent the person can go on with, a line each with what is left of its account. One that is
 * signed in but cannot run stands off on its line, its Mate's reason under its name. The agents that
 * need a sign-in first, a second account and a key are behind one line, Add an account.
 */
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import { ChevronLeftIcon, ChevronRightIcon, UserPlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import type { PickerAgent } from "./ModelPickerAccounts.logic";

/** An agent's mark: its maker's glyph, never an account's badge. */
export function AgentMark({ driverKind }: { readonly driverKind: PickerAgent["driverKind"] }) {
  return (
    <ProviderInstanceIcon
      className="size-4"
      displayName=""
      driverKind={driverKind}
      iconClassName="size-4"
      showBadge={false}
    />
  );
}

/** A step's head: the way back, and what the step lists. */
export function ModelPickerStepHead(props: {
  readonly title: string;
  readonly lead?: ReactNode;
  readonly onBack: (() => void) | null;
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 px-4" data-model-picker-head="">
      {props.onBack === null ? null : (
        <span className="-ms-1.5 flex">
          <Button aria-label="Back" onClick={props.onBack} size="icon-xs" variant="ghost">
            <ChevronLeftIcon />
          </Button>
        </span>
      )}
      {props.lead}
      <span className="min-w-0 flex-1 truncate">
        <Text variant="heading">{props.title}</Text>
      </span>
    </div>
  );
}

/** Whose models the picker lists: the agent, by its own name. */
export function ModelPickerAgentHead(props: {
  readonly agent: PickerAgent;
  /** Its older models are what is listed. */
  readonly older: boolean;
  readonly onBack: (() => void) | null;
}) {
  return (
    <ModelPickerStepHead
      lead={<AgentMark driverKind={props.agent.driverKind} />}
      onBack={props.onBack}
      title={props.older ? `Older ${props.agent.name} models` : props.agent.name}
    />
  );
}

/** An agent a line: one that only needs signing in starts that at once, another opens its page. */
export function ModelPickerAgentRow(props: {
  readonly agent: PickerAgent;
  readonly meta: ReactNode;
  /** Its row signs it in, rather than opening its page. */
  readonly onSignIn?: (() => void) | null;
  readonly onOpen: () => void;
}) {
  const signsIn = props.onSignIn ?? null;
  return (
    <Row
      control={
        signsIn === null ? (
          <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
        ) : (
          <Text variant="label">{SIGN_IN_WORDS.press}</Text>
        )
      }
      controlStays
      lead={<AgentMark driverKind={props.agent.driverKind} />}
      meta={props.meta === null ? undefined : <Text variant="meta">{props.meta}</Text>}
      onClick={signsIn ?? props.onOpen}
      pressable
      render={<button type="button" />}
      size="bar"
      title={props.agent.name}
    />
  );
}

/**
 * The other agents: `ready` can go on with the conversation now, with what is left of the account
 * each opens on; `cannotRun` are signed in but cannot run, with their Mate's reason. Then the one
 * door to add an account, where there is one.
 */
export function ModelPickerOtherAgents(props: {
  readonly ready: ReadonlyArray<{ readonly agent: PickerAgent; readonly left: ReactNode }>;
  readonly cannotRun: ReadonlyArray<{ readonly agent: PickerAgent; readonly reason: string }>;
  readonly onOpen: (agent: PickerAgent) => void;
  /** Opens Add an account; absent where there is nothing to add. */
  readonly onAdd: (() => void) | null;
}) {
  if (props.ready.length + props.cannotRun.length === 0 && props.onAdd === null) return null;
  return (
    <div className="flex shrink-0 flex-col border-rule border-t p-2" data-model-picker-agents="">
      {props.ready.map(({ agent, left }) => (
        <ModelPickerAgentRow
          agent={agent}
          key={agent.driverKind}
          meta={left}
          onOpen={() => props.onOpen(agent)}
        />
      ))}
      {props.cannotRun.map(({ agent, reason }) => (
        <Row
          key={agent.driverKind}
          lead={<AgentMark driverKind={agent.driverKind} />}
          line={<span className="text-status-failed-text">{reason}</span>}
          lineWraps
          size="bar"
          title={<Text variant="description">{agent.name}</Text>}
        />
      ))}
      {props.onAdd === null ? null : (
        <Row
          control={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />}
          controlStays
          lead={<UserPlusIcon aria-hidden />}
          onClick={props.onAdd}
          pressable
          render={<button type="button" />}
          size="bar"
          title={<Text variant="description">Add an account</Text>}
        />
      )}
    </div>
  );
}
