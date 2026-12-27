/**
 * The Mate asks for a value only the person has, on the ask card: where it goes, the Mate's why,
 * a masked field with "Keep hidden", Save to vault and Not now, in the conversation where it was
 * asked. The value goes from the field to the vault write as the person and nowhere else.
 * A secret for the application's stage or production is always kept hidden and can be generated
 * on the card, for a value nobody holds yet; one the Mate asked to be random is made at the press,
 * with no field until the person chooses their own value.
 * Props only: the container reads the engine's record and the vault, and writes and answers.
 */
import type { VaultScopeRef, VaultWrite } from "@t3tools/client-runtime/data";
import { CircleAlertIcon } from "lucide-react";
import { use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { NOT_NOW, isProduction } from "../../ask/ask.logic";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { AskSecretField } from "../../ask/AskSecret";
import { Button } from "../../ui/button";
import { makeSecret } from "./secretGenerate";
import { generateVaultValue } from "./vault.logic";
import {
  LEAVE_EMPTY,
  type VaultAsk,
  type VaultAskState,
  type VaultAskView,
  vaultAskName,
  vaultAskWrite,
} from "./vaultRequest.logic";
import { Text } from "~/components/ui/text";

interface VaultAskProps {
  /** The engine's request: the ask's identity. */
  readonly askId: string;
  readonly ask: VaultAsk;
  readonly mateName: string;
  /** Where the value goes, read off the vault: the write is built from it. */
  readonly vault: VaultAskState;
  readonly view: VaultAskView;
  /** Whether the field holds something. */
  readonly onTyped?: ((typed: boolean) => void) | undefined;
  /** What to say of a value given here once the card closed without it (`givenHereWords`). */
  readonly givenHere?: ((typed: boolean) => string | null) | undefined;
  /** Writes the value as the person; says whether it went in. */
  readonly onSave: (scope: VaultScopeRef, write: VaultWrite) => Promise<boolean>;
  /** The value given in the Vault since it was asked is the answer. */
  readonly onUseGiven: () => void;
  /** Keeps it empty for good, written where the vault has no such key: nothing asks for it again. */
  readonly onLeaveEmpty: (
    scope: Parameters<VaultAskProps["onSave"]>[0],
    write: Parameters<VaultAskProps["onSave"]>[1] | null,
  ) => void;
  readonly onNotNow: () => void;
  /**
   * Saved in stage or production but a service did not restart: finish without it, the Mate told
   * which and why. Beside Try again on the failed line.
   */
  readonly onFinishUnrestarted?: (() => void) | undefined;
}

export function VaultAsk(props: VaultAskProps) {
  const { ask, view, vault } = props;
  const [value, setTyped] = useState("");
  const { onTyped } = props;
  const setValue = (next: string) => {
    setTyped(next);
    onTyped?.(next !== "");
  };
  const [keepHidden, setKeepHidden] = useState(true);
  const open = vault.kind === "open" ? vault : null;
  // A value the vault already keeps hidden stays hidden.
  const hiddenAlready = open?.held?.sensitive === true;
  const working = view.state.kind === "working";
  const [ownValue, setOwnValue] = useState(false);
  // A random secret is made at the press, in place of the field, until the person types their own.
  const made = ownValue ? null : view.made;
  const watching = use(ConversationWatchContext);
  const field = !watching && view.body.kind === "field" ? view.body : null;

  const writeOf = (given: string, hidden: boolean) =>
    vaultAskWrite(ask, open?.held ?? null, given, hidden);
  const save = async () => {
    if (open === null || working) return;
    // Made here, written, and gone: never in the field, never shown.
    const given = made === null ? value : makeSecret(made.recipe);
    if (given === "") return;
    const write = writeOf(given, view.elsewhere || hiddenAlready || keepHidden);
    if (write !== null && (await props.onSave(open.ref, write))) setValue("");
  };
  // Held while a value is typed, so the row never moves under the pointer.
  const leaveEmpty =
    field?.ready !== true || open === null || made !== null || !view.mayLeaveEmpty ? null : (
      <Button
        disabled={working || value !== ""}
        onClick={() => props.onLeaveEmpty(open.ref, writeOf("", false))}
        size="md"
        variant="ghost"
      >
        {LEAVE_EMPTY}
      </Button>
    );
  const press = () => (view.main?.does === "useGiven" ? props.onUseGiven() : void save());
  const canPress =
    view.main?.does === "useGiven" || (field?.ready === true && (made !== null || value !== ""));
  const mainLabel = made !== null && view.main?.does === "save" ? made.label : view.main?.label;
  const note = field === null ? undefined : view.note;
  const warning =
    view.warning === null || field === null ? null : (
      <Text
        className="flex items-center gap-1.5"
        render={<p />}
        variant="error"
        data-vault-ask-warning
      >
        <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
        {view.warning}
      </Text>
    );
  const givenHere = props.givenHere?.(value !== "") ?? null;
  const body =
    field !== null && made !== null ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-vault-ask-made>
        <Text render={<p />} variant="description">
          {made.words}
        </Text>
        <Button disabled={working} onClick={() => setOwnValue(true)} size="md" variant="ghost">
          Use my own value
        </Button>
      </div>
    ) : field !== null ? (
      <>
        <AskSecretField
          disabled={!field.ready || working}
          keepHidden={
            view.elsewhere
              ? undefined
              : { value: keepHidden, onChange: setKeepHidden, already: hiddenAlready }
          }
          label={vaultAskName(ask)}
          onGenerate={
            view.elsewhere
              ? () =>
                  setValue(view.made === null ? generateVaultValue() : makeSecret(view.made.recipe))
              : undefined
          }
          onEnter={() => void save()}
          onValue={setValue}
          value={value}
        />
        {warning}
      </>
    ) : view.body.kind === "given" ? (
      <Text render={<p />} variant="description" data-vault-ask-given>
        {view.body.words}
      </Text>
    ) : givenHere !== null ? (
      <Text render={<p />} variant="description" data-vault-ask-given-here>
        {givenHere}
      </Text>
    ) : undefined;

  return (
    <AskCard
      askId={props.askId}
      onNotNow={props.onNotNow}
      footer={
        <AskFooter
          action={
            view.state.kind !== "failed" ? undefined : view.main === null ? (
              <Button onClick={props.onNotNow} size="md" variant="ghost">
                {NOT_NOW}
              </Button>
            ) : (
              <>
                <Button disabled={!canPress} onClick={press} size="md" variant="secondary">
                  Try again
                </Button>
                {leaveEmpty}
                {props.onFinishUnrestarted === undefined ? null : (
                  <Button onClick={props.onFinishUnrestarted} size="md" variant="ghost">
                    Finish without restart
                  </Button>
                )}
              </>
            )
          }
          also={leaveEmpty}
          destructive={isProduction(view.where)}
          main={
            view.main === null
              ? null
              : { label: mainLabel ?? view.main.label, onPress: press, disabled: !canPress }
          }
          state={view.state}
        />
      }
      kind="vault"
      note={note}
      state={view.state.kind}
      title={view.title}
      where={view.where}
      why={view.why === null ? null : { who: props.mateName, words: view.why }}
    >
      {body}
    </AskCard>
  );
}
