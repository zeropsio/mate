import type { PublicAddress } from "@t3tools/client-runtime/data/projections/place";

/** What an application's places need of an environment: how its services stand, where they answer. */
export interface PlaceItem {
  /** Its Zerops project; its name and HQ placement name the place (`projectNameInApp`). */
  readonly project: {
    readonly id: string;
    readonly name: string;
    readonly status?: string | undefined;
  };
  /** Its addresses by the `applicationPlaces` rule; absent while unread. */
  readonly addresses?: ReadonlyArray<PublicAddress> | undefined;
  readonly services?:
    | {
        readonly deployedAt?: string | undefined;
        readonly statuses: ReadonlyArray<{
          readonly hostname: string;
          readonly status: string;
          readonly runtime: boolean;
        }>;
      }
    | undefined;
}
