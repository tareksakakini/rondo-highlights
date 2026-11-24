// Highlight sources per competition and country: which channel's cut a visitor gets, in order.
// The readable version, with how each was chosen and measured, is the "Highlight Sources by
// League and Country" doc; keep the two in step.
//
// A source is a channel plus the title format of its highlights cut. Only a title that fits
// a source's format counts as that source's cut, so a channel's interviews, cams, women's
// and youth games never get in. The fixture is still found from the team names and date
// (lib/match.mjs), and a title that names another competition is left to that one.
//
//   SOURCES[code][country] = { extended: [...], short: [...] }   sources in rank order
//   source = { handle, cut, format, lang, commentary, team?, aliases?, note? }
//     cut         'short' | 'extended': which slot this source's videos fill
//     format      RegExp the title must match
//     lang        commentary language ('en', 'es', ...), null when there is none
//     commentary  true | false, checked on the watch page (transcript or audio)
//     team        a club channel: its club (football-data name). Club sources rank by the
//                 club's side in the match: the home club's cut first, then the away club's.
//     aliases     extra names this channel uses for a club ({ 'Ipswich Town FC': ['town'] })
//
// Formats are tested on the title without trailing emoji ("| Premier League Highlights ▶️🔵").
// A country without an entry keeps today's matcher until it is surveyed.

const club = (handle, team, short, extended, extra = {}) => [
  { handle, team, cut: 'short', format: short, lang: 'en', commentary: true, ...extra },
  { handle, team, cut: 'extended', format: extended, lang: 'en', commentary: true, ...extra },
];

// Premier League club channels, checked 2026-11-24: every one has English commentary
// (Spurs by audio, its captions are off). Formats from their 2026/27 uploads.
const PL_CLUBS = [
  ...club('@arsenal', 'Arsenal FC', /(^|\| )HIGHLIGHTS \|/, /EXTENDED HIGHLIGHTS/i),
  ...club('@avfcofficial', 'Aston Villa FC', /\| Premier League Hi\w*ts\s*$|\| HIGHLIGHTS\s*$/i, /\| Premier League Extended Highlights\s*$/i),
  // Titled "<storyline> | AFC Bournemouth 2-0 Leeds United", no "highlights".
  ...club('@afcbournemouth', 'AFC Bournemouth', /^[^|]+\| [^|]*\d+-\d+[^|]*$/, /extended highlights/i),
  ...club('@BrentfordFC', 'Brentford FC', /(?<!Extended )Premier League (\d{4}\/\d{2} )?Highlights\s*$/i, /Extended Premier League Highlights\s*$/i),
  ...club('@OfficialBHAFC', 'Brighton & Hove Albion FC', /^HIGHLIGHTS \|/, /^EXTENDED HIGHLIGHTS \|/i),
  ...club('@chelseafc', 'Chelsea FC', /\| HIGHLIGHTS \| Premier League/, /\| HIGHLIGHTS - Extended \|/i),
  ...club('@CoventryCityFC', 'Coventry City FC', /(?<!Extended )Premier League Highlights\s*$/i, /Extended Premier League Highlights\s*$/i),
  ...club('@OfficialCPFC', 'Crystal Palace FC', /\| Premier League Highlights\s*$|^Match Highlights \|/i, /^EXTENDED HIGHLIGHTS \|/i),
  ...club('@Everton', 'Everton FC', /\| Premier League highlights\s*$/i, /\| EXTENDED Premier League highlights\s*$/i),
  ...club('@FulhamFC', 'Fulham FC', /\| Premier League (Highlights|\d{4}\/\d{2})\s*$/i, /\| Extended Highlights\s*$/i),
  // Some titles carry no "highlights": "Defeat At Craven Cottage | Fulham 1-0 Hull City".
  ...club('@hullcityofficial', 'Hull City AFC', /Premier League Highlights\s*$|^[^|]+\| [^|]*\d+-\d+[^|]*$/i, /extended highlights/i),
  // "HIGHLIGHTS | MAN CITY 3 TOWN 2": the club calls itself Town.
  ...club('@IpswichTown', 'Ipswich Town FC', /^HIGHLIGHTS \|/, /^EXTENDED HIGHLIGHTS \|/i, { aliases: { 'Ipswich Town FC': ['town'] } }),
  ...club('@LeedsUnited', 'Leeds United FC', /\| Premier League highlights\b/i, /extended highlights/i),
  ...club('@LiverpoolFC', 'Liverpool FC', /^Highlights: /, /^Extended Highlights: /),
  ...club('@mancity', 'Manchester City FC', /^HIGHLIGHTS \||\| Highlights\b/i, /^EXTENDED HIGHLIGHTS \|/i),
  ...club('@manutd', 'Manchester United FC', /\| Highlights\s*$/i, /\| Extended Highlights\s*$/i),
  ...club('@NUFC', 'Newcastle United FC', /\| Premier League Highlights\s*$/i, /\| EXTENDED Premier League Highlights\s*$/i),
  ...club('@NottinghamForestFC', 'Nottingham Forest FC', /\| Premier League Highlights/i, /Extended Highlights/i),
  ...club('@SunderlandAFC', 'Sunderland AFC', /(?<!Extended )Premier League Highlights\s*$/i, /Extended (Premier League )?Highlights/i),
  ...club('@TottenhamHotspur', 'Tottenham Hotspur FC', /\| Premier League Highlights\s*$/i, /Extended (Premier League )?Highlights|Premier League Extended Highlights/i),
];

export const SOURCES = {
  PL: {
    US: {
      extended: [
        // Every match, US and territories only, chapters on about a third (auto-condense).
        { handle: '@NBCSports', cut: 'extended', format: /\bPREMIER LEAGUE HIGHLIGHTS \| \d{1,2}\/\d{1,2}\/\d{4}\b/i, lang: 'en', commentary: true },
        // Spanish-language US rights holder: ~15 min of every match, US and Puerto Rico only.
        { handle: '@deportes', cut: 'extended', format: /\| Highlights Premier League \| Jornada ?\d+\b/i, lang: 'es', commentary: true },
        ...PL_CLUBS.filter((s) => s.cut === 'extended'),
      ],
      // No broadcaster posts a short cut that plays in the US (Sky's and TNT's are UK and
      // Ireland only), so the short slot is the clubs', then an extended cut's key moments.
      short: PL_CLUBS.filter((s) => s.cut === 'short'),
    },
  },
};

/** The registered countries of a competition (empty when it has none). */
export const sourceCountries = (code) => Object.keys(SOURCES[code] ?? {});
