/**
 * What stands around a call while it is on, drawing nothing: the panel, the changes made here and
 * what goes on in the application and on their computers, read each second and told to the call.
 */
import { useAtomValue } from "@effect/atom-react";
import { hqAwaySaidAt, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import {
  type CardsAround,
  cardsAround,
} from "@t3tools/client-runtime/data/projections/changeCardOf";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";

import { useStableHandlers } from "~/hooks/useStableHandlers";
import { useEnvironment } from "~/state/environments";
import { useProjection } from "~/zerops/accountData";
import { placeLineAtom } from "~/zerops/applicationFlow";
import { isTabShown } from "~/zerops/browserSignals";
import { usePersonComputersInWords } from "~/zerops/computersLinks";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import type { CallSession } from "~/zerops/voice/call/callSession";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";

import type { SeenPanel } from "./callPanel";
import { changesStand, inSightOf, type PictureFor, aroundWords } from "./callPicture";
import { changeInWork } from "./callShow";

/** What was made during the call is followed to its end; of a long one the latest. */
const FOLLOWED = 4;
const OTHERS = 4;
const NOT_READ: CardsAround = { own: [], others: [], more: 0 };
const UNREAD = Atom.make(NOT_READ);

interface Followed {
  readonly appId: string | undefined;
  readonly own: ReadonlyArray<number>;
  /** The panel offers Your computers in this conversation. */
  readonly computers: boolean;
}

export function CallLooks({
  session,
  panel,
}: {
  readonly session: CallSession;
  readonly panel: SeenPanel;
}) {
  const [{ appId, own, computers }, follow] = useState<Followed>({
    appId: undefined,
    own: [],
    computers: false,
  });
  const { environmentId } = session.place.threadRef;
  const mate = useEnvironment(environmentId)?.serverConfig?.environment;
  const theirs = usePersonComputersInWords(
    computers && mate?.capabilities.computersInWords === true ? environmentId : null,
  );
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.activeOrganization ?? undefined;
  const read = useProjection(
    cardsAround,
    orgId === null || appId === undefined ? null : { orgId, appId, viewer, own, most: OTHERS },
    UNREAD,
  );
  const cards = read === NOT_READ ? null : read;
  const places = useAtomValue(placeLineAtom(appId ?? ""));
  const link = useAtomValue(shownHqNavigationAtom, (navigation) => navigation.link);

  const { looks } = useStableHandlers({
    looks: (at: number) => {
      const { now, appId: app, surface, design } = panel.seen();
      const made = changeInWork(now);
      const number = made.is === "change" ? made.change.number : undefined;
      const offered = now.pages.some(({ kind, available }) => kind === "computer" && available);
      if (
        app !== appId ||
        offered !== computers ||
        (number !== undefined && !own.includes(number))
      ) {
        const before = app === appId ? own : [];
        follow({
          appId: app,
          own:
            number === undefined || before.includes(number)
              ? before
              : [...before, number].slice(-FOLLOWED),
          computers: offered,
        });
        // Its card is read by the next look.
        return;
      }
      const saidAway = hqAwaySaidAt(link);
      const lostSince =
        link.kind !== "live" && saidAway !== null && at >= saidAway ? link.since : null;
      const picture = {
        at,
        lostSince,
        inSight: inSightOf(now, { shown: isTabShown(), surface, review: now.review, design }),
        made: app === undefined ? null : made.is,
        now: number,
        cards,
        places: app === undefined ? null : places,
        computers: theirs,
      };
      const words = (reads: PictureFor) => aroundWords(picture, reads);
      session.looks({
        app,
        text: words(session.czech ? "cs" : "en"),
        head: () => words("head"),
        changes: cards === null || lostSince !== null ? null : changesStand(cards.own, at),
      });
    },
  });
  const second = useSecondsNowMs(true);
  useEffect(() => looks(second), [looks, second]);
  return null;
}
