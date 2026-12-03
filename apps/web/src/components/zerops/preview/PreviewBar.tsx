import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ChevronLeftIcon, RotateCwIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { MateMark } from "~/components/MateMark";
import { Button } from "~/components/ui/button";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";

import { ChangeWorkBar } from "../work/WorkBar";
import { PlaceSwitcher } from "./PlaceSwitcher";
import { PreviewAddressTools, type PreviewLocation } from "./PreviewFoot";
import { previewAddressDetails } from "./preview.logic";

interface PreviewBack {
  readonly label: string;
  readonly go: () => void;
  readonly number?: number;
}

export type PreviewWorkBar = Omit<
  ComponentProps<typeof ChangeWorkBar>,
  "edge" | "leading" | "tools"
>;

type PreviewBarMode =
  | {
      readonly size: "panel";
      readonly back: PreviewBack;
      readonly fullPage: PreviewLocation;
      readonly version?: string | undefined;
    }
  | ({
      readonly size: "full";
      readonly back?: PreviewBack | undefined;
      readonly work?:
        | {
            readonly title: string;
            readonly number: number;
            readonly bar?: PreviewWorkBar | undefined;
          }
        | undefined;
    } & Omit<ComponentProps<typeof PlaceSwitcher>, "currentHost">);

export function PreviewBar(
  props: PreviewBarMode & {
    readonly address: AppAddress | undefined;
    readonly onReload: () => void;
    readonly onStopRunning?: (() => void) | undefined;
    readonly stopping?: boolean | undefined;
  },
) {
  const { address, back, onReload } = props;
  const work = props.size === "full" ? props.work : undefined;
  const backLabel = back?.number === undefined ? back?.label : `${back.label} #${back.number}`;
  const backControl =
    back === undefined ? (
      <MateMark className="size-4 shrink-0" />
    ) : (
      <Button
        aria-label={backLabel === "Back" ? "Back" : `Back to ${backLabel}`}
        className="min-w-0 shrink"
        onClick={back.go}
        size="sm"
        title={backLabel}
        variant="ghost-muted"
      >
        <ChevronLeftIcon aria-hidden="true" />
        <span className="truncate">{back.label}</span>
        {back.number === undefined ? null : <span className="shrink-0">#{back.number}</span>}
      </Button>
    );
  const leading = (
    <>
      {backControl}
      {props.size === "full" ? (
        <PlaceSwitcher
          addresses={props.addresses}
          currentHost={address?.host}
          mateOf={props.mateOf}
          onPlace={props.onPlace}
        />
      ) : null}
      {work === undefined ? null : (
        <div className="flex min-w-0 items-center gap-1">
          <Text title={work.title} truncate variant="label">
            {work.title}
          </Text>
          <Text className="shrink-0" variant="meta">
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
      <PreviewAddressTools
        address={address}
        fullPage={props.size === "panel" ? props.fullPage : undefined}
      />
    </>
  );

  if (work?.bar !== undefined) {
    return <ChangeWorkBar {...work.bar} edge="bottom" leading={leading} tools={tools} />;
  }

  if (props.size === "panel") {
    return (
      <div className="flex min-w-0 shrink-0 items-center gap-1 border-b border-border px-1 py-1">
        {leading}
        {props.version ? (
          <Text className="min-w-0 flex-1" title={props.version} truncate variant="meta">
            {props.version}
          </Text>
        ) : null}
        {tools}
      </div>
    );
  }

  return (
    <PanelBar>
      {leading}
      <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
        {address !== undefined && work === undefined ? <PlaceDetails address={address} /> : null}
      </div>
      {tools}
    </PanelBar>
  );
}

function PlaceDetails({ address }: { readonly address: AppAddress }) {
  const { title, detail } = previewAddressDetails(address);
  return (
    <>
      {title === undefined ? null : (
        <Text title={title} truncate variant="label">
          {title}
        </Text>
      )}
      {detail === "" ? null : (
        <Text title={detail} truncate variant="meta">
          · {detail}
        </Text>
      )}
    </>
  );
}
