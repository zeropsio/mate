import { MoneyFigure, MoneyRow } from "~/components/ui/money";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "money",
  name: "Money",
  imports: 'import { MoneyFigure, MoneyRow } from "~/components/ui/money";',
  controls: {
    size: { kind: "enum", options: ["figure", "row"], note: "a card's figure or a row's cost" },
    usd: { kind: "enum", options: ["0.03", "44.62", "1280.5"], note: "dollars" },
  },
  initial: { size: "figure", usd: "44.62" },
  render: ({ size, usd }) =>
    size === "figure" ? <MoneyFigure usd={Number(usd)} /> : <MoneyRow usd={Number(usd)} />,
  jsx: ({ size, usd }) =>
    jsxElement(size === "figure" ? "MoneyFigure" : "MoneyRow", { usd: Number(usd) }),
  usage: {
    do: ["Say a total as a card's figure and each part as a row's cost."],
    dont: ["Say $0 where billing did not answer: leave the cost out.", "Size money by hand."],
  },
});
