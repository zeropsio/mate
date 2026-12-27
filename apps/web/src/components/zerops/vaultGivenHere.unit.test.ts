// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { useGivenHere } from "./vault/useGivenHere";

type Asked = Parameters<typeof useGivenHere>[0];

const asked: Asked = {
  requestId: "ask-1",
  ask: {
    key: "SMTP_PASSWORD",
    environment: { kind: "production", name: "Production" },
  },
  record: { state: "open", answer: null },
};
const byRecipe: Asked["record"] = { state: "declined", answer: { recipe: true } };

// witness: apps/web/src/components/zerops/vault/useGivenHere.ts | const closed = away ? recordNow?.(requestId) : null; → const closed = away && typed ? null : null;
it("MN-GIVEN-AWAY: Where a list draws the next ask in a closed one's place, a notice names the variable whose typed value went with the card, why nobody asks for it, and never the value; a write under way is told once it ends; the person's own leaving, with the ask still open, and their own answer say nothing; breaks: a secret typed in Needs you vanishes with its card and the person believes it was saved", async () => {
  type Given = ReturnType<typeof useGivenHere>;
  const card = async (
    closed: Asked["record"],
    before: (given: Given) => void,
    after?: (given: Given) => void,
  ) => {
    const said: unknown[] = [];
    const tell = (notice: unknown) => said.push(notice);
    let given!: Given;
    const recordNow = () => closed;
    const Card = () => {
      given = useGivenHere(asked, recordNow, tell);
      return null;
    };
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(Card)));
    await act(async () => before(given));
    await act(async () => root.unmount());
    const atOnce = said.length;
    after?.(given);
    return { atOnce, said };
  };
  const notSaved = {
    type: "warning",
    title: "SMTP_PASSWORD isn't asked for any more",
    description:
      "The value you gave wasn't saved. A merged change gives it: it comes with the next release.",
  };
  expect((await card(byRecipe, (given) => given.typed(true))).said).toEqual([notSaved]);
  expect((await card(byRecipe, () => undefined)).said).toEqual([]);
  expect((await card(asked.record, (given) => given.typed(true))).said).toEqual([]);
  const saving = (given: Given) => {
    given.typed(true);
    given.began("save");
  };
  expect(
    await card(byRecipe, saving, (given) => {
      given.wrote("refused");
      given.ended(false);
    }),
  ).toEqual({ atOnce: 0, said: [notSaved] });
  const own = { state: "saved", answer: null };
  const saved = (given: Given) => {
    saving(given);
    given.wrote("saved");
    given.ended(true);
  };
  expect((await card(own, saved)).said).toEqual([]);
});
