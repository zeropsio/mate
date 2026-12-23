/**
 * A Mate's proposal to connect an MCP server. It takes any keys needed to add the tool.
 * A Sign in press for an agent the Mate names signs that agent in; one for no agent opens the tool
 * in the conversation's Tools.
 */
import { CircleAlertIcon } from "lucide-react";
import { use, useState } from "react";

import { AskCard, AskFacts, AskFooter, AskSteps } from "../../ask/AskCard";
import { AskSecretField } from "../../ask/AskSecret";
import { NOT_NOW } from "../../ask/ask.logic";
import { ConversationWatchContext } from "../../chat/conversationWatch";
import { Button, InlineButton } from "../../ui/button";
import { blockedNote } from "./BlockedNote";
import type { McpSigner } from "../../mcp/mcpSignIns";
import { Input } from "../../ui/input";
import type {
  McpAskFace,
  McpProposalStep,
  McpProposalView,
  mcpProgress,
} from "./mcpProposal.logic";
import { Text } from "~/components/ui/text";

interface McpProposalCardProps {
  readonly askId: string;
  readonly view: McpProposalView;
  readonly face: McpAskFace;
  readonly progress?: ReturnType<typeof mcpProgress>;
  readonly inTools?: boolean | undefined;
  /** Holds every action that reaches the Mate while its tool list cannot be read. */
  readonly disabled?: boolean | undefined;
  readonly refusal?: string | undefined;
  /** Adds it with the values the person typed, by field key. */
  readonly onAdd?: (values: Readonly<Record<string, string>>) => void;
  readonly onDecline?: () => void;
  /** Signs in `signer`; `null`: the conversation's agent. */
  readonly onSignIn?: (signer: McpSigner | null) => void;
  /** Replaces the key it was added with, by field key; resolves once the Mate took it. */
  readonly onChangeKey?: (values: Readonly<Record<string, string>>) => Promise<boolean>;
  /** Starts it again after a failure. */
  readonly onTryAgain?: () => void;
  /** Asks again what was decided, where HQ did not answer (`approveBlocked` says so). */
  readonly onReadAgain?: (() => void) | undefined;
  /** A read under way that Add waits for: Add spins for it and the card says no line. */
  readonly waitsFor?: string | undefined;
}

export function McpProposalCard(props: McpProposalCardProps) {
  const { view, face } = props;
  const watching = use(ConversationWatchContext);
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  // "Change key" asks for the keys again, masked: a new one replaces the stored one.
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const provide = changing
    ? { kind: "provide" as const, fields: view.keys }
    : view.steps.find(
        (step): step is Extract<McpProposalStep, { kind: "provide" }> => step.kind === "provide",
      );
  const approve = view.steps.find(
    (step): step is Extract<McpProposalStep, { kind: "approve" }> => step.kind === "approve",
  );
  const typed =
    provide?.fields.every((field) => field.optional || (values[field.key] ?? "").trim() !== "") ??
    true;
  const working = face.state.kind === "working";
  const held = watching || working || props.disabled === true;

  const saveKey = async () => {
    if (!typed || saving) return;
    setSaving(true);
    const saved = (await props.onChangeKey?.(values)) ?? false;
    setSaving(false);
    if (saved) {
      setValues({});
      setChanging(false);
    }
  };
  const press = () => {
    if (held) return;
    if (changing) {
      void saveKey();
      return;
    }
    switch (face.main?.does) {
      case "add":
        props.onAdd?.(values);
        return;
      case "signIn":
        props.onSignIn?.(face.main.signer ?? null);
        return;
    }
  };
  const disabled =
    props.disabled === true ||
    (face.main?.does === "add" && ((approve?.blocked ?? null) !== null || !typed));
  const waitsFor =
    face.main?.does === "add" && props.waitsFor === approve?.blocked ? props.waitsFor : undefined;
  const note =
    waitsFor !== undefined
      ? undefined
      : face.main?.does === "add"
        ? blockedNote(approve?.blocked ?? undefined, props.onReadAgain)
        : (face.note ?? undefined);

  const action =
    face.action === "addAgain" ? (
      <Button onClick={press} disabled={disabled} size="md" variant="secondary">
        Add again
      </Button>
    ) : face.action === "signInAgain" ? (
      <Button
        onClick={() => props.onSignIn?.(null)}
        disabled={props.disabled}
        size="md"
        variant="secondary"
      >
        Sign in again
      </Button>
    ) : face.action === "changeKey" ? (
      <Button
        onClick={() => setChanging(true)}
        disabled={props.disabled}
        size="md"
        variant="secondary"
      >
        Change key
      </Button>
    ) : face.action === "tryAgain" ? (
      <Button onClick={props.onTryAgain} disabled={props.disabled} size="md" variant="secondary">
        Try again
      </Button>
    ) : undefined;
  // Changing the key, the card asks for it again in place of the failure, until it is saved.
  const footerState: McpAskFace["state"] = changing
    ? saving
      ? { kind: "working", words: "Saving the key…", pressed: "main" }
      : { kind: "waiting" }
    : face.state;
  const footerMain = changing
    ? { label: "Save the key", onPress: press, disabled: !typed || props.disabled === true }
    : face.main === null
      ? null
      : {
          label: props.inTools && face.main.does === "add" ? "Add" : face.main.label,
          onPress: press,
          disabled,
          waitsFor,
        };

  const fields =
    provide === undefined
      ? null
      : provide.fields.map((field) =>
          field.hidden ? (
            <AskSecretField
              disabled={held || saving}
              hint={`${field.where} — it goes to the Mate, not the chat`}
              key={field.key}
              label={field.label}
              onEnter={press}
              onValue={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
              value={values[field.key] ?? ""}
            />
          ) : (
            <Text
              className="grid min-w-0 gap-1.5"
              render={<label />}
              variant="note"
              key={field.key}
            >
              {field.label}
              <Input
                aria-label={field.label}
                disabled={held}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setValues((current) => ({ ...current, [field.key]: value }));
                }}
                size="sm"
                spellCheck={false}
                value={values[field.key] ?? ""}
              />
            </Text>
          ),
        );

  // What it connects and how it signs in: unfolded under its head while it waits. The steps name
  // the address under Add when they show, so the facts leave it out.
  const steps = props.progress ?? null;
  const facts = [
    ...(steps !== null
      ? []
      : [
          {
            label: view.connects.startsWith("Runs") ? "runs" : "connects",
            value: view.connects.replace(/^(Connects to|Runs) /u, ""),
          },
        ]),
    ...(view.signsIn === null ? [] : [{ label: "signs in", value: view.signsIn }]),
  ];
  const details =
    facts.length === 0 && view.scopeLine === null ? null : (
      <>
        {facts.length === 0 ? null : <AskFacts rows={facts} />}
        {view.scopeLine === null ? null : (
          <Text render={<p />} variant="note">
            {view.scopeLine}
          </Text>
        )}
      </>
    );
  const body = (
    <>
      {steps === null ? null : (
        <AskSteps
          steps={steps.map((step) => ({
            id: step.id,
            label: step.label,
            ...(step.detail === null ? {} : { detail: step.detail }),
            state: step.state,
            end: step.end,
            ...(step.signer === null
              ? {}
              : {
                  action: (
                    <InlineButton
                      tone="act"
                      disabled={held}
                      onClick={() => {
                        if (step.signer !== null) props.onSignIn?.(step.signer);
                      }}
                    >
                      Sign in
                    </InlineButton>
                  ),
                }),
          }))}
        />
      )}
      {fields}
      {view.redirects.length === 0 ? null : (
        <Text className="grid gap-1" render={<div />} variant="note" data-mcp-redirects>
          <span>Register these addresses in your app, so each agent is sent back:</span>
          {view.redirects.map((redirect) => (
            <Text variant="code" key={redirect.agent}>
              {redirect.agent} · {redirect.url}
            </Text>
          ))}
        </Text>
      )}
      {view.cannot === null ? null : (
        <Text render={<p />} variant="note" data-mcp-cannot>
          {view.cannot}
        </Text>
      )}
      {props.refusal === undefined ? null : <Problem alert words={props.refusal} />}
    </>
  );

  const also =
    changing && !saving ? (
      <Button
        className="@max-md:basis-full"
        onClick={() => setChanging(false)}
        size="md"
        variant="ghost"
      >
        Cancel
      </Button>
    ) : props.inTools && face.notNow && props.onDecline !== undefined ? (
      <Button className="@max-md:basis-full" onClick={props.onDecline} size="md" variant="ghost">
        {NOT_NOW}
      </Button>
    ) : undefined;
  const footerAction = changing ? undefined : action;
  const footerEmpty =
    !watching &&
    footerState.kind === "waiting" &&
    footerMain === null &&
    footerAction === undefined &&
    also === undefined;

  return (
    <div data-mcp-proposal={view.title}>
      <AskCard
        askId={props.askId}
        onNotNow={face.notNow && !changing && !props.inTools ? props.onDecline : undefined}
        footer={
          // A card with nothing to press and nothing to say draws no footer row.
          footerEmpty ? null : (
            <AskFooter action={footerAction} also={also} main={footerMain} state={footerState} />
          )
        }
        details={details}
        kind="mcp"
        note={changing ? undefined : note}
        state={footerState.kind}
        title={view.title}
        where={{ scope: "mate", detail: null }}
        why={view.reason === null ? null : { who: view.proposer, words: view.reason }}
      >
        {body}
      </AskCard>
    </div>
  );
}

function Problem({ words }: { readonly words: string; readonly alert?: boolean }) {
  return (
    <Text className="flex items-start gap-1.5" render={<p />} variant="error" role="alert">
      <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      {words}
    </Text>
  );
}
