/**
 * The address of HQ's structure socket (`zeropsio/mate-hq:spec/live.md`), shared by HQ's client and
 * the boot entry's stream opened ahead (`hqStreamAhead.ts`). Imports nothing, so the boot entry
 * stays small.
 *
 * @module zerops/hq/structureSocket
 */

/**
 * The wire generation this client speaks, sent as the socket's `wire`. Raised with a change to the
 * wire that older clients cannot read. HQ closes a socket below its lowest served generation
 * `4426` (`HQ_STREAM_RELOAD_CLOSE`), and raises that generation only once the web of the new one
 * is live, so the reload it asks for lands on a web it serves. Generation 2 takes the values HQ
 * pushes for the scopes with positions, with no `retry` to ask them; generation 3 reads an
 * application's structure from `structure:<appId>` alone, so `app:<appId>` may leave it out;
 * generation 4 reads its open changes and the reader's asks from `changes:<appId>` alone;
 * generation 5 reads its release offer, the reader's Put it live verdict and its problems from
 * `releases:<appId>` alone; generation 7 reads a Zerops environment's jobs and an application's
 * rollouts from its `app-deploys` scope alone, navigation carrying the environment's brief;
 * generation 8 reads what runs for a Mate from its `mate-detail` scope alone, navigation's
 * `mate:<projectId>` leaving its runs out; generation 9 reads a Mate's health from its
 * `mate-detail` alone, navigation saying only its `healthState`; generation 10 reads a Mate's
 * stage whole from its `mate-detail` (navigation's saying only `follows`, `may` and `behind`) and
 * the release offer's titles from the application's `app-detail` (`releaseSummary`); generation 11
 * reads a Mate's conversation rows in navigation slim (`NavigationConversationRow`: no revision, run
 * status, leases, mode or taken tasks, its agent only by its driver); generation 12 holds a Mate's stage or
 * lets it follow main by the Mate's own After merge (`PUT /api/mates/{projectId}/follow`);
 * generation 13 reads a Mate's `state`, `waitsOnViewer` and `unseen` from navigation's
 * `mate:<projectId>` alone; generation 14 names on a creation only whose access was changed by hand
 * (`access: {changes}`), and connects or creates a GitHub repository by `POST …/connects` alone.
 */
const HQ_WIRE_GENERATION = 14;

/** The structure socket's address for a ticket HQ minted at `origin`. */
export const hqStructureSocketUrl = (origin: string, ticket: string): string =>
  `${origin.replace(/^http/u, "ws")}/api/structure/ws?ticket=${encodeURIComponent(ticket)}&wire=${HQ_WIRE_GENERATION}`;
