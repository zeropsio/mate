import { expect, it } from "vite-plus/test";
import { ceilingOf, openingsGrowth } from "./opening-count/ledger.ts";
import { nextAnswered, type Order } from "./opening-count/order.ts";
import { publicForm } from "./opening-count/public-form.ts";
import type { Recording } from "./opening-count/recording.ts";
import { standIns } from "./opening-count/stand-ins.ts";

const overview = { hq: 10, zerops: 25, mate: 0, files: 18, elements: 1400 };

// witness: scripts/opening-count/ledger.ts | (decision !== undefined && decision !== before.decision) → decision !== undefined
it("GA-OPENINGS: An opening's ceiling rises only with a decision its base line did not carry, and no opening leaves the ledger; breaks: a page asks one more question at every opening and nobody decided it", () => {
  const base = { overview, git: { ...overview, decision: "d_00000001" } };
  const more = { ...overview, hq: 11 };
  expect(openingsGrowth(base, base)).toEqual([]);
  expect(openingsGrowth({ ...base, overview: { ...overview, hq: 9 } }, base)).toEqual([]);
  expect(openingsGrowth({ ...base, overview: more }, base)).toHaveLength(1);
  expect(openingsGrowth({ ...base, overview: { ...more, decision: "d_00000002" } }, base)).toEqual(
    [],
  );
  expect(openingsGrowth({ ...base, git: { ...more, decision: "d_00000001" } }, base)).toHaveLength(
    1,
  );
  expect(openingsGrowth({ git: base.git }, base)).toHaveLength(1);
});

// witness: scripts/opening-count/ledger.ts | Math.ceil((counts[what] * 11) / 10) → counts[what]
it("GA-OPENINGS-ROOM: Questions are held to the one, files and elements to a tenth more than counted, and a size that still fits keeps its ceiling; breaks: every change of the build moves a file and needs a decision", () => {
  const counts = { hq: 9, zerops: 25, mate: 0, files: 100, elements: 1300 };
  expect(ceilingOf(counts, undefined)).toEqual({ ...counts, files: 110, elements: 1430 });
  expect(ceilingOf(counts, overview)).toEqual({ ...counts, files: 110, elements: 1400 });
});

// witness: scripts/opening-count/public-form.ts | typeof value === "string" && /^[a-z][\w/:.-]*@[\d.]+$/u.test(value) → true
it("GA-OPENINGS-PUBLIC: A recording keeps the source's own words and one made-up id for each real one, and no name, address or id of the real organisation; breaks: the public repository names a customer", () => {
  const id = "Ab3dEf6hIj9kLm2nOp5qRs";
  const commit = "4f1c".repeat(10);
  const words = {
    texts: new Set(["ACTIVE", "Harbour"]),
    names: new Set(["status", "name", "projectId", "url", "base"]),
    parts: new Set(["project"]),
  };
  const form = publicForm(words);
  const said = JSON.stringify(
    form.of([
      { status: "ACTIVE", name: "Harbour", projectId: id },
      { url: `/project/${id}/harbour-shop.example` },
      { base: "alpine/nodejs@24" },
      { base: commit },
      { os: { name: "Harbour" }, serviceStackTypeName: "Node.js" },
      { url: "https://zcp-4e2a-8080.prg1.zerops.app" },
    ]),
  );
  expect(said).toContain('"status":"ACTIVE"');
  expect(said).not.toMatch(/harbour|shop|example/iu);
  expect(said).toContain('"base":"alpine/nodejs@24"');
  expect(said).not.toContain(commit);
  expect(said).toContain('"Node.js"');
  // A Mate's address stays the one the page makes of its service's name and port.
  expect(said).toMatch(/https:\/\/zcp-(?!4e2a)\w+-8080\.prg1\.zerops\.app/u);
  expect(said).not.toContain(id);
  expect(said.match(/Openings\d{14}/gu)).toEqual(
    Array.from({ length: 2 }, () => "Openings00000000000001"),
  );
});

// witness: scripts/opening-count/stand-ins.ts | const said = copy === null ? grown(value) : inCopy(value, copy); → const said = grown(value);
it("GA-OPENINGS-COPIES: Ten times as large an organisation answers with every copy of its projects, and a question about one project with that project alone; breaks: the count never sees a page that asks once a project", () => {
  const project = (copy: string) => `Openings${copy}000000000007`;
  const ask = (path: string) => ({ to: "hq", method: "GET", path }) as const;
  const recording: Recording = {
    $provenance: { recordedAt: "2026-12-23T10:00:00Z" },
    person: "p",
    organisation: "Openingsff000000000001",
    app: "",
    mate: "",
    answers: [
      { ...ask("/projects"), status: 200, answer: { list: [{ id: project("00") }], total: 1 } },
      { ...ask(`/projects/${project("00")}`), status: 200, answer: [{ id: project("00") }] },
    ],
    scopes: [],
    calls: {},
  };
  const organisation = standIns(recording, 10);
  const whole = organisation.http(ask("/projects"), "")?.body as { list: unknown[]; total: number };
  expect([whole.list.length, whole.total]).toEqual([10, 10]);
  expect(organisation.http(ask(`/projects/${project("04")}`), "")?.body).toEqual([
    { id: project("04") },
  ]);
});

// witness: scripts/opening-count/stand-ins.ts | const recording = onNewest(recorded); → const recording = recorded;
it("GA-OPENINGS-FLOOR: The Mate that stands in runs a server newer than any floor of the web, whatever its recording says; breaks: a raised floor refuses the recorded Mate, no opening that waits for its words ever stands, and landing the floor asks for a new recording from production", () => {
  const recording: Recording = {
    $provenance: { recordedAt: "2026-12-23T10:00:00Z" },
    person: "p",
    organisation: "Openingsff000000000001",
    app: "",
    mate: "",
    answers: [],
    scopes: [],
    calls: { "mate.hello": [{ _tag: "Exit", value: { serverVersion: "0.16.933" } }] },
  };
  expect(standIns(recording, 1).call("mate.hello")).toEqual([
    { _tag: "Exit", value: { serverVersion: "99.0.0" } },
  ]);
});

// witness: scripts/opening-count/order.ts | one.rest - other.rest || → 0 ||
it("GA-OPENINGS-ORDER: Answers go out in the order of the questions, however the machine brings them, HQ's menu late in one order and Zerops last in the other; breaks: one commit is red in CI and green on a laptop", () => {
  const held = [
    { asked: "hq scope navigation", said: "", rest: 0 },
    { asked: "zerops GET /user", said: "", rest: 0 },
    { asked: "zerops POST /project/search", said: "", rest: 1 },
    { asked: "hq GET /apps", said: "by day", rest: 2 },
    { asked: "hq GET /apps", said: "by month", rest: 2 },
  ];
  const answered = (brought: typeof held, order: Order) => {
    const left = new Set(brought);
    return held.map(() => {
      const next = nextAnswered([...left], order)!;
      left.delete(next);
      return `${next.asked} ${next.said}`.trim();
    });
  };
  for (const brought of [held, held.toReversed()]) {
    expect(answered(brought, "HQ's menu late")).toEqual([
      "zerops GET /user",
      "hq GET /apps by day",
      "hq GET /apps by month",
      "hq scope navigation",
      "zerops POST /project/search",
    ]);
    expect(answered(brought, "Zerops last")).toEqual([
      "hq scope navigation",
      "hq GET /apps by day",
      "hq GET /apps by month",
      "zerops GET /user",
      "zerops POST /project/search",
    ]);
  }
});

// witness: scripts/opening-count/stand-ins.ts | value["presence"] !== undefined → value["presence"] === undefined
it("GA-OPENINGS-ADDRESS: A Mate that has linked has its project's address in HQ's menu, one that never linked has none, and a recorded address stays; breaks: the count reads every made-up Mate's services, which no real opening does", () => {
  const [linked, never, told] = ["1", "2", "3"].map((one) => `Openings0000000000000${one}`);
  const project = { publicZone: "x.prg1-zerops.zone", zeropsSubdomainHost: "4e2a" };
  const scope = { kind: "navigation" };
  const menu = standIns(
    {
      $provenance: { recordedAt: "2026-12-23T10:00:00Z" },
      person: "p",
      organisation: "Openingsff000000000001",
      app: "",
      mate: "",
      answers: [
        {
          to: "zerops",
          method: "GET",
          path: "/projects",
          status: 200,
          answer: { items: [linked, never, told].map((id) => ({ id, ...project })) },
        },
      ],
      scopes: [
        {
          scope,
          frames: [
            {
              values: [
                { key: `mate:${linked}`, value: { presence: {} } },
                { key: `mate:${never}`, value: {} },
                { key: `mate:${told}`, value: { presence: {}, origin: "https://told" } },
              ],
            },
          ],
        },
      ],
      calls: {},
    },
    1,
  ).scope(scope, "Openingsff000000000001") as unknown as readonly {
    readonly values: readonly { readonly value: { readonly origin?: string } }[];
  }[];
  expect(menu[0]!.values.map(({ value }) => value.origin)).toEqual([
    "https://zcp-4e2a-8080.prg1.zerops.app",
    undefined,
    "https://told",
  ]);
});
