# Trade Lens

Explore the markets. Discover the signals. Trade with insight.

Trade Lens is a stock market trading and analysis tool. Today it keeps your watchlists, the stocks and indices you follow in named groups, with live prices and charts. Analysis and signals are on the way.

## Features

- Sign in with your email and password.
- Create, rename and delete watchlists.
- See each instrument's price, today's move and a sparkline, refreshed every minute, as is an open chart.
- Open an instrument for its price chart (1D to MAX) and key stats such as market cap, P/E and dividend.
- Add moving averages, Bollinger Bands, volume, RSI, MACD and volatility to a chart, or show its price and volume history as a table.
- See signals on the chart: moving-average and MACD crossovers, RSI going overbought or oversold, closes outside the Bollinger Bands and unusual volume. Watchlist rows are tagged when one happened in the last week.
- Hover over a chart for each bar's date, close and indicator values, marked on the price chart and every indicator pane together.
- Compare an instrument with an index on its chart, to see whether it's beating the market.
- Bookmark a watchlist or an instrument: the address changes as you move around, and Back and Forward work.
- Search a shared catalogue of stocks and indices by symbol or name, and add them to a watchlist.
- Remove an instrument from a watchlist without losing it from the catalogue.
- Add your name to your account, under Settings. It's private to you.
- Dark or Light theme, the default chart range and the default indicators, under Settings. Your choices are saved to your account, so they follow you to other devices.
- Works on desktop and phone, and can be installed as an app from the browser.

Your watchlists are private: only you can see or change them once signed in.

Market data comes from Yahoo Finance's unofficial endpoints. It may be delayed, incomplete or unavailable. Signals describe what prices did, not what they'll do. Nothing here is investment advice.

## Getting started

You need Node.js and a Supabase project.

```bash
npm install
npm run dev        # http://localhost:5392/trade-lens/
```

Then set up the database and your account as described in [CONTRIBUTING.md](CONTRIBUTING.md#supabase-setup). Without these values the app opens on a notice saying Supabase isn't configured.

When you update Trade Lens, re-run `db/schema.sql` and then `db/supabase-anon.sql` in the Supabase SQL editor. Your watchlists are kept.

Prices come from a Supabase Edge Function, which you deploy once (and again whenever it changes):

```bash
npx supabase login
npm run functions:deploy -- --project-ref <ref>
```

`<ref>` is the ID at the start of your project URL (`https://<ref>.supabase.co`), not the project's name. Until the function is deployed, prices don't load and the browser console shows a CORS error.

`npm run build` makes a static site in `dist/`; pushes to `main` deploy it to GitHub Pages.

## Usage

1. Sign in with the email and password of your Supabase account.
2. Pick a watchlist on the left, or type a name under it and choose **Create**.
3. Search for a symbol or name above the list, and choose **Add** next to a result.
4. Choose an instrument to open its chart and stats. Pick a range under the chart, and switch indicators, signals or the History table on and off below that. Pick an index under **Compare with** to see the instrument against it. Choose the back link (or your browser's Back) to return to the list.
5. Choose **×** on a row to take an instrument out of the list. **Rename** and **Delete** are next to the list's name.
6. Open Settings (the cog, top right) to see who you're signed in as. Choose **Account** to add or change your name, **Theme** to switch between Dark and Light, or **Charts** to choose the range and indicators charts open with.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
