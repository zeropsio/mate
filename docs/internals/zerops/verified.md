# Platform assumptions

Re-check these against the current Zerops API with a permitted account. `API` is the public REST
base URL, `TOKEN` its credential and `ORG` an accessible organization. Commands print shapes or
status codes, never credential values or variable contents. Assumptions already explained beside
the dependent code are not repeated here.

- **A cross-origin iframe's `load` does not report whether the site allowed framing.** In Chrome
  (2026-09-19), both an allowed page and one that refused framing fired `load` and threw
  `SecurityError` on a cross-origin document read. A `*.zerops.app` site is also cross-site in
  Mate. In Chrome (2026-09-29), a storefront's cookie without `SameSite=None` was blocked in the
  frame and stored in a new tab. Keep New tab available even when a preview looks blank.

- **An organization search is filtered to the credential's permitted projects.**
  Dependency: `packages/client-runtime/src/data/demand.ts` (`zeropsRegistrations`) and
  `packages/client-runtime/src/data/adapters/zerops.ts` (organization listing registration).
  Re-check the same command with two existing credentials of different project coverage:

  ```sh
  curl -fsS -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d "{\"search\":[{\"name\":\"clientId\",\"operator\":\"eq\",\"value\":\"$ORG\"}],\"limit\":100}" \
    "$API/project/search" | jq '{ids:[.items[].id],totalHits,limit,offset}'
  ```

  This verifies the baseline's access filtering; it does not establish push revocation or replay.

- **A process's end reaches the realtime updates late, sometimes batched** (2026-12-19). A
  project variables write (`stack.updateProjectEnvs`, no service) finished in under a second and
  its `FINISHED` row arrived on the organization's process updates 16 s later, in one frame with a
  restart's end; three restarts' ends arrived 1–7 s after their `finished` stamps, while
  `GET /process/{id}` answered `FINISHED` within 1.5 s each time. Earlier saves waited up to 64 s
  for a restart's end. Dependency: `packages/client-runtime/src/data/operations/vaultWrite.ts`
  (`reflectedIn`: the vault showing a write reads its project history once instead of waiting on
  the push) and `operations/serviceRestart.ts` (still waits on the push). Re-check by timing the
  page's process frames against `GET /process/{id}`'s `finished` for one vault save.

- **A public HTTP routing search requires its organization filter.** Omitting `clientId` is rejected.
  Dependency: `packages/client-runtime/src/data/families/publicRouting.ts` (`organization`) and
  `packages/client-runtime/src/data/adapters/zerops.ts` (listing filter).

  ```sh
  curl -fsS -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d "{\"search\":[{\"name\":\"clientId\",\"operator\":\"eq\",\"value\":\"$ORG\"}],\"limit\":100}" \
    "$API/public-http-routing/search" | jq '{ids:[.items[].id],totalHits,limit,offset}'
  curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" \
    -H 'Content-Type: application/json' -d '{"search":[],"limit":100}' \
    "$API/public-http-routing/search"
  ```

- **A public port routing search requires its organization filter too** (2026-10-14).
  Dependency: `packages/client-runtime/src/data/families/publicPortRouting.ts` (`PROJECT_PORTS_LISTING`).
  The same pair of commands against `$API/public-port-routing/search`: the filtered one lists, the
  unfiltered one answers `invalidUserInputWithText`.

- **The shared IPv4 is no field of any row; a project's zone answers on it while
  `publicIpV4Shared` is on**, and only on the project's IPv6 while it is off (2026-10-14).
  Dependency: `packages/client-runtime/src/data/projections/place/placeDomains.ts` (`SHARED_IPV4`, `placeIps`),
  `packages/client-runtime/src/data/projections/place/applicationPlaces.ts` (`dnsAdvice`).
  For a project of each kind:

  ```sh
  curl -fsS -H "Authorization: Bearer $TOKEN" "$API/project/$PROJECT" | jq '{publicZone,publicIpV4Shared}'
  dig +short A "$ZONE"; dig +short AAAA "$ZONE"
  ```

- **A public routing needs no publishing step: it is in place as soon as it is created, and its
  rows carry no `isSynced`** (2026-11-17: the platform dropped `sync-public-*-routing`, and
  app.zerops.io's bundle no longer calls it). Dependencies:
  `packages/client-runtime/src/data/families/publicRouting.ts` (the row shape) and
  `packages/client-runtime/src/data/projections/place/placeDomains.ts` (a domain's face from its DNS and
  certificate states only):

  ```sh
  curl -fsS -H "Authorization: Bearer $TOKEN" "$API/project/$PROJECT/public-http-routing" \
    | jq '[.list[] | has("isSynced")] | any'
  ```

- **Billing lists each project's own IPv4 add-on with its state and price** (`metricId`
  `PROJECT_IPV4`, `userEnabled`, `unitPrice` per 30 days, `validTill`; 2026-10-14). Dependency:
  `packages/client-runtime/src/data/families/projectAddons.ts`.

  ```sh
  curl -fsS -H "Authorization: Bearer $TOKEN" "$API/billing/client/$ORG/available-addons" \
    | jq '[.projectAddons[] | {metricId,userEnabled,unitPrice}] | unique'
  ```

- **A Zerops access token lives 6 h, and `auth/refresh` revokes the previous one at once**
  (device-login and password sessions alike: `expiresIn` 21600 s; after a refresh the old access
  token answers 401, the spent refresh token 400; 2026-10-24). Dependency:
  `packages/client-runtime/src/zerops/data/zeropsSession.ts` (renewal margin under the lifetime),
  `packages/client-runtime/src/zerops/api.ts` (a request sent with a token a renewal revoked retries once with the new one).

  ```sh
  curl -fsS -X POST -H 'Content-Type: application/json' "$API/auth/refresh" \
    -d "{\"refreshTokenId\":\"$REFRESH\"}" | jq '{expiresIn}'
  curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$API/user/info"
  ```
