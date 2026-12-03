import { PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import type { WorkTab } from "~/rightPanelStore";

export function WorkDetailFrame({
  tab,
  title,
  number,
  line,
  place,
  link,
  actions,
  children,
  bar,
  page,
  surface,
  focusBack = false,
  onBack,
}: {
  readonly tab: WorkTab;
  readonly title: string | undefined;
  readonly number?: number | undefined;
  readonly line?: ReactNode;
  readonly place?: ReactNode;
  readonly link?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly bar?: ReactNode;
  readonly page?: ReactNode;
  readonly surface?: string;
  readonly focusBack?: boolean;
  readonly onBack: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusBack) back.current?.focus();
  }, [focusBack]);
  const lastWord = (title?.lastIndexOf(" ") ?? -1) + 1;
  const heading =
    title === undefined || number === undefined ? (
      title
    ) : (
      <>
        {title.slice(0, lastWord)}
        <span className="inline-block max-w-full">
          {title.slice(lastWord)}
          {"\u00a0"}
          <span className="text-body font-normal text-muted-foreground tabular-nums">
            #{number}
          </span>
        </span>
      </>
    );
  return (
    <div
      className="mx-auto flex min-h-0 min-w-0 w-full max-w-180 flex-1 flex-col"
      data-slot="work-detail"
      data-zerops-surface={surface}
    >
      {page ?? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PageHeader
            actions={actions}
            className="[&_h2]:overflow-visible [&_h2]:whitespace-normal [&_h2]:wrap-anywhere"
            line={line}
            size="panel"
            title={heading}
            trail={
              <Button
                className="-ms-1.5 self-start"
                onClick={onBack}
                ref={back}
                size="sm"
                variant="ghost-muted"
              >
                <ChevronLeft aria-hidden="true" />
                {PHASE_WORDS[tab]}
              </Button>
            }
          />
          <div className="grid min-w-0 gap-3 px-4 py-3">
            {place}
            {link}
            <div className="grid min-w-0 gap-4 empty:hidden [&_h1]:text-body [&_h2]:text-body [&_h3]:text-body [&_h4]:text-body [&_h5]:text-body [&_h6]:text-body [&_img]:max-h-40 [&_img]:object-contain">
              {children}
            </div>
          </div>
        </div>
      )}
      {bar}
    </div>
  );
}
