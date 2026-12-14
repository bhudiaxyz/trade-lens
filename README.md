# Trade Lens

Explore the markets. Discover the signals. Trade with insight.

Trade Lens is a stock market trading and analysis tool. Keep the stocks, indices, funds, currencies and crypto you follow in watchlists, with live prices, charts, indicators and signals, on desktop or phone.

## Highlights

- **Watchlists.** Make your own named lists, or browse the ready-made market lists (world indices, US technology, UK and European equities, ETFs, commodities, FX, crypto and more).
- **Live prices.** Each row shows the price, today's move and a sparkline, refreshed every minute. A price flashes green or red when it ticks, and a list can be sorted by its top gainers, top losers or strongest against the market. Each row also shows its relative strength: how it has done over three months against an index. An index strip across the top shows the markets at a glance, and whether each is open; ‹ and › scroll it when it's wider than the screen.
- **Five views of a list.** **Quotes** (the rows), **Returns** (1D, 1W, 1M, 3M, YTD and 1Y, with the distance from the 52-week high, relative volume, relative strength and the ATR as a share of the price, all sortable), **Heatmap** (tiles tinted by the move), **Correlation** (how closely each pair's daily moves follow each other) and **Calendar** (each instrument's next earnings date, ex-dividend date and dividend yield). A breadth line shows how many are up today and above their 50- and 200-day averages, and **Export CSV** downloads the list.
- **Search as you type.** Find an instrument by symbol or name. If it isn't in Trade Lens yet, the search looks it up on Yahoo Finance, and adding it makes it available to everyone.
- **Charts.** Price charts from one day to the full history, as a line, candlesticks or Heikin-Ashi candles, on a linear or log scale, with where the price sits in its day's and 52-week ranges, and key stats such as market cap, P/E and dividend. A technical summary sums up where the price stands: against its 50- and 200-day averages, its RSI and MACD, its volatility, largest drop and Sharpe ratio over the year, and its beta and correlation against the market. With a mouse, the price axis shows the level at the pointer, and dragging measures a move and draws its Fibonacci retracements (38.2%, 50%, 61.8%).
- **Indicators,** grouped as on charting sites:
    - **Trend:** simple and exponential moving averages (with the 200-day on daily charts and VWAP on 1D), Supertrend, parabolic SAR, ADX, support and resistance, and pivot points from the session before.
    - **Momentum:** RSI, MACD, stochastic, rate of change, a relative strength line against the first comparison, Williams %R and CCI.
    - **Volatility:** Bollinger Bands, Keltner and Donchian channels, ATR, historical volatility and drawdown.
    - **Volume and money flow:** volume, on-balance volume, money flow index, Chaikin money flow and accumulation/distribution.
    - Plus dividends and splits, seasonality (each calendar month's average move over the full history) and a price history table. **Help** describes what each one shows. The stats include the average true range and a volatility stop, and the next earnings date.
- **Signals.** Moving-average and MACD crossovers, closes crossing the 200-bar average, MACD crossing zero, trends starting (ADX rising through 25), RSI going overbought or oversold, closes outside the Bollinger Bands, 20-day breakouts, Supertrend flips, stochastic turns, RSI divergences, Bollinger squeezes, unusual volume and price gaps are marked on the chart, with a track record of what followed each kind and a backtest of trading each one (buy after an up signal, sell after the next down one, against holding). Watchlist rows are tagged when one happened in the last week, and the **Screener** gathers every instrument in your watchlists that had one, is near a 52-week high or low, or leads on relative strength, filtered by the screens you pick; **Curated lists too** scans the market lists as well.
- **Compare.** Put up to three indices or instruments from the list on the chart, to see whether it's beating the market or its peers. The price axis then reads in percent from the start.
- **Your notes.** Keep a note on any instrument, and mark prices that are drawn on its chart as lines.
- **Bookmarks.** The address follows the list and instrument you have open, and Back and Forward work.
- **Settings that follow you.** Your name, colour theme, default chart range and indicators are saved to your account.
- **Installable.** Works on desktop and phone, and can be installed as an app from the browser.

Your watchlists, notes, marked prices, name and settings are private: only you can see or change them. The instrument catalogue and the market lists are shared.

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
2. **Pick a list** on the left: your own under **Watchlists**, the **Screener** under **Screens** (pick screens above it to narrow it down), or a ready-made one under **Market lists**. To make a list, type a name at the bottom and choose **Create**.
3. **Add instruments** to one of your lists: type in the search box above it (or press **/** to jump to it), then choose **Add** next to a result. Instruments already in the list show **Added**.
4. **See a list your way**: switch between **Quotes**, **Returns**, **Heatmap**, **Correlation** and **Calendar** above it. Sort the quotes with **List order**, **Top gainers**, **Top losers** or **Strongest**, or the returns by choosing a column's heading. **Export CSV** downloads the list. Press **j** and **k** to open the next and previous instrument.
5. **Open an instrument** by choosing its row. Under the chart:
    - Pick a range from **1D** to **MAX** (1D, 5D, 1M, 6M, YTD, 1Y, 2Y, 3Y, 5Y; or press **1** to **9**, and **0** for MAX); press **c** for candles.
    - Switch studies on and off, grouped as **Chart** (**Candles**, **Heikin-Ashi**, **Log scale**, **Signals** with their track record and backtest, **Dividends**, the **History** and **Seasonality** tables), **Trend**, **Momentum**, **Volatility**, and **Volume & money flow**.
    - Add up to three comparisons under **Compare with**, from the indices and the list's instruments; **×** on one takes it off. Type while the list is open to filter it, use ↑ and ↓ to move, Enter to choose and Escape to close.
    - Hover over the chart, or drag sideways on a phone, to read each bar's values. With a mouse, drag across the chart to measure the move between two points, with its Fibonacci retracements.
    - Under **Your notes**, type a note (it saves as you go), or enter a price and choose **Mark price** to draw it on the chart.
6. **Go back** to the list with the back link or your browser's Back.
7. **Tidy up**: choose **×** on a row to take an instrument out of your list. **Rename** and **Delete** are next to the list's name. Market lists can't be changed.
8. **Settings** (the cog, top right):
    - **Account**: add or change your name.
    - **Locale**: your time zone (UTC to start with; type a name or an abbreviation such as EST to find it). It lists the main markets' zones, each with its abbreviation; if yours isn't there, pick one on the same clock. A quote's time shows on the exchange's clock with yours in brackets, e.g. "16:00 EST (21:00 UTC)"; times on charts and in the price history are in UTC. Pick a **Date format** there too: DD MMM YYYY to start with, or DD MMM YY, YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY or MMM DD, YYYY. Open charts and lists follow at once.
    - **Theme**: choose Dark, Light, Terminal, Midnight, Paper or High contrast.
    - **Charts**: choose the range, indicators and up to three comparison indices charts open with (the first is also the benchmark for relative strength). The indicators are under a button per group, or found with **Search indicators**.
9. **Help** (the question mark, beside the cog) explains the index strip, lists the keyboard shortcuts, and describes each chart indicator, by group or by search.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the architecture, the database and how to contribute.

## License

[MIT](LICENSE)
