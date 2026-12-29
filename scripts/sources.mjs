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
//     minSec      shortest length that counts (a channel whose studio clips share the format)
//   { autoCondense: true } in a short list: the key moments of the best-ranked extended cut that
//   has chapters, at that rank. Without one, key moments come after every short source.
//
// Formats are tested on the title without trailing emoji ("| Premier League Highlights ▶️🔵").
// A country without an entry keeps today's matcher until it is surveyed.

import { ALL_COUNTRIES, langPrefFor } from './lib/countries.mjs';
import { JA_NAMES } from './lib/ja-names.mjs';
import { KO_NAMES } from './lib/ko-names.mjs';
import { EL_NAMES } from './lib/el-names.mjs';

const club = (handle, team, short, extended, extra = {}) => [
  { handle, team, cut: 'short', format: short, lang: 'en', commentary: true, ...extra },
  { handle, team, cut: 'extended', format: extended, lang: 'en', commentary: true, ...extra },
];

// Premier League club channels, checked 2026-11-24: every one has English commentary
// (Spurs by audio, its captions are off). Formats from their 2026/27 uploads.
const PL_CLUBS = [
  ...club('@arsenal', 'Arsenal FC', /(^|\| )HIGHLIGHTS \||(^|\sl )Highlights l /i, /EXTENDED HIGHLIGHTS/i), // "Havertz on the scoresheet l Highlights l Crystal Palace vs Arsenal (1-1) l Premier League" (Dec 2026)
  ...club('@avfcofficial', 'Aston Villa FC', /\| Premier League Hi\w*ts\s*$|\| HIGHLIGHTS\s*$/i, /\| (Premier League Extended|Extended Premier League) Highlights\s*$/i),
  // Titled "<storyline> | AFC Bournemouth 2-0 Leeds United", no "highlights".
  ...club('@afcbournemouth', 'AFC Bournemouth', /^[^|]+\| [^|]*\d+-\d+[^|]*$/, /extended highlights/i),
  // Since December 2026 also "<storyline> | MATCH HIGHLIGHTS" and "<storyline> | Brentford 1-1 Arsenal | … | Highlights".
  ...club('@BrentfordFC', 'Brentford FC', /(?<!Extended )Premier League (\d{4}\/\d{2} )?Highlights\s*$|\| (MATCH )?HIGHLIGHTS\s*$|^MATCH HIGHLIGHTS \|.*\| Premier League\s*$/i, /Extended Premier League Highlights\s*$/i),
  ...club('@OfficialBHAFC', 'Brighton & Hove Albion FC', /^HIGHLIGHTS \|/, /^EXTENDED HIGHLIGHTS \|/i),
  ...club('@chelseafc', 'Chelsea FC', /\| HIGHLIGHTS \| Premier League/, /\| HIGHLIGHTS - Extended \|/i),
  ...club('@CoventryCityFC', 'Coventry City FC', /(?<!Extended )Premier League Highlights\s*$/i, /Extended Premier League Highlights\s*$/i),
  ...club('@OfficialCPFC', 'Crystal Palace FC', /\| Premier League Highlights\s*$|^Match Highlights \|/i, /^EXTENDED HIGHLIGHTS \||\| Extended Highlights\s*$/i), // "ARSENAL DENIED BY DISASI | Crystal Palace 1-1 Arsenal | Extended Highlights" (Dec 2026)
  ...club('@Everton', 'Everton FC', /\| Premier League highlights\s*$/i, /\| EXTENDED Premier League highlights\s*$/i),
  ...club('@FulhamFC', 'Fulham FC', /\| Premier League (Highlights|\d{4}\/\d{2})\s*$/i, /\| Extended Highlights\s*$/i),
  // Some titles carry no "highlights": "Defeat At Craven Cottage | Fulham 1-0 Hull City".
  ...club('@hullcityofficial', 'Hull City AFC', /Premier League Highlights\s*$|^[^|]+\| [^|]*\d+-\d+[^|]*$|^[^|]*!\W*\s[^|]*\b\d+-\d+\b[^|]*$/i, /extended highlights/i), // also "Quick-fire Double From McBurnie! 😍 Hull City 2-0 Brighton & Hove Albion"
  // "HIGHLIGHTS | MAN CITY 3 TOWN 2": the club calls itself Town.
  ...club('@IpswichTown', 'Ipswich Town FC', /^HIGHLIGHTS \|/, /^EXTENDED HIGHLIGHTS \|/i, { aliases: { 'Ipswich Town FC': ['town'] } }),
  ...club('@LeedsUnited', 'Leeds United FC', /\| Premier League highlights\b/i, /extended highlights/i),
  ...club('@LiverpoolFC', 'Liverpool FC', /^Highlights: /, /^Extended Highlights: /),
  ...club('@mancity', 'Manchester City FC', /^HIGHLIGHTS \||\| Highlights\b/i, /^EXTENDED HIGHLIGHTS \|/i),
  ...club('@manutd', 'Manchester United FC', /\| Highlights( \| Premier League)?\s*$/i, /\| Extended Highlights( \| Premier League)?\s*$/i),
  ...club('@NUFC', 'Newcastle United FC', /\| Premier League Highlights\s*$/i, /\| EXTENDED Premier League Highlights\s*$/i),
  ...club('@NottinghamForestFC', 'Nottingham Forest FC', /\| Premier League (\| )?Highlights/i, /Extended Highlights/i), // also "| Premier League | Highlights 📺" (Dec 2026)
  ...club('@SunderlandAFC', 'Sunderland AFC', /(?<!Extended )Premier League Highlights\s*$/i, /Extended (Premier League )?Highlights/i),
  ...club('@TottenhamHotspur', 'Tottenham Hotspur FC', /\| Premier League Highlights\s*$|^[^|]*\d+-\d+[^|]*\| Premier League\s*$/i, /Extended (Premier League )?Highlights|Premier League Extended Highlights/i),
];

// La Liga club channels, checked 2026-11-24: they re-post LALIGA's ~3 min summary WITHOUT
// commentary (audio measured on Alavés, Getafe, Sevilla, Real Madrid and Real Sociedad; the rest
// post the same summary). Barcelona and Rayo Vallecano post no La Liga cuts.
// Ligue 1 clubs whose own summaries play in the US (the Ligue 1 channel refuses embeds there).
// Lyon, Lille, Monaco and PSG post 8-13 min cuts, which count as extended; beIN already covers that slot.
const FL1_CLUB = (handle, team, short, { lang = null, commentary = false } = {}) => ({ handle, team, cut: 'short', format: short, lang, commentary });
const FL1_CLUBS = [
  FL1_CLUB('@ogcnice', 'OGC Nice', /^R[ée]sum[ée]\s*:/i, { lang: 'fr', commentary: true }),
  FL1_CLUB('@OM_Officiel', 'Olympique de Marseille', /^[^:|]*\b\d{1,2} ?- ?\d{1,2}\b[^:|]*\s[:|]\s(?!.*\b(?:conf[ée]rence|r[ée]action|interview|coulisses|vestiaire|avant-match)\b)/i, { lang: 'fr', commentary: true }),
  FL1_CLUB('@ToulouseFC', 'Toulouse FC', /^Le r[ée]sum[ée] vid[ée]o de/i),
  FL1_CLUB('@ParisFC', 'Paris FC', /r[ée]sum[ée]/i),
  FL1_CLUB('@ESTAC', 'ES Troyes AC', /:\s*R[ée]sum[ée] (?:du match|de la rencontre)/i),
  // "PSG-Le Mans FC (3-1) : 𝐥𝐞 𝐫𝐞́𝐬𝐮𝐦𝐞́ ⏪" in bold math letters (fitsSource also reads titles NFKC-folded);
  // French commentary (transcript checked 2026-11-25). Most run 9-12 min, so count as extended.
  // Monaco (none), Lorient (French) and Brest (none): 4-7 min cuts, moved here from the shared list so the US gets them too.
  FL1_CLUB('@ASMonaco', 'AS Monaco FC', /^(R[ée]sum[ée]|HIGHLIGHTS)\s*[,-]/i), // "HIGHLIGHTS, …" and, since Dec 2026, "HIGHLIGHTS - …"
  FL1_CLUB('@FCLorientOfficiel', 'FC Lorient', /^Le r[ée]sum[ée] de la rencontre/i, { lang: 'fr', commentary: true }),
  FL1_CLUB('@SB29officiel', 'Stade Brestois 29', /: Le r[ée]sum[ée](?![a-z])/i),
  FL1_CLUB('@le_mans_fc', 'Le Mans FC', /^(?!.*\bapr[èe]s\b).*\(\d+-\d+\)\s*:\s*le r[ée]sum[ée]/i, { lang: 'fr', commentary: true }),
  // "Angers SCO-Racing (1-0) : le résumé du match 📺⚽️": 8-15 min (so extended), no speech track. It calls itself
  // "Racing", so selfNamed; its 90-second "𝟵𝟬’ 𝘁𝗼𝗽 𝗰𝗵𝗿𝗼𝗻𝗼" cuts don't name the opponent's full name and stay out.
  { ...FL1_CLUB('@RcstrasbourgalsaceFr', 'RC Strasbourg Alsace', /\(\d+-\d+\)\s*:\s*le r[ée]sum[ée] du match/i), selfNamed: true },
  // Rennes (found 2026-12-27 by gap-scan: its cuts play everywhere): "J14 | Match de princes et succès puissance 4 contre Monaco
  // (4-2)", "J9 | OGCN/SRFC - Soirée sans à Nice (5-2)", 2-7 min, no speech track. Titles name only the opponent (selfNamed),
  // sometimes by initials (OGCN, FCL, RCSA) or not at all ("derby", "angevin": those stay unmatched). Press conferences and
  // reactions ("Conférence", "réactions") and its women's (D3F) and reserve (N2) games stay out.
  { ...FL1_CLUB('@StadeRennaisFCOfficiel', 'Stade Rennais FC 1901', /^J\d+\s*[|-]\s*(?!.*\b(R[ée]actions?|Conf[ée]rence|D3F|N2|U1\d)\b).*\(\d+-\d+\)\s*$/i), selfNamed: true,
    aliases: { 'Stade Rennais FC 1901': ['srfc', 'rennes'], 'OGC Nice': ['ogcn'], 'FC Lorient': ['fcl'], 'RC Strasbourg Alsace': ['rcsa'], 'Olympique de Marseille': ['om'], 'Paris Saint-Germain FC': ['psg', 'paris sg'] } },
];

const PD_CLUB = (handle, team, short) => ({ handle, team, cut: 'short', format: short, lang: null, commentary: false });
const PD_CLUBS = [
  PD_CLUB('@deportivoalaves1921', 'Deportivo Alavés', /^RESUMEN \|/i),
  PD_CLUB('@AthleticClubTV', 'Athletic Club', /^(Highlights|RESUMEN) \|/i),
  PD_CLUB('@atleticodemadrid', 'Club Atlético de Madrid', /\| HIGHLIGHTS[,\s-]+(\d{2,4}\/\d{2} )?LaLiga|^[^|]*\d+-\d+[^|]*\|.*\| HIGHLIGHTS\s*$/i),
  PD_CLUB('@CAOsasunaTV', 'CA Osasuna', /\| Resumen \|/i),
  PD_CLUB('@RCCelta', 'RC Celta de Vigo', /\| (Resumen|Highlights)\b/i),
  PD_CLUB('@elchec.f.', 'Elche CF', /\| RESUMEN \|/i),
  PD_CLUB('@RCDEspanyol', 'RCD Espanyol de Barcelona', /RESUM J\d+ .*#LaLigaHighlights/i),
  PD_CLUB('@GetafeCFMedia', 'Getafe CF', /\| RESUMEN JORNADA \d+ \| LALIGA/i),
  PD_CLUB('@LevanteUD', 'Levante UD', /^HIGHLIGHTS \|/i),
  PD_CLUB('@MalagaCF', 'Málaga CF', /^RESUMEN J\d+ \|/i),
  PD_CLUB('@RRacingClub', 'Real Racing Club de Santander', /Jornada \d+ \| Temporada/i),
  PD_CLUB('@RCDeportivo', 'RC Deportivo La Coruña', /^Resumen del? /i),
  PD_CLUB('@RealSociedadTV', 'Real Sociedad de Fútbol', /^HIGHLIGHTS \| LaLiga/i),
  PD_CLUB('@SevillaFC', 'Sevilla FC', /LALIGA \| Resumen$/i),
  PD_CLUB('@ValenciaCF', 'Valencia CF', /RESUMEN|^(VICTORIA|DERROTA|EMPATE) (DEL|ENTRE) /i),
  PD_CLUB('@realmadrid', 'Real Madrid CF', /^HIGHLIGHTS \| .* \| LaLiga$/i),
  PD_CLUB('@RealBetis', 'Real Betis Balompié', /^Resumen del partido .* \| HIGHLIGHTS \|/i),
  PD_CLUB('@VillarrealCF', 'Villarreal CF', /^HIGHLIGHTS \| .* \| LALIGA$/i),
];

// Champions League club channels whose own short cuts play in the US (formats from their
// 2026/27 league-phase uploads; Dortmund's aren't embeddable). Commentary checked on the watch
// page 2026-11-24 (transcript, or audio flux where there is none): English on the English clubs,
// Inter's English twin and Villarreal; Dutch on Brugge and Feyenoord, Portuguese on Sporting;
// none on the rest (music, crowd, sometimes a player interview at the end). The English ones rank
// first as club sources (home club's cut first); the others carry no `team`, so each ranks by its
// place in the list, after every English cut (a club rank is shared, and Real Madrid's silent cut
// would otherwise beat Inter's English one at the Bernabéu).
const CL_CLUB = (handle, team, short, { lang = null, commentary = false, ...extra } = {}) => ({ handle, ...(lang === 'en' ? { team } : {}), cut: 'short', format: short, lang, commentary, ...extra });
const EN = { lang: 'en', commentary: true };
const CL_CLUBS = [
  CL_CLUB('@arsenal', 'Arsenal FC', /\| HIGHLIGHTS \||\(\d{1,2}-\d{1,2}\)\s*[|l]\s*(UCL|Champions League)\s*$/i, EN),
  CL_CLUB('@avfcofficial', 'Aston Villa FC', /\| UEFA Champions League Highlights\s*$/i, EN),
  CL_CLUB('@LiverpoolFC', 'Liverpool FC', /^Highlights: /, EN),
  CL_CLUB('@mancity', 'Manchester City FC', /^HIGHLIGHTS \|/i, EN),
  CL_CLUB('@manutd', 'Manchester United FC', /\| Highlights( \| UEFA Champions League)?\s*$/i, EN),
  // Inter posts each cut twice: English (blocked in the 29 countries the Italian one plays in) and Italian commentary
  // ("Italian original" audio, allowed in IT and 28 others).
  CL_CLUB('@inter', 'FC Internazionale Milano', /^[^|]+\|[^|]*\d+-\d+[^|]*\| UEFA CHAMPIONS LEAGUE\s*$/i, { ...EN, when: (u) => !u.allow?.includes('IT') }),
  CL_CLUB('@inter', 'FC Internazionale Milano', /^[^|]+\|[^|]*\d+-\d+[^|]*\| UEFA CHAMPIONS LEAGUE\s*$/i, { lang: 'it', commentary: true, when: (u) => !!u.allow?.includes('IT') }),
  CL_CLUB('@VillarrealCF', 'Villarreal CF', /^HIGHLIGHTS \| .* \| CHAMPIONS( LEAGUE)?\s*$/i, EN),
  CL_CLUB('@ClubBrugge', 'Club Brugge KV', /\| HIGHLIGHTS \| CHAMPIONS LEAGUE\b/i, { lang: 'nl', commentary: true }),
  CL_CLUB('@Feyenoord', 'Feyenoord Rotterdam', /\bHighlights [^|]+ \| Champions League\b/i, { lang: 'nl', commentary: true }),
  CL_CLUB('@SportingCP', 'Sporting Clube de Portugal', /^Highlights \| UEFA Champions League:/i, { lang: 'pt', commentary: true }),
  CL_CLUB('@realmadrid', 'Real Madrid CF', /^HIGHLIGHTS \| .* \| Champions League\s*$/i),
  CL_CLUB('@fcbarcelona', 'FC Barcelona', /^HIGHLIGHTS \| .*\bCHAMPIONS LEAGUE\b/i),
  CL_CLUB('@atleticodemadrid', 'Club Atlético de Madrid', /\| HIGHLIGHTS[,\s-]+(\d{2,4}\/\d{2} )?UCL\b/i),
  CL_CLUB('@RealBetis', 'Real Betis Balompié', /^Resumen del partido .* \| HIGHLIGHTS \|/i),
  CL_CLUB('@fcbayern', 'FC Bayern München', /\| (Champions League|UCL) (Highlights|Match Recap)( & Interviews)?\s*$/i), // "Match Recap" since December 2026
  // Ukrainian titles, ~2 min, no speech track: "Слован – Шахтар – 0:3. … Голи та огляд матчу (09.12.2026)",
  // "Інтер – Шахтар. Огляд матчу Ліги чемпіонів (21.10.2026)"; its U19 cuts start "U19." and stay out.
  CL_CLUB('@fcshakhtar', 'FC Shakhtar Donetsk', /^(?!U\d\d\b).*(Огляд матчу Ліги чемпіонів|Голи та огляд матчу)/i),
  CL_CLUB('@RBLeipzig', 'RB Leipzig', /\| Highlights \| UEFA Champions League\s*$/i),
  CL_CLUB('@ASRoma', 'AS Roma', /\| UCL HIGHLIGHTS\b/i),
  // "Le résumé vidéo de LOSC - Real Betis en Champions League (2-3)", "Le LOSC battu par Galatasaray (2-4) ... en Champions League".
  // Lille: ~2 min, French commentary ("French original" audio + asr:fr): "Le LOSC tenu en échec par Bodø/Glimt en Champions League (0-0)",
  // "HIGHLIGHTS I Le LOSC se défait de Stuttgart en Champions League grâce à Ueda"; press conferences stay out.
  CL_CLUB('@LOSC', 'Lille OSC', /^(?!.*\bconf[ée]rence\b)(?=.*\bChampions League\b)(?=.*(?:\(\d{1,2}-\d{1,2}\)|\bhighlights\b))/i, { lang: 'fr', commentary: true }),
  // "📺 ÖZET | Lille 2-4 Galatasaray (Spikersiz Doğal Ambiyans) #LOSCvGS #UCL": no commentator, by its own title.
  CL_CLUB('@Galatasaray', 'Galatasaray SK', /ÖZET \|.*#UCL\b/i),
  // Fenerbahçe: "Maç Özeti: Shakhtar Donetsk 0-1 Fenerbahçe | UEFA Şampiyonlar Ligi 5. hafta", ~2 min, no caption track (no
  // commentary assumed), plays in 249 countries; its press conferences ("… Basın Toplantısı | …") and live streams stay out.
  CL_CLUB('@Fenerbahce', 'Fenerbahçe SK', /^Maç Özeti: [^|]+\| UEFA Şampiyonlar Ligi\b/i),
];

const TUDN_NAMES = { 'Club Brugge KV': ['brujas', 'club brujas'], 'SK Slavia Praha': ['slavia praga'] };

// Europa League club channels whose own short cuts play in the US, checked 2026-11-24. Sunderland,
// Bournemouth, Crystal Palace and Celta post the English world-feed commentary; Juventus and Milan
// their own Italian, Lyon its French (and mostly only in France, Belgium and Algeria), Real Sociedad
// none (audio measured). The English ones rank first as club sources (home club's cut first); the
// others carry no `team`, so each ranks by its place in the list, after every English cut: a
// club rank is shared, and Real Sociedad's silent cut would otherwise beat Bournemouth's at Anoeta.
const EL_CLUB = (handle, team, short, { lang = 'en', commentary = true } = {}) => ({ handle, ...(team ? { team } : {}), cut: 'short', format: short, lang, commentary });
const EL_CLUBS = [
  EL_CLUB('@SunderlandAFC', 'Sunderland', /\| Europa League Highlights\s*$/i),
  EL_CLUB('@CelticFC', 'Celtic', /^Match Highlights \| [^|]+ v [^|]+\(\d\d\/\d\d\/\d\d\)\s*$/i), // "Match Highlights | Torreense v Celtic (27/11/26)", ~2.5 min, English (asr:en); its "On The Match with …" are interviews
  // "<storyline> | AFC Bournemouth 3-0 Sturm Graz", no "highlights".
  EL_CLUB('@afcbournemouth', 'Bournemouth', /^[^|]+\| [^|]*\d+-\d+[^|]*$/),
  EL_CLUB('@OfficialCPFC', 'Crystal Palace', /\d+-\d+[^|]*\| (UEFA )?Europa League\b/i),
  EL_CLUB('@RCCelta', 'Celta de Vigo', /highlights \|? ?UEFA Europa League/i),
  // Added 2026-12-12 for the UK's gaps (official channels found by a YouTube search from London; ~2 min
  // each; commentary from their speech tracks). English: Sturm Graz, Anderlecht, Union Saint-Gilloise, Ararat-Armenia.
  { ...EL_CLUB('@SKSturmTV', 'Sturm Graz', /^UEFA Europa League Highlights: /i), aliases: { 'Sturm Graz': ['sk sturm graz'] } },
  { ...EL_CLUB('@Rsca', 'Anderlecht', /^HIGHLIGHTS: .*\| 20\d\d-20\d\d\s*$/i) },
  { ...EL_CLUB('@RoyaleUnionSaintGilloise', 'Union Saint-Gilloise', /HIGHLIGHTS( UEL MD\d+)?:/i), aliases: { 'Union Saint-Gilloise': ['union'] } },
  // Leverkusen (English): titles call the team "Werkself" or name only the opponent ("4–0 at Lech Poznan |
  // Highlights: …"), so it's matched as selfNamed (scripts/lib/registry.mjs).
  { ...EL_CLUB('@bayerleverkusen', 'Bayer Leverkusen', /\bHighlights\b/i), selfNamed: true, aliases: { 'Bayer Leverkusen': ['werkself', 'bayer 04'] } },
  // "UEFA Еuropa League | FC Ararat-Armenia - Sparta Praha [1:4]" (a Cyrillic Е).
  EL_CLUB('@fcararat-armenia', 'Ararat-Armenia', /^UEFA .uropa League \|/i),
  EL_CLUB('@juventus', null, /HIGHLIGHTS EUROPA LEAGUE|Europa League Highlights/i, { lang: 'it' }),
  EL_CLUB('@acmilan', null, /^Highlights Europa League \||^Highlights \|.*\| Europa League\s*$|\| Highlights Europa League\s*$/i, { lang: 'it' }),
  EL_CLUB('@OlympiqueLyonnais', null, /^[^:|]+?\s?-\s?[^:|]+ : .*\(\d+-\d+\)\s*!?\s*$/, { lang: 'fr' }),
  // "Europa Cup" is the women's competition.
  EL_CLUB('@RealSociedadTV', null, /^HIGHLIGHTS \| Europa League\b/i, { lang: null, commentary: false }),
  // Added 2026-12-12 (see above): German on Salzburg, Dutch on AZ and NEC, Czech on Sparta, Greek on Omonia,
  // French on Marseille; none on Dinamo Zagreb; Plzeň, Rennes and Hoffenheim unclear, so counted as none.
  { ...EL_CLUB('@fcrbs', null, /\| Highlights \| (\d+\. Spieltag, )?UEFA Europa League/i, { lang: 'de' }), aliases: { 'RB Salzburg': ['salzburg'] } },
  { ...EL_CLUB('@AZTV', null, /\/\/ Highlights\s*$/i, { lang: 'nl' }), aliases: { 'AZ Alkmaar': ['az'], 'Sparta Praha': ['sparta praag'] } },
  { ...EL_CLUB('@NEC-Nijmegen-1900', null, /\| Highlights #/i, { lang: 'nl' }), aliases: { 'NEC Nijmegen': ['n e c', 'nec'] } },
  { ...EL_CLUB('@ACSpartaPraha', null, /\| SESTŘIH\s*$/i, { lang: 'cs' }), aliases: { 'Sparta Praha': ['sparta'] } },
  { ...EL_CLUB('@OMONOIAfootball', null, /^Highlights \| .*\(UEL/i, { lang: 'el' }), aliases: { 'Omonia Nicosia': ['omonoia'] } },
  { ...EL_CLUB('@OM_Officiel', null, /^OM \d+-\d+ [^:|]+ : /i, { lang: 'fr' }), aliases: { Marseille: ['om'] } },
  { ...EL_CLUB('@GNKDinamoZagrebTV', null, /^HIGHLIGHTS \| /i, { lang: null, commentary: false }), aliases: { 'Dinamo Zagreb': ['dinamo'] } },
  EL_CLUB('@fcvpTV', null, /^SESTŘIH: \d+\. kolo ligové fáze Evropské Ligy/i, { lang: null, commentary: false }),
  // Rennes: "UEL - J3 | Rennes tient tête…", "UEL J6 | Le SRFC dompte…", "Highlights | UEL - J1 | …", and some that name
  // only the opponent ("UEL - J4 | Face à l'Olympiacos…"), so selfNamed; its reaction videos look alike and stay out.
  { ...EL_CLUB('@StadeRennaisFCOfficiel', 'Rennes FC', /^(Highlights \| )?UEL\s*-?\s*J\d+\s*\|(?!.*\b(R[ée]actions?|Conf[ée]rence)\b)/i, { lang: null, commentary: false }), selfNamed: true, aliases: { 'Rennes FC': ['rennes'] } },
  EL_CLUB('@TSGHoffenheim1899', null, /Alle Tore und Highlights der Partie/i, { lang: null, commentary: false }),
  // Levski Sofia, titles in Bulgarian ("Левски 1:0 Ягелония | Europe League MD4", "3:3 с Лилестрьом … UEFA Europa
  // League"; read through normalize's transliteration). No commentary. Interviews ("след") and arrivals ("вече") stay out.
  { ...EL_CLUB('@levskibg', 'Levski Sofia', /^(?!.*(след |вече )).*\d+:\d+.*\b(Europe|Europa) League/i, { lang: null, commentary: false }), selfNamed: true },
];

// Nations League federations whose own cuts play in the US. As in the club competitions, cuts
// rank by commentary: English federations first (home side's cut first), then the others in list
// order (no `team`, so each ranks by its place), commentary before none. Commentary checked 2026-11-25
// (transcript or audio flux): English on England, Scotland, Ireland; Italian narration; Swedish,
// German, Danish and Turkish commentary; none on Romania, Croatia, Slovakia and Slovenia.
// Wales' cuts aren't embeddable. Serbia's channel posted only youth-team cuts and interviews until autumn 2026.
const UNL_FED = (handle, team, short, { lang = null, commentary = false } = {}) => ({ handle, ...(lang === 'en' ? { team } : {}), cut: 'short', format: short, lang, commentary });
const UNL_EN = { lang: 'en', commentary: true };
const UNL_FEDS = [
  UNL_FED('@England', 'England', /Nations League.*Highlights|Highlights.*Nations League/i, UNL_EN),
  UNL_FED('@ScotlandNationalTeam', 'Scotland', /Nations League Highlights|Highlights \| UEFA Nations League/i, UNL_EN),
  UNL_FED('@FAITV', 'Republic of Ireland', /^HIGHLIGHTS \|.*Nations League/i, UNL_EN),
  UNL_FED('@nazionaledicalcio', 'Italy', /\bHighlights\b.*Nations League/i, { lang: 'it', commentary: true }),
  UNL_FED('@svenskfotboll', 'Sweden', /\| Highlights\b/i, { lang: 'sv', commentary: true }),
  UNL_FED('@OEFB', 'Austria', /^Nationalteam \|.*\| Highlights\s*$/i, { lang: 'de', commentary: true }),
  UNL_FED('@DBUTV', 'Denmark', /^Highlights: /i, { lang: 'da', commentary: true }),
  UNL_FED('@TFF', 'Turkey', /^Ma[çc] [ÖO]zeti \|.*Uluslar/i, { lang: 'tr', commentary: true }),
  // Added 2026-12-12 for the UK's gaps: English on Northern Ireland and Malta, Finnish on Finland, Romanian
  // on Moldova, Czech on Czechia (speech tracks). Titles in their own language name the teams so.
  UNL_FED('@NorthernIrelandYT', 'Northern Ireland', /^HIGHLIGHTS - .*\| UEFA Nations League\s*$/i, UNL_EN),
  UNL_FED('@MFAVids', 'Malta', / - Highlights\s*$/i, UNL_EN),
  { ...UNL_FED('@Palloliitto1907', 'Finland', /^Huuhkajat Highlights/i, { lang: 'fi', commentary: true }), aliases: { Finland: ['suomi'], Belarus: ['valko venaja'] } },
  { ...UNL_FED('@videoFMF', 'Moldova', /\. Rezumat\s*$/i, { lang: 'ro', commentary: true }), aliases: { Slovakia: ['slovacia'], Kazakhstan: ['kazahstan'], 'Faroe Islands': ['insulele feroe'] } },
  { ...UNL_FED('@ceskarepre', 'Czechia', /\| Liga národů 20\d\d \| Sestřih utkání/i, { lang: 'cs', commentary: true }), aliases: { Czechia: ['cesko'], Spain: ['spanelsko'], Croatia: ['chorvatsko'], England: ['anglie'] } },
  // DFB's English channel: commentary not heard (YouTube refuses its videos over a VPN), so counted as none.
  UNL_FED('@GermanFootball', 'Germany', /\| Highlights Nations League\s*$/i),
  // France's federation: ~8 min, no commentary (no speech track): counts as extended by length.
  { ...UNL_FED('@FFF', 'France', /tous les temps forts \(Ligue des Nations\)/i), aliases: { Turkey: ['turquie'], Belgium: ['belgique'], Italy: ['italie'], Spain: ['espagne'] } },
  // Ukraine ("Північна Ірландія – Україна | Відеоогляд матчу Ліги націй") and Kazakhstan ("Молдова – Қазақстан | 2:1 |
  // Ұлттар лигасы"): titles read through normalize's transliteration; no commentary heard.
  UNL_FED('@uafukraine', 'Ukraine', /Відеоогляд матчу Ліги націй/i),
  UNL_FED('@KFF_TV', 'Kazakhstan', /\| \d+:\d+ \| Ұлттар лигасы/i),
  // No commentary (audio measured like crowd noise only): ranked last.
  UNL_FED('@FRFTVofficial', 'Romania', /Liga Na[țt]iunilor\b.*rezumat/i),
  UNL_FED('@hns.family', 'Croatia', /SA[ŽZ]ECI \| HIGHLIGHTS/i),
  UNL_FED('@sfzofficial', 'Slovakia', /ZOSTRIH G[ÓO]LOV.*Liga N[áa]rodov/i),
  // Serbia (added 2026-12-12): its 2-min "Greece vs Serbia 1:0 | UEFA Nations League | Volos, 16. 11. 2026" cuts, no speech track.
  { ...UNL_FED('@FSSrbije', 'Serbia', /^[^|]+ vs [^|]+ \d+:\d+ \| UEFA Nations League \| /), aliases: { Greece: ['grecce'] } },
  { ...UNL_FED('@nzssi', 'Slovenia', /#NationsLeague \| Vrhunci/i), aliases: { Slovenia: ['slovenija'], 'North Macedonia': ['severna makedonija'], Scotland: ['skotska'] } },
  // Added 2026-12-17 after a search for the federations of the teams with no Nations League cut (all embeddable, 249 countries).
  // Belarus (@belarusff, verified): a 5-11 min "Обзор матча Беларусь — Албания" of each game ("San Marino vs. Belarus Match
  // Review" once), Russian commentary (Russian speech track on 3 of 6). Its club reviews use the same words and match no fixture.
  UNL_FED('@belarusff', 'Belarus', /^Обзор матча |\bMatch Review\s*$/i, { lang: 'ru', commentary: true }),
  // Estonia (@EJLTV): ~1 min "EESTI - BULGAARIA | UEFA Rahvuste Liiga | 16.11.2026", no speech; women's games say "naiste".
  UNL_FED('@EJLTV', 'Estonia', /\| UEFA Rahvuste Liiga\b/i),
  // Cyprus (Cyprus FA): ~3 min "ΚΥΠΡΟΣ - ΛΕΤΟΝΙΑ 2-1 (05/10/2026)", Greek titles, one game so far.
  UNL_FED('@ΚΥΠΡΙΑΚΗΟΜΟΣΠΟΝΔΙΑΠΟΔΟΣΦΑΙΡΟΥ', 'Cyprus', /ΚΥΠΡΟΣ.*\d+\s*-\s*\d+ \(\d\d\/\d\d\/\d{4}\)/),
  // Poland (@LaczynaspikaTV, the Polish FA's "Łączy nas piłka", added 2026-12-21): 2-4 min "Liga Narodów: Skrót meczu 🇵🇱
  // POLSKA - SZWECJA 🇸🇪" of each game, playable everywhere. No speech track and the audio check didn't run cleanly, so it
  // counts as no commentary (behind TVP's and Polsat's Polish-commentary cuts of the same games).
  UNL_FED('@LaczynaspikaTV', 'Poland', /^Liga Narodów: Skrót meczu\b/i),
];

// Team names that titles use instead of the fixture's, shared by every source of a competition (a
// source's own `aliases` add to these). Only unambiguous ones: "Union" or "OM" stay on their own channel.
const mergeNames = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = [...(out[k] ?? []), ...v]; return out; };
// Arabic names, each also with the conjunction "و" ("and") that Arabic titles join to the second team
// ("ملخص مباراة هامبورج وبايرن ميونخ"). normalize() transliterates both the titles and these names.
const AR = (map) => Object.fromEntries(Object.entries(map).map(([team, names]) => [team, names.flatMap((n) => [n, `و${n}`])]));
export const SHARED_ALIASES = {
  // French names (beIN SPORTS France: "AUGSBOURG retrouve la VICTOIRE face à MAYENCE"), then Arabic ones (Sada Al Malaeb).
  BL1: mergeNames(mergeNames({
    'SC Freiburg': ['fribourg'], 'FC Augsburg': ['augsbourg'], '1. FSV Mainz 05': ['mayence'], 'Eintracht Frankfurt': ['francfort'],
    'SV Werder Bremen': ['breme', 'werder breme'], 'FC Bayern München': ['bayern munich'], 'Hamburger SV': ['hambourg'],
  }, {
    // Italian names (Sky Sport Italia: "Lipsia-Eintracht Francoforte 6-0: gol e highlights | Bundesliga").
    'VfB Stuttgart': ['stoccarda'], 'RB Leipzig': ['lipsia'], 'SC Freiburg': ['friburgo'], 'SV Werder Bremen': ['brema', 'werder brema'],
    'Hamburger SV': ['amburgo'], '1. FC Köln': ['colonia'], 'Eintracht Frankfurt': ['francoforte', 'eintracht francoforte'],
    '1. FSV Mainz 05': ['magonza'], 'FC Bayern München': ['bayern monaco'], '1. FC Union Berlin': ['union berlino'],
  }), AR({
    'FC Bayern München': ['بايرن ميونخ', 'بايرن ميونيخ', 'البايرن', 'بايرن'], 'Borussia Dortmund': ['بوروسيا دورتموند', 'بروسيا دورتموند', 'بوروسيا دوتموند', 'دورتموند'],
    'Bayer 04 Leverkusen': ['باير ليفركوزن', 'بايرليفركوزن', 'ليفركوزن'], 'RB Leipzig': ['لايبزيج', 'لايبزيغ', 'لايبزج'], '1. FSV Mainz 05': ['ماينز', 'ماينتس'],
    '1. FC Union Berlin': ['يونيون برلين', 'يونيون', 'يونيو برلين'], 'Hamburger SV': ['هامبورج', 'هامبورغ'], 'FC Schalke 04': ['شالكه'], 'SC Paderborn 07': ['بادربورن', 'بادربون'],
    'SV Werder Bremen': ['فيردر بريمن', 'فيردربريمن', 'فيردر بريمين'], '1. FC Köln': ['كولن', 'كولونيا'], 'TSG 1899 Hoffenheim': ['هوفنهايم'],
    'FC Augsburg': ['أوجسبورج', 'أوغسبورغ', 'أجسبورج', 'أوجسبوج'], 'Borussia Mönchengladbach': ['مونشنجلادباخ', 'مونشنغلادباخ', 'مونشن جلادباخ', 'جلادباخ'],
    'Eintracht Frankfurt': ['آينتراخت فرانكفورت', 'اينتراخت فرانكفورت', 'فرانكفورت'], 'SC Freiburg': ['فرايبورج', 'فرايبورغ'],
    'VfB Stuttgart': ['شتوتجارت', 'شتوتغارت'], 'SV 07 Elversberg': ['إلفيرسبيرج', 'إلفرسبيرغ', 'إلفيسبرغ', 'إلفيرسيبرج'],
  })),
  // Arabic names (AD Sports: "لاتسيو 2 - 1 روما | الجولة 15 - الدوري الإيطالي موسم 2026 - 2027"). Inter's longer
  // "إنتر ميلان" wins over Milan's "ميلان" (the longest alias in a title counts).
  SA: AR({
    'Udinese Calcio': ['أودينيزي'], 'FC Internazionale Milano': ['إنتر', 'إنتر ميلان'], 'Genoa CFC': ['جنوى', 'جنوا'], 'Parma Calcio 1913': ['بارما'],
    'Frosinone Calcio': ['فروزينوني'], 'Venezia FC': ['فينيزيا', 'فينيسيا'], 'Atalanta BC': ['أتالانتا', 'اتلانتا'], 'Torino FC': ['تورينو'],
    'Bologna FC 1909': ['بولونيا'], 'AS Roma': ['روما'], 'AC Milan': ['ميلان', 'إيه سي ميلان'], 'US Sassuolo Calcio': ['ساسولو'], 'AC Monza': ['مونزا'],
    'ACF Fiorentina': ['فيورنتينا'], 'Juventus FC': ['يوفنتوس'], 'SSC Napoli': ['نابولي'], 'SS Lazio': ['لاتسيو'], 'Cagliari Calcio': ['كالياري'],
    'US Lecce': ['ليتشي'], 'Como 1907': ['كومو'],
  }),
  // Italian names (Sky Sport Italia: "Como-Lipsia 4-1: gol e highlights | Champions League", "Manchester Utd-Bournemouth").
  // Polish ones (CANAL+ SPORT Polska: "REAL - RB LIPSK, SKRÓT MECZU", "ROMA - REAL MADRYT").
  CL: { 'VfB Stuttgart': ['stoccarda'], 'RB Leipzig': ['lipsia', 'rb lipsk', 'lipsk'], 'SK Slavia Praha': ['slavia praga'], 'Real Madrid CF': ['real madryt'] },
  PL: { 'Manchester United FC': ['manchester utd'] },
  // Portuguese names (CazéTV: "MELHORES MOMENTOS: MÁLAGA 1 X 2 RACING CLUB | LALIGA 26/27", "A CORUÑA 0 X 3 REAL MADRID"), Polish "REAL MADRYT".
  PD: { 'Real Racing Club de Santander': ['racing club', 'racing santander', 'racing'], 'RC Deportivo La Coruña': ['a coruna', 'la coruna'], 'Real Sociedad de Fútbol': ['r sociedad'], 'Real Madrid CF': ['real madryt'] },
  EL: {
    'NEC Nijmegen': ['n e c'], 'Omonia Nicosia': ['omonoia'], 'Sturm Graz': ['sk sturm graz', 'sturn graz'], Lyon: ['olympique lyonnais'], 'RB Salzburg': ['fc salzburg', 'salzburg', 'salisburgo'],
    'Bayer Leverkusen': ['werkself'], 'Sparta Praha': ['sparta prague', 'sparta praag'], 'Rennes FC': ['stade rennais', 'srfc'], 'Dinamo Zagreb': ['zagreb'], 'OFI Crete': ['crete'], 'Olympiakos Piraeus': ['olympiacos'],
    // Bulgarian spellings, as normalize transliterates them.
    Jagiellonia: ['yagelonia'], 'Lillestrøm': ['lilestrom'],
    'Union Saint-Gilloise': ['union sg'],
  },
  UNL: {
    Finland: ['suomi'], Czechia: ['cesko'], Spain: ['spanelsko', 'espagne'], Croatia: ['chorvatsko'], England: ['anglie'],
    Slovakia: ['slovacia'], Kazakhstan: ['kazahstan'], 'Faroe Islands': ['insulele feroe'], Belarus: ['valko venaja'],
    Turkey: ['turquie', 'turkiye'], Belgium: ['belgique'], Italy: ['italie'],
    // Ukrainian and Kazakh spellings, as normalize transliterates them.
    'Northern Ireland': ['pivnichna irlandiya'], Ukraine: ['ukraina'], Georgia: ['gruziya'], Hungary: ['ugorshtina'], Kazakhstan: ['kazakstan'],
  },
};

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
  PD: {
    US: {
      extended: [
        // ESPN holds the US rights; ESPN FC posts an English cut of about 60% of the matches.
        { handle: '@ESPNFC', cut: 'extended', format: /^(?!.*FIRST \d+ MINUTES).*\| LALIGA Highlights \| ESPN FC/i, lang: 'en', commentary: true },
        // ESPN Deportes: a ~12-16 min Spanish cut, US and Latin America; its studio shows end "| La Liga al Día".
        // Some cuts end "| Resumen" only ("ESPANYOL arrancó temporada de LA LIGA con GOLEADA vs LEVANTE... | Resumen"):
        // taken when the title names La Liga.
        { handle: '@espndeportes', cut: 'extended', format: /^(?!.*\b(REF ?CAM|C[ÁA]MARA DEL [ÁA]RBITRO|RUEDA DE PRENSA)\b)(.*\| (Resumen \| )?La ?Liga\s*$|.*\bLA ?LIGA\b(?!\s*MX\b).*\| Resumen\s*$)/i, lang: 'es', commentary: true, minSec: 360 }, // its referee-cam and press-conference videos carry the same ending
      ],
      // The clubs' summaries have no commentary (LALIGA's own, with commentary, refuses embeds in
      // the US). A real short cut still beats key moments, which fill in for Barcelona and Rayo.
      short: PD_CLUBS,
    },
  },
  SA: {
    US: {
      extended: [
        // CBS holds the US rights; CBS Sports Golazo posts a ~9 min cut of every match (some titles end "| CBS Golazo").
        { handle: '@CBSSportsGolazo', cut: 'extended', format: /: Extended Highlights \| Serie A\b|\| Serie A Highlights\s*$/i, lang: 'en', commentary: true, minSec: 420 },
        // Serie A's own ~20 min English cut (its Italian "MAXI SINTESI" twin plays in Italy only);
        // a few short cuts carry the same title, hence the minimum length.
        { handle: '@seriea', cut: 'extended', format: /^[^|]*\| EXTENDED HIGHLIGHTS \| SERIE A 20\d\d\/\d\d\s*$/i, lang: 'en', commentary: true, minSec: 600 },
      ],
      // Serie A's own English short cut, every match, everywhere but Italy (the "SERIE A ENILIVE"
      // twin is the Italian one, Italy only). Clubs post too few cuts to be worth a fallback.
      short: [
        { handle: '@seriea', cut: 'short', format: /\| HIGHLIGHTS \| Serie A 20\d\d\b/i, lang: 'en', commentary: true },
      ],
    },
  },
  BL1: {
    US: {
      // No English broadcaster posts extended cuts that play in the US; both are Spanish.
      extended: [
        // Telemundo: ~15 min of most matches, US only (one title has "I" for "|" before Highlights).
        { handle: '@deportes', cut: 'extended', format: /\bHighlights Bundesliga \| Jornada ?\d+/i, lang: 'es', commentary: true },
        // NBC Sports' Spanish cuts, ~10 min, a third of the matches.
        { handle: '@NBCSports', cut: 'extended', format: /\(En Español\) \| BUNDESLIGA HIGHLIGHTS/i, lang: 'es', commentary: true },
      ],
      // The Bundesliga's own English cuts: ~1 min right after the match, ~3-4 min a day or so
      // later. The longer one wins once it is up. Their titles vary ("| Highlights | Matchday 7 –
      // Bundesliga 2026/27", "|Highlights Matchday 1 Bundesliga 26/27"); "Bundesliga 2" is the second division.
      short: [
        { handle: '@bundesliga', cut: 'short', format: /\|\s*Highlights\b.*\bBundes?liga(?!\s*2\b)|\|\s*Highlights\s*\|\s*MD \d+\s*$/i, lang: 'en', commentary: true, minSec: 150 },
        { handle: '@bundesliga', cut: 'short', format: /\|\s*Highlights\b.*\bBundes?liga(?!\s*2\b)|\|\s*Highlights\s*\|\s*MD \d+\s*$/i, lang: 'en', commentary: true },
      ],
    },
  },
  FL1: {
    US: {
      // beIN holds the US rights: a ~12 min English cut of every match, and for about a third
      // of them (the bigger games) a ~20 min "EXTENDED HIGHLIGHTS" cut as well.
      extended: [
        { handle: '@beINSPORTSUSA', cut: 'extended', format: /^(?!.*EXTENDED).*\bvs\b.*\| HIGHLIGHTS\s*(?:\|\s*)?Ligue 1\b/i, lang: 'en', commentary: true },
        { handle: '@beINSPORTSUSA', cut: 'extended', format: /\| EXTENDED HIGHLIGHTS\s*(?:\|\s*)?Ligue 1\b/i, lang: 'en', commentary: true },
        // Since late November 2026 some name no competition: "Nice vs Troyes | HIGHLIGHTS | 11/28/2026 | beIN SPORTS USA".
        { handle: '@beINSPORTSUSA', cut: 'extended', format: /^(?!.*EXTENDED)[^|]*\bvs\b[^|]*\| HIGHLIGHTS \| \d\d\/\d\d\/20\d\d \| beIN SPORTS USA\s*$/i, lang: 'en', commentary: true, minSec: 420 },
      ],
      // Ligue 1's own English summary refuses embeds in the US (error 150, checked 2026-11-24), so
      // the short slot is the clubs' French summaries, then an English beIN cut's key moments.
      short: FL1_CLUBS,
    },
  },
  CL: {
    US: {
      extended: [
        // CBS holds the US rights: a ~9-12 min English cut of every match ("Club Brugge vs. Aston
        // Villa: Extended Highlights | UCL League Phase MD 1 | CBS Sports Golazo").
        { handle: '@CBSSportsGolazo', cut: 'extended', format: /: Extended Highlights \| (UCL|UEFA Champions League|Champions League)\b/i, lang: 'en', commentary: true },
        // TUDN (Univision, US Spanish rights): ~15 min of every match, and a ~25 min "SUPER EXTENDED"
        // cut of most. Its goal clips never start with "HIGHLIGHTS". Spanish names: Brujas, Slavia Praga.
        { handle: '@tudn_usa', cut: 'extended', format: /^HIGHLIGH?TS\b.*\b(Champions League|UEFA CL)\b/i, lang: 'es', commentary: true, aliases: TUDN_NAMES },
        { handle: '@tudn_usa', cut: 'extended', format: /^SUPER EXTENDED (I )?HIGHLIGH?TS\b.*\b(Champions League|UEFA CL)\b/i, lang: 'es', commentary: true, aliases: TUDN_NAMES },
      ],
      // No broadcaster posts a short cut that plays in the US (TNT's are UK and Ireland only; UEFA's
      // own channel posts goal compilations, not match cuts), so the short slot is the clubs' (most
      // go up about a day after kickoff), then a CBS cut's key moments.
      short: CL_CLUBS,
    },
  },
  EL: {
    US: {
      // CBS (Paramount+) holds the US rights: CBS Sports Golazo - Europe posts a ~9 min English
      // cut of nearly every match, US only. TUDN, the Spanish-language rights holder, posts a
      // ~15 min cut and a ~25 min "SUPER EXTENDED" one, US and Puerto Rico only.
      extended: [
        { handle: '@CBSSportsGolazoEurope', cut: 'extended', format: /: Extended Highlights \| UEL\b/i, lang: 'en', commentary: true },
        { handle: '@tudn_usa', cut: 'extended', format: /^(?!.*SUPER EXTENDED)\s*HIGHLIGHTS\s*[-:|].*(Europa League|UEFA EL\b)|^[^|]+ vs\. [^|]+ - Game Highlights\s*$/i, lang: 'es', commentary: true, minSec: 480 },
        { handle: '@tudn_usa', cut: 'extended', format: /SUPER EXTENDED (I )?HIGHLIGHTS\b.*(Europa League|UEFA EL\b)/i, lang: 'es', commentary: true, minSec: 480 },
      ],
      // No broadcaster posts a short cut that plays in the US (TNT's are UK and Ireland only, RTL's
      // Germany only, TUDN's "MINI RESUMEN" are vertical Shorts), so the short slot is the clubs',
      // then a CBS cut's key moments.
      short: EL_CLUBS,
    },
  },
  UNL: {
    US: {
      // Fox holds the US English rights but posts only some matches ("Denmark vs Norway Highlights |
      // UEFA Nations League", ~12 min); TUDN, the Spanish rights holder, posts ~15 min of almost every
      // match and a ~25 min "SUPER EXTENDED" cut of some.
      extended: [
        { handle: '@FOXSports', cut: 'extended', format: /^(?!.*#).*\bvs\.? .*\bHighlights\b.*Nations League/i, lang: 'en', commentary: true, minSec: 300 },
        { handle: '@tudn_usa', cut: 'extended', format: /^(?!.*SUPER EXTENDED)\s*HIGHLIGH?TS\s*[-:|].*Nations League/i, lang: 'es', commentary: true, minSec: 480 },
        { handle: '@tudn_usa', cut: 'extended', format: /SUPER EXTENDED (I )?HIGHLIGH?TS\b.*Nations League/i, lang: 'es', commentary: true, minSec: 480 },
        // Belgium's federation: ~11 min of its own matches, everywhere; no commentary (no speech track, 2026-11-25).
        { handle: '@royalbelgianfa', team: 'Belgium', cut: 'extended', format: /^[^|]*\d+-\d+[^|]*\|.*#REDDEVILS\s*$/i, lang: null, commentary: false, minSec: 420 },
      ],
      // No broadcaster posts a short cut that plays in the US, so the short slot is the
      // federations' own cuts, then an extended cut's key moments.
      short: UNL_FEDS,
    },
  },
};

/**
 * Shared candidates: sources no country lists itself yet, for every country without its own list
 * (see slotsFor). Each only counts where its videos play, so country-locked broadcasters (ZDF and
 * RTL in Germany, Sky and TNT in Britain, Ligue 1's French cut in France, Serie A's Italian ones in
 * Italy) and channels that refuse embeds somewhere (LALIGA and Ligue 1 in the US) sort themselves out.
 * `checked: false` = commentary taken from the broadcaster, not yet verified on a video (they don't
 * play from the US); the scorecard lists them as not yet checked.
 */
// ZDF: German commentary (speech track checked 2026-11-25 from Canada).
const ZDF = (comp, cut, extra = {}) => ({ handle: '@sportstudiofussball', cut, format: new RegExp(`\\| ${comp}, \\d+\\. Spieltag .*ZDFsportstudio`, 'i'), lang: 'de', commentary: true, ...extra });
// RTL: German commentary (speech track checked 2026-12-12 from Germany).
const RTL = (comp) => ({ handle: '@RTLSport', cut: 'short', format: new RegExp(`\\bHighlights? \\| ${comp}\\s*\\| RTL Sport`, 'i'), lang: 'de', commentary: true });
// TNT and Sky: English commentary, heard 2026-11-25 over a UK VPN.
const TNT = (comp) => ({ handle: '@TNTSportsFootball', cut: 'short', format: new RegExp(`\\| ${comp} Highlights\\s*$`, 'i'), lang: 'en', commentary: true });
// Canal+, DAZN France and beIN France: French speech tracks on 4 picks each, read 2026-12-12 from France.
// Broadcasters found 2026-11-25 (each plays only in its own country; `checked: false` = commentary
// assumed from the broadcaster until heard over a VPN there). Sky Sports Football's cuts (UK)
// measured like crowd noise only; Premier Sports (UK) has English commentary.
const BC = (handle, format, lang, extra = {}) => ({ handle, cut: 'short', format, lang, commentary: true, checked: false, ...extra });
// DAZN's English channel: Serie A in the UK, Ireland and Canada (English commentary heard 2026-11-25 on a 4-min
// and a 12-min cut; plays on the site from the UK); its other competitions play only in Canada (English
// commentary heard there 2026-11-25 on Champions League and Nations League cuts, speech tracks on the rest).
const DAZN_EN = (format, extra = {}) => ({ handle: '@DAZNFootball', cut: 'short', format, lang: 'en', commentary: true, ...extra });
// India (2026-11-26): Sony holds the UEFA rights and posts each cut on two channels, SonyLIV and Sony Sports
// Network ("Real Madrid vs Inter | Key Moments | UEFA Champions League 2026", ~9-10 min, India and its
// neighbours only, English commentary). Star Sports (JioStar) holds Ligue 1 and the Premier League there.
const FANCODE = {
  handle: '@fancode', cut: 'extended', minSec: 360,
  format: /^(?!.*\b(Copa|Supercopa|Cup|Friendly|Pre-?season|Trophy)\b).*\|\s*(LALIGA )?(Extended )?Highlights\s*$/i,
  caveat: "FanCode's titles rarely name the competition, so its cuts are matched by teams and date alone",
};
const FANCODE_SILENT = (u) => u.durationSec >= 728 && u.durationSec <= 745;
const SONY = (format, extra = {}) => [
  { handle: '@SonyLIV', cut: 'short', format, lang: 'en', commentary: true, ...extra },
  { handle: '@SonySportsNetwork', cut: 'short', format, lang: 'en', commentary: true, ...extra },
];
const SKY_UK = (comp) => ({ handle: '@SkySportsFootball', cut: 'short', format: new RegExp(`\\| ${comp} Highlights\\s*$`, 'i'), lang: null, commentary: false });
// Spanish commentary verified 2026-12-21 from Spain: "Spanish (US) original" audio + an English auto-dub, speech track asr:es on 8 of 8.
const DAZN_ES = (comp) => BC('@DAZNES', new RegExp(`\\| Resumen( y goles)? \\|\\s*(Highlights )?${comp}`, 'i'), 'es', { checked: true });
// Italy only, found 2026-12-18 by YouTube search from Italy (both verified, embeddable, Italian commentary: asr:it):
// Prime Video Sport IT, the Wednesday Champions League game it shows ("NAPOLI - ARSENAL gol e highlights | UEFA
// Champions League", 4-5 min; its previews and NBA cuts don't fit), and Rai, Italy's Nations League games
// ("Italia - Francia 3-1: gli Highlights | UEFA Nations League 2026/27", 6-7 min).
const PRIME_IT = { handle: '@primevideosportit', cut: 'short', format: /gol e highlights \| (Playoff )?UEFA Champions League\s*$/i, lang: 'it', commentary: true };
const RAI_UNL = { handle: '@rai', cut: 'short', format: /: gli Highlights \| UEFA Nations League 20\d\d\/\d\d\s*$/i, lang: 'it', commentary: true };
// Sky Sport Italia and DAZN Italia: Italian commentary, checked 2026-12-18 from Italy (Sky: no speech track, but
// YouTube auto-dubs all 26 sampled cuts from an "Italian original" track, so they carry speech; DAZN: asr:it on 7 of 8).
const SKY_IT = (comp, extra = {}) => BC('@skysport', new RegExp(`^(?!.*extended).*[:,] (gol e |gli )?highlights \\| ${comp.replace(/ /g, '\\.? ')}\\s*$`, 'i'), 'it', { checked: true, ...extra });
// DAZN Germany titles use German names.
const DE_NAMES = {
  'Athletic Club': ['athletic bilbao'], 'Sevilla FC': ['fc sevilla'], 'FC Barcelona': ['fc barcelona'],
  'FC Internazionale Milano': ['inter mailand'], 'AC Milan': ['ac mailand'], 'AS Roma': ['as rom'], 'SSC Napoli': ['ssc neapel', 'neapel'],
  'ACF Fiorentina': ['ac florenz', 'florenz'], 'Torino FC': ['fc turin'], 'Juventus FC': ['juventus turin'], 'Genoa CFC': ['genua'],
  'RC Strasbourg Alsace': ['strassburg', 'straßburg'], 'Olympique de Marseille': ['olympique marseille'], 'Paris Saint-Germain FC': ['paris st germain', 'paris saint germain'],
};
const DAZN_DE = (comp) => BC('@DAZNFussball', new RegExp(`\\| ${comp} \\| DAZN Highlights?`, 'i'), 'de', { aliases: DE_NAMES });
// Club channels found 2026-11-25. Commentary heard (transcript or audio flux) on one cut each:
// Italian on Lazio, Fiorentina, Udinese, Sassuolo, Torino; German (club radio) on Hamburg; French on
// Lorient; none on Parma, Genoa, Cagliari, Monza, Bologna, Roma, Atalanta, Brest, Bremen (crowd and interviews).
const CLUB = (handle, team, format, lang = null) => ({ handle, team, cut: 'short', format, lang, commentary: !!lang });
const SA_CLUBS = [
  // Napoli (found 2026-12-27 by gap-scan): from December it posts ~3 min cuts of its Serie A games, older rounds included
  // ("Highlights | Napoli - Lecce 0-1 | Serie A - 14ª giornata"), embeddable everywhere; commentary not checked yet.
  CLUB('@sscnapoli', 'SSC Napoli', /^Highlights \| [^|]+ \d+-\d+ \| Serie A\b/i),
  CLUB('@OfficialSSLazio', 'SS Lazio', /HIGHLIGHTS \| SERIE A/i, 'it'),
  CLUB('@FiorentinaOfficial', 'ACF Fiorentina', /(^|- )Highlights: /i, 'it'),
  CLUB('@udinesecalcio', 'Udinese Calcio', /\| Highlights \| Serie A/i, 'it'),
  CLUB('@sassuolocalcio', 'US Sassuolo Calcio', /Gli highlights di /i, 'it'),
  CLUB('@TorinoFCOfficial', 'Torino FC', /HIGHLIGHTS.*SERIE A/i, 'it'),
  CLUB('@parmacalcio1913', 'Parma Calcio 1913', /^Highlights \|.*Serie A/i),
  CLUB('@GenoaCfcOfficial', 'Genoa CFC', /^HL \|.*SERIE A/i),
  CLUB('@CagliariCalcioTv', 'Cagliari Calcio', /^HIGHLIGHTS \|.*SERIE A/i),
  CLUB('@acmonzaofficial', 'AC Monza', /\| HIGHLIGHTS SERIE A/i),
  CLUB('@SiamoBolognaTv', 'Bologna FC 1909', /\bHighlights\b/i),
  CLUB('@ASRoma', 'AS Roma', /\| SERIE A HIGHLIGHTS\b/i),
  CLUB('@AtalantaBC', 'Atalanta BC', /\| Highlights \d+ª Serie A/i),
  // Added 2026-11-25 for the games no UK-playable cut covered. Italian commentary on Frosinone and on
  // Lecce's 3-minute cuts; none on Lecce's newer 1.6-minute cuts or on Venezia's (no speech track).
  CLUB('@FrosinoneCalcio1928', 'Frosinone Calcio', /^SERIE A '\d\d\/'\d\d'? \|[^|]*\d+-\d+\s*$/i, 'it'),
  { ...CLUB('@uslecceofficial', 'US Lecce', /\| HL Serie A\b/i, 'it'), minSec: 150 },
  { ...CLUB('@uslecceofficial', 'US Lecce', /\| HL Serie A\b/i), when: (u) => u.durationSec < 150 },
  CLUB('@veneziafootballclub', 'Venezia FC', /^Serie A Enilive \| Giornata \d+ \|/i),
];

// Indonesia (2026-12-14, searched from Jakarta). beIN SPORTS Indonesia: 8-9 min cuts of every Champions League,
// Europa League and LaLiga game ("Arsenal 2-4 Real Madrid | Champions League 26/27 Match Highlights"), English
// original audio (YouTube adds dubbed tracks), playable in Indonesia, the Philippines and Timor-Leste. RCTI Sports
// and GTV Sports (MNC, Indonesia only): ~5 min Nations League and ~2 min Bundesliga cuts, Indonesian original audio;
// both also post first/second-half cuts ("1ST HIGHLIGHT!", "| 1st Highlight |"), left out by the formats.
const BEIN_ID = (comp) => ({ handle: '@beINSPORTSID', cut: 'extended', format: new RegExp(`\\| ${comp} \\d\\d/\\d\\d( Play-offs)?\\s*\\|?\\s*Match Highlights?s?\\s*$`, 'i'), lang: 'en', commentary: true, minSec: 420 });
// Singapore (2026-12-17, searched from Singapore). beIN SPORTS Asia: the same 8-9 min English cuts as beIN SPORTS
// Indonesia, of every Champions League, Europa League, LaLiga and Bundesliga game ("Hoffenheim 3-1 Bayern Munich |
// Bundesliga 26/27 Match Highlights", sometimes "| LaLiga 26/27 | Match Highlights"), English original audio with
// auto-dubs, playable in Southeast Asia and Hong Kong (SG, MY, PH, TH, BN, KH, LA, ID, TL, HK; varies by video).
// StarHub (Singapore only): ~4 min Premier League cuts ("Arsenal 4 - 1 Bournemouth | HIGHLIGHTS | Premier League
// 26/27 Matchweek 15"), English commentary.
const BEIN_ASIA = (comp) => ({ handle: '@beINSPORTSAsia', cut: 'extended', format: new RegExp(`\\| ${comp} \\d\\d/\\d\\d( Play-offs| Playmobil)?\\s*\\|?\\s*Match Highlights?s?\\s*$`, 'i'), lang: 'en', commentary: true, minSec: 420 });
const STARHUB = { handle: '@StarHub', cut: 'short', format: /\| HIGHLIGHTS \| Premier League \d\d\/\d\d\b/i, lang: 'en', commentary: true };
const ID_NAMES = {
  Netherlands: ['belanda'], Germany: ['jerman'], Croatia: ['kroasia'], Czechia: ['ceko', 'republik ceko'], Spain: ['spanyol'], England: ['inggris'],
  France: ['prancis', 'perancis'], Italy: ['italia'], Belgium: ['belgia'], Sweden: ['swedia'], Switzerland: ['swiss'], Norway: ['norwegia'],
  Poland: ['polandia'], Scotland: ['skotlandia'], 'Northern Ireland': ['irlandia utara'], 'Republic of Ireland': ['republik irlandia'],
  Turkey: ['turki'], Greece: ['yunani'], Hungary: ['hungaria'], Romania: ['rumania'], Slovakia: ['slowakia'], Ukraine: ['ukraina'],
  Iceland: ['islandia'], Finland: ['finlandia'], 'North Macedonia': ['makedonia utara'], Cyprus: ['siprus'], Lithuania: ['lituania'],
  Luxembourg: ['luksemburg'], 'Faroe Islands': ['kepulauan faroe'],
};
const RCTI = (format) => ({ handle: '@RCTISports', cut: 'short', format, lang: 'id', commentary: true, aliases: ID_NAMES });
const GTV = (format) => ({ handle: '@GTVSportsOfficial', cut: 'short', format, lang: 'id', commentary: true, aliases: ID_NAMES });
// Australia (2026-12-16, searched from Sydney; both channels play only in Australia). Stan Sport Football: ~3 min
// cuts of every Premier League, Champions League and Europa League game ("Arsenal v Real Madrid | Highlights | UEFA
// Champions League 2026/27"). beIN SPORTS Australia: ~3 min cuts of LaLiga, Serie A, the Bundesliga and the Nations
// League ("Napoli v AC Milan | Serie A 26/27 | Match Highlights"). It sometimes labels a game with the wrong league
// ("Atletico Madrid v Valencia | Serie A 26/27"); the format takes any of the three labels, but such a title still
// misses, because a title naming another competition is dropped before matching. Its 10-min
// LaLiga "Extended Highlights" refuse embeds in Australia (error 150), so they're left out. English commentary on
// both (speech track asr:en on 13 of 13 sampled, read from youtube.com in Australia).
const STAN = (comp) => ({ handle: '@stansportfc', cut: 'short', format: new RegExp(`\\| Highlights \\| ${comp} 20\\d\\d/\\d\\d\\s*$`, 'i'), lang: 'en', commentary: true });
const BEIN_AU = (format) => ({ handle: '@BeinsportsAus', cut: 'short', format, lang: 'en', commentary: true });
// SuperSport (MultiChoice, the pay-TV rights holder across Sub-Saharan Africa), found 2026-12-20 by YouTube search
// from Nigeria: ~5 min English-commentary cuts (asr:en) of several LaLiga games a matchday ("Sevilla v Valencia | Match
// Highlights | LaLiga EA Sports Matchday 5") and some Serie A ones ("Como v Juventus | Match Highlights | Italian Serie A
// Matchday 13"), embeddable, allowed in 49 African countries. Its Betway Premiership cuts share the format.
const SUPERSPORT_PD = { handle: '@supersport', cut: 'short', format: /\| Match Highlights \| LaLiga( EA Sports?)?( Matchday \d+| 20\d\d\/\d\d)?\s*$/i, lang: 'en', commentary: true,
  aliases: { 'Real Sociedad de Fútbol': ['sociedad'], 'Rayo Vallecano de Madrid': ['rayo'], 'Athletic Club': ['bilbao'] } };
const SUPERSPORT_FL1 = { handle: '@supersport', cut: 'short', format: /\| Match Highlights \| (French )?Ligue 1( Matchday \d+)?\s*$/i, lang: 'en', commentary: true };
const SUPERSPORT_SA = { handle: '@supersport', cut: 'short', format: /\| Match Highlights \| (Italian )?Serie A( Matchday \d+)?\s*$/i, lang: 'en', commentary: true };
// myco Sports (Pakistani streaming service; Bundesliga and Premier League rights in Pakistan and Bangladesh), found
// 2026-12-20 by YouTube search from Pakistan: "RB Leipzig vs Borussia Dortmund Highlights | All Goals & Best Moments |
// Bundesliga 2026/27" (Bundesliga 8-16 min, so mostly extended; Premier League ~2 min), also "X vs Y Highlights -
// Premier League 2026/27 | Goals & Best Moments". English commentary (asr:en), embeddable, Pakistan and Bangladesh only.
// Its rare "Full Match Highlights" (40+ min) are left out.
const MYCO = (comp) => ({ handle: '@mycosportsglobal', cut: 'short', format: new RegExp(`^(?!.*\\bFull Match\\b)(?!.*\\b2\\. Bundesliga\\b)(.*\\bHighlights\\b.*\\b${comp} (20)?\\d\\d\\/\\d\\d\\b|.*\\b${comp} (20)?\\d\\d\\/\\d\\d Highlights\\b|^Watch [^|]+\\| Football Highlights (20)?\\d\\d\\/\\d\\d\\s*$|^[^|]+ vs [^|]+ Highlights \\| (All )?Goals & Best Moments\\s*$)`, 'i'), lang: 'en', commentary: true, minSec: 90, when: (u) => u.durationSec <= 1500,
  aliases: { 'Borussia Mönchengladbach': ['mon gladbach'] } });
// Japan, found 2026-12-20 by YouTube search from Japan (all embeddable, Japan only, Japanese commentary: asr:ja; titles
// in katakana, matched through JA_NAMES and normalize()'s katakana spelling):
// DAZN Japan, ~8 min of every Bundesliga, Serie A, LaLiga, Ligue 1 and Nations League game ("【ライプツィヒ×ドルトムント｜
// ハイライト】ブンデスリーガ第14節｜2026-27シーズン"; its AFC and women's cuts don't fit); U-NEXT, ~4 min of every Premier
// League game and ~9 min of every LaLiga one ("【リヴァプール v トッテナム・ホットスパー｜ショートハイライト】プレミアリーグ2026/27
// 第16節"); WOWOW, 3 min of the Champions League and Europa League games it shows ("【アーセナル vs レアル・マドリード】
// UEFAチャンピオンズリーグ 2026-27 リーグフェーズ MD6／3分ハイライト【WOWOW】").
const JP = (handle, format) => ({ handle, cut: 'short', format, lang: 'ja', commentary: true, aliases: JA_NAMES });
const DAZN_JP = (compJa) => JP('@DAZNJapan', new RegExp(`ハイライト】\\s*${compJa}`));
const UNEXT = (compJa) => JP('@UNEXT_football', new RegExp(`(ショート)?ハイライト】\\s*${compJa}`));
const WOWOW = (compJa) => JP('@wowowsoccer', new RegExp(`】\\s*UEFA${compJa}.*ハイライト【WOWOW】`));
// Netherlands, found 2026-12-20 by YouTube search from the Netherlands (both embeddable, Dutch commentary: asr:nl):
// Prime Video NL, about one Premier League game a week ("Een groot spektakelstuk in Londen! | Samenvatting Brentford -
// Newcastle United", 5-8 min, NL only); NOS, the Dutch team's Nations League games ("Samenvatting Nederland - Duitsland |
// Nations League 26/27", 11-19 min, NL and the Dutch Caribbean). Ziggo Sport and Viaplay (CL, Serie A, PL) aren't embeddable.
const PRIME_NL = { handle: '@PrimeVideoNL', cut: 'short', format: /\b(samenvatting|highlights)\b/i, lang: 'nl', commentary: true, minSec: 120 };
const NOS_UNL = { handle: '@nossport', cut: 'short', format: /\bsamenvatting\b.*\bNations League\b/i, lang: 'nl', commentary: true, minSec: 120 };
// SPOTV (Korea), found 2026-12-20 from Korea (search hit a CAPTCHA; its channel page and in-channel search worked):
// "[26/27 세리에A] 16R AS 로마 vs 유벤투스 3분 하이라이트｜SPOTV FOOTBALL" (Serie A 3 min, UCL 3 and 12 min, UEL 9-12 min,
// Nations League 3 min); embeddable, Korea only, Korean commentary (asr:ko). Names through KO_NAMES.
const SPOTV = (tag) => ({ handle: '@SPOTV', cut: 'short', format: new RegExp(`^\\[\\d\\d\\/\\d\\d ${tag}\\].*하이라이트｜SPOTV FOOTBALL`), lang: 'ko', commentary: true, aliases: KO_NAMES });
const BEIN_AU_LEAGUE = BEIN_AU(/\| (LaLiga|Serie A|Bundesliga)( \d\d\/\d\d)? \| Match Highlights?\s*$|^[^|]+ vs\. [^|]+ - Game Highlights\s*$/i);
// United Arab Emirates (2026-12-17, searched from Dubai). TOD (beIN's streaming service, @tod_bybein): 8-17 min cuts
// of the big Premier League, LaLiga, Champions League, Europa League, Nations League and Ligue 1 games ("Manchester City
// v Chelsea | Match Highlight | Premier League"), English original commentary (speech track asr:en on 16 of 16 sampled;
// YouTube adds an Arabic dub), playable in 21 MENA countries (AE, SA, QA, EG, LB, MA...). beIN SPORTS MENA's own
// ~10 min cuts (@beINSPORTS) are embeddable:false (refused 150 in AE), so they're left out.
const TOD = (comp) => ({ handle: '@tod_bybein', cut: 'extended', format: new RegExp(`\\bMatch Highlights?\\s*\\|\\s*${comp}\\s*$`, 'i'), lang: 'en', commentary: true, minSec: 420 });
// Sada Al Malaeb (@SadaAlMalaeb, MBC's football channel; added 2026-12-17): Arabic-titled Bundesliga cuts, playable in
// 19 Middle East and North Africa countries. Only some games: "ملخص مباراة هامبورج وبايرن ميونخ | الجولة 11 من البوندسليجا"
// (~3 min), "أهداف المباراة | دورتموند ينتصر برباعية على أوجسبورج!" (5-7 min, since matchday 13), "ليفركوزن يفوز على
// بادربورن بنتيجة 4-0 أهداف المباراة". Arabic commentary: YouTube makes no speech track for these, but the audio carries
// speech throughout (envelope flux 4.3, against 2.2 on an English-commentary cut and 1.0 on crowd noise; measured 2026-12-17).
// Its many sub-minute clips stay out (minSec).
const SADA = { handle: '@SadaAlMalaeb', cut: 'short', format: /^ملخص .*(?:الدوري الألماني|البوندسليجا|البوندسليغا)|^أهداف المباراة\s*\||بنتيجة \d+\s*-\s*\d+\s*\|?\s*أهداف المباراة\s*$/, lang: 'ar', commentary: true, minSec: 120 };
// MBC Action (@MBCAction, MBC, the Bundesliga's rights holder in the Middle East and North Africa; added 2026-12-17):
// a 2-10 min cut of nearly every Bundesliga game, playable in the same 19 countries as Sada Al Malaeb: "هوفنهايم يفوز على
// بايرن ميونخ بنتيجة 3 - 1 | أهداف المباراة", "… | ملخص المباراة", "… ملخص اللقاء". Arabic commentary (no speech track, but
// the audio carries speech: envelope flux 4.2 and 4.9 on two cuts, measured 2026-12-17).
// Friendlies (ودية) and cup games (كأس) left out: their titles name no competition the matcher can read.
const MBC = { handle: '@MBCAction', cut: 'short', format: /^(?!.*(?:ودية|كأس)).*(?:ملخص|أهداف) (?:المباراة|اللقاء)/, lang: 'ar', commentary: true, minSec: 120 };
// AD Sports (@adsportstv, Abu Dhabi Media; added 2026-12-17): a 2-9 min cut of most Serie A games, Arabic commentary
// (speech track asr:ar), playable in the UAE (some everywhere, some in 18 countries): "لاتسيو 2 - 1 روما | الجولة 15 -
// الدوري الإيطالي موسم 2026 - 2027". Its full-match uploads ("| المباراة كاملة") and other competitions stay out.
const AD_SA = { handle: '@adsportstv', cut: 'short', format: /^(?!.*المباراة كاملة).*\d+\s*-\s*\d+.*\|.*الدوري الإيطالي/, lang: 'ar', commentary: true, minSec: 90 };
const SHARED = {
  PL: {
    extended: [BC('@CANALPLUSSPORT', /\bLe r[ée]sum[ée] de .* - Premier League/i, 'fr', { cut: 'extended', checked: true }), TOD('Premier League'),
      // Stan Sport's 10-20 min cut of its featured games ("Liverpool v Manchester United | Extended Highlights | Premier League 2026/27").
      { handle: '@stansportfc', cut: 'extended', format: /\| Extended Highlights \| Premier League (20)?\d\d\/\d\d\s*$/i, lang: 'en', commentary: true, minSec: 420 }],
    short: [{ handle: '@SkySportsPremierLeague', cut: 'short', format: /\| (Premier League|PL) Highlights\s*$/i, lang: 'en', commentary: true }, TNT('Premier League'), SKY_IT('Premier League'),
      // Star Sports, India: ~3 min, English commentary. Last, so it only fills games nothing else covers.
      { handle: '@starsports', cut: 'short', format: /\| Match Highlights \|.*#PLonJioStar/i, lang: 'en', commentary: true }, STAN('Premier League'), STARHUB, MYCO('Premier League'), UNEXT('プレミアリーグ'), PRIME_NL],
  },
  PD: {
    // DAZN France's La Liga cuts carry stadium sound, not commentary: 141 of 145 have no speech track
    // (checked 2026-11-25 from Canada; one has French commentary). Its 4-6 minute and teaser cuts aren't extended.
    extended: [BC('@DAZNFrance', /^(?!Ref Cam\b)(.*\bLALIGA \d\d-\d\d\b.*\bDAZN\b|.*\bDAZN\b.*\bLALIGA \d\d-\d\d\b|[^|]+\| [^|]+ vs\.? [^|]+ \| R[ée]sum[ée]\s*$)/i, null, { commentary: false, checked: true, cut: 'extended', minSec: 420, aliases: { 'FC Barcelona': ['fc barcelone', 'barcelone'], 'Sevilla FC': ['fc seville', 'seville'] } }),
      // FanCode, India (2026-11-26): 7-17 min cuts. Its titles rarely name the competition ("Getafe Edge Racing
      // Santander 1-0 After Salinas Misses Penalty | Extended Highlights"), and it also posts friendlies and other
      // leagues, so these are matched by teams and date alone. Commentary by length: the 12.2-12.4 min cuts have no
      // speech track (14 of 14 sampled), the others English (6 of 6).
      { ...FANCODE, lang: 'en', commentary: true, when: (u) => !FANCODE_SILENT(u) },
      { ...FANCODE, lang: null, commentary: false, when: FANCODE_SILENT }, BEIN_ID('LaLiga'), BEIN_ASIA('LaLiga'), TOD('LaLiga')],
    short: [
      { handle: '@LaLiga', cut: 'short', format: /\| RESUMEN LALIGA\b/i, lang: 'es', commentary: true },
      { handle: '@PremSportsTV', cut: 'short', format: /^HIGHLIGHTS \| /i, lang: 'en', commentary: true },
      SKY_UK('La ?Liga'), DAZN_ES('LALIGA'), BC('@DAZNIT', /\| La ?Liga( \| DAZN)? Highlights(\s*\| DAZN)?\s*$/i, 'it', { checked: true }), DAZN_DE('LALIGA'), BEIN_AU_LEAGUE, SUPERSPORT_PD, DAZN_JP('ラ・リーガ'), UNEXT('ラ・リーガ'),
    ],
  },
  SA: {
    extended: [
      { handle: '@seriea', cut: 'extended', format: /^MAXI SINTESI .*EXTENDED HIGHLIGHTS/i, lang: 'it', commentary: true, checked: false, minSec: 600 },
      BC('@DAZNFrance', /^R[ée]sum[ée] [^|]+\| S[eé]rie A \| DAZN\s*$|\bS[eé]rie A\s+(\d\d-\d\d|20\d\d - 20\d\d)\b.*\bDAZN\b|\bDAZN\b.*\bS[eé]rie A\s+(\d\d-\d\d|20\d\d - 20\d\d)\b/i, 'fr', { cut: 'extended', minSec: 420, checked: true }),
      // ESPN MX: Spanish commentary (speech track on 7 of 8 sampled, 2026-11-26).
      BC('@ESPNMX', /\| RESUMEN\s*$|\| Resumen( \|)? Serie ?A\s*$|\bResumen\s*$|^[^|]*\b\d+-\d+\b[^|]*\|/i, 'es', { cut: 'extended', minSec: 420, checked: true }),
      // From matchday 9 DAZN's cuts run 12 minutes; titles are the same as its 4-minute ones.
      DAZN_EN(/\| Matchday \d+ \| 20\d\d-\d\d Serie A( Highlights)?\s*$|\| Serie A Highlights \| Matchday \d+ \| 20\d\d-20\d\d\s*$/i, { cut: 'extended', minSec: 420 }),
      // Clubs' extended cuts (Italian commentary, checked 2026-11-25); they play everywhere, the UK included.
      { handle: '@acmilan', team: 'AC Milan', cut: 'extended', format: /\bExtended Highlights\b/i, lang: 'it', commentary: true },
      { handle: '@juventus', team: 'Juventus FC', cut: 'extended', format: /\bEXTENDED HIGHLIGHTS\b/i, lang: 'it', commentary: true },
      { handle: '@inter', team: 'FC Internazionale Milano', cut: 'extended', format: /\| EXTENDED HIGHLIGHTS\b/i, lang: 'it', commentary: true },
      // Torino's own ~7-10 min cut ("FIORENTINA-TORINO 1-2 | EXTENDED HIGHLIGHTS"): no commentary (no speech track, 2026-11-25).
      { ...CLUB('@TorinoFCOfficial', 'Torino FC', /\| EXTENDED HIGHLIGHTS\b/i), cut: 'extended', minSec: 420 },
    ],
    short: [
      { handle: '@seriea', cut: 'short', format: /\| HIGHLIGHTS \| SERIE A ENILIVE/i, lang: 'it', commentary: true, checked: false },
      BC('@DAZNIT', /\| Serie A( Enilive)? \| (DAZN Highlights|DAZN \| Highlights|Highlights DAZN)/i, 'it', { checked: true }), SKY_IT('Serie A'), DAZN_ES('Serie A'), SKY_UK('Serie A'), DAZN_DE('Serie A'),
      DAZN_EN(/\| Matchday \d+ \| 20\d\d-\d\d Serie A( Highlights)?\s*$|\| Serie A Highlights \| Matchday \d+ \| 20\d\d-20\d\d\s*$/i), TNT('Serie A'),
      ...SA_CLUBS,
      // The big clubs' 2-minute cuts (commentary heard 2026-11-25): Italian on Milan and Juventus.
      // Inter posts each twice: an English-commentary version everywhere but Italy, an Italian one in Italy only.
      CLUB('@acmilan', 'AC Milan', /^(?!ULTIMI MINUTI\b).*\bHighlights\b/i, 'it'), // not its "ULTIMI MINUTI: …" last-minutes clips
      CLUB('@juventus', 'Juventus FC', /\bHighlights\b/i, 'it'),
      { handle: '@inter', team: 'FC Internazionale Milano', cut: 'short', format: /\| HIGHLIGHTS\b/i, lang: 'en', commentary: true, when: (u) => !u.allow?.includes('IT') },
      { handle: '@inter', team: 'FC Internazionale Milano', cut: 'short', format: /\| HIGHLIGHTS\b/i, lang: 'it', commentary: true, when: (u) => !!u.allow?.includes('IT') },
      BEIN_AU_LEAGUE, AD_SA, SUPERSPORT_SA, DAZN_JP('セリエA'), SPOTV('세리에A'),
    ],
  },
  // The Bundesliga's own cuts are blocked in Germany, so its clubs' cuts matter there. Commentary
  // checked 2026-11-25: English on Leipzig; none on Dortmund (crowd, a short interview) and Bayern.
  BL1: {
    extended: [ZDF('Bundesliga', 'extended', { minSec: 300 }), BC('@beINSPORTSFRANCE', /^R[ée]sum[ée] ?: /i, 'fr', { cut: 'extended', minSec: 300, checked: true }),
      DAZN_EN(/\| 20\d\d-\d\d Bundesliga Highlights\s*$/i, { cut: 'extended', minSec: 300 }), BEIN_ASIA('Bundesliga')],
    short: [
      { handle: '@RBLeipzig', team: 'RB Leipzig', cut: 'short', format: /\| Bundesliga Highlights\s*$/i, lang: 'en', commentary: true },
      { handle: '@BVB', team: 'Borussia Dortmund', cut: 'short', format: /^(?!.*\b(Pokal|Champions League|UCL|Europa|Supercup)\b)(.*\|\s*Highlights\b|HIGHLIGHTS\b)/i, lang: null, commentary: false }, // also "HIGHLIGHTS OF THE DERBY VICTORY! | …"
      // Since December 2026 also "<storyline> | TSG Hoffenheim - FC Bayern | Match Recap & Interviews" (ranked after cuts without interviews).
      { handle: '@fcbayern', team: 'FC Bayern München', cut: 'short', format: /\| Highlights Bundesliga\s*$|\| (Bundesliga )?(Match Recap|Highlights) & Interviews\s*$/i, lang: null, commentary: false },
      // DAZN Bundesliga (DAZN's German-language Bundesliga channel; plays in Switzerland, Austria and Germany only,
      // found 2026-12-20 by YouTube search from Switzerland, verified): "Werder Bremen – Hamburger SV | Bundesliga |
      // 10. Spieltag | DAZN Highlights" and, until matchday 9, "… | 3. Spieltag | Bundesliga | Highlights & Interviews | DAZN"
      // (ranked after cuts without interviews), 1.5-7 min. German commentary (asr:de, "German original" audio + auto-dubs).
      { handle: '@DAZN_Bundesliga', cut: 'short', format: /\|\s*(Bundesliga \| \d+\. Spieltag|\d+\. Spieltag \| Bundesliga) \| (DAZN Highlights|Highlights( & Interviews)? \| DAZN)\s*$/i, lang: 'de', commentary: true },
      DAZN_ES('Bundesliga'), SKY_IT('Bundesliga'), SKY_UK('Bundesliga'),
      CLUB('@HSV', 'Hamburger SV', /^HIGHLIGHTS: |\| Highlights(?: \||\s*$)/i, 'de'),
      // English commentary (speech track, 2026-11-25); "Highlights: ..." also titles its cup games, which name the cup.
      CLUB('@bayerleverkusen', 'Bayer 04 Leverkusen', /^Highlights: /i, 'en'),
      // DAZN's occasional cut under 5 min (the longer ones are in the extended list).
      DAZN_EN(/\| 20\d\d-\d\d Bundesliga Highlights\s*$/i, { when: (u) => u.durationSec < 300 }),
      // Werder Bremen's own cuts: "Highlights und Stimmen", "Alle Tore & Stimmen" (with interviews, so ranked after cuts without).
      CLUB('@werderbremen', 'SV Werder Bremen', /\b(Highlights|Alle Tore) (und|&) Stimmen\b/i),
      RCTI(/^HIGHLIGHTS! .*\| BUNDESLIGA 20\d\d/i), GTV(/\| Highlights \| Bundesliga 20\d\d/i), BEIN_AU_LEAGUE, MBC, SADA, MYCO('Bundesliga'), DAZN_JP('ブンデスリーガ'),
    ],
  },
  FL1: {
    extended: [{ handle: '@Ligue1', cut: 'extended', format: /^(?!R[ée]sum[ée] \d).*\|\s*\d+(?:[èe]re|[èe]me|e)\s+journ[ée]e\s*-\s*Ligue 1/i, lang: 'fr', commentary: true, checked: false, minSec: 420 }, TOD('Ligue 1')],
    short: [
      { handle: '@Ligue1', cut: 'short', format: /\(\d+-\d+\)\s*\|\s*Week \d+\s*-\s*Ligue 1\b/i, lang: 'en', commentary: true },
      // Clubs' 8-13 min cuts (they count as extended). French commentary on Lyon and PSG; none on
      // Lille; Monaco's measured borderline, so counted as none.
      { handle: '@OlympiqueLyonnais', team: 'Olympique Lyonnais', cut: 'short', format: /^[^:|]+?\s?-\s?[^:|]+ : .*\(\d+-\d+\)\s*!?\s*$/, lang: 'fr', commentary: true },
      { handle: '@PSG', team: 'Paris Saint-Germain FC', cut: 'short', format: /\bLE R[ÉE]SUM[ÉE] DE\b/i, lang: 'fr', commentary: true },
      { handle: '@LOSC', team: 'Lille OSC', cut: 'short', format: /^HIGHLIGHTS I /i, lang: null, commentary: false },
      DAZN_ES('Ligue 1'), SKY_UK('Ligue 1'), DAZN_DE('Ligue 1'),
      // Star Sports, India: 3-14 min, English commentary (the long ones count as extended).
      { handle: '@starsports', cut: 'short', format: /\| Match Highlights \|.*#Ligue1(onJioStar)?\b/i, lang: 'en', commentary: true }, SUPERSPORT_FL1, DAZN_JP('リーグ・?アン'),
    ],
  },
  CL: {
    extended: [BC('@skysport', /[:,] (gli extended highlights|la sintesi lunga) \| Champions League\s*$/i, 'it', { cut: 'extended', checked: true }), DAZN_EN(/\| UEFA Champions League Highlights \| Matchday/i, { cut: 'extended' }), BEIN_ID('Champions League'), BEIN_ASIA('Champions League'), TOD('UEFA Champions League')],
    short: [ZDF('UEFA Champions League', 'short'), TNT('UEFA Champions League'), SKY_IT('Champions League'), PRIME_IT, ...SONY(/\| Key Moments \| UEFA Champions League 20\d\d\s*$/i), STAN('UEFA Champions League'), WOWOW('チャンピオンズリーグ'), SPOTV('UCL')],
  },
  EL: {
    // RTBF Sport (Belgian public broadcaster, BE-only): "Anderlecht - Lyon : Europa League | Le résumé", 5-9 min of the
    // Belgian clubs' games, French commentary (French original audio + asr:fr); about half are embeddable (ingest drops the rest).
    extended: [BC('@skysport', /[:,] (gli extended highlights|la sintesi lunga) \| Europa League\s*$/i, 'it', { cut: 'extended', checked: true }), { handle: '@RTBFsport', cut: 'extended', format: /: Europa League \| Le r[ée]sum[ée]\s*$/i, lang: 'fr', commentary: true, minSec: 240 }, BC('@ESPNMX', /\| (UEL|Europa League) \| Resumen\s*$|\| RESUMEN\s*$|^[^|]*\d+-\d+[^|]*\|.*\bEuropa League\s*$/i, 'es', { cut: 'extended', minSec: 420, checked: true }), DAZN_EN(/\| UEFA Europa League Highlights \| Matchday/i, { cut: 'extended' }), BEIN_ID('Europa League'), BEIN_ASIA('Europa League'), TOD('UEFA Europa League')],
    short: [RTL('UEFA Europa League'), TNT('UEFA Europa League'), SKY_IT('Europa League'), ...SONY(/\| Key Moments \| UEFA Europa League 20\d\d\s*$/i), STAN('UEFA Europa League'), WOWOW('ヨーロッパリーグ'), SPOTV('UEL')],
  },
  UNL: {
    // ITV, UK: ~12-15 min of England's games, English commentary.
    extended: [{ handle: '@ITVSport', cut: 'extended', format: /^HIGHLIGHTS - .*\| UEFA Nations League\s*$/i, lang: 'en', commentary: true, minSec: 420 }, TOD('UEFA Nations League')],
    short: [ZDF('UEFA Nations League', 'short'), RTL('UEFA Nations League'), SKY_IT('Nations League'), RAI_UNL, BC('@DAZNES', /\| Resumen( y goles)? \| UEFA Nations League/i, 'es', { checked: true }),
      DAZN_EN(/\| UEFA Nations League \| Highlights\s*$/i),
      // BBC, UK: ~3 min of the home nations' games, English commentary.
      { handle: '@bbcfootball', cut: 'short', format: /\| Nations League Highlights\s*$/i, lang: 'en', commentary: true }, ...SONY(/\| Highlights \| UEFA Nations League 20\d\d\s*$/i),
      { handle: '@OnsOranje', team: 'Netherlands', cut: 'short', format: /\| High?lights (?!Jong)/i, lang: 'nl', commentary: true },
      RCTI(/^FULL HIGHLIGHTS?! .*\| UEFA NATIONS? LEAGUE/i), GTV(/\| Highlights \| UEFA Nations League 20\d\d/i),
      BEIN_AU(/\| UEFA Nations League \| Match Highlights?\s*$/i), DAZN_JP('UEFAネーションズリーグ'), NOS_UNL, SPOTV('네이션스리그')],
  },
};

// Brazil (found 2026-12-21 by YouTube search from Brazil, GL=BR; all Brazil-only, embeddable, Portuguese commentary).
// A cut of 7 min or more counts as extended, a shorter one as short (same title format).
const BR_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
// CazéTV (verified; LaLiga, Ligue 1, Bundesliga, Serie A and Europa League rights in Brazil): "MELHORES MOMENTOS: BARCELONA
// 3 X 0 REAL SOCIEDAD | LALIGA 26/27 | 17ª RODADA", sometimes after a hook ("O JOGO DO ANO! MELHORES MOMENTOS: …"), 4-14 min.
// Portuguese commentary (asr:pt).
const CAZE = (comp, cut) => ({ handle: '@CazeTV', cut, format: new RegExp(`\\bMELHORES MOMENTOS: [^|]+\\|.*\\b(?:${comp})\\b`, 'i'), lang: 'pt', commentary: true, ...BR_SPLIT(cut) });
// ESPN Brasil (verified; Premier League, Serie A and Nations League): storyline titles ending "| MELHORES MOMENTOS" ("SAKA
// BRILHA DE NOVO, BRUNO GUIMARÃES ESTREIA, E ARSENAL VENCE O ASTON VILLA | MELHORES MOMENTOS"), 4-12 min, matched by teams
// and date (cup games left out: "… PELA COPA DA LIGA INGLESA"). No caption track on the cuts sampled, so the Portuguese commentary is assumed (checked: false).
const ESPN_BR = (cut) => ({ handle: '@espnbrasil', cut, format: /^(?!.*\b(COPA(?! DO MUNDO)|TA[CÇ]A|AMISTOSO|SUPERCOPA|ELIMINAT[OÓ]RIAS)\b).*\|\s*MELHORES MOMENTOS\s*$/i, lang: 'pt', commentary: true, checked: false, ...BR_SPLIT(cut) });
// TNT Sports Brasil (verified; Champions League rights): "ARSENAL 2X4 REAL MADRID | COMPACTO DA PARTIDA | FASE DE LIGA |
// CHAMPIONS LEAGUE 2026/27", 14-18 min of the games it shows, Portuguese commentary (asr:pt). Its "| JOGO COMPLETO |" full
// matches, live narrations and 4-8 min storyline cuts ("… NA CHAMPIONS | SPORTING 2 X 2 MANCHESTER UNITED") stay out.
const TNT_BR = { handle: '@TNTSportsBR', cut: 'extended', format: /\|\s*COMPACTO DA PARTIDA\s*\|.*\bCHAMPIONS\b/i, lang: 'pt', commentary: true, minSec: 420 };
for (const [code, comp] of [['PD', 'LALIGA'], ['SA', 'S[EÉ]RIE A'], ['BL1', 'BUNDESLIGA'], ['FL1', 'LIGUE 1'], ['EL', 'EUROPA LEAGUE']]) {
  SHARED[code].extended.push(CAZE(comp, 'extended'));
  SHARED[code].short.push(CAZE(comp, 'short'));
}
for (const code of ['PL', 'SA', 'UNL']) {
  SHARED[code].extended.push(ESPN_BR('extended'));
  SHARED[code].short.push(ESPN_BR('short'));
}
SHARED.CL.extended.push(TNT_BR);

// Spain (found 2026-12-21 by YouTube search from Spain, GL=ES; Spain-only, embeddable, Spanish commentary: "Spanish (US)
// original" audio + an English auto-dub, speech track asr:es).
// DAZN Fútbol (@DAZNFutbol, DAZN's second Spanish channel, no badge but region-locked to Spain like DAZN ES): the same
// ~3 min "Bayern Múnich vs Werder Bremen (2-0) | Resumen y goles | Highlights Bundesliga" cuts, with Champions League and
// Nations League ones DAZN ES doesn't post ("Real Madrid vs Inter (2-1) | Resumen y goles | Highlights UEFA Champions League").
const DAZN_FUTBOL = (comp) => BC('@DAZNFutbol', new RegExp(`\\| Resumen( y goles)? \\|\\s*(Highlights )?${comp}`, 'i'), 'es', { checked: true });
// El Día Después (Movistar Plus+, verified): ~3 min of every LaLiga game, "Sevilla FC 2-1 Rayo Vallecano | LALIGA EA SPORTS
// (Jornada 1) - Resumen | Movistar Plus" (Spain and Andorra).
const MOVISTAR_PD = { handle: '@eldiadespues', cut: 'short', format: /\|\s*LALIGA EA SPORTS \((Jornada|Matchday) \d+\)\s*-\s*(Resumen|Highlights)\b/i, lang: 'es', commentary: true };
// Teledeporte (RTVE, verified): 5-8 min of Spain's Nations League games, "Resumen España - Croacia (4-1) | UEFA Nations League 2026".
const TELEDEPORTE_UNL = { handle: '@TeledeporteRTVE', cut: 'short', format: /^Resumen .*\| UEFA Nations League/i, lang: 'es', commentary: true };
for (const [code, comp] of [['PL', 'Premier League'], ['PD', 'LALIGA(?! HYPERMOTION)'], ['SA', 'Serie A'], ['BL1', 'Bundesliga'], ['FL1', 'Ligue 1'], ['CL', 'UEFA Champions League'], ['EL', 'UEFA Europa League'], ['UNL', 'UEFA Nations League']]) SHARED[code].short.push(DAZN_FUTBOL(comp));
SHARED.PD.short.push(MOVISTAR_PD);
SHARED.UNL.short.push(TELEDEPORTE_UNL);

// Poland (found 2026-12-21 by YouTube search from Poland, GL=PL; all Poland-only, embeddable, Polish commentary: speech
// track asr:pl on each).
// CANAL+ SPORT Polska (@canalplussportpolska, verified; Premier League, LaLiga and Champions League rights): 8-12 min of
// every Premier League game and the big LaLiga and Champions League ones, titled after a hook: "VILLA ZDOBYWA STAMFORD
// BRIDGE! CZERWONA, NIEUZNANE GOLE I DUBLET! CHELSEA - ASTON VILLA, SKRÓT MECZU" (or ", SKRÓT"). The title names no
// competition (Ekstraklasa, darts and KSW come the same way), so teams and date decide; its "REAL" is Real Madrid,
// "BORUSSIA" Dortmund, "SOCIEDAD" Real Sociedad. Archive replays ("GÓRNIK - WISŁA KRAKÓW, SEZON 2017/18, SKRÓT",
// "CHELSEA - MAN UTD, 12/13, SKRÓT") stay out.
const CANAL_PL = {
  handle: '@canalplussportpolska', cut: 'extended', format: /^(?!.*(SEZON \d{4}\/\d\d|, (\d\d)?\d\d\/\d\d,)).*[,\s]SKR[OÓ]T( MECZU)?\s*$/i, lang: 'pl', commentary: true, minSec: 420,
  aliases: { 'Real Madrid CF': ['real'], 'Borussia Dortmund': ['borussia'], 'SK Slavia Praha': ['slavia'], 'ŠK Slovan Bratislava': ['slovan'], 'Real Sociedad de Fútbol': ['sociedad'], 'Rayo Vallecano de Madrid': ['rayo'] },
};
for (const code of ['PL', 'PD', 'CL']) SHARED[code].extended.push(CANAL_PL);
// Polsat Sport (@Polsat_Sport, verified; Europa League rights): ~10 min of the Polish clubs' Europa League games and a few
// others ("SKRÓT: JAGIELLONIA BIAŁYSTOK - CRYSTAL PALACE | 6. KOLEJKA | LIGA EUROPY", "BENFICA - LECH POZNAŃ | SKRÓT MECZU |
// LIGA EUROPY"), and some 3 min Nations League cuts ("SKRÓT MECZU: NIEMCY - HOLANDIA | LIGA NARODÓW").
SHARED.EL.extended.push({ handle: '@Polsat_Sport', cut: 'extended', format: /^(SKR[OÓ]T: [^|]+\|.*\bLIGA EUROP[YU]|[^|:]+\| SKR[OÓ]T MECZU \| LIGA EUROPY)\s*$/i, lang: 'pl', commentary: true, minSec: 420 });
SHARED.UNL.short.push({ handle: '@Polsat_Sport', cut: 'short', format: /^SKR[OÓ]T MECZU: [^|]+ [|I] LIGA NARODÓW\s*$/i, lang: 'pl', commentary: true });
// TVP Sport (@tvp_sport, verified): ~3 min of Poland's and the big Nations League games, "SKRÓT: POLSKA - SZWECJA | LIGA
// NARODÓW, 6. KOLEJKA. | EMOCJE WE WROCŁAWIU!" (its commentators' reaction clips stay out).
SHARED.UNL.short.push({ handle: '@tvp_sport', cut: 'short', format: /^SKR[OÓ]T: [^|]+\| LIGA NARODÓW\b/i, lang: 'pl', commentary: true });

// Ukraine. Setanta Sports (Eurasia) posts each game three times: a Ukrainian-commentary cut that plays only in Ukraine
// ("Челсі VS Астон Вiлла - Огляд матчу", 6-9 min) and two Russian ones ("… - Обзор") for Kazakhstan and the rest of
// Central Asia, AZ and MD; only the Ukrainian ones are read here. Premier League on @SetantaSportsPremierLeague (Arsenal,
// Aston Villa, Everton, Brentford and others, ~55 games so far), Dortmund's and Bayern's Bundesliga games on
// @SetantaSportsFootball (its LaLiga live replays and English cup games stay out). Titles spell the clubs in Ukrainian,
// some with a Latin "i" ("Вiлла"), which normalize() reads the same. Футбол 2.0 and MEGOGO Sport, the other Ukrainian
// broadcasters with match cuts (LaLiga, Serie A, Champions League), disable embedding.
const UK_NAMES = {
  'AFC Bournemouth': ['борнмут'], 'Arsenal FC': ['арсенал'], 'Aston Villa FC': ['астон вілла'], 'Brentford FC': ['брентфорд'],
  'Brighton & Hove Albion FC': ['брайтон'], 'Chelsea FC': ['челсі', 'челси'], 'Coventry City FC': ['ковентрі', 'ковентрі сіті'],
  'Crystal Palace FC': ['крістал пелес', 'кристал пелес'], 'Everton FC': ['евертон'], 'Fulham FC': ['фулгем'], 'Hull City AFC': ['галл', 'халл', 'галл сіті'],
  'Ipswich Town FC': ['іпсвіч', 'іпсвіч таун'], 'Leeds United FC': ['лідс'], 'Liverpool FC': ['ліверпуль'], 'Manchester City FC': ['манчестер сіті'],
  'Manchester United FC': ['манчестер юнайтед'], 'Newcastle United FC': ['ньюкасл', 'ньюкасл юнайтед'], 'Nottingham Forest FC': ['ноттінгем', 'ноттінгем форест'],
  'Sunderland AFC': ['сандерленд'], 'Tottenham Hotspur FC': ['тоттенгем'], 'West Ham United FC': ['вест гем'], 'Wolverhampton Wanderers FC': ['вулвергемптон', 'вулвз'],
  'FC Bayern München': ['баварія', 'баварія мюнхен'], 'Borussia Dortmund': ['боруссія дортмунд', 'боруссія д'], 'Bayer 04 Leverkusen': ['баєр', 'баєр леверкузен'],
  'SV Werder Bremen': ['вердер', 'вердер бремен'], '1. FC Union Berlin': ['уніон берлін', 'уніон'], 'Hamburger SV': ['гамбург'], 'VfB Stuttgart': ['штутгарт'],
  'Borussia Mönchengladbach': ['боруссія менхенгладбах', 'боруссія м'], 'Eintracht Frankfurt': ['айнтрахт'], 'RB Leipzig': ['лейпциг'], 'SC Freiburg': ['фрайбург'],
  'TSG 1899 Hoffenheim': ['гоффенгайм'], 'FC Augsburg': ['аугсбург'], '1. FC Köln': ['кельн'], '1. FSV Mainz 05': ['майнц'], 'FC Schalke 04': ['шальке'],
  'SV 07 Elversberg': ['ельферсберг'], 'SC Paderborn 07': ['падерборн'],
};
const SETANTA_UA = { cut: 'extended', format: /^[^|]+ VS [^|]+ - Огляд матчу\s*$/i, lang: 'uk', commentary: true, minSec: 240, aliases: UK_NAMES };
SHARED.PL.extended.push({ handle: '@SetantaSportsPremierLeague', ...SETANTA_UA }, { handle: '@SetantaSportsFootball', ...SETANTA_UA });
SHARED.BL1.extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_UA });

// Kazakhstan (2026-12-26). The same two Setanta channels' Russian-commentary cuts ("Фулхэм VS Брентфорд - Обзор", 7-9 min,
// Russian original audio, asr:ru, plus an English auto-dub), one upload for KZ only and a twin for AZ/KG/MD/TJ/TM/UZ.
// Premier League ~60 games, Dortmund's and Bayern's Bundesliga games; both play on the site from KZ. Its LaLiga cuts
// refuse embeds there (LaLiga's rights), so LaLiga isn't listed; its live replays ("- Прямая трансляция") stay out.
const RU_NAMES = {
  'AFC Bournemouth': ['борнмут'], 'Arsenal FC': ['арсенал'], 'Aston Villa FC': ['астон вилла'], 'Brentford FC': ['брентфорд'],
  'Brighton & Hove Albion FC': ['брайтон'], 'Chelsea FC': ['челси'], 'Coventry City FC': ['ковентри', 'ковентри сити'],
  'Crystal Palace FC': ['кристал пэлас', 'кристал пелас'], 'Everton FC': ['эвертон'], 'Fulham FC': ['фулхэм', 'фулхем'], 'Hull City AFC': ['халл', 'халл сити'],
  'Ipswich Town FC': ['ипсвич', 'ипсвич таун'], 'Leeds United FC': ['лидс', 'лидс юнайтед'], 'Liverpool FC': ['ливерпуль'], 'Manchester City FC': ['манчестер сити'],
  'Manchester United FC': ['манчестер юнайтед'], 'Newcastle United FC': ['ньюкасл', 'ньюкасл юнайтед'], 'Nottingham Forest FC': ['ноттингем', 'ноттингем форест'],
  'Sunderland AFC': ['сандерленд'], 'Tottenham Hotspur FC': ['тоттенхэм', 'тоттенхем'],
  'FC Bayern München': ['бавария', 'бавария мюнхен'], 'Borussia Dortmund': ['боруссия дортмунд', 'боруссия д', 'дортмунд'], 'Bayer 04 Leverkusen': ['байер', 'байер леверкузен'],
  'SV Werder Bremen': ['вердер', 'вердер бремен'], '1. FC Union Berlin': ['унион берлин', 'унион'], 'Hamburger SV': ['гамбург'], 'VfB Stuttgart': ['штутгарт'],
  'Borussia Mönchengladbach': ['боруссия менхенгладбах', 'боруссия м'], 'Eintracht Frankfurt': ['айнтрахт'], 'RB Leipzig': ['лейпциг'], 'SC Freiburg': ['фрайбург'],
  'TSG 1899 Hoffenheim': ['хоффенхайм'], 'FC Augsburg': ['аугсбург'], '1. FC Köln': ['кельн'], '1. FSV Mainz 05': ['майнц'], 'FC Schalke 04': ['шальке'],
  'SV 07 Elversberg': ['эльферсберг', 'эльверсберг'], 'SC Paderborn 07': ['падерборн', 'падерборн 07'],  // LaLiga, Serie A and Champions League names, read 2026-12-27 from Setanta Football's titles (paired with the fixture
  // that kicked off just before each upload, then checked by eye).
  'Athletic Club': ['атлетик бильбао', 'атлетик'], 'CA Osasuna': ['осасуна'], 'Club Atlético de Madrid': ['атлетико'], 'Deportivo Alavés': ['алавес'],
  'Elche CF': ['эльче'], 'FC Barcelona': ['барселона'], 'Getafe CF': ['хетафе'], 'Levante UD': ['леванте'], 'Málaga CF': ['малага'], 'RC Celta de Vigo': ['сельта'],
  'RC Deportivo La Coruña': ['депортиво', 'депортиво ла-корунья'], 'RCD Espanyol de Barcelona': ['эспаньол'], 'Rayo Vallecano de Madrid': ['райо вальекано', 'райо'],
  'Real Betis Balompié': ['бетис'], 'Real Madrid CF': ['реал мадрид', 'реал'], 'Real Racing Club de Santander': ['расинг'], 'Real Sociedad de Fútbol': ['реал сосьедад'],
  'Sevilla FC': ['севилья'], 'Valencia CF': ['валенсия'], 'Villarreal CF': ['вильярреал'],
  'AC Milan': ['милан'], 'AC Monza': ['монца'], 'ACF Fiorentina': ['фиорентина'], 'AS Roma': ['рома'], 'Atalanta BC': ['аталанта'], 'Bologna FC 1909': ['болонья'],
  'Cagliari Calcio': ['кальяри'], 'Como 1907': ['комо'], 'FC Internazionale Milano': ['интер'], 'Frosinone Calcio': ['фрозиноне'], 'Genoa CFC': ['дженоа'],
  'Juventus FC': ['ювентус'], 'Parma Calcio 1913': ['парма'], 'SS Lazio': ['лацио'], 'SSC Napoli': ['наполи'], 'Torino FC': ['торино'], 'US Lecce': ['лечче'],
  'US Sassuolo Calcio': ['сассуоло'], 'Udinese Calcio': ['удинезе'], 'Venezia FC': ['венеция'],
  'Club Brugge KV': ['брюгге', 'клуб брюгге'], 'FC Porto': ['порту'], 'FK Bodø/Glimt': ['будё/глимт', 'будё-глимт', 'будё'], 'FK Shakhtar Donetsk': ['шахтер', 'шахтёр'],
  'Fenerbahçe SK': ['фенербахче'], 'Feyenoord Rotterdam': ['фейеноорд'], 'Galatasaray SK': ['галатасарай'], 'LASK Linz': ['ласк'], 'Lille OSC': ['лилль'],
  'PAE AEK': ['аек'], 'PSV': ['псв'], 'Paris Saint-Germain FC': ['псж', 'пcж'], 'Racing Club de Lens': ['ланс'], 'SK Slavia Praha': ['славия прага', 'славия'],
  'Sabah FK': ['сабах'], 'Sporting Clube de Portugal': ['спортинг', 'спортинг лиссабон'], 'Viking FK': ['викинг'], 'ŠK Slovan Bratislava': ['слован братислава', 'ск слован братислава', 'слован'],
};
const SETANTA_RU = { cut: 'extended', format: /^[^|]+ VS [^|]+ - Обзор( матча)?\s*$/i, lang: 'ru', commentary: true, minSec: 240, aliases: RU_NAMES };
SHARED.PL.extended.push({ handle: '@SetantaSportsPremierLeague', ...SETANTA_RU }, { handle: '@SetantaSportsFootball', ...SETANTA_RU });
SHARED.BL1.extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_RU });
// Setanta Football's Russian cuts of LaLiga (uploads for KZ, for AZ/KG/TJ/TM/UZ and for MD), Serie A (AZ/MD/UZ) and the Champions
// League (MD), found 2026-12-27 by the gap hunt in the corpus: 8-11 min, same title format. The KZ-only LaLiga uploads refuse
// embeds there (tested 2026-12-26), and so do the AZ/KG/TJ/TM/UZ ones (AZ and UZ, 2026-12-27): only the MD uploads are listed
// (they play there, as do the Serie A cuts in AZ/MD/UZ and the Champions League cuts in MD; logged as @SetantaSportsFootball#LaLiga etc.).
SHARED.PD.extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_RU, when: (u) => u.allow?.length === 1 && u.allow[0] === 'MD' });
SHARED.SA.extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_RU });
SHARED.CL.extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_RU });

// Austria. CANAL+ Sport Austria (@canalplussportaustria, canalplus.at; no badge, but its cuts are Austria-only, like DAZN Fútbol's in Spain):
// "Highlights: FC Barcelona - Manchester City  (6. Spieltag | UCL-Ligaphase)", the same with "UEL-Ligaphase", 3-4.5 min,
// German commentary (German original audio, asr:de), Austria-only, embeddable. Its "Torparade" goal round-ups, interviews
// ("Im Interview:", "Stimmen nach dem Spiel:") and Conference League cuts stay out. ServusTV's cuts (@ServusTVOn_Fußball)
// disable embedding; Sky Sport Austria posts no cuts of these competitions.
const CANAL_AT = (comp) => ({ handle: '@canalplussportaustria', cut: 'short', format: new RegExp(`^Highlights: [^|()]+ \\([^)]*\\b${comp}\\b[^)]*\\)`, 'i'), lang: 'de', commentary: true, aliases: { ...DE_NAMES, 'Sparta Praha': ['sparta'], 'Dinamo Zagreb': ['dinamo'] } });
SHARED.CL.short.push(CANAL_AT('UCL'));
SHARED.EL.short.push(CANAL_AT('UEL'));
// ORF Sport (@orfsport, Austrian public TV; found 2026-12-23 by YouTube search from Austria, GL=AT): "Highlights | Österreich
// vs. Kosovo | Nations League 2026" (also "| UEFA Nations League 2026"), 9-13 min of Austria's Nations League games, German
// commentary (asr:de), Austria-only, embeddable. Its interviews ("Rangnick: …"), vertical goal clips and women's / Conference
// League cuts stay out.
const ORF_UNL = { handle: '@orfsport', cut: 'extended', format: /^Highlights \| [^|]+ vs\.? [^|]+ \| (UEFA )?Nations League\b/i, lang: 'de', commentary: true, minSec: 420 };
SHARED.UNL.extended.push(ORF_UNL);

// Colombia and the rest of Spanish-speaking South America (found 2026-12-23 by YouTube search from Colombia, GL=CO). ESPN Fans
// (@ESPNFans, ESPN South America) and ESPN Centroamérica (@ESPNCentroamérica): 10-15 min "RESUMEN" cuts of the Premier League,
// Serie A, Bundesliga, Ligue 1, Champions League, Europa League and Nations League, Spanish commentary (asr:es), embeddable,
// each allowed in 9-17 Latin American countries (CO AR EC PE VE …, some also MX). Titles mostly name no competition:
// "EL CHELSEA DEL DIBU Y BARCO CAYÓ ANTE EL VILLA | Chelsea 0-2 Aston Villa | RESUMEN | Premier League",
// "SPORTING LISBOA 2-0 LENS | CHAMPIONS LEAGUE | RESUMEN", "LASK 3-6 LIVERPOOL | <storyline> | RESUMEN",
// "AS Roma vs Fiorentina | <storyline> | Resumen Serie A", and since late October ESPN Centroamérica's "RESUMEN: ROMA 0-3
// JUVENTUS | SERIE A | <storyline>"; the game is found by its teams, date and score. Women's games
// ("Paris FC W 2-2 Arsenal W"), NBA, tennis, F1 and #Shorts stay out.
const ESPN_SA = { cut: 'extended', format: /^(?!.*(\bW \d|\bW \||#Shorts|\bNBA\b|\bF[ÓO]RMULA\b|\bMOTOGP\b|\bP[ÁA]DEL\b|\bFEMENIL\b|\bFEMENINA\b|\bAMISTOSO\b)).*(^RESUMEN:|\|\s*RESUMEN!?\s*((Serie A|Premier League|Bundesliga|Ligue 1|Champions League)\s*)?(\||$))/i, lang: 'es', commentary: true, minSec: 420,
  // the storyline segment ("… EN PUESTOS DE CHAMPIONS LEAGUE", "… EN LA LIGA A") doesn't name the game's competition,
  // even when it carries the score ("JUVENTUS consigue empatar 1-1 con CAGLIARI Y SIGUE EN PUESTOS DE CHAMPIONS LEAGUE")
  hintText: (t) => t.split('|').filter((seg) => { const n = seg.trim().split(/\s+/).length; return n <= 4 || (n <= 8 && /\d+\s*-\s*\d+/.test(seg)); }).join('|') };
for (const code of ['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL', 'EL', 'UNL']) SHARED[code].extended.push({ handle: '@ESPNFans', ...ESPN_SA }, { handle: '@ESPNCentroamérica', ...ESPN_SA });

// Czechia (and Slovakia, where Nova Sport and CANAL+ CZ&SK also play). Nova Sport (@NovaSportofficial, TV Nova's sports
// channel): "UCL: Arsenal FC - Real Madrid | sestřih zápasu" (also "sestřih utkání"), 5 min until October, 8 min since, and
// "UEL: …" 2-3 min of the Czech clubs' games (the first matchday's titles in September have no "UCL:"/"UEL:" prefix); Czech commentary (asr:cs); CZ+SK (Czech clubs' games CZ only). Its UECL
// cuts, studio shows ("VE SKLUZU") and #NovaSport clips stay out. CANAL+ Sport CZ&SK (@canalplussportczsk): "HIGHLIGHTS:
// Chelsea vs Aston Villa | VAR v hlavní roli! …", Premier League, 4-12 min, Czech or Slovak commentary (asr:cs, some
// asr:sk), CZ+SK; the title names no competition (its tennis "HIGHLIGHTS: Bejlek vs Sabalenka" pair with no game). ČT sport
// (@CTsportCZ, Czech public TV, verified): "SESTŘIH: Česko – Anglie | Liga národů", 3-12 min of the Nations League games it
// shows, Czech commentary, CZ only ("Liga mistryň" is the women's Champions League; its other sports stay out).
// 7 min and longer count as extended.
const CZ_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const CS_NAMES = {
  'FC Bayern München': ['bayern mnichov', 'mnichov'], 'RB Leipzig': ['rb lipsko', 'lipsko'], 'SSC Napoli': ['neapol', 'ssc neapol'], 'AS Roma': ['as rim', 'rim'],
  'PAE AEK': ['aek ateny'], 'Club Brugge KV': ['bruggy', 'club bruggy'], 'FC Internazionale Milano': ['inter milan'], 'FK Shakhtar Donetsk': ['sachtar doneck', 'sachtar'],
  'Sparta Praha': ['sparta prague'],
};
const NOVA = (comp, cut) => ({ handle: '@NovaSportofficial', cut, format: new RegExp(`^(${comp}: )?[^|:]+ \\| sestřih (zápasu|utkání)\\s*$`, 'i'), lang: 'cs', commentary: true, aliases: CS_NAMES, ...CZ_SPLIT(cut) });
const CANAL_CZ = (cut) => ({ handle: '@canalplussportczsk', cut, format: /^HIGHLIGHTS: [^|]+ (vs\.?|–|-) [^|]+\|/i, lang: 'cs', commentary: true, ...CZ_SPLIT(cut) });
const CT_UNL = (cut) => ({ handle: '@CTsportCZ', cut, format: /^SESTŘIH( (a|&) OHLASY)?: [^|]+ \| Liga národů\s*$/i, lang: 'cs', commentary: true, ...CZ_SPLIT(cut) });
SHARED.CL.extended.push(NOVA('UCL', 'extended')); SHARED.CL.short.push(NOVA('UCL', 'short'));
SHARED.EL.extended.push(NOVA('UEL', 'extended')); SHARED.EL.short.push(NOVA('UEL', 'short'));
SHARED.PL.extended.push(CANAL_CZ('extended')); SHARED.PL.short.push(CANAL_CZ('short'));
SHARED.UNL.extended.push(CT_UNL('extended')); SHARED.UNL.short.push(CT_UNL('short'));
// Slovakia. Voyo SK (@Voyo_SK, Markíza's streaming service): "FC Barcelona 2:1 Manchester City | zostrih zápasu | Liga majstrov
// UEFA 26/27 | Voyo", 7-10 min, SK-only, Slavic commentary (YouTube's speech track reads it as Czech, asr:cs, so tagged 'cs');
// its Niké liga cuts, trailers ("… v stredu 19. 8. o 20:15 na Voyo") and Nations League promos stay out.
const VOYO_SK = (cut) => ({ handle: '@Voyo_SK', cut, format: /^[^|]+ \| zostrih zápasu \| Liga majstrov UEFA\b/i, lang: 'cs', commentary: true, aliases: { ...CS_NAMES, 'FC Internazionale Milano': ['inter milano', 'inter milan'] }, ...CZ_SPLIT(cut) });
SHARED.CL.extended.push(VOYO_SK('extended')); SHARED.CL.short.push(VOYO_SK('short'));
// ITV Sport (found 2026-12-27 by gap-scan): one or two Ligue 1 games a week for the UK ("HIGHLIGHTS - Hakimi Hat-trick! | Le Havre v
// PSG | Ligue 1 x ITV Sport", 3-6 min, GB/GG/IM/JE), English commentary like its Nations League cuts.
SHARED.FL1.short.push({ handle: '@ITVSport', cut: 'short', format: /^HIGHLIGHTS - .*\| Ligue 1 x ITV Sport\s*$/i, lang: 'en', commentary: true });
// Former Yugoslavia (BA HR ME MK RS SI), found 2026-12-27 by the gap hunt from Serbia (YouTube search, then one batched read):
// Arena Sport TV (@TVArenaSport): every competition, "Union Berlin - Hoffenheim 1:5 | BUNDESLIGA (14. kolo) | 20. decembar 2026.",
// 5-11 min; Sport Klub Hrvatska (@sportklubhrvatska3019) and Sport Klub (@sportklub, Serbia): "VfB Stuttgart vs. Borussia
// Monchengladbach - Game Highlights", "Turska vs Belgija 1:2 - Sažetak // LIGA NACIJA - 5. kolo // SPORT KLUB", "… // Pregled
// Utakmice // …", 3 or 8 min. All embeddable in those six countries only. Commentary heard 2026-12-28 from Serbia (no speech
// tracks: YouTube has no Serbian/Croatian captions; share of the speech band's envelope power at 3-7 Hz, syllable rate, over 30 s):
// Sport Klub 0.35-0.44 on 3 of 4 cuts (Serbian/Croatian commentary), Arena Sport 0.08-0.09 on 3 of 3 Premier League cuts (crowd
// only, the world feed), against 0.45 for a SuperSport commentary cut, 0.24 for a talk show and 0.07 for a Real Madrid club cut. Their basketball (NBA, EuroLeague: same "Game Highlights" words), goals-only ("Golovi") and best-moments ("Najbolji
// momenti") clips stay out. 7 min and longer count as extended. Country names in Serbian and Croatian through SRHR_NAMES.
const SRHR_NAMES = {
  Albania: ['albanija'], Andorra: ['andora'], Armenia: ['armenija', 'jermenija'], Austria: ['austrija'], Azerbaijan: ['azerbejdzan'], Belarus: ['bjelorusija', 'belorusija'],
  Belgium: ['belgija'], 'Bosnia & Herzegovina': ['bosna i hercegovina', 'bih'], Bulgaria: ['bugarska'], Croatia: ['hrvatska'], Cyprus: ['kipar'], 'Czech Republic': ['ceska'],
  Denmark: ['danska'], England: ['engleska'], Estonia: ['estonija'], 'Faroe Islands': ['farska ostrva', 'farski otoci', 'farski otoci'], Finland: ['finska'], France: ['francuska'],
  Georgia: ['gruzija'], Germany: ['njemacka', 'nemacka'], Greece: ['grcka'], Hungary: ['madarska'], Iceland: ['island'], Israel: ['izrael'], Italy: ['italija'],
  Kazakhstan: ['kazahstan'], 'Kosovo National Team': ['kosovo'], Latvia: ['latvija', 'letonija'], Liechtenstein: ['lihtenstajn'], Lithuania: ['litva', 'litvanija'],
  Luxembourg: ['luksemburg'], Moldova: ['moldavija'], Montenegro: ['crna gora'], Netherlands: ['nizozemska', 'holandija'], 'North Macedonia': ['sjeverna makedonija', 'severna makedonija', 'makedonija', 'macedonia'],
  'Northern Ireland': ['sjeverna irska', 'severna irska'], Norway: ['norveska'], Poland: ['poljska'], 'Republic of Ireland': ['irska'], Romania: ['rumunjska', 'rumunija'],
  Scotland: ['skotska'], Serbia: ['srbija'], Slovakia: ['slovacka'], Slovenia: ['slovenija'], Spain: ['spanjolska', 'spanija'], Sweden: ['svedska'],
  Switzerland: ['svicarska', 'svajcarska'], Turkey: ['turska'], Ukraine: ['ukrajina'], Wales: ['vels'],
};
const YU_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const ARENA = (comp, cut) => ({ handle: '@TVArenaSport', cut, format: new RegExp(`^[^|]+ \\d+:\\d+ \\| ${comp} \\(\\d+\\. ?kolo\\)`, 'i'), lang: null, commentary: false, aliases: SRHR_NAMES, ...YU_SPLIT(cut) });
const SPORTKLUB_FORMAT = /^(?!.*\b(Basket\w*|Beko|NBA|EUROL\w*|EVROL\w*|Euroleauge|KO[ŠS]ARK\w*|Golovi|GOLOVI|Najbolji|U\d\d|[ŽZ]ENE)\b)(?=.*\d+:\d+|.*\bvs\.? |.* - Game High|.*\b(Sa[žz]etak|Pregled) Utakmice\b)(?=.*\b(Game High\w*|Match High\w*|Sa[žz]etak|Pregled Utakmice)\b)/i;
// Their titles name the competition in Serbian/Croatian, which detectComps doesn't read: a title tagged with another competition
// stays out of each list ("Feyenoord vs. Inter Milan 0:3 // LIGA ŠAMPIONA" would otherwise pair with Milan-Inter in Serie A).
const YU_TAGS = { PL: 'PREMIER LEAGUE|PREMIJER', PD: 'LA ?LIGA|PRIMERA', SA: 'SERIE A', BL1: 'BUNDESLIGA', FL1: 'LIGUE 1', CL: 'LIGA [ŠS]AMPIONA|LIGA PRVAKA|CHAMPIONS LEAGUE', EL: 'LIGA EVROPE|LIGA EUROPE|EUROPA LEAGUE', UNL: 'LIGA NACIJA|NATIONS LEAGUE' };
const notOtherComp = (code) => new RegExp(`\\b(${Object.entries(YU_TAGS).filter(([c]) => c !== code).map(([, t]) => t).join('|')})\\b`, 'i');
const SPORTKLUB = (handle, lang, cut, code) => ({ handle, cut, format: SPORTKLUB_FORMAT, lang, commentary: true, aliases: SRHR_NAMES, ...YU_SPLIT(cut),
  ...(cut === 'extended' ? { when: (u) => !notOtherComp(code).test(u.title) } : { when: (u) => u.durationSec < 420 && !notOtherComp(code).test(u.title) }) });
for (const [code, comp] of [['PL', 'PREMIER LEAGUE'], ['PD', 'PRIMERA LA LIGA'], ['SA', 'SERIE A'], ['BL1', 'BUNDESLIGA'], ['FL1', 'LIGUE 1'], ['CL', 'UEFA CHAMPIONS LEAGUE'], ['EL', 'UEFA Europa League']]) {
  for (const cut of ['extended', 'short']) SHARED[code][cut].push(ARENA(comp, cut));
}
for (const code of ['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL', 'EL', 'UNL']) {
  for (const cut of ['extended', 'short']) SHARED[code][cut].push(SPORTKLUB('@sportklubhrvatska3019', 'hr', cut, code), SPORTKLUB('@sportklub', 'sr', cut, code));
}
// Greece, found 2026-12-27 from Greece. Magenta Sport GR (@magentasportgr, verified; MagentaTV, until autumn COSMOTE TV,
// Greece's LaLiga, Serie A, Champions League and Europa League rights holder): "Αθλέτικ Μπιλμπάο - Μπέτις 2 - 1 | Highlights -
// LaLiga EA SPORTS 2026/27 - 21/12/2026 | MagentaTV" (also "- Serie A 2026/27 -", "- UEFA Champions League 26/27 -",
// "- UEFA Europa League 2026/27 -"), 2-9 min, embeddable, GR-only, Greek commentary. Its basketball ("Basketball Champions
// League"), tennis and women's cuts, press conferences and draw shows stay out. Novasports (@novasports, verified): Premier
// League "Φούλαμ – Μπράιτον: 0-4 (MD17, 26/12/2026)" and Nations League "Ιταλία – Τουρκία: 3-1 (MD 4 Nations League, …)",
// 2-17 min, GR-only, about half not embeddable; titles name no competition (its Super League, Eredivisie and basketball
// cuts pair with no fixture of these competitions). Greek names through EL_NAMES; speech tracks asr:el (checked 2026-12-27). 7 min and longer count as extended.
const GR_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const MAGENTA = (comp, cut) => ({ handle: '@magentasportgr', cut, format: new RegExp(`^(?!.*Γυναικ)[^|]+ \\d+ ?- ?\\d+ \\| Highlights - ${comp} `, 'i'), lang: 'el', commentary: true, aliases: EL_NAMES, ...GR_SPLIT(cut) });
const NOVASPORTS = (cut) => ({ handle: '@novasports', cut, format: /^(?!.*Γυναικ)[^|:()]+ ?[-–] ?[^|:()]+:? \d+ ?- ?\d+\s*\(MD ?\d+\b[^)]*\)\s*$/i, lang: 'el', commentary: true, aliases: EL_NAMES, ...GR_SPLIT(cut) });
for (const [code, comp] of [['PD', 'LaLiga'], ['SA', 'Serie A'], ['CL', 'UEFA Champions League'], ['EL', 'UEFA Europa League']]) {
  SHARED[code].extended.push(MAGENTA(comp, 'extended')); SHARED[code].short.push(MAGENTA(comp, 'short'));
}
for (const code of ['PL', 'UNL']) { SHARED[code].extended.push(NOVASPORTS('extended')); SHARED[code].short.push(NOVASPORTS('short')); }

// Bulgaria, found 2026-12-27 (read with --handles that night). Gong.bg (@Gong_bg, the news site of Bulgaria's Diema/MAX Sport
// broadcaster): Premier League, Bundesliga and Nations League "репортаж" cuts, "Манчестър Юнайтед - Нотингам Форест 2:0 /репортаж,
// 17.кръг/", "България - Исландия 0:5 /репортаж, Лига на нациите/", 2-12 min, embeddable, mostly BG-only, Bulgarian commentary (asr:bg 4/4, 2026-12-28).
// Its Bulgarian league cuts ("Левски - ЦСКА", their 20-min "разширен репортаж" ones not embeddable) pair with no fixture here.
// 7 min and longer count as extended. Bulgarian names through BG_NAMES (normalize() spells Cyrillic in Latin letters).
const BG_NAMES = {
  'AFC Bournemouth': ['борнмут'], 'Arsenal FC': ['арсенал'], 'Aston Villa FC': ['астън вила'], 'Brentford FC': ['брентфорд'], 'Brighton & Hove Albion FC': ['брайтън'],
  'Chelsea FC': ['челси'], 'Coventry City FC': ['ковънтри', 'ковънтри сити'], 'Crystal Palace FC': ['кристъл палас'], 'Everton FC': ['евертън'], 'Fulham FC': ['фулъм'],
  'Hull City AFC': ['хъл', 'хъл сити'], 'Ipswich Town FC': ['ипсуич', 'ипсуич таун'], 'Leeds United FC': ['лийдс', 'лийдс юнайтед'], 'Liverpool FC': ['ливърпул'],
  'Manchester City FC': ['манчестър сити'], 'Manchester United FC': ['манчестър юнайтед'], 'Newcastle United FC': ['нюкасъл', 'нюкасъл юнайтед'],
  'Nottingham Forest FC': ['нотингам форест', 'нотингам'], 'Sunderland AFC': ['съндърланд'], 'Tottenham Hotspur FC': ['тотнъм'],
  'FC Bayern München': ['байерн', 'байерн мюнхен'], 'Borussia Dortmund': ['борусия дортмунд', 'дортмунд'], 'Bayer 04 Leverkusen': ['байер леверкузен', 'леверкузен'],
  'SV Werder Bremen': ['вердер бремен', 'вердер'], '1. FC Union Berlin': ['унион берлин', 'унион'], 'Hamburger SV': ['хамбургер', 'хамбург'], 'VfB Stuttgart': ['щутгарт'],
  'Borussia Mönchengladbach': ['борусия мьонхенгладбах', 'мьонхенгладбах', 'гладбах'], 'Eintracht Frankfurt': ['айнтрахт франкфурт', 'айнтрахт'], 'RB Leipzig': ['лайпциг', 'рб лайпциг'],
  'SC Freiburg': ['фрайбург'], 'TSG 1899 Hoffenheim': ['хофенхайм'], 'FC Augsburg': ['аугсбург'], '1. FC Köln': ['кьолн'], '1. FSV Mainz 05': ['майнц'],
  'FC Schalke 04': ['шалке', 'шалке 04'], 'SV 07 Elversberg': ['елверсберг'], 'SC Paderborn 07': ['падерборн'],
  Albania: ['албания'], Andorra: ['андора'], Armenia: ['армения'], Austria: ['австрия'], Azerbaijan: ['азербайджан'], Belarus: ['беларус'], Belgium: ['белгия'],
  'Bosnia-Herzegovina': ['босна и херцеговина', 'босна'], Bulgaria: ['българия'], Croatia: ['хърватия'], Cyprus: ['кипър'], Czechia: ['чехия'], Denmark: ['дания'],
  England: ['англия'], Estonia: ['естония'], 'Faroe Islands': ['фарьорски острови', 'фарьорските острови'], Finland: ['финландия'], France: ['франция'], Georgia: ['грузия'],
  Germany: ['германия'], Gibraltar: ['гибралтар'], Greece: ['гърция'], Hungary: ['унгария'], Iceland: ['исландия'], Israel: ['израел'], Italy: ['италия'], Kazakhstan: ['казахстан'],
  Kosovo: ['косово'], Latvia: ['латвия'], Liechtenstein: ['лихтенщайн'], Lithuania: ['литва'], Luxembourg: ['люксембург'], Malta: ['малта'], Moldova: ['молдова'],
  Montenegro: ['черна гора'], Netherlands: ['нидерландия', 'холандия'], 'North Macedonia': ['северна македония', 'македония'], 'Northern Ireland': ['северна ирландия'],
  Norway: ['норвегия'], Poland: ['полша'], Portugal: ['португалия'], 'Republic of Ireland': ['ирландия'], Romania: ['румъния'], 'San Marino': ['сан марино'],
  Scotland: ['шотландия'], Serbia: ['сърбия'], Slovakia: ['словакия'], Slovenia: ['словения'], Spain: ['испания'], Sweden: ['швеция'], Switzerland: ['швейцария'],
  Turkey: ['турция'], Ukraine: ['украйна'], Wales: ['уелс'],
};
const BG_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const GONG = (cut) => ({ handle: '@Gong_bg', cut, format: /^[^/]+ \d+:\d+ \/репортаж(, ?(\d+\.? ?кръг|Лига на нациите))?\/\s*$/i, lang: 'bg', commentary: true, aliases: BG_NAMES, ...BG_SPLIT(cut) });
for (const code of ['PL', 'BL1', 'UNL']) for (const cut of ['extended', 'short']) SHARED[code][cut].push(GONG(cut));

// Kazakhstan, found 2026-12-27 (read with --handles that night). QAZSPORT TV (@QAZSPORTTV, the state sports channel):
// Nations League cuts "Грузия – Украина І УЕФА Ұлттар Лигасы | B лигасы | Шолу | Обзор", 5-12 min, embeddable, KZ-only,
// commentary YouTube's speech track reads as Russian (asr:ru 4/4, 2026-12-28), so tagged 'ru'. Its youth ("U21"), women's ("Әйелдер"), futsal and Kazakh league cuts stay
// out. Titles carry no score. Country names as it writes them (mostly the Russian forms, some Kazakh) through KK_NAMES.
const KK_NAMES = {
  Albania: ['албания'], Andorra: ['андорра'], Armenia: ['армения'], Austria: ['австрия'], Azerbaijan: ['азербайджан', 'әзірбайжан'], Belarus: ['беларусь'], Belgium: ['бельгия'],
  'Bosnia-Herzegovina': ['босния и герцеговина', 'босния'], Bulgaria: ['болгария'], Croatia: ['хорватия'], Cyprus: ['кипр'], Czechia: ['чехия'], Denmark: ['дания'],
  England: ['англия'], Estonia: ['эстония'], 'Faroe Islands': ['фарер аралдары', 'фарерские острова', 'фареры'], Finland: ['финляндия'], France: ['франция'], Georgia: ['грузия'],
  Germany: ['германия'], Gibraltar: ['гибралтар'], Greece: ['греция'], Hungary: ['венгрия'], Iceland: ['исландия'], Israel: ['израиль'], Italy: ['италия'],
  Kazakhstan: ['қазақстан', 'казахстан'], Kosovo: ['косово'], Latvia: ['латвия'], Liechtenstein: ['лихтенштейн'], Lithuania: ['литва'], Luxembourg: ['люксембург'],
  Malta: ['мальта'], Moldova: ['молдова'], Montenegro: ['черногория'], Netherlands: ['нидерланды'], 'North Macedonia': ['солтүстік македония', 'северная македония'],
  'Northern Ireland': ['солтүстік ирландия', 'северная ирландия'], Norway: ['норвегия'], Poland: ['польша'], Portugal: ['португалия'], 'Republic of Ireland': ['ирландия'],
  Romania: ['румыния'], 'San Marino': ['сан-марино', 'сан марино'], Scotland: ['шотландия'], Serbia: ['сербия'], Slovakia: ['словакия'], Slovenia: ['словения'], Spain: ['испания'],
  Sweden: ['швеция'], Switzerland: ['швейцария'], Turkey: ['түркия', 'турция'], Ukraine: ['украина'], Wales: ['уэльс'],
};
const KZ_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const QAZSPORT_UNL = (cut) => ({ handle: '@QAZSPORTTV', cut, format: /^(?!.*(U\d\d|Әйелдер|Футзал))[^|]+?\s[І|]\s*УЕФА Ұлттар Лигасы .*Шолу/i, lang: 'ru', commentary: true, aliases: KK_NAMES, ...KZ_SPLIT(cut) });
SHARED.UNL.extended.push(QAZSPORT_UNL('extended')); SHARED.UNL.short.push(QAZSPORT_UNL('short'));

// Hungary, found 2026-12-28 from Hungary (YouTube search, then one batched read). M4 Sport (@M4Sport-Hivatalos, verified, the
// public broadcaster MTVA): Hungary's Nations League games and Ferencváros' Europa League games, "Nemzetek Ligája:
// Magyarország–Georgia 1–0 | összefoglaló", "Európa-liga: AC Milan–Ferencváros 0–2 | hosszú összefoglaló" (also "rövid" 2-4 min,
// plain 7-9 min, "hosszú" or "26 perces" 8-26 min), HU-only, some not embeddable, Hungarian commentary. Its previews
// ("Nemzetek Ligája-előzetes") and goal clips stay out. 7 min and longer count as extended.
const HU_NAMES = { Hungary: ['magyarorszag'], Ukraine: ['ukrajna'], 'Northern Ireland': ['eszak irorszag'], Georgia: ['grúzia', 'georgia'], 'Ferencvárosi TC': ['ferencvarosi tc', 'ferencvaros'] };
const HU_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const M4 = (comp, cut) => ({ handle: '@M4Sport-Hivatalos', cut, format: new RegExp(`^${comp}: [^|]+ \\d+ ?[–-] ?\\d+ \\| ((rövid|hosszú|\\d+ perces) )?összefoglaló\\s*$`, 'i'), lang: 'hu', commentary: true, aliases: HU_NAMES, ...HU_SPLIT(cut) });
for (const [code, comp] of [['UNL', 'Nemzetek Ligája'], ['EL', 'Európa-liga']]) for (const cut of ['extended', 'short']) SHARED[code][cut].push(M4(comp, cut));
// Uzbekistan, found 2026-12-28 from Uzbekistan. Qsport Uzbekistan (@QsportUzbekistan, the region's UEFA club competitions rights
// holder; no badge, 0.1-1.3M views a cut): every Champions League game and the bigger Europa League ones, "Арсенал — Реал Мадрид.
// Обзор матча Лиги чемпионов. 10.12.2026", "Ренн — Динамо Загреб. Хайлайты матча Лиги Европы. 10.12.2026", 10-15 min, UZ-only,
// Russian commentary. Its retro cuts ("QSPORT РЕТРО"), Conference League, Portuguese league and women's cuts stay out.
// Europa League clubs as Qsport writes them (keyed by the fixture feed's names).
const RU_EL_NAMES = {
  'AC Milan': ['милан'], Sunderland: ['сандерленд'], Bournemouth: ['борнмут'], Marseille: ['марсель'], 'Levski Sofia': ['левски'], 'RB Salzburg': ['зальцбург', 'рб зальцбург'],
  'Dinamo Zagreb': ['динамо загреб'], 'Bayer Leverkusen': ['байер', 'байер леверкузен'], 'Rennes FC': ['ренн'], 'Ferencvárosi TC': ['ференцварош'], Plzen: ['виктория пльзень', 'пльзень'],
  'Sparta Praha': ['спарта', 'спарта прага'], 'Ararat-Armenia': ['арарат', 'арарат-армения'], Juventus: ['ювентус'], Lyon: ['лион'], Benfica: ['бенфика'], Besiktas: ['бешикташ'],
  'Celta de Vigo': ['сельта'], 'Real Sociedad': ['реал сосьедад'], 'Crystal Palace': ['кристал пэлас'], 'Hapoel Beer Sheva': ['хапоэль беэр-шева', 'хапоэль'], 'Olympiakos Piraeus': ['олимпиакос'],
  'AZ Alkmaar': ['аз алкмаар', 'аз'], Anderlecht: ['андерлехт'], Celtic: ['селтик'], '1899 Hoffenheim': ['хоффенхайм'], 'Sturm Graz': ['штурм'], 'Union Saint-Gilloise': ['юнион сен-жилуаз', 'юнион'],
  'Lech Poznan': ['лех'], Jagiellonia: ['ягеллония'], 'NEC Nijmegen': ['неймеген', 'нек'], 'Omonia Nicosia': ['омония'], 'OFI Crete': ['офи'], Celje: ['целе'], Lillestrøm: ['лиллестрём'], Torreense: ['торреенсе'],
};
const QSPORT = (handle, comp) => ({ handle, cut: 'extended', format: new RegExp(`^(?!.*РЕТРО)[^.|]+ — [^.|]+\\. (Обзор|Хайлайты) матча Лиги ${comp}`, 'i'), lang: 'ru', commentary: true, minSec: 300, aliases: { ...RU_NAMES, ...RU_EL_NAMES } });
SHARED.CL.extended.push(QSPORT('@QsportUzbekistan', 'чемпионов')); SHARED.EL.extended.push(QSPORT('@QsportUzbekistan', 'Европы'));
// Its Kyrgyzstan and Kazakhstan channels (found 2026-12-28 from Kyrgyzstan): Qsport KG (@qsport-kg, KG-only) and Qsport TV
// (@qsport-tv, KZ, the Champions and Europa League ones KZ+TJ): Serie A, Champions League and Europa League cuts titled in Kyrgyz
// or Kazakh, "Брюгге — Астон Вилла. Чемпиондор лигасынын матчына обзор. 08.09.2026", "Интер — Монца. А Сериясы матчының шолуы.
// 1-тур. 22.08.2026", 8-15 min. Speech tracks read 2026-12-28 from KG and KZ: mostly Russian (asr:ru; an Uzbek or English one here and there), as on the Uzbek channel (asr:ru 3/4). Women's
// ("Женской", "әйелдер"), Portuguese league and Conference League cuts stay out.
const QSPORT_CA = (handle, comp) => ({ handle, cut: 'extended', format: new RegExp(`^(?!.*(РЕТРО|Женск|әйелдер|аялдар))[^.|]+ [—–-] [^.|]+\\. (${comp})`, 'i'), lang: 'ru', commentary: true, minSec: 300, aliases: { ...RU_NAMES, ...RU_EL_NAMES } });
for (const h of ['@qsport-kg', '@qsport-tv']) {
  SHARED.SA.extended.push(QSPORT_CA(h, 'А Сериясы'));
  SHARED.CL.extended.push(QSPORT_CA(h, 'Чемпиондор лига|Чемпиондар лига'));
  SHARED.EL.extended.push(QSPORT_CA(h, 'Европа лига|Еуропа лига'));
}
// Azerbaijan, found 2026-12-28 from Azerbaijan. CBC Sport (@CBCSport, verified) and İctimai TV (@ictimaitvofficial, verified, the
// public broadcaster): Champions League, Europa League and Nations League cuts, "Mançester Yunayted - Roma | UEFA Çempionlar Liqası |
// İCMAL", "UEFA Çempionlar Liqası | Arsenal - Real Madrid | İCMAL", 10-13 min, AZ-only, Azerbaijani commentary; CBC's Nations League
// cuts marked "ŞƏRHSİZ İCMAL" ("summary without commentary") carry none (speech tracks read 2026-12-28 from Azerbaijan: asr:az, or asr:tr, on the others; none on those). Its Azerbaijani league cuts pair with no fixture here.
const AZ_NAMES = {
  'Manchester United FC': ['mancester yunayted'], 'Manchester City FC': ['mancester siti'], 'Liverpool FC': ['liverpul'], 'Juventus FC': ['yuventus'], 'FC Barcelona': ['barselona'],
  'Paris Saint-Germain FC': ['psj'], 'FC Bayern München': ['bayern munhen', 'bavariya'], 'Borussia Dortmund': ['borussiya dortmund'], 'RB Leipzig': ['leypsiq'],
  'Galatasaray SK': ['qalatasaray'], 'Fenerbahçe SK': ['fenerbagca'], 'FK Bodø/Glimt': ['budo qlimt', 'bude qlimt'], 'Viking FK': ['vikinq'], 'Celtic FC': ['seltik'], Celtic: ['seltik'],
  'Olympique de Marseille': ['marsel'], Marseille: ['marsel'], 'Crystal Palace': ['kristal pelas'], 'TSG 1899 Hoffenheim': ['hoffenhaym'], '1899 Hoffenheim': ['hoffenhaym'],
  'Real Betis Balompié': ['real betis'], 'Sporting Clube de Portugal': ['sportinq'], 'Villarreal CF': ['vilyarreal'], 'Club Atlético de Madrid': ['atletiko madrid', 'atletiko'],
  'Hapoel Beer Sheva': ['hapoel ber seva'], 'SSC Napoli': ['napoli'], 'FC Internazionale Milano': ['inter'], 'PAE AEK': ['aek'], 'Club Brugge KV': ['brugge'], 'FC Porto': ['porto'],
  'SK Slavia Praha': ['slaviya'], 'FK Shakhtar Donetsk': ['saxtyor'], 'Lille OSC': ['lill'], 'AS Monaco FC': ['monako'], 'SL Benfica': ['benfika'], 'PSV': ['psv'],
  Bournemouth: ['bornmut'], 'AFC Bournemouth': ['bornmut'], 'Fenerbahçe SK': ['fenerbagca'], 'Como 1907': ['komo'], 'RB Salzburg': ['zalsburq'], 'Levski Sofia': ['levski sofiya', 'levski'], 'Ferencvárosi TC': ['ferentsvaros'], 'AC Milan': ['milan'],
  Kazakhstan: ['qazaxistan'], Belarus: ['belarusiya', 'belarus'], Albania: ['albaniya'], 'Faroe Islands': ['farer adalari'], Austria: ['avstriya'], Montenegro: ['monteneqro'], Latvia: ['latviya'],
  Cyprus: ['kipr'], Israel: ['israil'], Finland: ['finlandiya'], Moldova: ['moldova'], Kosovo: ['kosovo'], Scotland: ['sotlandiya'], Wales: ['uels'], Poland: ['polsa'], Greece: ['yunanistan'],
  Serbia: ['serbiya'], Switzerland: ['isvecre'], Georgia: ['gurcustan'], Hungary: ['macaristan'], Iceland: ['islandiya'], Ireland: ['irlandiya'], 'Republic of Ireland': ['irlandiya'],
  'Northern Ireland': ['simali irlandiya'], Czechia: ['cexiya'], Slovakia: ['slovakiya'], Slovenia: ['sloveniya'], Romania: ['rumuniya'], Bulgaria: ['bolqariya'], Lithuania: ['litva'],
  Estonia: ['estoniya'], 'North Macedonia': ['simali makedoniya'], 'Bosnia-Herzegovina': ['bosniya ve herseqovina'], Armenia: ['ermenistan'], Luxembourg: ['luksemburq'],
  Norway: ['norvec'], Denmark: ['danimarka'], Turkey: ['turkiye'], France: ['fransa'], Italy: ['italiya'], Belgium: ['belcika'], Portugal: ['portuqaliya'], Croatia: ['xorvatiya'],
  England: ['ingiltere', 'ingiltərə'], Spain: ['ispaniya'], Germany: ['almaniya'], Netherlands: ['niderland'], Sweden: ['isvec'], Azerbaijan: ['azerbaycan'], Ukraine: ['ukrayna'],
};
const AZ_TAG = { CL: 'Çempionlar', EL: 'Avropa', UNL: 'Millətlər' };
const CBC = (code, silent) => ({ handle: '@CBCSport', cut: 'extended', format: new RegExp(`^[^|]+ \\| UEFA ${AZ_TAG[code]} Liqası[^|]*\\| ${silent ? 'ŞƏRHSİZ ' : ''}İCMAL\\s*$`, 'i'), lang: silent ? null : 'az', commentary: !silent, minSec: 300, aliases: AZ_NAMES });
const ICTIMAI = (code) => ({ handle: '@ictimaitvofficial', cut: 'extended', format: new RegExp(`^UEFA ${AZ_TAG[code]} Liqası \\|[^|]*\\|? ?[^|]+ \\| İCMAL\\s*$`, 'i'), lang: 'az', commentary: true, minSec: 300, aliases: AZ_NAMES });
for (const code of ['CL', 'EL', 'UNL']) SHARED[code].extended.push(CBC(code, false), ICTIMAI(code), CBC(code, true));


// Georgia, found 2026-12-27 (searched from Georgia), read 2026-12-28. Setanta Sports' Georgian-commentary twins on the same two
// channels: "კრისტალ პალასი VS არსენალი - მიმოხილვა" ("review"), 5-12 min, GE-only, ~150 Premier League cuts on
// @SetantaSportsPremierLeague and ~260 LaLiga, Serie A, Bundesliga, Ligue 1 and Champions League cuts on @SetantaSportsFootball.
// Its cup, friendly and Georgian club (Iberia 1999) cuts pair with no fixture here. Georgian names through KA_NAMES, read
// 2026-12-28 by pairing each title with the fixture that kicked off before it whose names spell closest (checked by eye; Ligue 1
// and a few others added by hand). normalize() spells Georgian letters in Latin ones.
const KA_NAMES = {
  '1. FC Köln': ['კიოლნი'], '1. FC Union Berlin': ['უნიონ ბერლინი', 'უნიონი'], '1. FSV Mainz 05': ['მაინცი'], 'AC Milan': ['მილანი'],
  'AC Monza': ['მონცა'], 'ACF Fiorentina': ['ფიორენტინა'], 'AFC Bournemouth': ['ბორნმუთი'], 'AJ Auxerre': ['ოსერი'], 'AS Monaco FC': ['მონაკო'],
  'AS Roma': ['რომა'], 'Angers SCO': ['ანჟე'], 'Arsenal FC': ['არსენალი'], 'Aston Villa FC': ['ასტონ ვილა'], 'Atalanta BC': ['ატალანტა'],
  'Athletic Club': ['ატლეტიკ ბილბაო'], 'Bayer 04 Leverkusen': ['ლევერკუზენი'], 'Bologna FC 1909': ['ბოლონია'], 'Borussia Dortmund': ['დორტმუნდი'],
  'Borussia Mönchengladbach': ['მიონხენგლადბახი', 'გლადბახი'], 'Brentford FC': ['ბრენტფორდი'], 'Brighton & Hove Albion FC': ['ბრაიტონი'],
  'CA Osasuna': ['ოსასუნა'], 'Cagliari Calcio': ['კალიარი'], 'Chelsea FC': ['ჩელსი'], 'Club Atlético de Madrid': ['ატლეტიკო', 'ატლეტიკო მადრიდი'],
  'Club Brugge KV': ['ბრიუგე'], 'Como 1907': ['კომო'], 'Coventry City FC': ['ქოვენთრი'], 'Crystal Palace FC': ['კრისტალ პალასი'],
  'Deportivo Alavés': ['ალავესი'], 'ES Troyes AC': ['ტრუა'], 'Eintracht Frankfurt': ['აინტრახტი'], 'Elche CF': ['ელჩე'], 'Everton FC': ['ევერტონი'],
  'FC Augsburg': ['აუგსბურგი'], 'FC Barcelona': ['ბარსელონა'], 'FC Bayern München': ['ბაიერნი'], 'FC Internazionale Milano': ['ინტერი'],
  'FC Lorient': ['ლორიანი'], 'FC Nantes': ['ნანტი'], 'FC Porto': ['პორტუ'], 'FC Schalke 04': ['შალკე 04', 'შალკე'], 'FK Bodø/Glimt': ['ბუდე/გლიმტი'],
  'FK Shakhtar Donetsk': ['შახტარი'], 'Fenerbahçe SK': ['ფენერბაჰჩე'], 'Feyenoord Rotterdam': ['ფეიენოორდი'],
  'Frosinone Calcio': ['ფროზინონე', 'ფროსინონე'], 'Fulham FC': ['ფულემი'], 'Galatasaray SK': ['გალათასარაი'], 'Genoa CFC': ['ჯენოა'],
  'Getafe CF': ['ხეტაფე'], 'Hamburger SV': ['ჰამბურგი'], 'Hull City AFC': ['ჰალი'], 'Ipswich Town FC': ['იფსვიჩი', 'იპსვიჩი თაუნი', 'იპსვიჩი'],
  'Juventus FC': ['იუვენტუსი'], 'LASK Linz': ['ლასკი'], 'Le Havre AC': ['ლე ავრი'], 'Le Mans FC': ['ლე მანი'], 'Leeds United FC': ['ლიდსი'],
  'Levante UD': ['ლევანტე'], 'Lille OSC': ['ლილი'], 'Liverpool FC': ['ლივერპული'], 'Manchester City FC': ['მანჩესტერ სიტი'],
  'Manchester United FC': ['მანჩესტერ იუნაიტედი'], 'Málaga CF': ['მალაგა'], 'Newcastle United FC': ['ნიუკასლი'], 'Nottingham Forest FC': ['ნოტინგემი'],
  'OGC Nice': ['ნიცა'], 'Olympique Lyonnais': ['ლიონი'], 'Olympique de Marseille': ['მარსელი'], 'PAE AEK': ['აეკი'], 'PSV': ['პსვ'],
  'Paris FC': ['პარიზი'], 'Paris Saint-Germain FC': ['პსჟ'], 'Parma Calcio 1913': ['პარმა'], 'RB Leipzig': ['ლაიფციგი'], 'RC Celta de Vigo': ['სელტა'],
  'RC Deportivo La Coruña': ['დეპორტივო'], 'RC Strasbourg Alsace': ['სტრასბური'], 'RCD Espanyol de Barcelona': ['ესპანიოლი'],
  'Racing Club de Lens': ['ლანსი'], 'Rayo Vallecano de Madrid': ['რაიო ვალიეკანო'], 'Real Betis Balompié': ['ბეტისი'],
  'Real Madrid CF': ['რეალი', 'რეალ მადრიდი'], 'Real Racing Club de Santander': ['რასინგი', 'რასინგ სანტანდერი'],
  'Real Sociedad de Fútbol': ['სოსიედადი', 'რეალ სოსიედადი'], 'SC Paderborn 07': ['პადერბორნი'], 'SK Slavia Praha': ['სლავია პრაღა'],
  'SS Lazio': ['ლაციო'], 'SSC Napoli': ['ნაპოლი'], 'SV 07 Elversberg': ['ელფერსბერგი'], 'SV Werder Bremen': ['ვერდერი'], 'Sabah FK': ['საბაჰი'],
  'Sevilla FC': ['სევილია'], 'Sporting Clube de Portugal': ['სპორტინგი', 'ლისაბონის სპორტინგი'], 'Stade Brestois 29': ['ბრესტი'],
  'Stade Rennais FC 1901': ['რენი'], 'Sunderland AFC': ['სანდერლენდი'], 'TSG 1899 Hoffenheim': ['ჰოფენჰაიმი'], 'Torino FC': ['ტორინო'],
  'Tottenham Hotspur FC': ['ტოტენჰემი'], 'Toulouse FC': ['ტულუზა'], 'US Lecce': ['ლეჩე'], 'US Sassuolo Calcio': ['სასუოლო'],
  'Udinese Calcio': ['უდინეზე'], 'Valencia CF': ['ვალენსია'], 'Venezia FC': ['ვენეცია'], 'VfB Stuttgart': ['შტუტგარტი'], 'Viking FK': ['ვიკინგი'],
  'Villarreal CF': ['ვილიარეალი'], 'West Ham United FC': ['ვესტ ჰემი'], 'Wolverhampton Wanderers FC': ['ვულვერჰემპტონი'],
  'ŠK Slovan Bratislava': ['სლოვანი', 'სლოვან ბრატისლავა'],
};
// Speech tracks read 2026-12-28 from Georgia: Georgian on the Premier League channel's cuts (asr:ka 4/4), English on the Football
// channel's (asr:en 4/4, plus YouTube's auto-dubs), so those are tagged 'en'.
const SETANTA_KA = { cut: 'extended', format: /^[^|]+ VS [^|]+ ?- ?მიმოხილვა\s*$/i, lang: 'ka', commentary: true, minSec: 240, aliases: KA_NAMES };
SHARED.PL.extended.push({ handle: '@SetantaSportsPremierLeague', ...SETANTA_KA }, { handle: '@SetantaSportsFootball', ...SETANTA_KA, lang: 'en' });
for (const code of ['PD', 'SA', 'BL1', 'FL1', 'CL', 'EL']) SHARED[code].extended.push({ handle: '@SetantaSportsFootball', ...SETANTA_KA, lang: 'en' });

// French-speaking Africa, found 2026-12-28 from Burkina Faso. CANAL+ Sport Afrique (@canalplussportafr, verified): Premier League,
// LaLiga, Bundesliga, Ligue 1 and Champions League cuts for ~25 African countries (BF BI BJ CD CF CG CI CM CV DJ GA GN MG ML NE
// SN TD TG …), "Man United vs Nottingham Highlights - Premier League 2026-27 (Matchweek 17)", "Résumé Atlético de Madrid / Málaga
// - LaLiga 2026-2027 (J01)", storyline titles "Liverpool arrache le match nul … face à Newcastle - PL 2026/27 (J1)" (only those
// naming both teams pair), 3-10 min, French and English audio tracks (read 2026-12-28 from Burkina Faso). Its talk shows ("LGB", "TDA"), NBA and
// "Soirée des Champions" stay out. 7 min and longer count as extended.
const AFR_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const CANAL_AFR = (tag, cut) => ({ handle: '@canalplussportafr', cut, format: new RegExp(`^(?!.*(NBA|LGB|TDA|Soirée des Champions|Féminine)).*(-|\\s)\\s*(\\d{4}[-/ ]+\\d{2,4} )?(${tag})(\\s*-)?( \\d{4}\\s*[-/ ]\\s*\\d{2,4})?( \\((J|Matchday|Matchweek) ?\\d+\\)?)?\\s*$`, 'i'), lang: 'fr', commentary: true, minSec: 120, ...AFR_SPLIT(cut) });
for (const [code, tag] of [['PL', 'Premier League|PL'], ['PD', 'LaLiga|La Liga|Liga'], ['BL1', 'Bundesliga'], ['FL1', 'Ligue 1'], ['CL', 'Champions League|Ligue des Champions|LDC']]) {
  for (const cut of ['extended', 'short']) SHARED[code][cut].push(CANAL_AFR(tag, cut));
}

// Portugal, found 2026-12-28 (a search from Angola): DAZN Portugal (@DAZNPortugal; no badge, its cuts PT-only like DAZN's other
// countries'): Premier League, LaLiga, Bundesliga, Champions League and Europa League cuts, "Resumo | Lyon 1-2 Fenerbahçe |
// Champions League 26/27", 8-11 min, Portuguese and English audio tracks (read 2026-12-28 from Portugal). Its Formula 1 and play-off cuts stay out.
const DAZN_PT = (comp) => ({ handle: '@DAZNPortugal', cut: 'extended', format: new RegExp(`^(Resumo|Highlights|Summary) \\| [^|]+ \\d+-\\d+ [^|]+?\\s*\\| (${comp}) \\d\\d/\\d\\d\\s*$`, 'i'), lang: 'pt', commentary: true, minSec: 300 });
for (const [code, comp] of [['PL', 'Premier League'], ['PD', 'LALIGA|LaLiga'], ['BL1', 'Bundesliga'], ['CL', 'Champions League'], ['EL', 'Europa League']]) SHARED[code].extended.push(DAZN_PT(comp));
// Albania and Kosovo's Nations League games, found 2026-12-28 from Albania: Klan Kosova (@KlanKosovaOfficial, verified, a Kosovo
// broadcaster), "Highlights, Bjellorusi - Shqipëri", "Highlights: Irlandë-Kosovë", 4-6 min, blocked everywhere but Albania and Kosovo, Albanian
// commentary (asr:sq, 2026-12-28); its Kosovo league cuts pair with no fixture here. Latvia's federation (@LFFTV): "Kopsavilkums |
// Latvija - Melnkalne | 02.10.2026.", 2 min, everywhere. Country names in Albanian and Latvian.
const SQ_NAMES = {
  Albania: ['shqiperi', 'shqiperia'], Kosovo: ['kosova', 'kosove'], Finland: ['finlande', 'finlanda'], Israel: ['izraeli', 'izrael'], Belarus: ['bjellorusi', 'bjellorusia'],
  'Republic of Ireland': ['irlande', 'irlanda'], Andorra: ['andorre', 'andorra'], Latvia: ['letoni', 'letonia'], Iceland: ['islande', 'islanda'], Austria: ['austri', 'austria'],
  Cyprus: ['qipro'], Romania: ['rumani', 'rumania'], Switzerland: ['zvicer', 'zvicra'], Slovenia: ['slloveni', 'sllovenia'], 'San Marino': ['san marino'], Malta: ['malte', 'malta'],
  Montenegro: ['mali i zi'], Serbia: ['serbi', 'serbia'], 'North Macedonia': ['maqedonia e veriut', 'maqedoni e veriut'], Poland: ['poloni', 'polonia'], Turkey: ['turqi', 'turqia'],
};
const KLAN_UNL = (cut) => ({ handle: '@KlanKosovaOfficial', cut, format: /^Highlights\s*[,:]\s*[^|]+ ?- ?[^|]+$/i, lang: 'sq', commentary: true, aliases: SQ_NAMES, ...(cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 }) });
SHARED.UNL.extended.push(KLAN_UNL('extended')); SHARED.UNL.short.push(KLAN_UNL('short'));
// Armenia's federation (FFA TV Official, @FFArmOfficial; 2b retry 2026-12-29): 2-min Armenian-titled cuts of Armenia's home games
// (see TITLED_CHANNELS in match.mjs for the formats), playable everywhere. Country names in Armenian through normalize's
// transliteration ("Հայաստան" → "hayastan").
SHARED.UNL.short.push({ ...UNL_FED('@FFArmOfficial', 'Armenia', /^(?:Ազգերի լիգա[․.:]\s*)?[^․.:«»]+?\s?-\s?[^․.:«»]+?(?: հանդիպման(?: գոլերի)? տեսությունը|՝\s*\d{1,2}\s*-\s*\d{1,2})\s*$/),
  aliases: { Armenia: ['hayastan'], Montenegro: ['chernogoria'], Cyprus: ['kipros'], Latvia: ['latvia'] } });
SHARED.UNL.short.push({ ...UNL_FED('@LFFTV', 'Latvia', /^Kopsavilkums \| [^|]+ - [^|]+ \| \d/i), aliases: { Latvia: ['latvija'], Cyprus: ['kipra'], Armenia: ['armenija'], Montenegro: ['melnkalne'] } });

// Turkey, found 2026-12-28 from Turkey (YouTube search, then one batched read), all TR-only, Turkish commentary (asr:tr 9/9, 2026-12-28):
// beIN SPORTS Türkiye (@beINSPORTSTürkiye, verified): Premier League and Ligue 1, "Crystal Palace - Arsenal | 17. Hafta MAÇ ÖZETİ |
// Premier League - 2026/27", 5-7 min; S Sport (@ssport, verified): LaLiga and Serie A "Alaves - Getafe - Maç Özeti - LaLiga 2026/27",
// Bundesliga "Bayern Münih - Stuttgart | Bundesliga 2026/27", 5-8 min, many not embeddable; TRT Spor (@trtspor, verified, the public
// broadcaster): Champions League and Europa League "Şampiyonlar Ligi 6. Hafta | Barcelona - Manchester City (Özet)", "Avrupa Ligi …".
// Their Süper Lig, Portuguese league, cup, Conference League, basketball and studio shows stay out. 7 min and longer count as extended.
const TR_NAMES = { 'FC Bayern München': ['bayern munih', 'bayern'], 'Olympique de Marseille': ['marsilya'], Marseille: ['marsilya'], Jagiellonia: ['j bialystok', 'jagiellonia'], 'AZ Alkmaar': ['az'], 'Sporting Clube de Portugal': ['sporting lizbon', 'sporting'], 'FC Internazionale Milano': ['inter'],
  'Club Brugge KV': ['brugge'], 'Fenerbahçe SK': ['fenerbahce'], 'Galatasaray SK': ['galatasaray'], 'Paris Saint-Germain FC': ['psg', 'paris saint germain'], 'PAE AEK': ['aek'],
  'FK Bodø/Glimt': ['bodo glimt', 'bodo/glimt'], 'SK Slavia Praha': ['slavia prag', 'slavia praha'], 'Olympiakos Piraeus': ['olympiakos'], 'Dinamo Zagreb': ['dinamo zagreb'],
  'Borussia Mönchengladbach': ['monchengladbach', 'gladbach'], 'Eintracht Frankfurt': ['eintracht frankfurt', 'frankfurt'], 'Bayer 04 Leverkusen': ['leverkusen'], 'Bayer Leverkusen': ['leverkusen'] };
const TR_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const TRS = (handle, cut, format) => ({ handle, cut, format, lang: 'tr', commentary: true, aliases: TR_NAMES, ...TR_SPLIT(cut) });
for (const cut of ['extended', 'short']) {
  SHARED.PL[cut].push(TRS('@beINSPORTSTürkiye', cut, /^[^|]+ ?[|-] ?\d+\. Hafta MAÇ ÖZETİ \| Premier League\b/i));
  SHARED.FL1[cut].push(TRS('@beINSPORTSTürkiye', cut, /^[^|]+ ?[|-] ?\d+\. Hafta MAÇ ÖZETİ \| Ligue 1\b/i));
  SHARED.PD[cut].push(TRS('@ssport', cut, /^([^|]+\| )?[^|]+ ?- Maç Özeti - LaLiga \d{4}\/\d\d\s*$/i));
  SHARED.SA[cut].push(TRS('@ssport', cut, /^([^|]+\| )?[^|]+ ?- Maç Özeti - Serie A \d{4}\/\d\d\s*$/i));
  SHARED.BL1[cut].push(TRS('@ssport', cut, /^[^|]+ \| Bundesliga \d{4}\/\d\d\s*$/i));
  SHARED.CL[cut].push(TRS('@trtspor', cut, /^Şampiyonlar Ligi \d+\. Hafta \| [^|]+ \(Özet\)/i));
  SHARED.EL[cut].push(TRS('@trtspor', cut, /^Avrupa Ligi \d+\. Hafta \| [^|]+ \(Özet\)/i));
}

// Central America, found 2026-12-28 (a YouTube search from Luxembourg, then one batched read): FOX Deportes Centroamérica
// (@Foxdeportes_CAM, verified): Premier League, Bundesliga and Europa League cuts, "¡Victoria sufrida del City! | Newcastle 1-2
// Manchester City | HIGHLIGHTS | Premier League 26/27", "Resumen Completo | Union Berlin 1-5 Hoffenheim | Bundesliga", "Gol y resumen |
// Omonia 1-0 Celta | Jornada 1, Europa League", 6-12 min, most for CR GT HN NI PA SV only, some Bundesliga cuts everywhere. Its goal
// clips (under 4 min), CONCACAF Nations League, Liga MX, women's and Central American league cuts stay out. Spanish commentary
// (heard 2026-12-28 from GT: syllable-band share 0.29 and 0.36, Spanish speech track). 7 min and longer count as extended.
const FOX_CAM_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { minSec: 240, when: (u) => u.durationSec < 420 });
const FOX_CAM = (comp, cut) => ({ handle: '@Foxdeportes_CAM', cut, format: new RegExp(`^(?!.*(Femenil|Femenina|Women|Concacaf))([^|]*\\| )?[^|]+ \\d+ ?- ?\\d+ ?[^|]+ \\| (HIGHLIGHTS \\| )?(Jornada \\d+,? (\\| )?)?(${comp})\\b`, 'i'), lang: 'es', commentary: true, ...FOX_CAM_SPLIT(cut) });
for (const cut of ['extended', 'short']) {
  SHARED.PL[cut].push(FOX_CAM('Premier League', cut));
  SHARED.BL1[cut].push(FOX_CAM('Bundesliga', cut));
  SHARED.EL[cut].push(FOX_CAM('(UEFA )?Europa League', cut));
}
// Portugal's Nations League games, found 2026-12-28 (a search from Angola), read the same night: RTP Desporto (@RTPDesporto, the
// public broadcaster), "Melhores Momentos - Portugal 1-0 País de Gales | UEFA Liga das Nações", 4-11 min, PT-only. Its goal clips,
// full replays, press conferences and Taça de Portugal cuts stay out. Portuguese commentary (checked: false until heard).
const RTP_UNL = (cut) => ({ handle: '@RTPDesporto', cut, format: /^Melhores Momentos - [^|]+ \d+ ?- ?\d+ [^|]+ \| UEFA Liga das Na[çc][õôo]es/i, lang: 'pt', commentary: true, checked: false,
  aliases: { Wales: ['pais de gales', 'gales'], Norway: ['noruega'], Denmark: ['dinamarca'] }, ...(cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 }) });
SHARED.UNL.extended.push(RTP_UNL('extended')); SHARED.UNL.short.push(RTP_UNL('short'));

// Thailand, found 2026-12-28 from Thailand (YouTube search, then one batched read), all verified, Thai titles: AIS PLAY
// (@AISPLAYOfficial): every Bundesliga game, "[ไฮไลต์] บาเยิร์น มิวนิค พบ แวร์เดอร์ เบรเมน | บุนเดสลีกา", 4-8 min, TH-only (its
// Bundesliga 2, Thai League and Asian Games cuts stay out); TrueVisions (@TrueVisionsOfficial): LaLiga, Serie A, Champions League and
// Europa League, "ไฮไลท์ฟุตบอล ยูฟ่า แชมเปี้ยนส์ ลีก 26/27 รอบลีกเฟส นัด 6 : ลิเวอร์พูล พบ ปอร์โต", 5-9 min, TH-only (Conference League,
// Turkish league, futsal, badminton and Muay Thai out); Monomax Sports (@MonomaxSports): Premier League (TH, KH, LA), Nations League
// and Ligue 1 (TH), "[Highlights] Premier League 2026/27 : แมนเชสเตอร์ ซิตี้ vs เชลซี (13-12-69)" (Thai or English names; the date
// is in the Buddhist era), 3-6 min. Thai commentary (checked: false until heard). Thai names in TH_NAMES, read 2026-12-28 by pairing
// each title with the fixtures that kicked off up to 30 h before it (in most of the name's titles) and the closest consonant
// skeleton, then read by eye (6 pairings corrected by hand). normalize() spells Thai letters in Latin ones. 7 min and longer
// count as extended.
const TH_NAMES = {
  '1. FC Köln': ['โคโลญจน์'], '1. FC Union Berlin': ['อูนิโอน เบอร์ลิน'], '1. FSV Mainz 05': ['ไมนซ์ 05'], '1899 Hoffenheim': ['ฮอฟเฟนไฮม์'],
  'AC Milan': ['มิลาน', 'เอซี มิลาน'], 'AC Monza': ['มอนซา'], 'ACF Fiorentina': ['ฟิออเรนตินา', 'ฟิออเรนติน่า'], 'AS Roma': ['โรมา'],
  'AZ Alkmaar': ['อาแซด อัลค์มาร์'], 'Anderlecht': ['อันเดอร์เลชท์'], 'Ararat-Armenia': ['อารารัต-อาร์เมเนีย'],
  'Arsenal FC': ['อาร์เซนอล', 'อาร์เซน่อล'], 'Aston Villa FC': ['แอสตัน วิลลา', 'แอสตัน วิลล่า'], 'Atalanta BC': ['อตาลันตา'],
  'Athletic Club': ['แอธ. บิลเบา', 'แอธเลติก บิลเบา'], 'Bayer Leverkusen': ['เลเวอร์คูเซน', 'ไบเออร์ เลเวอร์คูเซ่น'], 'Benfica': ['เบนฟิกา'],
  'Besiktas': ['เบซิกตัส', 'เบซิคตัส'], 'Bologna FC 1909': ['โบโลญญา'], 'Borussia Dortmund': ['ดอร์ทมุนด์', 'โบรุสเซีย ดอร์ทมุนด์'],
  'Borussia Mönchengladbach': ['โบรุสเซีย มึนเชนกลัดบัค'], 'Bournemouth': ['บอร์นมัธ'], 'Brentford FC': ['เบรนท์ฟอร์ด'],
  'Brighton & Hove Albion FC': ['ไบรท์ตัน', 'ไบรท์ตัน แอนด์ โฮฟ อัลเบียน'], 'CA Osasuna': ['โอซาซูนา'], 'Cagliari Calcio': ['กายารี'],
  'Celje': ['เซลเย่'], 'Celtic': ['เซลติก'], 'Chelsea FC': ['เชลซี'], 'Club Atlético de Madrid': ['แอต. มาดริด', 'แอตเลติโก มาดริด'],
  'Club Brugge KV': ['คลับ บรูจจ์'], 'Como 1907': ['โคโม', 'โคโม่'], 'Coventry City FC': ['โคเวนทรี ซิตี้', 'โคเวนทรีซิตี้'],
  'Crystal Palace': ['คริสตัล พาเลซ'], 'Deportivo Alavés': ['อลาเบส'], 'Dinamo Zagreb': ['ดินาโม ซาเกร็บ'],
  'Eintracht Frankfurt': ['ไอน์ทรัค แฟรงก์เฟิร์ต'], 'Elche CF': ['เอลเช', 'เอลเช่'], 'Everton FC': ['เอฟเวอร์ตัน'], 'FC Augsburg': ['เอาก์สบวร์ก'],
  'FC Barcelona': ['บาร์เซโลนา'], 'FC Bayern München': ['บาเยิร์น', 'บาเยิร์น มิวนิค'], 'FC Internazionale Milano': ['อินเตอร์', 'อินเตอร์ มิลาน'],
  'FC Porto': ['ปอร์โต'], 'FC Schalke 04': ['ชาลเก้ 04'], 'FK Bodø/Glimt': ['โบโด กลิมท์'], 'FK Shakhtar Donetsk': ['ชัคห์ตาร์'],
  'Fenerbahçe SK': ['เฟเนร์บาห์เช'], 'Ferencvárosi TC': ['เฟเรนซ์วารอส'], 'Feyenoord Rotterdam': ['เฟเยนูร์ด'], 'Frosinone Calcio': ['โฟรซิโนเน'],
  'Fulham FC': ['ฟูแล่ม'], 'Galatasaray SK': ['กาลาตาซาราย'], 'Genoa CFC': ['เจนัว'], 'Getafe CF': ['เกตาเฟ', 'เคตาเฟ'], 'Hamburger SV': ['ฮัมบูร์ก'],
  'Hapoel Beer Sheva': ['ฮาโปเอล เบียร์ เชวา'], 'Hull City AFC': ['ฮัลล์ ซิตี้'], 'Ipswich Town FC': ['อิปสวิช ทาวน์'],
  'Jagiellonia': ['จาเกียลโลเนีย เบียลีสต็อก'], 'Juventus FC': ['ยูเวนตุส'], 'LASK Linz': ['ลาสค์ ลินซ์', 'แอลเอเอสเค ลินซ์'],
  'Lech Poznan': ['เลช พอซนาน'], 'Leeds United FC': ['ลีดส์', 'ลีดส์ ยูไนเต็ด'], 'Levante UD': ['เลบันเต'], 'Levski Sofia': ['เลฟสกี โซเฟีย'],
  'Lille OSC': ['ลีลล์'], 'Lillestrøm': ['ลิลล์สตรอม', 'ลีลล์สตรอม'], 'Liverpool FC': ['ลิเวอร์พูล'], 'Lyon': ['ลียง', 'โอลิมปิก ลียง'],
  'Manchester City FC': ['แมนฯ ซิตี', 'แมนฯ ซิตี้', 'แมนเชสเตอร์ ซิตี้'], 'Manchester United FC': ['แมนฯ ยูไนเต็ด', 'แมนเชสเตอร์ ยูไนเต็ด'],
  'Marseille': ['มาร์กเซย'], 'Málaga CF': ['มาลากา'], 'NEC Nijmegen': ['เอ็นอีซี ไนจ์เมเกน'],
  'Newcastle United FC': ['นิวคาสเซิล', 'นิวคาสเซิลยูไนเต็ด'], 'Nottingham Forest FC': ['น็อตติ้งแฮม ฟอเรสต์'], 'OFI Crete': ['โอเอฟไอ ครีต'],
  'Olympiakos Piraeus': ['โอลิมเปียกอส'], 'Omonia Nicosia': ['โอโมเนีย นิโคเซีย'], 'PAE AEK': ['เออีเค เอเธนส์'], 'PSV': ['พีเอสวี'],
  'Paris Saint-Germain FC': ['เปแอสเช'], 'Parma Calcio 1913': ['ปาร์มา'], 'Plzen': ['วิคตอเรีย พิลเซน'], 'RB Leipzig': ['แอร์เบ ไลป์ซิก'],
  'RB Salzburg': ['ซัลซ์บวร์ก'], 'RC Celta de Vigo': ['เซลตา บีโก', 'เซลต้า บีโก'],
  'RC Deportivo La Coruña': ['เดปอร์ติโบ ลา คอรุญญา', 'เดปอร์ติโบ ลา คอรุนญา', 'เดปอร์ติโบ อา กอรุญญา', 'เดปอร์ติโบ อา กอรุนญา'],
  'RCD Espanyol de Barcelona': ['เอสปันญอล', 'เอสปันญ่อล'], 'Racing Club de Lens': ['ล็องส์', 'ล๊องส์'], 'Rayo Vallecano de Madrid': ['ราโย บาเยกาโน'],
  'Real Betis Balompié': ['เรอัล เบติส'], 'Real Madrid CF': ['เรอัล มาดริด'],
  'Real Racing Club de Santander': ['ราซิง ซานตันเดร์', 'ราซิง ซานตานเดร์'], 'Real Sociedad de Fútbol': ['เรอัล โซเซียดาด'], 'Rennes FC': ['แรนส์'],
  'SC Freiburg': ['ไฟรบวร์ก'], 'SC Paderborn 07': ['พาเดอร์บอร์น 07'], 'SK Slavia Praha': ['สลาเวีย ปราก'], 'SS Lazio': ['ลาซิโอ'],
  'SSC Napoli': ['นาโปลี'], 'SV 07 Elversberg': ['เอลเวอร์สแบร์ก'], 'SV Werder Bremen': ['แวร์เดอร์ เบรเมน'], 'Sabah FK': ['ซาบาห์ เอฟเค'],
  'Sevilla FC': ['เซบียา', 'เซบีย่า'], 'Sparta Praha': ['สปาร์ตา ปราก'], 'Sporting Clube de Portugal': ['สปอร์ติง'], 'Sturm Graz': ['สตวร์ม กราซ'],
  'Sunderland': ['ซันเดอร์แลนด์'], 'Torino FC': ['โตริโน'], 'Torreense': ['ตอร์เรนเซ'], 'Tottenham Hotspur FC': ['สเปอร์ส', 'สเปอ์รส'],
  'US Lecce': ['เลชเช'], 'US Sassuolo Calcio': ['ซาสซูโอโล'], 'Udinese Calcio': ['อูดิเนเซ'],
  'Union Saint-Gilloise': ['อูนิยง แซงต์-ชิลลวส', 'อูนียง แซงต์-ชิลลวส'], 'Valencia CF': ['บาเลนเซีย'], 'Venezia FC': ['เวเนเซีย'],
  'VfB Stuttgart': ['สตุดการ์ท', 'สตุตการ์ท', 'สตุ๊ตการ์ท'], 'Viking FK': ['ไวกิง เอฟเค'], 'Villarreal CF': ['บียาร์เรอัล'],
  'ŠK Slovan Bratislava': ['สโลวาน บราติสลาวา'],
};
const TH_SPLIT = (cut) => (cut === 'extended' ? { minSec: 420 } : { when: (u) => u.durationSec < 420 });
const THS = (handle, cut, format) => ({ handle, cut, format, lang: 'th', commentary: true, checked: false, aliases: TH_NAMES, ...TH_SPLIT(cut) });
const TRUEV = (comp) => new RegExp(`^ไฮไลท์ฟุตบอล ?(${comp})( สเปน)? \\d\\d(\\d\\d)?\\/\\d\\d [^:]*: .+ พบ .+$`);
const MONOMAX = (comp) => new RegExp(`^\\[Highlights\\] (${comp}) 20\\d\\d\\/\\d\\d : +.+ (vs|v) .+ \\(\\d\\d?-\\d\\d?-\\d\\d\\)?`, 'i');
for (const cut of ['extended', 'short']) {
  SHARED.BL1[cut].push(THS('@AISPLAYOfficial', cut, /^\[ไฮไลต์\] .+ พบ .+ \| บุนเดสลีกา\s*$/));
  SHARED.PD[cut].push(THS('@TrueVisionsOfficial', cut, TRUEV('ลาลีกา')));
  SHARED.SA[cut].push(THS('@TrueVisionsOfficial', cut, TRUEV('กัลโซ เซเรีย อา')));
  SHARED.CL[cut].push(THS('@TrueVisionsOfficial', cut, TRUEV('ยูฟ่า แชมเปี้ยนส์ ลีก|ยูฟา แชมเปี้ยนส์ ลีก')));
  SHARED.EL[cut].push(THS('@TrueVisionsOfficial', cut, TRUEV('ยูฟา ยูโรปา ลีก|ยูฟ่า ยูโรปา ลีก')));
  SHARED.PL[cut].push(THS('@MonomaxSports', cut, MONOMAX('Premier League')));
  SHARED.UNL[cut].push(THS('@MonomaxSports', cut, MONOMAX('UEFA Nations League')));
  SHARED.FL1[cut].push(THS('@MonomaxSports', cut, MONOMAX('(France )?Ligue 1')));
}

// Stadium Astro (@stadiumastro; added 2026-12-28): Astro is the Premier League's Malaysian rights holder and posts a 5-11 min cut
// of every game, "Crystal Palace 1 - 1 Arsenal | Premier League Highlights 2026/27 | #MaxisFreeLiveSports", MY-only. English
// commentary. Its goal clips, pundit pieces and Community Shield cuts stay out. 7 min and longer count as extended.
for (const cut of ['extended', 'short']) {
  SHARED.PL[cut].push({ handle: '@stadiumastro', cut, format: /^[^|]+ \d+ ?- ?\d+ [^|]+\| ?Premier League Highlights 20\d\d\/\d\d\b/, lang: 'en', commentary: true, checked: false, ...(cut === 'extended' ? { minSec: 420 } : { minSec: 240, when: (u) => u.durationSec < 420 }) });
}

/** The registered countries of a competition (empty when it has none). */
export const sourceCountries = (code) => Object.keys(SOURCES[code] ?? {});

/**
 * Countries the selection is measured for, and the commentary languages their visitors prefer,
 * best first. A country without its own list in SOURCES reuses every other country's sources
 * for that competition (see slotsFor); which of them play there is then down to each video's
 * country restrictions and the embed checks.
 */
// Every country (2026-11-26); the first eight were measured one by one before that.
export const COUNTRIES = ALL_COUNTRIES;
export const LANG_PREF = Object.fromEntries(ALL_COUNTRIES.map((cc) => [cc, langPrefFor(cc)]));

/** Commentary tier of a source for a country: preferred languages in order, then any other commentary, then none. */
export const commentaryTier = (s, cc) => {
  const pref = LANG_PREF[cc] ?? ['en'];
  if (!s.commentary) return pref.length + 1;
  const i = pref.indexOf(s.lang);
  return i < 0 ? pref.length : i;
};

/**
 * The ranked sources for a competition in a country: its own list when it has one, otherwise
 * the union of the other countries' lists, re-ranked by the country's commentary preferences
 * (stable, so the original order breaks ties). `inherited` marks a derived list.
 */
export function slotsFor(code, cc) {
  const own = SOURCES[code]?.[cc];
  if (own) return own;
  const lists = [...Object.values(SOURCES[code] ?? {}), ...(SHARED[code] ? [SHARED[code]] : [])];
  if (!Object.keys(SOURCES[code] ?? {}).length) return null;
  const build = (cut) => {
    const seen = new Set();
    const all = [];
    for (const l of lists) {
      for (const src of l[cut] ?? []) {
        if (src.autoCondense) continue;
        // Same channel and format listed twice for different videos (split by length or region) stays twice.
        const key = `${src.handle}|${src.format}|${src.team ?? ''}|${src.minSec ?? ''}|${src.when ?? ''}`;
        if (!seen.has(key)) { seen.add(key); all.push(src); }
      }
    }
    return all.map((src, i) => [src, i]).sort((a, b) => commentaryTier(a[0], cc) - commentaryTier(b[0], cc) || a[1] - b[1]).map(([src]) => src);
  };
  return { extended: build('extended'), short: build('short'), inherited: true };
}

