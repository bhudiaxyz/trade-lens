-- The shared catalogue's instruments and its curated catalogue watchlists, and optionally sample watchlists for one
-- user. Run in the Supabase SQL editor after db/schema.sql. For the sample watchlists, sign up in the app first and
-- put that account's email in `seed_email` below; leave it NULL to seed only the catalogue.
-- Re-runnable: seeded instruments are updated in place, keeping their ids (and so every user's watchlist items);
-- instruments users added are left alone. Each instrument is in at most one of the sample watchlists.

DO $$
DECLARE
    seed_email CONSTANT TEXT := NULL;
    me UUID := (SELECT id FROM auth.users WHERE email = seed_email);
BEGIN
    IF seed_email IS NOT NULL AND me IS NULL THEN
        RAISE EXCEPTION 'seed.sql: no auth user with email %; sign up first, then set seed_email', seed_email;
    END IF;

    -- ============== trade_lens.instrument ==============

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
        ('SPOT',   NULL,        'NYSE',    'stock', 'Spotify Technology SA'),
        ('TSLA',   NULL,        'NASDAQ',  'stock', 'Tesla Inc'),
        ('TSM',    NULL,        'NYSE',    'stock', 'Taiwan Semiconductor Manufacturing Co Ltd'),
        ('V',      NULL,        'NYSE',    'stock', 'Visa Inc'),
        ('WMT',    NULL,        'NASDAQ',  'stock', 'Walmart Inc'),
        ('XOM',    NULL,        'NYSE',    'stock', 'Exxon Mobil Corp'),
        -- Additional globally traded instruments (representative catalogue; vendor symbols may differ).
        ('ABBV'    , NULL              , 'NYSE'            , 'stock', 'AbbVie Inc'),
        ('ABNB'    , NULL              , 'NYSE'            , 'stock', 'Airbnb Inc'),
        ('ADBE'    , NULL              , 'NASDAQ'          , 'stock', 'Adobe Inc'),
        ('ADI'     , NULL              , 'NASDAQ'          , 'stock', 'Analog Devices Inc'),
        ('ADP'     , NULL              , 'NYSE'            , 'stock', 'Automatic Data Processing Inc'),
        ('ADSK'    , NULL              , 'NASDAQ'          , 'stock', 'Autodesk Inc'),
        ('AIG'     , NULL              , 'NYSE'            , 'stock', 'American International Group Inc'),
        ('AMAT'    , NULL              , 'NASDAQ'          , 'stock', 'Applied Materials Inc'),
        ('AMGN'    , NULL              , 'NYSE'            , 'stock', 'Amgen Inc'),
        ('AMT'     , NULL              , 'NYSE'            , 'stock', 'American Tower Corp'),
        ('ANET'    , NULL              , 'NASDAQ'          , 'stock', 'Arista Networks Inc'),
        ('APH'     , NULL              , 'NYSE'            , 'stock', 'Amphenol Corp'),
        ('APP'     , NULL              , 'NASDAQ'          , 'stock', 'AppLovin Corp'),
        ('ARM'     , NULL              , 'NASDAQ'          , 'stock', 'Arm Holdings plc ADR'),
        ('ASML'    , NULL              , 'NASDAQ'          , 'stock', 'ASML Holding NV ADR'),
        ('AXON'    , NULL              , 'NYSE'            , 'stock', 'Axon Enterprise Inc'),
        ('BA'      , NULL              , 'NYSE'            , 'stock', 'Boeing Co'),
        ('BIDU'    , NULL              , 'NASDAQ'          , 'stock', 'Baidu Inc ADR'),
        ('BK'      , NULL              , 'NYSE'            , 'stock', 'Bank of New York Mellon Corp'),
        ('BLK'     , NULL              , 'NYSE'            , 'stock', 'BlackRock Inc'),
        ('BMY'     , NULL              , 'NYSE'            , 'stock', 'Bristol Myers Squibb Co'),
        ('COST'    , NULL              , 'NASDAQ'          , 'stock', 'Costco Wholesale Corp'),
        ('CRM'     , NULL              , 'NYSE'            , 'stock', 'Salesforce Inc'),
        ('CRWD'    , NULL              , 'NASDAQ'          , 'stock', 'CrowdStrike Holdings Inc'),
        ('CSCO'    , NULL              , 'NASDAQ'          , 'stock', 'Cisco Systems Inc'),
        ('CVX'     , NULL              , 'NYSE'            , 'stock', 'Chevron Corp'),
        ('DASH'    , NULL              , 'NASDAQ'          , 'stock', 'DoorDash Inc'),
        ('DDOG'    , NULL              , 'NASDAQ'          , 'stock', 'Datadog Inc'),
        ('DE'      , NULL              , 'NYSE'            , 'stock', 'Deere & Co'),
        ('DUK'     , NULL              , 'NYSE'            , 'stock', 'Duke Energy Corp'),
        ('EMR'     , NULL              , 'NYSE'            , 'stock', 'Emerson Electric Co'),
        ('F'       , NULL              , 'NYSE'            , 'stock', 'Ford Motor Co'),
        ('FCX'     , NULL              , 'NYSE'            , 'stock', 'Freeport-McMoRan Inc'),
        ('FDX'     , NULL              , 'NYSE'            , 'stock', 'FedEx Corp'),
        ('GE'      , NULL              , 'NYSE'            , 'stock', 'GE Aerospace'),
        ('GILD'    , NULL              , 'NYSE'            , 'stock', 'Gilead Sciences Inc'),
        ('GM'      , NULL              , 'NYSE'            , 'stock', 'General Motors Co'),
        ('HD'      , NULL              , 'NYSE'            , 'stock', 'Home Depot Inc'),
        ('HON'     , NULL              , 'NYSE'            , 'stock', 'Honeywell International Inc'),
        ('IBM'     , NULL              , 'NYSE'            , 'stock', 'International Business Machines Corp'),
        ('ISRG'    , NULL              , 'NYSE'            , 'stock', 'Intuitive Surgical Inc'),
        ('KO'      , NULL              , 'NYSE'            , 'stock', 'Coca-Cola Co'),
        ('LIN'     , NULL              , 'NYSE'            , 'stock', 'Linde plc'),
        ('LLY'     , NULL              , 'NYSE'            , 'stock', 'Eli Lilly and Co'),
        ('LOW'     , NULL              , 'NYSE'            , 'stock', 'Lowe''s Companies Inc'),
        ('LULU'    , NULL              , 'NYSE'            , 'stock', 'Lululemon Athletica Inc'),
        ('MCD'     , NULL              , 'NYSE'            , 'stock', 'McDonald''s Corp'),
        ('MDLZ'    , NULL              , 'NYSE'            , 'stock', 'Mondelez International Inc'),
        ('MMM'     , NULL              , 'NYSE'            , 'stock', '3M Co'),
        ('MO'      , NULL              , 'NYSE'            , 'stock', 'Altria Group Inc'),
        ('MRK'     , NULL              , 'NYSE'            , 'stock', 'Merck & Co Inc'),
        ('MSTR'    , NULL              , 'NASDAQ'          , 'stock', 'Strategy Inc'),
        ('NEE'     , NULL              , 'NYSE'            , 'stock', 'NextEra Energy Inc'),
        ('NEM'     , NULL              , 'NYSE'            , 'stock', 'Newmont Corp'),
        ('NKE'     , NULL              , 'NASDAQ'          , 'stock', 'NIKE Inc'),
        ('NOW'     , NULL              , 'NASDAQ'          , 'stock', 'ServiceNow Inc'),
        ('NOC'     , NULL              , 'NYSE'            , 'stock', 'Northrop Grumman Corp'),
        ('PANW'    , NULL              , 'NASDAQ'          , 'stock', 'Palo Alto Networks Inc'),
        ('PEP'     , NULL              , 'NYSE'            , 'stock', 'PepsiCo Inc'),
        ('PFE'     , NULL              , 'NYSE'            , 'stock', 'Pfizer Inc'),
        ('PG'      , NULL              , 'NYSE'            , 'stock', 'Procter & Gamble Co'),
        ('PM'      , NULL              , 'NYSE'            , 'stock', 'Philip Morris International Inc'),
        ('PYPL'    , NULL              , 'NYSE'            , 'stock', 'PayPal Holdings Inc'),
        ('RTX'     , NULL              , 'NYSE'            , 'stock', 'RTX Corp'),
        ('SBUX'    , NULL              , 'NYSE'            , 'stock', 'Starbucks Corp'),
        ('SCHW'    , NULL              , 'NYSE'            , 'stock', 'Charles Schwab Corp'),
        ('SHOP'    , NULL              , 'NASDAQ'          , 'stock', 'Shopify Inc'),
        ('SMCI'    , NULL              , 'NASDAQ'          , 'stock', 'Super Micro Computer Inc'),
        ('T'       , NULL              , 'NYSE'            , 'stock', 'AT&T Inc'),
        ('TMUS'    , NULL              , 'NASDAQ'          , 'stock', 'T-Mobile US Inc'),
        ('TMO'     , NULL              , 'NYSE'            , 'stock', 'Thermo Fisher Scientific Inc'),
        ('UBER'    , NULL              , 'NASDAQ'          , 'stock', 'Uber Technologies Inc'),
        ('UNH'     , NULL              , 'NYSE'            , 'stock', 'UnitedHealth Group Inc'),
        ('UPS'     , NULL              , 'NYSE'            , 'stock', 'United Parcel Service Inc'),
        ('VZ'      , NULL              , 'NYSE'            , 'stock', 'Verizon Communications Inc'),
        ('WFC'     , NULL              , 'NYSE'            , 'stock', 'Wells Fargo & Co'),
        ('WM'      , NULL              , 'NYSE'            , 'stock', 'Waste Management Inc'),
        ('XEL'     , NULL              , 'NYSE'            , 'stock', 'Xcel Energy Inc'),
        ('ZTS'     , NULL              , 'NASDAQ'          , 'stock', 'Zoetis Inc'),
        ('COIN'    , NULL              , 'NASDAQ'          , 'stock', 'Coinbase Global Inc'),
        ('HOOD'    , NULL              , 'NASDAQ'          , 'stock', 'Robinhood Markets Inc'),
        ('MELI'    , NULL              , 'NYSE'            , 'stock', 'MercadoLibre Inc'),
        ('SNAP'    , NULL              , 'NASDAQ'          , 'stock', 'Snap Inc'),
        ('U'       , NULL              , 'NYSE'            , 'stock', 'Unity Software Inc'),
        ('RIVN'    , NULL              , 'NYSE'            , 'stock', 'Rivian Automotive Inc'),
        ('CVNA'    , NULL              , 'NYSE'            , 'stock', 'Carvana Co'),
        ('SOFI'    , NULL              , 'NASDAQ'          , 'stock', 'SoFi Technologies Inc'),
        ('AAL'     , 'AAL.L'           , 'LSE'             , 'stock', 'Anglo American plc'),
        ('ABF'     , 'ABF.L'           , 'LSE'             , 'stock', 'Associated British Foods plc'),
        ('AZN'     , 'AZN.L'           , 'LSE'             , 'stock', 'AstraZeneca plc'),
        ('BA.'     , 'BA..L'           , 'LSE'             , 'stock', 'BAE Systems plc'),
        ('BNZL'    , 'BNZL.L'          , 'LSE'             , 'stock', 'Bunzl plc'),
        ('BT.A'    , 'BT.A.L'          , 'LSE'             , 'stock', 'BT Group plc'),
        ('CCH'     , 'CCH.L'           , 'LSE'             , 'stock', 'Coca-Cola Europacific Partners plc'),
        ('CPG'     , 'CPG.L'           , 'LSE'             , 'stock', 'Compass Group plc'),
        ('CRH'     , 'CRH.L'           , 'LSE'             , 'stock', 'CRH plc'),
        ('DGE'     , 'DGE.L'           , 'LSE'             , 'stock', 'Diageo plc'),
        ('EXPN'    , 'EXPN.L'          , 'LSE'             , 'stock', 'Experian plc'),
        ('GLEN'    , 'GLEN.L'          , 'LSE'             , 'stock', 'Glencore plc'),
        ('GSK'     , 'GSK.L'           , 'LSE'             , 'stock', 'GSK plc'),
        ('HLMA'    , 'HLMA.L'          , 'LSE'             , 'stock', 'Halma plc'),
        ('IHG'     , 'IHG.L'           , 'LSE'             , 'stock', 'InterContinental Hotels Group plc'),
        ('III'     , 'III.L'           , 'LSE'             , 'stock', '3i Group plc'),
        ('IMB'     , 'IMB.L'           , 'LSE'             , 'stock', 'Imperial Brands plc'),
        ('LAND'    , 'LAND.L'          , 'LSE'             , 'stock', 'Land Securities Group plc'),
        ('LSEG'    , 'LSEG.L'          , 'LSE'             , 'stock', 'London Stock Exchange Group plc'),
        ('MNG'     , 'MNG.L'           , 'LSE'             , 'stock', 'M&G plc'),
        ('NG.'     , 'NG..L'           , 'LSE'             , 'stock', 'National Grid plc'),
        ('NWG'     , 'NWG.L'           , 'LSE'             , 'stock', 'NatWest Group plc'),
        ('PHNX'    , 'PHNX.L'          , 'LSE'             , 'stock', 'Phoenix Group Holdings plc'),
        ('PRU'     , 'PRU.L'           , 'LSE'             , 'stock', 'Prudential plc'),
        ('REL'     , 'REL.L'           , 'LSE'             , 'stock', 'RELX plc'),
        ('RIO'     , 'RIO.L'           , 'LSE'             , 'stock', 'Rio Tinto plc'),
        ('RR.'     , 'RR..L'           , 'LSE'             , 'stock', 'Rolls-Royce Holdings plc'),
        ('RKT'     , 'RKT.L'           , 'LSE'             , 'stock', 'Reckitt Benckiser Group plc'),
        ('SSE'     , 'SSE.L'           , 'LSE'             , 'stock', 'SSE plc'),
        ('STAN'    , 'STAN.L'          , 'LSE'             , 'stock', 'Standard Chartered plc'),
        ('TSCO'    , 'TSCO.L'          , 'LSE'             , 'stock', 'Tesco plc'),
        ('ULVR'    , 'ULVR.L'          , 'LSE'             , 'stock', 'Unilever plc'),
        ('VOD'     , 'VOD.L'           , 'LSE'             , 'stock', 'Vodafone Group plc'),
        ('WPP'     , 'WPP.L'           , 'LSE'             , 'stock', 'WPP plc'),
        ('SAP'     , 'SAP.DE'          , 'XETRA'           , 'stock', 'SAP SE'),
        ('SIE'     , 'SIE.DE'          , 'XETRA'           , 'stock', 'Siemens AG'),
        ('ALV'     , 'ALV.DE'          , 'XETRA'           , 'stock', 'Allianz SE'),
        ('DTE'     , 'DTE.DE'          , 'XETRA'           , 'stock', 'Deutsche Telekom AG'),
        ('BAS'     , 'BAS.DE'          , 'XETRA'           , 'stock', 'BASF SE'),
        ('BMW'     , 'BMW.DE'          , 'XETRA'           , 'stock', 'BMW AG'),
        ('VOW3'    , 'VOW3.DE'         , 'XETRA'           , 'stock', 'Volkswagen AG Preference Shares'),
        ('AIR'     , 'AIR.PA'          , 'EURONEXT'        , 'stock', 'Airbus SE'),
        ('MC'      , 'MC.PA'           , 'EURONEXT'        , 'stock', 'LVMH Moet Hennessy Louis Vuitton SE'),
        ('OR'      , 'OR.PA'           , 'EURONEXT'        , 'stock', 'L''Oreal SA'),
        ('TTE'     , 'TTE.PA'          , 'EURONEXT'        , 'stock', 'TotalEnergies SE'),
        ('SAN'     , 'SAN.MC'          , 'BME'             , 'stock', 'Banco Santander SA'),
        ('IBE'     , 'IBE.MC'          , 'BME'             , 'stock', 'Iberdrola SA'),
        ('ITX'     , 'ITX.MC'          , 'BME'             , 'stock', 'Industria de Diseno Textil SA'),
        ('ENEL'    , 'ENEL.MI'         , 'BORSA_ITALIANA'  , 'stock', 'Enel SpA'),
        ('ISP'     , 'ISP.MI'          , 'BORSA_ITALIANA'  , 'stock', 'Intesa Sanpaolo SpA'),
        ('UCG'     , 'UCG.MI'          , 'BORSA_ITALIANA'  , 'stock', 'UniCredit SpA'),
        ('NOVO_B'  , 'NOVO-B.CO'       , 'OMXC'            , 'stock', 'Novo Nordisk A/S'),
        ('NOKIA'   , 'NOKIA.HE'        , 'NASDAQ_HELSINKI' , 'stock', 'Nokia Oyj'),
        ('ERIC_B'  , 'ERIC-B.ST'       , 'NASDAQ_STOCKHOLM', 'stock', 'Telefonaktiebolaget LM Ericsson B'),
        ('NESN'    , 'NESN.SW'         , 'SIX'             , 'stock', 'Nestle SA'),
        ('ROG'     , 'ROG.SW'          , 'SIX'             , 'stock', 'Roche Holding AG'),
        ('NOVN'    , 'NOVN.SW'         , 'SIX'             , 'stock', 'Novartis AG'),
        ('ASML'    , 'ASML.AS'         , 'EURONEXT'        , 'stock', 'ASML Holding NV'),
        ('INGA'    , 'INGA.AS'         , 'EURONEXT'        , 'stock', 'ING Groep NV'),
        ('ADYEN'   , 'ADYEN.AS'        , 'EURONEXT'        , 'stock', 'Adyen NV'),
        ('PRX'     , 'PRX.AS'          , 'EURONEXT'        , 'stock', 'Prosus NV'),
        ('7203'    , '7203.T'          , 'TSE'             , 'stock', 'Toyota Motor Corp'),
        ('6758'    , '6758.T'          , 'TSE'             , 'stock', 'Sony Group Corp'),
        ('9984'    , '9984.T'          , 'TSE'             , 'stock', 'SoftBank Group Corp'),
        ('6861'    , '6861.T'          , 'TSE'             , 'stock', 'Keyence Corp'),
        ('7974'    , '7974.T'          , 'TSE'             , 'stock', 'Nintendo Co Ltd'),
        ('8306'    , '8306.T'          , 'TSE'             , 'stock', 'Mitsubishi UFJ Financial Group Inc'),
        ('8035'    , '8035.T'          , 'TSE'             , 'stock', 'Tokyo Electron Ltd'),
        ('6501'    , '6501.T'          , 'TSE'             , 'stock', 'Hitachi Ltd'),
        ('8058'    , '8058.T'          , 'TSE'             , 'stock', 'Mitsubishi Corp'),
        ('9432'    , '9432.T'          , 'TSE'             , 'stock', 'NTT Inc'),
        ('0700'    , '0700.HK'         , 'HKEX'            , 'stock', 'Tencent Holdings Ltd'),
        ('9988'    , '9988.HK'         , 'HKEX'            , 'stock', 'Alibaba Group Holding Ltd'),
        ('0005'    , '0005.HK'         , 'HKEX'            , 'stock', 'HSBC Holdings plc'),
        ('1299'    , '1299.HK'         , 'HKEX'            , 'stock', 'AIA Group Ltd'),
        ('3690'    , '3690.HK'         , 'HKEX'            , 'stock', 'Meituan'),
        ('9618'    , '9618.HK'         , 'HKEX'            , 'stock', 'JD.com Inc'),
        ('0941'    , '0941.HK'         , 'HKEX'            , 'stock', 'China Mobile Ltd'),
        ('1810'    , '1810.HK'         , 'HKEX'            , 'stock', 'Xiaomi Corp'),
        ('0001'    , '0001.HK'         , 'HKEX'            , 'stock', 'CK Hutchison Holdings Ltd'),
        ('005930'  , '005930.KS'       , 'KRX'             , 'stock', 'Samsung Electronics Co Ltd'),
        ('000660'  , '000660.KS'       , 'KRX'             , 'stock', 'SK hynix Inc'),
        ('035420'  , '035420.KS'       , 'KRX'             , 'stock', 'NAVER Corp'),
        ('005380'  , '005380.KS'       , 'KRX'             , 'stock', 'Hyundai Motor Co'),
        ('RELIANCE', 'RELIANCE.NS'     , 'NSE'             , 'stock', 'Reliance Industries Ltd'),
        ('TCS'     , 'TCS.NS'          , 'NSE'             , 'stock', 'Tata Consultancy Services Ltd'),
        ('HDFCBANK', 'HDFCBANK.NS'     , 'NSE'             , 'stock', 'HDFC Bank Ltd'),
        ('INFY'    , 'INFY.NS'         , 'NSE'             , 'stock', 'Infosys Ltd'),
        ('ICICIBANK', 'ICICIBANK.NS'    , 'NSE'             , 'stock', 'ICICI Bank Ltd'),
        ('ITC'     , 'ITC.NS'          , 'NSE'             , 'stock', 'ITC Ltd'),
        ('BHARTIARTL', 'BHARTIARTL.NS'   , 'NSE'             , 'stock', 'Bharti Airtel Ltd'),
        ('WIPRO'   , 'WIPRO.NS'        , 'NSE'             , 'stock', 'Wipro Ltd'),
        ('CBA'     , 'CBA.AX'          , 'ASX'             , 'stock', 'Commonwealth Bank of Australia'),
        ('BHP'     , 'BHP.AX'          , 'ASX'             , 'stock', 'BHP Group Ltd'),
        ('CSL'     , 'CSL.AX'          , 'ASX'             , 'stock', 'CSL Ltd'),
        ('WBC'     , 'WBC.AX'          , 'ASX'             , 'stock', 'Westpac Banking Corp'),
        ('NAB'     , 'NAB.AX'          , 'ASX'             , 'stock', 'National Australia Bank Ltd'),
        ('RIO'     , 'RIO.AX'          , 'ASX'             , 'stock', 'Rio Tinto Ltd'),
        ('SHOP'    , 'SHOP.TO'         , 'TSX'             , 'stock', 'Shopify Inc'),
        ('RY'      , 'RY.TO'           , 'TSX'             , 'stock', 'Royal Bank of Canada'),
        ('TD'      , 'TD.TO'           , 'TSX'             , 'stock', 'Toronto-Dominion Bank'),
        ('ENB'     , 'ENB.TO'          , 'TSX'             , 'stock', 'Enbridge Inc'),
        ('CNQ'     , 'CNQ.TO'          , 'TSX'             , 'stock', 'Canadian Natural Resources Ltd'),
        ('BMO'     , 'BMO.TO'          , 'TSX'             , 'stock', 'Bank of Montreal'),
        ('PBR'      , NULL              , 'NYSE'            , 'stock', 'Petroleo Brasileiro SA ADR'),
        ('VALE'      , NULL              , 'NYSE'            , 'stock', 'Vale SA ADR'),
        ('NU'      , NULL              , 'NYSE'            , 'stock', 'Nu Holdings Ltd'),
        ('SE'      , NULL              , 'NYSE'            , 'stock', 'Sea Ltd ADR'),
        ('GRAB'      , NULL              , 'NASDAQ'          , 'stock', 'Grab Holdings Ltd'),
        ('STOXX50E', '^STOXX50E'       , ''                , 'index', 'EURO STOXX 50'),
        ('SX5E'    , '^STOXX50E'     , ''                , 'index', 'EURO STOXX 50 Price Index'),
        ('STOXX600', '^STOXX'        , ''                , 'index', 'STOXX Europe 600'),
        ('AEX'     , '^AEX'            , ''                , 'index', 'AEX Index'),
        ('BEL20'   , '^BFX'          , ''                , 'index', 'BEL 20 Index'),
        ('IBEX'    , '^IBEX'           , ''                , 'index', 'IBEX 35'),
        ('FTSEMIB' , 'FTSEMIB.MI'    , ''                , 'index', 'FTSE MIB'),
        ('SMI'     , '^SSMI'           , ''                , 'index', 'Swiss Market Index'),
        ('OMX30'   , '^OMX'          , ''                , 'index', 'OMX Stockholm 30'),
        ('ATX'     , '^ATX'          , ''                , 'index', 'Austrian Traded Index'),
        ('WIG20'   , NULL              , ''                , 'index', 'WIG20 Index'),
        ('PX'      , NULL              , ''                , 'index', 'PX Index'),
        ('TA35'    , 'TA35.TA'       , ''                , 'index', 'TA-35 Index'),
        ('KOSPI'   , '^KS11'           , ''                , 'index', 'KOSPI Composite Index'),
        ('KOSDAQ'  , '^KQ11'         , ''                , 'index', 'KOSDAQ Composite Index'),
        ('AS51'    , '^AXJO'           , ''                , 'index', 'S&P/ASX 200'),
        ('TSX60'   , NULL              , ''                , 'index', 'S&P/TSX 60'),
        ('BVSP'    , '^BVSP'           , ''                , 'index', 'Bovespa Index'),
        ('MXX'     , '^MXX'            , ''                , 'index', 'IPC Mexico Index'),
        ('J203'    , NULL              , ''                , 'index', 'FTSE/JSE Top 40'),
        ('IMOEX'   , NULL              , ''                , 'index', 'MOEX Russia Index'),
        ('TWII'    , '^TWII'           , ''                , 'index', 'Taiwan Weighted Index'),
        ('SET'     , '^SET.BK'       , ''                , 'index', 'SET Index Thailand'),
        ('JKSE'    , '^JKSE'         , ''                , 'index', 'Jakarta Composite Index'),
        ('STI'     , '^STI'            , ''                , 'index', 'Straits Times Index'),
        ('KLSE'    , '^KLSE'         , ''                , 'index', 'FTSE Bursa Malaysia KLCI'),
        ('CASE30'  , '^CASE30'       , ''                , 'index', 'EGX 30 Index'),
        ('NIFTYBANK', '^NSEBANK'        , ''                , 'index', 'NIFTY Bank Index'),
        ('NIFTYIT' , '^CNXIT'        , ''                , 'index', 'NIFTY IT Index'),
        ('NIFTY500', NULL              , ''                , 'index', 'NIFTY 500'),
        ('DJT'     , '^DJT'          , ''                , 'index', 'Dow Jones Transportation Average'),
        ('DJU'     , '^DJU'          , ''                , 'index', 'Dow Jones Utility Average'),
        ('SOX'     , '^SOX'            , ''                , 'index', 'PHLX Semiconductor Index'),
        ('XAX'     , '^NYA'          , ''                , 'index', 'NYSE Composite Index'),
        ('MID'     , '^MID'          , ''                , 'index', 'S&P MidCap 400'),
        ('OEX'     , '^OEX'          , ''                , 'index', 'S&P 100'),
        ('RLG'     , '^RLG'          , ''                , 'index', 'Russell 1000 Growth'),
        ('RLV'     , '^RLV'          , ''                , 'index', 'Russell 1000 Value'),
        ('VXN'     , '^VXN'            , ''                , 'index', 'Cboe Nasdaq-100 Volatility Index'),
        ('SPY'     , NULL              , 'NYSE_ARCA'       , 'etf', 'SPDR S&P 500 ETF Trust'),
        ('IVV'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Core S&P 500 ETF'),
        ('VOO'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard S&P 500 ETF'),
        ('VTI'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard Total Stock Market ETF'),
        ('QQQ'     , NULL              , 'NASDAQ'          , 'etf', 'Invesco QQQ Trust'),
        ('DIA'     , NULL              , 'NASDAQ'          , 'etf', 'SPDR Dow Jones Industrial Average ETF Trust'),
        ('IWM'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Russell 2000 ETF'),
        ('RSP'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Invesco S&P 500 Equal Weight ETF'),
        ('VTV'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard Value ETF'),
        ('VUG'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard Growth ETF'),
        ('SCHD'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Schwab US Dividend Equity ETF'),
        ('ARKK'    , NULL              , 'NYSE_ARCA'       , 'etf', 'ARK Innovation ETF'),
        ('XLF'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Financial Select Sector SPDR Fund'),
        ('XLK'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Technology Select Sector SPDR Fund'),
        ('XLE'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Energy Select Sector SPDR Fund'),
        ('XLI'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Industrial Select Sector SPDR Fund'),
        ('XLV'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Health Care Select Sector SPDR Fund'),
        ('XLY'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Consumer Discretionary Select Sector SPDR Fund'),
        ('XLP'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Consumer Staples Select Sector SPDR Fund'),
        ('XLU'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Utilities Select Sector SPDR Fund'),
        ('XLB'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Materials Select Sector SPDR Fund'),
        ('XLRE'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Real Estate Select Sector SPDR Fund'),
        ('SMH'     , NULL              , 'NYSE_ARCA'       , 'etf', 'VanEck Semiconductor ETF'),
        ('SOXX'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Semiconductor ETF'),
        ('IBB'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Biotechnology ETF'),
        ('KRE'     , NULL              , 'NYSE_ARCA'       , 'etf', 'SPDR S&P Regional Banking ETF'),
        ('EFA'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI EAFE ETF'),
        ('EEM'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI Emerging Markets ETF'),
        ('VWO'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard FTSE Emerging Markets ETF'),
        ('VEA'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard FTSE Developed Markets ETF'),
        ('VGK'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Vanguard FTSE Europe ETF'),
        ('EWJ'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI Japan ETF'),
        ('FXI'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares China Large-Cap ETF'),
        ('MCHI'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI China ETF'),
        ('INDA'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI India ETF'),
        ('EWZ'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI Brazil ETF'),
        ('EWU'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI United Kingdom ETF'),
        ('EWC'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI Canada ETF'),
        ('AAXJ'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares MSCI All Country Asia ex Japan ETF'),
        ('GLD'     , NULL              , 'NYSE_ARCA'       , 'etf', 'SPDR Gold Shares'),
        ('IAU'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Gold Trust'),
        ('SLV'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Silver Trust'),
        ('PPLT'    , NULL              , 'NYSE_ARCA'       , 'etf', 'abrdn Physical Platinum Shares ETF'),
        ('CPER'    , NULL              , 'NYSE_ARCA'       , 'etf', 'United States Copper Index Fund'),
        ('USO'     , NULL              , 'NYSE_ARCA'       , 'etf', 'United States Oil Fund'),
        ('BNO'     , NULL              , 'NYSE_ARCA'       , 'etf', 'United States Brent Oil Fund'),
        ('UNG'     , NULL              , 'NYSE_ARCA'       , 'etf', 'United States Natural Gas Fund'),
        ('DBA'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Invesco DB Agriculture Fund'),
        ('CORN'    , NULL            , 'NYSE_ARCA'       , 'etf', 'Teucrium Corn Fund'),
        ('WEAT'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Teucrium Wheat Fund'),
        ('SOYB'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Teucrium Soybean Fund'),
        ('DBC'     , NULL              , 'NYSE_ARCA'       , 'etf', 'Invesco DB Commodity Index Tracking Fund'),
        ('PDBC'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Invesco Optimum Yield Diversified Commodity Strategy No K-1 ETF'),
        ('TLT'     , NULL              , 'NASDAQ'          , 'etf', 'iShares 20+ Year Treasury Bond ETF'),
        ('IEF'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares 7-10 Year Treasury Bond ETF'),
        ('SHY'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares 1-3 Year Treasury Bond ETF'),
        ('SGOV'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares 0-3 Month Treasury Bond ETF'),
        ('BND'     , NULL              , 'NASDAQ'          , 'etf', 'Vanguard Total Bond Market ETF'),
        ('AGG'     , NULL              , 'NASDAQ'          , 'etf', 'iShares Core US Aggregate Bond ETF'),
        ('HYG'     , NULL              , 'NASDAQ'          , 'etf', 'iShares iBoxx High Yield Corporate Bond ETF'),
        ('LQD'     , NULL              , 'NASDAQ'          , 'etf', 'iShares iBoxx Investment Grade Corporate Bond ETF'),
        ('TIP'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares TIPS Bond ETF'),
        ('EMB'     , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares J.P. Morgan USD Emerging Markets Bond ETF'),
        ('BIL'     , NULL              , 'NYSE_ARCA'       , 'etf', 'SPDR Bloomberg 1-3 Month T-Bill ETF'),
        ('VNQ'     , NULL              , 'NASDAQ'          , 'etf', 'Vanguard Real Estate ETF'),
        ('REET'    , NULL              , 'NYSE_ARCA'       , 'etf', 'iShares Global REIT ETF'),
        ('IBIT'    , NULL              , 'NASDAQ'          , 'etf', 'iShares Bitcoin Trust ETF'),
        ('FBTC'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Fidelity Wise Origin Bitcoin Fund'),
        ('ETHA'    , NULL              , 'NASDAQ'          , 'etf', 'iShares Ethereum Trust ETF'),
        ('ETHE'    , NULL              , 'NYSE_ARCA'       , 'etf', 'Grayscale Ethereum Trust ETF'),
        ('BTC-USD' , NULL              , 'COINBASE'        , 'crypto', 'Bitcoin / US Dollar'),
        ('ETH-USD' , NULL              , 'COINBASE'        , 'crypto', 'Ether / US Dollar'),
        ('SOL-USD' , NULL              , 'COINBASE'        , 'crypto', 'Solana / US Dollar'),
        ('XRP-USD' , NULL              , 'COINBASE'        , 'crypto', 'XRP / US Dollar'),
        ('ADA-USD' , NULL              , 'COINBASE'        , 'crypto', 'Cardano / US Dollar'),
        ('DOGE-USD', NULL              , 'COINBASE'        , 'crypto', 'Dogecoin / US Dollar'),
        ('AVAX-USD', NULL              , 'COINBASE'        , 'crypto', 'Avalanche / US Dollar'),
        ('LINK-USD', NULL              , 'COINBASE'        , 'crypto', 'Chainlink / US Dollar'),
        ('LTC-USD' , NULL              , 'COINBASE'        , 'crypto', 'Litecoin / US Dollar'),
        ('BCH-USD' , NULL              , 'COINBASE'        , 'crypto', 'Bitcoin Cash / US Dollar'),
        ('DOT-USD' , NULL              , 'COINBASE'        , 'crypto', 'Polkadot / US Dollar'),
        ('ATOM-USD', NULL              , 'COINBASE'        , 'crypto', 'Cosmos / US Dollar'),
        ('UNI-USD' , NULL              , 'COINBASE'        , 'crypto', 'Uniswap / US Dollar'),
        ('ETC-USD' , NULL              , 'COINBASE'        , 'crypto', 'Ethereum Classic / US Dollar'),
        ('XLM-USD' , NULL              , 'COINBASE'        , 'crypto', 'Stellar / US Dollar'),
        ('NEAR-USD', NULL              , 'COINBASE'        , 'crypto', 'NEAR Protocol / US Dollar'),
        ('AAVE-USD', NULL              , 'COINBASE'        , 'crypto', 'Aave / US Dollar'),
        ('FIL-USD' , NULL              , 'COINBASE'        , 'crypto', 'Filecoin / US Dollar'),
        ('ICP-USD' , NULL              , 'COINBASE'        , 'crypto', 'Internet Computer / US Dollar'),
        ('APT-USD' , NULL              , 'COINBASE'        , 'crypto', 'Aptos / US Dollar'),
        ('ARB-USD' , NULL              , 'COINBASE'        , 'crypto', 'Arbitrum / US Dollar'),
        ('OP-USD'  , NULL              , 'COINBASE'        , 'crypto', 'Optimism / US Dollar'),
        ('SUI-USD' , NULL              , 'COINBASE'        , 'crypto', 'Sui / US Dollar'),
        ('SHIB-USD', NULL              , 'COINBASE'        , 'crypto', 'Shiba Inu / US Dollar'),
        ('TRX-USD' , NULL              , 'KRAKEN'          , 'crypto', 'TRON / US Dollar'),
        ('TON-USD' , NULL              , 'KRAKEN'          , 'crypto', 'Toncoin / US Dollar'),
        ('XMR-USD' , NULL              , 'KRAKEN'          , 'crypto', 'Monero / US Dollar'),
        ('BTC-EUR' , NULL              , 'KRAKEN'          , 'crypto', 'Bitcoin / Euro'),
        ('ETH-EUR' , NULL              , 'KRAKEN'          , 'crypto', 'Ether / Euro'),
        ('BTC-GBP' , NULL              , 'KRAKEN'          , 'crypto', 'Bitcoin / Pound Sterling'),
        ('ETH-GBP' , NULL              , 'KRAKEN'          , 'crypto', 'Ether / Pound Sterling'),
        ('EURUSD'  , 'EURUSD=X'      , 'FX'              , 'currency', 'Euro / US Dollar'),
        ('GBPUSD'  , 'GBPUSD=X'      , 'FX'              , 'currency', 'Pound Sterling / US Dollar'),
        ('USDJPY'  , 'USDJPY=X'      , 'FX'              , 'currency', 'US Dollar / Japanese Yen'),
        ('USDCHF'  , 'USDCHF=X'      , 'FX'              , 'currency', 'US Dollar / Swiss Franc'),
        ('USDCAD'  , 'USDCAD=X'      , 'FX'              , 'currency', 'US Dollar / Canadian Dollar'),
        ('AUDUSD'  , 'AUDUSD=X'      , 'FX'              , 'currency', 'Australian Dollar / US Dollar'),
        ('NZDUSD'  , 'NZDUSD=X'      , 'FX'              , 'currency', 'New Zealand Dollar / US Dollar'),
        ('EURGBP'  , 'EURGBP=X'      , 'FX'              , 'currency', 'Euro / Pound Sterling'),
        ('EURJPY'  , 'EURJPY=X'      , 'FX'              , 'currency', 'Euro / Japanese Yen'),
        ('GBPJPY'  , 'GBPJPY=X'      , 'FX'              , 'currency', 'Pound Sterling / Japanese Yen'),
        ('EURCHF'  , 'EURCHF=X'      , 'FX'              , 'currency', 'Euro / Swiss Franc'),
        ('USDCNH'  , 'USDCNH=X'      , 'FX'              , 'currency', 'US Dollar / Offshore Chinese Yuan'),
        ('USDINR'  , 'USDINR=X'      , 'FX'              , 'currency', 'US Dollar / Indian Rupee'),
        ('USDMXN'  , 'USDMXN=X'      , 'FX'              , 'currency', 'US Dollar / Mexican Peso'),
        ('USDZAR'  , 'USDZAR=X'      , 'FX'              , 'currency', 'US Dollar / South African Rand'),
        ('USDSGD'  , 'USDSGD=X'      , 'FX'              , 'currency', 'US Dollar / Singapore Dollar'),
        ('USDHKD'  , 'USDHKD=X'      , 'FX'              , 'currency', 'US Dollar / Hong Kong Dollar'),
        ('USDNOK'  , 'USDNOK=X'      , 'FX'              , 'currency', 'US Dollar / Norwegian Krone'),
        ('USDSEK'  , 'USDSEK=X'      , 'FX'              , 'currency', 'US Dollar / Swedish Krona'),
        ('USDTRY'  , 'USDTRY=X'      , 'FX'              , 'currency', 'US Dollar / Turkish Lira'),
        ('XAUUSD'  , NULL              , 'OTC'             , 'commodity', 'Gold Spot / US Dollar'),
        ('XAGUSD'  , NULL              , 'OTC'             , 'commodity', 'Silver Spot / US Dollar'),
        ('XPTUSD'  , NULL              , 'OTC'             , 'commodity', 'Platinum Spot / US Dollar'),
        ('XPDUSD'  , NULL              , 'OTC'             , 'commodity', 'Palladium Spot / US Dollar'),
        ('WTI'     , 'CL=F'          , 'NYMEX'           , 'commodity', 'WTI Crude Oil'),
        ('BRENT'   , 'BZ=F'          , 'ICE'             , 'commodity', 'Brent Crude Oil'),
        ('NATGAS'  , 'NG=F'          , 'NYMEX'           , 'commodity', 'Henry Hub Natural Gas'),
        ('GOLD'    , 'GC=F'          , 'COMEX'           , 'commodity', 'Gold Futures'),
        ('SILVER'  , 'SI=F'          , 'COMEX'           , 'commodity', 'Silver Futures'),
        ('COPPER'  , 'HG=F'          , 'COMEX'           , 'commodity', 'High Grade Copper Futures'),
        ('PLATINUM', 'PL=F'          , 'NYMEX'           , 'commodity', 'Platinum Futures'),
        ('PALLADIUM', 'PA=F'          , 'NYMEX'           , 'commodity', 'Palladium Futures'),
        ('CORN'    , 'ZC=F'          , 'CBOT'            , 'commodity', 'Corn Futures'),
        ('WHEAT'   , 'ZW=F'          , 'CBOT'            , 'commodity', 'Wheat Futures'),
        ('SOYBEAN' , 'ZS=F'          , 'CBOT'            , 'commodity', 'Soybean Futures'),
        ('SUGAR'   , 'SB=F'          , 'ICE_US'          , 'commodity', 'Sugar No. 11 Futures'),
        ('COFFEE'  , 'KC=F'          , 'ICE_US'          , 'commodity', 'Coffee C Futures'),
        ('COCOA'   , 'CC=F'          , 'ICE_US'          , 'commodity', 'Cocoa Futures'),
        ('COTTON'  , 'CT=F'          , 'ICE_US'          , 'commodity', 'Cotton No. 2 Futures'),
        ('LUMBER'  , NULL              , 'CME'             , 'commodity', 'Random Length Lumber Futures'),
        ('LEANHOGS', 'HE=F'          , 'CME'             , 'commodity', 'Lean Hog Futures'),
        ('LIVE_CATTLE', 'LE=F'          , 'CME'             , 'commodity', 'Live Cattle Futures'),
        ('RBOB'    , 'RB=F'          , 'NYMEX'           , 'commodity', 'RBOB Gasoline Futures'),
        ('HEATOIL' , 'HO=F'          , 'NYMEX'           , 'commodity', 'NY Harbor ULSD Futures'),
        ('ES'      , 'ES=F'          , 'CME'             , 'future', 'E-mini S&P 500 Futures'),
        ('MES'     , 'MES=F'         , 'CME'             , 'future', 'Micro E-mini S&P 500 Futures'),
        ('NQ'      , 'NQ=F'          , 'CME'             , 'future', 'E-mini Nasdaq-100 Futures'),
        ('MNQ'     , 'MNQ=F'         , 'CME'             , 'future', 'Micro E-mini Nasdaq-100 Futures'),
        ('YM'      , 'YM=F'          , 'CBOT'            , 'future', 'E-mini Dow Futures'),
        ('MYM'     , 'MYM=F'         , 'CBOT'            , 'future', 'Micro E-mini Dow Futures'),
        ('RTY'     , 'RTY=F'         , 'CME'             , 'future', 'E-mini Russell 2000 Futures'),
        ('M2K'     , 'M2K=F'         , 'CME'             , 'future', 'Micro E-mini Russell 2000 Futures'),
        ('ZN'      , 'ZN=F'          , 'CBOT'            , 'future', '10-Year US Treasury Note Futures'),
        ('ZB'      , 'ZB=F'          , 'CBOT'            , 'future', '30-Year US Treasury Bond Futures'),
        ('ZF'      , 'ZF=F'          , 'CBOT'            , 'future', '5-Year US Treasury Note Futures'),
        ('ZT'      , 'ZT=F'          , 'CBOT'            , 'future', '2-Year US Treasury Note Futures'),
        ('6E'      , '6E=F'          , 'CME'             , 'future', 'Euro FX Futures'),
        ('6B'      , '6B=F'          , 'CME'             , 'future', 'British Pound FX Futures'),
        ('6J'      , '6J=F'          , 'CME'             , 'future', 'Japanese Yen FX Futures'),
        ('6A'      , '6A=F'          , 'CME'             , 'future', 'Australian Dollar FX Futures'),
        ('6C'      , '6C=F'          , 'CME'             , 'future', 'Canadian Dollar FX Futures'),
        ('6S'      , '6S=F'          , 'CME'             , 'future', 'Swiss Franc FX Futures'),
        ('DX'      , 'DX=F'          , 'ICE_US'          , 'future', 'US Dollar Index Futures'),
        ('FDAX'    , NULL              , 'EUREX'           , 'future', 'DAX Futures'),
        ('FESX'    , NULL              , 'EUREX'           , 'future', 'EURO STOXX 50 Futures'),
        ('FGBL'    , NULL              , 'EUREX'           , 'future', 'Euro-Bund Futures'),
        ('FTSE'    , NULL              , 'ICE_EU'          , 'future', 'FTSE 100 Index Futures'),
        ('NK'      , NULL              , 'CME'             , 'future', 'Nikkei 225 Futures'),
        ('HSI_F'   , NULL              , 'HKEX'            , 'future', 'Hang Seng Index Futures')
    ) AS s (symbol, symbol_alt, exchange, kind, name);

    -- An upsert, never a delete: watchlist items reference instruments by id, so deleting and re-adding them would
    -- empty every user's watchlists. A seeded row is brought up to date in place; its lifecycle (trading_status,
    -- is_active) is left to whoever maintains the catalogue.
    INSERT INTO trade_lens.instrument (
        symbol, symbol_alt, exchange, exchange_mic, kind, name, asset_class, subtype,
        currency, trading_currency, base_currency, quote_currency, listing_country,
        is_active, is_tradable, trading_status
    )
    SELECT
        symbol, symbol_alt, exchange,
        CASE exchange
            WHEN 'NASDAQ' THEN 'XNAS' WHEN 'NYSE' THEN 'XNYS' WHEN 'NYSE_ARCA' THEN 'ARCX'
            WHEN 'LSE' THEN 'XLON' WHEN 'TADAWUL' THEN 'XSAU' WHEN 'XETRA' THEN 'XETR'
            WHEN 'BME' THEN 'XMAD' WHEN 'BORSA_ITALIANA' THEN 'XMIL' WHEN 'OMXC' THEN 'XCSE'
            WHEN 'NASDAQ_HELSINKI' THEN 'XHEL' WHEN 'NASDAQ_STOCKHOLM' THEN 'XSTO' WHEN 'SIX' THEN 'XSWX'
            WHEN 'NSE' THEN 'XNSE' WHEN 'HKEX' THEN 'XHKG' WHEN 'ASX' THEN 'XASX'
            WHEN 'TSX' THEN 'XTSE' WHEN 'TSE' THEN 'XTKS' WHEN 'KRX' THEN 'XKRX'
            WHEN 'CME' THEN 'XCME' WHEN 'CBOT' THEN 'XCBT' WHEN 'NYMEX' THEN 'XNYM'
            WHEN 'COMEX' THEN 'XCEC' WHEN 'EUREX' THEN 'XEUR' WHEN 'ICE_US' THEN 'IFUS'
            WHEN 'ICE_EU' THEN 'IFEU' ELSE NULL
        END,
        kind, name,
        CASE kind
            WHEN 'stock' THEN 'equity'
            WHEN 'bond' THEN 'fixed_income'
            WHEN 'currency' THEN 'foreign_exchange'
            WHEN 'crypto' THEN 'digital_asset'
            WHEN 'commodity' THEN 'commodity'
            WHEN 'future' THEN 'derivative'
            WHEN 'option' THEN 'derivative'
            WHEN 'index' THEN 'index'
            WHEN 'etf' THEN NULL
            WHEN 'fund' THEN NULL
            ELSE 'other'
        END,
        CASE kind
            WHEN 'stock' THEN 'listed_equity'
            WHEN 'index' THEN 'benchmark_index'
            WHEN 'etf' THEN 'exchange_traded_fund'
            WHEN 'fund' THEN 'investment_fund'
            WHEN 'bond' THEN 'debt_security'
            WHEN 'currency' THEN 'currency_pair'
            WHEN 'crypto' THEN 'spot_crypto_reference'
            WHEN 'commodity' THEN 'commodity_reference'
            WHEN 'future' THEN 'futures_root'
            WHEN 'option' THEN 'option_contract'
            ELSE NULL
        END,
        CASE
            WHEN kind = 'currency' THEN substring(symbol from 4 for 3)
            WHEN exchange IN ('NYSE', 'NASDAQ', 'NYSE_ARCA', 'CME', 'CBOT', 'NYMEX', 'COMEX', 'ICE_US') THEN 'USD'
            WHEN exchange = 'LSE' THEN 'GBX'
            WHEN exchange IN ('XETRA', 'EURONEXT', 'BME', 'BORSA_ITALIANA', 'NASDAQ_HELSINKI', 'EUREX') THEN 'EUR'
            WHEN exchange = 'TADAWUL' THEN 'SAR' WHEN exchange = 'OMXC' THEN 'DKK'
            WHEN exchange = 'NASDAQ_STOCKHOLM' THEN 'SEK' WHEN exchange = 'SIX' THEN 'CHF'
            WHEN exchange = 'NSE' THEN 'INR' WHEN exchange = 'HKEX' THEN 'HKD'
            WHEN exchange = 'ASX' THEN 'AUD' WHEN exchange = 'TSX' THEN 'CAD'
            WHEN exchange = 'TSE' THEN 'JPY' WHEN exchange = 'KRX' THEN 'KRW'
            WHEN exchange = 'ICE_EU' THEN 'GBP' ELSE NULL
        END,
        CASE
            WHEN kind = 'currency' THEN NULL
            WHEN exchange = 'LSE' THEN 'GBP'
            WHEN exchange IN ('NYSE', 'NASDAQ', 'NYSE_ARCA', 'CME', 'CBOT', 'NYMEX', 'COMEX', 'ICE_US') THEN 'USD'
            WHEN exchange IN ('XETRA', 'EURONEXT', 'BME', 'BORSA_ITALIANA', 'NASDAQ_HELSINKI', 'EUREX') THEN 'EUR'
            WHEN exchange = 'TADAWUL' THEN 'SAR' WHEN exchange = 'OMXC' THEN 'DKK'
            WHEN exchange = 'NASDAQ_STOCKHOLM' THEN 'SEK' WHEN exchange = 'SIX' THEN 'CHF'
            WHEN exchange = 'NSE' THEN 'INR' WHEN exchange = 'HKEX' THEN 'HKD'
            WHEN exchange = 'ASX' THEN 'AUD' WHEN exchange = 'TSX' THEN 'CAD'
            WHEN exchange = 'TSE' THEN 'JPY' WHEN exchange = 'KRX' THEN 'KRW'
            WHEN exchange = 'ICE_EU' THEN 'GBP' ELSE NULL
        END,
        CASE WHEN kind = 'currency' THEN substring(symbol from 1 for 3) ELSE NULL END,
        CASE WHEN kind = 'currency' THEN substring(symbol from 4 for 3) ELSE NULL END,
        CASE exchange
            WHEN 'NASDAQ' THEN 'US' WHEN 'NYSE' THEN 'US' WHEN 'NYSE_ARCA' THEN 'US'
            WHEN 'LSE' THEN 'GB' WHEN 'TADAWUL' THEN 'SA' WHEN 'XETRA' THEN 'DE'
            WHEN 'BME' THEN 'ES' WHEN 'BORSA_ITALIANA' THEN 'IT' WHEN 'OMXC' THEN 'DK'
            WHEN 'NASDAQ_HELSINKI' THEN 'FI' WHEN 'NASDAQ_STOCKHOLM' THEN 'SE' WHEN 'SIX' THEN 'CH'
            WHEN 'NSE' THEN 'IN' WHEN 'HKEX' THEN 'HK' WHEN 'ASX' THEN 'AU'
            WHEN 'TSX' THEN 'CA' WHEN 'TSE' THEN 'JP' WHEN 'KRX' THEN 'KR'
            WHEN 'CME' THEN 'US' WHEN 'CBOT' THEN 'US' WHEN 'NYMEX' THEN 'US'
            WHEN 'COMEX' THEN 'US' WHEN 'ICE_US' THEN 'US' WHEN 'EUREX' THEN 'DE'
            WHEN 'ICE_EU' THEN 'GB' ELSE NULL
        END,
        TRUE,
        kind <> 'index',
        'active'
    FROM seed_instrument
    ON CONFLICT (symbol, exchange) DO UPDATE SET
        symbol_alt = EXCLUDED.symbol_alt, exchange_mic = EXCLUDED.exchange_mic, kind = EXCLUDED.kind,
        name = EXCLUDED.name, asset_class = EXCLUDED.asset_class, subtype = EXCLUDED.subtype,
        currency = EXCLUDED.currency, trading_currency = EXCLUDED.trading_currency,
        base_currency = EXCLUDED.base_currency, quote_currency = EXCLUDED.quote_currency,
        listing_country = EXCLUDED.listing_country, is_tradable = EXCLUDED.is_tradable;

    -- ============== trade_lens.catalogue_watchlist ==============

    -- Standard, application-wide catalogue watchlists. These exist for every user and are separate from
    -- personalised trade_lens.watchlist rows. Re-running this seed adds missing lists/items without duplicating.
    INSERT INTO trade_lens.catalogue_watchlist (slug, name, category, description, sort_order) VALUES
        ('world-indices', 'World Indices', 'indices', 'Major global equity, volatility and regional benchmark indices.', 10),
        ('us-large-cap', 'US Large-Cap Equities', 'equities', 'Representative large-cap companies listed in the United States.', 20),
        ('us-technology', 'US Technology', 'equities', 'Major US technology, semiconductor and internet companies.', 30),
        ('uk-equities', 'UK Equities', 'equities', 'Representative companies listed on the London Stock Exchange.', 40),
        ('europe-equities', 'European Equities', 'equities', 'Representative large companies across continental European exchanges.', 50),
        ('asia-pacific-equities', 'Asia-Pacific Equities', 'equities', 'Representative listed companies across Asia-Pacific markets.', 60),
        ('japan-equities', 'Japan Equities', 'equities', 'Representative companies listed in Japan.', 65),
        ('greater-china-equities', 'Greater China Equities', 'equities', 'Representative companies listed in Hong Kong and mainland China.', 66),
        ('india-equities', 'India Equities', 'equities', 'Representative companies listed in India.', 67),
        ('australia-canada-equities', 'Australia & Canada Equities', 'equities', 'Representative companies listed in Australia and Canada.', 68),
        ('global-etfs', 'Global ETFs', 'etfs', 'Broad-market, regional, sector and thematic exchange-traded funds.', 70),
        ('fixed-income-etfs', 'Fixed Income', 'fixed_income', 'Government and corporate bond exposure through listed funds.', 80),
        ('commodities', 'Commodities', 'commodities', 'Precious metals, energy and agricultural commodity references.', 90),
        ('cryptocurrency', 'Cryptocurrency', 'crypto', 'Major digital assets and crypto market references.', 100),
        ('major-fx-pairs', 'Major FX Pairs', 'foreign_exchange', 'Major and commonly traded foreign-exchange pairs.', 110),
        ('exchange-traded-futures', 'Exchange-Traded Futures', 'derivatives', 'Selected benchmark futures roots across major derivatives venues.', 120)
    ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description,
        sort_order = EXCLUDED.sort_order, is_active = TRUE;

    -- ============== trade_lens.catalogue_watchlist_item ==============

    -- Membership is resolved against the instruments just seeded. Missing symbols are safely ignored, which
    -- allows the catalogue definitions to remain useful as the instrument universe grows. A symbol listed on more
    -- than one venue (RIO, ASML, CORN, ...) is written SYMBOL:EXCHANGE, or the list would take every listing.
    INSERT INTO trade_lens.catalogue_watchlist_item (catalogue_watchlist_id, instrument_id, sort_order)
    SELECT cw.id, i.id, members.ordinality::INTEGER
    FROM (VALUES
        ('world-indices', ARRAY['DJI','SPX','COMP','000001','DAX','HSI','MCX','NDX','N225','NIFTY','NMX','PX1','RUA','RUI','RUT','SENSEX','UKX','VIX']),
        ('us-large-cap', ARRAY['AAPL','AMZN','AXP','BAC','BRK.A','C','CVX','DIS','GOOG','GOOGL','GS','HD','JNJ','JPM','KO','MA','META','MSFT','NVDA','PG','TSLA','V','WMT','XOM']),
        ('us-technology', ARRAY['AAPL','AMD','AMZN','AVGO','DELL','GOOG','GOOGL','INTC','META','MSFT','NFLX','NVDA','ORCL','PLTR','QCOM','SNOW','TSLA']),
        ('uk-equities', ARRAY['AAL','ABF','AZN','BA.','BARC','BP','BT.A','DGE','EXPN','GLEN','GSK','HSBA','III','LLOY','LSEG','NG.','NWG','PRU','REL','RIO:LSE','RR.','SHEL','ULVR','VOD']),
        ('europe-equities', ARRAY['SAP','SIE','ALV','DTE','BAS','BMW','VOW3','AIR','MC','OR','TTE','SAN','IBE','ITX','ENEL','ISP','UCG','NESN','ROG','NOVN','ASML:EURONEXT','INGA','ADYEN']),
        ('asia-pacific-equities', ARRAY['7203','6758','9984','6861','7974','8306','8035','6501','8058','9432','0700','9988','0005','1299','3690','9618','0941','1810','0001','005930','000660','035420','005380','RELIANCE','TCS','HDFCBANK','INFY','ICICIBANK','ITC','BHARTIARTL','WIPRO','CBA','BHP','CSL','WBC','NAB']),
        ('japan-equities', ARRAY['7203','6758','9984','6861','7974','8306','8035','6501','8058','9432']),
        ('greater-china-equities', ARRAY['0700','9988','0005','1299','3690','9618','0941','1810','0001','BABA']),
        ('india-equities', ARRAY['RELIANCE','TCS','HDFCBANK','INFY','ICICIBANK','ITC','BHARTIARTL','WIPRO']),
        ('australia-canada-equities', ARRAY['CBA','BHP','CSL','WBC','NAB','RY','TD','ENB','CNQ','BMO']),
        ('global-etfs', ARRAY['SPY','IVV','VOO','VTI','QQQ','DIA','IWM','RSP','VTV','VUG','SCHD','ARKK','XLF','XLK','XLE','XLI','XLV','XLY','XLP','XLU','XLB','XLRE','SMH','SOXX','IBB','KRE','EFA','EEM','VWO','VEA','VGK','EWJ','FXI','MCHI','INDA','EWZ','EWU','EWC','AAXJ','GLD','IAU','SLV','PPLT','CPER','USO','BNO','UNG','DBA','CORN:NYSE_ARCA','WEAT','SOYB','DBC','PDBC','TLT','IEF','SHY','SGOV','BND','AGG','HYG','LQD','TIP','EMB','BIL','VNQ','REET','IBIT','FBTC','ETHA','ETHE']),
        ('fixed-income-etfs', ARRAY['BND','AGG','TLT','IEF','SHY','LQD','HYG','TIP','BIL']),
        ('commodities', ARRAY['XAUUSD','XAGUSD','XPTUSD','XPDUSD','WTI','BRENT','NATGAS','GOLD','SILVER','COPPER','PLATINUM','PALLADIUM','CORN:CBOT','WHEAT','SOYBEAN','SUGAR','COFFEE','COCOA','COTTON','LUMBER','LEANHOGS','LIVE_CATTLE','RBOB','HEATOIL']),
        ('cryptocurrency', ARRAY['BTC-USD','ETH-USD','SOL-USD','XRP-USD','ADA-USD','DOGE-USD','AVAX-USD','LINK-USD','LTC-USD','BCH-USD','DOT-USD','ATOM-USD','UNI-USD','ETC-USD','XLM-USD','NEAR-USD','AAVE-USD','FIL-USD','ICP-USD','APT-USD','ARB-USD','OP-USD','SUI-USD','SHIB-USD','TRX-USD','TON-USD','XMR-USD','BTC-EUR','ETH-EUR','BTC-GBP','ETH-GBP']),
        ('major-fx-pairs', ARRAY['EURUSD','USDJPY','GBPUSD','USDCHF','AUDUSD','USDCAD','NZDUSD','EURGBP','EURJPY','GBPJPY','EURCHF','USDCNH']),
        ('exchange-traded-futures', ARRAY['ES','NQ','YM','RTY','ZN','ZB','ZF','ZT','6E','6B','6J','6A','6C','6S','DX','FDAX','FESX','FGBL','FTSE','NK','HSI_F'])
    ) AS groups(slug, symbols)
    JOIN trade_lens.catalogue_watchlist cw ON cw.slug = groups.slug
    CROSS JOIN LATERAL unnest(groups.symbols) WITH ORDINALITY AS members(symbol, ordinality)
    JOIN seed_instrument si ON si.symbol = split_part(members.symbol, ':', 1)
        AND (strpos(members.symbol, ':') = 0 OR si.exchange = split_part(members.symbol, ':', 2))
    JOIN trade_lens.instrument i ON i.symbol = si.symbol AND i.exchange = si.exchange
    ON CONFLICT (catalogue_watchlist_id, instrument_id) DO UPDATE
        SET sort_order = EXCLUDED.sort_order;

    -- ============== trade_lens.user_profile ==============

    IF me IS NULL THEN
        RETURN;
    END IF;

    -- Watchlists hang off the profile; schema.sql makes one for every account, but don't depend on the order run.
    INSERT INTO trade_lens.user_profile (user_id) VALUES (me) ON CONFLICT (user_id) DO NOTHING;

    -- ============== trade_lens.watchlist ==============

    DELETE FROM trade_lens.watchlist WHERE user_id = me;
    INSERT INTO trade_lens.watchlist (user_id, name) VALUES
        (me, 'Indices'), (me, 'Equity sectors'), (me, 'US Tech'), (me, 'Financials'), (me, 'Energy')
    ON CONFLICT (user_id, name) DO NOTHING;

    -- ============== trade_lens.watchlist_item ==============
    DELETE FROM trade_lens.watchlist_item WHERE watchlist_id IN (SELECT id FROM trade_lens.watchlist WHERE user_id = me);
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
