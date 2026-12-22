# CLAUDE.md

Ohjeistus Claude Codelle (ja kehittäjille) tässä repossa työskentelyyn. Lue tämä ennen
muutosten tekemistä. Tarkka toteutusmäärittely on [SPEC.md](SPEC.md) — se on totuuden lähde
domain-säännöille, ja [DESIGN.md](DESIGN.md) on totuuden lähde ulkoasulle (värit, tiheys,
komponenttiluokat). Lue DESIGN.md ennen kuin kosket tyyleihin.

## Mikä tämä on

Catering-tiimin varastonhallinta tapahtumiin (korvaa Google Sheets -seurannan). Mobile-first
web-sovellus, suomenkielinen, kirjautumisen takana. Admin luo jokaiselle tekijälle oman
tilin ennen tapahtumaa, joten loki kertoo kuka teki mitä.

**Ydinperiaate:** varastosaldoa **ei tallenneta lukuna** — se lasketaan aina liikeloki­sta
(`movements`) etumerkillisenä summana. Jokainen muutos jättää jäljen (kuka, mitä, milloin,
mihin tapahtumaan), ja raportit ovat pelkkää lokin suodatusta.

## Teknologiapino

| Kerros | Teknologia |
|--------|-----------|
| Backend | Node 20 + TypeScript + Express, `pg` (suora SQL, ei ORM:ää), `bcrypt`, JWT httpOnly-cookiessa, `zod`, `helmet` |
| Tietokanta | PostgreSQL 16 |
| Frontend | React 18 + TypeScript + Vite, react-router-dom, Tailwind, TanStack Query, PWA, `zxing-wasm` (vain viivakoodin varalukija, ladataan dynaamisesti) |
| Paketointi | Docker Compose; backend tarjoilee API:n + buildatun frontendin samasta portista; Caddy = reverse proxy + automaattinen TLS |

## Repo-rakenne

```
package.json               Vain juuren kehitysskriptit (dev / install:all / build), ei riippuvuuksia
docker-compose.yml         Tuotantopino: db + app + caddy
docker-compose.local.yml   Paikallistesti: julkaisee app-portin, ei Caddyä
Caddyfile                  Reverse proxy + Let's Encrypt TLS
.env.example               Ympäristömuuttujien malli (kopioi -> .env)
backend/
  Dockerfile               Monivaihe: buildaa frontendin + backendin, tarjoilee molemmat
  src/
    index.ts               Käynnistys: waitForDb -> migraatiot -> seed -> Express + staattinen frontend
    config.ts              Ympäristömuuttujat
    db.ts                  pg Pool, query(), withTx(), waitForDb(); NUMERIC luetaan numeroina
    migrate.ts             Numeroidut SQL-migraatiot, idempotentti (schema_migrations)
    auth.ts                JWT-cookie, requireAuth / requireAdmin -middlewaret
    util.ts                asyncHandler, HttpError, errorHandler ({ error }-muoto)
    reports.ts             buildEventReport(), consumptionReport(), forecastReport(),
                           runwayReport(), totalsReport() — SQL-summauksia
    stock.ts               Saldon luku ja lukitus + applyCount() (laskennan sääntö)
    routes/                places, checks, auth, users, items, groups, locations, events, movements, reports(+stock)
  db/
    migrations/001_init.sql  Skeema + varasto_stock / location_stock -näkymät
    migrations/002_item_photos.sql  Tuotekuvat (item_photos)
    migrations/003_event_metrics.sql Tapahtuman mitat (org_count, days) + event_metrics-näkymä
    migrations/004_movement_import.sql Historiatuonnin erätunniste (movements.import_batch)
    migrations/005_item_groups.sql  Tuoteryhmät + sponsorimerkintä + item_group_factor
    migrations/006_item_barcodes.sql Viivakoodit (item_barcodes)
    migrations/007_checks_and_places.sql Cateringpäivä, tapahtuman päivät, poisto,
                             säilytyspaikat, tarkastukset
    migrations/008_manual_open.sql Käsin avattu tapahtuma päättyy (events.opened_on)
    seed.ts                  Idempotentti: admin-käyttäjä + Varasto-sijainti
frontend/
  src/
    i18n.ts                *** KAIKKI UI-tekstit täällä *** (ks. alla)
    api.ts                 fetch-kääre (credentials: include) + TS-tyypit + photoUrl()
    auth.tsx               AuthProvider / useAuth (react-query /auth/me)
    App.tsx                Reititys + Protected-wrapper
    components/            Layout (alapalkki+yläpalkki), ui (Spinner/Modal/chipit),
                           ItemPhoto (tuotekuvan otto/näyttö + ItemThumb),
                           BarcodeScanner (kameraluku + käsin syöttö, ScanButton),
                           RunwayBar (riittävyyspalkki), DateField (suomalainen kalenteri)
    lib/format.ts          Numeroiden, päivämäärien ja kaksoisyksikön muotoilu
    lib/image.ts           Kuvan pienennys ja pakkaus selaimessa ennen lähetystä
    lib/barcodeDecoder.ts  zxing-wasm-varalukija (dynaaminen lataus, itse tarjoiltu wasm)
    pages/                 Login, Home, Inventory, ItemDetail, Log, Locations, LocationDetail,
                           Events, Reports, Forecast (kulutusennuste), Runway (riittävyys),
                           Check (yötarkastus + purku), Places (säilytyspaikat),
                           Import (historiatuonti), Groups (tuoteryhmät), Users
    lib/importParse.ts     Liitetyn taulukon jäsennys tuontiriveiksi (päivä, määrä, tuotenimi)
scripts/                   backup.sh (pg_dump -> .sql.gz), restore.sh, dev.mjs (aja molemmat)
```

## Domain-malli (lue tämä ennen kuin kosket movements-logiikkaan)

**Kuusi kirjaustyyppiä** (`movements.type`), vaikutus varastosaldoon:

| Tyyppi | Varasto | location_id | Rajoite |
|--------|---------|-------------|---------|
| `lisays` | + | – | – |
| `vienti` | − | pakollinen (sijainti) | vain `returnable=true`; miinukselle vain `allow_negative` (muuten 409) |
| `palautus` | + | pakollinen (sijainti) | vain `returnable=true`; ei enempää kuin ulkona (409) |
| `kulutus` | − | valinnainen | vain tapahtuman aikana (409); miinukselle vain `allow_negative` |
| `poisto` | − (0 jos sijainnista) | valinnainen, vain palautuville | `reason` pakollinen; ei lasketa menekiksi |
| `inventointi` | + delta | – | delta = counted − nykysaldo; `counted` talteen auditille |

- **Palautuva vs. kuluva** on **tuotteen** ominaisuus (`items.returnable`), valitaan tuotetta
  luodessa — ei joka kirjauksessa. Palautuvia viedään/palautetaan sijainteihin; kuluvat
  poistuvat pysyvästi kulutuksella. Rikkoutunut, kadonnut, pilaantunut ja lootattu
  tavara kirjataan `poisto`lla, ei kulutuksella — muuten ennuste kasvaa turhaan.
- **Kaksoisyksikkö:** `unit` (laskentayksikkö) + valinnainen `pack_size` × `pack_unit`.
  Raportit näyttävät molemmat, esim. "12 pkt (2,0 kg)". Muotoilu: `fmtQty()` [lib/format.ts](frontend/src/lib/format.ts).
- **Tapahtumat:** aktiivisuutta **ei tallenneta**. `active_event_id()` johtaa sen
  päivistä (`starts_on`–`ends_on`) tai adminin ohituksesta (`status_override`). Älä lisää
  `active`-saraketta takaisin. `starts_at`/`ends_at` ovat vanhoja, käyttämättömiä. Uudet
  kirjaukset leimataan aktiiviseen tapahtumaan backendissä. Varastosaldo **jatkuu**
  tapahtumien yli. Kertaluontoinen tuote hoidetaan **arkistoimalla**. [SPEC.md](SPEC.md) §3.5.
- **Cateringpäivä vaihtuu klo 06.** Käytä aina SQL-funktiota `catering_day(ts)`, älä
  `date(... AT TIME ZONE ...)`. DATE-sarakkeet luetaan merkkijonoina ([db.ts](backend/src/db.ts)).
- **Laskenta:** sekä "Laske" että tarkastukset kulkevat `applyCount()`in kautta
  ([stock.ts](backend/src/stock.ts)): kuluvan vaje on `kulutus`, muu ero `inventointi`.
  Suuri ero (≥ 20 % ja ≥ 2) palauttaa `status: 'confirm'` tallentamatta. Älä palauta
  saldoa tarkastuksen listassa — laskijan pitää laskea sokkona. [SPEC.md](SPEC.md) §3.2.
- **Säilytyspaikka ≠ sijainti.** Paikka (`storage_places`) vain jakaa laskentalistan, eikä
  sillä ole saldoa; sijainti (`locations`) on kohde johon palautuvia viedään.
  Tarkastuksessa saldo korjataan vasta kun tuotteen kaikki paikat on laskettu.
  [SPEC.md](SPEC.md) §3.12.
- **Void:** virheellisen kirjauksen voi perua (`voided=true`). Rivi jää lokiin näkyviin mutta
  poistuu saldolaskennasta. Omat saa perua itse, muiden vain admin; peruja ja aika
  tallentuvat. Kaikki saldo-SQL suodattaa `voided = FALSE`.
- **Tuotekuva:** yksi valinnainen valokuva per tuote (`item_photos`), pelkkä tunnistamisen
  apu — ei vaikuta saldoon eikä raportteihin. **Kuvaa ei koskaan kutista backend**: selain
  pienentää sen ennen lähetystä ([lib/image.ts](frontend/src/lib/image.ts)) 1024 px /
  ~150 kt näyttökuvaksi + 256 px pikkukuvaksi, ja backend vain torjuu ylisuuret
  (400 kt / 60 kt) sekä tarkistaa tyypin taikatavuista. Näin ei tarvita `sharp`-tyyppistä
  natiivikirjastoa. Kuvat ovat tietokannassa → `scripts/backup.sh` kattaa ne.
- **Sijaintinäkymä:** `GET /api/locations/:id` kertoo mitä sijainnissa on **juuri nyt ulkona**
  (`location_stock`, qty > 0) ja mitä siellä on **kulutettu** (rajattuna aktiiviseen tapahtumaan
  jos sellainen on, muuten koko historia). Näkymä ei tuo uutta dataa — se on olemassa olevan
  lokin suodatus. Palautus tehdään siitä samasta listasta rasti ruutuun, ja jokainen rastittu
  tuote kirjataan omana `POST /movements/return` -kutsunaan (normaalit rajoitteet pätevät).
- **Kulutusennuste:** tapahtumaan kirjataan `org_count` (orgien määrä) ja valinnainen
  kesto (päivistä; `days` vain vanhoille); `event_metrics`-näkymä päättelee puuttuvan keston (päivämääräväli → kulutus-
  kirjausten päivät → 1). Ennuste = Σ kulutus / Σ orgit (tai Σ orgi-päivät) × suunniteltu
  koko; ostettava = arvio − varastosaldo. Vain `kulutus`-tyyppi lasketaan menekiksi, ja
  vain tapahtumat joilla on `org_count`. Ennuste ei kirjaa mitään — se on lokin luku.
  Yksityiskohdat [SPEC.md](SPEC.md) §3.7.
- **Riittävyys:** kestääkö saldo tapahtuman loppuun. Päivämenekki lasketaan **tämän
  tapahtuman omista** kulutuspäivistä (aiempien tapahtumien historiaa ei sekoiteta mukaan —
  se on ennusteen tehtävä), ja verdikti johdetaan **havaitusta vaihteluvälistä**: riittää =
  kestää suurimmallakin havaitulla päivämenekillä, ei riitä = loppuu pienimmälläkin,
  tiukalla = siltä väliltä. Älä lisää kiinteitä kynnysarvoja. Nimittäjänä ovat vain päivät
  joilla on kulutuskirjaus, ja jäljellä olevat päivät tulevat `events.ends_on`ista.
  Pelkkien rakennuspäivien (ennen `opens_on`) menekistä ei anneta "riittää"-verdiktiä. Ilman
  kulutuskirjauksia tuotteesta ei synny riviä. [SPEC.md](SPEC.md) §3.11.
- **Historiatuonti:** `POST /api/movements/import` on **ainoa** reitti joka kirjaa menneelle
  päivälle ja muuhun kuin aktiiviseen tapahtumaan (annettu päivä klo 12 Helsingin aikaa).
  Oletuksena jokaista tuotua kulutusta vastaa samanpäiväinen lisäys → nykysaldo ei muutu.
  Erä merkitään `movements.import_batch`iin, jolloin sen voi perua kerralla. Älä lisää
  päivämäärä-/tapahtumaparametreja tavallisiin kirjausreitteihin — invariantti "kirjaus
  menee aktiiviseen tapahtumaan nyt" pidetään voimassa. [SPEC.md](SPEC.md) §3.9.
- **Tuoteryhmä & sponsorius:** ryhmä (`items.group_id` → `item_groups`) yhdistää saman
  tarpeen eri brändit; ryhmän perusyksikköön muunnetaan `item_group_factor`-näkymällä
  (kerroin NULL = ei yhteismitallinen, jätetään summasta pois). Sponsorius on
  **kirjauksen** ominaisuus (`movements.sponsored`, vain `lisays`), ei tuotteen — sama
  tuote voi olla kerran lahjoitus ja kerran ostettu. Sponsoroitu tavara lasketaan
  ennusteeseen normaalisti; se näkyy erillisenä lukuna. [SPEC.md](SPEC.md) §3.8.
- **Viivakoodi:** vaihtoehtoinen tapa löytää tuote (`item_barcodes`, `code` on pääavain →
  yksi koodi osoittaa aina yhteen tuotteeseen; 409 jos koodi on jo toisella). Koodi ei
  kirjaa mitään eikä vaikuta saldoon — se korvaa vain nimellä etsimisen. Normalisointi
  (välit pois, isot kirjaimet) tehdään backendissä, jotta kamera, käsiskanneri ja käsin
  kirjoitus tuottavat saman avaimen. Kameraluvussa on **kaksi moottoria**: selaimen oma
  `BarcodeDetector` kun se löytyy (Android Chrome), muuten `zxing-wasm` dynaamisesti
  ladattuna (iOS-Safari, Firefox — iPhonessa kaikki selaimet ovat WebKitiä, joten omaa
  lukijaa ei ole). Wasm (~1 Mt) ladataan vasta kun skanneri avataan sellaisessa selaimessa,
  se tarjoillaan omasta `/assets`ista (ei CDN:ää) ja on jätetty PWA:n esilatauksen
  ulkopuolelle (`globIgnores`, [vite.config.ts](frontend/vite.config.ts)). Käsin syöttö on
  aina näkyvissä — älä piilota sitä fallbackiksi. [SPEC.md](SPEC.md) §3.10.
- **Saldon lasku:** näkymät `varasto_stock` ja `location_stock` [001_init.sql](backend/db/migrations/001_init.sql).
  Movements-reitit laskevat saldon transaktion sisällä uudelleen (rivilukitus `FOR UPDATE`),
  jotta rinnakkaiset kirjaukset eivät vie saldoa miinukselle huomaamatta.

## UI-tekstien lokalisaatio

**Kaikki käyttöliittymässä näkyvät merkkijonot ovat [frontend/src/i18n.ts](frontend/src/i18n.ts):ssä.**
Älä kovakoodaa tekstiä komponentteihin. Käytä `import { t } from '../i18n'` ja viittaa esim.
`t.log.title`. Dynaamiset tekstit ovat funktioita: `t.home.welcome(name)`, `t.log.confirm(type)`.
Toiminto ja kirjaustyyppi käyttävät samaa verbiä (`t.log.actions`: Käytä,
`t.movementTypes`: Käytetty) — älä keksi synonyymejä. Kategoriat (`t.categories`), kirjaustyypit (`t.movementTypes`) ja jaetut sanat (`t.common`)
ovat myös siellä. Sovellus on yksikielinen (suomi); rakenne on valmis monistettavaksi jos
tarvitaan lisää kieliä.

## Ulkoasu

Säännöt ovat [DESIGN.md](DESIGN.md):ssä; tässä vain tärkeimmät: värit tulevat **tokeneista**
([index.css](frontend/src/index.css) + [tailwind.config.js](frontend/tailwind.config.js)),
eli uusi koodi käyttää `bg-surface` / `text-fg` / `border-line` -tyyppisiä semanttisia
luokkia — **ei** `slate-*`-luokkia, heksavärejä eikä `dark:`-variantteja (tumma teema on
tokenien vaihto). Ilme on Assemblyn: violetti pääväri, teal tehoste, liukuväri vain
tunnuspinnoilla. `index.css`:n lopussa on väliaikainen `!important`-yhteensopivuuslohko
migroimattomille sivuille — sitä ei laajenneta.

## Ajaminen

**Tuotanto** (vaatii julkisen domainin + DNS:n Caddyn TLS:lle):
```bash
cp .env.example .env      # täytä salasanat, JWT_SECRET, DOMAIN, ACME_EMAIL
docker compose up -d
```
Käynnistys ajaa migraatiot + seedin automaattisesti. Kirjaudu `ADMIN_USERNAME`/`ADMIN_PASSWORD`.

**Paikallinen testi** (ilman TLS:ää, portti 8080 selaimeen):
```bash
# .env: aseta COOKIE_SECURE=false ja DOMAIN=localhost
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d db app
```

**Kehitys** (hot reload): juuresta `npm run dev` käynnistää molemmat
([scripts/dev.mjs](scripts/dev.mjs), nollariippuvuus). Vite portissa 5173 proxyttaa `/api` ->
`localhost:8080`. Skripti lukee juuren `.env`:n ja välittää sen lapsiprosesseille — **backendissä
itsessään ei ole `dotenv`ia**, joten käsin ajettaessa muuttujat on asetettava kuoreen. Kehityksen
`DATABASE_URL` osoittaa `localhost`iin, ei Composen `db`-hostnameen (db-palvelu ei julkaise porttia).
Skripti asettaa `NODE_ENV=development` + `COOKIE_SECURE=false`, ellei niitä ole jo annettu.
Palvelut voi yhä ajaa erikseen: `cd backend && npm run dev`, `cd frontend && npm run dev`.

## Konventiot & sudenkuopat

- **Salaisuudet:** `.env` on `.gitignore`ssa — älä koskaan committaa sitä. Malliksi vain `.env.example`.
- **UTF-8:** Finnish ä/ö toimii (Express + Postgres UTF-8). Jos näet "Leip�" Windows-terminaalissa,
  se on vain konsolin koodisivun näyttöongelma, ei datan korruptio — selain renderöi oikein.
- **Cookie:** JWT httpOnly + `SameSite=Lax`. `COOKIE_SECURE=true` tuotannossa (HTTPS), `false`
  paikallisessa HTTP-testissä muuten cookie ei tallennu.
- **bcrypt:** Dockerfile käyttää `node:20-slim` (glibc), jotta bcrypt saa valmiit binäärit
  ilman kääntämistä. Älä vaihda `alpine`en ilman build-työkalujen lisäämistä.
- **Migraatiot:** vain lisää uusi `db/migrations/NNN_*.sql`; älä muokkaa jo ajettuja. Ne ajetaan
  aakkosjärjestyksessä transaktiossa ja kirjataan `schema_migrations`-tauluun.
- **Validointi:** kaikki bodyt `zod`illa reiteissä; virheet palautuvat `{ error }` + HTTP-koodi.
- **Runkoraja:** `express.json()` on oletusrajassa (100 kt) kaikkialla paitsi
  `PUT /api/items/:id/photo`, jolle [index.ts](backend/src/index.ts) antaa 1 Mt. Älä nosta
  globaalia rajaa — se on tarkoituksella tiukka.
- **Listan tila osoitteessa:** inventaarion välilehti ja haku ovat query-parametreissa
  (`/inventaario?cat=kaluste&q=mikro`, päivitys `replace: true` ettei historia täyty).
  Tuotelinkit kantavat parametrit mukanaan ja tuotesivun paluulinkki palauttaa ne. Älä
  siirrä näitä `useState`iin — silloin tuotteesta palaaminen pudottaa käyttäjän takaisin
  Ruoka-välilehdelle.
- **Reittien järjestys:** `GET /api/items/lookup` on rekisteröitävä ennen `GET /:id`:tä,
  muuten Express tulkitsee "lookup"in id:ksi. Sama pätee kaikkiin uusiin sanareitteihin.
- **Oikeudet:** kaikki kirjautuneet kirjaavat, perovat omansa, tekevät tarkastuksia ja
  lisäävät paikkoja. Vain admin: käyttäjät, tapahtumat, historiatuonti, muiden kirjausten
  peruminen, sijaintien ja säilytyspaikkojen poisto käytöstä.
- **Raporttien päiväryhmittely:** `catering_day(created_at)`. Vain `voided=FALSE` lasketaan.

## Muutosten jälkeen

- Backend: `cd backend && npm run build` (tsc) läpäistävä.
- Frontend: `cd frontend && npm run build` (tsc + vite) läpäistävä.
- Live-instanssin päivitys: `docker compose ... up -d --build app` (data säilyy `pgdata`-volumessa).

## Ei kuulu tähän versioon

Offline-tila, useampi varasto, toimittaja-/hinta-/kustannushallinta.
Kulutusennuste on toteutettu, mutta pidetään yksinkertaisena: painotettu keskiarvo
valituista tapahtumista — ei tuoreuspainotusta eikä kausimallinnusta.
Viivakoodi on toteutettu vain hakutapana: ei ulkoisia tuotetietokantoja, ei omien
koodien generointia, ei skannauksesta suoraan syntyvää kirjausta.
