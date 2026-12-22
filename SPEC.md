# Catering-inventaario — toteutusmäärittely (SPEC)

> **Toteuttavalle AI:lle:** Tämä on täydellinen määrittely. Rakenna koko sovellus tämän
> mukaan yhdellä kertaa: tietokanta, backend-API, React-frontend, Docker-paketti ja
> seed-data. Noudata skeemaa ja endpoint-sopimuksia kirjaimellisesti. Oletukset on lyöty
> lukkoon kohdassa "Lukitut oletukset" — älä kysy niistä. Kun valmis, sovellus käynnistyy
> komennolla `docker compose up -d` ja läpäisee kohdan "Hyväksymiskriteerit".

---

## 1. Yleiskuvaus

Web-sovellus catering-tiimille tapahtumassa Assembly. Korvaa nykyisen Google
Sheets -seurannan. Käyttö pääasiassa puhelimella. Julkaistaan julkisena verkkopalveluna
kirjautumisen takana (HTTPS). Admin luo jokaiselle tekijälle oman tilin ennen
tapahtumaa ja poistaa tilit käytöstä sen jälkeen, joten loki kertoo kuka teki mitä.

Malli on tarkoituksella yksinkertainen: **varasto on oletus**, ja siihen kohdistuu kuusi
toimintoa: **Lisää, Vie, Palauta, Käytä, Laske, Poista**. Jokainen toiminto kirjautuu lokiin,
josta lasketaan varastosaldo ja josta saadaan tapahtuma- ja päiväkohtaiset raportit.

Kolme tuotekategoriaa: **Ruoka**, **Tavara**, **Kalusteet** — pelkkä suodatin, ei
erillistä logiikkaa.

## 2. Reunaehdot

- **Online-only.** Alle 100 tuotetta, pieni tiimi. Postgres riittää helposti; ei
  erikoisoptimointeja.
- **Ajoympäristö:** yksi Docker-host, julkinen domain + HTTPS, koko sovellus login-seinän
  takana. Tyypillisesti VPS; sama paketti pyörii myös lähiverkossa.
- **Kieli:** käyttöliittymä suomeksi.

## 3. Ydinmalli

### 3.1 Varasto ja saldo
Jokaisella tuotteella on varastosaldo. Saldoa **ei tallenneta erillisenä lukuna** vaan se
lasketaan lokista (summa). Näin jokaisesta muutoksesta jää jälki (kuka, mitä, milloin,
mihin tapahtumaan) ja raportit ovat pelkkää lokin suodatusta.

### 3.2 Toiminnot
Käyttöliittymä käyttää samaa verbiä kaikkialla: napissa "Käytä", lokissa "Käytetty".

- **Lisää** (`lisays`): tavaraa tulee varastoon. Alkuperä ("Ostettu" / "Sponsorilta") on
  pakollinen valinta ilman oletusta.
- **Vie** (`vienti`): tavara varastosta **sijaintiin** (esim. "Päälava"). Vain palautuville.
- **Palauta** (`palautus`): tavara sijainnista takaisin varastoon.
- **Käytä** (`kulutus`): kirjataan silloin kun tuote otetaan esille. Vain tapahtuman aikana
  (muuten 409). Sijainti on valinnainen ja aina aluksi tyhjä.
- **Laske** (`inventointi`): ks. laskentasääntö alla.
- **Poista** (`poisto`): tavara poistuu ilman että sitä käytettiin. Syy on pakollinen:
  `lootti` (lahjoitettu ruoka), `rikkoontunut`, `kadonnut`, `pilaantunut`. Näkyy raportissa
  erikseen eikä kasvata ennustetta eikä riittävyyden menekkiä. Palautuvan voi poistaa myös
  sijainnista, jolloin varastosaldo ei muutu.

**Laskentasääntö** (sama "Laske"-toiminnossa ja tarkastuksissa, `applyCount`):

| Ero saldoon | Kirjaus |
|-------------|---------|
| Vaje, kuluva tuote, tapahtuma käynnissä | `kulutus` — unohtunut kirjaus on menekkiä |
| Ylijäämä, palautuva tuote tai ei tapahtumaa | `inventointi`, pelkkä saldokorjaus |

Laskija ei näe saldoa ennen kuin luku on syötetty. Jos ero on vähintään 20 % **ja** 2
yksikköä, palvelin vastaa `status: 'confirm'` tallentamatta mitään; käyttöliittymä näyttää
eron ja avaa Tallenna-napin 5 sekunnin kuluttua.

**Miinussaldo** on sallittu käytössä, viennissä ja poistossa, kun kirjaaja on nähnyt
varoituksen (`allow_negative`). Muuten unohtunut lisäys estäisi oikean kirjauksen. Tuote
näkyy etusivulla "Tarkista saldo" -listalla, kunnes joku laskee sen.

### 3.3 Palautuva vs. kuluva = tuotteen ominaisuus
Tuotteella on `returnable`-lippu. Kalusteet ja kiinteä tavara (kulhot, kanisterit) →
palautuvia (vienti/palautus). Elintarvikkeet ja kertakäyttötavara → kuluvia (kulutus).
Valinta tehdään **kerran tuotetta luodessa**, ei joka kirjauksessa. Rikkoutunut tai kadonnut palautuva tuote kirjataan Poista-toiminnolla.

### 3.4 Kaksoisyksikkö
Tuotteella on laskentayksikkö ja valinnainen pakkauskoko. Esim. Leipä: `unit='pkt'`,
`pack_size=0.167`, `pack_unit='kg'`. Raportit näyttävät molemmat: "12 pkt (2,0 kg)".
Jos `pack_size` puuttuu, näytetään vain laskentayksikkö.

### 3.5 Tapahtumat
Tapahtumalla on nimi, **alkupäivä** (rakennus), valinnainen **avauspäivä**, **loppupäivä**
(purku) ja orgien määrä (§3.7). Vain admin luo ja muokkaa tapahtumia.

- **Aktiivisuutta ei tallenneta**, se johdetaan: `active_event_id()` palauttaa tapahtuman,
  jonka päivät kattavat kuluvan cateringpäivän. Admin voi ohittaa päivät käsin
  (`status_override` = `open` / `closed`); päivien muuttaminen nollaa ohituksen. Käsin
  avattu on aktiivinen, kunnes sen loppupäivä on ohi tai seuraava tapahtuma alkaa
  (`opened_on` = avauspäivä).
- Päällekkäiset päivät torjutaan (409), myös kun suljettu tapahtuma palautetaan seuraamaan
  päivämääriä.
- **Cateringpäivä vaihtuu klo 06** Helsingin aikaa, jotta yövuoron kirjaukset kuuluvat
  sille päivälle jota ne koskevat. Raja on vain SQL-funktiossa `catering_day()`.
- Kirjaukset leimataan aktiiviseen tapahtumaan. Tapahtumien välillä kaikki muu paitsi
  "Käytä" toimii. Varastosaldo on **jatkuva** tapahtumien yli.
- Tuote joka ei enää palaa käyttöön hoidetaan **arkistoimalla**.

### 3.6 Tuotekuva

Tuotteeseen voi liittää **yhden** havainnollistavan valokuvan (puhelimen kameralla tai
galleriasta). Kuva on pelkkä tunnistamisen apuväline: se ei vaikuta saldoon, lokiin eikä
raportteihin, ja sen voi vaihtaa tai poistaa milloin tahansa.

**Kokobudjetti** on suunnittelun lähtökohta, koska kamerakuva on 3–8 Mt:

| Taso | Toteutus |
|------|----------|
| Selain pienentää ennen lähetystä | Näyttökuva enintään 1024 px pitkältä sivulta, tavoite < 180 kt; pikkukuva 256 px, < 25 kt. WebP jos selain osaa koodata sen, muuten JPEG. |
| Backend torjuu ylisuuret | Näyttökuva ≤ 400 kt, pikkukuva ≤ 60 kt, runkoraja 1 Mt, tyyppi tarkistetaan taikatavuista (vain JPEG/WebP) |
| Tietokanta viimeisenä suojana | `CHECK (octet_length(...) <= ...)` |

Mitattu tulos: 5 Mt:n kamerakuvasta tallentuu ~45 kt (näyttökuva + pikkukuva), eli
1000 tuotetta ≈ 45–150 Mt. Kuvat ovat tietokannassa, joten olemassa oleva `pg_dump`-
varmuuskopio kattaa ne eikä uutta levyvolyymiä tarvita.

Listoissa (inventaario, Kirjaa-näkymän tuotevalinta) näytetään pikkukuva, tuotenäkymässä
näyttökuva. Kuvan URL sisältää `?v=<photo_updated_at>`, joten selain saa välimuistittaa sen
pysyvästi ja silti näkee vaihdetun kuvan heti.

### 3.7 Kulutusennuste (tapahtuman mitat)

Menekki on sidoksissa tapahtuman kokoon, joten tapahtumaan kirjataan **orgien määrä**
(`events.org_count`) ja valinnaisesti **kesto päivinä** (`events.days`). Näistä saadaan
kulutushistoriasta kerroin, jolla tulevan tapahtuman tarve arvioidaan — esim. ensi kesän
tilaukset voi tehdä ennakkoon aiempien vuosien menekin perusteella.

**Kesto** ei ole pakollinen: `event_metrics`-näkymä päättelee sen järjestyksessä
käsin syötetty (vain vanhat tapahtumat ilman päiviä) → `ends_on − starts_on` (+1 pv) → kulutuskirjausten eri päivien määrä → 1.
Näin vanhat tapahtumat kelpaavat pohjadataksi ilman käsityötä.

**Kaksi laskentatapaa**, käyttäjä valitsee:

| Tapa | Kerroin | Arvio |
|------|---------|-------|
| Per orgi | Σ kulutus / Σ orgit | kerroin × suunnitellut orgit |
| Per orgi / päivä | Σ kulutus / Σ (orgit × päivät) | kerroin × orgit × päivät |

Kerroin on **painotettu keskiarvo** (summa jaettuna summalla), joten iso tapahtuma painaa
enemmän kuin pieni. Pohjatapahtumat valitaan täppäämällä: poikkeukselliset jätetään pois.
Tapahtuma jolta puuttuu `org_count` ei kelpaa pohjaksi — se palautetaan erikseen
(`events_skipped`), jotta käyttöliittymä voi kehottaa täydentämään luvun.

**Ostoslista:** ostettava = max(0, arvioitu tarve − varastosaldo nyt). Ennuste ei kirjaa
mitään eikä muuta saldoa; se on pelkkä lokin luku.

**Luottamus:** jokaisesta tuotteesta palautetaan montako tapahtumaa arvion takana on
(`events_used` / `events_total`) ja kertoimen vaihteluväli (min–max), jotta yhden
tapahtuman varaan rakentuva tai voimakkaasti hajoava arvio erottuu.

Sama pohjadata palvelee vapaata tilastointia (§11): kokonaiskulutus valituista tapahtumista
ja kertymä tapahtuma kerrallaan (esim. juuston kulutus kiloina jatkuvana lukuna).

### 3.8 Tuoteryhmä ja sponsorius

**Tuoteryhmä** kokoaa saman tarpeen eri brändit ja pakkauskoot yhteen: "Juusto" voi
sisältää Arki juustoviipaleen ja Oltermannin, "Levite" Aimo Margariinin ja talon
oman levitteen. Ennusteen kannalta merkitsee tarve, ei se mitä merkkiä sattui olemaan
hyllyssä — brändi vaihtuu tapahtumien välissä, tarve ei.

- Ryhmällä on **perusyksikkö** (vapaa teksti kuten `items.unit`: 'kg', 'l', 'pkt'…).
  Tuotteen määrä muunnetaan siihen: jos tuotteen oma yksikkö on jo sama, kerroin on 1;
  muuten kerroin on `pack_size`, kun `pack_unit` vastaa perusyksikköä. Muussa tapauksessa
  tuote **ei ole yhteismitallinen** eikä se osallistu ryhmäsummaan — siitä huomautetaan
  sekä ryhmänäkymässä että ennusteessa (`item_group_factor`-näkymä, kerroin NULL).
- Ryhmä on valinnainen. Ryhmättömät tuotteet näkyvät ennusteessa omana osionaan.
- Ryhmän varastosaldo lasketaan **kaikista** jäsentuotteista, myös niistä joita ei ole
  kulutettu vertailutapahtumissa (esim. juuri ostettu uusi merkki).

**Sponsorius** on kirjauksen, ei tuotteen ominaisuus (`movements.sponsored`). Sama juusto
voi olla yhtenä vuonna lahjoitus ja toisena ostettu, joten lippu kiinnitetään saapuvaan
tavaraan (`lisays`). Kulutus — ja siten ennuste — lasketaan täysin samoin riippumatta
siitä kuka tavaran maksoi: muuten menekki aliarvioituisi niiltä osin kuin sponsorit ovat
sen kattaneet. Sponsorius kertoo vain **mistä tarve katettiin**:

- Ennusteessa oma rivi tarpeen vieressä, orgeihin skaalattuna samoin kuin tarve.
- Sanamuoto seuraa pohjatapahtumien määrää: yksi tapahtuma → "viime kerralla sponsorilta
  12 kg", useampi → "aikaisemmin keskimäärin sponsorilta 12 kg (5 tapahtumaa)". Ilman
  sponsorihistoriaa riviä ei näytetä lainkaan — "0 kg" näyttäisi tiedolta vaikka on
  tiedon puutetta.
- Tapahtumaraportissa per tuote "tästä sponsorilta".

### 3.9 Historiatuonti

Vanhat tapahtumat (Excel-taulukot yms.) tuodaan lokiin **päivätasolla**, jotta rakennus-
päivien ja tapahtumapäivien ero ja menekin kehitys tapahtuman edetessä näkyvät — ei siis
pelkkänä tapahtuman loppusummana. Rivi = tuote + päivä + määrä (+ valinnainen tyyppi
`kulutus`/`lisays`), ja rivit leimataan **valittuun** tapahtumaan, ei aktiiviseen.

- **Aikaleima:** annettu päivä klo 12 Helsingin aikaa, jolloin päiväryhmittely (§11) osuu
  oikealle päivälle kesä- ja talviaikaan.
- **Saldo:** oletuksena jokaiselle tuodulle kulutukselle luodaan samanpäiväinen lisäys
  (merkintä "Historiatuonti"), jolloin nettovaikutus nykysaldoon on nolla. Tasauksen voi
  kytkeä pois, jos tuonti sisältää myös ostomäärät `lisays`-riveinä. Kummassakin
  tapauksessa tuonti perutaan kokonaan (409), jos jokin saldo jäisi negatiiviseksi.
- **Peruminen:** jokainen tuonti saa erätunnisteen (`movements.import_batch`), jolla koko
  erän voi merkitä `voided`-tilaan yhdellä toiminnolla. Rivit jäävät lokiin näkyviin.
- Tuote tunnistetaan **nimellä**; tuntemattomat nimet raportoidaan eikä niitä luoda
  automaattisesti (kategoria ja yksikkö vaatisivat päätöksen).

### 3.10 Viivakoodi

Tuotteen etsiminen nimellä on kirjaamisen hitain kohta. Pakkauksen viivakoodi on
vaihtoehtoinen **hakutapa**: koodi → tuote, minkä jälkeen kirjaus etenee tavalliseen
tapaan (toiminto, määrä). Viivakoodi ei kirjaa mitään, ei vaikuta saldoon eikä
raportteihin — se on hakemisto, ei domain-käsite.

- **Koodi on tunniste, ei tuotteen ominaisuus:** oma taulu `item_barcodes`, jossa `code`
  on pääavain. Yhdellä tuotteella voi olla monta koodia (eri pakkauskoko, uusi ja vanha
  EAN), mutta yksi koodi osoittaa aina täsmälleen yhteen tuotteeseen — muuten skannaus
  olisi valintalista eikä hyppy oikeaan tuotteeseen. Jos koodi on jo toisella tuotteella,
  API vastaa **409** ja kertoo kummalla; hiljaista siirtoa ei tehdä.
- **Normalisointi:** välit pois, isot kirjaimet, sallitut merkit `0-9 A-Z - . _`, pituus
  4–64. Sama koodi löytyy siis riippumatta siitä luettiinko se kameralla, näppäimistö-
  skannerilla vai kirjoitettiinko käsin.
- **Luku kameralla, kaksi moottoria.** Ensisijaisesti selaimen oma `BarcodeDetector`
  (Android Chrome): nopea eikä lataa mitään. iOS:n Safari ja Firefox eivät toteuta sitä —
  eikä iPhonessa voi vaihtaa selainta ohi ongelman, koska kaikki iOS-selaimet ovat WebKitin
  kuoria — joten niissä käytetään `zxing-wasm`-lukijaa. Ehdot sille:
  - Ladataan **dynaamisesti** vasta kun skanneri avataan selaimessa jolla ei ole omaa
    lukijaa. Android-käyttäjä ei lataa siitä tavuakaan.
  - Wasm (~1 Mt) tarjoillaan **omasta `/assets`ista**, ei CDN:stä: sovellus on kirjautumisen
    takana eikä siitä saa syntyä ulkoista riippuvuutta.
  - Jätetään PWA:n esiladattavasta paketista pois (`workbox.globIgnores`), jottei jokainen
    käyttäjä lataa megatavua asennuksessa.
- **Käsin syöttö on aina näkyvissä** eikä piilotettu hätävaraksi: se on nopein tapa kun
  koodi on kulunut tai valo on huono, ja se kattaa myös näppäimistöä matkivat käsiskannerit.
- Kamera vaatii HTTPS:n (tai `localhost`) kummallakin moottorilla — tuotannossa Caddy hoitaa
  TLS:n. Wasm tarjoillaan `application/wasm`-tyypillä (`nosniff` on päällä).
- **Kolme paikkaa:** Kirjaa-näkymän tuotevalinta (skannaus valitsee tuotteen),
  inventaarion haku (skannaus avaa tuotesivun) ja tuotesivu (koodin liittäminen ja
  poisto). Tuntematon koodi kertoo ettei sitä ole liitetty mihinkään — uutta tuotetta ei
  luoda automaattisesti (kategoria ja yksikkö vaatisivat päätöksen, kuten §3.9:ssä).

### 3.11 Riittävyys

Kulutusennuste (§3.7) vastaa kysymykseen "paljonko ostetaan ennen tapahtumaa". Riittävyys
vastaa toiseen kysymykseen kesken tapahtuman: **kestääkö varastosaldo loppuun asti?** Kuten
kaikki raportit, tämä on pelkkää lokin lukua — mitään ei kirjata eikä tallenneta valmiiksi
laskettuna.

- **Menekki tämän tapahtuman omista päivistä.** Päivämenekki = `kulutus`-kirjaukset
  ryhmiteltynä cateringpäivään (`catering_day()`, §3.5) ja tapahtumaan. Aiempien
  tapahtumien historiaa ei sekoiteta mukaan: ennuste ja riittävyys pidetään erillisinä,
  jottei arvion pohja ole epäselvä.
- **Vaihteluväli määrittää verdiktin — kynnysarvoja ei ole.** Keskimenekin lisäksi otetaan
  talteen pienin ja suurin havaittu päivämenekki, ja verdikti johdetaan niistä:

  | Verdikti | Ehto |
  |----------|------|
  | riittää | `saldo ≥ suurin_päivämenekki × jäljellä` — kestää vaikka joka päivä olisi kovin havaittu |
  | ei riitä | `saldo < pienin_päivämenekki × jäljellä` — loppuu kesken lievimmälläkin menekillä |
  | tiukalla | siltä väliltä |

  Mitä tasaisempi menekki on ollut, sitä kapeampi "tiukalla"-vyöhyke. Kiinteää rajaa
  ("varoita kun alle 20 %") ei saa lisätä — se olisi väärässä kohdassa heti kun tapahtuman
  luonne muuttuu.
- **Nimittäjänä vain päivät joilla on kulutuskirjaus.** Lokista ei voi erottaa "ei kulutettu"
  ja "ei kirjattu" toisistaan, joten tyhjiä päiviä ei tulkita nollapäiviksi. Sama tulkinta on
  `event_metrics.days_effective`-näkymässä (§3.7). Valinta on konservatiivinen: nopeus jää
  korkeammaksi ja varoitus tulee ennemmin liian aikaisin kuin liian myöhään.
- **Jäljellä olevat päivät** = `ends_on` − kuluva cateringpäivä; ennen alkua koko kesto.
  Kuluva päivä on jo mukana varastosaldossa.
- **Rakennuspäivät eivät lupaa liikaa.** Kun tuotteella on menekkiä avauspäivästä alkaen,
  vain ne päivät lasketaan. Jos menekki on pelkästään rakennuspäiviltä (`build_only`),
  "riittää"-verdiktiä ei anneta; "ei riitä" ja "tiukalla" annetaan normaalisti.
- **Ilman dataa ei riviä.** Tuote, jolla ei ole yhtään kulutuskirjausta tässä tapahtumassa,
  jätetään pois — arviota ei esitetä ilman pohjaa. Yhden päivän pohjalla pienin = suurin,
  jolloin verdikti on binäärinen ja käyttöliittymä sanoo sen ääneen ("yhden päivän
  perusteella") eikä piirrä vaihteluväliä. Ilman loppupäivää riittoisuus näytetään
  päivinä mutta verdiktiä ei anneta.
- **Esitys:** vaakapalkki per tuote, sama skaala kaikilla riveillä (`0 … jäljellä × 2`),
  jolloin tapahtuman loppumerkki on aina puolivälissä ja rivit ovat vertailukelpoisia.
  Palkin väri on verdikti, ja havaittu vaihteluväli piirretään palkin jatkeeksi
  läpikuultavana — epävarmuutta ei piiloteta yhteen lukuun. Verdikti on aina myös tekstinä,
  ei pelkkänä värinä.

### 3.12 Säilytyspaikat ja tarkastukset

**Säilytyspaikka** (Kylmiö, Catering-jääkaappi, Kuivahylly) jakaa laskentalistan osiin.
Se ei ole sijainti (§3.2) eikä sillä ole omaa saldoa: saldo on yhteinen, tuote voi olla
monessa paikassa eikä siirtoja kirjata. Kuka tahansa voi lisätä paikkoja ja vaihtaa
tuotteen paikkoja, vain admin poistaa paikan.

**Yötarkastus** (`yo`): kuluvat tuotteet, paikka kerrallaan. **Purkuinventaario**
(`purku`): kaikki tuotteet. Kummastakin on kerrallaan yksi keskeneräinen, johon kaikki
laskijat liittyvät.

- Listalla ovat tuotteet joilla on saldoa tai kirjauksia tässä tapahtumassa. Tuote ilman
  paikkaa on omassa "Ei säilytyspaikkaa" -osiossaan.
- Monen paikan tuotteen luvut lasketaan yhteen, ja saldo korjataan vasta kun kaikki sen
  paikat on laskettu. Uudelleenlaskenta korvaa saman tarkastuksen aiemman korjauksen.
- Laskematta jäänyt tuote ei muutu. API ei palauta odotettua saldoa ennen laskentaa.
- Yötarkastusta voi jatkaa klo 06 rajan yli. Kun kukaan ei ole laskenut kahteen tuntiin,
  edellisen päivän tarkastus on vanhentunut ja suljetaan, kun uusi aloitetaan. Purku
  vanhenee, kun toinen tapahtuma on käynnissä.
- Jos tuote irrotetaan paikasta tai tarkastuksen kirjaus perutaan kesken tarkastuksen,
  tuote palaa laskemattomaksi.
- **Purku** etenee kolmessa vaiheessa: palauta sijainneista → laske paikat → puuttuvat.
  Alueille voi valita vastuuhenkilön. Palautuvan tuotteen vajetta ei korjata itsestään,
  vaan se jää puuttuvien listalle, kunnes se merkitään kadonneeksi tai rikkoontuneeksi.
  Vaje lasketaan laskentahetken saldosta, joten myöhempi palautus ei näy puutteena.

## 4. Teknologiapino (lukittu)

- **Backend:** Node.js 20 + TypeScript + Express. Postgres-ajuri `pg` (suora SQL, ei
  ORM:ää). `bcrypt` salasanoille, JWT httpOnly-cookiessa, `zod` validointiin, `helmet`.
- **Tietokanta:** PostgreSQL 16.
- **Frontend:** React 18 + TypeScript + Vite. `react-router-dom`, Tailwind CSS,
  `@tanstack/react-query`. Mobile-first. Web-manifest + `vite-plugin-pwa` (kotinäyttöön).
- **Paketointi:** Docker + docker-compose. Backend tarjoilee API:n (`/api/*`) ja
  buildatun frontendin samasta portista. Caddy reverse proxy + automaattinen TLS.
- **Migraatiot:** numeroidut SQL-tiedostot `db/migrations/NNN_*.sql`, ajetaan
  käynnistyksessä idempotentisti (`schema_migrations`-taulu).

Projektirakenne:
```
/ (repo-juuri = O:\vibecode\Catering)
  docker-compose.yml   .env.example   README.md
  backend/  (package.json, tsconfig.json, Dockerfile, src/, db/migrations/, db/seed.ts)
  frontend/ (package.json, tsconfig.json, vite.config.ts, index.html, src/)
  scripts/  (backup.sh, restore.sh)
```

## 5. Tietokantaskeema

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  starts_on DATE,                  -- ensimmäinen päivä, rakennus mukaan lukien
  opens_on DATE,                   -- varsinainen avauspäivä (valinnainen)
  ends_on DATE,                    -- viimeinen päivä, purku mukaan lukien
  status_override TEXT CHECK (status_override IN ('open','closed')), -- NULL = päivien mukaan
  opened_on DATE,                  -- cateringpäivä jona avattiin käsin
  org_count INT,                   -- orgien määrä (§3.7); NULL = ei kirjattu
  days INT,                        -- kesto käsin, vain vanhat tapahtumat ilman päiviä
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);
-- Lisäksi vanhat starts_at / ends_at, joita ei enää käytetä.

CREATE TABLE locations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'sijainti' CHECK (kind IN ('varasto','sijainti')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);

CREATE TABLE items (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('ruoka','tavara','kaluste')),
  unit TEXT NOT NULL,              -- laskentayksikkö: 'pkt','kpl','l','kg'
  pack_size NUMERIC(12,4),         -- valinnainen: sekundääriyksikköä per 1 unit (esim. 0.167)
  pack_unit TEXT,                  -- valinnainen: 'kg','l'
  returnable BOOLEAN NOT NULL DEFAULT FALSE,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  group_id INT REFERENCES item_groups(id),  -- valinnainen tuoteryhmä (§3.8)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);

-- Tuoteryhmä: saman tarpeen eri brändit ja pakkauskoot yhdessä (§3.8).
CREATE TABLE item_groups (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  base_unit TEXT NOT NULL,         -- perusyksikkö, johon jäsenten määrät muunnetaan
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);
CREATE UNIQUE INDEX item_groups_name_uniq ON item_groups (lower(name));

-- Muunnoskerroin tuotteen yksiköstä ryhmän perusyksikköön; NULL = ei yhteismitallinen.
CREATE VIEW item_group_factor AS
SELECT i.id AS item_id, g.id AS group_id, g.name AS group_name, g.base_unit,
  CASE WHEN i.unit = g.base_unit THEN 1::numeric
       WHEN i.pack_unit = g.base_unit AND i.pack_size IS NOT NULL THEN i.pack_size
  END AS factor
FROM items i JOIN item_groups g ON g.id = i.group_id;

-- Yksi havainnollistava valokuva per tuote (§3.6). Kokorajat ovat viimeinen suoja;
-- ensisijaisesti selain pienentää kuvan ja backend hylkää ylisuuret.
CREATE TABLE item_photos (
  item_id    INT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL CHECK (mime IN ('image/webp','image/jpeg')),
  data       BYTEA NOT NULL CHECK (octet_length(data)  <= 400000),  -- näyttökuva ~1024 px
  thumb      BYTEA NOT NULL CHECK (octet_length(thumb) <=  60000),  -- pikkukuva ~256 px
  width      INT,
  height     INT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by INT REFERENCES users(id)
);

-- Viivakoodit tuotteen löytämiseen (§3.10). code on pääavain: yksi koodi = yksi tuote.
CREATE TABLE item_barcodes (
  code TEXT PRIMARY KEY,           -- normalisoitu: välit pois, isot kirjaimet
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);
CREATE INDEX idx_item_barcodes_item ON item_barcodes(item_id);

CREATE TABLE movements (
  id BIGSERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id),
  type TEXT NOT NULL CHECK (type IN ('lisays','vienti','palautus','kulutus','inventointi','poisto')),
  quantity NUMERIC(12,3) NOT NULL, -- laskentayksikössä; inventoinnissa etumerkillinen korjausdelta
  counted NUMERIC(12,3),           -- laskennasta syntynyt kirjaus: laskettu määrä (audit)
  location_id INT REFERENCES locations(id), -- vienti/palautus: kohde; kulutus/poisto: valinnainen
  event_id INT REFERENCES events(id),
  user_id INT NOT NULL REFERENCES users(id),
  note TEXT,
  voided BOOLEAN NOT NULL DEFAULT FALSE,
  voids_id BIGINT REFERENCES movements(id),
  import_batch TEXT,               -- historiatuonnin erätunniste (§3.9); NULL = normaali kirjaus
  sponsored BOOLEAN NOT NULL DEFAULT FALSE, -- lisäys saatiin lahjoituksena (§3.8)
  reason TEXT,                     -- vain poisto: lootti|rikkoontunut|kadonnut|pilaantunut
  check_id INT REFERENCES stock_checks(id), -- syntyi tarkastuksesta (§3.12)
  voided_by INT REFERENCES users(id),
  voided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mov_item    ON movements(item_id);
CREATE INDEX idx_mov_event   ON movements(event_id);
CREATE INDEX idx_mov_type    ON movements(type);
CREATE INDEX idx_mov_created ON movements(created_at);
CREATE INDEX idx_mov_loc     ON movements(location_id);

-- Säilytyspaikat ja tarkastukset (§3.12): storage_places, item_storage, stock_checks,
-- check_counts, check_assignments — ks. db/migrations/007_checks_and_places.sql.

CREATE TABLE schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 6. Saldon laskenta (näkymät)

Varastosaldo = lokin etumerkillinen summa. Etumerkit tyypeittäin: `lisays` +, `palautus`
+, `inventointi` + (delta jo etumerkillinen), `vienti` −, `kulutus` −, `poisto` − (sijainnista poistettaessa 0).

```sql
CREATE VIEW varasto_stock AS
SELECT i.id AS item_id,
  COALESCE(SUM(CASE m.type
    WHEN 'lisays'      THEN m.quantity
    WHEN 'palautus'    THEN m.quantity
    WHEN 'inventointi' THEN m.quantity
    WHEN 'vienti'      THEN -m.quantity
    WHEN 'kulutus'     THEN -m.quantity
    WHEN 'poisto'      THEN CASE WHEN m.location_id IS NULL THEN -m.quantity ELSE 0 END
  END), 0) AS qty
FROM items i
LEFT JOIN movements m ON m.item_id = i.id AND m.voided = FALSE
GROUP BY i.id;

-- Paljonko palautuvaa tuotetta on juuri nyt ulkona kussakin sijainnissa:
CREATE VIEW location_stock AS
SELECT m.item_id, m.location_id,
  COALESCE(SUM(CASE m.type WHEN 'vienti' THEN m.quantity
                           WHEN 'palautus' THEN -m.quantity
                           WHEN 'poisto' THEN -m.quantity END), 0) AS qty
FROM movements m
WHERE m.voided = FALSE AND m.location_id IS NOT NULL
  AND m.type IN ('vienti','palautus','poisto')
GROUP BY m.item_id, m.location_id;
```

Tapahtuman efektiiviset mitat ennustetta varten (§3.7) — kesto päätellään jos sitä ei ole
syötetty käsin:

```sql
CREATE VIEW event_metrics AS
SELECT e.id AS event_id, e.org_count, e.days AS days_manual,
  COALESCE(
    e.days,
    e.ends_on - e.starts_on + 1,
    NULLIF((SELECT COUNT(DISTINCT catering_day(m.created_at))
            FROM movements m
            WHERE m.event_id = e.id AND m.voided = FALSE AND m.type = 'kulutus'), 0),
    1
  )::int AS days_effective
FROM events e;
```

## 7. Toimintotyypit

| type          | Vaikutus varastoon | location_id | Rajoite |
|---------------|--------------------|-------------|---------|
| `lisays`      | + quantity         | –           | – |
| `vienti`      | − quantity         | pakollinen (sijainti) | vain `returnable=true` |
| `palautus`    | + quantity         | pakollinen (sijainti) | vain `returnable=true` |
| `kulutus`     | − quantity         | valinnainen | vain tapahtuman aikana |
| `poisto`      | − quantity (0 jos sijainnista) | valinnainen, vain `returnable=true` | syy pakollinen; sijainnista enintään ulkona oleva määrä |
| `inventointi` | + delta            | –           | delta = counted − nykysaldo |

Laskennassa backend laskee eron `counted − nykysaldo` ja tallentaa sen §3.2:n säännön
mukaan joko `inventointi`- tai `kulutus`-rivinä. `counted` = laskettu luku.

## 8. API-endpointit

Kaikki JSON, autentikointi cookiessa. Virheet `{ error }` + HTTP-koodi.

**Auth**
- `POST /api/auth/login { username, password }` · `POST /api/auth/logout` · `GET /api/auth/me`

**Käyttäjät** (admin)
- `GET /api/users` · `POST /api/users {username,password,display_name,is_admin}`
- `PATCH /api/users/:id {display_name?,is_admin?,active?,password?}`

**Tuotteet**
- `GET /api/items?category=&archived=false&q=` → tuotteet + varastosaldo (varasto_stock)
  + ryhmätiedot (`group_id`, `group_name`, `group_base_unit`, `group_factor`)
- `POST /api/items {name,category,unit,pack_size?,pack_unit?,returnable,note?,group_id?}`
- `PATCH /api/items/:id {name?,unit?,pack_size?,pack_unit?,returnable?,note?,group_id?}`
- `POST /api/items/:id/archive` · `POST /api/items/:id/unarchive`
- `GET /api/items/:id` → tiedot + varastosaldo + sijaintijakauma (palautuvat) + historia
  + `barcodes` (§3.10)
- Listaus ja yksittäishaku palauttavat myös `has_photo` + `photo_updated_at` (ei kuvan tavuja)

**Viivakoodit** (§3.10). Reitti `/lookup` on rekisteröitävä ennen `GET /:id`:tä.
- `GET /api/items/lookup?code=6408430000012` → tuote (sama muoto kuin listauksessa);
  404 jos koodia ei ole liitetty mihinkään tuotteeseen
- `POST /api/items/:id/barcodes {code}` → 201; 409 jos koodi on jo toisella tuotteella
  (virheteksti kertoo kummalla), 400 jos koodi ei kelpaa normalisoinnin jälkeen
- `DELETE /api/items/:id/barcodes/:code`

**Tuotekuva** (§3.6)
- `PUT /api/items/:id/photo {data, thumb, width?, height?}` — `data`/`thumb` base64, JPEG tai
  WebP; luo tai korvaa kuvan. 400 jos ei tunnistu kuvaksi, 413 jos yli kokorajan.
- `DELETE /api/items/:id/photo`
- `GET /api/items/:id/photo[?v=<photo_updated_at>]` → näyttökuva (binääri)
- `GET /api/items/:id/photo/thumb` → pikkukuva (binääri)

**Tuoteryhmät** (§3.8)
- `GET /api/groups[?active=all]` → ryhmät + tuotemäärä + yhteismitattomien määrä
- `POST /api/groups {name, base_unit}` · `PATCH /api/groups/:id {name?,base_unit?,active?}`
  (409 jos samanniminen ryhmä on jo olemassa)
- `GET /api/groups/:id/items` → ryhmän tuotteet + muunnoskerroin (NULL = ei yhteismitallinen)

**Sijainnit**
- `GET /api/locations?active=true` · `POST /api/locations {name}` (kind='sijainti')
- `PATCH /api/locations/:id {name?,active?}` (`active` vain admin)

**Säilytyspaikat** (§3.12)
- `GET /api/places` → paikat + `item_ids` · `POST /api/places {name}`
- `DELETE /api/places/:id` (admin) · `PUT|DELETE /api/places/:id/items/:itemId`

**Tarkastukset** (§3.12)
- `GET /api/checks/current?kind=yo|purku` → keskeneräinen tai `null` · `GET /api/checks/last`
- `POST /api/checks {kind}` → aloita tai liity · `GET /api/checks/people`
- `POST /api/checks/:id/count {item_id, place_id|null, counted, confirm?}` →
  `{status: 'ok'|'partial'|'missing'|'confirm', expected?, counted?}`
- `PUT /api/checks/:id/assignment {area: 'place:3'|'location:5', user_id|null}`
- `POST /api/checks/:id/missing {item_id, quantity, reason}` · `POST /api/checks/:id/complete`

**Tapahtumat**
- `GET /api/events` · `GET /api/events/active`
- `POST /api/events {name, org_count?, dates?: {starts_on, opens_on|null, ends_on}}` (admin)
- `PATCH /api/events/:id {name?,org_count?,days?,dates?,status_override?}` (admin)
- Kaikki palauttavat myös `org_count`, `days_manual` ja `days_effective` (`event_metrics`, §3.7)

**Kirjaukset** (loki). Jokainen leimataan aktiiviseen tapahtumaan (event_id) ja käyttäjään.
- `POST /api/movements/add       {item_id, quantity, sponsored, note?}` (sponsored pakollinen, §3.8)
- `POST /api/movements/deploy    {item_id, location_id, quantity, note?, allow_negative?}`  (vienti; vaatii returnable)
- `POST /api/movements/return    {item_id, location_id, quantity, note?}`  (palautus; vaatii returnable)
- `POST /api/movements/consume   {item_id, quantity, location_id?, note?, allow_negative?}` (kulutus)
- `POST /api/movements/remove    {item_id, quantity, reason, location_id?, note?, allow_negative?}` (poisto)
- `POST /api/movements/inventory {item_id, counted, confirm?, note?}` (laskenta; vastaus `{status, expected, counted}`)
- `GET  /api/movements?event_id=&item_id=&type=&location_id=&from=&to=&limit=&offset=` → loki, uusin ensin
- `POST /api/movements/:id/void` → merkitsee rivin `voided=true` (oma kirjaus tai admin, muuten 403;
  tallentaa perujan ja ajan)

**Historiatuonti** (§3.9, admin). Poikkeus yllä olevaan: rivit kirjataan annettuun tapahtumaan ja
annetulle päivälle, ei aktiiviseen tapahtumaan eikä nykyhetkeen.
- `POST /api/movements/import {event_id, balance_with_additions, rows:[{item_id,date,quantity,type?,note?}]}`
  → `{batch, rows, balancing, inserted, event}`; 409 jos jokin saldo jäisi negatiiviseksi
  (koko tuonti perutaan), 404 jos tapahtumaa tai tuotetta ei löydy
- `GET /api/movements/imports` → tuontierät uusin ensin (rivimäärä, peruttujen määrä, aikaväli)
- `POST /api/movements/imports/:batch/undo` → merkitsee erän rivit `voided=true`

**Saldot & raportit** (§11)
- `GET /api/stock` → varastosaldo per tuote (+ pack_size → sekundäärimäärä)
- `GET /api/events/:id/report?group_by=day` → tapahtuman yhteenveto + päiväkohtainen kulutus
- `GET /api/reports/consumption?event_id=&date=&item_id=&category=` → kulutus (kpl + paino)
- `POST /api/reports/forecast {event_ids[], org_count, days?, category?}` → kulutusennuste
  (§3.7): per tuote kerroin, arvio molemmilla laskentatavoilla, varastosaldo, ostettava
  määrä, luottamustiedot ja pohjadata tapahtumittain
- `GET /api/reports/totals?event_ids=1,2&item_id=&category=` → kokonaiskulutus per tuote +
  tapahtumakohtainen erittely aikajärjestyksessä (kertymä)

**Validointi:** `deploy`/`return` vain kun `returnable=true` (muuten 400). `vienti`,
`kulutus` ja `poisto` vievät saldon miinukselle vain `allow_negative`-lipulla (muuten 409). `return` ei saa palauttaa
enempää kuin sijainnissa on ulkona (409).

## 9. Autentikointi & tietoturva

- Käyttäjätunnus + salasana (bcrypt cost ≥ 12). JWT httpOnly-cookiessa (30 pv).
- **Kaikki kirjautuneet** saavat kirjata, perua omat kirjauksensa, tehdä tarkastuksia ja
  lisätä sijainteja ja säilytyspaikkoja. Jokaisella on oma tili, joten loki kertoo tekijän.
- **Admin** lisäksi: käyttäjät, tapahtumat, historiatuonti, muiden kirjausten peruminen
  sekä sijaintien ja säilytyspaikkojen poistaminen käytöstä.
- Tilin poistaminen käytöstä estää uuden kirjautumisen, mutta avoin istunto on voimassa
  enintään 30 päivää (hyväksytty rajaus).
- Julkinen näkyvyys: cookie `Secure`+`SameSite=Lax`, login-rate limit (5 epäonnistunutta/15min/IP), ei
  julkista rekisteröitymistä, `helmet`, http→https. Postgres vain sisäverkossa (ei porttia
  ulos). Kaikki `/api/*` (paitsi login) vaatii cookien.

## 10. Frontend — näkymät

Mobile-first, isot napit, suomeksi. Alapalkki: Etusivu / Inventaario / Kirjaa / Raportit.

1. **Kirjautuminen.**
2. **Etusivu:** aktiivinen tapahtuma, isot napit Käytä ja Laske, yötarkastuksen tila,
   Tarkista saldo -lista, loppumassa ja loppu olevat tuotteet sekä viimeisimmät kirjaukset,
   joista omat voi perua. Ei linkkilistaa muihin näkymiin.
3. **Inventaario:** tuotelista varastosaldoineen ja pikkukuvineen, välilehdet
   Ruoka/Tavara/Kalusteet, haku + viivakoodiskannaus (avaa tuotteen). Välilehti ja haku
   ovat osoitteessa (`?cat=&q=`), joten tuotteesta palataan siihen näkymään josta lähdettiin.
   Tuotenäkymä: varastosaldo, kuva (ota/vaihda/poista, napautus suurentaa), viivakoodit
   (lisää/poista), montako ulkona (palautuvat, per sijainti), historia, muokkaa/arkistoi.
4. **Kirjaa (nopea vuo):** valitse toiminto (ei oletusta) → tuote (lista näyttää
   pikkukuvat; haun rinnalla viivakoodiskannaus, §3.10) → määrä ja toiminnon lisätiedot →
   vahvista. Viimeksi käytetty sijainti esitäyttyy vain vientiin ja palautukseen.
5. **Sijainnit:** listaa/luo/piilota sijainteja.
6. **Tapahtumat:** päivämäärät ja orgien määrä; admin voi avata tai sulkea käsin (§3.5).
7. **Raportit:** tapahtumavalinta → yhteenveto per tuote + päiväkohtainen kulutus; näyttää
   sekä laskentayksikön että painon. Vienti CSV:nä.
8. **Tuoteryhmät:** ryhmien luonti (nimi + perusyksikkö), jäsentuotteiden listaus
   muunnoskertoimineen, piilotus. Ryhmä valitaan tuotteen luonti- ja muokkauslomakkeessa.
9. **Ennuste:** suunnitellun tapahtuman orgit + kesto → laskentatapa (per orgi / per orgi
   per päivä) → vertailutapahtumien täppäys → per tuote arvioitu tarve, varastosaldo ja
   ostettava määrä + luottamustiedot. Kytkin **Ryhmittäin / Tuotteittain**: ryhmätaso on
   oletus (ostopäätös tehdään siellä), tuoterivit avautuvat ryhmän alle. Samalla sivulla
   kulutus yhteensä ja kertymä valituista tapahtumista (tai koko historiasta).
10. **Historiatuonti:** tapahtuman valinta → rivien liittäminen taulukosta (tuote, päivä,
    määrä) → esikatselu, joka kertoo mitkä rivit eivät kelpaa ja miksi → tuonti. Aiemmat
    tuonnit listataan ja kukin voidaan perua kokonaan.
11. **Käyttäjät** (admin).
12. **Tarkastus:** yötarkastus ja purkuinventaario (§3.12).
13. **Säilytyspaikat:** paikat ja niiden tuotteet.

UX: miinussaldosta varoitetaan ennen tallennusta. Määrät sallivat desimaalit. Laskenta ei
näytä saldoa ennen kuin luku on syötetty (§3.2).

## 11. Raportit

Kaikki raportit ovat lokin (`movements`) suodatusta ja summausta. Päiväryhmittely käyttää
**cateringpäivää** (vaihtuu klo 06 Helsingin aikaa): `catering_day(created_at)`.
Vain `voided = FALSE` rivit lasketaan.

**Kulutus per tuote per päivä** — ydinraportti. Esim. "päivänä X Leivän kulutus 12 pkt":
```sql
SELECT catering_day(m.created_at) AS pvm,
       i.name, i.unit, i.pack_size, i.pack_unit,
       SUM(m.quantity) AS maara_unit,
       SUM(m.quantity) * i.pack_size AS maara_sekundaari
FROM movements m JOIN items i ON i.id = m.item_id
WHERE m.type = 'kulutus' AND m.voided = FALSE
  AND m.event_id = $1              -- valinnainen tapahtumasuodatus
GROUP BY pvm, i.id
ORDER BY pvm, i.name;
```
→ näytetään "12 pkt (2,0 kg)". Sama kaava ilman `event_id`-ehtoa antaa koko historian.

**Tapahtuman yhteenveto** (`GET /api/events/:id/report`): per tuote lisätty (Σ lisays),
käytetty (Σ kulutus), poistettu syittäin (Σ poisto), ulkona nyt (location_stock summa), varastosaldo nyt. `group_by=day`
lisää päiväkohtaisen kulutuserittelyn yllä olevalla kaavalla.

**Kulutusennuste** (`POST /api/reports/forecast`, §3.7): kulutus summataan per tuote per
tapahtuma, suhteutetaan `event_metrics`-näkymän orgimäärään (ja kestoon) ja kerrotaan
suunnitellun tapahtuman koolla. Vain `kulutus`-tyyppi lasketaan menekiksi — `vienti` ja
`palautus` vain liikuttavat palautuvia edestakaisin eivätkä kuvaa kulumista.

**Kokonaiskulutus ja kertymä** (`GET /api/reports/totals`): sama data ilman ennustetta —
per tuote yhteensä (kaksoisyksiköllä) sekä tapahtumakohtainen erittely aikajärjestyksessä,
josta käyttöliittymä laskee juoksevan kertymän.

## 12. Julkaisu

`docker-compose.yml` — palvelut:
- `db`: postgres:16, volume `pgdata`, **ei porttia ulos**.
- `app`: buildaa backendin + frontendin, ajaa migraatiot + seedin käynnistyksessä,
  tarjoilee portista 8080 (ei suoraan internetiin).
- `caddy`: portit 80/443, automaattinen Let's Encrypt -TLS domainille, http→https, proxy
  → `app:8080`. Ainoa julkisesti avoin palvelu.

`.env.example`:
```
POSTGRES_USER=catering
POSTGRES_PASSWORD=vaihda_tama
POSTGRES_DB=catering
DATABASE_URL=postgres://catering:vaihda_tama@db:5432/catering
JWT_SECRET=vaihda_tama_pitka_satunnainen
ADMIN_USERNAME=admin
ADMIN_PASSWORD=vaihda_tama
APP_PORT=8080
DOMAIN=catering.esimerkki.fi
ACME_EMAIL=oma@sposti.fi
```

Käynnistys: (1) odota db, (2) aja migraatiot, (3) aja seed (idempotentti), (4) käynnistä
palvelin. `scripts/backup.sh` = `pg_dump` → aikaleimattu `.sql.gz`; READMEen ohje
ajastetusta (cron) varmuuskopiosta.

## 13. Seed-data (idempotentti)

Luo jos ei ole: admin-käyttäjä (`ADMIN_USERNAME`/`ADMIN_PASSWORD`) ja **Varasto**-sijainti
(`kind='varasto'`). Ei muita pakollisia rivejä.

## 14. Ei kuulu tähän versioon

Offline-tila, useampi varasto, toimittaja-/hinta-/kustannushallinta, monikielisyys.

Viivakoodi (§3.10) **kuuluu** toteutukseen, mutta vain hakutapana: koodi → tuote. Ei
tuotetietojen hakua ulkoisista tuotetietokannoista, ei koodin luomista omille tuotteille,
ei viivakoodin perusteella tehtävää automaattikirjausta.

Kulutusennuste (§3.7) **kuuluu** toteutukseen, mutta pysyy tarkoituksella yksinkertaisena:
painotettu keskiarvo valituista tapahtumista. Ei tuoreuspainotusta, ei kausivaihtelun
mallinnusta, ei automaattista tilausten lähetystä.

## 15. Hyväksymiskriteerit

1. `docker compose up -d` nostaa sovelluksen; migraatiot + seed ajetaan; admin kirjautuu.
2. Voi luoda tuotteen (kaikki kolme kategoriaa, kaksoisyksikkö) ja se näkyy oikealla
   välilehdellä varastosaldoineen.
3. **Lisäys** kasvattaa varastosaldoa; **kulutus** pienentää; saldo lasketaan lokista.
4. **Palautuva** tuote: vienti sijaintiin pienentää varastoa ja kasvattaa sijainnin saldoa;
   palautus palauttaa. Kuluvaa tuotetta ei voi viedä (400).
5. Varastosaldon voi viedä miinukselle vain varoituksen jälkeen; tuote ilmestyy silloin
   Tarkista saldo -listalle.
6. **Laske:** annettu luku korjaa varastosaldon täsmälleen siihen. Kuluvan tuotteen vaje
   näkyy käyttönä, muu ero saldokorjauksena. Suuri ero pitää vahvistaa.
7. Väärän kirjauksen voi korjata `void`illa: saldo palautuu, molemmat näkyvät lokissa.
8. **Raportti** antaa tapahtuma- ja päiväkohtaisen kulutuksen per tuote sekä laskenta-
   yksikössä että painossa (esim. "12 pkt (2,0 kg)").
9. Audit-loki näyttää jokaisesta kirjauksesta kuka, mitä, milloin, tyyppi, sijainti,
   tapahtuma.
10. **Tuotekuva:** puhelimella otettu kuva tallentuu tuotteelle, näkyy pikkukuvana listoissa
    ja pienenee automaattisesti alle ~180 kt:n; ylisuuri tai ei-kuva torjutaan (413/400).
11. **Historiatuonti:** taulukosta liitetyt rivit tallentuvat annetulle päivälle ja annettuun
    tapahtumaan, tuntematon tuotenimi tai virheellinen päivä raportoidaan tuomatta mitään,
    ja koko tuontierän voi perua yhdellä toiminnolla.
12. **Tuoteryhmä:** kahden eri merkkisen ja eri pakkauskokoisen tuotteen kulutus summautuu
    ryhmän perusyksikössä (esim. 500 g ja 1 kg juustopakkaukset kiloina), ja tuote jonka
    yksikköä ei voi muuntaa jää summan ulkopuolelle näkyvällä huomautuksella.
13. **Sponsorius:** lisäyksen voi merkitä lahjoitukseksi; se ei muuta kulutusta eikä
    ennusteen tarvetta, mutta näkyy omana lukunaan ennusteessa ja tapahtumaraportissa.
14. **Viivakoodi:** tuotteelle liitetty koodi löytää tuotteen sekä kirjatessa että
    inventaariossa — kameralla luettuna tai käsin kirjoitettuna, sekä Androidilla että
    iPhonella. Sama koodi ei voi kuulua kahdelle tuotteelle (409), ja tuntematon koodi
    kertoo ettei sitä ole liitetty.
15. **Ennuste:** tapahtumalle voi kirjata orgien määrän ja keston; kun kaksi aiempaa
    tapahtumaa on valittu pohjaksi, ennuste antaa per tuote arvioidun tarpeen, varasto-
    saldon ja ostettavan määrän molemmilla laskentatavoilla. Tapahtuma jolta puuttuu
    orgimäärä jätetään laskennasta pois ja siitä huomautetaan.
16. **Tarkastus:** kahden paikan tuotteen saldo korjautuu vasta kun molemmat on laskettu, ja
    kaksi samanaikaista laskijaa päätyy samaan tarkastukseen.
17. **Tapahtuma** aktivoituu alkupäivänä klo 06 ja sulkeutuu loppupäivän jälkeen ilman
    kenenkään toimia.

## 16. Lukitut oletukset (toteuta näin)

- Varasto on oletussijainti; saldo lasketaan lokista, ei tallenneta lukuna.
- Palautuva vs. kuluva on **tuotteen** ominaisuus (`returnable`), valitaan tuotetta
  luodessa.
- Kulutus poistaa pysyvästi; sijainti on kulutuksessa vain valinnainen raporttimerkintä.
- Laskenta on vapaaehtoinen toiminto milloin vain, ei pakollinen portti.
- Säilytyspaikoilla ei ole omia saldoja eikä siirtoja kirjata.
- Luvattuja sponsorituotteita eikä euroja seurata.
- Yksi varasto, yksi aktiivinen tapahtuma kerrallaan. Varastosaldo jatkuu tapahtumien yli.
- Kertaluontoinen tuote (esim. sponsorituote) hoidetaan arkistoimalla, ei erillismekanismilla.
- Cateringpäivä vaihtuu klo 06 Europe/Helsinki-ajassa.
