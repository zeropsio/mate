/**
 * "Use Mate in another app": a grid of the apps people connect; a press turns the same window to
 * that app's steps, the other side's presses named as it names them and the address or command
 * with its Copy, and back returns to the grid. Under the steps a quiet line waits for the app, and
 * turns into it by itself once HQ's navigation lists an app connected since the window opened.
 * On a phone the window is the kit's sheet.
 */
import { ArrowLeftIcon, BlocksIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { type ConnectedApp, mcpAddress, useHqAssistants } from "~/zerops/assistants";

import { ConnectStep, FlowSurface } from "../settings/ConnectFlow";
import { OutLink } from "../settings/automationParts";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { CopyLine } from "../ui/copy-line";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { assistantNamed } from "../zerops/connectAssistant.logic";
import { AssistantMark } from "./AssistantMark";
import {
  CONNECT_APPS,
  type ConnectApp,
  type ConnectAppId,
  type ConnectStepPart,
  useConnectAppWindow,
} from "./connectApps";

const TITLE = "Use Mate in another app";

/** The window as the app opens it, from ⌘K or Settings. */
export function ConnectAppWindow() {
  const shown = useConnectAppWindow((state) => state.shown);
  const pick = useConnectAppWindow((state) => state.pick);
  const close = useConnectAppWindow((state) => state.close);
  const assistants = useHqAssistants();
  // The apps connected before it opened: one that comes while it is open is the one awaited.
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  if (shown === false && before !== null) setBefore(null);
  if (shown !== false && before === null && assistants !== null)
    setBefore(new Set(assistants.mine.map(({ id }) => id)));
  const connected =
    before === null ? null : (assistants?.mine.find(({ id }) => !before.has(id)) ?? null);
  return (
    <ConnectAppWindowView
      address={mcpAddress()}
      connected={connected}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onPick={pick}
      shown={shown}
    />
  );
}

export function ConnectAppWindowView({
  shown,
  address,
  connected,
  onPick,
  onOpenChange,
}: {
  /** Closed (`false`), the grid (`null`), or one app's steps. */
  readonly shown: ConnectAppId | null | false;
  readonly address: string;
  /** An app connected since the window opened. */
  readonly connected: Pick<ConnectedApp, "name" | "returnHost"> | null;
  readonly onPick: (app: ConnectAppId | null) => void;
  readonly onOpenChange: (open: boolean) => void;
}) {
  // What it showed stays drawn while it closes.
  const [drawn, setDrawn] = useState(shown === false ? null : shown);
  if (shown !== false && shown !== drawn) setDrawn(shown);
  const app = drawn === null ? null : CONNECT_APPS.find(({ id }) => id === drawn);
  return (
    <Dialog onOpenChange={onOpenChange} open={shown !== false}>
      <DialogPopup act={app?.id ?? "grid"}>
        <DialogHeader>
          {app === undefined || app === null ? (
            <DialogTitle>{TITLE}</DialogTitle>
          ) : (
            <span className="flex items-center gap-2">
              <Button
                aria-label="Back to the apps"
                onClick={() => onPick(null)}
                size="icon-sm"
                variant="ghost"
              >
                <ArrowLeftIcon />
              </Button>
              <DialogTitle>{app.name}</DialogTitle>
            </span>
          )}
        </DialogHeader>
        <DialogPanel>
          {app === undefined || app === null ? (
            <AppGrid onPick={onPick} />
          ) : (
            <AppSteps address={address} app={app} connected={connected} />
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function AppMark({ app }: { readonly app: ConnectApp }) {
  return app.id === "other" ? (
    <LogoTile size="lg">
      <BlocksIcon />
    </LogoTile>
  ) : (
    <AssistantMark name={app.name} size="lg" />
  );
}

function AppGrid({ onPick }: { readonly onPick: (app: ConnectAppId) => void }) {
  return (
    <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0 max-sm:grid-cols-2">
      {CONNECT_APPS.map((app) => (
        <li className="grid" key={app.id}>
          <Card onClick={() => onPick(app.id)} pressable size="sm">
            <span className="flex flex-col items-center gap-2 py-1">
              <AppMark app={app} />
              <Text render={<span />} variant="heading">
                {app.name}
              </Text>
            </span>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** A part's words, which are also its key: no step names one thing twice. */
const partWords = (part: ConnectStepPart): string =>
  typeof part === "string"
    ? part
    : "press" in part
      ? `“${part.press}”`
      : "open" in part
        ? part.open
        : "";

/** A step's words: the other side's presses as it names them, a page to open beside Mate. */
function stepTitle(parts: ReadonlyArray<ConnectStepPart>) {
  const words = parts.filter((part) => partWords(part) !== "");
  return words.map((part, index) => (
    <Fragment key={partWords(part)}>
      {index === 0 ? null : " "}
      {typeof part === "object" && "open" in part ? (
        <OutLink href={`https://${part.open}`}>{part.open}</OutLink>
      ) : (
        partWords(part)
      )}
    </Fragment>
  ));
}

function AppSteps({
  app,
  address,
  connected,
}: {
  readonly app: ConnectApp;
  readonly address: string;
  readonly connected: Pick<ConnectedApp, "name" | "returnHost"> | null;
}) {
  const named = connected === null ? null : assistantNamed(connected);
  return (
    <div className="flex flex-col gap-4">
      <FlowSurface>
        <ol className="m-0 grid list-none gap-5 p-0">
          {app.steps.map((parts, index) => {
            const copy = parts.find(
              (part): part is Extract<ConnectStepPart, { readonly copy: unknown }> =>
                typeof part === "object" && "copy" in part,
            );
            const value =
              copy === undefined
                ? null
                : copy.copy === "address"
                  ? address
                  : copy.copy.command(address);
            return (
              <ConnectStep
                key={parts.map(partWords).join(" ")}
                n={index + 1}
                title={stepTitle(parts)}
              >
                {value === null ? null : (
                  <CopyLine
                    label={copy?.copy === "address" ? "the address" : "the command"}
                    value={value}
                    wrap={copy?.copy !== "address"}
                  />
                )}
              </ConnectStep>
            );
          })}
        </ol>
      </FlowSurface>
      {named === null ? (
        <Row
          lead={<Spinner size="md" tone="muted" />}
          role="status"
          size="sm"
          title={
            <Text render={<span />} variant="remark">
              Waiting for {app.id === "other" ? "the app" : app.name} to connect…
            </Text>
          }
        />
      ) : (
        <Row
          lead={<AssistantMark backed={named.backed} name={named.lead} size="sm" />}
          meta={named.line}
          role="status"
          size="sm"
          title={`${named.lead} is connected`}
        />
      )}
    </div>
  );
}
