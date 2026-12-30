/**
 * The model picker's accounts as it draws them (`ModelPickerAccounts.logic`): an agent's accounts
 * under its head, and Add an account, the one door to another.
 */
import { Link } from "@tanstack/react-router";

import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { AccountRow, type AccountRowProps } from "~/components/zerops/accounts/AccountRow";
import type { AddWay, PickerAgent } from "./ModelPickerAccounts.logic";
import { AgentMark, ModelPickerAgentRow, ModelPickerStepHead } from "./ModelPickerAgents";

/** An agent's accounts under its head (`accountRows`). */
export function ModelPickerAccountList({
  rows,
}: {
  readonly rows: ReadonlyArray<AccountRowProps>;
}) {
  return (
    <div aria-label="Account" className="flex shrink-0 flex-col gap-0.5 px-1 pb-2" role="group">
      {rows.map((row) => (
        <AccountRow key={row.id} {...row} />
      ))}
    </div>
  );
}

function Way({
  way,
  onOpen,
}: {
  readonly way: AddWay;
  readonly onOpen: (agent: PickerAgent) => void;
}) {
  if (way.kind === "account") return <AccountRow {...way.row} />;
  if (way.kind === "agent")
    return (
      <ModelPickerAgentRow
        agent={way.agent}
        meta={null}
        onOpen={() => onOpen(way.agent)}
        onSignIn={way.signIn}
      />
    );
  const control = <Text variant="label">{way.press}</Text>;
  const lead = <AgentMark driverKind={way.agent.driverKind} />;
  if (way.to !== undefined)
    return (
      <Row
        control={control}
        controlStays
        lead={lead}
        onClick={way.onPress}
        pressable
        render={<Link {...way.to} />}
        size="bar"
        title={way.title}
      />
    );
  return (
    <Row
      control={control}
      controlStays
      lead={lead}
      onClick={way.onPress}
      pressable
      render={<button type="button" />}
      size="bar"
      title={way.title}
    />
  );
}

const keyOf = (way: AddWay) =>
  way.kind === "account" ? way.row.id : way.kind === "add" ? way.key : way.agent.driverKind;

/** Add an account (`addWays`): the reader's accounts on their other Mates first, then the rest. */
export function ModelPickerAddAccount(props: {
  readonly elsewhere: ReadonlyArray<AddWay>;
  readonly ways: ReadonlyArray<AddWay>;
  readonly onOpen: (agent: PickerAgent) => void;
  readonly onBack: () => void;
}) {
  const known = props.elsewhere.length > 0;
  return (
    <>
      <ModelPickerStepHead onBack={props.onBack} title="Add an account" />
      {known ? (
        <div className="flex flex-col px-1 pb-2">
          <span className="flex items-center gap-2 px-3 pt-1 pb-1">
            <Text variant="label">On your other Mates</Text>
          </span>
          {props.elsewhere.map((way) => (
            <Way key={keyOf(way)} onOpen={props.onOpen} way={way} />
          ))}
        </div>
      ) : null}
      {props.ways.length === 0 ? null : (
        <div
          className={known ? "flex flex-col border-rule border-t p-2" : "flex flex-col p-2 pt-0"}
        >
          {props.ways.map((way) => (
            <Way key={keyOf(way)} onOpen={props.onOpen} way={way} />
          ))}
        </div>
      )}
    </>
  );
}
