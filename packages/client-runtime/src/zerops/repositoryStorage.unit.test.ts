import { expect, it } from "vite-plus/test";
import { currentStorage, listedStorage, repositoryStorage } from "./gitBrowse/home.ts";

const GiB = 2 ** 30;
const home = (usedBytes: number) => ({
  usedBytes,
  limitBytes: 5 * GiB,
  large: false,
  routeBodyLimitBytes: null,
});
/** The figure as the repository page reads it: its home, then HQ's storage answer. */
const said = (usedBytes: number, billedGiB: number, priceUsdPer30Days: number) =>
  repositoryStorage(
    currentStorage(home(usedBytes), {
      usedBytes,
      limitBytes: 5 * GiB,
      billedGiB,
      priceUsdPer30Days,
    }),
  );

// witness: packages/client-runtime/src/zerops/gitBrowse/home.ts | const used = storage?.usedBytes ?? null; → const used = storage?.usedBytes || null;
it("ZV558: An empty repository has room under its limit and reads the 1 GiB Zerops bills for it at HQ's price; breaks: a new application's repository reads as not counted, so neither its usage nor its room shows", () => {
  const empty = said(0, 1, 0.02);
  expect(empty.fill).toBe("room");
  expect(empty.line).toContain("0 B of 5 GiB");
  expect(empty.billed).toMatchObject({ gib: 1, price: expect.stringContaining("$0.02") });
  expect(empty.consequence).toBeNull();
});

// witness: packages/client-runtime/src/zerops/gitBrowse/home.ts | billedGiB: read.billedGiB, → billedGiB: Math.ceil(read.usedBytes / 2 ** 30),
it("ZV559: A repository under 90 % of its limit reads its usage of the limit and the quota HQ says Zerops bills, at HQ's price, with no limit consequence; breaks: the billed size is derived from the usage, so a repository whose history was cut reads cheaper than its bill", () => {
  // 1.68 GiB used; the quota once rose to 3 GiB and never falls.
  const normal = said(1_802_295_047, 3, 0.06);
  expect(normal.fill).toBe("room");
  expect(normal.line).toContain("1.68 GiB of 5 GiB");
  expect(normal.billed).toMatchObject({ gib: 3, price: expect.stringContaining("$0.06") });
  expect(normal.consequence).toBeNull();
});

// witness: packages/client-runtime/src/zerops/gitBrowse/home.ts | used >= storage.limitBytes * NEAR_LIMIT → used > storage.limitBytes * NEAR_LIMIT
it("ZV560: A repository from 90 % of its limit on reads near it and says what the limit does to a push; breaks: a repository at exactly 90 % gets no warning before its pushes fail", () => {
  const ninety = 4.5 * GiB;
  expect(
    [ninety - 1, ninety, 5_057_323_827].map((used) => {
      const verdict = said(used, 5, 0.1);
      return [verdict.fill, verdict.consequence !== null];
    }),
  ).toEqual([
    ["room", false],
    ["near", true],
    ["near", true],
  ]);
});

// witness: packages/client-runtime/src/zerops/gitBrowse/home.ts | ? ("full" as const) → ? ("near" as const)
it("ZV561: A repository at its limit reads full, not near, and says what the limit does to a push; breaks: a repository whose pushes are already refused reads as only near its limit", () => {
  const full = said(5 * GiB, 5, 0.1);
  expect(full.fill).toBe("full");
  expect(full.line).toContain("5 GiB of 5 GiB");
  expect(full.billed).toMatchObject({ gib: 5, price: expect.stringContaining("$0.10") });
  expect(full.consequence).not.toBeNull();
});

// witness: packages/client-runtime/src/zerops/gitBrowse/home.ts | home === undefined ? undefined : { ...home, billedGiB: null, priceUsdPer30Days: null } → home === undefined ? undefined : { ...home, billedGiB: 1, priceUsdPer30Days: 0 }
it("ZV-STORAGE: A refused storage bill leaves the home size and limit, as does a list row without billing", () => {
  for (const facts of [
    currentStorage(home(GiB), null),
    listedStorage({ usedBytes: GiB, capGiB: 5 }),
  ]) {
    const figure = repositoryStorage(facts);
    expect(figure.line).toContain("1 GiB of 5 GiB");
    expect(figure.billed).toBeNull();
  }
});
