import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ChevronLeftIcon, RotateCwIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";

import { ChangeWorkBar, WorkBarMenu } from "../work/WorkBar";
import { PlaceSwitcher } from "./PlaceSwitcher";
import { PreviewAddressMenuItems, PreviewAddressTools, type PreviewLocation } from "./PreviewFoot";
import { previewAddressDetails } from "./preview.logic";
import { WidthControl } from "./WidthControl";

interface PreviewBack {
  readonly label: string;
  readonly go: () => void;
  readonly number?: number;
}

export type PreviewWorkBar = Omit<
  ComponentProps<typeof ChangeWorkBar>,
  "edge" | "leading" | "tools" | "layout" | "overflowItems"
>;

type PreviewBarMode =
  | {
      readonly size: "panel";
      readonly fullPage: PreviewLocation | undefined;
      readonly version?: string | ReactElement | undefined;
    }
  | ({
      readonly size: "full";
      readonly width: ComponentProps<typeof WidthControl>;
      readonly work?:
        | {
            readonly title: string;
            readonly number: number;
            readonly bar?: PreviewWorkBar | undefined;
          }
        | undefined;
    } & Omit<ComponentProps<typeof PlaceSwitcher>, "currentHost" | "narrow" | "work">);

export function PreviewBar(
  props: PreviewBarMode & {
    readonly address: AppAddress | undefined;
    readonly back: PreviewBack;
    readonly children: ReactNode;
    readonly narrow: boolean;
    readonly onReload: () => void;
    readonly onStopRunning?: (() => void) | undefined;
    readonly stopping?: boolean | undefined;
  },
) {
  const { address, back, children, narrow, onReload } = props;
  const work = props.size === "full" ? props.work : undefined;
  const copyLink = () => window.location.href;
  const backLabel = back.number === undefined ? back.label : `${back.label} #${back.number}`;
  const leading = (
    <>
      <Button
        aria-label={backLabel === "Back" ? "Back" : `Back to ${backLabel}`}
        className="min-w-0 shrink"
        onClick={back.go}
        size={narrow ? "icon-sm" : "sm"}
        title={backLabel}
        variant="ghost-muted"
      >
        <ChevronLeftIcon aria-hidden="true" />
        {narrow ? null : <span className="truncate">{back.label}</span>}
        {narrow || back.number === undefined ? null : (
          <span className="shrink-0">#{back.number}</span>
        )}
      </Button>
      {props.size === "full" ? (
        <PlaceSwitcher
          addresses={props.addresses}
          currentHost={address?.host}
          mateOf={props.mateOf}
          narrow={narrow}
          onPlace={props.onPlace}
          work={work?.bar}
        />
      ) : null}
      {work === undefined ? null : (
        <div className="flex min-w-0 items-center gap-1">
          {narrow ? null : (
            <Text title={work.title} truncate variant="label">
              {work.title}
            </Text>
          )}
          <Text className="shrink-0" title={narrow ? work.title : undefined} variant="meta">
            #{work.number}
          </Text>
        </div>
      )}
    </>
  );
  const tools = (
    <>
      {props.onStopRunning === undefined ? null : (
        <Button
          disabled={props.stopping}
          onClick={props.onStopRunning}
          size="sm"
          variant="secondary"
        >
          Stop
        </Button>
      )}
      {props.size === "full" && !narrow ? <WidthControl {...props.width} /> : null}
      <Button
        aria-label="Reload"
        className="ms-auto"
        disabled={address === undefined}
        onClick={onReload}
        size="icon-sm"
        title="Reload"
        variant="ghost-muted"
      >
        <RotateCwIcon aria-hidden="true" />
      </Button>
      {narrow ? null : (
        <PreviewAddressTools
          address={address}
          copyLink={props.size === "full" ? copyLink : undefined}
          fullPage={props.size === "panel" ? props.fullPage : undefined}
          newTabTitle={
            props.size === "panel"
              ? "Browsers block most cookies here, so sign-ins and carts need a new tab."
              : undefined
          }
        />
      )}
    </>
  );
  const overflowItems = narrow ? (
    <PreviewAddressMenuItems address={address} copyLink={copyLink} />
  ) : undefined;

  if (work?.bar !== undefined) {
    return (
      <ChangeWorkBar
        {...work.bar}
        edge="bottom"
        layout={{ body: children, actions: narrow ? "foot" : "head" }}
        leading={leading}
        overflowItems={overflowItems}
        tools={tools}
      />
    );
  }

  if (props.size === "panel") {
    const { version } = props;
    return (
      <>
        <div className="flex min-w-0 shrink-0 items-center gap-1 border-b border-border px-1 py-1">
          {leading}
          {typeof version === "string" && version !== "" ? (
            <Text className="min-w-0 flex-1" title={version} truncate variant="meta">
              {version}
            </Text>
          ) : (
            version
          )}
          {tools}
        </div>
        {children}
      </>
    );
  }

  return (
    <>
      <PanelBar>
        {leading}
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          {address !== undefined && work === undefined ? (
            <PlaceDetails address={address} narrow={narrow} />
          ) : null}
        </div>
        {tools}
        {overflowItems === undefined ? null : <WorkBarMenu>{overflowItems}</WorkBarMenu>}
      </PanelBar>
      {children}
    </>
  );
}

function PlaceDetails({
  address,
  narrow,
}: {
  readonly address: AppAddress;
  readonly narrow: boolean;
}) {
  const { title, detail } = previewAddressDetails(address);
  return (
    <>
      {title === undefined ? null : (
        <Text title={title} truncate variant="label">
          {title}
        </Text>
      )}
      {narrow || detail === "" ? null : (
        <Text title={detail} truncate variant="meta">
          · {detail}
        </Text>
      )}
    </>
  );
}
