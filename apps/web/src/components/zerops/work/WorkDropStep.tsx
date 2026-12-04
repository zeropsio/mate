import { ChevronLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";

import type { ChangeWrite } from "./workBar.logic";
import { DROP_WORK, workDropConfirmation } from "@t3tools/client-runtime/zerops/work/workDrop";

export function WorkDropStep({
  number,
  work,
  blocked,
  onKeep,
  onDrop,
}: {
  readonly number: number;
  readonly work: Parameters<typeof workDropConfirmation>[0];
  readonly blocked?: boolean;
  readonly onKeep: () => void;
  readonly onDrop: (action: ChangeWrite) => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  const confirmation = workDropConfirmation(work);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-slot="work-drop-step">
      <PanelBar>
        <Button
          aria-label={`Back to work #${number}`}
          onClick={onKeep}
          ref={back}
          size="sm"
          variant="ghost-muted"
        >
          <ChevronLeftIcon aria-hidden="true" />#{number}
        </Button>
        <Text variant="label">Drop it?</Text>
      </PanelBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PageHeader
          className="[&_h2]:overflow-visible [&_h2]:whitespace-normal [&_h2]:wrap-anywhere"
          size="panel"
          title={confirmation.question}
        />
        <div className="grid gap-2 px-4 py-3">
          {confirmation.consequences.map((line) => (
            <Text key={line} render={<p />} variant="description">
              {line}
            </Text>
          ))}
        </div>
      </div>
      <PanelBar className="justify-end" edge="top">
        <InlineButton onClick={onKeep} tone="muted">
          Keep it
        </InlineButton>
        <Button
          disabled={blocked}
          onClick={() => onDrop(confirmation.action)}
          size="sm"
          variant="destructive"
        >
          {DROP_WORK}
        </Button>
      </PanelBar>
    </div>
  );
}
