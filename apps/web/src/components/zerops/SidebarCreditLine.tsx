/**
 * Credit, over New project, only once projects stop for it within hours or have (`creditEndsLine`):
 * one line and, for who may, the way to a top-up. Before that the capsule's panel says the balance.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, WalletIcon } from "lucide-react";

import { useCreditEnds } from "~/zerops/menuAccount";

import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { RailTip } from "./SidebarRailTip";

export function SidebarCreditLine() {
  const ends = useCreditEnds();
  return ends === null ? null : <CreditLineView {...ends} />;
}

export function CreditLineView({
  words,
  topUp,
}: {
  readonly words: string;
  readonly topUp: string | null;
}) {
  return (
    <div
      className="flex h-11 items-center gap-3 ps-2.5 pe-1.5"
      data-zerops-surface="sidebar-credit"
      role="status"
    >
      <span className="grid w-9 flex-none place-items-center">
        <Dot tone="warning" />
      </span>
      <span className="min-w-0 flex-1 truncate text-body text-sidebar-foreground">{words}</span>
      {topUp === null ? null : (
        <Button
          render={<a href={topUp} rel="noreferrer" target="_blank" />}
          size="sm"
          variant="ghost"
        >
          Top up
          <ArrowUpRightIcon aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** The same fact in the closed menu: a wallet with its dot, which opens Billing. */
export function RailCreditMark() {
  const ends = useCreditEnds();
  if (ends === null) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`${ends.words}: open Billing`}
            data-zerops-surface="sidebar-rail-credit"
            render={<Link to="/settings/billing" />}
            size="icon-md"
            variant="sidebar"
          />
        }
      >
        <span className="relative">
          <WalletIcon aria-hidden="true" className="size-5" />
          <Dot corner="top-end" size="sm" tone="warning" />
        </span>
      </TooltipTrigger>
      <TooltipPopup side="right">
        <RailTip name={ends.words} />
      </TooltipPopup>
    </Tooltip>
  );
}
