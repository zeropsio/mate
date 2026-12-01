import { useLocation, useNavigate } from "@tanstack/react-router";
import { offered, type AppAddress, type VersionsFrom } from "@t3tools/client-runtime/zerops";
import { CheckIcon, CopyIcon, ExternalLinkIcon, RotateCwIcon } from "lucide-react";
import { useState } from "react";

import { MateMark } from "~/components/MateMark";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { PanelBar } from "~/components/ui/panel-bar";
import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { Text } from "~/components/ui/text";
import { useClaimWholeWindow } from "~/components/wholeWindow";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { previewAddressSearch, previewWindowLocation } from "~/zerops/previewWindowLocation";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { previewWindowView } from "./previewWindow.logic";

const PLACE_COLOR = {
  production: "var(--color-status-ok)",
  stage: "var(--color-status-busy)",
  preview: "var(--zerops-mate-tint-violet)",
  draft: "var(--color-status-attention)",
} as const;

const addressOfRoute = ({ search }: { readonly search: Record<string, unknown> }) =>
  previewAddressSearch(search).at;

export function PreviewWindowPage({
  groupId,
  groupName,
  addresses,
  read,
  from,
}: {
  readonly groupId: string;
  readonly groupName: string | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
}) {
  useClaimWholeWindow();
  const at = useLocation({ select: addressOfRoute });
  const navigate = useNavigate({ from: "/view/$groupId" });
  const view = previewWindowView(addresses, at, read, from);
  const selected = view.kind === "target" ? view.target : undefined;
  const selectedLine = selected?.line.join(" · ");
  const [revision, setRevision] = useState(0);
  const frame = selected === undefined ? undefined : previewFrameNavigation(selected, revision);
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "link" });
  const tabs = addresses.filter(offered).map((address) => {
    const color =
      address.kind === "running"
        ? PLACE_COLOR.preview
        : address.place === undefined
          ? "var(--color-muted-foreground)"
          : PLACE_COLOR[address.place];
    return {
      id: address.key,
      label: address.tab,
      place: address.place,
      detail: address.line.join(" · "),
      icon: <Dot size="sm" tone="current" style={{ color }} />,
      color,
    };
  });
  const select = (host: string) => {
    void navigate({
      ...previewWindowLocation(groupId, host),
      search: (previous) => ({ ...previous, at: host }),
      replace: true,
    });
  };
  return (
    <main
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      aria-label="Preview window"
    >
      <PanelBar data-preview-window-bar="">
        <div className="flex shrink-0 items-baseline gap-2">
          <MateMark className="size-4 shrink-0" />
          {groupName === undefined ? null : (
            <Text className="hidden max-w-40 sm:block" title={groupName} truncate variant="label">
              {groupName}
            </Text>
          )}
        </div>
        {tabs.length === 0 ? (
          <div className="flex-1" />
        ) : (
          <TabStrip items={tabs} activeId={selected?.host ?? null} onSelect={select}>
            {tabs.map(({ id, label, icon, color, place, detail }) => {
              const active = selected?.host === id;
              return (
                <Tab
                  key={id}
                  tabId={id}
                  active={active}
                  size="sm"
                  data-preview-place={place}
                  underline={color}
                >
                  <TabPress
                    aria-current={active ? "true" : undefined}
                    aria-label={label}
                    onClick={() => select(id)}
                    title={detail}
                  >
                    {icon}
                    <TabLabel>{label}</TabLabel>
                  </TabPress>
                </Tab>
              );
            })}
          </TabStrip>
        )}
        {selected === undefined ? null : (
          <>
            <Text
              className="min-w-0 max-w-1/3"
              data-preview-version=""
              truncate
              variant="note"
              title={selectedLine}
            >
              {selectedLine}
            </Text>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Reload preview"
              title="Reload preview"
              onClick={() => setRevision((value) => value + 1)}
            >
              <RotateCwIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={isCopied ? "Link copied" : "Copy link"}
              title="Copy link"
              onClick={() => copyToClipboard(selected.url, undefined)}
            >
              {isCopied ? <CheckIcon /> : <CopyIcon />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0"
              title="Open the application in its own tab for sign-ins and carts."
              render={<a href={selected.url} target="_blank" rel="noreferrer" />}
            >
              <ExternalLinkIcon />
              Open without the bar
            </Button>
          </>
        )}
      </PanelBar>
      {frame !== undefined ? (
        <iframe
          key={frame.key}
          title={selectedLine}
          src={frame.src}
          className="min-h-0 w-full flex-1 border-0"
          sandbox={`${previewFrameSandbox(frame.src)} allow-modals allow-storage-access-by-user-activation`}
          referrerPolicy="no-referrer"
        />
      ) : (
        <EmptyState size="page" role="status" data-preview-window-state={view.kind}>
          {view.kind === "reading"
            ? "Reading the application's addresses…"
            : view.kind === "closed-address"
              ? view.message
              : view.kind === "unknown-host"
                ? `This address isn't listed for ${groupName ?? "this application"}.`
                : view.kind === "unavailable"
                  ? "This application isn't available."
                  : `Nothing of ${groupName ?? "this application"} runs at an address yet.`}
        </EmptyState>
      )}
    </main>
  );
}
