import { expect, it } from "@effect/vitest";
import type { CompareResponse } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { AtomRegistry } from "effect/reactivity";

import type { CompareAsk } from "./account.ts";
import { comparisonRead } from "./compareReads.ts";

// witness: packages/client-runtime/src/data/compareReads.ts | if (current.waiting || current._tag !== expected) return; → if (current._tag !== expected) return;
it.effect(
  "ST86: Release views share one HQ comparison across mounts and ask again only when a person retries a failure",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      yield* Effect.addFinalizer(() => Effect.sync(() => registry.dispose()));
      const afterUnmount = Effect.promise(
        () =>
          new Promise<void>((resolve) =>
            registry.schedulerAsync.makeDispatcher().scheduleTask(resolve, 0),
          ),
      );
      const base = "a".repeat(40);
      const head = "b".repeat(40);
      const request = { appId: "shop", repo: "web", base, head };
      const place = comparisonRead("org", "shop", {
        repository: "web",
        query: { base, head },
        services: ["web"],
      });
      const review = comparisonRead("org", "shop", {
        repository: "web",
        query: { base, head },
        services: [],
      });
      const first = Promise.withResolvers<CompareResponse>();
      const retry = Promise.withResolvers<CompareResponse>();
      const requests: CompareAsk[] = [];
      const compare = (ask: CompareAsk) => {
        requests.push(ask);
        return requests.length === 1 ? first.promise : retry.promise;
      };

      const leavePlace = registry.mount(place.result);
      const leaveReview = registry.mount(review.result);
      place.request(registry, compare, "demand");
      review.request(registry, compare, "demand");
      expect(requests).toEqual([request]);

      const reason = "HQ's stream ended.";
      first.reject(new Error(reason));
      const readReview = AtomRegistry.getResult(registry, review.result, {
        suspendOnWaiting: true,
      });
      expect(yield* Effect.exit(readReview)).toEqual(Exit.fail(reason));

      leavePlace();
      leaveReview();
      yield* afterUnmount;
      const leaveRemount = registry.mount(place.result);
      place.request(registry, compare, "demand");
      expect(requests).toEqual([request]);
      const readPlace = AtomRegistry.getResult(registry, place.result, { suspendOnWaiting: true });
      expect(yield* Effect.exit(readPlace)).toEqual(Exit.fail(reason));

      place.request(registry, compare, "again");
      review.request(registry, compare, "again");
      expect(requests).toEqual([request, request]);
      const answer: CompareResponse = {
        base,
        head,
        commits: [
          {
            sha: head,
            subject: "Fix checkout",
            authorName: "Ada",
            at: "2026-12-05T10:00:00Z",
            change: null,
          },
        ],
        total: 1,
        truncated: false,
      };
      retry.resolve(answer);
      expect(yield* readPlace).toEqual(answer);

      leaveRemount();
      yield* afterUnmount;
      registry.mount(review.result);
      review.request(registry, compare, "demand");
      expect(yield* readReview).toEqual(answer);
      expect(requests).toEqual([request, request]);
    }),
);
