import type { VaultScope, VaultValue } from "@t3tools/client-runtime/data";

import { Text } from "~/components/ui/text";
import { VaultPanelBody, type VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { showOf, usedByWords } from "~/components/zerops/vault/vaultGroups.logic";

import { valuesPanel } from "./values.logic";

/**
 * A vault page's body, for whoever edits it and whoever only reads it: the vault's own page look
 * (`VaultPanelBody` with `look="page"`), its rows keeping values masked as they are listed.
 */
export function ValuesVault(props: VaultPanelBodyProps) {
  const values = valuesPanel(props);
  const mateName = props.who.kind === "mate" ? props.who.name : null;
  return (
    <VaultPanelBody
      {...values.panel}
      look="page"
      renderValueSummary={(scope, value) => (
        <ValueSummary mateName={mateName} scope={scope} value={value} />
      )}
    />
  );
}

const EMPTY_WORDS = { unset: "Not set", leftEmpty: "Left empty", empty: "Empty" } as const;

function ValueSummary({
  mateName,
  scope,
  value,
}: {
  readonly mateName: string | null;
  readonly scope: VaultScope;
  readonly value: VaultValue;
}) {
  const show = showOf(value);
  return (
    <span className="flex min-w-0 items-center gap-2">
      {(value.readers.length > 0 || scope.kind === "mate") && (
        // Beside a name a phone has no room for it: the opened row says it whole. The read-only list,
        // whose rows do not open, is no container and keeps it.
        <Text className="@max-md:hidden" truncate variant="meta">
          {usedByWords(value, scope, mateName)}
        </Text>
      )}
      {show.kind === "unset" || show.kind === "leftEmpty" || show.kind === "empty" ? (
        <Text className="shrink-0" variant="meta">
          {EMPTY_WORDS[show.kind]}
        </Text>
      ) : (
        <Text aria-label="Masked" className="shrink-0" variant="meta">
          ••••
        </Text>
      )}
    </span>
  );
}
