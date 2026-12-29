// Rondo Highlights ingestion config: competitions and the YouTube channels we trust.
//
// GLOBAL AUDIENCE: we keep every embeddable video, whatever country it's limited
// to, and record its country restrictions. The site then picks, per visitor, a
// cut that actually plays in their country. So the channel lists mix:
//   - rights-holder broadcasters (often one country only, usually the best/extended cuts)
//   - official league / federation / club / national-team channels (usually worldwide)
//
// Channels are listed in PRIORITY order per competition: when a match has several
// playable videos of the same length, the earliest channel wins.
//
// `mustMatch`: regex a title must satisfy for that channel (multi-sport or
// multi-competition channels). Club and national-team channels are shared across
// competitions; for them we rely on competition keywords in titles (see detectComps
// in lib/match.mjs) plus the fixture's teams and date.
//
// Handles that don't resolve are skipped with a warning. All handles below were
// resolved on 2026-09-27; add more clubs/federations to improve coverage.

// ---------------------------------------------------------------- channel pools
const ch = (handle, extra = {}) => ({ handle, tier: 'broadcaster', ...extra });

/** Premier League clubs (2026/27) with official channels we could verify. */
export const PL_CLUBS = [
  '@arsenal', '@avfcofficial', '@afcbournemouth', '@BrentfordFC', '@OfficialBHAFC', '@chelseafc',
  '@CoventryCityFC', '@OfficialCPFC', '@Everton', '@FulhamFC', '@hullcityofficial', '@IpswichTown',
  '@LeedsUnited', '@LiverpoolFC', '@mancity', '@manutd', '@NUFC', '@NottinghamForestFC',
  '@SunderlandAFC', '@TottenhamHotspur',
].map((h) => ch(h, { tier: 'club' }));

/**
 * La Liga clubs (2026/27) not already in EURO_CLUBS (resolved 2026-10-27). LALIGA's own
 * channel refuses embeds in the US, so these are the only cut US visitors get for games
 * ESPN FC skips.
 */
export const LALIGA_CLUBS = [
  '@deportivoalaves1921', '@AthleticClubTV', '@CAOsasunaTV', '@RCCelta', '@elchec.f.', '@RCDEspanyol',
  '@GetafeCFMedia', '@LevanteUD', '@MalagaCF', '@RRacingClub', '@RayoVallecanoTV', '@RCDeportivo',
  '@RealSociedadTV', '@SevillaFC', '@ValenciaCF',
].map((h) => ch(h, { tier: 'club' }));

/**
 * Ligue 1 clubs (2026/27) not already in EURO_CLUBS whose own match summaries play
 * worldwide (checked 2026-11-24). The Ligue 1 channel refuses embeds in Germany, so these
 * and the EURO_CLUBS are what German visitors get.
 */
export const LIGUE1_CLUBS = ['@ogcnice', '@ToulouseFC', '@ParisFC', '@ESTAC'].map((h) => ch(h, { tier: 'club' }));

/** Big European clubs: their channels carry UCL/UEL highlights worldwide. */
export const EURO_CLUBS = [
  '@realmadrid', '@fcbarcelona', '@atleticodemadrid', '@RealBetis', '@VillarrealCF',
  '@fcbayern', '@BVB', '@RBLeipzig', '@VfB', '@Eintracht',
  '@PSG', '@OM_Officiel', '@OlympiqueLyonnais', '@LOSC', '@ASMonaco',
  '@juventus', '@inter', '@acmilan', '@sscnapoli', '@ASRoma', '@AtalantaBC',
  '@SLBenfica', '@fcporto', '@SportingCP', '@AFCAjax', '@PSV', '@Feyenoord',
  '@CelticFC', '@RangersFC', '@Galatasaray', '@Fenerbahce', '@ClubBrugge',
].map((h) => ch(h, { tier: 'club' }));

/**
 * Extra rules for federation channels whose match-tagged uploads aren't all highlights
 * (Serbia's FSS tags interviews and press conferences "SRBIJA - HOLANDIJA 1:2 <name>").
 */
const NATION_RULES = {
  '@FSSrbije': { mustMatch: 'highlights|sa[zž]etak|golovi' },
};

/** National-team / federation channels (Nations League, Euros, World Cup). */
export const NATIONS = [
  '@England', '@DFB', '@SeFutbol', '@FFF', '@OnsOranje', '@FAWales', '@ScotlandNationalTeam',
  '@LaczyNasPilka', '@OEFB', '@nazionaledicalcio', '@FPF.Oficial', '@royalbelgianfa', '@hns.family',
  '@DBUTV', '@norges.fotballforbund', '@svenskfotboll', '@sfvasf', '@MLSZTV', '@FAITV', '@OfficialIrishFA',
  '@FRFTVofficial', '@FSSrbije', '@sfzofficial', '@nzssi', '@TFF', '@uafukraine', '@EthnikiOmada', '@footballiceland',
  '@belarusff', '@EJLTV', '@ΚΥΠΡΙΑΚΗΟΜΟΣΠΟΝΔΙΑΠΟΔΟΣΦΑΙΡΟΥ',
].map((h) => ch(h, { tier: 'nation', ...NATION_RULES[h] }));

// ---------------------------------------------------------------- competitions
// source: 'fixtures' → fixtures from football-data.org (free tier), videos matched to them
//         'videos'   → no fixture feed: matches are discovered from highlight titles
//                      (lib/videos.mjs; no competition uses this at the moment)
// highlightly: league id on Highlightly (free plan): fixtures come from there instead of
//              football-data.org, which has no Europa League or Nations League for free
// archive: finished tournament; only ingested when missing or requested (--only=WC)
// optional: skipped quietly if football-data.org says the plan doesn't include it

export const COMPETITIONS = [
  {
    code: 'PL', name: 'Premier League', short: 'Premier League', country: 'England', color: '#8B5CF6',
    group: 'league', roundLabel: 'Matchweek', source: 'fixtures',
    channels: [ch('@NBCSports', { mustMatch: 'premier league' }), ch('@SkySportsPremierLeague'), ch('@TNTSportsFootball', { mustMatch: 'premier league' }), ...PL_CLUBS],
  },
  {
    code: 'PD', name: 'La Liga', short: 'La Liga', country: 'Spain', color: '#F97316',
    group: 'league', roundLabel: 'Matchweek', source: 'fixtures',
    channels: [ch('@ESPNFC', { mustMatch: 'laliga|la liga' }), ch('@LaLiga'), ...EURO_CLUBS, ...LALIGA_CLUBS],
  },
  {
    code: 'SA', name: 'Serie A', short: 'Serie A', country: 'Italy', color: '#0EA5E9',
    group: 'league', roundLabel: 'Matchweek', source: 'fixtures',
    channels: [ch('@CBSSportsGolazo', { mustMatch: 'serie a' }), ch('@seriea'), ...EURO_CLUBS],
  },
  {
    code: 'BL1', name: 'Bundesliga', short: 'Bundesliga', country: 'Germany', color: '#EF4444',
    group: 'league', roundLabel: 'Matchday', source: 'fixtures',
    // The league's own channel is blocked in Germany, Austria, Switzerland, Liechtenstein and
    // Luxembourg; ZDF's sportstudio fußball has every match for Germany (titles: see
    // TITLED_CHANNELS in lib/match.mjs).
    channels: [ch('@bundesliga', { mustMatch: 'bundesliga(?!\\s*2\\b)' }), ch('@sportstudiofussball'), ...EURO_CLUBS],
  },
  {
    code: 'FL1', name: 'Ligue 1', short: 'Ligue 1', country: 'France', color: '#22C55E',
    group: 'league', roundLabel: 'Matchweek', source: 'fixtures',
    channels: [ch('@beINSPORTSUSA', { mustMatch: 'ligue 1' }), ch('@Ligue1'), ...EURO_CLUBS, ...LIGUE1_CLUBS],
  },
  {
    code: 'CL', name: 'Champions League', short: 'Champions League', country: 'Europe', color: '#3B82F6',
    group: 'europe', roundLabel: 'Matchday', source: 'fixtures',
    channels: [ch('@CBSSportsGolazo', { mustMatch: '\\bucl\\b|champions league' }), ch('@TNTSportsFootball', { mustMatch: 'champions league' }), ...PL_CLUBS, ...EURO_CLUBS],
  },
  {
    code: 'EL', name: 'Europa League', short: 'Europa League', country: 'Europe', color: '#F59E0B',
    group: 'europe', roundLabel: 'Matchday', source: 'fixtures', highlightly: 3337,
    // RTL Sport (Germany only) posts 8-9 matches a matchday, titled in German ("AC Mailand vs.
    // Ferencvaros Budapest - Highlights | UEFA Europa League | RTL Sport"), among NFL clips.
    channels: [ch('@CBSSportsGolazoEurope', { mustMatch: '\\buel\\b|europa league' }), ch('@TNTSportsFootball', { mustMatch: 'europa league' }), ch('@RTLSport', { mustMatch: 'europa league' }), ...PL_CLUBS, ...EURO_CLUBS],
  },
  {
    code: 'UNL', name: 'UEFA Nations League', short: 'Nations League', country: 'Europe', color: '#14B8A6',
    group: 'national', roundLabel: 'Matchday', source: 'fixtures', highlightly: 5039,
    // TUDN (US Spanish-language rights) posts a ~15 min cut and a ~25 min "super extended"
    // cut of every match, titled in Spanish or English. Its goal clips never say
    // "highlights", and it sometimes writes "HIGHLIGTS", hence "highlig". It also covers the
    // CONCACAF Nations League, which is not ours.
    channels: [
      ch('@FOXSports', { mustMatch: 'nations league' }),
      ch('@FOXSoccer', { mustMatch: 'nations league' }),
      ch('@tudn_usa', { mustMatch: '^(?!.*concacaf)(?=.*nations league)(?=.*highlig)' }),
      ...NATIONS,
    ],
  },
  {
    code: 'WC', name: 'FIFA World Cup', short: 'World Cup', country: 'World', color: '#E11D48',
    group: 'national', roundLabel: 'Matchday', source: 'fixtures', season: 2026,
    archive: true, since: '2026-06-01', maxPages: 80,
    // FOX held the US rights and posted highlights on @FOXSports; FIFA's own uploads refuse
    // embeds in the US even though the Data API reports them as playable everywhere.
    channels: [ch('@FOXSports', { mustMatch: 'world cup' }), ch('@FOXSoccer', { mustMatch: 'world cup' }), ch('@FIFA', { mustMatch: 'world cup' }), ...NATIONS],
  },
  {
    code: 'EC', name: 'UEFA European Championship', short: 'Euros', country: 'Europe', color: '#6366F1',
    group: 'national', roundLabel: 'Matchday', source: 'fixtures', optional: true,
    channels: [ch('@FOXSoccer', { mustMatch: '\\beuro\\b' }), ch('@UEFA', { mustMatch: '\\beuro 20\\d\\d\\b' }), ...NATIONS],
  },
];

// How long after kick-off we accept a highlight upload.
export const MATCH_WINDOW_HOURS = 24 * 5;

// How far back to scan channel uploads on a normal run (override with --since).
export const DEFAULT_LOOKBACK_DAYS = 10;

// Safety cap on pages (50 videos each) read per channel per run.
export const MAX_PAGES_PER_CHANNEL = 12;

/**
 * Countries where a channel's uploads refuse to play in embeds (player error 150) even
 * though the Data API reports no restriction. Found by testing on the live site; merged
 * into each video's allow/block lists at ingest. Keyed by channel id.
 */
// Countries whose visitors get the source registry's selection (scripts/sources.mjs, scripts/lib/registry.mjs)
// instead of the default list: each checked by hand from there (embedding, commentary, local broadcasters).
// Every other country keeps the default list. Empty = the registry is off.
export const REGISTRY_COUNTRIES = ['US', 'GB', 'CA', 'MX', 'IN', 'DE', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'NL', 'KR', 'ZA', 'BR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'];

export const EMBED_BLOCKED = {
  UCpcTrCXblq78GZrTUTLWeBw: ['US'], // FIFA: World Cup 2026 highlights (checked 2026-09-28)
  'UCTv-XvfzLX3i4IGWAm4sbmA': ['US', 'GB', 'CA', 'MX', 'IN', 'DE', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'NL', 'KR', 'ZA', 'BR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // LALIGA EA SPORTS: every match summary (US 2026-10-27, GB and CA 2026-11-25, MX, IN 2026-11-26, DE, FR 2026-12-12, ID 2026-12-14, BD 2026-12-15, AU 2026-12-16, AE 2026-12-17, SG 2026-12-17, IT 2026-12-18, BE 2026-12-19, CH 2026-12-20, ES, its home market, 2026-12-21; PL 2026-12-21; SE 2026-12-21; UA 2026-12-21; LB 2026-12-21; AT 2026-12-22; LI 2026-12-22; LU 2026-12-22; CZ 2026-12-22; SK 2026-12-22; ET 2026-12-23; TZ 2026-12-23; MM 2026-12-23; CO 2026-12-23; AR 2026-12-23; AF 2026-12-24; AO 2026-12-24; UZ 2026-12-24; GH 2026-12-24; MZ 2026-12-24; KZ 2026-12-26; RO 2026-12-26; SO 2026-12-26; BJ 2026-12-26; AZ 2026-12-26; GR 2026-12-27; IL 2026-12-27; PG 2026-12-27; TJ 2026-12-27; SL 2026-12-27; KG 2026-12-27; RS 2026-12-27; BG 2026-12-27; DK 2026-12-27; FI 2026-12-27; LR 2026-12-27; GE 2026-12-27; HR 2026-12-27; AL 2026-12-27; AM 2026-12-27; BA 2026-12-27; BW 2026-12-27; GM 2026-12-27; JM 2026-12-27; LT 2026-12-27; MN 2026-12-27; LV 2026-12-27; MD 2026-12-27; MK 2026-12-27; TT 2026-12-27; EE 2026-12-27; MU 2026-12-27; FJ 2026-12-27; KM 2026-12-27; GY 2026-12-27; ME 2026-12-27; SI 2026-12-28; MT 2026-12-28; CV 2026-12-28; BS 2026-12-28; BB 2026-12-28; BZ 2026-12-28; SR 2026-12-28; LC 2026-12-28; SC 2026-12-28; AG 2026-12-28; AD 2026-12-28; KY 2026-12-28; BM 2026-12-28; GL 2026-12-28; TR 2026-12-28; SN 2026-12-28; PT 2026-12-28; NO 2026-12-28; IS 2026-12-28; GU 2026-12-28; MC 2026-12-28; EG 2026-12-28; IQ 2026-12-28; YE 2026-12-28; NP 2026-12-28; LK 2026-12-28; TD 2026-12-28; TN 2026-12-28; JO 2026-12-28; LY 2026-12-28; KW 2026-12-28; QA 2026-12-28; BH 2026-12-28; BT 2026-12-28; MV 2026-12-28; DZ 2026-12-28; MA 2026-12-28; NZ 2026-12-28; IE 2026-12-28; PH 2026-12-28)
  UCQsH5XtIc9hONE1BQjucM0g: ['DE', 'US', 'GB', 'CA', 'MX', 'IN', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'NL', 'KR', 'ZA', 'BR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // Ligue 1 McDonald's: every match summary (DE, US 2026-11-24; GB, CA 2026-11-25; MX, IN 2026-11-26; FR, its home market, 2026-12-12; ID 2026-12-14; BD 2026-12-15; AU 2026-12-16, AE 2026-12-17, SG 2026-12-17, IT 2026-12-18, BE 2026-12-19, CH 2026-12-20, ES, its home market, 2026-12-21; PL 2026-12-21; SE 2026-12-21; UA 2026-12-21; LB 2026-12-21; AT 2026-12-22; LI 2026-12-22; LU 2026-12-22; CZ 2026-12-22; SK 2026-12-22; ET 2026-12-23; TZ 2026-12-23; MM 2026-12-23; CO 2026-12-23; AR 2026-12-23; AF 2026-12-24; AO 2026-12-24; UZ 2026-12-24; GH 2026-12-24; MZ 2026-12-24; KZ 2026-12-26; RO 2026-12-26; SO 2026-12-26; BJ 2026-12-26; AZ 2026-12-26; GR 2026-12-27; IL 2026-12-27; PG 2026-12-27; TJ 2026-12-27; SL 2026-12-27; KG 2026-12-27; RS 2026-12-27; BG 2026-12-27; DK 2026-12-27; FI 2026-12-27; LR 2026-12-27; GE 2026-12-27; HR 2026-12-27; AL 2026-12-27; AM 2026-12-27; BA 2026-12-27; BW 2026-12-27; GM 2026-12-27; JM 2026-12-27; LT 2026-12-27; MN 2026-12-27; LV 2026-12-27; MD 2026-12-27; MK 2026-12-27; TT 2026-12-27; EE 2026-12-27; MU 2026-12-27; FJ 2026-12-27; KM 2026-12-27; GY 2026-12-27; ME 2026-12-27; SI 2026-12-28; MT 2026-12-28; CV 2026-12-28; BS 2026-12-28; BB 2026-12-28; BZ 2026-12-28; SR 2026-12-28; LC 2026-12-28; SC 2026-12-28; AG 2026-12-28; AD 2026-12-28; KY 2026-12-28; BM 2026-12-28; GL 2026-12-28; TR 2026-12-28; SN 2026-12-28; PT 2026-12-28; NO 2026-12-28; IS 2026-12-28; GU 2026-12-28; MC 2026-12-28; EG 2026-12-28; IQ 2026-12-28; YE 2026-12-28; NP 2026-12-28; LK 2026-12-28; TD 2026-12-28; TN 2026-12-28; JO 2026-12-28; LY 2026-12-28; KW 2026-12-28; QA 2026-12-28; BH 2026-12-28; BT 2026-12-28; MV 2026-12-28; DZ 2026-12-28; MA 2026-12-28; NZ 2026-12-28; IE 2026-12-28; PH 2026-12-28)
  UCBJeMCIeLQos7wacox4hmLQ: ['GB', 'CA', 'MX', 'IN', 'DE', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'KR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // Serie A: every cut, even in Italy, its home market (GB, CA checked 2026-11-25; MX, IN 2026-11-26; DE, FR 2026-12-12; ID 2026-12-14; BD 2026-12-15; AU 2026-12-16, AE 2026-12-17, SG 2026-12-17, IT 2026-12-18, BE 2026-12-19, CH 2026-12-20, ES, its home market, 2026-12-21; PL 2026-12-21; SE 2026-12-21; UA 2026-12-21; LB 2026-12-21; AT 2026-12-22; LI 2026-12-22; LU 2026-12-22; CZ 2026-12-22; SK 2026-12-22; ET 2026-12-23; TZ 2026-12-23; MM 2026-12-23; CO 2026-12-23; AR 2026-12-23; AF 2026-12-24; AO 2026-12-24; UZ 2026-12-24; GH 2026-12-24; MZ 2026-12-24; KZ 2026-12-26; RO 2026-12-26; SO 2026-12-26; BJ 2026-12-26; AZ 2026-12-26; GR 2026-12-27; IL 2026-12-27; PG 2026-12-27; TJ 2026-12-27; SL 2026-12-27; KG 2026-12-27; RS 2026-12-27; BG 2026-12-27; DK 2026-12-27; FI 2026-12-27; LR 2026-12-27; GE 2026-12-27; HR 2026-12-27; AL 2026-12-27; AM 2026-12-27; BA 2026-12-27; BW 2026-12-27; GM 2026-12-27; JM 2026-12-27; LT 2026-12-27; MN 2026-12-27; LV 2026-12-27; MD 2026-12-27; MK 2026-12-27; TT 2026-12-27; EE 2026-12-27; MU 2026-12-27; FJ 2026-12-27; KM 2026-12-27; GY 2026-12-27; ME 2026-12-27; SI 2026-12-28; MT 2026-12-28; CV 2026-12-28; BS 2026-12-28; BB 2026-12-28; BZ 2026-12-28; SR 2026-12-28; LC 2026-12-28; SC 2026-12-28; AG 2026-12-28; AD 2026-12-28; KY 2026-12-28; BM 2026-12-28; GL 2026-12-28; TR 2026-12-28; SN 2026-12-28; PT 2026-12-28; NO 2026-12-28; IS 2026-12-28; GU 2026-12-28; MC 2026-12-28; EG 2026-12-28; IQ 2026-12-28; YE 2026-12-28; NP 2026-12-28; LK 2026-12-28; TD 2026-12-28; TN 2026-12-28; JO 2026-12-28; LY 2026-12-28; KW 2026-12-28; QA 2026-12-28; BH 2026-12-28; BT 2026-12-28; MV 2026-12-28; DZ 2026-12-28; MA 2026-12-28; NZ 2026-12-28; IE 2026-12-28; PH 2026-12-28)
  UC6UL29enLNe4mqwTfAyeNuw: ['GB', 'CA', 'MX', 'IN', 'DE', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'KR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // Bundesliga: every cut (GB, CA checked 2026-11-25; MX, IN 2026-11-26; DE 2026-12-12, also region-blocked there; FR 2026-12-12; ID 2026-12-14; BD 2026-12-15; AU 2026-12-16, AE 2026-12-17, SG 2026-12-17, IT 2026-12-18, BE 2026-12-19, CH 2026-12-20, ES, its home market, 2026-12-21; PL 2026-12-21; SE 2026-12-21; UA 2026-12-21; LB 2026-12-21; AT 2026-12-22; LI 2026-12-22; LU 2026-12-22; CZ 2026-12-22; SK 2026-12-22; ET 2026-12-23; TZ 2026-12-23; MM 2026-12-23; CO 2026-12-23; AR 2026-12-23; AF 2026-12-24; AO 2026-12-24; UZ 2026-12-24; GH 2026-12-24; MZ 2026-12-24; KZ 2026-12-26; RO 2026-12-26; SO 2026-12-26; BJ 2026-12-26; AZ 2026-12-26; GR 2026-12-27; IL 2026-12-27; PG 2026-12-27; TJ 2026-12-27; SL 2026-12-27; KG 2026-12-27; RS 2026-12-27; BG 2026-12-27; DK 2026-12-27; FI 2026-12-27; LR 2026-12-27; GE 2026-12-27; HR 2026-12-27; AL 2026-12-27; AM 2026-12-27; BA 2026-12-27; BW 2026-12-27; GM 2026-12-27; JM 2026-12-27; LT 2026-12-27; MN 2026-12-27; LV 2026-12-27; MD 2026-12-27; MK 2026-12-27; TT 2026-12-27; EE 2026-12-27; MU 2026-12-27; FJ 2026-12-27; KM 2026-12-27; GY 2026-12-27; ME 2026-12-27; SI 2026-12-28; MT 2026-12-28; CV 2026-12-28; BS 2026-12-28; BB 2026-12-28; BZ 2026-12-28; SR 2026-12-28; LC 2026-12-28; SC 2026-12-28; AG 2026-12-28; AD 2026-12-28; KY 2026-12-28; BM 2026-12-28; GL 2026-12-28; TR 2026-12-28; SN 2026-12-28; PT 2026-12-28; NO 2026-12-28; IS 2026-12-28; GU 2026-12-28; MC 2026-12-28; EG 2026-12-28; IQ 2026-12-28; YE 2026-12-28; NP 2026-12-28; LK 2026-12-28; TD 2026-12-28; TN 2026-12-28; JO 2026-12-28; LY 2026-12-28; KW 2026-12-28; QA 2026-12-28; BH 2026-12-28; BT 2026-12-28; MV 2026-12-28; DZ 2026-12-28; MA 2026-12-28; NZ 2026-12-28; IE 2026-12-28; PH 2026-12-28)
  'UC7am34-1rGU_ky1vWYnoOJQ': ['GB', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'BE', 'CH', 'NG', 'PK', 'JP', 'NL', 'KR', 'ZA', 'BR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // German Football (DFB, English): refused in GB and FR 2026-12-12, ID 2026-12-14, BD 2026-12-15 and AU 2026-12-16, AE 2026-12-17, BE 2026-12-19, CH 2026-12-20, over a VPN (it also refuses VPN viewers on youtube.com, so real UK visitors may be fine; PL 2026-12-21; SE 2026-12-21; UA 2026-12-21; LB 2026-12-21; AT 2026-12-22; LI 2026-12-22; LU 2026-12-22; CZ 2026-12-22; SK 2026-12-22; ET 2026-12-23; TZ 2026-12-23; MM 2026-12-23; CO 2026-12-23; AR 2026-12-23; AF 2026-12-24; AO 2026-12-24; UZ 2026-12-24; GH 2026-12-24; MZ 2026-12-24; KZ 2026-12-26; RO 2026-12-26; SO 2026-12-26; BJ 2026-12-26; AZ 2026-12-26; GR 2026-12-27; IL 2026-12-27; PG 2026-12-27; TJ 2026-12-27; SL 2026-12-27; KG 2026-12-27; RS 2026-12-27; BG 2026-12-27; DK 2026-12-27; FI 2026-12-27; LR 2026-12-27; GE 2026-12-27; HR 2026-12-27; AL 2026-12-27; AM 2026-12-27; BA 2026-12-27; BW 2026-12-27; GM 2026-12-27; JM 2026-12-27; LT 2026-12-27; MN 2026-12-27; LV 2026-12-27; MD 2026-12-27; MK 2026-12-27; TT 2026-12-27; EE 2026-12-27; MU 2026-12-27; FJ 2026-12-27; KM 2026-12-27; GY 2026-12-27; ME 2026-12-27; SI 2026-12-28; MT 2026-12-28; CV 2026-12-28; BS 2026-12-28; BB 2026-12-28; BZ 2026-12-28; SR 2026-12-28; LC 2026-12-28; SC 2026-12-28; AG 2026-12-28; AD 2026-12-28; KY 2026-12-28; BM 2026-12-28; GL 2026-12-28; TR 2026-12-28; SN 2026-12-28; PT 2026-12-28; NO 2026-12-28; IS 2026-12-28; GU 2026-12-28; MC 2026-12-28; EG 2026-12-28; IQ 2026-12-28; YE 2026-12-28; NP 2026-12-28; LK 2026-12-28; TD 2026-12-28; TN 2026-12-28; JO 2026-12-28; LY 2026-12-28; KW 2026-12-28; QA 2026-12-28; BH 2026-12-28; BT 2026-12-28; MV 2026-12-28; DZ 2026-12-28; MA 2026-12-28; NZ 2026-12-28; IE 2026-12-28; PH 2026-12-28)
  'UC0R-isVeRhMDe3vFTWP5Spg': ['GB', 'CA', 'MX', 'IN', 'DE', 'FR', 'ID', 'BD', 'AU', 'AE', 'SG', 'IT', 'BE', 'CH', 'NG', 'PK', 'JP', 'NL', 'KR', 'ZA', 'BR', 'ES', 'KE', 'HU', 'PL', 'SE', 'UA', 'LB', 'AT', 'LI', 'LU', 'CZ', 'SK', 'ET', 'TZ', 'MM', 'CO', 'AR', 'AF', 'AO', 'UZ', 'GH', 'MZ', 'MG', 'BF', 'TW', 'MW', 'ZM', 'KZ', 'RO', 'SO', 'BJ', 'AZ', 'GR', 'IL', 'PG', 'TJ', 'SL', 'KG', 'RS', 'BG', 'DK', 'FI', 'LR', 'GE', 'HR', 'AL', 'AM', 'BA', 'BW', 'GM', 'JM', 'LT', 'MN', 'LV', 'MD', 'MK', 'TT', 'EE', 'MU', 'FJ', 'KM', 'GY', 'ME', 'SI', 'MT', 'CV', 'BS', 'BB', 'BZ', 'SR', 'LC', 'SC', 'AG', 'AD', 'KY', 'BM', 'GL', 'TR', 'SN', 'PT', 'NO', 'IS', 'GU', 'MC', 'EG', 'IQ', 'YE', 'NP', 'LK', 'TD', 'TN', 'JO', 'LY', 'KW', 'QA', 'BH', 'BT', 'MV', 'DZ', 'MA', 'NZ', 'IE', 'PH', 'IM', 'JE', 'TH', 'MY', 'KH', 'LA', 'BN', 'GT', 'DO', 'HN', 'SV', 'CR', 'PA', 'PE', 'CL', 'EC', 'BO', 'PY', 'UY', 'PR', 'MR', 'VE'], // Atalanta: its match cuts (GB, CA checked 2026-11-25, MX 2026-11-26, DE, FR 2026-12-12, ID 2026-12-14, BD 2026-12-15, AU 2026-12-16, AE 2026-12-17, IT, its home market, 2026-12-18, BE 2026-12-19, CH 2026-12-20 and ZA, BR, ES, KE, HU, PL, SE, UA, LB 2026-12-21, AT 2026-12-22 assumed (no pick there to test); India not tested, assumed like the rest; ET 2026-12-23 assumed; TZ 2026-12-23 assumed; MM 2026-12-23 assumed; CO 2026-12-23 assumed; AR 2026-12-23 assumed; AF 2026-12-24 assumed; AO 2026-12-24 assumed; UZ 2026-12-24 assumed; GH 2026-12-24 assumed; MZ 2026-12-24 assumed; KZ 2026-12-26 assumed; RO 2026-12-26 assumed; SO 2026-12-26 assumed; BJ 2026-12-26 assumed; AZ 2026-12-26 assumed; GR 2026-12-27 assumed; IL 2026-12-27 assumed; PG 2026-12-27 assumed; TJ 2026-12-27 assumed; SL 2026-12-27 assumed; KG 2026-12-27 assumed; RS 2026-12-27 assumed; BG 2026-12-27 assumed; DK 2026-12-27 assumed; FI 2026-12-27 assumed; LR 2026-12-27 assumed; GE 2026-12-27 assumed; HR 2026-12-27 assumed; AL 2026-12-27 assumed; AM 2026-12-27 assumed; BA 2026-12-27 assumed; BW 2026-12-27 assumed; GM 2026-12-27 assumed; JM 2026-12-27 assumed; LT 2026-12-27 assumed; MN 2026-12-27 assumed; LV 2026-12-27 assumed; MD 2026-12-27 assumed; MK 2026-12-27 assumed; TT 2026-12-27 assumed; EE 2026-12-27 assumed; MU 2026-12-27 assumed; FJ 2026-12-27 assumed; KM 2026-12-27 assumed; GY 2026-12-27 assumed; ME 2026-12-27 assumed; SI 2026-12-28 assumed; MT 2026-12-28 assumed; CV 2026-12-28 assumed; BS 2026-12-28 assumed; BB 2026-12-28 assumed; BZ 2026-12-28 assumed; SR 2026-12-28 assumed; LC 2026-12-28 assumed; SC 2026-12-28 assumed; AG 2026-12-28 assumed; AD 2026-12-28 assumed; KY 2026-12-28 assumed; BM 2026-12-28 assumed; GL 2026-12-28 assumed; TR 2026-12-28 assumed; SN 2026-12-28 assumed; PT 2026-12-28 assumed; NO 2026-12-28 assumed; IS 2026-12-28 assumed; GU 2026-12-28 assumed; MC 2026-12-28 assumed; EG 2026-12-28 assumed; IQ 2026-12-28 assumed; YE 2026-12-28 assumed; NP 2026-12-28 assumed; LK 2026-12-28 assumed; TD 2026-12-28 assumed; TN 2026-12-28 assumed; JO 2026-12-28 assumed; LY 2026-12-28 assumed; KW 2026-12-28 assumed; QA 2026-12-28 assumed; BH 2026-12-28 assumed; BT 2026-12-28 assumed; MV 2026-12-28 assumed; DZ 2026-12-28 assumed; MA 2026-12-28 assumed; NZ 2026-12-28 assumed; IE 2026-12-28 assumed; PH 2026-12-28 assumed)
};
