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

// Official languages, by country (2026-12-17, the user's rule: a country's official language first, then
// English, then every other commentary). Only languages some source carries matter; a country whose official
// language no source carries starts with English. A country listed under several languages takes them in the
// order of this table, unless OFFICIAL_ORDER says otherwise.
const OFFICIAL = {
  ar: 'AE SA QA KW BH OM YE IQ JO SY LB PS EG LY TN DZ MA MR SD SO DJ KM TD EH',
  es: 'ES MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR GQ',
  pt: 'BR PT AO MZ CV GW ST TL MO',
  fr: 'FR BE CH LU MC CA SN CI CM CD CG GA ML BF NE TD GN BJ TG MG HT BI DJ KM CF RW SC RE GP MQ GF YT NC PF PM WF BL MF VU',
  de: 'DE AT CH LI LU BE',
  it: 'IT SM VA CH',
  nl: 'NL BE SR AW CW SX BQ',
  sv: 'SE FI AX',
  fi: 'FI',
  da: 'DK GL FO',
  el: 'GR CY',
  tr: 'TR CY',
  ro: 'RO MD',
  cs: 'CZ',
  hr: 'HR BA',
  sr: 'RS BA ME',
  sk: 'SK',
  sl: 'SI',
  id: 'ID',
  ja: 'JP',
  ko: 'KR',
  pl: 'PL',
  uk: 'UA',
  ru: 'RU BY KZ KG',
  bg: 'BG',
  hu: 'HU',
  az: 'AZ',
  ka: 'GE',
  sq: 'AL XK',
};
// English is official (and the main language) here, so it comes first, before any other official language.
const ENGLISH_OFFICIAL = new Set(['US', 'GB', 'CA', 'IE', 'AU', 'NZ', 'MT', 'RW', 'MU', 'SC', 'VU', 'PR', 'SX', 'SG', 'NG', 'GH', 'KE', 'ZA', 'JM', 'TT']);
const OFFICIAL_ORDER = { BE: ['nl', 'fr', 'de'], CH: ['de', 'fr', 'it'], LU: ['fr', 'de'], FI: ['fi', 'sv'], CY: ['el', 'tr'], CM: ['fr', 'en'] };
// The order the eight measured first were set to by hand (kept as they were).
const HAND = { US: ['en', 'es'], GB: ['en'], CA: ['en', 'fr'], MX: ['es', 'en'], DE: ['de', 'en'], FR: ['fr', 'en'], ES: ['es', 'en'], IT: ['it', 'en'] };

export function langPrefFor(cc) {
  if (HAND[cc]) return HAND[cc];
  const official = OFFICIAL_ORDER[cc] ?? Object.entries(OFFICIAL).filter(([, ccs]) => ccs.split(' ').includes(cc)).map(([l]) => l);
  const first = ENGLISH_OFFICIAL.has(cc) ? ['en'] : [];
  return [...new Set([...first, ...official, 'en'])];
}

const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (cc) => { try { return NAMES.of(cc) ?? cc; } catch { return cc; } };

// Approximate population, in thousands (UN World Population Prospects 2024 estimates for 2024,
// rounded; uninhabited territories 0). For ranking countries, not for exact figures.
const POP_K = {
  AD: 81, AE: 11030, AF: 42650, AG: 94, AI: 16, AL: 2790, AM: 2970, AO: 37890, AQ: 0, AR: 45700, AS: 46, AT: 9120, AU: 26710, AW: 108, AX: 30, AZ: 10340,
  BA: 3160, BB: 282, BD: 173560, BE: 11800, BF: 23550, BG: 6690, BH: 1610, BI: 14050, BJ: 14460, BL: 11, BM: 64, BN: 459, BO: 12410, BQ: 30, BR: 211990,
  BS: 401, BT: 791, BV: 0, BW: 2520, BY: 9060, BZ: 417, CA: 39740, CC: 1, CD: 109280, CF: 5330, CG: 6330, CH: 8920, CI: 31930, CK: 17, CL: 19760,
  CM: 29120, CN: 1419320, CO: 52890, CR: 5130, CU: 10980, CV: 525, CW: 185, CX: 2, CY: 1360, CZ: 10740, DE: 84550, DJ: 1170, DK: 5980, DM: 66,
  DO: 11430, DZ: 46810, EC: 18140, EE: 1360, EG: 116540, EH: 590, ER: 3540, ES: 47910, ET: 132060, FI: 5620, FJ: 929, FK: 4, FM: 113, FO: 55,
  FR: 66550, GA: 2540, GB: 69140, GD: 117, GE: 3810, GF: 300, GG: 64, GH: 34430, GI: 33, GL: 56, GM: 2760, GN: 14750, GP: 375, GQ: 1890, GR: 10050,
  GS: 0, GT: 18410, GU: 168, GW: 2200, GY: 831, HK: 7410, HM: 0, HN: 10830, HR: 3880, HT: 11770, HU: 9680, ID: 283490, IE: 5260, IL: 9390, IM: 84,
  IN: 1450940, IO: 0, IQ: 46040, IR: 91570, IS: 393, IT: 59340, JE: 103, JM: 2840, JO: 11550, JP: 123750, KE: 56430, KG: 7190, KH: 17640, KI: 134,
  KM: 867, KN: 47, KP: 26500, KR: 51720, KW: 4930, KY: 74, KZ: 20590, LA: 7770, LB: 5810, LC: 180, LI: 40, LK: 23100, LR: 5610, LS: 2340, LT: 2870,
  LU: 673, LV: 1870, LY: 7380, MA: 38080, MC: 38, MD: 3030, ME: 624, MF: 26, MG: 31960, MH: 38, MK: 1820, ML: 24480, MM: 54500, MN: 3480, MO: 714,
  MP: 44, MQ: 345, MR: 5170, MS: 4, MT: 539, MU: 1270, MV: 527, MW: 21660, MX: 130860, MY: 35560, MZ: 34630, NA: 3030, NC: 290, NE: 27030, NF: 2,
  NG: 232680, NI: 6920, NL: 18230, NO: 5580, NP: 29650, NR: 12, NU: 2, NZ: 5210, OM: 5280, PA: 4520, PE: 34220, PF: 282, PG: 10580, PH: 115840,
  PK: 251270, PL: 38540, PM: 6, PN: 0, PR: 3240, PS: 5490, PT: 10430, PW: 18, PY: 6930, QA: 2860, RE: 879, RO: 19020, RS: 6740, RU: 144820, RW: 14260,
  SA: 33960, SB: 819, SC: 131, SD: 50450, SE: 10610, SG: 5830, SH: 5, SI: 2120, SJ: 3, SK: 5510, SL: 8640, SM: 34, SN: 18500, SO: 19010, SR: 634,
  SS: 11940, ST: 235, SV: 6340, SX: 44, SY: 24670, SZ: 1240, TC: 47, TD: 20300, TF: 0, TG: 9520, TH: 71670, TJ: 10590, TK: 2, TL: 1400, TM: 7490,
  TN: 12280, TO: 104, TR: 87470, TT: 1510, TV: 10, TW: 23210, TZ: 68560, UA: 37860, UG: 50020, UM: 0, US: 345430, UY: 3390, UZ: 36360, VA: 1,
  VC: 101, VE: 28410, VG: 32, VI: 85, VN: 100990, VU: 335, WF: 11, WS: 218, YE: 40580, YT: 330, ZA: 64010, ZM: 21310, ZW: 16630,
};
export const population = (cc) => (POP_K[cc] ?? 0) * 1000;
