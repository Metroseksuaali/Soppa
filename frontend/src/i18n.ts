// Keskitetty lokalisaatio — kaikki käyttöliittymän tekstit ovat täällä.
// Muokataksesi UI:ssa näkyviä tekstejä, muuta arvoja tässä tiedostossa.
// Dynaamiset tekstit (joissa on muuttuva osa) ovat funktioita.
//
// Sovellus on yksikielinen (suomi). Jos joskus tarvitaan useampi kieli, tämän
// objektin voi monistaa kielikohtaiseksi ja valita aktiivisen kielen ajossa.

export const t = {
  app: {
    name: 'Soppa',
    tagline: 'Catering-varastonhallinta',
    unknownError: 'Tuntematon virhe',
  },

  // Navigaatio (mobiilin alapalkki + työpöydän sivupalkki)
  nav: {
    home: 'Etusivu',
    inventory: 'Inventaario',
    log: 'Kirjaa',
    reports: 'Raportit',
    forecast: 'Ennuste',
    runway: 'Riittävyys',
    importData: 'Historiatuonti',
    groups: 'Tuoteryhmät',
    locations: 'Sijainnit',
    check: 'Tarkastus',
    places: 'Säilytyspaikat',
    events: 'Tapahtumat',
    users: 'Käyttäjät',
    // Sivupalkin ryhmäotsikot. Ensimmäinen ryhmä (perusnavigaatio) on
    // tarkoituksella nimetön — otsikko sille ei kertoisi mitään.
    groupMonitoring: 'Seuranta',
    groupManage: 'Hallinta',
    // Mobiilin alapalkin viides nappi: avaa loput näkymät, jotka eivät mahdu
    // palkkiin. "Valikko" eikä "Lisää", ettei sekoitu kirjaustyyppiin Lisää.
    more: 'Valikko',
  },

  // Yläpalkki
  header: {
    activeEvent: 'Aktiivinen tapahtuma',
    noActiveEvent: 'Ei aktiivista tapahtumaa',
    logout: 'Kirjaudu ulos',
    toggleTheme: 'Vaihda vaalea/tumma teema',
  },

  // Yleiset, monessa paikassa käytetyt
  common: {
    back: 'Takaisin',
    close: 'Sulje',
    edit: 'Muokkaa',
    save: 'Tallenna',
    saving: 'Tallennetaan…',
    create: 'Luo',
    add: 'Lisää',
    optionalShort: '(valinn.)',
    note: 'Muistiinpano',
    name: 'Nimi',
    unit: 'Yksikkö',
    packSize: 'Pakkauskoko',
    packUnit: 'Pakkausyksikkö',
    returnable: 'Palautuva',
    consumable: 'Kuluva',
    stock: 'Varastosaldo',
    remove: 'Poista',
    cateringDay: 'Cateringpäivä vaihtuu klo 06: yöllä tehdyt kirjaukset kuuluvat edelliselle päivälle.',
  },

  // Kategoriat — täysi muoto (välilehdet, valinta, raportit)
  categories: {
    ruoka: 'Ruoka',
    tavara: 'Tavara',
    kaluste: 'Kalusteet',
  } as Record<string, string>,

  // Kategoriat — lyhyt muoto (pienet merkit / chipit)
  categoriesShort: {
    ruoka: 'Ruoka',
    tavara: 'Tavara',
    kaluste: 'Kaluste',
  } as Record<string, string>,

  // Kirjaustyypit lokissa. Sama verbi kuin toiminnoissa (log.actions): Käytä -> Käytetty.
  movementTypes: {
    lisays: 'Lisätty',
    vienti: 'Viety',
    palautus: 'Palautettu',
    kulutus: 'Käytetty',
    inventointi: 'Laskettu',
    poisto: 'Poistettu',
  } as Record<string, string>,

  // Poiston syyt
  removeReasons: {
    lootti: 'Lootti',
    rikkoontunut: 'Rikkoontunut',
    kadonnut: 'Kadonnut',
    pilaantunut: 'Pilaantunut',
  } as Record<string, string>,

  // Kirjautuminen
  login: {
    subtitle: 'Kirjaudu sisään',
    username: 'Käyttäjätunnus',
    password: 'Salasana',
    submit: 'Kirjaudu',
    submitting: 'Kirjaudutaan…',
    failed: 'Kirjautuminen epäonnistui',
  },

  // Etusivu
  home: {
    welcome: (name: string) => `Tervetuloa, ${name}`,
    activeEventTag: 'Aktiivinen tapahtuma',
    noEventNotice: 'Ei aktiivista tapahtumaa. Käyttöä voi kirjata vain tapahtuman aikana.',
    setEvent: 'Aseta päivämäärät',
    outOfStock: 'Loppu varastosta',
    checkStock: 'Tarkista saldo',
    checkStockHint: 'Saldo on miinuksella: jokin kirjaus puuttuu. Laske tuote, niin saldo korjautuu.',
    nightCheck: 'Yötarkastus',
    nightCheckOpen: (done: number, total: number) => `Kesken: ${done}/${total} laskettu`,
    nightCheckDone: (who: string) => `Tehty tältä päivältä (${who})`,
    nightCheckTodo: 'Tältä päivältä tekemättä',
    recent: 'Viimeisimmät kirjaukset',
    noRecent: 'Ei kirjauksia.',
    runwayWarning: 'Loppumassa kesken tapahtuman',
    runwayAll: 'Katso kaikki',
  },

  // Inventaario-listaus
  inventory: {
    title: 'Inventaario',
    newItem: '+ Uusi tuote',
    search: 'Hae tuotetta…',
    empty: 'Ei tuotteita tässä kategoriassa.',
  },

  // Uuden/muokattavan tuotteen lomake
  itemForm: {
    createTitle: 'Uusi tuote',
    editTitle: 'Muokkaa tuotetta',
    category: 'Kategoria',
    unitPlaceholder: 'kpl, pkt, l, kg',
    packSizeLabel: 'Pakkauskoko (valinn.)',
    packSizePlaceholder: 'esim. 0,167',
    packUnitPlaceholder: 'kg, l',
    noteLabel: 'Muistiinpano (valinn.)',
    create: 'Luo tuote',
    group: 'Tuoteryhmä (valinn.)',
    noGroup: '— ei ryhmää —',
    groupHint: 'Ryhmä yhdistää saman tarpeen eri brändit ennusteessa (esim. "Juusto").',
    groupIncompatible: (base: string) =>
      `Huom: tuotteen määrää ei voi muuntaa ryhmän perusyksikköön (${base}). Lisää pakkauskoko, tai tuote jää ryhmäsumman ulkopuolelle.`,
  },

  // Tuotenäkymä
  item: {
    archived: 'Arkistoitu',
    logAction: 'Kirjaa',
    unarchive: 'Palauta käyttöön',
    archive: 'Arkistoi',
    outAtLocations: 'Ulkona sijainneissa',
    history: 'Historia',
    noHistory: 'Ei kirjauksia.',
    voided: '(peruttu)',
    voidedBy: (who: string, when: string) => `(peruttu: ${who} ${when})`,
    fromCheck: 'Tarkastus',
    counted: (val: string) => `Laskettu: ${val}`,
    voidButton: 'Peru',
    voidConfirm: 'Perutaanko tämä kirjaus?',
  },

  // Tuotekuva
  photo: {
    title: 'Kuva',
    none: 'Ei kuvaa',
    hint: 'Ota kuva tuotteesta — helpottaa samankaltaisten tunnistamista.',
    take: 'Ota kuva',
    gallery: 'Valitse kuva',
    replace: 'Vaihda kuva',
    remove: 'Poista kuva',
    removeConfirm: 'Poistetaanko tuotteen kuva?',
    processing: 'Käsitellään kuvaa…',
    uploading: 'Lähetetään…',
    saved: (size: string) => `Kuva tallennettu (${size})`,
    open: 'Avaa kuva',
    close: 'Sulje',
    alt: (name: string) => `Kuva tuotteesta ${name}`,
  },

  // Viivakoodi (skannaus kameralla + käsin syöttö)
  barcode: {
    title: 'Viivakoodit',
    scan: 'Skannaa',
    scanTitle: 'Skannaa viivakoodi',
    aim: 'Kohdista viivakoodi kameraan.',
    manualLabel: 'Tai kirjoita koodi',
    manualPlaceholder: 'esim. 6408430000012',
    manualSubmit: 'Hae',
    starting: 'Käynnistetään kameraa…',
    // Selaimissa joissa ei ole omaa viivakoodilukijaa (iPhone, Firefox) ladataan lukija
    // erikseen — kerrotaan miksi ensimmäinen avaus kestää hetken.
    loadingDecoder: 'Ladataan viivakoodilukijaa…',
    decoderFailed: 'Viivakoodilukijan lataus epäonnistui. Kirjoita koodi käsin.',
    // Kameran esto on tavallisin virhe — kerrotaan mitä tehdä, ei vain että meni pieleen.
    denied: 'Kameraa ei saatu käyttöön. Salli kamera selaimen asetuksista, tai kirjoita koodi käsin.',
    noCamera: 'Kameraa ei löytynyt. Kirjoita koodi käsin.',
    noCameraApi: 'Tämä selain ei anna pääsyä kameraan. Kirjoita koodi käsin.',
    insecure: 'Kamera vaatii HTTPS-yhteyden. Kirjoita koodi käsin.',
    notFound: (code: string) => `Viivakoodia ${code} ei ole liitetty mihinkään tuotteeseen.`,
    notFoundHint: 'Avaa oikea tuote ja liitä koodi sille — sen jälkeen skannaus löytää sen.',
    archivedItem: (name: string) => `Tuote ${name} on arkistoitu — palauta se käyttöön tuotesivulta.`,
    lookupFailed: 'Koodin haku epäonnistui.',
    // Tuotenäkymän kortti
    none: 'Ei viivakoodeja.',
    hint: 'Liitä tuotteen pakkauksen viivakoodi, niin sen löytää kirjatessa skannaamalla.',
    add: 'Lisää koodi',
    added: (code: string) => `Viivakoodi ${code} liitetty.`,
    removeConfirm: (code: string) => `Poistetaanko viivakoodi ${code}?`,
    remove: 'Poista viivakoodi',
  },

  // Kirjaa-näkymä
  log: {
    title: 'Kirjaa',
    // Toimintojen nimet käskymuodossa (napit ja otsikko). Kirjaustyypin nimi
    // substantiivina on t.movementTypes — sitä käytetään vahvistuksissa ja lokissa.
    actions: {
      lisays: 'Lisää',
      vienti: 'Vie',
      palautus: 'Palauta',
      kulutus: 'Käytä',
      inventointi: 'Laske',
      poisto: 'Poista',
    } as Record<string, string>,
    done: (type: string, item: string) => `${type}: ${item}`,
    // Toiminto valitaan ensin ja se näkyy koko ajan — vaiheiden numerot ovat
    // teksteissä, joten järjestystä ei voi vaihtaa koskematta näihin.
    step1Action: '1. Toiminto',
    step2Item: '2. Tuote',
    balance: (val: string) => `Saldo: ${val}`,
    change: 'Vaihda',
    noMatches: 'Ei osumia.',
    noReturnable: 'Ei palautuvia (vietäviä) tuotteita.',
    // Kerrotaan miksi lista on lyhyempi kuin inventaariossa.
    onlyReturnableShown: 'Vie ja Palauta koskevat vain palautuvia tuotteita, joten lista näyttää vain ne.',
    // Kun valittu tuote ei kelpaa valitulle toiminnolle, sanotaan se — ennen
    // tämä vaihtoi toiminnon lisäykseksi käyttäjän huomaamatta.
    returnableOnlyBlocked: (action: string, item: string) =>
      `${action} ei sovi tuotteelle ${item}, koska se on kuluva. Valitse palautuva tuote tai toinen toiminto.`,
    returnableOnlyShort: 'Vain palautuville tuotteille',
    step3Counted: (unit: string) => `3. Laskettu määrä (${unit})`,
    step3Quantity: (unit: string) => `3. Määrä (${unit})`,
    location: 'Sijainti',
    locationOptional: ' (valinnainen)',
    noLocationOption: '— ei sijaintia —',
    chooseLocation: 'Valitse sijainti',
    confirm: (action: string) => `Vahvista: ${action}`,
    chooseAction: 'Valitse ensin, mitä teet.',
    consumeNeedsEvent: 'Käytä on valittavissa vain tapahtuman aikana.',
    negativeWarning: (after: string) =>
      `Saldo ei riitä: kirjauksen jälkeen se olisi ${after}. Voit silti tallentaa, ja tuotteelle tulee "Tarkista saldo" -ilmoitus.`,
    reason: 'Syy',
    removeFrom: 'Mistä poistetaan',
    fromStorage: 'Varastosta',
    origin: 'Mistä tavara tuli',
    bought: 'Ostettu',
    fromSponsor: 'Sponsorilta',
    countAllPlaces: (places: string) => `Laske kaikki paikat yhteen: ${places}.`,
    countBlind: 'Saldo näytetään vasta, kun olet syöttänyt lasketun määrän.',
    chooseItemError: 'Valitse tuote',
  },

  // Laskenta: tulos ja suuren eron vahvistus
  count: {
    confirmTitle: 'Tarkista luku',
    confirmBody: (item: string) => `${item}: laskettu määrä poikkeaa paljon saldosta. Onhan kaikki varmasti laskettu?`,
    counted: 'Laskettu',
    expected: 'Saldo',
    diff: 'Ero',
    recount: 'Laske uudelleen',
    saveIn: (s: number) => `Tallenna (${s})`,
    match: 'Täsmää saldoon',
    corrected: (expected: string, diff: string) => `Saldo oli ${expected}, ero ${diff}`,
    partial: 'Tallessa. Saldo korjataan, kun tuotteen muutkin paikat on laskettu.',
    missing: (qty: string) => `Puuttuu ${qty}. Merkitse syy Puuttuvat-kohdassa.`,
  },

  // Tarkastukset
  check: {
    title: 'Tarkastus',
    kinds: { yo: 'Yötarkastus', purku: 'Purkuinventaario' } as Record<string, string>,
    intro: {
      yo: 'Laske kuluvat tuotteet säilytyspaikka kerrallaan. Usea voi laskea yhtä aikaa.',
      purku: 'Palauta ensin tavarat sijainneista ja laske sitten kaikki, myös kalusteet. Lopuksi merkitään puuttuvat.',
    } as Record<string, string>,
    start: 'Aloita',
    last: (when: string, who: string) => `Viimeksi ${when}, ${who}`,
    day: (d: string) => `Cateringpäivä ${d}`,
    progress: (done: number, total: number) => `${done}/${total} laskettu`,
    noPlace: 'Ei säilytyspaikkaa',
    noPlaceHint: 'Valitse tuotteille paikka Säilytyspaikat-sivulla, niin ne löytyvät oikealta listalta.',
    empty: 'Ei laskettavia tuotteita.',
    stepLocations: '1. Palauta sijainneista',
    stepCount: '2. Laske säilytyspaikat',
    stepMissing: '3. Puuttuvat',
    allReturned: 'Kaikki sijainnit on tyhjennetty.',
    noMissing: 'Mitään ei puutu tähän mennessä lasketuista.',
    missingHint: 'Merkitse syy vasta, kun tavaraa ei enää löydy.',
    missingAt: (loc: string) => `Yhä sijainnissa ${loc}`,
    missingStorage: 'Puuttuu varastosta',
    missingConfirm: (qty: string, item: string, reason: string) => `${item}, ${qty}: merkitäänkö syyksi ${reason}?`,
    assign: 'Vastuuhenkilö',
    unassigned: 'Ei vastuuhenkilöä',
    complete: 'Päätä tarkastus',
    completeConfirm: (n: number) =>
      n > 0 ? `${n} kohtaa on laskematta. Niiden saldo ei muutu. Päätetäänkö tarkastus?` : 'Päätetäänkö tarkastus?',
    missingLeft: (n: number) => `Lisäksi ${n} puuttuvaa tuotetta on ilman syytä.`,
    otherPlaces: (n: number) => (n === 1 ? 'Myös yhdessä muussa paikassa' : `Myös ${n} muussa paikassa`),
    quantity: (item: string) => `Määrä: ${item}`,
    showAll: 'Näytä kaikki',
  },

  // Säilytyspaikat
  places: {
    title: 'Säilytyspaikat',
    intro:
      'Missä tuotteita pidetään, esim. Kylmiö tai Jääkaappi. Tarkastus tehdään paikka kerrallaan. Tuote voi olla monessa paikassa, eikä siirtoja niiden välillä kirjata.',
    newPlaceholder: 'Uuden paikan nimi',
    items: (n: number) => (n === 1 ? '1 tuote' : `${n} tuotetta`),
    removeConfirm: (name: string, n: number) =>
      n > 0 ? `Poistetaanko ${name}? ${n} tuotetta irrotetaan siitä.` : `Poistetaanko ${name}?`,
    empty: 'Ei säilytyspaikkoja.',
    itemHint: 'Valitse kaikki paikat, joissa tuotetta on.',
    manage: 'Hallitse paikkoja',
  },

  // Sijainnit
  locations: {
    title: 'Sijainnit',
    newPlaceholder: 'Uuden sijainnin nimi',
    warehouseTag: 'Varasto',
    hiddenTag: 'Piilotettu',
    hide: 'Piilota',
    show: 'Näytä',
    itemsOut: (n: number) => (n === 1 ? '1 tuote ulkona' : `${n} tuotetta ulkona`),
    nothingOut: 'Ei mitään ulkona',
    listHint: 'Avaa sijainti nähdäksesi mitä siellä on ja palauttaaksesi tavarat.',
  },

  // Sijaintinäkymä (mitä täällä on + palautus)
  locationDetail: {
    outNow: 'Ulkona nyt',
    outEmpty: 'Täällä ei ole mitään ulkona.',
    returnHint: 'Rastita mitä sait haettua. Määrää voi muuttaa, jos osa jää.',
    selectAll: 'Valitse kaikki',
    clearSelection: 'Tyhjennä',
    returnSelected: (n: number) => `Palauta varastoon (${n})`,
    returning: 'Palautetaan…',
    returned: (n: number) => (n === 1 ? '1 tuote palautettu varastoon' : `${n} tuotetta palautettu varastoon`),
    partialFailed: (n: number, reason: string) => `${n} epäonnistui: ${reason}`,
    consumedHere: 'Käytetty täällä',
    consumedInEvent: (name: string) => `Tapahtumassa ${name}`,
    consumedAllTime: 'Kaikki kirjaukset (ei aktiivista tapahtumaa)',
    consumedEmpty: 'Ei käyttökirjauksia tähän sijaintiin.',
  },

  // Kalenteri (DateField)
  calendar: {
    choose: 'Valitse päivä',
    clear: 'Tyhjennä',
    prevMonth: 'Edellinen kuukausi',
    nextMonth: 'Seuraava kuukausi',
    prevYear: 'Edellinen vuosi',
    nextYear: 'Seuraava vuosi',
    weekdays: ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'],
    months: [
      'Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu',
      'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu',
    ],
  },

  // Tapahtumat
  events: {
    title: 'Tapahtumat',
    newPlaceholder: 'Uuden tapahtuman nimi',
    activeTag: 'Aktiivinen',
    dates: (from: string, to: string) => `${from}–${to}`,
    opens: (d: string) => `ovet ${d}`,
    noDates: 'Päivämääriä ei ole asetettu',
    startsOn: 'Alkaa (rakennus)',
    opensOn: 'Ovet aukeavat (valinnainen)',
    endsOn: 'Loppuu (purku)',
    datesHint:
      'Tapahtuma on aktiivinen alkupäivästä loppupäivään, rakennus ja purku mukaan lukien. Päivä vaihtuu klo 06.',
    manualOpen: 'Avattu käsin',
    manualClosed: 'Suljettu käsin',
    followDates: 'Seuraa päivämääriä',
    closeConfirm: (name: string) => `Suljetaanko ${name}? Käyttöä ei voi sen jälkeen kirjata.`,
    report: 'Raportti',
    activate: 'Avaa heti',
    close: 'Sulje tapahtuma',
    // Ennustelaskennan mitat
    orgCount: 'Orgeja',
    orgCountShort: (n: number) => `${n} orgia`,
    orgCountMissing: 'Orgien määrä puuttuu',
    days: 'Kestoa (pv)',
    daysShort: (n: number) => `${n} pv`,
    daysAuto: ' (arvio)',
    edit: 'Muokkaa tietoja',
  },

  // Tuoteryhmät
  groups: {
    title: 'Tuoteryhmät',
    intro:
      'Ryhmä kokoaa saman tarpeen eri brändit ja pakkauskoot yhteen: "Juusto" voi sisältää Arki juustoviipaleen ja Oltermannin. Ennuste ja raportit voivat laskea ryhmän yhtenä lukuna.',
    newPlaceholder: 'Uuden ryhmän nimi',
    baseUnit: 'Perusyksikkö',
    baseUnitHint:
      'Yksikkö johon ryhmän tuotteet muunnetaan. Tuotteella pitää olla pakkauskoko tässä yksikössä (esim. 500 g pkt → 0,5 kg), tai sen oma yksikkö on jo sama.',
    itemCount: (n: number) => (n === 1 ? '1 tuote' : `${n} tuotetta`),
    incompatibleCount: (n: number) => `${n} ei yhteismitallinen`,
    hiddenTag: 'Piilotettu',
    hide: 'Piilota',
    show: 'Näytä',
    rename: 'Nimeä uudelleen',
    members: 'Ryhmän tuotteet',
    noMembers: 'Ei tuotteita tässä ryhmässä.',
    factor: (itemUnit: string, factor: string, baseUnit: string) =>
      `1 ${itemUnit} = ${factor} ${baseUnit}`,
    factorMissing: 'Yksikköä ei voi muuntaa',
    empty: 'Ei tuoteryhmiä.',
  },

  // Käyttäjät
  users: {
    title: 'Käyttäjät',
    newButton: '+ Uusi',
    adminTag: 'Admin',
    inactiveTag: 'Poissa',
    createTitle: 'Uusi käyttäjä',
    displayName: 'Näyttönimi',
    passwordHint: 'Salasana (vähint. 6 merkkiä)',
    admin: 'Ylläpitäjä',
    create: 'Luo käyttäjä',
    editTitle: (username: string) => `Muokkaa: ${username}`,
    activeCheckbox: 'Aktiivinen (voi kirjautua)',
    newPasswordHint: 'Uusi salasana (jätä tyhjäksi ellei vaihdeta)',
  },

  // Raportit
  reports: {
    title: 'Raportit',
    event: 'Tapahtuma',
    chooseEvent: 'Valitse tapahtuma',
    activeSuffix: ' (aktiivinen)',
    choosePrompt: 'Valitse tapahtuma nähdäksesi raportin.',
    exportCsv: 'Vie CSV',
    perItem: 'Yhteenveto per tuote',
    noMovements: 'Ei kirjauksia tässä tapahtumassa.',
    added: 'Lisätty',
    item: 'Tuote',
    addedSponsored: 'Tästä sponsorilta',
    sponsoredPart: (qty: string) => `sponsorilta ${qty}`,
    consumed: 'Käytetty',
    removed: 'Poistettu',
    outNow: 'Ulkona nyt',
    stockNow: 'Varastosaldo',
    perDay: 'Käytetty päivittäin',
    fileName: 'raportti',
    csv: {
      item: 'Tuote',
      category: 'Kategoria',
      added: 'Lisätty',
      consumed: 'Käytetty',
      removed: 'Poistettu',
      outNow: 'Ulkona nyt',
      stock: 'Varastosaldo',
      unit: 'Yksikkö',
      weight: 'Paino/sek.',
      day: 'Päivä',
      consumption: 'Käytetty',
      weightPlain: 'Paino',
    },
  },

  // Riittävyys — kestääkö saldo tapahtuman loppuun
  runway: {
    title: 'Riittävyys',
    intro:
      'Kestääkö varastosaldo tapahtuman loppuun? Arvio lasketaan tämän tapahtuman omasta päivämenekistä — ei kiinteistä raja-arvoista. Mitä tasaisempi menekki on ollut, sitä varmempi arvio.',
    event: 'Tapahtuma',
    chooseEvent: 'Valitse tapahtuma',
    activeSuffix: ' (aktiivinen)',
    choosePrompt: 'Valitse tapahtuma nähdäksesi riittävyyden.',

    // Verdiktit
    verdicts: {
      ei_riita: 'Ei riitä',
      tiukalla: 'Tiukalla',
      riittaa: 'Riittää',
      ei_verdiktia: 'Ei arviota',
    } as Record<string, string>,
    verdictHint: {
      ei_riita: 'Loppuu kesken myös lievimmällä havaitulla päivämenekillä.',
      tiukalla: 'Riittää keskimenekillä, mutta ei jos jokainen päivä on kovimman luokkaa.',
      tiukalla_vajaa: 'Ei riitä keskimenekillä, vain jos loput päivät ovat lievimmän luokkaa.',
      riittaa: 'Riittää myös silloin, jos jokainen jäljellä oleva päivä on kovin havaittu.',
    } as Record<string, string>,

    // Yhteenveto
    summaryBad: (n: number) => `${n} ei riitä`,
    summaryTight: (n: number) => `${n} tiukalla`,
    allOk: 'Kaikki seuratut tuotteet riittävät tapahtuman loppuun.',
    remaining: (n: number) => (n === 1 ? '1 päivä jäljellä' : `${n} päivää jäljellä`),

    // Rivin tiedot
    stockNow: 'Varastosaldo',
    rate: 'Päivämenekki',
    runOut: 'Loppu',
    lasts: (days: string) => `Riittää n. ${days}`,
    lastsRange: (min: string, max: string) => `Riittää ${min}–${max}`,
    lastsOver: (days: string) => `Riittää yli ${days}`,
    days: (n: string) => `${n} pv`,
    basisOne: 'yhden päivän perusteella',
    basisMany: (n: number) => `keskimäärin ${n} päivältä`,
    shortfall: (qty: string) => `Puuttuu n. ${qty}`,
    shortfallWorst: (qty: string) => `Kovimmalla menekillä puuttuisi ${qty}`,

    // Palkki
    barEnd: 'tapahtuma loppuu',
    barAria: (name: string, lasts: string, remaining: number) =>
      `${name}: riittää noin ${lasts}, tapahtumaa jäljellä ${remaining} päivää.`,

    // Tyhjät ja puutteelliset tilat
    noConsumption:
      'Tässä tapahtumassa ei ole vielä käyttökirjauksia. Riittävyys lasketaan heti, kun ensimmäinen käyttö on kirjattu.',
    noDuration:
      'Tapahtumalle ei ole asetettu loppupäivää, joten jäljellä olevia päiviä ei tiedetä. Riittoisuus näkyy päivinä, mutta ei arviota riittääkö se loppuun asti.',
    setDuration: 'Aseta päivät',
    beforeOpening: (d: string) =>
      `Ovet aukeavat ${d}. Rakennuspäivinä kuluu vähemmän, joten "riittää"-arvio annetaan vasta sen jälkeen.`,
    buildOnly: 'vain rakennuspäiviltä',
    eventOver: 'Tapahtuman viimeinen päivä on jo menossa tai ohi — jäljellä olevia päiviä ei ole.',
  },

  // Historiatuonti
  importPage: {
    title: 'Historiatuonti',
    intro:
      'Tuo menneen tapahtuman kulutus lokiin päivätasolla. Rivit leimataan valittuun tapahtumaan, joten päiväkohtainen erittely ja ennuste saavat oikean historian.',
    eventTitle: '1. Tapahtuma',
    chooseEvent: 'Valitse tapahtuma',
    eventHint: 'Rivit kirjataan tähän tapahtumaan — ei aktiiviseen.',
    dataTitle: '2. Rivit',
    formatHint:
      'Yksi rivi per tuote ja päivä: tuote, päivä, määrä — erottimena sarkain tai puolipiste. Voit liittää suoraan taulukkolaskennasta. Neljäs sarake (kulutus / lisäys) on valinnainen, oletus kulutus. Viides sarake "sponsori" merkitsee lisäyksen lahjoitukseksi.',
    example: 'Esimerkki:\nJuusto\t4.8.2026\t12\nKertismuki\t4.8.2026\t450\nJuusto\t5.8.2026\t9,5',
    placeholder: 'Liitä rivit tähän…',
    balanceLabel: 'Luo jokaiselle kulutukselle vastaava lisäys',
    balanceHint:
      'Pitää nykyisen varastosaldon ennallaan: historian kulutus ei syö tämänhetkistä saldoa. Ota pois päältä jos tuot myös ostomäärät itse lisäys-riveinä.',
    previewTitle: '3. Esikatselu',
    okRows: (n: number) => `${n} riviä valmiina tuotavaksi`,
    errorRows: (n: number) => `${n} riviä ei kelpaa`,
    missingItemsHint:
      'Tuntemattomat tuotenimet pitää ensin luoda Inventaariossa — nimen on täsmättävä täsmälleen.',
    lineLabel: (n: number) => `rivi ${n}`,
    doImport: (n: number) => `Tuo ${n} riviä`,
    importing: 'Tuodaan…',
    nothingToImport: 'Ei kelvollisia rivejä.',
    doneTitle: 'Tuonti valmis',
    doneBody: (rows: number, event: string) => `${rows} riviä tapahtumaan ${event}.`,
    doneBalancing: (n: number) => `Lisäksi ${n} tasaavaa lisäystä, jotta varastosaldo säilyi ennallaan.`,
    toReport: 'Avaa raportti',
    undo: 'Peru tuonti',
    undoConfirm: 'Perutaanko koko tuontierä? Rivit jäävät lokiin peruttuina.',
    undone: (n: number) => `${n} kirjausta peruttu.`,
    batchesTitle: 'Aiemmat tuonnit',
    batchRow: (rows: number, from: string, to: string) => `${rows} kirjausta · ${from}–${to}`,
    batchVoided: 'peruttu',
    noBatches: 'Ei tuonteja.',
  },

  // Kulutusennuste
  forecast: {
    title: 'Kulutusennuste',
    intro:
      'Arvioi tulevan tapahtuman tarve aiempien tapahtumien menekistä. Kulutus suhteutetaan orgien määrään, joten eri kokoiset tapahtumat ovat vertailukelpoisia.',

    planTitle: '1. Suunniteltu tapahtuma',
    orgCount: 'Orgien määrä',
    days: 'Kesto (päivää)',

    basisTitle: '2. Laskentatapa',
    basisPerOrg: 'Per orgi',
    basisPerOrgDay: 'Per orgi / päivä',
    basisPerOrgHint: 'Kulutus / orgi × suunnitellut orgit. Kesto vaikuttaa vain välillisesti.',
    basisPerOrgDayHint:
      'Kulutus / orgi / päivä × orgit × päivät. Tarkempi, jos vertailutapahtumat ovat eri mittaisia.',

    eventsTitle: '3. Vertailutapahtumat',
    eventsHint: 'Jätä poikkeukselliset tapahtumat pois, niin keskiarvo ei vääristy.',
    selectAll: 'Valitse kaikki',
    selectNone: 'Tyhjennä',
    noOrgCount: 'ei orgimäärää',
    skippedNotice: (names: string) =>
      `Ei mukana laskennassa (orgien määrä puuttuu): ${names}. Lisää luku Tapahtumat-sivulla.`,
    category: 'Kategoria',
    allCategories: 'Kaikki',
    calculate: 'Laske ennuste',
    calculating: 'Lasketaan…',
    needEvents: 'Valitse vähintään yksi vertailutapahtuma, jossa on orgien määrä.',
    needOrgCount: 'Syötä suunnitellun tapahtuman orgien määrä.',

    resultTitle: 'Arvio ja ostettava määrä',
    estimate: 'Arvioitu tarve',
    stockNow: 'Varastossa',
    toBuy: 'Ostettava',
    enough: 'Riittää varastosta',
    noData: 'Valituista tapahtumista ei löydy kulutuskirjauksia.',
    archivedTag: 'Arkistoitu',

    // Yhden tapahtuman kohdalla "viime kerralla" on luettavampi kuin "1/1 tapahtumaa".
    confidence: (used: number, total: number) =>
      used === 1 && total === 1 ? 'Viime kerran perusteella' : `${used}/${total} tapahtumaa pohjana`,

    // Sponsoriosuus. Sanamuoto riippuu siitä montako tapahtumaa on pohjana:
    // yksi -> "viime kerralla", useampi -> "aikaisemmin keskimäärin".
    sponsoredLine: (amount: string, events: number) =>
      events === 1
        ? `viime kerralla sponsorilta ${amount}`
        : `aikaisemmin keskimäärin sponsorilta ${amount} (${events} tapahtumaa)`,
    sponsoredTag: 'Sponsori',
    sponsoredHint:
      'Sponsorien tuoma tavara on mukana tarpeessa täysimääräisesti — jos sponsoria ei ensi kerralla ole, tarve on silti sama ja ostettava määrä kasvaa vastaavasti.',
    spread: (min: string, max: string, unit: string, per: string) =>
      `Vaihteluväli ${min}–${max} ${unit} ${per}`,
    lowConfidence: 'Vain yksi tapahtuma pohjana — arvio epävarma.',
    highSpread: 'Suuri hajonta tapahtumien välillä — arvio epävarma.',
    showHistory: 'Näytä pohjadata',
    hideHistory: 'Piilota pohjadata',
    historyRow: (orgs: number, days: number) => `${orgs} orgia · ${days} pv`,
    perOrgLabel: '/ orgi',
    perOrgDayLabel: '/ orgi / pv',

    // Ryhmätaso
    levelGroup: 'Ryhmittäin',
    levelItem: 'Tuotteittain',
    levelHint:
      'Ryhmittäin-näkymä yhdistää brändit ja pakkauskoot (esim. kaikki juustot kiloina). Ostopäätös tehdään yleensä tällä tasolla.',
    ungrouped: 'Ei ryhmää',
    ungroupedHint: 'Näille tuotteille ei ole valittu tuoteryhmää — ennuste lasketaan tuotekohtaisesti.',
    groupMembers: (n: number) => (n === 1 ? '1 tuote' : `${n} tuotetta`),
    incompatible: (names: string) =>
      `Ei mukana ryhmäsummassa (yksikköä ei voi muuntaa): ${names}. Lisää tuotteelle pakkauskoko ryhmän perusyksikössä.`,
    noGroups: 'Yhtään tuoteryhmää ei ole vielä luotu.',
    manageGroups: 'Hallitse tuoteryhmiä',

    statsTitle: 'Kulutus yhteensä',
    statsHint: 'Valittujen tapahtumien yhteenlaskettu menekki — ja kertymä tapahtuma kerrallaan.',
    statsAllTime: 'Koko historia',
    statsSelected: 'Valitut tapahtumat',
    statsEmpty: 'Ei kulutuskirjauksia.',
    cumulative: 'Kertymä',
    noEvent: 'Ei tapahtumaa',
  },
};
