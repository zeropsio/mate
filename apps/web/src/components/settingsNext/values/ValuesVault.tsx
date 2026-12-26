import type { VaultScope, VaultValue } from "@t3tools/client-runtime/data";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { VaultPanelBody, type VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { VaultManagedRow } from "~/components/zerops/vault/VaultRow";
import { vaultName } from "~/components/zerops/vault/vault.logic";
import { showOf, usedByWords } from "~/components/zerops/vault/vaultGroups.logic";

import { valuesPanel, valuesPresses, type ValuesPanel, type ValuesPanelKind } from "./values.logic";

const EDIT_LINE = "Changes can restart the services that use these values.";

/**
 * What a Vault page says under its trail; while HQ is asked whether it edits, the line's room alone,
 * so neither line is drawn and taken back.
 */
export function valuesPageLine(verb: ValuesPanelKind): ReactNode {
  if (verb === "pending") return <span className="invisible">{EDIT_LINE}</span>;
  return verb === "edit" ? EDIT_LINE : "Values used in this place.";
}

/**
 * A Vault page's body: its values once HQ said whether this person edits them, a stand-in before.
 * Drawn read-only meanwhile, the page was replaced by its editor's shape a moment later.
 */
export function ValuesVaultBody({
  kind,
  children,
}: {
  readonly kind: ValuesPanelKind;
  readonly children: ReactNode;
}) {
  return kind === "pending" ? <Loading label="Reading values" shape="rows" /> : children;
}

export function ValuesVault(props: VaultPanelBodyProps) {
  const values = valuesPanel(props);
  const mateName = props.who.kind === "mate" ? props.who.name : null;
  if (values.kind === "edit") {
    return (
      <div className="min-h-0 flex-1">
        <VaultPanelBody
          {...values.panel}
          renderValueSummary={(scope, value) => (
            <ValueSummary mateName={mateName} scope={scope} value={value} />
          )}
        />
      </div>
    );
  }
  return <ValuesReadOnly values={values} />;
}

function ValuesReadOnly({ values }: { readonly values: Extract<ValuesPanel, { kind: "read" }> }) {
  const { view, who, onRetry, offerOf, onReveal } = values.panel;
  const mateName = who.kind === "mate" ? who.name : null;
  const scopes = view.scopes.filter((scope) => scope.values.length > 0);
  return (
    <div className="grid min-w-0 gap-4">
      {view.status === "failed" && (
        <Failure
          action={
            onRetry === undefined ? undefined : (
              <Button onClick={onRetry} size="sm" variant="secondary">
                Try again
              </Button>
            )
          }
          cause="Couldn't read the vault"
          role="alert"
          size="line"
        />
      )}
      {scopes.map((scope) => (
        <Section key={scope.id} level={3} size="panel" title={vaultName(scope, mateName)}>
          <Card size="rows" variant="flat">
            <List>
              {scope.values.map((value) => (
                <VaultManagedRow
                  key={value.id}
                  onReveal={valuesPresses(offerOf, value).reveal ? onReveal : undefined}
                  scope={scope}
                  summary={<ValueSummary mateName={mateName} scope={scope} value={value} />}
                  value={value}
                />
              ))}
            </List>
          </Card>
        </Section>
      ))}
      {scopes.length === 0 &&
        view.status !== "failed" &&
        (view.complete ? (
          <EmptyState size="row">No values yet.</EmptyState>
        ) : (
          <Loading label="Reading values" shape="rows" />
        ))}
    </div>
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
