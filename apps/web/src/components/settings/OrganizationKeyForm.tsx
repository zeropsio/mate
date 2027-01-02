/**
 * The organization's API key for one provider, typed once and never shown back: in its row
 * (`OrganizationKeyView`) and where automated Mates are added with no key yet.
 */
import type { OrgAiKeysRead } from "@t3tools/client-runtime/data";
import type { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { useId, useState, type ReactNode } from "react";

import { Text } from "~/components/ui/text";

import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { useOwnWrite } from "./useOwnWrite";

export function OrganizationKeyForm({
  provider,
  read,
  onSet,
  onSaved,
  className,
  children,
}: {
  readonly provider: (typeof OPENCODE_KEY_PROVIDERS)[number];
  readonly read: OrgAiKeysRead;
  readonly onSet: (provider: string, value: string) => void;
  /** HQ took it. */
  readonly onSaved?: (() => void) | undefined;
  readonly className: string;
  /** Its presses; `ready`: something is typed and nothing is under way. */
  readonly children: (ready: boolean) => ReactNode;
}) {
  const [value, setValue] = useState("");
  const keyId = useId();
  const own = useOwnWrite(read.action);
  const working = read.action.kind === "working";
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const typed = value.trim();
        if (typed.length === 0 || working) return;
        own.send(() => {
          setValue("");
          onSaved?.();
        });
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
        readOnly={working}
        size="sm"
        spellCheck={false}
        type="password"
        value={value}
      />
      {/* HQ hands the key to every Mate that asks: one made for Mate alone, its limit at the provider. */}
      <Text render={<p />} variant="note" id={`${keyId}-hint`}>
        Every Mate in the organization can use this key: make one only for Mate and set its spending
        limit at {provider.name}.
      </Text>
      {children(!working && value.trim().length > 0)}
    </form>
  );
}
