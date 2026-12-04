import { ChevronLeftIcon, XIcon } from "lucide-react";
import { createContext, use, useEffect, useRef, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";

export const WorkDetailBackLabel = createContext<string | undefined>(undefined);
type WorkBack = { readonly label: string; readonly press: () => void };
export const WorkDetailBack = createContext<WorkBack | undefined>(undefined);
export const WorkDetailNext = createContext<ReactNode>(undefined);

export function WorkDetailFrame({
  title,
  titleEditor,
  number,
  line,
  place,
  link,
  actions,
  children,
  bar,
  page,
  surface,
  back,
  showNext = false,
  focusBack = false,
  onBack,
}: {
  readonly title: string | undefined;
  readonly titleEditor?: ReactNode;
  readonly number?: number | undefined;
  readonly line?: ReactNode;
  readonly place?: ReactNode;
  readonly link?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly bar?: ReactNode;
  readonly page?: ReactNode;
  readonly surface?: string | undefined;
  readonly back?: WorkBack | undefined;
  readonly showNext?: boolean;
  readonly focusBack?: boolean;
  readonly onBack: () => void;
}) {
  const backLabel = use(WorkDetailBackLabel);
  const panelBack = use(WorkDetailBack);
  const next = use(WorkDetailNext);
  const backAction =
    back ??
    panelBack ??
    (backLabel === undefined ? undefined : { label: backLabel, press: onBack });
  const firstPress = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusBack) firstPress.current?.focus();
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
      <PanelBar>
        {backAction === undefined ? null : (
          <Button
            aria-label={`Back to ${backAction.label}`}
            onClick={backAction.press}
            ref={firstPress}
            size="sm"
            variant="ghost-muted"
          >
            <ChevronLeftIcon aria-hidden="true" />
            {backAction.label}
          </Button>
        )}
        <Text className="flex-1" truncate variant="label">
          {backAction === undefined ? (title === undefined ? "Work" : `Work · ${title}`) : title}
        </Text>
        <Button
          aria-label="Close Work"
          onClick={onBack}
          ref={backAction === undefined ? firstPress : undefined}
          size="icon-sm"
          variant="ghost-muted"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </PanelBar>
      {page ?? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PageHeader
            actions={actions}
            className="[&_h2]:overflow-visible [&_h2]:whitespace-normal [&_h2]:wrap-anywhere"
            line={line}
            size="panel"
            title={titleEditor ?? heading}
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
      {showNext ? next : null}
    </div>
  );
}
