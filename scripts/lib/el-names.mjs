// Team names as Greek broadcasters (Magenta Sport GR, Novasports) write them, keyed by the fixture feeds' names.
// Read 2026-12-27 by pairing their titles' scores and dates with the fixtures, then checked by eye; a few
// unseen teams added by hand. normalize() spells Greek in Latin letters, so these match titles as written.
// Used as `aliases` on the Greek sources only.
export const EL_NAMES = {
  // LaLiga
  'Athletic Club': ['Αθλέτικ Μπιλμπάο', 'Μπιλμπάο'], 'CA Osasuna': ['Οσασούνα'], 'Club Atlético de Madrid': ['Ατλέτικο Μαδρίτης', 'Ατλέτικο'],
  'Deportivo Alavés': ['Αλαβές'], 'Elche CF': ['Έλτσε'], 'FC Barcelona': ['Μπαρτσελόνα'], 'Getafe CF': ['Χετάφε'], 'Levante UD': ['Λεβάντε'],
  'Málaga CF': ['Μάλαγα'], 'RC Celta de Vigo': ['Θέλτα'], 'RC Deportivo La Coruña': ['Λα Κορούνια', 'Ντεπορτίβο'], 'RCD Espanyol de Barcelona': ['Εσπανιόλ'],
  'Rayo Vallecano de Madrid': ['Ράγιο Βαγεκάνο', 'Ράγιο'], 'Real Betis Balompié': ['Μπέτις'], 'Real Madrid CF': ['Ρεάλ Μαδρίτης', 'Ρεάλ'],
  'Real Racing Club de Santander': ['Σανταντέρ', 'Ράσινγκ Σανταντέρ'], 'Real Sociedad de Fútbol': ['Ρεάλ Σοσιεδάδ', 'Σοσιεδάδ'], 'Sevilla FC': ['Σεβίλλη'],
  'Valencia CF': ['Βαλένθια'], 'Villarreal CF': ['Βιγιαρεάλ'],
  // Serie A
  'AC Milan': ['Μίλαν'], 'AC Monza': ['Μόντσα'], 'ACF Fiorentina': ['Φιορεντίνα'], 'AS Roma': ['Ρόμα'], 'Atalanta BC': ['Αταλάντα'], 'Bologna FC 1909': ['Μπολόνια'],
  'Cagliari Calcio': ['Κάλιαρι'], 'Como 1907': ['Κόμο'], 'FC Internazionale Milano': ['Ίντερ'], 'Frosinone Calcio': ['Φροζινόνε'], 'Genoa CFC': ['Τζένοα'],
  'Juventus FC': ['Γιουβέντους'], 'Parma Calcio 1913': ['Πάρμα'], 'SS Lazio': ['Λάτσιο'], 'SSC Napoli': ['Νάπολι'], 'Torino FC': ['Τορίνο'], 'US Lecce': ['Λέτσε'],
  'US Sassuolo Calcio': ['Σασουόλο'], 'Udinese Calcio': ['Ουντινέζε'], 'Venezia FC': ['Βενέτσια'],
  // Premier League
  'Arsenal FC': ['Άρσεναλ'], 'Aston Villa FC': ['Άστον Βίλα'], 'AFC Bournemouth': ['Μπόρνμουθ'], 'Brentford FC': ['Μπρέντφορντ'], 'Brighton & Hove Albion FC': ['Μπράιτον'],
  'Chelsea FC': ['Τσέλσι'], 'Coventry City FC': ['Κόβεντρι'], 'Crystal Palace FC': ['Κρίσταλ Πάλας'], 'Everton FC': ['Έβερτον'], 'Fulham FC': ['Φούλαμ'],
  'Hull City AFC': ['Χαλ'], 'Ipswich Town FC': ['Ίπσουιτς'], 'Leeds United FC': ['Λιντς'], 'Liverpool FC': ['Λίβερπουλ'],
  'Manchester City FC': ['Μάντσεστερ Σίτι', 'Μάντσεστερ Σ.', 'Σίτι'], 'Manchester United FC': ['Μάντσεστερ Γιουνάιτεντ', 'Μάντσεστερ Γ.', 'Γιουνάιτεντ'],
  'Newcastle United FC': ['Νιουκάστλ'], 'Nottingham Forest FC': ['Νότιγχαμ Φόρεστ', 'Νότιγχαμ'], 'Sunderland AFC': ['Σάντερλαντ'], 'Tottenham Hotspur FC': ['Τότεναμ'],
  // Champions League (football-data names)
  'Borussia Dortmund': ['Ντόρτμουντ', 'Μπορούσια Ντόρτμουντ'], 'Club Brugge KV': ['Μπριζ', 'Κλαμπ Μπριζ'], 'FC Bayern München': ['Μπάγερν Μονάχου', 'Μπάγερν'],
  'FC Porto': ['Πόρτο'], 'FK Bodø/Glimt': ['Μπόντο Γκλιμτ', 'Μπόντο'], 'FK Shakhtar Donetsk': ['Σαχτάρ Ντόνετσκ', 'Σαχτάρ'], 'Fenerbahçe SK': ['Φενερμπαχτσέ'],
  'Feyenoord Rotterdam': ['Φέγενορντ'], 'Galatasaray SK': ['Γαλατασαράι'], 'LASK Linz': ['ΛΑΣΚ Λιντζ', 'ΛΑΣΚ'], 'Lille OSC': ['Λιλ'], 'PAE AEK': ['ΑΕΚ'],
  'PSV': ['Αϊντχόφεν', 'PSV'], 'Paris Saint-Germain FC': ['Παρί Σεν Ζερμέν', 'Παρί Σ. Ζ.', 'Παρί'], 'RB Leipzig': ['Λειψία'], 'Racing Club de Lens': ['Λανς'],
  'SK Slavia Praha': ['Σλάβια Πράγας', 'Σλάβια'], 'Sabah FK': ['Σαμπά Μπακού', 'Σαμπά'], 'Sporting Clube de Portugal': ['Σπόρτινγκ'], 'VfB Stuttgart': ['Στουτγκάρδη'],
  'Viking FK': ['Βίκινγκ'], 'ŠK Slovan Bratislava': ['Σλόβαν Μπρατισλάβας', 'Σλόβαν'],
  // Europa League (Highlightly's short names)
  '1899 Hoffenheim': ['Χόφενχαϊμ'], 'AZ Alkmaar': ['Αλκμάαρ', 'Άλκμααρ'], 'Anderlecht': ['Άντερλεχτ'], 'Ararat-Armenia': ['Αραράτ'], 'Bayer Leverkusen': ['Μπάγερ Λεβερκούζεν', 'Λεβερκούζεν'],
  'Benfica': ['Μπενφίκα'], 'Besiktas': ['Μπεσίκτας'], 'Bournemouth': ['Μπόρνμουθ'], 'Celje': ['Τσέλιε'], 'Celtic': ['Σέλτικ'], 'Crystal Palace': ['Κρίσταλ Πάλας'],
  'Dinamo Zagreb': ['Ντιναμό Ζάγκρεμπ', 'Ντιναμό Ζ.'], 'Ferencvárosi TC': ['Φερεντσβάρος'], 'Hapoel Beer Sheva': ['Χάποελ Μπερ Σεβά', 'Χάποελ Μπέρ Σέβα'],
  'Jagiellonia': ['Γιαγκιελόνια'], 'Juventus': ['Γιουβέντους'], 'Lech Poznan': ['Λεχ Πόζναν'], 'Levski Sofia': ['Λέφσκι Σόφιας', 'Λέφσκι'], 'Lillestrøm': ['Λίλεστρομ'],
  'Lyon': ['Λυών'], 'Marseille': ['Μαρσέιγ'], 'NEC Nijmegen': ['Ναϊμέγκεν'], 'OFI Crete': ['ΟΦΗ'], 'Olympiakos Piraeus': ['Ολυμπιακός'], 'Omonia Nicosia': ['Ομόνοια'],
  'Plzen': ['Βικτόρια Πλζεν', 'Πλζεν'], 'RB Salzburg': ['Σάλτσμπουργκ'], 'Real Sociedad': ['Ρεάλ Σοσιεδάδ', 'Σοσιεδάδ'], 'Rennes FC': ['Ρεν'], 'Sparta Praha': ['Σπάρτα Πράγας', 'Σπάρτα'],
  'Sturm Graz': ['Στούρμ Γκρατς', 'Στουρμ Γκρατς'], 'Sunderland': ['Σάντερλαντ'], 'Torreense': ['Τορεένσε'], 'Union Saint-Gilloise': ['Ουνιόν Σεν-Ζιλουάζ', 'Ουνιόν Σ. Ζ.', 'Ουνιόν'],
  'Celta de Vigo': ['Θέλτα'], 'Trabzonspor': ['Τραμπζονσπόρ'], 'PAOK': ['ΠΑΟΚ'], 'Rangers FC': ['Ρέιντζερς'], 'Maccabi Tel Aviv': ['Μακάμπι Τελ Αβίβ'],
  'FK Crvena zvezda': ['Ερυθρός Αστέρας'], 'Dynamo Kyiv': ['Ντιναμό Κιέβου'], 'FC Midtjylland': ['Μίντιλαντ'], 'FC Twente': ['Τβέντε'], 'Heart of Midlothian': ['Χαρτς'],
  'Pafos FC': ['Πάφος'], 'Qarabağ FK': ['Καραμπάγκ', 'Καραμπάχ'], 'Universitatea Craiova': ['Κραϊόβα'], 'HNK Hajduk Split': ['Χάιντουκ Σπλιτ'], 'FC Thun': ['Τουν'],
  'KuPS': ['Κουόπιο'], 'Kauno Žalgiris': ['Κάουνο Ζαλγκίρις'], 'Lincoln Red Imps': ['Λίνκολν Ρεντ Ιμπς'], 'Aarhus GF': ['Άαρχους'], 'St. Truiden': ['Σεντ Τρούιντεν'],
  'Mjällby AIF': ['Μιάλμπι'], 'CSKA Sofia': ['ΤΣΣΚΑ Σόφιας'], 'Kairat Almaty': ['Καϊράτ Αλμάτι', 'Καϊράτ'],
  // Nations League
  'Albania': ['Αλβανία'], 'Andorra': ['Ανδόρα'], 'Armenia': ['Αρμενία'], 'Austria': ['Αυστρία'], 'Azerbaijan': ['Αζερμπαϊτζάν'], 'Belarus': ['Λευκορωσία'], 'Belgium': ['Βέλγιο'],
  'Bosnia & Herzegovina': ['Βοσνία', 'Βοσνία-Ερζεγοβίνη'], 'Bulgaria': ['Βουλγαρία'], 'Croatia': ['Κροατία'], 'Cyprus': ['Κύπρος'], 'Czech Republic': ['Τσεχία'], 'Denmark': ['Δανία'],
  'England': ['Αγγλία'], 'Estonia': ['Εσθονία'], 'Faroe Islands': ['Νησιά Φερόε', 'Ν.Φερόε', 'Φερόε'], 'Finland': ['Φινλανδία'], 'France': ['Γαλλία'], 'Georgia': ['Γεωργία'],
  'Germany': ['Γερμανία'], 'Gibraltar': ['Γιβραλτάρ'], 'Greece': ['Ελλάδα'], 'Hungary': ['Ουγγαρία'], 'Iceland': ['Ισλανδία'], 'Israel': ['Ισραήλ'], 'Italy': ['Ιταλία'],
  'Kazakhstan': ['Καζακστάν'], 'Kosovo National Team': ['Κόσοβο'], 'Latvia': ['Λετονία'], 'Liechtenstein': ['Λιχτενστάιν'], 'Lithuania': ['Λιθουανία'], 'Luxembourg': ['Λουξεμβούργο'],
  'Malta': ['Μάλτα'], 'Moldova': ['Μολδαβία'], 'Montenegro': ['Μαυροβούνιο'], 'Netherlands': ['Ολλανδία'], 'North Macedonia': ['Βόρεια Μακεδονία', 'Β. Μακεδονία', 'Β.Μακεδονία'],
  'Northern Ireland': ['Βόρεια Ιρλανδία', 'Β. Ιρλανδία'], 'Norway': ['Νορβηγία'], 'Poland': ['Πολωνία'], 'Portugal': ['Πορτογαλία'], 'Republic of Ireland': ['Ιρλανδία'],
  'Romania': ['Ρουμανία'], 'San Marino': ['Σαν Μαρίνο'], 'Scotland': ['Σκωτία'], 'Serbia': ['Σερβία'], 'Slovakia': ['Σλοβακία'], 'Slovenia': ['Σλοβενία'], 'Spain': ['Ισπανία'],
  'Sweden': ['Σουηδία'], 'Switzerland': ['Ελβετία'], 'Turkey': ['Τουρκία'], 'Ukraine': ['Ουκρανία'], 'Wales': ['Ουαλία'],
};
