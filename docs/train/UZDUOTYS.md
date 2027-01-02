# TRAIN užduotys

Būsenos: `[ ]` nepradėta, `[~]` daroma, `[x]` savininko patvirtinta. Viena užduotis – viena šaka. Vienu metu daroma viena užduotis.

## 0 etapas. Pagrindas

### [x] TR-0.1 Karkasas: pašalinti EAT, palikti bendrą pagrindą
Saugykla yra `eatntrain` 0.1 karkaso kopija. Reikia tvarkingos tuščios TRAIN programos.

Pašalinti:
- EAT ekranus: visą `app/(tabs)/`;
- EAT dokumentus: `docs/SPEC.md`, `docs/UZDUOTYS.md`, `docs/SPRENDIMAI.md`, `docs/ekranvaizdziai/`. Prieš trinant, karkaso techninius sprendimus (Expo, TypeScript, testų įrankių versijos, `web.output`, šrifto dydis) perkelti į `docs/train/SPRENDIMAI.md`;
- EAT tekstus iš `src/i18n/lt.ts` ir tuos testus, kurie tikrina EAT ekranus;
- tuščius `src/domain/` ir `src/data/` (TRAIN naudoja `src/train/`).

Palikti:
- `src/components/`, `src/theme/`, bendrus būsenų tekstus (`states`) `src/i18n/lt.ts`;
- lint, testų, Playwright ir GitHub Actions konfigūraciją, bibliotekų versijas, `.gitignore`, `.env.example`, `supabase/`;
- `docs/train/`, `data/train/`, `src/train/__tests__/fixtures/`.

Sukurti:
- 5 tuščius ekranus `app/train/`: Šiandien, Treniruotė, Istorija, Pažanga, Nustatymai; apatinė juosta; `/` nukreipia į `/train`;
- tekstus `src/train/i18n/lt.ts`;
- pavadinimą „TRAIN“ ir `train` vietoj EATnTRAIN / `eatntrain` (`app.json`, `package.json`, `package-lock.json`, programos pavadinimas tekstuose);
- nuorodas į Supabase užduotį `.env.example` ir `scripts/db-types.mjs`: vietoj 0.3 – TR-0.4;
- TRAIN ekranų testus, ne silpnesnius už pašalintus EAT: 360 px be slinkimo į šoną, mygtukai bent 44 px, nenukirpti užrašai, šviesi ir tamsi tema.

**Baigta, kai:** `npm run check` ir `npm run test:e2e` praeina; `/` atidaro „Šiandien“; kode ir konfigūracijoje neliko EAT ekranų, tekstų ar nuorodų į ištrintus failus (minėti EAT galima tik `CLAUDE.md` ir `docs/train/` sujungimo aprašymuose).

### [x] TR-0.2 Ekranų eskizai su išgalvotais duomenimis
- Daugiausia dėmesio treniruotės ekranui pagal SPEC; jis spaudomas, bet duomenų nesaugo.
- Treniruotės ekranas: praėjusio karto skaičiai užpildyti iš anksto, varnelė serijai, svoris − / + arba ranka, laikmatis pažymėjus seriją, pratimo pridėjimas, keitimas ir perkėlimas, serijos tipas (apšilimas), pastaba, pabaigoje bendras RPE ir santrauka.
- Šiandien: pradėti iš rutinos arba tuščią, įrašyti bėgimą ar dviratį. Istorija: sąrašas ir viena treniruotė. Pažanga: pratimo grafikas ir savaitės serijos pagal raumenį. Nustatymai: pratimai, rutinos, poilsio laikas.
- Nedaryti: duomenų išsaugojimo, Supabase, Hevy importo, svorio siūlymų.
- Testas: 3 pratimų treniruotė 360 px lange, šviesia ir tamsia tema.
- **Baigta, kai:** savininkas išgalvotai „atlieka“ 3 pratimus ir patvirtina ekraną. Iki tol duomenų bazės nekurti.

### [x] TR-0.3 Paskelbimas ir iPhone galimybių bandymas
- Talpinimas: Cloudflare Workers Static Assets su GitHub integracija (kaip EAT), atskiras Worker `train`, kuriamas tik iš `main`. Viešas adresas rodo tik išgalvotus duomenis. Duomenų bazės dar nereikia.
- Nauja versija neužstringa: service worker'is, „Yra nauja versija – atnaujinti“ ne per treniruotę.
- Manifestas ir ikona; ekrano budėjimas, laikmatis užrakinus telefoną, garsas, vietinė saugykla, atidarymas lėktuvo režimu.
- Savininkas bando programą įdėjęs į pradžios ekraną (Nustatymai → „Telefono galimybių bandymas“: kas patikrinta programos, o ką patvirtina savininkas). Rezultatai su iOS versija – `docs/train/SPRENDIMAI.md`.
- **Baigta, kai:** žinoma, kas veikia tikrame telefone. Jei be ryšio neatsidaro, sustoti ir pasiūlyti kitą sprendimą.
- **Rezultatas (iOS 27.2.1):** viskas veikia, išskyrus garsą užrakintame telefone. Adresas: https://train.ntx-crm.workers.dev. Žr. `SPRENDIMAI.md`.

### [x] TR-0.4 Supabase ir prisijungimas
- Iš savininko: atskiras TRAIN Supabase projektas ES regione. Prieš tai paklausti, kiek aktyvių nemokamų projektų jis jau turi: riba – 2.
- Prisijungimas el. paštu, sesija išlieka; sukūrus savininko paskyrą, nauja registracija išjungiama.
- Bandymams – vietinė Supabase. Patikrinti, ar naujam projektui reikia aiškių `grant` teisių Data API.
- Sprendimai: prisijungimas el. paštu ir slaptažodžiu (ne nuoroda iš laiško); paskyrą savininkas susikuria pats; be ryšio neatjungti; migracijas į tikrą bazę taiko tik savininkas.
- Padaryta: konfigūracija, lentelė `train_profiles` su RLS (pritaikyta tikroje bazėje, eu-west-1), prisijungimo ekranas, atsijungimas, testai, Cloudflare kintamieji, bandymas telefone. Likęs patikrinimas: atidarymas be ryšio po ilgesnio laiko (savininkas patikrins).
- **Baigta, kai:** savininkas prisijungia telefone per HTTPS nuorodą, o RLS testas praeina.

## 1 etapas. Perėjimas nuo Hevy

### [x] TR-1.1 Duomenų modelis ir pratimai (K1, K2, K3)
- Lentelės pagal ARCHITEKTURA, RLS, `train_save_workout`, pradiniai pratimai iš `data/train/pratimai.csv`.
- Raumenų priskyrimą parodyti savininkui peržiūrėti.
- **Baigta, kai:** testai apima `null`, svetimo įrašo prijungimą, pakartotą siuntimą ir `revision` konfliktą.

### [x] TR-1.2 Hevy importas (H1)
- A dalis (bazė ir skaičiavimai): padaryta, sujungta (PR #10), migracija pritaikyta tikroje bazėje.
- B dalis (ekranai, siuntimas, tęsimas, atšaukimas, patikros lentelė, duomenų kopija, e2e): padaryta, sujungta (PR #11), patikrinta savininko tikru failu kompiuteryje.
- **Nepatikrinta iPhone programoje:** failo pasirinkimas, ekrano budėjimas importo metu, nebaigto importo juostelė po programos uždarymo. Kol neišbandyta, jų nelaikyti veikiančiais.
- Pirma testai su `src/train/__tests__/fixtures/hevy-pavyzdys.csv`. Tikrą failą savininkas įkelia per programos ekraną.
- **Baigta, kai:** peržiūros skaičiai sutampa su savininko turimais patikros skaičiais, o antras importas prideda 0 įrašų.

### [ ] TR-1.3 Rutinos ir istorija (K4, H2)
- Trys PR: **A** duomenų bazė ir skaičiavimai (migracija `20261219300000`, rodinys `train_history_summary`, funkcijos rutinoms ir pratimų nustatymams, testai) – padaryta, laukia peržiūros; **B** istorija (sąrašas, kalendorius, paieška, viena treniruotė, telefono kopija) – padaryta, laukia peržiūros (A sujungta, savininkas patvirtino `viskas_gerai = true`); **B** sujungta (PR #14), savininko iPhone telefone patikrinta, kad Istorija rodo tikras treniruotes (be ryšio dar nepatikrinta); **C** rutinos, pratimų nustatymai, eskizo atskyrimas, klaidų kodai – padaryta, laukia peržiūros. TR-1.3 lieka `[ ]`, kol savininkas praneš C bandymo telefone rezultatą.
- **Baigta, kai:** savininkas iš savo istorijos susikuria 3 rutinas ir randa bet kurią 2025 m. treniruotę.

### [ ] TR-1.4 Treniruotės registravimas, telefono saugykla ir siuntimo pagrindas (L1–L6, L8)
- Eilė PR (kiekvienas atskirai, be sujungimo be savininko žodžio): **1** telefono saugykla ir siuntimo pagrindas kartu – sujungta (PR #17); **2** tik skaitoma migracija `train_last_sets` – sujungta (PR #18), savininkas ją pritaikė tikroje bazėje; **3** Hevy dublikatai (laike persidengiančių pagal nutylėjimą neimportuoja, rodo sąrašą, kiekvieną galima pasirinkti; patikros lentelė praleistų nelaiko klaida) – sujungta (PR #19); **4** tikras treniruotės ekranas (prisijungus): pradėti iš rutinos ar tuščią, „Tęsti treniruotę“, pratimų ir serijų pridėjimas / šalinimas, serijos tipas, pastaba, skausmo žyma, laiko pratimai sekundėmis, praėjusio karto skaičiai, pabaigos ekranas (nepažymėtos serijos, pabaigos laikas po 30 min pertraukos, bendras RPE, pastaba), atšaukimas su atkūrimu 7 dienas, `storage.persist()` – sujungta (PR #20). **5** poilsio laikmatis, garsas ir ekrano budėjimas – sujungta (PR #21; iPhone garsas ir budėjimas dar nepatikrinti telefone); **6** pratimo keitimas (L6), pratimų tvarka „aukštyn / žemyn“, superserijos (sujungti / išskirti; poilsis po paskutinio superserijos pratimo), savas pratimas (pavadinimas ir tipas, veikia be ryšio, išsiunčiamas prieš treniruotę), serijų skaičius naujam pratimui kaip praėjusį kartą – padaryta, laukia peržiūros.
- Telefono saugykla (PR 1): atskira duomenų bazė `train-workouts`, įrašai pagal naudotojo ID; visi ID – UUID; aktyvi ir neišsiųstos treniruotės nedingsta pasibaigus ar atmetus sesiją, kitas naudotojas jų nemato ir nesiunčia; kelios neišsiųstos siunčiamos po vieną iš eilės, viena nesėkmė kitų nestabdo.
- Serveris nepriėmė (konfliktas, ištrinta, duomenų klaida) → treniruotė lieka telefone su užrašu „Serveris nepriėmė“, kodu ir kopijavimu; tyliai netrinama.
- Greiti paspaudimai įrašomi iš eilės; jei įrašas pavyksta po 1,5 s ribos, ekranas ir saugykla vėl sutampa. „✓“ rodoma tik iš saugyklos.
- Duomenų kopija įtraukia neišsiųstas treniruotes. Atnaujinimo juostelė nerodoma treniruotės metu ir po perkrovimo (būsena imama iš saugyklos). Nauja versija skaito senesnio formato neišsiųstą treniruotę.
- Treniruotės taisyklės: pabaigiant rodoma, kiek serijų nepažymėta; siunčiamos tik pažymėtos; be nė vienos pažymėtos serijos užbaigti negalima (tik atšaukti); atšaukta su pažymėtomis sąrašu 7 dienas telefone ir ją galima atkurti; jei nuo paskutinės pažymėtos serijos praėjo >30 min, siūloma tos serijos laiką laikyti pabaiga (galima keisti); skausmo žyma prie pratimo (stulpelis `pain` yra). Kardio lieka TR-1.6.
- Per aktyvią treniruotę laikyti ekraną budintį (Wake Lock, pakartotinai paprašyti grįžus į programą); nustatymuose galima išjungti.
- Poilsio pabaigoje paleisti garsą, kai ekranas atrakintas. Užrakintame telefone signalo nežadėti (iOS 27.2.1 jo neleido); po atrakinimo laikmatis rodo teisingą laiką (pagal pabaigos laiką).
- Paskutinių serijų skaičiai: `train_last_sets` atsisiunčiami iš anksto visiems savininko pratimams (veikia be ryšio ir pakeitus pratimą); dar neišsiųsta vietinė treniruotė laikoma naujesne už serverio.
- Bandymai: saugyklos ir dviejų langų bandymai vykdomi Chromium ir WebKit (WebKit – tik GitHub CI); privalomas bandymas „programa uždaroma iškart po varnelės – serija išlieka“.
- **Žinoma smulkmena (neištirta, tik užrašyta):** retai (apie 5 iš ~2400 bandymo bėgimų, daugiausia apkrautoje mašinoje) paspaudus „Į šiandien“ po treniruotės ekranas jau rodo „Šiandien“ su neišsiųstų sąrašu, bet naršyklės adresas dar 5 s lieka `/train/treniruote`. Duomenys saugūs. Nežinoma, ar tai Expo Router adreso atnaujinimo vėlavimas, ar programos klaida; prieš taisant reikia bandymo, kuris tai atkartotų (`workout-live.spec.ts` „finished with no connection“, eilutė su `toHaveURL(/\/train$/)`).
- **Žinoma smulkmena (neištirta, tik užrašyta, 2026-12-30):** `e2e-auth/unsent-session.spec.ts` pirmas testas („server refuses the saved session“) retkarčiais (apie 1 iš 8 vietoje, taip pat ir `main` šakoje be TR-1.9 pakeitimų) žlunga eilutėje `page.reload()` su `net::ERR_ABORTED; maybe frame was detached?`. Tai naršyklės persikrovimo lenktynės, ne kardio ar kitos programos klaida. Netirta.
- **Baigta, kai:** visa treniruotė atlikta tik TRAIN, o programą uždarius įpusėjus viskas išlieka.

### [ ] TR-1.5 Darbas be interneto ir sinchronizavimas (L7) — kodas ir testai baigti, **laukia savininko bandymo telefone** (`TR-1.5-telefono-bandymas.md`, A ir B dalys)
- Siuntimo pagrindas (viena treniruotė, būsena, neišsiųstų sąrašas, atsijungimo apsauga) perkeltas į TR-1.4. Čia lieka: eilė kitiems pakeitimams (rutinos, pratimai, taisymai), bendro `ScreenState` būsena „be ryšio“ (dabar yra tik tuščia, krovimosi ir klaidos), konflikto sprendimo ekranas (dviejų įrenginių pakeitimai), lėktuvo režimo bandymai.
- **Baigta, kai:** lėktuvo režimu pradėta, baigta ir po programos perkrovimo išsiųsta treniruotė serveryje yra vieną kartą; konflikto testas praeina.

### [ ] TR-1.6 Kardio, taisymas, tekstas, eksportas (C1, L9, L10, H3)

_Būsena: **kodas baigtas, laukia savininko bandymo telefone.** Visi 5 PR sujungti: PR 1 taisymas (#34), PR 2 ištrynimas ir atkūrimas (#35, #36), PR 3 kardio po fakto (#37), PR 4 treniruotės tekstas (#38), PR 5 eksportas CSV ir JSON (#39). Bandymo žingsniai: `TR-1.6-telefono-bandymas.md`, `TR-1.6-PR2-…`, `TR-1.6-PR3-…`, `TR-1.6-PR4-…`, `TR-1.6-PR5-telefono-bandymas.md`. Langelis `[x]` pažymimas, kai savininkas patvirtina bandymus. Kitos užduoties nepradėta._
- **Atmestos konflikto versijos atkūrimas (iš TR-1.5 PR 3).** Dabar atmestą treniruotės versiją (30 d. telefone) galima tik perskaityti ir nukopijuoti. Čia pridėti mygtuką „Atkurti“, kuris ją grąžina kaip treniruotę (kaip „Palikti abi“: nauji ID, pažymėta kaip kopija), nieko netyliai nepersirašant.
- **Baigta, kai:** JSON eksportas atkurtas tuščioje bazėje ir skaičiai sutampa.

#### Nestabilūs testai (užrašyta 2026-12-23, tirti atskirai)

Abu praėjo perleidus tik nepraėjusį CI darbą; kodo dėl jų nekeista, laiko limitai neilginti, kol nebus aiškios priežasties. Jei pasikartos – užrašyti čia dar vieną datą.

1. **`e2e/storage.spec.ts:37` „a ticked set is there after a reload and after the app is closed right after the tick“, tik `webkit`** (darbas `check`, `main` po PR #36, 2026-12-23). Klaida (9,0 s): `expect(locator).toBeVisible() failed – Locator: getByText('Būsena: saved') – Expected: visible – Timeout: 5000ms – Error: element(s) not found`, eilutė `start()` (`e2e/storage.spec.ts:14`). Kvietimo žurnale – `waiting for "http://localhost:8081/train/saugyklos-bandymas" navigation to finish… navigated to …`, t. y. puslapis dar pakrovinėjo, kai buvo spausta „Pradėti bandymo treniruotę“. Tos pačios specifikacijos kiti webkit testai praėjo. Įtarimas (neįrodytas): paspaudimas prieš tai, kai programa pasiruošusi; ar `start()` tikrai nelaukia pasiruošimo – reikia patikrinti.
2. **`e2e-auth/history.spec.ts:122` „2025 workout: year, month, workout = 3 taps; deleted ones, cardio on its own, and no made-up data“** (darbas `database`, PR #37 šaka, 2026-12-23). Klaida: `expect(locator).toBeVisible() failed – Locator: getByText('Atnaujinta ') – Expected: visible – Timeout: 20000ms – Error: element(s) not found`, eilutė 129 („history never showed "fresh"“). Vietoje du kartus ir pilnas rinkinys praėjo. Pirmas perleidimas nepasileido dėl CI mašinos Docker tinklo klaidos (`failed to start docker container "supabase_inbucket_train"… failed to set up container networking`), antras praėjo. Testas jau turi `diag(...)`, bet jo išvedimo CI žurnale nepasiėmėme – kitą kartą pirma pasižiūrėti jį.

3. **`e2e-auth/workout-structure.spec.ts:244` „an own exercise made with no connection: kept on the phone, sent once before the workout, no duplicates after a repeat“** (darbas `database`, `main` po PR #41 sujungimo, 2026-12-24; pats PR #41 tas pats testas praėjo). Klaida: `Test timeout of 180000ms exceeded` ir `browserContext.close: Protocol error (Target.disposeBrowserContext): Failed to find context with id …` (eilutė 309, `finally` bloke; tai pasekmė, ne priežastis – test užstrigo anksčiau). Kitus 137 testų praėjo (13,3 min). Kodo nekeista, laiko limitai neilginti; darbas paleistas iš naujo. Jei pasikartos – tirti, kuriame žingsnyje (prieš `finally`) testas stovi.

4. **`e2e/storage.spec.ts:28` „the storage is its own database, and every id is a UUID“, tik `webkit`** (darbas `check`, `main` po PR #42 sujungimo, 2026-12-24) – **tas pats simptomas kaip Nr. 1** (kitas testas tame pačiame faile). Klaida (10,1 s): `expect(locator).toBeVisible() failed – Locator: getByText('Būsena: saved') – Expected: visible – Error: element(s) not found`, eilutė `start()` (`e2e/storage.spec.ts:14`). Vadinasi, antras kartas per dvi dienas: `start()` paspaudžia „Pradėti bandymo treniruotę“ ir per 5 s „Būsena: saved“ neatsiranda tik naršyklėje `webkit`. Priežastis neįrodyta (įtarimas tas pats: paspaudimas, kol programa dar nepasiruošusi, nors `open()` laukia „Vartotojas: yra“). Kodo nekeista, laiko limitai neilginti; darbas paleistas iš naujo. Siūlau tirti atskirai (tai ne TR-2.1 darbas).

**Tyrimo išvada (2026-12-25, Nr. 1 ir Nr. 4).** Priežastis **programoje**, ne vien teste: WebKit pirmo apsilankymo metu jau rodo `navigator.serviceWorker.controller`, kai pirmasis worker pasiekia „installed“, todėl `pwa.web.ts` palaikė tai „nauja versija“ ir `controllerchange` metu pats perkrovė puslapį ~1,2 s po pirmo atidarymo; paspaudimas tuo metu dingdavo. Įrodymas: žurnalas (`APP reload() called by controllerchange`), webkit su service worker 27 nesėkmės iš 600 bandymų, su užblokuotu – 0 iš 600; chromium 0. **Pataisyta PR #44** (laukia sujungimo): 150× matavimas po pataisos – be apkrovos 0 iš 1460, su apkrova 1 iš 1460 (kitas simptomas, žr. Nr. 5).

5. **`e2e/storage.spec.ts:75` „a slow storage …“, tik `webkit`, tik su pilna procesoriaus apkrova** (diagnostinis paleidimas po PR #44 pataisos, 2026-12-25): `getByText('Būsena: slow')` nepasirodė per 10 s. Tai ne pirmo atidarymo perkrovimas. Būsena „slow“ rodoma tik trumpą langą (nuo 1,5 s iki rašymo pabaigos, kai kiekviena saugyklos operacija trunka 1,8 s), todėl testas gali jos nepagauti, kai naršyklė sustoja. Tai testo jautrumas, ne įrodyta programos klaida; taisyti atskirame testų PR (ilgesnė užlaikymo trukmė, kad „slow“ truktų sekundes).

**PR B matavimas (2026-12-25, CI, 4 branduoliai; „be apkrovos“ ir „su apkrova“ = visi branduoliai užimti `yes`):**

| Kas | Bandymų (kiekviena apkrova) | Be apkrovos | Su apkrova |
|---|---|---|---|
| `storage.spec` (7 testai × chromium ir webkit, 40×) + „Pradėti“ (150×) + „Pažymėti“ ir `goto` (150×), po PR B | 1460 | **0** | **0** |
| Nr. 2 `history.spec` „2025 workout…“ (:122), 60× | 60 | 1 | 10 |
| `history.spec` „a failed second page…“ (kitas testas, naujas vartotojas), 60× | 60 | 2 (1 + 1 praleistas po :122 kritimo, nes `serial`) | 11 (1 + 10 praleista) |
| Nr. 3 `workout-structure` „an own exercise…“, 60× (po `closeContext`) | 60 | 3 | 7 |

- **Nr. 1, Nr. 4, Nr. 5: išspręsta** (PR #44 + PR B): 0 iš 1460 abiem apkrovomis.
- **Nr. 2 nėra išspręstas.** Pastaba: anksčiau diagnostikoje per klaidą matavau kitą istorijos testą (:266); tikrasis Nr. 2 yra :122. Nesėkmės: istorijos ekranas „Atnaujinta“ nepasirodo per 20 s; žurnalas rodo, kad pirmas `train_history_summary` atsakymas ateina po **~8,3–8,6 s** (arba `train_last_sets` po ~8,0 s), kai sveikoje bazėje tas pats užklausa trunka ~0,1 s (SPRENDIMAI, TR-1.3 matavimas). Tai pastovi ~8 s pauzė, ne atsitiktinė; priežastis nežinoma (CI bazė, tinklas ar programa). Lokaliai su apkrova (12×) nepasikartojo.
- **Nr. 3 nėra išspręstas.** `closeContext` (unrouteAll, setOffline(false)) poveikio neturėjo. Hangai dviejų rūšių: `browserContext.close` (kartais „Failed to find context“) ir `locator.click: Test ended` paties testo viduryje (3 × su apkrova), t. y. naršyklė/puslapis užstringa ir 3 min. Lokaliai 40/40 praėjo. Ar tai CI naršyklės užšalimas, ar puslapio ciklas, neįrodyta.

**Nr. 2 – sunkūs duomenų testai dabar paleidžiami atskirame Playwright projekte `heavy` paskutiniai (`playwright.auth.config.ts`: `history`, `progress-88`, `export-restore`; CI vykdo `--project=main`, o po jo atskirame žingsnyje `--project=heavy` su `if: always()`, todėl sunkiųjų rezultatas matomas net kai `main` testas nukrito), kad jų kūrimas ir trynimas neapkrautų bazės kitiems testams.** Laukimo laikai nepailginti.

**Nr. 6 (naujas, 2026-12-26): `workout-live.spec.ts` „finished with no connection: it waits on the phone…“ (:250).** Vieną kartą iš 5 pilnų CI paleidimų nukrito `expect(getByText('Neišsiųstos treniruotės')).toBeVisible()` (:267, numatytasis 5 s) iškart po „Atlikta / Šiandien“. **Tai ne Nr. 3 atvejis:** čia užklausa `train_save_workout` visą laiką nutraukiama (`route.abort`), todėl treniruotė negali būti išsiųsta ir sąrašas turi būti ekrane; „jau išsiųsta“ paaiškinimas netinka. Priežastis nežinoma (gali būti lėtas piešimas po skirtuko pakeitimo apkrovos metu); neištirta, testas nekeistas.

**Nr. 2: žinoma, CI apkrova (savininko sprendimas 2026-12-25: daugiau netirti).** Pauzė – DB 8 s riba po sunkių testų su visų branduolių apkrova; ne programos klaida, ne naršyklės užraktas. Diagnostikos ratas, ką sužinota:

- Pastovi ~8 s pauzė sutampa su **duomenų bazės riba**: vietinėje (ir Supabase numatytoje) bazėje rolė `authenticated` turi `statement_timeout = 8s`, o `authenticator` – `statement_timeout = 8s` ir `lock_timeout = 8s`. Užklausa, kuri ko nors laukia (užrakto ar kitos sunkios užklausos), po 8 s nutraukiama – tai atitinka žurnalo ~8,0–8,6 s. Tai ne naršyklės užraktas ir ne mūsų `withTimeout` (30 s / 20 s).
- Atskirame teste (tik istorijos atidarymas, 60× be apkrovos ir 60× su apkrova, CI) pauzės **nebuvo**: 0 iš 120, ilgiausias laikas iki ekrano 1,1 s. Todėl priežastis ne pats istorijos skaitymas, o **kas vyksta bazėje tuo metu**. Realiame bėgime :122 krenta 1/60 be apkrovos ir 10/60 su apkrova, kai prieš jį keliami ir trinami kiti duomenys (testas :293 sukuria ir ištrina vartotoją su 1100 treniruočių, Nr. 3 testas). Tikėtina, bet **neįrodyta**: bazė dar užimta po didelio įrašymo ar trynimo, ir skaitymas laukia užrakto, kol nutraukia 8 s riba.
- Ko dar nežinau: kuri užklausa ar užraktas tai laiko (reikėtų `pg_stat_activity` / `pg_locks` momentinio vaizdo CI, kai praeina 3 s po pradžios). Programos klaida neįrodyta, bet ir neatmesta: jei telefone bazė užimta ilgiau nei 8 s, istorija parodys senąją kopiją ir klaidos būseną, o ne „Atnaujinta“.
- **Nr. 3: priežastis rasta – testo lenktynės, ne programos klaida (2026-12-26).** Stringimo metu (10 atvejų CI, 80× su apkrova; 1 iš 80 be apkrovos): pagrindinė gija atsako per 1–16 ms, naršyklė tuščia (0 išdėstymų, ~90 % „idle“), tinklo užklausų nėra. Visuose 10 atvejų tame pačiame žingsnyje (spaudimas „Siųsti dabar“): mygtuko nėra, sąrašo „Neišsiųstos treniruotės“ ekrane nėra, telefono saugykloje nebelikę laukiančios treniruotės, **serveryje treniruotė (1) ir savas pratimas (1) jau yra**. Programa po klaidos pati pakartojo siuntimą ir viską išsiuntė (kaip ir turi), o testas laukė mygtuko, kuris dingo. Pataisa: testas spaudžia „Siųsti dabar“ tik jei mygtukas yra, ir tikrina serverį. Ankstesnė pastaba apie `context.close` buvo klaidinga: tai tik parodė „Test ended“ po `click` laukimo.

### [ ] TR-1.7 Pratimų katalogas (K5–K10)
- Savininko 62 pratimai prijungiami prie atviro katalogo (yuhonas/free-exercise-db, prikabintas commit): anglų ir lietuvių pavadinimai, žingsniai, raumenys, įranga, kortelė, paieška, alternatyvos. Nuotraukos atidėtos (K8). Plano ir sprendimų pagrindimas – `SPRENDIMAI.md`; susiejimo lentelė – `TR-1.7-susiejimas.md`; pavadinimų peržiūra – `TR-1.7-vertimu-perziura.md`.
- PR 2 (žingsnių tekstai, pirma savininko 62): lentelė `train_exercise_info` (anglų – šaltinio tekstas; lietuvių – mano žodžiais, `machine`, dar neperskaityta savininko), 53 katalogo įrašai: 45 laikomi savininko pratimų, 8 naujų, iš kurių 11 pratimų skolinasi aprašą (`info_from`). Kitų 852 pratimų tekstai – vėlesnėmis partijomis.
- PR 2 tęsinys (visų likusių 842 pratimų tekstai): **baigta (kodas ir duomenys)**. Sujungta #56 (generatorius, terminų failas, testai, 1 dalis) ir #57 (dalys 2–6, bendra patikra). Visos 6 dalys pritaikytos tikroje bazėje, `train_exercise_info_texts.check.sql` → `viskas_gerai = true`. Tekstą turi 906 iš 914 pratimų (895 savo + 11 skolinasi); be teksto 8 (2 šaltinio įrašai be instrukcijų, 6 savininko pratimai be atitikmens). **Lietuviški tekstai (`machine`, „vertimas nepatikrintas“) laukia savininko peržiūros**; kol neperskaityti, kortelė juos žymi. Pataisymai – kaip pratimo teksto eilutės pakeitimas (`review = 'reviewed'`); esami tekstai migracijomis nebeperrašomi.
- PR sąrašas: **1** duomenys ir susiejimas, be ekranų (padaryta, laukia peržiūros; du savininko SQL skriptai – antrąjį vykdyti tik po 3) · **2** instrukcijų tekstai (`train_exercise_info`, EN ir LT, pirma savininko 62) · **3** pavadinimų rodymas ir paieška (kalbos eilė Nustatymuose, vietinis indeksas, virtualizuotas pasirinkimas, kardio ir tempimo filtras, importo peržiūra su naujais automatiniais susiejimais; importo peržiūros pratimų sąrašas irgi ima ~900 pratimų) · **4** pratimo kortelė („Žiūrėti YouTube“ per `src/platform/`, tekstas be ryšio) · **5** alternatyvos (`src/train/domain/alternatives.ts`, 5 artimiausi su priežastimi) · **6** katalogo papildymo įrankis · **7** nuotraukos (tik priėmus licencijos sprendimą).
- **Baigta, kai:** 62 pratimai nepakitę (ID, istorija, rutinos, Hevy importas), katalogas ~900 pratimų neleidžia pasirinkimui ar treniruotės ekranui lėtėti pagal matavimą, kortelė veikia be ryšio, alternatyvų testai praeina.

**Sprendimo taškas – perėjimas.** Dvi savaites Hevy laikomas tik atsargai. Pereinama, kai bent 6 treniruotės iš eilės užregistruotos TRAIN be prarastos serijos. Tada paskutinį kartą importuojamas Hevy failas.

### [~] TR-1.10 Pratimo kortelė su skirtukais (K7, T1; savininko planas patvirtintas 2026-12-31)
_Planas: `TR-1.10-PLANAS.md`. Savininko sprendimai: drop serijos į treniruotės tonažą taip, į 1RM ir rekordinį svorį ne; assisted – tik mažiausia pagalba ir daugiausia pakartojimų; laikotarpiai 3 mėn. / metai / viskas; kardio rodikliai, tempo rekordas tik nuo 1 km; Pažangos `Detail` ekranas dingsta (paspaudimas atidaro kortelę, testai perkeliami); „vertimas nepatikrintas“ lieka kaip dabar (`CardText.review = 'machine'`), migracijos nereikia; video – atskira užduotis TR-1.11, čia tik `ExerciseMedia` vieta su raumenų schema._
- **PR 1 (sujungta #70, main patikros žalios):** skaičiavimai `src/train/domain/exercise-stats.ts` ir `cardio-stats.ts`, duomenys (treniruotės pavadinimas progreso skaitymui, `loadCardioRecords`), vienetiniai testai ir DB testas; ekranų nekeičia; planas ir dokumentai.
- **PR 2 (sujungta #71, main patikros žalios):** kortelė su dviem skirtukais (Apžvalga ir Kaip atlikti; trečias, Istorija, – PR 3): `ExerciseMedia` vieta su raumenų schema, raumenys, grafikas su rodikliu ir laikotarpiu, rekordai, lentelė „pakartojimai → svoris“, būsenos (tuščia, krovimasis, klaida su bandymu iš naujo, be ryšio), 360 px abi temos. Kardio kortelėje skaičių dar nėra (PR 3).
- **PR 3 (sujungta #72, main patikros žalios):** skirtukas „Istorija“ (jėgos: visos treniruotės su serijomis, rūšimis ir tonažu, paspaudus atsidaro treniruotė Istorijoje; kardio: įrašai su trukme, atstumu, tempu, pulsu), kardio rodikliai Apžvalgoje (grafikas, rekordai, tempo rekordas nuo 1 km), sustojimo įspėjimas kortelėje, Pažangos sąrašas atidaro kortelę, `Detail` ištrintas, `progress-screen` ir `stall` e2e perkelti į kortelę.
- **Būsena: kodas baigtas (visi 3 PR sujungti: #70, #71, #72), laukia savininko bandymo telefone.**
- **Baigta, kai:** savininkas telefone mato kortelę su skirtukais, rekordai sutampa su ranka suskaičiuotais, o iš Pažangos atsidaro ta pati kortelė.

### [~] TR-1.11 Pratimų video (K11, savininko sprendimas 2026-12-31; planas patvirtintas 2027-01-01)
- Savininkas nusprendė: video darome patys (Blender; be pirkimo ir be dirbtinio intelekto generatorių). Kortelėje video rodomas `ExerciseMedia` vietoje (TR-1.10 palieka vietą su raumenų schema, kad video būtų galima įdėti nekeičiant kortelės).
- Planas: `TR-1.11-PLANAS.md` (patvirtintas). Savininko atsakymai: abi figūros (A manekenas, B MakeHuman CC0) ant Bench Press, savininkas renkasi iš nuotraukų; pradėti nuo savininko daromų pratimų; `bpy` skriptai viešai kataloge `tools/exercise-video/` (GPL-3.0-or-later), video ir aprašai ne GPL; oficialias nuorodas atsiųs savininkas (aprašuose `reference_url` ir `checked_by_owner`); du failai (šviesi, tamsi tema); failai `public/media/exercises/`, niekada `sw.js` sąraše (testas).
- **PR 1 (kodas ir testai baigti, laukia peržiūros):** įrankiai `tools/exercise-video/`, aprašas `data/train/video/bench-press-barbell.json` (+ `docs/train/video/bench-press-barbell.md`), `LICENCIJOS.md`, spalvos iš programos (`scripts/make-video-theme.mjs`), tikrinimas `npm run video:check` (į `check`) ir `npm run video:test` (Python, CI), `media/` neįtraukta į `sw.js` ir jo `fetch` (testas `sw-media.test.ts`). Programoje nieko nesikeičia. Savininkas pasirenka figūrą (A ar B) iš nuotraukų ir kontrolinio video.
- **PR 1 sujungtas #74.** Pataisos (krūtinė ryškiau, žasto kampas 54°, nuorodos) – PR #75.
- **Nestabilus testas (2027-01-01):** `database` darbe nukrito sunkusis `history.spec.ts:227` (be ryšio), nors #76 lietė tik `tools/`, `data/`, `docs/`, `scripts/`. Perleista; jei kartosis – atskiras diagnostikos ratas.
- **PR 2 (kodas ir testai baigti, laukia peržiūros):** Lat Pulldown (Cable) ir Leg Press (Machine) su figūra B: sprendyklės, įranga, aprašai, technikos šaltiniai (`docs/train/video/`). Video failų į git dar nekeliame.
- **PR 3 (kodas ir testai baigti, laukia peržiūros):** `ExerciseMedia` groja video (jei yra), kraunamas tik atidarius kortelę; be ryšio, su „sumažinti judėjimą“, nepasileidus ar nulužus – raumenų schema; pauzės mygtukas; video ne `sw.js`. Bandymas: `TR-1.11-PR3-telefono-bandymas.md`. Video failų į git dar nėra (laukia savininko sprendimo).
- **Video failai:** pirmi 6 įkelti atskiru PR (Bench Press, Lat Pulldown, Leg Press). PR 3 sujungtas (#77), su Worker `/media/*` (404, 206).
- **Toliau:** partijomis po 5–10 pratimų (pagal istorijos reitingą).

### [~] TR-1.9 Kardio rutinose ir vykstančioje treniruotėje (savininko sprendimas 2026-12-16 „kardio registruojamas kartu su jėga“)
- **PR 1: baigta** (sujungta #61, migracija pritaikyta, `viskas_gerai = true`): kardio rutinoje, „iš treniruotės“ perkelia ir kardio, tekstas po išsaugojimo pagal tikrą būseną, taisymo su kardio testai.
- **PR 2 (kodas ir testai baigti, laukia sujungimo ir bandymo telefone):** kardio kortelė vykstančioje treniruotėje (trukmė, atstumas, pulsas vid./maks., RPE, rūšis; taisyklės kaip C1 formoje), rutinos kardio pradeda treniruotę su kortele, kardio galima pridėti ir į tuščią treniruotę (žyma „Kardio“); baigiant įspėjama apie nepažymėtą kardio. Migracijos nereikia.

### [~] TR-UI.1 EATnTRAIN dizainas (B stilius): TRAIN perima tą patį pagrindą kaip EAT (EAT UI.1, commit `04d25be`)
_Būsena: **kodas baigtas (visi 4 PR sujungti: #63, #64, #66, #68), laukia savininko bandymo telefone** (2026-12-31). Bandymas: apatinės juostos pavadinimai (ypač „Nustatymai“) telpa; šviesi ir tamsi tema visuose ekranuose; šriftai ir skaičių laukai iPhone; pradžios ekrano piktograma (variantas A) ir tamsus paleidimo ekranas._
- **PR 1 (sujungtas, #63):** pagrindas be ekranų pakeitimų: `src/theme`, šriftai, bendri komponentai, `BRANDBOOK`, `train-tokens` su kontrasto testu, `train-screen-state`, `train-icon`, `/train/dizainas`, `FontGate`, testai (`design-rules` su laikinu senų failų sąrašu, `tokens-contrast`, `font-glyphs`, `font-gate`, `font-gate-late`, `ui1-base`).
- **PR 2 (sujungtas, #64):** treniruotė, kardio kortelė, pratimo kortelė, rutinos, „Šiandien“ pereina prie naujo sluoksnio.
- **PR 3 (sujungtas, #66):** istorija, pažanga ir schema, nustatymai, importas, ištrintos, taisymas, pratimų nustatymai, prisijungimas; senas sluoksnis ir `@expo/vector-icons` ištrinti, `design-rules` pilnas; ženklai iš tekstų pakeisti `Notice`/ikona.
- **PR 4 (sujungtas, #68):** programos piktograma, savininko pasirinktas variantas A (tamsus fonas, T žalsvai geltona, E pilka).
- **Taisyklės:** išdėstymas ir 5 skirtukai nesikeičia; telefono saugykla ir siuntimas (`workout-store`, `workout-session`, `platform`) neliečiami; migracijų nėra; ekrano nuotraukos prieš ir po abiem temomis kiekviename PR (treniruotė, istorija, pažanga).

## 2 etapas. Patarėjas

### [~] TR-1.8 Raumenų schema (K8, vietoj nuotraukų)
_Būsena: **kodas baigtas, laukia savininko bandymo telefone** (2026-12-28). Sujungta: PR 1 biblioteka, atitikmenys ir pratimo kortelė (#54); PR 2 Pažanga → Savaitės schema (#55). Liko: bandymas telefone abiejose temose (kortelė, Savaitės schema, be ryšio) ir iPhone._
- PR 1: `react-native-body-highlighter` 3.2.0, `src/train/domain/muscle-figure.ts`, `MuscleFigure`, kortelė, pastaba nustatymuose.
- PR 2: schema virš savaitės raumenų sąrašo: praėjusi / ši savaitė; skalė 0 / 1–4 / 5–9 / 10+ serijų; „atsilieka“ – ne vien spalva.
- **Baigta, kai:** savininkas telefone mato schemą kortelėje ir Savaitėse ir ja patenkintas.

### [ ] TR-2.1 Pažanga (T1, T2)

_Būsena: planas ir PR dalijimas patvirtinti. PR 1 (skaičiavimai ir duomenys, #41) ir PR 2 (pratimo pažangos ekranas, #42) sujungti. PR 3 (savaitės raumenų lentelė) – kodas ir testai padaryti, laukia savininko patvirtinimo; bandymo žingsniai: `TR-2.1-PR2-telefono-bandymas.md` (pratimai) ir `TR-2.1-PR3-telefono-bandymas.md` (savaitės). Langelis `[x]` pažymimas, kai savininkas patvirtina bandymus telefone._
- **Baigta, kai:** skaičiai sutampa su ranka suskaičiuotu pavyzdžiu testuose.

### [~] TR-2.2 Svorio siūlymai (S1, S2)
_Būsena: **kodas baigtas, laukia savininko bandymo telefone** (2026-12-28). Sujungta: PR 1 domenas ir skriptas (#49), PR 2 migracija `train_suggestions` (#50, pritaikyta), PR 3 siūlymas treniruotės ekrane (#51), PR 4 sustojimo įspėjimas S2 (#52). Savininkas patikrino taisykles su tikra istorija. Liko: bandymas telefone (Priimti / Keisti / Atmesti, skausmas, be ryšio; „Supratau“ ir žyma Pažangoje) ir iPhone klaviatūra lange „Keisti“._
- Kiekvienai SPEC lentelės eilutei – testas. Taisyklė paleidžiama per visą istoriją ir savininkui parodoma, ką ji būtų siūliusi.
- **Baigta, kai:** savininkas peržiūri 10 siūlymų ir sutinka su taisykle arba pakeičia ribas.

### [ ] TR-2.3 Claude jungtis (S3)
- Atskira TRAIN jungtis pagal ARCHITEKTURA; įrankiai su priešdėliu `train_`.
- **Baigta, kai:** neprisijungęs kvietimas gauna 401, kito naudotojo duomenys nepasiekiami, o Claude programėlėje gauta analizė remiasi tikrais TRAIN skaičiais.

## 3 etapas. Planas

### [ ] TR-3.1 Savaitės krūvis ir planas (S4, S5)
### [ ] TR-3.2 Kardio failai (C2)

3 etapo užduotys bus išskaidytos po 2 etapo.

## Vėliau. Sujungimas su EAT

Nepradėti be atskiro savininko sprendimo. Eiga aprašyta `docs/train/ARCHITEKTURA.md`; tada daroma ir S6.

- PR 3 (pavadinimai, paieška, sąrašas): nuostata „Pirma anglų / Pirma lietuvių“ (Nustatymai, tik šiame telefone, numatyta – anglų); paieška randa anglų, lietuvių (be diakritikų), Hevy ir katalogo pavadinimus; sąrašas piešia po 30 mygtukų, tempimo pratimai paslėpti, kol nepasirinkta „Rodyti visus“. **Nepadaryta:** naujų automatinių katalogo atitikmenų rodymas importo peržiūroje; importo pasirinkimo sąrašas (~900 pratimų) dar nepuslapiuotas.
- PR 4 (pratimo kortelė, K7): kortelė atsidaro virš bet kurio ekrano (paieškos sąrašai, rutinos redaktorius, treniruotės pratimo meniu, istorijos pratimas): pavadinimai, žingsniai (lietuviškai, mygtukas „English“), raumenys, įranga, lygis, judesys, „Žiūrėti YouTube“. Pasiskolintas aprašymas pažymimas „Aprašymas iš panašaus pratimo: …“, trūkstamas – „Šiam pratimui aprašymo dar nėra“. Atlikti pratimai išsaugomi telefone, kad kortelė atsidarytų be ryšio; kiti – po pirmo atidarymo. Paieškos sąrašų tvarka: pirma darytieji (naujausi viršuje), tada rutinų, tada abėcėlė. Pavadinimai treniruotės ekrane, istorijoje, rutinose pagal kalbos nuostatą. Hevy importo pratimo pasirinkimas naudoja tą pačią paiešką su puslapiais.
- PR 5 (alternatyvos, K9): kortelėje ir „Pakeisti pratimą“ – iki 5 panašių pratimų su priežastimi („tie patys raumenys, tas pats judesys, kita įranga“ ir pan.). Skaičiuoja `src/train/domain/alternatives.ts` iš katalogo duomenų, ne AI. „Pakeisti pratimą“ viršuje rodo alternatyvas, žemiau – įprasta paieška. Raumenų duomenys išsaugomi telefone po pirmo atidarymo; be jų ir be ryšio sakoma, kad parodyti negalima.
- TR-1.4 PR 7 (eskizo šalinimas, kopijos priminimas): kodas ir bandymai parašyti, laukia savininko žodžio dėl sujungimo; TR-1.4 langelis nepažymėtas, kol savininkas neišbandys visos treniruotės telefone.
- TR-1.5 PR 1 (nestabilus testas, paspaudimo greitis, laikmačio taisymas): atlikta, laukia savininko žodžio. Eilė: 2 pakeitimų eilė rutinoms ir nustatymams + „be ryšio“ būsena, 3 treniruotės konfliktas, 4 lėktuvo režimo bandymai.
- TR-1.5 PR 2 (pakeitimų eilė rutinoms ir nustatymams, bendra „be ryšio“ būsena): sujungta (#31).
- TR-1.5 PR 3 (treniruotės konfliktų ekranas: mano / serverio / abi, atmesta versija 30 d.): sujungta (#32).
- TR-1.5 PR 4 (lėktuvo režimo testai, telefono bandymo žingsniai `TR-1.5-telefono-bandymas.md`): atlikta, laukia savininko žodžio. TR-1.5 uždaroma (`[x]`), kai savininkas patvirtina bandymą telefone. Naujos užduoties nepradėti, kol nėra jo rezultatų.
3. **CI darbas `database` nepasileidžia: `failed to start docker container "supabase_inbucket_train": … failed to set up container networking: driver failed programming external connectivity`** (2026-12-23: PR #37 pirmo perleidimo metu; `main` po PR #37 – du bandymai iš eilės, pirma `supabase_inbucket_train`, paskui `supabase_db_train`). Tai ne testas, o GitHub mašinos Docker tinklas pradedant vietinį Supabase; perleidus darbą praeina. Jei kartosis, apsvarstyti `supabase start` kartojimą su pauze (`scripts/`/darbo žingsnis), bet tik pamačius, kad tai kartojasi.

