/**
 * The model picker's agents: the one whose models it lists, at its head with what is left of its
 * plan, and under the models every other agent the person can go on with, a line each. One that is
 * signed in but cannot run stands off on its line, its Mate's reason its tooltip. Agents that need a
 * sign-in first fold into one line, in the words the Mate's settings use.
 */
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import type { ProviderInstanceId } from "@t3tools/contracts";
import { ChevronLeftIcon, ChevronRightIcon, UserPlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "../../providerInstances";
import { Button } from "../ui/button";
import { Meter } from "../ui/meter";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { agentPlanLeft, useAgentLimitClock } from "./agentUsageLimit";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

type Agent = ProviderInstanceEntry;

function PlanLeft({ agent }: { readonly agent: Agent }) {
  const plan = agentPlanLeft(agent.snapshot, useAgentLimitClock());
  if (plan === null) return null;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex items-center gap-2" />}>
        <span className="w-12">
          <Meter
            label="Plan left"
            tone={plan.left === 0 ? "danger" : plan.left <= 15 ? "warning" : "neutral"}
            value={plan.left / 100}
          />
        </span>
        <Text variant="meta">{plan.words}</Text>
      </TooltipTrigger>
      <TooltipPopup side="top" variant="rich">
        {plan.every.map((window) => (
          <span className="block" key={window.id}>
            {window.words}
          </span>
        ))}
      </TooltipPopup>
    </Tooltip>
  );
}

function AgentIcon(props: { readonly entry: Agent; readonly entries: ReadonlyArray<Agent> }) {
  return (
    <ProviderInstanceIcon
      accentColor={props.entry.accentColor}
      className="size-4"
      displayName={props.entry.displayName}
      driverKind={props.entry.driverKind}
      iconClassName="size-4"
      showBadge={shouldShowInstanceBadge(props.entry, props.entries)}
    />
  );
}

/** A step's head: the way back, and what the step lists. */
export function ModelPickerStepHead(props: {
  readonly title: string;
  readonly lead?: ReactNode;
  readonly end?: ReactNode;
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
      {props.end}
    </div>
  );
}

/** Whose models the picker lists, with what is left of its plan. */
export function ModelPickerAgentHead(props: {
  readonly entry: Agent;
  readonly entries: ReadonlyArray<Agent>;
  /** Its older models are what is listed. */
  readonly older: boolean;
  readonly onBack: (() => void) | null;
}) {
  return (
    <ModelPickerStepHead
      end={props.older ? undefined : <PlanLeft agent={props.entry} />}
      lead={<AgentIcon entries={props.entries} entry={props.entry} />}
      onBack={props.onBack}
      title={props.older ? `Older ${props.entry.displayName} models` : props.entry.displayName}
    />
  );
}

function AgentRow(props: {
  readonly entry: Agent;
  readonly entries: ReadonlyArray<Agent>;
  readonly meta: string | null;
  /** Its row signs it in, rather than stepping into its models. */
  readonly onSignIn?: (() => void) | null;
  readonly onOpen: (instanceId: ProviderInstanceId) => void;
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
      lead={<AgentIcon entries={props.entries} entry={props.entry} />}
      meta={props.meta === null ? undefined : <Text variant="meta">{props.meta}</Text>}
      onClick={signsIn ?? (() => props.onOpen(props.entry.instanceId))}
      pressable
      render={<button type="button" />}
      size="bar"
      title={props.entry.displayName}
    />
  );
}

/** A signed-in agent that cannot run: its line stands off, and says why to a pointer or the keyboard. */
function CannotRunRow(props: {
  readonly entry: Agent;
  readonly entries: ReadonlyArray<Agent>;
  readonly reason: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Row
            aria-disabled
            lead={<AgentIcon entries={props.entries} entry={props.entry} />}
            meta={<Text variant="meta">Unavailable</Text>}
            pressable
            render={<button type="button" />}
            size="bar"
            title={<Text variant="description">{props.entry.displayName}</Text>}
          />
        }
      />
      <TooltipPopup side="top" variant="rich">
        {props.reason}
      </TooltipPopup>
    </Tooltip>
  );
}

/** Agents a line each: one that only needs signing in starts that at once, another opens. */
export function ModelPickerAgentRows(props: {
  readonly agents: ReadonlyArray<Agent>;
  readonly entries: ReadonlyArray<Agent>;
  /** The press that signs an agent in, where that is all it needs. */
  readonly signIn: (entry: Agent) => (() => void) | null;
  readonly onOpen: (instanceId: ProviderInstanceId) => void;
}) {
  return (
    <div className="flex shrink-0 flex-col px-2 pb-2">
      {props.agents.map((entry) => (
        <AgentRow
          entries={props.entries}
          entry={entry}
          key={entry.instanceId}
          meta={null}
          onOpen={props.onOpen}
          onSignIn={props.signIn(entry)}
        />
      ))}
    </div>
  );
}

/**
 * The other agents: `ready` can go on with the conversation now, `cannotRun` are signed in but
 * cannot run (with their Mate's reason), `waiting` need a sign-in first.
 */
export function ModelPickerOtherAgents(props: {
  readonly entries: ReadonlyArray<Agent>;
  readonly ready: ReadonlyArray<Agent>;
  readonly cannotRun: ReadonlyArray<{ readonly entry: Agent; readonly reason: string }>;
  readonly waiting: ReadonlyArray<Agent>;
  readonly waitingTitle: string;
  readonly signIn: (entry: Agent) => (() => void) | null;
  readonly onOpen: (instanceId: ProviderInstanceId) => void;
  readonly onOpenSignIns: () => void;
}) {
  const clock = useAgentLimitClock();
  if (props.ready.length + props.cannotRun.length + props.waiting.length === 0) return null;
  const [only] = props.waiting;
  return (
    <div className="flex shrink-0 flex-col border-rule border-t p-2" data-model-picker-agents="">
      {props.ready.map((entry) => (
        <AgentRow
          entries={props.entries}
          entry={entry}
          key={entry.instanceId}
          meta={agentPlanLeft(entry.snapshot, clock)?.words ?? null}
          onOpen={props.onOpen}
        />
      ))}
      {props.cannotRun.map(({ entry, reason }) => (
        <CannotRunRow
          entries={props.entries}
          entry={entry}
          key={entry.instanceId}
          reason={reason}
        />
      ))}
      {only === undefined ? null : props.waiting.length === 1 ? (
        <AgentRow
          entries={props.entries}
          entry={only}
          meta={null}
          onOpen={props.onOpen}
          onSignIn={props.signIn(only)}
        />
      ) : (
        <Row
          control={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />}
          controlStays
          lead={<UserPlusIcon aria-hidden />}
          onClick={props.onOpenSignIns}
          pressable
          render={<button type="button" />}
          size="bar"
          title={
            <Text variant="description">{`${props.waitingTitle} (${String(props.waiting.length)})`}</Text>
          }
        />
      )}
    </div>
  );
}
