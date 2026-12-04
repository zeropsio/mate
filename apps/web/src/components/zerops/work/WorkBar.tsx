import type { WorkStepAction } from "@t3tools/client-runtime/zerops/work/workStep";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { useNavigate } from "@tanstack/react-router";
import { EllipsisIcon } from "lucide-react";
import { useState, type MouseEvent, type ReactElement, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PanelBar } from "~/components/ui/panel-bar";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { ActivityLine, ActivityMark } from "./ActivityLine";

import {
  changeWorkBar,
  workBar,
  type ChangeBarAction,
  type ChangeWorkBarInput,
  type ChangeWrite,
  type WorkBarButton,
  type WorkBarInput,
  type WorkBarIntent,
  type WorkBarModel,
  type WorkRecovery,
} from "./workBar.logic";
import { DROP_WORK, workDropConfirmation } from "@t3tools/client-runtime/zerops/work/workDrop";

function PressSentence({
  children,
  sentence,
}: {
  readonly children: ReactElement;
  readonly sentence: string | undefined;
}) {
  return sentence === undefined ? (
    children
  ) : (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup>{sentence}</TooltipPopup>
    </Tooltip>
  );
}

export function WorkBarPressButton<Action>({
  busy,
  onPress,
  press,
  size = "sm",
  variant = "primary",
}: {
  readonly busy: boolean;
  readonly onPress: (intent: WorkBarIntent<Action>, from: HTMLElement) => void;
  readonly press: WorkBarButton<Action>;
  readonly size?: "xs" | "sm";
  readonly variant?: "primary" | "secondary";
}) {
  const { intent } = press;
  return (
    <PressSentence sentence={press.sentence}>
      <Button
        aria-busy={busy}
        disabled={intent === null}
        onClick={intent === null ? undefined : (event) => onPress(intent, event.currentTarget)}
        size={size}
        variant={variant}
      >
        {busy ? <Spinner aria-hidden="true" /> : null}
        {press.label}
      </Button>
    </PressSentence>
  );
}

interface WorkBarProps<Action> {
  readonly model: WorkBarModel<Action>;
  readonly onPress: (intent: WorkBarIntent<Action>, from: HTMLElement) => void;
  readonly edge?: "top" | "bottom" | "none" | undefined;
  /** A primary control that owns its own interaction, such as a destination menu. */
  readonly primaryControl?: ReactElement | undefined;
  readonly leading?: ReactNode;
  readonly tools?: ReactNode;
  readonly overflowItems?: ReactElement | undefined;
  readonly layout?: { readonly body: ReactNode; readonly actions: "head" | "foot" } | undefined;
  readonly detailLink?: ReactNode;
}

export function WorkBarMenu({
  children,
  disabled,
  pendingLabel,
}: {
  readonly children: ReactNode;
  readonly disabled?: boolean | undefined;
  readonly pendingLabel?: string | undefined;
}) {
  return (
    <Menu>
      <MenuTrigger
        aria-busy={pendingLabel !== undefined}
        aria-label={pendingLabel ?? "More actions"}
        disabled={disabled}
        render={<Button size="icon-sm" variant="ghost" />}
      >
        {pendingLabel === undefined ? (
          <EllipsisIcon aria-hidden="true" />
        ) : (
          <Spinner aria-hidden="true" />
        )}
      </MenuTrigger>
      <MenuPopup align="end">{children}</MenuPopup>
    </Menu>
  );
}

/** The standing and its main presses share one row. A preview can place that row at its foot. */
export function WorkBar<Action>({
  model,
  onPress,
  edge = "top",
  primaryControl,
  leading,
  tools,
  overflowItems,
  layout,
  detailLink,
}: WorkBarProps<Action>) {
  const { state, explain, tone, activity, primary, secondary, menu, pending } = model;
  if (
    state === "" &&
    explain === undefined &&
    detailLink == null &&
    activity === undefined &&
    primary === undefined &&
    secondary === undefined &&
    menu.length === 0 &&
    primaryControl === undefined &&
    leading === undefined &&
    tools === undefined &&
    overflowItems === undefined &&
    layout === undefined
  )
    return null;
  const click = ({ intent }: WorkBarButton<Action>) =>
    intent === null
      ? undefined
      : (event: MouseEvent<HTMLElement>) => onPress(intent, event.currentTarget);
  const button = (press: WorkBarButton<Action>, variant: "primary" | "secondary") => (
    <WorkBarPressButton
      busy={pending === press.id}
      onPress={onPress}
      press={press}
      variant={variant}
    />
  );
  const menuPending = menu.find(({ id }) => id === pending);
  const pressSpins =
    menuPending !== undefined || primary?.id === pending || secondary?.id === pending;
  const atFoot = layout?.actions === "foot";
  const standing = (
    <div className={cn("min-w-0 flex-1 py-1.5", explain !== undefined && "basis-52")}>
      <div className="flex items-center gap-1.5" role="status">
        {activity === undefined ? (
          <>
            {tone === "busy" && !pressSpins ? <ActivityMark tone="busy" /> : null}
            <Text
              className="wrap-anywhere"
              title={state}
              variant={tone === "failed" ? "error" : "meta"}
            >
              {state}
            </Text>
          </>
        ) : (
          <ActivityLine activity={activity} mark={!pressSpins} wrap />
        )}
      </div>
      {explain === undefined ? null : (
        <Text className="wrap-anywhere" render={<p />} variant="description">
          {explain}
        </Text>
      )}
      {detailLink}
    </div>
  );
  const actions = (
    <>
      {secondary === undefined ? null : button(secondary, "secondary")}
      {primaryControl ?? (primary === undefined ? null : button(primary, "primary"))}
    </>
  );

  return (
    <>
      <PanelBar
        className={atFoot ? undefined : "h-auto min-h-10 flex-wrap justify-end"}
        data-slot={atFoot ? "panel-bar" : "work-bar"}
        data-tone={atFoot ? undefined : tone}
        edge={edge}
      >
        {leading}
        {atFoot ? null : standing}
        {tools}
        {menu.length === 0 && overflowItems === undefined ? null : (
          <WorkBarMenu
            disabled={overflowItems === undefined && menu.every(({ intent }) => intent === null)}
            pendingLabel={menuPending?.label}
          >
            {overflowItems}
            {menu.map((press) => (
              <PressSentence key={press.id} sentence={press.sentence}>
                <MenuItem
                  disabled={press.intent === null}
                  onClick={click(press)}
                  variant={press.destructive === true ? "destructive" : "default"}
                >
                  {press.label}
                </MenuItem>
              </PressSentence>
            ))}
          </WorkBarMenu>
        )}
        {atFoot ? null : actions}
      </PanelBar>
      {layout?.body}
      {atFoot ? (
        <PanelBar
          className="h-auto min-h-10 flex-wrap justify-end"
          data-slot="work-bar"
          data-tone={tone}
          edge="top"
        >
          {standing}
          {actions}
        </PanelBar>
      ) : null}
    </>
  );
}

type BarControls<Action> = Omit<WorkBarProps<Action>, "model" | "primaryControl">;

export function useChangeWorkBarPress(
  onPress: WorkBarProps<ChangeWrite>["onPress"],
  onRecover: ((recovery: WorkRecovery) => void) | undefined,
  onStep?: (action: Exclude<WorkStepAction, ChangeWrite | WorkRecovery>) => void,
) {
  const navigate = useNavigate();
  return (intent: WorkBarIntent<ChangeBarAction>, from: HTMLElement) => {
    if (intent.kind === "retry") {
      onPress(intent, from);
    } else if ("kind" in intent.action) {
      if (intent.action.kind === "recover") onRecover?.(intent.action);
      else onStep?.(intent.action);
    } else if (intent.action.press === "reconnect") {
      void navigate(intent.action.location);
    } else {
      onPress({ kind: "press", action: intent.action }, from);
    }
  };
}

export function ChangeWorkBar({
  onPress,
  onDrop,
  onRecover,
  onStep,
  edge,
  leading,
  tools,
  overflowItems,
  layout,
  detailLink,
  ...input
}: Omit<ChangeWorkBarInput, "canRecover"> &
  BarControls<ChangeWrite> & {
    readonly onDrop?: ((action: ChangeWrite) => void) | undefined;
    readonly onRecover?: ((recovery: WorkRecovery) => void) | undefined;
    readonly onStep?:
      | ((action: Exclude<WorkStepAction, ChangeWrite | WorkRecovery>) => void)
      | undefined;
  }) {
  const [drop, setDrop] = useState<{ action: ChangeWrite; from: HTMLElement } | null>(null);
  const confirmation =
    drop === null
      ? undefined
      : {
          ...workDropConfirmation({
            action: drop.action,
            change: input.change,
            title: input.row?.title ?? changeReviewLook(input.change, input.selectedVersion).title,
            mateName: input.reader.mateName,
          }),
          from: drop.from,
        };
  const press = useChangeWorkBarPress(
    (intent, from) => {
      if (intent.kind === "press" && intent.action.press === "drop") {
        if (onDrop === undefined) setDrop({ action: intent.action, from });
        else onDrop(intent.action);
      } else {
        onPress(intent, from);
      }
    },
    onRecover,
    onStep,
  );
  return (
    <>
      <WorkBar
        detailLink={detailLink}
        edge={edge}
        layout={layout}
        leading={leading}
        overflowItems={overflowItems}
        tools={tools}
        model={changeWorkBar({ ...input, canRecover: onRecover !== undefined })}
        onPress={press}
      />
      <AlertDialog
        open={drop !== null}
        onOpenChange={(open) => {
          if (!open) setDrop(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.question}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>{confirmation?.consequences.join(" ")}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Keep it</AlertDialogClose>
            <Button
              disabled={input.blocked || !input.change.may.includes("drop")}
              variant="destructive"
              onClick={() => {
                if (confirmation === undefined) return;
                onPress({ kind: "press", action: confirmation.action }, confirmation.from);
                setDrop(null);
              }}
            >
              {DROP_WORK}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

export function OfferedWorkBar<Action>({
  onPress,
  edge,
  leading,
  tools,
  ...input
}: WorkBarInput<Action> & Omit<BarControls<Action>, "layout" | "overflowItems">) {
  return (
    <WorkBar edge={edge} leading={leading} tools={tools} model={workBar(input)} onPress={onPress} />
  );
}
