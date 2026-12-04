import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel, PersonaPanel } from "~/components/MateConfigurationPanels";
import { RightPanelPageEdgeContext } from "~/components/RightPanelPage";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import {
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { RIGHT_PANEL_KIND_META } from "~/rightPanelKinds";
import { mcpServersEnvironment } from "~/state/mcpServers";
import { serverEnvironment } from "~/state/server";
import { MateSettingsLink } from "./MateSettings";

export function MateSettingsConfiguration({
  environmentId,
  holding,
  name,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly holding: string;
  readonly name: string;
}) {
  if (environmentId === null) {
    return (
      <>
        <MateSettingsPanel kind="persona" line={holding} name={name} />
        <MateSettingsPanel kind="mcp" line={holding} name={name} />
      </>
    );
  }
  return <ConnectedConfiguration environmentId={environmentId} key={environmentId} name={name} />;
}

function ConnectedConfiguration({
  environmentId,
  name,
}: {
  readonly environmentId: EnvironmentId;
  readonly name: string;
}) {
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const tools = useAtomValue(mcpServersEnvironment.list({ environmentId, input: {} }));
  const personaLine =
    config === null
      ? "Reading persona…"
      : config.environment.capabilities.matePersona === true
        ? (config.settings.persona?.name ?? "Default")
        : "Update required";
  const toolsLine = AsyncResult.match(tools, {
    onInitial: () => "Reading tools…",
    onFailure: () => "Couldn't read the tools.",
    onSuccess: ({ value }) => {
      const count = value.servers.length;
      return `${count} ${count === 1 ? "tool" : "tools"}`;
    },
  });

  return (
    <>
      <MateSettingsPanel kind="persona" line={personaLine} name={name}>
        <PersonaPanel environmentId={environmentId} mate={name} />
      </MateSettingsPanel>
      <MateSettingsPanel kind="mcp" line={toolsLine} name={name}>
        <McpPanel driver={null} environmentId={environmentId} threadId={undefined} />
      </MateSettingsPanel>
    </>
  );
}

export function MateSettingsPanel({
  children,
  kind,
  line,
  name,
}: {
  readonly children?: ReactNode;
  readonly kind: "persona" | "mcp";
  readonly line: string;
  readonly name: string;
}) {
  const [edge, setEdge] = useState<HTMLSpanElement | null>(null);
  const { launcher, page } = RIGHT_PANEL_KIND_META[kind];

  if (children == null) {
    return <Row line={line} lineWraps setting size="sm" title={launcher.label} />;
  }

  return (
    <Sheet>
      <MateSettingsLink
        line={<span className="wrap-anywhere">{line}</span>}
        render={<SheetTrigger render={<Button variant="bare" />} />}
        title={launcher.label}
      />
      <SheetPopup className="max-w-lg max-sm:w-full">
        <SheetHeader>
          <div className="flex min-h-7 items-center justify-between gap-2 pe-8">
            <SheetTitle>{launcher.label}</SheetTitle>
            <span className="flex shrink-0 items-center" ref={setEdge} />
          </div>
          <SheetDescription>{page.line(name)}</SheetDescription>
        </SheetHeader>
        <RightPanelPageEdgeContext value={edge}>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col px-2">
            <Suspense fallback={<Loading label={launcher.label} shape="room" />}>
              {children}
            </Suspense>
          </div>
        </RightPanelPageEdgeContext>
      </SheetPopup>
    </Sheet>
  );
}
