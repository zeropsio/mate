/**
 * The Mate's maker of pictures and videos on a key, as the canvas's Picture menu reads it: HQ's
 * offer of each kind to the signed-in person (asked through the Mate, which names them), joined
 * with what HQ's navigation says of the organization and its keys, and the presses a card sends.
 * The offer is read when a design is open here and again after each of the person's own writes
 * (a make, a key given or let to pay more), never on a clock. Absent where the Mate makes none.
 */
import { useAtomValue } from "@effect/atom-react";
import { mateDesignsAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId, MadeKind, MadeOffer as HqOffer } from "@t3tools/contracts";
import { dayWords } from "@t3tools/shared/dateWords";
import { failureWords } from "@t3tools/shared/failureWords";
import { keyPaying } from "@t3tools/shared/hqMediaKeys";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useEnvironment } from "~/state/environments";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import {
  type CardOffer,
  keyProviderWords,
  type MakerPresses,
  type MadeTrouble,
  type PictureModel,
  type VideoModel,
} from "~/zerops/made/madeStanding";
import { useOfficialHq } from "~/zerops/accountHq";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqMediaKeys } from "~/zerops/voice/useMediaKeys";
import { useMayCall, useVoiceStanding } from "~/zerops/voice/useVoice";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

/** An offer as read: known, or why it could not be. */
type OfferRead = HqOffer | { readonly failed: string } | null;

/** The 1st of next month, as a limit's line says when it starts again: `1 January`. */
const nextMonthWords = (now: number) => {
  const at = new Date(now);
  const next = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
  return dayWords(next.toISOString(), "day");
};

export interface DesignMakerRead {
  /** HQ's offer of a kind to the person here, as the card reads it; null while it is read. */
  readonly offerOf: (kind: MadeKind) => CardOffer | null;
  readonly presses: MakerPresses;
}

export function useDesignMaker(
  environmentId: EnvironmentId,
  path: string | null,
  writer: string | undefined,
): DesignMakerRead | undefined {
  const makes =
    useEnvironment(environmentId)?.serverConfig?.environment.capabilities.designMaking === true;
  const host = useAtomValue(mateDesignsAtom);
  const api = useOfficialHq()?.api ?? null;
  const voice = useVoiceStanding(true);
  const keys = useHqMediaKeys();
  const viewer = useZeropsSessionOptional()?.user?.id ?? null;
  const nameOf = usePersonNames(useZeropsSessionOptional()?.activeOrganization?.id);
  const theirs = useMayCall(environmentId);
  const [offers, setOffers] = useState<Readonly<Record<MadeKind, OfferRead>>>({
    picture: null,
    video: null,
  });
  const asked = makes && host !== null && path !== null;
  const readOffers = useCallback(() => {
    if (!asked) return;
    for (const kind of ["picture", "video"] as const)
      void host.madeOffer(environmentId, kind).then(
        (offer) => setOffers((before) => ({ ...before, [kind]: offer })),
        (error: unknown) =>
          setOffers((before) => ({
            ...before,
            [kind]: { failed: failureWords(error, "The offer was not read.") },
          })),
      );
  }, [asked, environmentId, host]);
  useEffect(readOffers, [readOffers]);

  return useMemo(() => {
    if (!asked || host === null || path === null || voice === null || keys === null)
      return undefined;
    const { standing } = voice;
    const key = { environmentId, path };
    const ask = keys.asks.find(({ use }) => use === "pictures");
    const offerOf = (kind: MadeKind): CardOffer | null => {
      const read = offers[kind];
      if (read === null) return null;
      const base = {
        organization: standing.organization,
        admins: standing.admins,
        admin: standing.admin,
        ask:
          ask === undefined
            ? null
            : ask.notNow === undefined
              ? { state: "asked" as const, at: dayWords(ask.at, "day") }
              : {
                  state: "not-now" as const,
                  by: nameOf(ask.notNow.by) ?? "An admin",
                  on: dayWords(ask.notNow.at, "day"),
                },
      };
      if ("failed" in read)
        return {
          ...base,
          payer: null,
          pictures: null,
          videos: null,
          missing: { reason: "no-key" },
        };
      const models = read.models.filter((model) => model.kind === kind);
      const pictures: ReadonlyArray<PictureModel> = models.map((model) => ({
        id: model.id,
        name: model.name,
        acts: model.acts as PictureModel["acts"],
        ratios: model.ratios,
        aboutUsd: model.aboutUsd ?? 0,
      }));
      const videos: ReadonlyArray<VideoModel> = models.map((model) => ({
        id: model.id,
        name: model.name,
        perSecondUsd: model.perSecondUsd ?? 0,
        seconds: model.seconds ?? [],
        ratios: model.ratios,
      }));
      const payer = read.payer === null ? null : read.payer === "own" ? "own" : "organization";
      const paying =
        payer === null
          ? null
          : keyPaying(
              payer === "own" ? keys.own : keys.shared,
              kind === "video" ? "videos" : "pictures",
            );
      const of = paying?.personUsd ?? paying?.monthUsd ?? read.leftUsd ?? 0;
      const trouble: MadeTrouble | undefined =
        read.trouble?.reason === "key-refused"
          ? { reason: "key-refused" }
          : read.trouble?.reason === "no-credit"
            ? { reason: "no-credit" }
            : read.leftUsd !== undefined && read.leftUsd <= 0 && payer !== null
              ? {
                  reason: "over-limit",
                  limit: paying?.personUsd !== undefined ? "person" : "key",
                  of,
                  again: nextMonthWords(Date.now()),
                }
              : undefined;
      return {
        ...base,
        payer,
        ...(read.provider === undefined ? {} : { provider: read.provider }),
        pictures: payer === null || kind !== "picture" ? null : { models: pictures },
        videos: payer === null || kind !== "video" ? null : { models: videos },
        ...(read.leftUsd === undefined || of <= 0 ? {} : { left: { usd: read.leftUsd, of } }),
        ...(trouble === undefined ? {} : { trouble }),
        ...(payer !== null
          ? {}
          : {
              missing:
                read.reason === "not-on"
                  ? {
                      reason: "not-on" as const,
                      provider: read.provider ?? "openai",
                      giver: { name: nameOf(read.by ?? "") ?? "Somebody", me: read.by === viewer },
                      ...(kind === "video" && read.provider === "openai"
                        ? { never: true as const }
                        : {}),
                    }
                  : !theirs
                    ? { reason: "not-here" as const, mateOf: "" }
                    : { reason: "no-key" as const },
            }),
      };
    };
    const after = <A>(does: Promise<A>) =>
      does.then((answer) => {
        readOffers();
        return answer;
      });
    return {
      offerOf,
      presses: {
        make: (input) =>
          after(
            host.make(key, input, writer).then(
              (answer) =>
                answer._tag === "accepted"
                  ? null
                  : { words: answer.words, unconfirmed: answer._tag === "unconfirmed" },
              (error: unknown) => ({
                words: failureWords(error, "Nothing was made."),
                unconfirmed: false,
              }),
            ),
          ),
        saveKey: (kind, provider, typed, who) =>
          after(
            (api === null
              ? Promise.reject(new Error("You aren’t signed in."))
              : api.keepMediaKey(who === "me" ? "own" : "organization", provider, {
                  key: typed,
                  pays:
                    provider === "openai"
                      ? ["pictures"]
                      : kind === "video"
                        ? ["videos", "pictures"]
                        : ["pictures", "videos"],
                  seen: null,
                })
            ).then(
              () => null,
              (error: unknown) => ({
                text:
                  error instanceof HqError && error.reason === "key_provider"
                    ? keyProviderWords(typed)
                    : failureWords(error, "The key was not kept."),
              }),
            ),
          ),
        ask: () => void after(api?.askForMedia("pictures", true) ?? Promise.resolve()),
        takeBack: () => void after(api?.askForMedia("pictures", false) ?? Promise.resolve()),
        letIt: (kind) => {
          const giving = keys.shared.find(({ setBy }) => setBy === viewer);
          if (giving === undefined || api === null) return;
          void after(
            api.changeMediaKey("organization", giving.provider, {
              pays: [
                ...new Set([
                  ...giving.pays.filter((use) => typeof use === "string"),
                  kind === "video" ? "videos" : "pictures",
                ]),
              ] as ReadonlyArray<"calls" | "pictures" | "videos">,
              setAt: giving.setAt,
            }),
          );
        },
        check: (kind) => {
          const offer = offers[kind];
          if (offer === null || "failed" in offer || api === null) return;
          void after(
            api.checkMediaKey(
              offer.payer === "own" ? "own" : "organization",
              kind === "video" ? "videos" : "pictures",
              offer.provider ?? "openrouter",
            ),
          );
        },
        done: (id, how) => void host.madeDone(key, id, how),
      },
    } satisfies DesignMakerRead;
  }, [
    api,
    asked,
    environmentId,
    host,
    keys,
    nameOf,
    offers,
    path,
    readOffers,
    theirs,
    viewer,
    voice,
    writer,
  ]);
}
