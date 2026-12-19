/**
 * The place sheet over whatever is on screen (`placeSheet.ts`): *Put it live* or *Add a Stage*, each
 * one press, one start at HQ, and the address stays the page's. *Put it live* is `start-put-live`:
 * HQ makes production with what the project already says — its name after the project, who reaches
 * it, no agent — and the one thing it cannot know, who production is for, then releases to it as
 * its `put_live` operation on the person's token. Its sheet stays through the run and ends on the
 * address; closing it changes nothing, each run drawing on production's row on every device. Its
 * one other answer, *Already live elsewhere…*, is a face of the same sheet, and its repository's
 * branch goes on to the Git form's token. *Add a Stage* is one `environment` start
 * (`useEnvironmentCreation`); its *Set up yourself…* opens the project's own form in its stead.
 */
import { Suspense, useRef, useState, type ReactNode } from "react";

import { appLazy } from "~/lib/appChunks";
import { usePlaceSheet } from "~/zerops/placeSheet";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import type { StageDraft } from "~/zerops/stage.logic";

import { Dialog } from "../ui/dialog";

const sheets = () => import("./PlaceSheets");
const StageSheetContainer = appLazy(() =>
  sheets().then((module) => ({ default: module.StageSheetContainer })),
);
const PutLiveSheetContainer = appLazy(() =>
  sheets().then((module) => ({ default: module.PutLiveSheetContainer })),
);
const SetUpYourselfForm = appLazy(() =>
  sheets().then((module) => ({ default: module.SetUpYourselfForm })),
);

/** The dialog either sheet stands in, over the page. */
export function PlaceSheetDialog({
  open,
  onClose,
  onClosed,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onClosed?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed?.();
      }}
      open={open}
    >
      {children}
    </Dialog>
  );
}

export function PlaceSheetHost() {
  const { status } = useZeropsSession();
  const asked = usePlaceSheet((state) => state.asked);
  const close = usePlaceSheet((state) => state.close);
  const [shown, setShown] = useState(asked);
  if (asked !== null && asked !== shown) setShown(asked);
  // The project's own form for a Stage opens once the sheet has gone, as from any other door: the
  // focus goes back to what opened the sheet first, and the form takes it from there.
  const then = useRef<(() => void) | null>(null);
  const [form, setForm] = useState<{ readonly groupId: string; readonly draft: StageDraft }>();
  if (status !== "signed-in") return null;
  return (
    <>
      <PlaceSheetDialog
        onClose={close}
        onClosed={() => {
          if (usePlaceSheet.getState().asked !== null) return;
          setShown(null);
          const next = then.current;
          then.current = null;
          next?.();
        }}
        open={asked !== null}
      >
        <Suspense fallback={null}>
          {shown === null ? null : shown.place === "stage" ? (
            <StageSheetContainer
              ask={shown}
              key={`${shown.groupId}:stage`}
              onSetUpYourself={(draft) => {
                then.current = () => setForm({ groupId: shown.groupId, draft });
              }}
            />
          ) : (
            <PutLiveSheetContainer ask={shown} key={`${shown.groupId}:production`} />
          )}
        </Suspense>
      </PlaceSheetDialog>
      {form === undefined ? null : (
        <Suspense fallback={null}>
          <SetUpYourselfForm
            close={() => setForm(undefined)}
            draft={form.draft}
            groupId={form.groupId}
            key={form.groupId}
          />
        </Suspense>
      )}
    </>
  );
}
