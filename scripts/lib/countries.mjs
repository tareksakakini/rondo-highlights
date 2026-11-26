// Every country a visitor can come from (ISO 3166-1 alpha-2), and the commentary languages its
// visitors most likely want, best first. Only languages some source carries matter here; the rest
// fall back to English, then any commentary, then none (commentaryTier in scripts/sources.mjs).

export const ALL_COUNTRIES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const SPEAK = {
  es: 'ES MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR GQ EH',
  pt: 'BR PT AO MZ CV GW ST TL MO',
  fr: 'FR BE CH LU MC CA SN CI CM CD CG GA ML BF NE TD GN BJ TG MG HT BI DJ KM CF RW MA DZ TN MU SC RE GP MQ GF YT NC PF PM WF BL MF VU LB MR',
  de: 'DE AT CH LI LU BE',
  it: 'IT SM VA CH',
  nl: 'NL BE SR AW CW SX BQ',
  sv: 'SE FI AX',
  da: 'DK GL FO',
  tr: 'TR CY',
  ro: 'RO MD',
  hr: 'HR BA',
  sk: 'SK',
  sl: 'SI',
};
// Where English comes first even though another language is spoken widely.
const ENGLISH_FIRST = new Set(['US', 'GB', 'CA', 'IE', 'AU', 'NZ', 'MT', 'CY', 'RW', 'MU', 'SC', 'VU', 'CM', 'PR', 'SX']);
// The order the eight measured first were set to by hand (kept as they were).
const HAND = { US: ['en', 'es'], GB: ['en'], CA: ['en', 'fr'], MX: ['es', 'en'], DE: ['de', 'en'], FR: ['fr', 'en'], ES: ['es', 'en'], IT: ['it', 'en'] };

export function langPrefFor(cc) {
  if (HAND[cc]) return HAND[cc];
  const local = Object.entries(SPEAK).filter(([, ccs]) => ccs.split(' ').includes(cc)).map(([l]) => l);
  return ENGLISH_FIRST.has(cc) ? ['en', ...local] : [...local, 'en'];
}

const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (cc) => { try { return NAMES.of(cc) ?? cc; } catch { return cc; } };
