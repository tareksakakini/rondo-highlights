// Team names as Japanese broadcasters write them (DAZN Japan, U-NEXT, WOWOW), keyed by the fixture
// feeds' names. Read 2026-12-20 from their titles and checked against the games they cover. normalize()
// spells katakana in Latin letters, so these match titles whatever the spelling of the long vowels.
// Used as `aliases` on the Japanese sources only.
export const JA_NAMES = {
  // Premier League
  'Arsenal FC': ['アーセナル'], 'Aston Villa FC': ['アストン・ヴィラ'], 'AFC Bournemouth': ['ボーンマス'], 'Brentford FC': ['ブレントフォード'],
  'Brighton & Hove Albion FC': ['ブライトン'], 'Chelsea FC': ['チェルシー'], 'Coventry City FC': ['コヴェントリー'], 'Crystal Palace FC': ['クリスタル・パレス'],
  'Everton FC': ['エヴァートン'], 'Fulham FC': ['フラム'], 'Hull City AFC': ['ハル'], 'Ipswich Town FC': ['イプスウィッチ'], 'Leeds United FC': ['リーズ'],
  'Liverpool FC': ['リヴァプール'], 'Manchester City FC': ['マンチェスター・C', 'マンチェスター・シティ'], 'Manchester United FC': ['マンチェスター・U', 'マンチェスター・ユナイテッド'],
  'Newcastle United FC': ['ニューカッスル'], 'Nottingham Forest FC': ['ノッティンガム・フォレスト'], 'Sunderland AFC': ['サンダーランド'], 'Tottenham Hotspur FC': ['トッテナム・ホットスパー', 'トッテナム'],
  // LaLiga
  'Club Atlético de Madrid': ['アトレティコ', 'アトレティコ・デ・マドリー', 'アトレティコ・マドリード', 'A・マドリード'], 'Athletic Club': ['アトレティック', 'アトレティック・クルブ'],
  'Deportivo Alavés': ['アラベス'], 'RCD Espanyol de Barcelona': ['エスパニョール'], 'Elche CF': ['エルチェ'], 'CA Osasuna': ['オサスナ'], 'Sevilla FC': ['セビージャ'],
  'RC Celta de Vigo': ['セルタ'], 'Real Sociedad de Fútbol': ['ソシエダ', 'レアル・ソシエダ'], 'RC Deportivo La Coruña': ['デポルティーボ'], 'FC Barcelona': ['バルセロナ'],
  'Valencia CF': ['バレンシア'], 'Villarreal CF': ['ビジャレアル'], 'Getafe CF': ['ヘタフェ'], 'Real Betis Balompié': ['ベティス'], 'Málaga CF': ['マラガ'],
  'Real Racing Club de Santander': ['ラシン', 'ラシン・サンタンデール', 'ラシン・サンダンテール'], 'Rayo Vallecano de Madrid': ['ラージョ', 'ラージョ・バジェカーノ'],
  'Real Madrid CF': ['レアル・マドリー', 'レアル・マドリード', 'R・マドリード'], 'Levante UD': ['レバンテ'],
  // Serie A
  'Atalanta BC': ['アタランタ'], 'FC Internazionale Milano': ['インテル'], 'Udinese Calcio': ['ウディネーゼ'], 'Cagliari Calcio': ['カリアリ'], 'Como 1907': ['コモ'],
  'US Sassuolo Calcio': ['サッスオーロ'], 'Genoa CFC': ['ジェノア'], 'Torino FC': ['トリノ'], 'SSC Napoli': ['ナポリ'], 'Parma Calcio 1913': ['パルマ'],
  'ACF Fiorentina': ['フィオレンティーナ'], 'Frosinone Calcio': ['フロジノーネ'], 'Bologna FC 1909': ['ボローニャ'], 'AC Milan': ['ミラン'], 'AC Monza': ['モンツァ'],
  'Juventus FC': ['ユヴェントス'], 'SS Lazio': ['ラツィオ'], 'US Lecce': ['レッチェ'], 'AS Roma': ['ローマ'], 'Venezia FC': ['ヴェネツィア'],
  // Bundesliga
  'FC Augsburg': ['アウクスブルク', 'アウクスブルグ'], '1. FC Union Berlin': ['ウニオン', 'ウニオン・ベルリン'], 'SV 07 Elversberg': ['エルフェアスベルク', 'エルヴェアスベルク'],
  '1. FC Köln': ['ケルン'], 'FC Schalke 04': ['シャルケ'], 'VfB Stuttgart': ['シュトゥットガルト'], 'Borussia Dortmund': ['ドルトムント'], 'Hamburger SV': ['ハンブルガーSV'],
  'FC Bayern München': ['バイエルン', 'バイエルン・ミュンヘン', 'バイエルン・ミュンへン'], 'SC Paderborn 07': ['パーダーボルン'], 'SC Freiburg': ['フライブルク'],
  'Eintracht Frankfurt': ['フランクフルト'], 'SV Werder Bremen': ['ブレーメン'], 'TSG 1899 Hoffenheim': ['ホッフェンハイム'], 'Borussia Mönchengladbach': ['ボルシアMG'],
  '1. FSV Mainz 05': ['マインツ'], 'RB Leipzig': ['ライプツィヒ'], 'Bayer 04 Leverkusen': ['レヴァークーゼン'],
  // Ligue 1
  'Paris Saint-Germain FC': ['PSG', 'パリ・サンジェルマン'], 'Racing Club de Lens': ['RCランス'], 'Angers SCO': ['アンジェ'], 'AJ Auxerre': ['オセール'],
  'RC Strasbourg Alsace': ['ストラスブール'], 'Toulouse FC': ['トゥールーズ'], 'ES Troyes AC': ['トロワ'], 'OGC Nice': ['ニース'], 'Paris FC': ['パリFC'],
  'Stade Brestois 29': ['ブレスト'], 'Olympique de Marseille': ['マルセイユ'], 'AS Monaco FC': ['モナコ'], 'Olympique Lyonnais': ['リヨン'], 'Lille OSC': ['リール'],
  'Le Mans FC': ['ルマン', 'ル・マン'], 'Le Havre AC': ['ル・アーブル', 'ル・アーヴル'], 'Stade Rennais FC 1901': ['レンヌ'], 'FC Lorient': ['ロリアン'],
  // Champions League (names as the UEFA fixtures give them)
  'PAE AEK': ['AEKアテネ'], 'LASK Linz': ['LASK'], 'Galatasaray SK': ['ガラタサライ'], 'Club Brugge KV': ['クルブ・ブルッヘ'], 'Sabah FK': ['サバー'],
  'FK Shakhtar Donetsk': ['シャフタール・ドネツク'], 'Sporting Clube de Portugal': ['スポルティングCP'], 'SK Slavia Praha': ['スラヴィア・プラハ'],
  'ŠK Slovan Bratislava': ['スロヴァン・ブラチスラヴァ'], 'Feyenoord Rotterdam': ['フェイエノールト'], 'Fenerbahçe SK': ['フェネルバフチェ'], 'FK Bodø/Glimt': ['ボードー/グリムト', 'ボードー グリムト'],
  'FC Porto': ['ポルト'], 'Viking FK': ['ヴァイキング'], 'PSV': ['PSV', 'PSVアイントホーフェン'],
  // Europa League (short names in its feed)
  'AZ Alkmaar': ['AZ'], 'Anderlecht': ['アンデルレヒト'], 'Omonia Nicosia': ['オモニア'], 'Olympiakos Piraeus': ['オリンピアコス'], 'Crystal Palace': ['クリスタル・パレス'],
  'Sunderland': ['サンダーランド'], 'RB Salzburg': ['ザルツブルク'], 'Celta de Vigo': ['セルタ'], 'Torreense': ['トレエンセ'], 'Ferencvárosi TC': ['フェレンツヴァーロシュ'],
  'Besiktas': ['ベシクタシュ'], 'Benfica': ['ベンフィカ'], '1899 Hoffenheim': ['ホッフェンハイム'], 'Bournemouth': ['ボーンマス'], 'Jagiellonia': ['ヤギエロニア'],
  'Union Saint-Gilloise': ['ユニオン・サン=ジロワーズ'], 'Juventus': ['ユヴェントス'], 'Lyon': ['リヨン'], 'Lillestrøm': ['リレストロム'], 'Real Sociedad': ['レアル・ソシエダ'],
  'Lech Poznan': ['レフ・ポズナン'], 'Rennes FC': ['レンヌ'], 'Bayer Leverkusen': ['レヴァークーゼン'], 'Marseille': ['マルセイユ'],
  // Nations League
  'Iceland': ['アイスランド'], 'Republic of Ireland': ['アイルランド'], 'Azerbaijan': ['アゼルバイジャン'], 'Albania': ['アルバニア'], 'Armenia': ['アルメニア'],
  'Andorra': ['アンドラ'], 'Israel': ['イスラエル'], 'Italy': ['イタリア'], 'England': ['イングランド'], 'Wales': ['ウェールズ'], 'Ukraine': ['ウクライナ'],
  'Estonia': ['エストニア'], 'Netherlands': ['オランダ'], 'Austria': ['オーストリア'], 'Kazakhstan': ['カザフスタン'], 'Cyprus': ['キプロス'], 'Greece': ['ギリシャ'],
  'Croatia': ['クロアチア'], 'Kosovo': ['コソボ'], 'San Marino': ['サンマリノ'], 'Gibraltar': ['ジブラルタル'], 'Georgia': ['ジョージア'], 'Switzerland': ['スイス'],
  'Sweden': ['スウェーデン'], 'Scotland': ['スコットランド'], 'Spain': ['スペイン'], 'Slovakia': ['スロバキア'], 'Slovenia': ['スロベニア'], 'Serbia': ['セルビア'],
  'Czechia': ['チェコ'], 'Denmark': ['デンマーク'], 'Turkey': ['トルコ'], 'Germany': ['ドイツ'], 'Norway': ['ノルウェー'], 'Hungary': ['ハンガリー'],
  'Finland': ['フィンランド'], 'Faroe Islands': ['フェロー諸島'], 'France': ['フランス'], 'Bulgaria': ['ブルガリア'], 'Belarus': ['ベラルーシ'], 'Belgium': ['ベルギー'],
  'Bosnia-Herzegovina': ['ボスニア・ヘルツェゴビナ'], 'Portugal': ['ポルトガル'], 'Poland': ['ポーランド'], 'Malta': ['マルタ'], 'Moldova': ['モルドバ'],
  'Montenegro': ['モンテネグロ'], 'Latvia': ['ラトビア'], 'Lithuania': ['リトアニア'], 'Liechtenstein': ['リヒテンシュタイン'], 'Luxembourg': ['ルクセンブルク'],
  'Romania': ['ルーマニア'], 'Northern Ireland': ['北アイルランド'], 'North Macedonia': ['北マケドニア'],
};
