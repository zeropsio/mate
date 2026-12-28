import { expect, it } from "vite-plus/test";

import { htmlFile, htmlSnippet } from "./htmlOut.ts";

// witness: packages/shared/src/design/io/htmlOut.ts | handedBody(inert(input.body), → handedBody(input.body,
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

// witness: packages/shared/src/design/io/htmlOut.ts |     const page = pageOf(address, (one) => way(one) !== null); →     const page = way(address) === null ? null : address;
it("DIO-HTMLWAYS: A way in an HTML page leads to the file of the page Play leads it to: past a place or a query on that page, and by an escaped name; breaks: a button to cart.html#total works in Play and is dropped from the downloaded page", () => {
  const files = new Map([
    ["cart.html", "cart.html"],
    ["my cart.html", "my-cart.html"],
  ]);
  const body = htmlFile({
    title: "Home",
    css: "",
    theme: null,
    body: '<body><button data-go="cart.html#total">Total</button><a href="cart.html?x=1#total">Cart</a><a href="my%20cart.html">Mine</a></body>',
    way: (to) => files.get(to) ?? null,
  });
  expect(body).toContain('<button data-go="cart.html">Total</button>');
  expect(body).toContain('<a href="cart.html#total">Cart</a>');
  expect(body).toContain('<a href="my-cart.html">Mine</a>');
});
