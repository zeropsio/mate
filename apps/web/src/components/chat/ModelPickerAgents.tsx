/**
 * The model picker's agents: the one whose models it lists, at its head with what is left of its
 * plan, and under the models every other agent the person can go on with, a line each. Agents that
 * need a sign-in first fold into one line, in the words the Mate's settings use.
 */
import type { ProviderInstanceId } from "@t3tools/contracts";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";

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

/** Whose models the picker lists; `onBack` where it is not the agent the conversation runs on. */
export function ModelPickerAgentHead(props: {
  readonly entry: Agent;
  readonly entries: ReadonlyArray<Agent>;
  readonly onBack: (() => void) | null;
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 px-4" data-model-picker-agent="">
      {props.onBack === null ? null : (
        <span className="-ms-1.5 flex">
          <Button aria-label="Back" onClick={props.onBack} size="icon-xs" variant="ghost">
            <ChevronLeftIcon />
          </Button>
        </span>
      )}
      <AgentIcon entries={props.entries} entry={props.entry} />
      <span className="min-w-0 flex-1 truncate">
        <Text variant="heading">{props.entry.displayName}</Text>
      </span>
      <PlanLeft agent={props.entry} />
    </div>
  );
}

function AgentRow(props: {
  readonly entry: Agent;
  readonly entries: ReadonlyArray<Agent>;
  readonly meta: string | null;
  readonly onOpen: (instanceId: ProviderInstanceId) => void;
}) {
  return (
    <Row
      control={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />}
      controlStays
      lead={<AgentIcon entries={props.entries} entry={props.entry} />}
      meta={props.meta === null ? undefined : <Text variant="meta">{props.meta}</Text>}
      onClick={() => props.onOpen(props.entry.instanceId)}
      pressable
      render={<button type="button" />}
      size="bar"
      title={props.entry.displayName}
    />
  );
}

/** The other agents: `ready` can go on with the conversation now, `waiting` need a sign-in first. */
export function ModelPickerOtherAgents(props: {
  readonly entries: ReadonlyArray<Agent>;
  readonly ready: ReadonlyArray<Agent>;
  readonly waiting: ReadonlyArray<Agent>;
  readonly onOpen: (instanceId: ProviderInstanceId) => void;
}) {
  const clock = useAgentLimitClock();
  const [open, setOpen] = useState(false);
  if (props.ready.length + props.waiting.length === 0) return null;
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
      {only === undefined ? null : props.waiting.length === 1 ? (
        <AgentRow entries={props.entries} entry={only} meta="Needs sign-in" onOpen={props.onOpen} />
      ) : (
        <Row
          aria-expanded={open}
          control={
            open ? (
              <ChevronDownIcon aria-hidden className="size-4 text-muted-foreground" />
            ) : (
              <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
            )
          }
          controlStays
          lead={<UserPlusIcon aria-hidden />}
          onClick={() => setOpen((current) => !current)}
          pressable
          render={<button type="button" />}
          size="bar"
          title={
            <Text variant="description">{`Sign in another agent (${String(props.waiting.length)})`}</Text>
          }
        />
      )}
      {open && props.waiting.length > 1
        ? props.waiting.map((entry) => (
            <AgentRow
              entries={props.entries}
              entry={entry}
              key={entry.instanceId}
              meta={null}
              onOpen={props.onOpen}
            />
          ))
        : null}
    </div>
  );
}
