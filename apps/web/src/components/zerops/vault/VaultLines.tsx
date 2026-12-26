/**
 * What needs the person, first on the Vault page: one row per thing, its fact as its name and
 * what to do as its line, with at most one press. Values its apps don't run yet (beside a Mate,
 * the Mate restarts them with the next message; without one, a restart per app, confirmed first);
 * values not set, opened where they take a paste; secrets anyone with access can read, hidden in
 * one press.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  isUnderway,
  vaultWrittenAt,
  type Underway,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { EyeOffIcon, KeyRoundIcon, RotateCwIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { PanelGroup, PanelRowEnd, PanelRows } from "../../sidePanel/PanelPageParts";
import { Button } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { LogoTile } from "../../ui/logo-tile";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { notRestartedWords } from "./readerRestarts";
import { RESTART_CONFIRM, type notLiveLine } from "./vault.logic";
import { unsetTitle, type VaultEntry, type vaultNeeds } from "./vaultGroups.logic";
import { VAULT_UNDER_NAME } from "./VaultRow";

interface VaultLinesProps {
  readonly actor: "mate" | "environment";
  readonly notLive: ReturnType<typeof notLiveLine>;
  readonly needs: ReturnType<typeof vaultNeeds>;
  readonly restarts: Readonly<Record<string, Underway>>;
  readonly busy: (entry: VaultEntry) => boolean;
  readonly onOpenNotLive: () => void;
  readonly onOpenUnset: (entry: VaultEntry) => void;
  readonly onRestart: (serviceId: string) => void;
  readonly onWrite: (entry: VaultEntry, change: VaultWrite) => Promise<boolean>;
}

export function VaultLines(props: VaultLinesProps) {
  const { notLive } = props;
  const { unset, readable } = props.needs;
  const [hiding, setHiding] = useState(false);
  if (notLive === null && unset.length === 0 && readable.length === 0) return null;

  const hideAll = async () => {
    setHiding(true);
    for (const entry of readable) {
      await props.onWrite(entry, {
        kind: "update",
        id: entry.value.id,
        key: entry.value.key,
        value: entry.value.value ?? "",
        sensitive: true,
        from: vaultWrittenAt(entry.value),
      });
    }
    setHiding(false);
  };

  return (
    <PanelGroup data-vault-lines="" title="Needs you">
      <PanelRows>
        {notLive === null ? null : (
          <div data-vault-notlive="">
            <Row
              control={<PanelRowEnd does="none" />}
              controlStays
              data-vault-notlive-item={`restart:${notLive.restarts[0]?.serviceId ?? ""}`}
              lead={
                <LogoTile>
                  <RotateCwIcon className="text-warning-foreground" />
                </LogoTile>
              }
              line={notLive.fix}
              lineWraps
              onClick={props.onOpenNotLive}
              pressable
              render={<button type="button" />}
              title={notLive.fact}
            />
            {props.actor === "environment" ? (
              <div className={cn("flex flex-col items-start gap-2 pb-3", VAULT_UNDER_NAME)}>
                {notLive.restarts.map((item) => (
                  <RestartLine
                    hostname={item.hostname}
                    key={item.serviceId}
                    onRestart={() => props.onRestart(item.serviceId)}
                    restart={props.restarts[item.serviceId]}
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}
        {unset.length === 0 ? null : (
          <Row
            control={<PanelRowEnd does="none" />}
            controlStays
            data-vault-needs="unset"
            lead={
              <LogoTile>
                <KeyRoundIcon className="text-warning-foreground" />
              </LogoTile>
            }
            line={`Paste ${oneOrMany(unset.length, "it in its row", "them in their rows")}`}
            onClick={() => {
              const first = unset[0];
              if (first !== undefined) props.onOpenUnset(first);
            }}
            pressable
            render={<button type="button" />}
            title={unsetTitle(unset)}
          />
        )}
        {readable.length === 0 ? null : (
          <Row
            control={
              <Button
                disabled={hiding || readable.some(props.busy)}
                onClick={() => void hideAll()}
                size="sm"
                variant="secondary"
              >
                {hiding ? <Spinner size="xs" /> : null}
                {oneOrMany(readable.length, "Hide it", "Hide them")}
              </Button>
            }
            data-vault-needs="readable"
            lead={
              <LogoTile>
                <EyeOffIcon />
              </LogoTile>
            }
            line={oneOrMany(
              readable.length,
              "Once hidden, your apps still get it",
              "Once hidden, your apps still get them",
            )}
            title={oneOrMany(
              readable.length,
              "1 secret can be read by anyone with access",
              `${readable.length} secrets can be read by anyone with access`,
            )}
          />
        )}
      </PanelRows>
    </PanelGroup>
  );
}

/** Without a Mate: a restart per app, said out loud before it happens. */
function RestartLine(props: {
  readonly hostname: string;
  readonly restart: Underway | undefined;
  readonly onRestart: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const restarting = isUnderway(props.restart);
  const failure = restarting ? undefined : props.restart?.failure;
  return (
    <div className="grid w-full gap-1.5" data-vault-restart={props.hostname}>
      <div>
        <Button
          disabled={restarting || asking}
          onClick={() => setAsking(true)}
          size="sm"
          variant="secondary"
        >
          {restarting ? <Spinner size="xs" /> : <RotateCwIcon />}
          {restarting ? `Restarting ${props.hostname}…` : `Restart ${props.hostname}`}
        </Button>
      </div>
      {failure === undefined ? null : (
        <Failure
          cause={notRestartedWords({ hostname: props.hostname, reason: failure })}
          size="line"
        />
      )}
      {asking && !restarting ? (
        <div
          aria-label={`Restart ${props.hostname}`}
          className="flex flex-wrap items-center gap-2"
          role="alertdialog"
        >
          <Text className="grow" variant="remark">
            {RESTART_CONFIRM(props.hostname)}
          </Text>
          <Button
            onClick={() => {
              setAsking(false);
              props.onRestart();
            }}
            size="sm"
          >
            Restart
          </Button>
          <Button onClick={() => setAsking(false)} size="sm" variant="ghost">
            Cancel
          </Button>
        </div>
      ) : null}
    </div>
  );
}
