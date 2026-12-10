import type { ComponentProps, ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { MateCardStandIn, MateGrid } from "~/components/zerops/primitives/MateCard";
import type { MateFace } from "~/components/zerops/primitives/MateFace";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";

export type MateFaceReading = Pick<ComponentProps<typeof MateFace>, "tint" | "shape" | "state">;

export type MatesViewProps =
  | {
      readonly kind: "list";
      /** One `MateCard` per Mate, in `mateCards`' order. */
      readonly cards: ReadonlyArray<ReactNode>;
      /** Whose every Mate is, said once (`mateCards.whoseTogether`). */
      readonly whoseTogether?: string | undefined;
      readonly add?: ReactNode;
      /** How every Mate's drafts start, under the grid (`MatesDraftRule`). */
      readonly drafts?: ReactNode;
    }
  | {
      readonly kind: "loading";
      /** The Mates the project is known to have while their cards are read; one where unknown. */
      readonly count?: number | undefined;
      readonly add?: ReactNode;
    }
  | {
      readonly kind: "failure";
      readonly cause: string;
      readonly add?: ReactNode;
      readonly retry?: (() => void) | undefined;
    };

/**
 * The Mates tab: its Mates as cards in a grid, whose they all are said once in the head, Add a
 * Mate as the grid's last card where it is offered, then how every Mate's drafts start. While the
 * Mates are read the grid stands as its skeleton; when they cannot be read, the failure stands over
 * the add.
 */
export function MatesView(props: MatesViewProps) {
  if (props.kind === "loading" || props.kind === "failure") {
    return (
      <div className={PAGE_TAB_BODY} data-slot="settings-mates-list">
        <Section title="Mates">
          {props.kind === "loading" ? (
            // The grid the cards land in, a stand-in for each Mate it knows and the add after them.
            <Loading label="Reading Mates" shape="rows">
              <MateGrid>
                {Array.from({ length: Math.max(1, props.count ?? 1) }, (_, index) => (
                  <MateCardStandIn key={index} />
                ))}
                {props.add}
              </MateGrid>
            </Loading>
          ) : (
            <>
              <Failure
                size="line"
                cause={props.cause}
                action={props.retry && <InlineButton onClick={props.retry}>Try again</InlineButton>}
              />
              {props.add && <MateGrid>{props.add}</MateGrid>}
            </>
          )}
        </Section>
      </div>
    );
  }
  return (
    <div className={PAGE_TAB_BODY} data-slot="settings-mates-list">
      <Section
        count={props.cards.length === 0 ? undefined : props.cards.length}
        line={props.whoseTogether}
        title="Mates"
      >
        {props.cards.length === 0 && props.add === undefined ? (
          <Text variant="note">No Mates yet</Text>
        ) : (
          <MateGrid>
            {props.cards}
            {props.add}
          </MateGrid>
        )}
      </Section>
      {props.drafts}
    </div>
  );
}
