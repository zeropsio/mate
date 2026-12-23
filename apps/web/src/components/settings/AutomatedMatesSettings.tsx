/**
 * What automated Mates run on and take tasks from. Settings › Automation's model key — the
 * organization's API key, set, replaced or removed there, never shown back — and, per application
 * (its project's page shows it), the GitHub repository and label its automated Mates take issues
 * from, with what HQ answered as it was set: the webhook it made, or the URL and secret to paste,
 * the secret shown this once.
 */
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import type { OrgAiKeysRead } from "@t3tools/client-runtime/data";
import type { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { useId, useState } from "react";

import { KeyRoundIcon } from "lucide-react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Spinner } from "../ui/spinner";
import { aiKeyLine } from "./automatedMatesSettings.logic";
import { settingDay } from "./automationParts";
import { type NameOf, NOBODY_NAMED } from "./automationSettings.logic";
import { IntegrationAction, IntegrationRow } from "./IntegrationRow";
import { searchableSetting } from "./settingsSearch";
import { AppIntakeView } from "../zerops/projectAutomation/sourceForms";
import { Text } from "~/components/ui/text";

// A project's GitHub issues form lives on its page (`projectAutomation/sourceForms`); importable from here.
export { AppIntakeView };

/**
 * What a person who cannot set the key needs: who sets it, and that it is not theirs alone. HQ hands
 * the key to every Mate of the organization that asks (mate-hq spec/automation.md, POST /api/mate/ai-key).
 */
export const MODEL_KEY_REACH =
  "The Owner or an Admin sets this key. Every Mate in the organization can use it.";

/** The model key's row for a member who is not the organization's Owner or an Admin. */
export function MemberModelKeyRow() {
  return (
    <IntegrationRow
      line={MODEL_KEY_REACH}
      mark={<KeyRoundIcon />}
      name="Key"
      open={false}
      state={{ kind: "none" }}
      surface="settings-org-ai-key"
    />
  );
}

/** The organization's key for one provider: its row, from what is read. */
export function OrganizationKeyView({
  provider,
  read,
  onSet,
  onRemove,
  onAgain,
  nameOf = NOBODY_NAMED,
}: {
  readonly provider: (typeof OPENCODE_KEY_PROVIDERS)[number];
  readonly read: OrgAiKeysRead;
  readonly onSet: (provider: string, value: string) => void;
  readonly onRemove: (provider: string) => void;
  readonly onAgain: () => void;
  /** A member's name by Zerops user id, as the organization's member list names them. */
  readonly nameOf?: NameOf;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const keyId = useId();
  const view =
    read.keys.state === "known"
      ? read.keys.keys.find((key) => key.provider === provider.id)
      : undefined;
  const known = read.keys.state === "known";
  const set = view?.set === true;
  const working = read.action.kind === "working";
  const problem =
    read.action.kind === "failed" || read.action.kind === "unresolved" ? read.action.words : null;
  // One line, whatever lands: a refusal, a write under way, or where the key stands.
  const line =
    problem !== null ? (
      <Text role="alert" variant="error">
        {problem}
      </Text>
    ) : read.keys.state === "failed" ? (
      couldntRead(`the organization's ${provider.name} key`, read.keys.words)
    ) : read.keys.state === "withheld" ? (
      MODEL_KEY_REACH
    ) : set ? (
      `${provider.name} · ${aiKeyLine(view, settingDay, nameOf)}`
    ) : (
      `Your ${provider.name} key pays for the open models automated Mates run.`
    );
  const close = () => {
    setEditing(false);
    setValue("");
  };
  return (
    <IntegrationRow
      action={
        read.keys.state === "failed" ? (
          <Button onClick={onAgain} size="sm" variant="secondary">
            Try again
          </Button>
        ) : known ? (
          <>
            {working ? (
              <span className="flex" role="status">
                <Spinner size="md" tone="muted" />
                <span className="sr-only">
                  {read.action.kind === "working" && read.action.verb === "remove"
                    ? "Removing…"
                    : "Saving…"}
                </span>
              </span>
            ) : null}
            <IntegrationAction
              disabled={working}
              onToggle={() => {
                if (editing) close();
                else setEditing(true);
              }}
              open={editing}
            >
              {set ? "Replace" : "Add key"}
            </IntegrationAction>
          </>
        ) : undefined
      }
      id={searchableSetting("automation-model-key").id}
      line={line}
      mark={<KeyRoundIcon />}
      name="Key"
      open={editing && known}
      state={
        known || read.keys.state === "failed" || read.keys.state === "withheld"
          ? { kind: "none" }
          : { kind: "checking" }
      }
      surface="settings-org-ai-key"
    >
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const typed = value.trim();
          if (typed.length === 0) return;
          close();
          onSet(provider.id, typed);
        }}
      >
        <Label htmlFor={keyId}>{provider.name} API key</Label>
        <Input
          aria-describedby={`${keyId}-hint`}
          autoComplete="off"
          autoFocus
          id={keyId}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          size="sm"
          spellCheck={false}
          type="password"
          value={value}
        />
        {/* HQ hands the key to every Mate that asks: one made for Mate alone, its limit at the provider. */}
        <Text render={<p />} variant="note" id={`${keyId}-hint`}>
          Every Mate in the organization can use this key: make one only for Mate and set its
          spending limit at {provider.name}.
        </Text>
        <div className="flex items-center gap-2">
          <Button disabled={value.trim().length === 0} size="sm" type="submit">
            Save key
          </Button>
          {set ? (
            <span className="ms-auto text-caption">
              <Button
                size="sm"
                variant="destructive-ghost"
                onClick={() => {
                  close();
                  onRemove(provider.id);
                }}
              >
                Remove key
              </Button>
            </span>
          ) : null}
        </div>
      </form>
    </IntegrationRow>
  );
}
