import { useMemo, type ReactElement, type ReactNode } from "react";

import { ChangeCard } from "~/components/zerops/process/ChangeCard";
import { ChangePageFrame } from "~/components/zerops/ZeropsGroupDetail";
import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";

import { changeWayFixtures, type ChangeWayProps } from "./change-way.fixtures";
import states from "./change-way.states";
import { defineFlow } from "./mount";
import { KitChangeSheet } from "./review.fixtures";
import { NOW } from "./time.fixtures";

const noop = () => {};

const Surface = ({ at, children }: { readonly at: string; readonly children: ReactNode }) => (
  <div className="min-w-0" data-way={at}>
    {children}
  </div>
);

/** One step of the way on every surface that draws it, over the same record. */
function ChangeWayStage({ process, reader, links, number, request, sheet }: ChangeWayProps) {
  const facts = useMemo(() => ({ app: "Sprig", links }), [links]);
  const card = {
    facts,
    nowMs: NOW,
    number,
    onCopyLink: noop,
    onDrop: noop,
    onMinimised: noop,
    onOpen: noop,
    onPress: noop,
    onRelated: noop,
    process,
    reader,
    title: request ?? "Tidy the footer links",
    ...(request === undefined ? {} : { knownBy: "request" as const }),
  };
  const drawn = (frame?: "page"): ReactElement =>
    "detail" in sheet ? <KitChangeSheet {...sheet} frame={frame} onClose={noop} /> : sheet;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-3xl gap-4 p-4 max-sm:p-3">
        <Surface at="card">
          <ChangeCard {...card} minimised={false} />
        </Surface>
        <Surface at="row">
          <ChangeCard {...card} minimised />
        </Surface>
        <Surface at="sheet">
          <div className={`max-w-160 ${WORK_SHEET_CARD}`}>{drawn()}</div>
        </Surface>
        {request === undefined ? (
          <Surface at="page">
            <ChangePageFrame>{drawn("page")}</ChangePageFrame>
          </Surface>
        ) : null}
      </div>
    </div>
  );
}

export default defineFlow(states, {
  view: ChangeWayStage,
  frame: "page",
  states: changeWayFixtures,
});
