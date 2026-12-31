import { renderToStaticMarkup } from "react-dom/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import type { ComputerPress } from "@t3tools/client-runtime/zerops/computers";
import type { ZeropsComputerLoan } from "@t3tools/contracts";
import { ConnectSteps } from "~/components/zerops/ZeropsComputerConnect";
import { ComputerActivity } from "~/components/zerops/ZeropsComputerDetail";
import { ComputerDoorRow } from "~/components/zerops/ZeropsComputerDoor";
import { LevelRows } from "~/components/zerops/ZeropsComputerLevels";
import { HowLongChoice, LoanRow } from "~/components/zerops/ZeropsComputerLoan";
import { macBook, one, renderBox, studioPc } from "~/design/your-computer.fixtures";
import { FixedNowContext } from "~/zerops/useNowMs";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const draw = (page: React.ReactElement): ReactTestRenderer => {
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(page);
  });
  return drawn;
};
const said = (drawn: ReactTestRenderer) => JSON.stringify(drawn.toJSON());
const lent = (loan: ZeropsComputerLoan, runs: ReadonlyArray<object> = []) =>
  one(
    "mac",
    { ...macBook, level: "programs", loan },
    {
      runs: runs.map((_, id) => ({ id: String(id), label: "Rendering", startedAt: 0 })),
    },
  );
const lines = { mac: "the line", windows: "the line", linux: "the line" };

// witness: apps/web/src/components/zerops/ZeropsComputerConnect.tsx | {choice?.made === false ? null : ( → {choice === null ? null : (
it("YC-LOANCHOICE: Nothing is chosen beforehand, and there is no line to copy until the person says for how long; breaks: a line without a choice is copied", () => {
  const steps = (howLong: "work" | undefined) =>
    draw(
      <ConnectSteps
        choice={{
          may: { title: "What may Juno use?", rows: null },
          howLong: {
            title: "For how long?",
            rows: <HowLongChoice howLong={howLong} mateName="Juno" onHowLong={() => {}} />,
          },
          made: howLong !== undefined,
        }}
        lines={lines}
        system="mac"
      />,
    );
  const none = steps(undefined);
  expect(said(none)).toContain("For how long?");
  expect(said(none)).not.toContain("the line");
  expect(none.root.findAllByProps({ "aria-checked": true })).toEqual([]);
  expect(said(steps("work"))).toContain("the line");
});

// witness: apps/web/src/components/zerops/ZeropsComputerLevels.tsx | screen and audio, and to take pictures without its window picker. → screen and audio.
it("YC-WINDOWPICKER: Only the Mac apps choice names the three permissions macOS asks for, the window picker's among them; breaks: a person who ticks it meets a prompt nobody told them of", () => {
  for (const [computer, warns] of [
    [macBook, true],
    [studioPc, false],
    [renderBox, false],
  ] as const) {
    const rows = renderToStaticMarkup(
      <LevelRows
        level="programs"
        mateName="Assistant"
        onLevel={() => {}}
        system={computer.system}
      />,
    );
    expect(rows.includes("macOS will ask for three permissions")).toBe(warns);
    expect(rows.includes("without its window picker")).toBe(warns);
  }
});

// witness: apps/web/src/components/zerops/ZeropsComputerLoan.tsx | if (next === "always" || kind === "work") return; → if (kind === "work") return;
it("YC-LOANPAGE: The page makes a loan shorter with a press, and always is a line for that computer; breaks: whoever has the page lends the computer for good", async () => {
  const asked: Array<ComputerPress> = [];
  const row = (kind: "work" | "always", before?: true) =>
    draw(
      <FixedNowContext value={3}>
        {" "}
        <LoanRow
          linesFor={(allowing) => ({ ...lines, mac: `the line for ${String(allowing?.howLong)}` })}
          mateName="Juno"
          onAct={(act) => {
            asked.push(act);
            return Promise.resolve({ took: true });
          }}
          one={lent({ kind, ...(before === undefined ? {} : { before }) })}
          opened="changing"
        />
      </FixedNowContext>,
    );
  const pick = (drawn: ReactTestRenderer, howLong: "work" | "always") =>
    act(async () => drawn.root.findByType(HowLongChoice).props.onHowLong(howLong));
  const work = row("work");
  await pick(work, "always");
  expect(asked).toEqual([]);
  expect(said(work)).toContain("the line for always");
  await pick(row("always", true), "always");
  expect(asked).toEqual([]);
  await pick(row("always"), "work");
  expect(asked).toEqual([{ kind: "lend-less" }]);
});

// witness: apps/web/src/components/zerops/ZeropsComputerLoan.tsx | if (keepOpen || kind === "work") return setRaising({ keepOpen }); → if (kind === "work") return setRaising({ keepOpen });
it("YC-KEEPOPEN: To keep a computer open for whoever comes into the Mate's server is a line for that computer, and to end it is a press; breaks: whoever has the page leaves the computer open for good, or its person can't close it from the page", async () => {
  const asked: Array<ComputerPress> = [];
  const row = (door: object | undefined) =>
    draw(
      <FixedNowContext value={3}>
        <LoanRow
          linesFor={(allowing) => ({ ...lines, mac: `kept ${String(allowing?.keepOpen)}` })}
          mateName="Juno"
          onAct={(act) => {
            asked.push(act);
            return Promise.resolve({ took: true });
          }}
          one={one("mac", {
            ...macBook,
            loan: { kind: "always" },
            ...(door === undefined
              ? {}
              : { door: { state: "open", inForce: true, reasons: [], knows: [], ...door } }),
          })}
          opened="changing"
        />
      </FixedNowContext>,
    );
  const keep = (drawn: ReactTestRenderer, keepOpen: boolean) =>
    act(async () => drawn.root.findByType(HowLongChoice).props.onKeepOpen(keepOpen));
  for (const before of [undefined, { inForce: false }])
    expect(said(row(before))).not.toContain("Keep it open");
  const closes = row({});
  expect(said(closes)).toContain("Closes and asks you when somebody else comes into Juno");
  await keep(closes, true);
  expect(said(closes)).toContain("kept true");
  expect(asked).toEqual([]);
  const kept = row({ keptOpen: true });
  expect(said(kept)).toContain("Stays open even when somebody else comes into Juno");
  await keep(kept, false);
  expect(asked).toEqual([{ kind: "ask-on-entry" }]);
});

// witness: apps/web/src/components/zerops/ZeropsComputerLoan.tsx | press({ kind: "forget-devices" }) → press({ kind: "ask-on-entry" })
it("YC-DEVICESBACK: The page says how many of the person's other computers come and go unasked, and a press takes that back; breaks: a promise made once can't be found or ended", async () => {
  const asked: Array<ComputerPress> = [];
  const row = (devices?: number) =>
    draw(
      <FixedNowContext value={3}>
        <LoanRow
          linesFor={() => lines}
          mateName="Juno"
          onAct={(act) => {
            asked.push(act);
            return Promise.resolve({ took: true });
          }}
          one={one("mac", {
            ...macBook,
            loan: { kind: "always" },
            door: {
              state: "open",
              inForce: true,
              reasons: [],
              knows: [],
              ...(devices === undefined ? {} : { devices }),
            },
          })}
        />
      </FixedNowContext>,
    );
  expect(said(row())).not.toContain("other computer");
  const two = row(2);
  expect(said(two)).toContain("Knows 2 other computers of yours");
  await act(async () =>
    two.root
      .findAllByProps({ "aria-label": "Ask about your other computers again" })[0]!
      .props.onClick(),
  );
  expect(asked).toEqual([{ kind: "forget-devices" }]);
});

// witness: apps/web/src/components/zerops/ZeropsComputerDoor.tsx | openComputerDoor(door, one.id, asked, onAct, true) → openComputerDoor(door, one.id, asked, onAct)
it("YC-ITWASME: That it was them is a press of its own, only where the computer offers it, and the plain yes never says it; breaks: letting the Mate in once makes a stranger's computer known", async () => {
  const signed: Array<boolean | undefined> = [];
  const row = (device?: string) => {
    const asked = {
      random: "r",
      numbers: [2],
      reasons: [],
      stopped: null,
      rights: {},
      end: {},
      ...(device === undefined ? {} : { device }),
    };
    return draw(
      <FixedNowContext value={3}>
        <ComputerDoorRow
          door={{
            key: "browser",
            nameOf: () => undefined,
            sign: (_computer, _asked, itWasMe) => {
              signed.push(itWasMe);
              return Promise.resolve(undefined);
            },
          }}
          entries={null}
          mateName="Juno"
          onAct={() => Promise.resolve({ took: true })}
          now={3}
          one={one("mac", macBook)}
          stands={{
            is: "closed",
            asked,
            reasons: [],
            stopped: undefined,
            gives: undefined,
            stranger: false,
          }}
        />
      </FixedNowContext>,
    ).root.findAllByType("button");
  };
  expect(row()).toHaveLength(1);
  const offered = row("laptop");
  expect(offered).toHaveLength(2);
  for (const button of offered) await act(async () => button.props.onClick({}));
  expect(signed).toEqual([false, true]);
});

// witness: apps/web/src/components/zerops/ZeropsComputerDetail.tsx | <Fold show={here && over !== undefined}> → <Fold show={false}>
it("YC-LOANOVERPAGE: A computer whose loan is over says so and where it is lent again, with no press for that, and what runs keeps its row; breaks: the page still offers the computer, or lends it itself", () => {
  const page = (runs: ReadonlyArray<object>) =>
    draw(
      <ComputerActivity
        level="programs"
        lines={undefined}
        mateName="Juno"
        onAct={() => Promise.resolve({ took: true })}
        one={lent({ kind: "work", at: 1, until: 2, over: 2 }, runs)}
        readPicture={() => Promise.resolve({ kind: "failed" })}
      />,
    );
  const quiet = page([]);
  expect(said(quiet)).toContain("No longer lent since");
  expect(said(quiet)).toContain("Lend it again at that Mac");
  expect(said(quiet)).not.toContain("Nothing running");
  expect(quiet.root.findAllByType("button")).toEqual([]);
  const runs = said(page([{}]));
  expect(runs).toContain("What runs finishes");
  expect(runs).toContain("Stop Rendering");
});
