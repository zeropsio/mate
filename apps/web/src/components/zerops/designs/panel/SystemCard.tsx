/**
 * "Your app's design system" on the wall a new design starts from: the app's own colours, drawn
 * from its stylesheet as the system's first page will draw them, so the card is already the thing
 * it starts. Pressed, that picture grows into the canvas where the page stands.
 */
import { systemPages, themeFromApp } from "@t3tools/shared/design/system";
import { AppWindowIcon } from "lucide-react";
import { useMemo, useRef } from "react";

import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";

import type { AppSystemOffer } from "~/zerops/designs/appSystem";
import { stylePageFiles } from "./designFiles";
import { ScreenPicture } from "./ScreenPicture";
import type { PickedStyle } from "./StylePicker";

const NO_ASSETS = () => null;
export const SYSTEM_TITLE = "Your app's design system";
/** The id its picture grows by, beside the styles' ids. */
export const SYSTEM_PICK = "system";

/** A file as a person knows it: its name, never its path. */
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function SystemCard(props: {
  readonly offer: AppSystemOffer;
  /** The project's system is there already: the card opens it. */
  readonly opens: boolean;
  readonly disabled: boolean;
  readonly onPick: (picked: PickedStyle) => void;
}) {
  const { offer } = props;
  const picture = useRef<HTMLSpanElement | null>(null);
  const css = offer.kind === "found" ? offer.css : null;
  const drawn = useMemo(() => {
    if (css === null) return null;
    const theme = themeFromApp(css);
    return { theme, sample: systemPages(theme)[0]!.text };
  }, [css]);
  return (
    <Card
      onClick={() => {
        const from = picture.current?.getBoundingClientRect();
        if (from) props.onPick({ id: SYSTEM_PICK, name: SYSTEM_TITLE, body: drawn, from });
      }}
      pressable
      render={<button disabled={props.disabled || offer.kind === "reading"} type="button" />}
    >
      <span
        className="grid aspect-[16/10] place-items-center overflow-hidden rounded-t-card border-b border-rule bg-foreground/4 text-muted-foreground"
        ref={picture}
      >
        {drawn !== null ? (
          <ScreenPicture
            assetUrl={NO_ASSETS}
            className="size-full"
            design={stylePageFiles(drawn.theme)}
            eager
            text={drawn.sample}
            title={SYSTEM_TITLE}
          />
        ) : offer.kind === "none" || offer.kind === "failed" ? (
          <AppWindowIcon aria-hidden="true" className="size-6" />
        ) : (
          <Skeleton className="size-full" surface="card" />
        )}
      </span>
      <Row
        meta={
          props.opens
            ? "Open"
            : offer.kind === "found"
              ? fileName(offer.file)
              : offer.kind === "failed"
                ? "Not read"
                : null
        }
        title={SYSTEM_TITLE}
      />
    </Card>
  );
}
