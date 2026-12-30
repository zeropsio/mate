import type { VaultScope, VaultValue } from "@t3tools/client-runtime/data";
import { oneOrMany } from "@t3tools/shared/listWords";
import { DatabaseIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { PanelSearch } from "~/components/sidePanel/PanelPageParts";
import { VaultPanelBody, type VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { VaultManagedRow } from "~/components/zerops/vault/VaultRow";
import { vaultName } from "~/components/zerops/vault/vault.logic";
import { showOf, usedByWords } from "~/components/zerops/vault/vaultGroups.logic";

import { PageRow, PageRows, RowUnfolds } from "../pageRows";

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

/** Whom a group of values reaches, as its heading says it. */
/**
 * The values read only, by whom they reach: what every app reads, each app's own and the Mate's,
 * each under a heading that says so; then what the services Zerops runs set, a row each that
 * unfolds to its values. Over them a field that finds a value by its name or key.
 */
function ValuesReadOnly({ values }: { readonly values: Extract<ValuesPanel, { kind: "read" }> }) {
  const { view, who, onRetry, offerOf, onReveal } = values.panel;
  const mateName = who.kind === "mate" ? who.name : null;
  const [query, setQuery] = useState("");
  const found = query.trim().toLowerCase();
  const scopes = view.scopes
    .map((scope) => ({
      ...scope,
      values:
        found === ""
          ? scope.values
          : scope.values.filter((value) => value.key.toLowerCase().includes(found)),
    }))
    .filter((scope) => scope.values.length > 0);
  const own = scopes.filter((scope) => scope.kind !== "managed");
  const managed = scopes.filter((scope) => scope.kind === "managed");
  const any = view.scopes.some((scope) => scope.values.length > 0);
  type Group = (typeof view.scopes)[number];
  // Whom a group of values reaches, as its heading says it.
  const heading = (scope: Group) => {
    if (scope.kind === "shared") return "Every app reads these";
    const who =
      scope.kind === "mate"
        ? (mateName ?? "this Mate")
        : (scope.hostname ?? vaultName(scope, mateName));
    return `Only ${who} reads ${oneOrMany(scope.values.length, "this", "these")}`;
  };
  const row = (scope: Group, value: Group["values"][number]) => (
    <VaultManagedRow
      key={value.id}
      onReveal={valuesPresses(offerOf, value).reveal ? onReveal : undefined}
      scope={scope}
      summary={<ValueSummary mateName={mateName} scope={scope} value={value} />}
      value={value}
    />
  );
  return (
    <>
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
      {any ? (
        <div className="-mb-4 flex min-w-0">
          <PanelSearch
            label="Find a value"
            onValue={setQuery}
            placeholder="Find a value"
            value={query}
          />
        </div>
      ) : null}
      {own.map((scope) => (
        <Section key={scope.id} title={heading(scope)}>
          <PageRows>{scope.values.map((value) => row(scope, value))}</PageRows>
        </Section>
      ))}
      {managed.length === 0 ? null : (
        <Section title="Set by your services">
          <PageRows>
            {managed.map((scope) => (
              <ManagedValues
                count={scope.values.length}
                key={scope.id}
                name={scope.hostname ?? ""}
                rows={scope.values.map((value) => row(scope, value))}
              />
            ))}
          </PageRows>
        </Section>
      )}
      {any || view.status === "failed" ? null : view.complete ? (
        <EmptyState size="row">No values yet.</EmptyState>
      ) : (
        <Loading label="Reading values" shape="rows" />
      )}
    </>
  );
}

/** What one service Zerops runs sets: its name and how many, unfolding to each. */
function ManagedValues({
  name,
  count,
  rows,
}: {
  readonly name: string;
  readonly count: number;
  readonly rows: ReadonlyArray<ReactNode>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageRow
        badges={<Badge count>{count}</Badge>}
        end={
          <span className={open ? "flex rotate-180" : "flex"}>
            <RowUnfolds />
          </span>
        }
        lead={
          <LogoTile>
            <DatabaseIcon />
          </LogoTile>
        }
        onPress={() => setOpen(!open)}
        title={name}
      />
      {open ? rows : null}
    </>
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
