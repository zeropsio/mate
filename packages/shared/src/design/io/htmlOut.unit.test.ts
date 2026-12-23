import { expect, it } from "vite-plus/test";

import { htmlFile, htmlSnippet } from "./htmlOut.ts";

// witness: packages/shared/src/design/io/htmlOut.ts | const body = inert(input.body); → const body = input.body;
it("DIO-HTMLOUT: A screen exported as HTML is one file holding its compiled CSS, its theme and its body whole, and runs nothing; an element copied as HTML carries its CSS before it and no handler", () => {
  const file = htmlFile({
    title: "Home & more",
    css: ".p-8{padding:2rem}</style>",
    body: '<body class="p-8"><h1 onclick="steal()">Hi</h1><script>steal()</script></body>',
    theme: "dark",
  });
  expect(file).toContain('<html lang="en" data-theme="dark">');
  expect(file).toContain("<title>Home &amp; more</title>");
  expect(file).toContain("<style>\n.p-8{padding:2rem}<\\/style>\n</style>");
  expect(file).toContain('<body class="p-8"><h1>Hi</h1></body>');
  expect(file).not.toMatch(/<script|onclick/u);
  expect(htmlSnippet({ css: ".a{}", markup: '<a class="a" onmouseover=x()>Go</a>' })).toBe(
    '<style>\n.a{}\n</style>\n<a class="a">Go</a>\n',
  );
});
