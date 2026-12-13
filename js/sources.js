// Zoznam zdrojov a overených čísel.
// status: "full"     = overené v plnom texte pôvodného zdroja
//         "abstract" = overené v abstrakte (plný text nebol dostupný)
//         "unverified" = NEOVERENÉ – v appke sa používa len s upozornením alebo vôbec
// Overované: 2026-12-12 cez PubMed / PubMed Central (NCBI E-utilities) a EFSA PDF.

export const SOURCES = {
  whoSalt: {
    cite: 'WHO. Salt reduction – fact sheet (2023). Dospelí: menej ako 2000 mg sodíka denne = menej ako 5 g soli. Vychádza z WHO Guideline: Sodium intake for adults and children (2012).',
    url: 'https://www.who.int/news-room/fact-sheets/detail/salt-reduction',
  },
  whoDiet: {
    cite: 'WHO. Healthy diet – fact sheet. „No more than 10% of total energy intake should come from saturated fat.“ Vychádza z WHO Guideline: Saturated fatty acid and trans-fatty acid intake for adults and children (2023).',
    url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
  },
  who2020: {
    cite: 'Bull FC, et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. Br J Sports Med. 2020;54(24):1451-1462.',
    doi: '10.1136/bjsports-2020-102955',
    pmid: '33239350',
  },
  acsm2026: {
    cite: 'Currier BS, et al. American College of Sports Medicine Position Stand. Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews. Med Sci Sports Exerc. 2026;58(4):851-872.',
    doi: '10.1249/MSS.0000000000003897',
    pmid: '41843416',
  },
  schoenfeld2018: {
    cite: 'Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? Implications for daily protein distribution. J Int Soc Sports Nutr. 2018;15:10.',
    doi: '10.1186/s12970-018-0215-1',
    pmid: '29497353',
  },
  morton2018: {
    cite: 'Morton RW, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. Br J Sports Med. 2018;52(6):376-384.',
    doi: '10.1136/bjsports-2017-097608',
    pmid: '28698222',
  },
  mifflin1990: {
    cite: 'Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241-247.',
    doi: '10.1093/ajcn/51.2.241',
    pmid: '2305711',
  },
  efsa2017: {
    cite: 'EFSA. Dietary Reference Values for nutrients – Summary report. EFSA Supporting Publications 2017:e15121.',
    doi: '10.2903/sp.efsa.2017.e15121',
  },
  mcnulty2020: {
    cite: 'McNulty KL, et al. The Effects of Menstrual Cycle Phase on Exercise Performance in Eumenorrheic Women: A Systematic Review and Meta-Analysis. Sports Med. 2020;50(10):1813-1827.',
    doi: '10.1007/s40279-020-01319-3',
    pmid: '32661839',
  },
  dumoulin2018: {
    cite: 'Dumoulin C, et al. Pelvic floor muscle training versus no treatment, or inactive control treatments, for urinary incontinence in women. Cochrane Database Syst Rev. 2018;10:CD005654.',
    doi: '10.1002/14651858.CD005654.pub4',
    pmid: '30288727',
  },
  woodley2020: {
    cite: 'Woodley SJ, et al. Pelvic floor muscle training for preventing and treating urinary and faecal incontinence in antenatal and postnatal women. Cochrane Database Syst Rev. 2020;5:CD007471.',
    doi: '10.1002/14651858.CD007471.pub4',
    pmid: '32378735',
  },
  zourdos2016: {
    cite: 'Zourdos MC, et al. Novel Resistance Training-Specific Rating of Perceived Exertion Scale Measuring Repetitions in Reserve. J Strength Cond Res. 2016;30(1):267-275.',
    doi: '10.1519/JSC.0000000000001049',
    pmid: '26049792',
  },
  eu1169: {
    cite: 'Nariadenie Európskeho parlamentu a Rady (EÚ) č. 1169/2011 o poskytovaní informácií o potravinách spotrebiteľom, príloha XIV (konverzné koeficienty) a príloha XV (poradie údajov).',
    url: 'https://eur-lex.europa.eu/legal-content/SK/TXT/?uri=CELEX:32011R1169',
  },
  aasm2015: {
    cite: 'Watson NF, et al. Recommended Amount of Sleep for a Healthy Adult: A Joint Consensus Statement of the AASM and SRS. Sleep. 2015;38(6):843-844.',
    doi: '10.5665/sleep.4716',
    pmid: '26039963',
  },
};

// Pravidlá a čísla, ktoré appka používa. Každé má zdroj a stav overenia.
export const RULES = [
  { area: 'Výživa', text: 'Soľ: dospelí menej ako 5 g denne (menej ako 2000 mg sodíka). Appka to zobrazuje ako horný limit.', src: 'whoSalt', status: 'full' },
  { area: 'Výživa', text: 'Nasýtené tuky: najviac 10 % celkového energetického príjmu. Appka počíta gramy z cieľa energie (10 % ÷ 9 kcal/g).', src: 'whoDiet', status: 'full' },
  { area: 'Pohyb', text: 'Dospelí: 150–300 min aeróbnej aktivity strednej intenzity alebo 75–150 min vysokej intenzity týždenne (alebo kombinácia).', src: 'who2020', status: 'full' },
  { area: 'Pohyb', text: 'Prepočet kardia: 1 min vysokej intenzity sa počíta ako 2 min strednej (odvodené z rozsahov 150–300 min stredná vs. 75–150 min vysoká a „ekvivalentná kombinácia“).', src: 'who2020', status: 'full' },
  { area: 'Pohyb', text: 'Posilňovanie všetkých veľkých svalových skupín strednej alebo vyššej intenzity aspoň 2 dni v týždni.', src: 'who2020', status: 'full' },
  { area: 'Pohyb', text: 'Tehotné a ženy po pôrode bez kontraindikácií: aspoň 150 min aktivity strednej intenzity týždenne, kombinácia aeróbnych a posilňovacích aktivít.', src: 'who2020', status: 'full' },
  { area: 'Panvové dno', text: 'V tehotenstve môže byť tréning panvového dna robený denne na zníženie rizika úniku moču.', src: 'who2020', status: 'full' },
  { area: 'Panvové dno', text: 'Tréning panvového dna lieči alebo zlepšuje príznaky všetkých typov úniku moču u žien.', src: 'dumoulin2018', status: 'abstract' },
  { area: 'Panvové dno', text: 'Štruktúrovaný tréning panvového dna v skorom tehotenstve u žien bez úniku moču môže predísť jeho vzniku neskoro v tehotenstve a po pôrode.', src: 'woodley2020', status: 'abstract' },
  { area: 'Silový tréning', text: 'Sila: ťažšie záťaže (≥ 80 % 1RM), celý rozsah pohybu, 2–3 série, cvik na začiatku tréningu, ≥ 2 tréningy týždenne.', src: 'acsm2026', status: 'full' },
  { area: 'Silový tréning', text: 'Svalová hmota: vyšší objem (≥ 10 sérií na svalovú skupinu týždenne, závislosť od dávky). Zlepšenie aj pri kruhovom tréningu a tréningu s gumami.', src: 'acsm2026', status: 'full' },
  { area: 'Silový tréning', text: 'Tréning do zlyhania, typ vybavenia ani periodizácia výsledky konzistentne neovplyvnili – cvičiť sa dá doma aj v posilňovni.', src: 'acsm2026', status: 'full' },
  { area: 'Záťaž podľa pocitu', text: 'Náročnosť série sa hodnotí počtom opakovaní v zálohe (RIR, 0 = už by som nezvládla ďalšie).', src: 'zourdos2016', status: 'abstract' },
  { area: 'Záťaž podľa pocitu', text: 'Úprava záťaže podľa energie a spánku (ľahší / bežný / plný deň) je PRAVIDLO APPKY, nie výsledok konkrétnej štúdie.', src: null, status: 'unverified' },
  { area: 'Cyklus a tréning', text: 'Výkon môže byť v skorej folikulárnej fáze znížený len zanedbateľne; všeobecné odporúčania podľa fázy cyklu sa nedajú stanoviť, odporúča sa individuálny prístup. Appka preto tréning podľa fázy neriadi.', src: 'mcnulty2020', status: 'abstract' },
  { area: 'Energia', text: 'Pokojový výdaj (Mifflin-St Jeor), ženy: 10 × hmotnosť (kg) + 6,25 × výška (cm) − 5 × vek (r) − 161.', src: 'mifflin1990', status: 'abstract' },
  { area: 'Energia', text: 'Celkový výdaj = pokojový výdaj × PAL. EFSA používa PAL 1,4 (sedavý), 1,6 (stredne aktívny), 1,8 (aktívny), 2,0 (veľmi aktívny). EFSA sama počíta pokojový výdaj inou rovnicou (Henry 2005) – kombinácia s Mifflin-St Jeor je odhad.', src: 'efsa2017', status: 'full' },
  { area: 'Bielkoviny', text: 'Pri silovom tréningu nad ~1,62 g/kg/deň (95 % CI 1,03–2,20) už ďalšie zvyšovanie neprinieslo väčší prírastok svalovej hmoty. Bod zlomu nebol štatisticky významný (p = 0,079).', src: 'morton2018', status: 'full' },
  { area: 'Bielkoviny', text: 'Rozloženie počas dňa: cieľ 0,4 g/kg v jednom jedle, aspoň 4 jedlá, spolu min. 1,6 g/kg/deň (horná hranica ~0,55 g/kg/jedlo). Appka ukazuje bielkoviny pri každom jedle.', src: 'schoenfeld2018', status: 'abstract' },
  { area: 'Bielkoviny', text: 'Referenčný príjem (PRI) pre dospelých: 0,83 g/kg/deň.', src: 'efsa2017', status: 'full' },
  { area: 'Makroživiny', text: 'Sacharidy 45–60 % energie, tuky 20–35 % energie, vláknina 25 g/deň (dospelí).', src: 'efsa2017', status: 'full' },
  { area: 'Potraviny', text: 'Kontrola údajov z obalu: energia = 4 kcal/g sacharidy + 4 kcal/g bielkoviny + 9 kcal/g tuky + 2 kcal/g vláknina (ďalšie zložky ako polyoly alebo alkohol majú iné koeficienty). Pri veľkom rozdiele appka upozorní na možný preklep.', src: 'eu1169', status: 'full' },
  { area: 'Voda', text: 'Primeraný celkový príjem vody, ženy: 2,0 l/deň (tehotenstvo 2,3 l/deň), vrátane vody z jedla.', src: 'efsa2017', status: 'full' },
  { area: 'Spánok', text: 'Dospelí by mali spať pravidelne 7 a viac hodín denne. Plný text sa zatiaľ nepodarilo prečítať.', src: 'aasm2015', status: 'unverified' },
];

export const STATUS_LABEL = {
  full: 'Overené v plnom texte',
  abstract: 'Overené v abstrakte',
  unverified: 'NEOVERENÉ',
  setting: 'Tvoje nastavenie',
};

// Nastaviteľné parametre, podľa ktorých appka plánuje cvičenie a stravu.
// Predvolená hodnota pochádza z overeného zdroja. Používateľka ju môže prepísať
// vlastným tipom (Viac → Pravidlá a moje tipy) – vtedy sa zobrazí jej zdroj.
// min/max chránia len pred preklepom, nie sú to odporúčania.
export const PARAMS = {
  cardioMinWeek:     { label: 'Kardio (stredná intenzita) za týždeň', unit: 'min', def: 150, min: 0, max: 1500, src: 'who2020', status: 'full', area: 'Cvičenie' },
  strengthDaysWeek:  { label: 'Silový tréning – dní v týždni', unit: 'dni', def: 2, min: 0, max: 7, src: 'who2020', status: 'full', area: 'Cvičenie' },
  setsPerMuscleWeek: { label: 'Série na svalovú skupinu za týždeň', unit: 'sérií', def: 10, min: 0, max: 40, src: 'acsm2026', status: 'full', area: 'Cvičenie' },
  proteinMealGPerKg: { label: 'Bielkoviny v jednom jedle', unit: 'g/kg/jedlo', def: 0.4, min: 0.2, max: 0.8, src: 'schoenfeld2018', status: 'abstract', area: 'Výživa' },
  proteinGPerKg:     { label: 'Bielkoviny', unit: 'g/kg/deň', def: 1.6, min: 0.5, max: 3.5, src: 'morton2018', status: 'full', area: 'Výživa' },
  carbPctMin:        { label: 'Sacharidy – minimum', unit: '% energie', def: 45, min: 0, max: 100, src: 'efsa2017', status: 'full', area: 'Výživa' },
  carbPctMax:        { label: 'Sacharidy – maximum', unit: '% energie', def: 60, min: 0, max: 100, src: 'efsa2017', status: 'full', area: 'Výživa' },
  fatPctMin:         { label: 'Tuky – minimum', unit: '% energie', def: 20, min: 0, max: 100, src: 'efsa2017', status: 'full', area: 'Výživa' },
  fatPctMax:         { label: 'Tuky – maximum', unit: '% energie', def: 35, min: 0, max: 100, src: 'efsa2017', status: 'full', area: 'Výživa' },
  fiberG:            { label: 'Vláknina', unit: 'g/deň', def: 25, min: 0, max: 100, src: 'efsa2017', status: 'full', area: 'Výživa' },
  saltMaxG:          { label: 'Soľ – najviac', unit: 'g/deň', def: 5, min: 1, max: 15, src: 'whoSalt', status: 'full', area: 'Výživa' },
  satFatPctMax:      { label: 'Nasýtené tuky – najviac', unit: '% energie', def: 10, min: 3, max: 20, src: 'whoDiet', status: 'full', area: 'Výživa' },
  waterL:            { label: 'Voda (celkovo, aj z jedla)', unit: 'l/deň', def: 2.0, min: 0.5, max: 6, src: 'efsa2017', status: 'full', area: 'Výživa' },
  kcalOffset:        { label: 'Úprava cieľa energie (+/−)', unit: 'kcal/deň', def: 0, min: -1500, max: 1500, src: null, status: 'setting', area: 'Výživa' },
  sleepH:            { label: 'Spánok – minimum', unit: 'h', def: 7, min: 4, max: 12, src: 'aasm2015', status: 'unverified', area: 'Zdravie' },
};

export const TIP_AREAS = ['Všeobecné', 'Cvičenie', 'Výživa', 'Zdravie'];
