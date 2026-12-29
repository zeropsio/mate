/**
 * What a release or a roll back does to Production besides its deploys, under what it takes live:
 * the services it creates as a card's rows, like the changes over them, each by the mark of its kind,
 * its name and what it runs, with what they cost said once; then a line per setting it changes. A
 * service made wears a check and one that was not says so; one still to come says nothing more.
 */
import { CheckIcon } from "lucide-react";

import { Text } from "~/components/ui/text";
import type { AddedService, ReleaseEffects } from "~/zerops/releaseSheet.logic";

import { ServiceKindTile } from "../primitives";
import { RELEASE_CARD_WORDS, ReleaseCardRows } from "./ReleaseCard";

function AddedRow({ added }: { readonly added: AddedService }) {
  const { service, kind, of, tense, says } = added;
  return (
    <li className="flex min-h-10 min-w-0 items-center gap-2.5 px-2.5">
      {of === undefined ? null : <ServiceKindTile kind={of} size="sm" />}
      {/* Heard as one sentence, with what it costs and how it went. */}
      <span className="sr-only">{says}</span>
      <span
        aria-hidden="true"
        className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1.5"
      >
        <Text className="max-w-full min-w-0" render={<span />} truncate variant="heading">
          {service}
        </Text>
        <Text className="max-w-full min-w-0" render={<span />} truncate variant="description">
          {kind}
        </Text>
      </span>
      {tense === "done" ? (
        <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-status-ok" />
      ) : tense === "failed" ? (
        <Text aria-hidden="true" className="shrink-0" render={<span />} variant="error">
          {RELEASE_CARD_WORDS.notCreated}
        </Text>
      ) : null}
    </li>
  );
}

export function ReleaseEffectsSaid({ effects }: { readonly effects: ReleaseEffects }) {
  const { creates, lines } = effects;
  const noneMade = creates.every(({ tense }) => tense === "failed");
  const billed = !noneMade && creates.some(({ cost }) => cost !== undefined);
  return (
    <>
      {creates.length === 0 ? null : (
        <ReleaseCardRows
          filter={
            billed ? (
              <Text className="shrink-0" render={<span />} variant="note">
                {RELEASE_CARD_WORDS.billedByUse}
              </Text>
            ) : undefined
          }
          words={RELEASE_CARD_WORDS.creates(creates.length, noneMade)}
        >
          <ul className="m-0 grid list-none p-0">
            {creates.map((added) => (
              <AddedRow added={added} key={added.service} />
            ))}
          </ul>
        </ReleaseCardRows>
      )}
      {lines.map(({ key, words }) => (
        <Text key={key} render={<p />} variant="remark">
          {words}
        </Text>
      ))}
    </>
  );
}
