const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Weather Wizard</title>
    <style>
      body {
        margin: 0;
        background: linear-gradient(145deg, #f8ebd1, #eacdaf);
        color: #38281d;
        font:
          14px system-ui,
          sans-serif;
      }

      main {
        padding: 18px 22px;
      }

      header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
      }

      h1 {
        margin: 0;
        font:
          600 26px Georgia,
          serif;
      }

      p {
        margin-block: 4px 0;
      }

      ul {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        padding: 0;
        list-style: none;
      }

      li {
        display: grid;
        gap: 5px;
        padding: 10px;
        border: 1px solid #d5b894;
        border-radius: 9px;
        background: #fffaf0a6;
      }

      .temperature {
        font-size: 19px;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <h1>Weather Wizard</h1>
        <span>Prague</span>
      </header>
      <p>8° · Partly cloudy</p>
      <ul aria-label="Three-day forecast">
        <li><b>Today</b><span class="temperature">8°</span><span>Rain 10% · Wind 9 km/h</span></li>
        <li>
          <b>Friday</b><span class="temperature">6°</span><span>Rain 60% · Wind 15 km/h</span>
        </li>
        <li>
          <b>Saturday</b><span class="temperature">7°</span><span>Rain 25% · Wind 11 km/h</span>
        </li>
      </ul>
    </main>
  </body>
</html>`;

export const detailFrameUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
