# Trade Lens

Explore the markets. Discover the signals. Trade with insight.

Trade Lens is a stock market trading and analysis tool. Keep the stocks, indices, funds, currencies and crypto you follow in watchlists, with live prices, charts, indicators and signals, on desktop or phone.

## Highlights

- **Watchlists.** Make your own named lists, or browse the ready-made market lists (world indices, US technology, UK and European equities, ETFs, commodities, FX, crypto and more).
- **Live prices.** Each row shows the price, today's move and a sparkline, refreshed every minute. A price flashes green or red when it ticks, and a list can be sorted by its top gainers, top losers or strongest against the market. Each row also shows its relative strength: how it has done over three months against an index. An index strip across the top shows the markets at a glance, and whether each is open; ‹ and › scroll it when it's wider than the screen.
- **Five views of a list.** **Quotes** (the rows), **Returns** (1D, 1W, 1M, 3M, YTD and 1Y, with the distance from the 52-week high, relative volume, relative strength and the ATR as a share of the price, all sortable), **Heatmap** (tiles tinted by the move), **Correlation** (how closely each pair's daily moves follow each other) and **Calendar** (each instrument's next earnings date, ex-dividend date and dividend yield). A breadth line shows how many are up today and above their 50- and 200-day averages, and **Export CSV** downloads the list.
- **Search as you type.** Find an instrument by symbol or name. If it isn't in Trade Lens yet, the search looks it up on Yahoo Finance, and adding it makes it available to everyone.
- **Charts.** Price charts from one day to the full history, as a line, candlesticks or Heikin-Ashi candles, on a linear or log scale, with where the price sits in its day's and 52-week ranges, and key stats such as market cap, P/E and dividend. A technical summary sums up where the price stands, in groups you can fold: performance (returns from a week to a year, the 52-week range, Sharpe ratio, and strength, beta and correlation against the market), trend (the 50- and 200-day averages, Supertrend, ADX, the latest signal), momentum (RSI, MACD, stochastic, rate of change), volatility (volatility, ATR, Bollinger Bands, largest drop) and volume (relative volume, MFI, Chaikin money flow). The price summary above it folds too. With a mouse, the price axis shows the level at the pointer, and dragging measures a move and draws its Fibonacci retracements (38.2%, 50%, 61.8%).
- **Indicators,** grouped as on charting sites:
    - **Trend:** simple and exponential moving averages (with the 200-day on daily charts and VWAP on 1D), Supertrend, parabolic SAR, ADX, support and resistance, and pivot points from the session before.
    - **Momentum:** RSI, MACD, stochastic, rate of change, a relative strength line against the first comparison, Williams %R and CCI.
    - **Volatility:** Bollinger Bands, Keltner and Donchian channels, ATR, historical volatility and drawdown.
    - **Volume:** volume, on-balance volume, money flow index, Chaikin money flow and accumulation/distribution.
    - Plus dividends and splits, seasonality (each calendar month's average move over the full history) and a price history table. **Help** describes what each one shows, and [Indicators and studies](#indicators-and-studies) below covers them in detail. The stats include the average true range and a volatility stop, and the next earnings date.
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
    - Switch studies on and off under **Indicators** (choose it to show them; on a phone they start folded, with what's on listed beside the title), grouped as **Chart** (**Candles**, **Heikin-Ashi**, **Log scale**, **Signals** with their track record and backtest, **Dividends**, the **History** and **Seasonality** tables), **Trend**, **Momentum**, **Volatility**, and **Volume**.
    - Add up to three comparisons under **Compare with**, from the indices and the list's instruments; **×** on one takes it off. Type while the list is open to filter it, use ↑ and ↓ to move, Enter to choose and Escape to close.
    - Hover over the chart, or drag sideways on a phone, to read each bar's values. With a mouse, drag across the chart to measure the move between two points, with its Fibonacci retracements.
    - Under **Your notes**, type a note (it saves as you go), or enter a price and choose **Mark price** to draw it on the chart.
6. **Go back** to the list with the back link or your browser's Back.
7. **Tidy up**: choose **×** on a row to take an instrument out of your list. **Rename** and **Delete** are next to the list's name. Market lists can't be changed.
8. **Settings** (the cog, top right):
    - **Account**: add or change your name.
    - **Locale**: your time zone (UTC to start with; type a name or an abbreviation such as EST to find it). It lists the main markets' zones, each with its abbreviation; if yours isn't there, pick one on the same clock. A quote's time shows on the exchange's clock with yours in brackets, e.g. "16:00 EST (21:00 UTC)"; times on charts and in the price history are in UTC. Pick a **Date format** there too: DD MMM YYYY to start with, or DD MMM YY, YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY or MMM DD, YYYY. Open charts and lists follow at once.
    - **Theme**: choose System (dark or light, as your device is set), Dark, Light, Terminal, Midnight, Paper or High contrast.
    - **Charts**: choose the range, indicators and up to three comparison indices charts open with (the first is also the benchmark for relative strength), and which groups of the technical summary start open (with none, the summary starts folded). The indicators are under a button per group, or found with **Search indicators**.
9. **Help** (the question mark, beside the cog) explains the index strip, lists the keyboard shortcuts, and describes each chart indicator, by group or by search.

## Indicators and studies

Switch these on under the chart, in the same groups as here. **Settings > Charts** picks the ones charts open with, and **Help** describes each one. Overlays are drawn over the price; the others get their own pane under the chart, which keeps the same time axis and hover readout. Numbers in brackets are the settings used, in bars: days on a daily chart, or the bar's length on others.

### Chart

| Study       | What it shows                                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Candles     | Each bar's open, high, low and close as a candlestick, in place of a line of closes.                                              |
| Heikin-Ashi | Candles averaged with the bar before, so runs of one colour show a trend. The hover readout keeps the real prices.                |
| Log scale   | Equal percentage moves take equal heights, which suits long ranges such as 5Y and MAX.                                            |
| Signals     | Marks the bars where an indicator crossed, flipped or diverged (see [Signals](#signals)), with their track record and a backtest. |
| Dividends   | Marks each dividend (D) and split (S) on its bar.                                                                                 |
| History     | A table of the range's bars, newest first: close, change and volume. Intraday times are in UTC.                                   |
| Seasonality | Each calendar month's average move over the full history, and how many years it ended higher. Needs at least two years of prices. |

### Trend

Which way the price is heading, and how strongly.

| Study                       | Where   | What it shows                                                                                               | How it's often read                                                              |
| --------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| SMA: simple moving averages | Overlay | The average close over 20, 50 and, on daily bars, 200 bars. On 1D, VWAP: the volume-weighted average price. | A price above its averages is in an uptrend; the 200-day is the long-term trend. |
| EMA: exponential averages   | Overlay | Averages over 20 and 50 bars that weight recent closes more, so they turn sooner.                           | As the SMAs, but quicker to react.                                               |
| Supertrend (10, 3)          | Overlay | A line 3 ATRs from the price that only moves with the trend; green under the price, red over it.            | It flips side when a close crosses it: a change of trend.                        |
| Parabolic SAR               | Overlay | Dots that trail the price as a stop, speeding up as the trend extends.                                      | The price reaching the dots flips them: stop and reverse.                        |
| ADX (14)                    | Pane    | How strong the trend is, whichever way, with +DI and −DI.                                                   | Above 25 is usually trending; whichever of +DI and −DI is higher leads.          |
| S/R: support and resistance | Overlay | The prices where this chart's swing highs and lows cluster.                                                 | Levels where the price has turned before, and may again.                         |
| Pivots                      | Overlay | The pivot P, first resistance R1 and first support S1, from the session before the latest.                  | Floor traders' levels for the day.                                               |

### Momentum

How fast the price is moving, and whether it's stretched.

| Study                    | Where | What it shows                                                                                     | How it's often read                                                                    |
| ------------------------ | ----- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| RSI (14)                 | Pane  | Recent gains against recent losses, from 0 to 100.                                                | Over 70 overbought, under 30 oversold.                                                 |
| MACD (12, 26, 9)         | Pane  | The gap between the 12- and 26-bar EMAs, its 9-bar signal line, and the histogram between them.   | Crossing the signal line marks momentum turning; crossing zero, the averages crossing. |
| Stochastic (14, 3)       | Pane  | Where the close sits in the last 14 bars' range (%K), from 0 to 100, with its 3-bar average (%D). | Over 80 overbought, under 20 oversold.                                                 |
| ROC: rate of change (12) | Pane  | The percentage move over the last 12 bars.                                                        | Above zero rising, below falling; its slope is the momentum.                           |
| RS line                  | Pane  | How far the price is ahead of or behind the first comparison since the chart's start, in percent. | Rising while it outperforms. Needs a comparison.                                       |
| Williams %R (14)         | Pane  | How far the close is below the 14-bar high, from 0 to −100.                                       | Above −20 overbought, below −80 oversold.                                              |
| CCI (20)                 | Pane  | The typical price's distance from its 20-bar average, in units of its usual deviation.            | Beyond ±100 is unusual.                                                                |

### Volatility

How much the price swings.

| Study                                  | Where   | What it shows                                                         | How it's often read                                           |
| -------------------------------------- | ------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| Bollinger Bands (20, 2)                | Overlay | A 20-bar average with bands 2 standard deviations either side.        | Narrow bands (a squeeze) often come before big moves.         |
| Keltner channels (20, 2)               | Overlay | A 20-bar EMA with bands 2 ATRs either side.                           | Smoother than Bollinger Bands.                                |
| Donchian channels (20)                 | Overlay | The highest high and lowest low of the last 20 bars.                  | A close outside the channel is a breakout.                    |
| ATR: average true range (14)           | Pane    | The average bar's range in price, gaps included.                      | A guide to how far away to put a stop.                        |
| Hist. vol.: historical volatility (20) | Pane    | The 20-bar standard deviation of daily moves, annualised, in percent. | Higher is riskier; compare it with the instrument's own past. |
| Drawdown                               | Pane    | How far each close is below the highest close so far, in percent.     | The depth and length of falls from a high.                    |

### Volume

Whether volume backs the moves. Indices and currencies often have no volume, and then these are empty.

| Study                          | Where   | What it shows                                                                            | How it's often read                                      |
| ------------------------------ | ------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Volume                         | Overlay | Shares traded each bar, green on an up close and red on a down one.                      | Moves on heavy volume carry more weight.                 |
| OBV: on-balance volume         | Pane    | A running total that adds the volume on up closes and takes it off on down ones.         | It often turns before the price.                         |
| MFI: money flow index (14)     | Pane    | RSI weighted by volume, from 0 to 100.                                                   | Over 80 overbought, under 20 oversold.                   |
| CMF: Chaikin money flow (20)   | Pane    | Volume weighted by where each close sits in its bar's range, over 20 bars, from −1 to 1. | Above 0 buying pressure, below 0 selling pressure.       |
| A/D: accumulation/distribution | Pane    | A running total of that weighted volume.                                                 | Rising while the price falls can mean buying underneath. |

### Signals

With **Signals** on, each of these is marked on the bar it happened, green for up and red for down. Hover over a mark for the details.

| Signal                | Up                                                               | Down                                                 |
| --------------------- | ---------------------------------------------------------------- | ---------------------------------------------------- |
| Moving averages       | Golden cross: the 20-bar SMA crosses above the 50-bar            | Death cross: the 20-bar SMA crosses below the 50-bar |
| 200-bar average       | A close crosses above the 200-bar SMA                            | A close crosses below it                             |
| MACD                  | MACD crosses above its signal line                               | MACD crosses below it                                |
| MACD zero line        | MACD crosses above zero                                          | MACD crosses below zero                              |
| RSI                   | RSI rises above 70 (overbought)                                  | RSI falls below 30 (oversold)                        |
| Bollinger Bands       | A close above the upper band                                     | A close below the lower band                         |
| 20-day breakouts      | A close above the highest close of the 20 bars before            | A close below the lowest                             |
| Supertrend flips      | Supertrend turns up                                              | Supertrend turns down                                |
| Trends starting (ADX) | ADX rises above 25 with +DI leading                              | ADX rises above 25 with −DI leading                  |
| Stochastic turns      | %K crosses above %D under 20                                     | %K crosses below %D over 80                          |
| RSI divergence        | A lower low in price on a higher RSI                             | A higher high in price on a lower RSI                |
| Bollinger squeeze     | The bands at their narrowest in 126 bars, close above the middle | The same, close below the middle                     |
| Volume spikes         | Volume at least twice its 20-bar average on an up bar            | The same on a down bar                               |
| Gaps                  | An open at least 1% above the bar before's high                  | An open at least 1% below the bar before's low       |

A signal is marked once, when it happens, not on every bar while it lasts. Watchlist rows are tagged with any signal in their last five daily bars, and the **Screener** gathers them. Under the chart:

- **Signal track record:** for each kind of signal on the chart, how many there were, the median move over the 20 bars after them, and how often the price was higher by then.
- **Signal backtest:** trading each kind long only, buying at the open after an up signal and selling at the open after the next down one, at 0.1% each way, against holding through the same bars. It shows the trades, the share that made money, the average and total return, the largest drop and the share of the time invested.

### Price and technical summaries

Under the chart, from the daily bars whatever range the chart shows. Each section and group folds; choose its title. **Settings > Charts** picks which parts of the technical summary start open on every chart.

- **Price summary:** where the price sits in its day's and 52-week ranges, and the key stats: open, high, low, market cap, volume, dividend, P/E, EPS, beta, next earnings and more, as the source has them. Below them are the ATR (14 days), the ATR as a share of the price, and a stop 2 ATRs under the price, a common volatility stop.
- **Technical summary:** where the price stands now, in groups:
    - **Performance:** the 1W, 1M, 3M, YTD and 1Y returns, the distance from the 52-week high and low, the Sharpe ratio over a year (return over risk), and against the benchmark (the first default comparison in Settings) its relative strength over three months, beta over a year (how much it moves with the market) and correlation over three months.
    - **Trend:** the price against its 50- and 200-day averages, Supertrend's side, ADX with whether it's trending and which way, and the latest signal with how long ago it was.
    - **Momentum:** RSI and the stochastic with their zones, MACD against its signal, and the 12-day rate of change.
    - **Volatility:** volatility over 20 days (annualised), the ATR as a share of the price, where the close sits against the Bollinger Bands (and whether they're squeezed), and the largest drop over a year.
    - **Volume:** today's volume against its 20-day average, MFI with its zone, and Chaikin money flow (buying or selling).

### Chart tools

- **Hover readout:** hover over the chart, or drag sideways on a phone, to read the bar's date, prices and every study's values. The panes follow the same bar.
- **Price tag and measure:** with a mouse, the price axis shows the level at the pointer and its distance from the latest close. Drag across the chart to measure a move (its change, bars and days) with its 38.2%, 50% and 61.8% Fibonacci retracements.
- **Compare with:** up to three indices or instruments from the list on the chart, with the price axis in percent from the start.
- **Marked prices:** prices you mark under **Your notes** are drawn across the chart.

These describe what prices did, not what they'll do. Nothing here is investment advice.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the architecture, the database and how to contribute.

## License

[MIT](LICENSE)
