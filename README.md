# Trade Lens

Explore the markets. Discover the signals. Trade with insight.

Trade Lens is a stock market trading and analysis tool. Keep the stocks, indices, funds, currencies and crypto you follow in watchlists, with live prices, charts, indicators and signals, on desktop or phone.

## Highlights

- **Watchlists.** Make your own named lists, or browse the ready-made market lists (world indices, US technology, UK and European equities, ETFs, commodities, FX, crypto and more).
- **Live prices.** Each row shows the price, today's move and a sparkline, refreshed every minute. A price flashes green or red when it ticks, and a list can be sorted by its top gainers or losers. Each row also shows its relative strength: how it has done over three months against an index.
- **Search as you type.** Find an instrument by symbol or name. If it isn't in Trade Lens yet, the search looks it up on Yahoo Finance, and adding it makes it available to everyone.
- **Charts.** Price charts from one day to the full history, as a line or candlesticks, on a linear or log scale, with where the price sits in its day's and 52-week ranges, and key stats such as market cap, P/E and dividend.
- **Indicators.** Moving averages, Bollinger Bands, volume, RSI, MACD and volatility, plus a price and volume history table.
- **Signals.** Moving-average and MACD crossovers, RSI going overbought or oversold, closes outside the Bollinger Bands and unusual volume are marked on the chart. Watchlist rows are tagged when one happened in the last week, and **Recent signals** gathers every instrument in your watchlists that had one.
- **Compare with an index.** See whether an instrument is beating the market.
- **Bookmarks.** The address follows the list and instrument you have open, and Back and Forward work.
- **Settings that follow you.** Your name, colour theme, default chart range and indicators are saved to your account.
- **Installable.** Works on desktop and phone, and can be installed as an app from the browser.

Your watchlists, name and settings are private: only you can see or change them. The instrument catalogue and the market lists are shared.

Market data comes from Yahoo Finance's unofficial endpoints. It may be delayed, incomplete or unavailable. Signals describe what prices did, not what they'll do. Nothing here is investment advice.

## Quick start

You need Node.js and a Supabase project.

```bash
npm install
npm run dev        # http://localhost:5392/trade-lens/
```

Then set up the database, your account and the market-data function as described in [CONTRIBUTING.md](CONTRIBUTING.md#4-setting-up). Until that's done, the app opens on a notice saying Supabase isn't configured, or shows no prices.

## Controls

1. **Sign in** with the email and password of your Supabase account.
2. **Pick a list** on the left: your own under **Watchlists**, **Recent signals** under **Screens**, or a ready-made one under **Market lists**. To make a list, type a name at the bottom and choose **Create**.
3. **Add instruments** to one of your lists: type in the search box above it (or press **/** to jump to it), then choose **Add** next to a result. Instruments already in the list show **Added**.
4. **Sort a list** with **List order**, **Top gainers** or **Top losers** above its rows.
5. **Open an instrument** by choosing its row. Under the chart:
    - Pick a range from **1D** to **MAX**.
    - Switch **Candles**, **Log scale**, the indicators, **Signals** and the **History** table on and off.
    - Pick an index under **Compare with**. Type while the list is open to filter it, use ↑ and ↓ to move, Enter to choose and Escape to close.
    - Hover over the chart, or drag sideways on a phone, to read each bar's values.
6. **Go back** to the list with the back link or your browser's Back.
7. **Tidy up**: choose **×** on a row to take an instrument out of your list. **Rename** and **Delete** are next to the list's name. Market lists can't be changed.
8. **Settings** (the cog, top right):
    - **Account**: add or change your name.
    - **Theme**: choose Dark, Light, Terminal, Midnight, Paper or High contrast.
    - **Charts**: choose the range, indicators and comparison index charts open with.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the architecture, the database and how to contribute.

## License

[MIT](LICENSE)
