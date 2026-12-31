import { BrowserCode } from "./BrowserCode";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Text } from "~/components/ui/text";
import { BrowserActions } from "./BrowserActions";
import { browserTitle, comparePresses, type Reader } from "./browserDisplay";

interface DialogProps {
  readonly open: boolean;
  readonly close: () => void;
}

/** In a confirmed browser: whether another one is the person's, by the code both show. */
export function ConfirmBrowserDialog({
  question,
  reader,
  open,
  close,
}: DialogProps & {
  readonly question: Parameters<typeof comparePresses>[0];
  readonly reader: Reader;
}) {
  const name = browserTitle(question.name);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogPopup size="sm">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">Is {name} yours?</DialogTitle>
          <DialogDescription>
            On it, open Settings › Browsers and press Show code. If it's yours, it shows this one.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <BrowserCode code={question.code} />
            <BrowserActions
              name={name}
              press={reader.presses.get(question.id)}
              {...comparePresses(question, reader)}
            />
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** In a browser that isn't confirmed: its code, and where to confirm it. */
export function OwnCodeDialog({
  code,
  windowOnly,
  open,
  close,
}: DialogProps & { readonly code: string; readonly windowOnly: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogPopup size="sm">
        <DialogHeader>
          <DialogTitle>This browser's code</DialogTitle>
          <DialogDescription>
            In a browser you already confirmed, open Settings › Browsers and press Confirm next to
            this one. It shows the same code.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <BrowserCode code={code} />
          {windowOnly ? (
            <Text variant="description" className="block">
              This window forgets who you are, so it won't stay confirmed.
            </Text>
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
