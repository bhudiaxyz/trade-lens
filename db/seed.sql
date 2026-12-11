-- Sample instruments for the shared catalogue, and optionally sample watchlists of them for one user.
-- Run in the Supabase SQL editor after db/schema.sql. For the watchlists, sign up in the app first and put that
-- account's email in `seed_email` below; leave it NULL to seed only the instruments.
-- Re-runnable: rows that already exist are left as they are. Each instrument is in at most one watchlist.

DO $$
DECLARE
    seed_email CONSTANT TEXT := NULL;
    me UUID := (SELECT id FROM auth.users WHERE email = seed_email);
BEGIN
    IF seed_email IS NOT NULL AND me IS NULL THEN
        RAISE EXCEPTION 'seed.sql: no auth user with email %; sign up first, then set seed_email', seed_email;
    END IF;

    -- Exchange '' where not recorded (indices, and listings whose venue isn't known yet). Kept in a temporary
    -- table so the watchlists below match on symbol and exchange: the shared catalogue can list a symbol twice.
    CREATE TEMPORARY TABLE seed_instrument ON COMMIT DROP AS
    SELECT * FROM (VALUES
        ('DJI',    '^DJI',      '',        'index', 'Dow Jones Industrial Average'),
        ('SPX',    '^GSPC',     '',        'index', 'S&P 500'),
        ('COMP',   '^IXIC',     '',        'index', 'Nasdaq Composite'),
        ('000001', '000001.SS', '',        'index', 'SSE Composite Index'),
        ('DAX',    '^GDAXI',    '',        'index', 'DAX'),
        ('HSI',    '^HSI',      '',        'index', 'Hang Seng Index'),
        ('MCX',    '^FTMC',     '',        'index', 'FTSE 250 Index'),
        ('NDX',    '^NDX',      '',        'index', 'Nasdaq-100'),
        ('N225',   '^N225',     '',        'index', 'Nikkei 225'),
        ('NIFTY',  '^NSEI',     '',        'index', 'NIFTY 50'),
        ('NMX',    '^FTLC',     '',        'index', 'FTSE 350 Index'),
        ('PX1',    '^FCHI',     '',        'index', 'CAC 40'),
        ('RUA',    '^RUA',      '',        'index', 'Russell 3000 Index'),
        ('RUI',    '^RUI',      '',        'index', 'Russell 1000 Index'),
        ('RUT',    '^RUT',      '',        'index', 'Russell 2000 Index'),
        ('SENSEX', '^BSESN',    '',        'index', 'BSE SENSEX'),
        ('UKX',    '^FTSE',     '',        'index', 'FTSE 100 Index'),
        ('VIX',    '^VIX',      '',        'index', 'VIX'),
        -- STOXX Europe 600 sector indices.
        ('SX3P',   NULL,        '',        'index', 'Consumer Staples'),
        ('SX6P',   NULL,        '',        'index', 'Utilities'),
        ('SX8P',   NULL,        '',        'index', 'Technology'),
        ('SXAP',   NULL,        '',        'index', 'Consumer Discretionary'),
        ('SXDP',   NULL,        '',        'index', 'Health Care'),
        ('SXEP',   NULL,        '',        'index', 'Energy'),
        ('SXFP',   NULL,        '',        'index', 'Financials'),
        ('SXKP',   NULL,        '',        'index', 'Communications'),
        ('SXNP',   NULL,        '',        'index', 'Industrials'),
        ('SXPP',   NULL,        '',        'index', 'Materials'),
        ('2222',   '2222.SR',   'TADAWUL', 'stock', 'Saudi Arabian Oil Co'),
        ('AAPL',   NULL,        'NASDAQ',  'stock', 'Apple Inc'),
        ('AMD',    NULL,        'NASDAQ',  'stock', 'Advanced Micro Devices Inc'),
        ('AMZN',   NULL,        'NASDAQ',  'stock', 'Amazon.com Inc'),
        ('ANT',    NULL,        '',        'stock', 'Anthropic, PBC'),
        ('AVGO',   NULL,        'NASDAQ',  'stock', 'Broadcom Inc'),
        ('AXP',    NULL,        'NYSE',    'stock', 'American Express Co'),
        ('BABA',   NULL,        'NYSE',    'stock', 'Alibaba Group Holding Ltd - ADR'),
        ('BAC',    NULL,        'NYSE',    'stock', 'Bank of America Corporation'),
        ('BARC',   'BARC.L',    'LSE',     'stock', 'Barclays PLC'),
        ('BP',     'BP.L',      'LSE',     'stock', 'BP plc'),
        ('BRK.A',  'BRK-A',     'NYSE',    'stock', 'Berkshire Hathaway Inc Class A'),
        ('C',      NULL,        'NYSE',    'stock', 'Citigroup Inc.'),
        ('DELL',   NULL,        'NYSE',    'stock', 'Dell Technologies Inc'),
        ('DIS',    NULL,        'NYSE',    'stock', 'Walt Disney Co'),
        ('EBAY',   NULL,        'NASDAQ',  'stock', 'eBay Inc'),
        ('GOOG',   NULL,        'NASDAQ',  'stock', 'Alphabet Inc Class C'),
        ('GOOGL',  NULL,        'NASDAQ',  'stock', 'Alphabet Inc Class A'),
        ('GS',     NULL,        'NYSE',    'stock', 'The Goldman Sachs Group, Inc.'),
        ('HSBA',   'HSBA.L',    'LSE',     'stock', 'HSBC Holdings plc'),
        ('IGG',    'IGG.L',     'LSE',     'stock', 'IG Group Holdings PLC'),
        ('INTC',   NULL,        'NASDAQ',  'stock', 'Intel Corp'),
        ('JNJ',    NULL,        'NYSE',    'stock', 'Johnson & Johnson'),
        ('JPM',    NULL,        'NYSE',    'stock', 'JPMorgan Chase & Co.'),
        ('LCID',   NULL,        'NASDAQ',  'stock', 'Lucid Group Inc'),
        ('LLOY',   'LLOY.L',    'LSE',     'stock', 'Lloyds Banking Group PLC'),
        ('MA',     NULL,        'NYSE',    'stock', 'Mastercard Inc'),
        ('META',   NULL,        'NASDAQ',  'stock', 'Meta Platforms Inc'),
        ('MS',     NULL,        'NYSE',    'stock', 'Morgan Stanley'),
        ('MSFT',   NULL,        'NASDAQ',  'stock', 'Microsoft Corp'),
        ('NDAQ',   NULL,        'NASDAQ',  'stock', 'Nasdaq Inc'),
        ('NFLX',   NULL,        'NASDAQ',  'stock', 'Netflix Inc'),
        ('NVDA',   NULL,        'NASDAQ',  'stock', 'NVIDIA Corp'),
        ('ORCL',   NULL,        'NYSE',    'stock', 'Oracle Corp'),
        ('PLTR',   NULL,        'NASDAQ',  'stock', 'Palantir Technologies Inc'),
        ('QCOM',   NULL,        'NASDAQ',  'stock', 'Qualcomm Inc'),
        ('RBLX',   NULL,        'NYSE',    'stock', 'Roblox Corp'),
        ('SHEL',   'SHEL.L',    'LSE',     'stock', 'Shell PLC'),
        ('SNOW',   NULL,        'NYSE',    'stock', 'Snowflake Inc'),
        ('SPCX',   NULL,        '',        'stock', 'Space Exploration Technologies Corp'),
        ('SPOT',   NULL,        'NYSE',    'stock', 'Spotify Technology SA'),
        ('TSLA',   NULL,        'NASDAQ',  'stock', 'Tesla Inc'),
        ('TSM',    NULL,        'NYSE',    'stock', 'Taiwan Semiconductor Manufacturing Co Ltd'),
        ('V',      NULL,        'NYSE',    'stock', 'Visa Inc'),
        ('WMT',    NULL,        'NASDAQ',  'stock', 'Walmart Inc'),
        ('XOM',    NULL,        'NYSE',    'stock', 'Exxon Mobil Corp')
    ) AS s (symbol, symbol_alt, exchange, kind, name);

    INSERT INTO trade_lens.instrument (symbol, symbol_alt, exchange, kind, name)
    SELECT symbol, symbol_alt, exchange, kind, name FROM seed_instrument
    ON CONFLICT DO NOTHING;

    IF me IS NULL THEN
        RETURN;
    END IF;

    -- Watchlists hang off the profile; schema.sql makes one for every account, but don't depend on the order run.
    INSERT INTO trade_lens.user_profile (user_id) VALUES (me) ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO trade_lens.watchlist (user_id, name) VALUES
        (me, 'Indices'), (me, 'Equity sectors'), (me, 'US Tech'), (me, 'Financials'), (me, 'Energy')
    ON CONFLICT (user_id, name) DO NOTHING;

    INSERT INTO trade_lens.watchlist_item (watchlist_id, instrument_id)
    SELECT w.id, i.id
    FROM (VALUES
        ('Indices', ARRAY['DJI', 'SPX', 'COMP', '000001', 'DAX', 'HSI', 'MCX', 'NDX', 'N225', 'NIFTY', 'NMX', 'PX1',
                          'RUA', 'RUI', 'RUT', 'SENSEX', 'UKX', 'VIX']),
        ('Equity sectors', ARRAY['SX3P', 'SX6P', 'SX8P', 'SXAP', 'SXDP', 'SXEP', 'SXFP', 'SXKP', 'SXNP', 'SXPP']),
        ('US Tech', ARRAY['AAPL', 'AMD', 'AMZN', 'AVGO', 'DELL', 'GOOG', 'GOOGL', 'INTC', 'META', 'MSFT', 'NFLX',
                          'NVDA', 'ORCL', 'PLTR', 'QCOM', 'SNOW']),
        ('Financials', ARRAY['AXP', 'BAC', 'BARC', 'C', 'GS', 'HSBA', 'IGG', 'JPM', 'LLOY', 'MA', 'MS', 'V']),
        ('Energy', ARRAY['2222', 'BP', 'SHEL', 'XOM'])
    ) AS s (watchlist, symbols)
    CROSS JOIN LATERAL unnest(s.symbols) AS sym
    JOIN trade_lens.watchlist w ON w.user_id = me AND w.name = s.watchlist
    JOIN seed_instrument si ON si.symbol = sym
    JOIN trade_lens.instrument i ON i.symbol = si.symbol AND i.exchange = si.exchange
    ON CONFLICT (watchlist_id, instrument_id) DO NOTHING;
END
$$;
