import type { VaultScope, VaultValue } from "@t3tools/client-runtime/data";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { Text } from "~/components/ui/text";
import { VaultPanelBody, type VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { VaultManagedRow } from "~/components/zerops/vault/VaultRow";
import { vaultName } from "~/components/zerops/vault/vault.logic";
import { showOf, usedByWords } from "~/components/zerops/vault/vaultGroups.logic";
import { useIsMobile } from "~/hooks/useMediaQuery";

import { valuesPanel, valuesPresses, type ValuesPanel, type ValuesPanelKind } from "./values.logic";

export function ValuesDoor({
  name,
  title = name,
  line,
  rowTrigger = false,
  verb = "edit",
  children,
}: {
  readonly name: string;
  readonly title?: ReactNode;
  readonly line?: ReactNode;
  readonly rowTrigger?: boolean;
  readonly verb?: ValuesPanelKind;
  readonly children: ReactNode;
}) {
  const action = verb === "pending" ? undefined : verb === "edit" ? "Open values" : "View values";
  const row = { holdLine: rowTrigger, line, lineWraps: !rowTrigger, size: "sm", title } as const;
  if (action === undefined) return <Row {...row} />;
  const label = `${action} for ${name}`;
  return (
    <ValuesSheet
      name={name}
      verb={verb}
      trigger={
        rowTrigger ? (
          <SheetTrigger
            render={
              <Row
                {...row}
                aria-label={label}
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                pressable
                render={<button type="button" />}
              />
            }
          />
        ) : (
          <Row
            {...row}
            control={
              <SheetTrigger render={<Button aria-label={label} size="sm" variant="secondary" />}>
                {action}
              </SheetTrigger>
            }
            controlStays
          />
        )
      }
    >
      {children}
    </ValuesSheet>
  );
}

export function ValuesSheet({
  name,
  verb,
  trigger,
  children,
}: {
  readonly name: string;
  readonly verb: ValuesPanelKind;
  readonly trigger: ReactNode;
  readonly children: ReactNode;
}) {
  const phone = useIsMobile();
  return (
    <Sheet>
      {trigger}
      <SheetPopup
        className="max-w-xl max-md:h-[75dvh] max-md:max-w-none"
        side={phone ? "bottom" : "right"}
      >
        <SheetHeader className="shrink-0">
          <SheetTitle className="me-8">{name} · values</SheetTitle>
          <SheetDescription>
            {verb === "edit"
              ? "Changes can restart the services that use these values."
              : "Values used in this place."}
          </SheetDescription>
        </SheetHeader>
        {children}
      </SheetPopup>
    </Sheet>
  );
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
    <SheetPanel>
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
          <Card variant="flat">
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
    </SheetPanel>
  );
}

function ValueSummary({
  mateName,
  scope,
  value,
}: {
  readonly mateName: string | null;
  readonly scope: VaultScope;
  readonly value: VaultValue;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {(value.readers.length > 0 || scope.kind === "mate") && (
        <Text truncate variant="meta">
          {usedByWords(value, scope, mateName)}
        </Text>
      )}
      {showOf(value).kind === "unset" ? (
        <Text className="shrink-0" variant="meta">
          Not set
        </Text>
      ) : (
        <Text aria-label="Masked" className="shrink-0" variant="meta">
          ••••
        </Text>
      )}
    </span>
  );
}
