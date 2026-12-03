import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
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

import {
  changeWorkBar,
  workBar,
  type ChangeWorkBarInput,
  type ChangeWrite,
  type WorkBarButton,
  type WorkBarInput,
  type WorkBarIntent,
  type WorkBarModel,
} from "./workBar.logic";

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

interface WorkBarProps<Action> {
  readonly model: WorkBarModel<Action>;
  readonly onPress: (intent: WorkBarIntent<Action>, from: HTMLElement) => void;
  readonly edge?: "top" | "bottom" | "none" | undefined;
  /** A primary control that owns its own interaction, such as a destination menu. */
  readonly primaryControl?: ReactElement | undefined;
  readonly leading?: ReactNode;
  readonly tools?: ReactNode;
}

/** The standing and its presses share one row in the detail and the full page. */
export function WorkBar<Action>({
  model,
  onPress,
  edge = "top",
  primaryControl,
  leading,
  tools,
}: WorkBarProps<Action>) {
  const { state, tone, primary, secondary, menu, pending } = model;
  const click = ({ intent }: WorkBarButton<Action>) =>
    intent === null
      ? undefined
      : (event: MouseEvent<HTMLElement>) => onPress(intent, event.currentTarget);
  const button = (press: WorkBarButton<Action>, variant: "primary" | "secondary") => (
    <PressSentence key={press.id} sentence={press.sentence}>
      <Button
        aria-busy={pending === press.id}
        disabled={press.intent === null}
        onClick={click(press)}
        size="sm"
        variant={variant}
      >
        {pending === press.id ? <Spinner aria-hidden="true" /> : null}
        {press.label}
      </Button>
    </PressSentence>
  );
  const menuPending = menu.find(({ id }) => id === pending);
  const pressSpins =
    menuPending !== undefined || primary?.id === pending || secondary?.id === pending;

  return (
    <PanelBar data-slot="work-bar" data-tone={tone} edge={edge}>
      {leading}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {tone === "busy" && !pressSpins ? (
          <Spinner aria-hidden="true" className="shrink-0" size="xs" tone="busy" />
        ) : null}
        <Text role="status" title={state} truncate variant={tone === "failed" ? "error" : "meta"}>
          {state}
        </Text>
      </div>
      {tools}
      {menu.length === 0 ? null : (
        <Menu>
          <MenuTrigger
            aria-busy={menuPending !== undefined}
            aria-label={menuPending?.label ?? "More actions"}
            disabled={menu.every(({ intent }) => intent === null)}
            render={<Button size="icon-sm" variant="ghost" />}
          >
            {menuPending === undefined ? (
              <EllipsisIcon aria-hidden="true" />
            ) : (
              <Spinner aria-hidden="true" />
            )}
          </MenuTrigger>
          <MenuPopup align="end">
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
          </MenuPopup>
        </Menu>
      )}
      {secondary === undefined ? null : button(secondary, "secondary")}
      {primaryControl ?? (primary === undefined ? null : button(primary, "primary"))}
    </PanelBar>
  );
}

type BarControls<Action> = Omit<WorkBarProps<Action>, "model" | "primaryControl">;

export function ChangeWorkBar({
  onPress,
  edge,
  leading,
  tools,
  ...input
}: ChangeWorkBarInput & BarControls<ChangeWrite>) {
  const [drop, setDrop] = useState<{ action: ChangeWrite; from: HTMLElement } | null>(null);
  return (
    <>
      <WorkBar
        edge={edge}
        leading={leading}
        tools={tools}
        model={changeWorkBar(input)}
        onPress={(intent, from) => {
          if (intent.kind === "press" && intent.action.press === "drop") {
            setDrop({ action: intent.action, from });
          } else {
            onPress(intent, from);
          }
        }}
      />
      <AlertDialog
        open={drop !== null}
        onOpenChange={(open) => {
          if (!open) setDrop(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Drop “{changeReviewLook(input.change, input.selectedVersion).title}”?
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>Its code is kept.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button
              disabled={input.blocked}
              variant="destructive"
              onClick={() => {
                if (drop === null) return;
                onPress({ kind: "press", action: drop.action }, drop.from);
                setDrop(null);
              }}
            >
              Drop it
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
}: WorkBarInput<Action> & BarControls<Action>) {
  return (
    <WorkBar edge={edge} leading={leading} tools={tools} model={workBar(input)} onPress={onPress} />
  );
}
