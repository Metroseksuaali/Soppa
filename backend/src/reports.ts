import { query } from './db';

// Tapahtuman yhteenveto: per tuote lisätty, kulutettu, ulkona nyt, varastosaldo nyt.
// group_by=day lisää päiväkohtaisen kulutuserittelyn.
export async function buildEventReport(eventId: number, groupByDay: boolean) {
  const eventRes = await query(
    `SELECT id, name, COALESCE(id = active_event_id(), FALSE) AS active, starts_on, opens_on, ends_on, created_at
     FROM events WHERE id = $1`,
    [eventId]
  );
  if (eventRes.rows.length === 0) return null;
  const event = eventRes.rows[0];

  // Per tuote: lisätty (Σ lisays) ja kulutettu (Σ kulutus) tässä tapahtumassa.
  const perItem = await query(
    `SELECT i.id AS item_id, i.name, i.category, i.unit, i.pack_size, i.pack_unit,
            COALESCE(SUM(CASE WHEN m.type = 'lisays' THEN m.quantity ELSE 0 END), 0) AS added,
            COALESCE(SUM(CASE WHEN m.type = 'lisays' AND m.sponsored THEN m.quantity ELSE 0 END), 0)
              AS added_sponsored,
            COALESCE(SUM(CASE WHEN m.type = 'kulutus' THEN m.quantity ELSE 0 END), 0) AS consumed,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.type = 'poisto'), 0) AS removed,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.reason = 'lootti'), 0) AS removed_lootti,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.reason = 'rikkoontunut'), 0) AS removed_rikkoontunut,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.reason = 'kadonnut'), 0) AS removed_kadonnut,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.reason = 'pilaantunut'), 0) AS removed_pilaantunut
     FROM items i
     JOIN movements m ON m.item_id = i.id AND m.voided = FALSE AND m.event_id = $1
     GROUP BY i.id
     HAVING COUNT(*) FILTER (WHERE m.type IN ('lisays','kulutus','poisto')) > 0
     ORDER BY i.name`,
    [eventId]
  );

  // Ulkona nyt (koko location_stock, ei tapahtumasidonnainen) ja varastosaldo nyt.
  const itemIds = perItem.rows.map((r: any) => r.item_id);
  let outNow: Record<number, number> = {};
  let stockNow: Record<number, number> = {};
  if (itemIds.length > 0) {
    const outRes = await query(
      `SELECT item_id, COALESCE(SUM(qty), 0) AS qty FROM location_stock
       WHERE item_id = ANY($1) GROUP BY item_id`,
      [itemIds]
    );
    for (const r of outRes.rows) outNow[r.item_id] = Number(r.qty);
    const stockRes = await query(`SELECT item_id, qty FROM varasto_stock WHERE item_id = ANY($1)`, [itemIds]);
    for (const r of stockRes.rows) stockNow[r.item_id] = Number(r.qty);
  }

  const items = perItem.rows.map((r: any) => ({
    ...r,
    out_now: outNow[r.item_id] ?? 0,
    stock_now: stockNow[r.item_id] ?? 0,
  }));

  const report: any = { event, items };

  if (groupByDay) {
    const byDay = await query(
      `SELECT catering_day(m.created_at) AS pvm,
              i.id AS item_id, i.name, i.unit, i.pack_size, i.pack_unit,
              SUM(m.quantity) AS maara_unit,
              SUM(m.quantity) * i.pack_size AS maara_sekundaari
       FROM movements m JOIN items i ON i.id = m.item_id
       WHERE m.type = 'kulutus' AND m.voided = FALSE AND m.event_id = $1
       GROUP BY pvm, i.id
       ORDER BY pvm, i.name`,
      [eventId]
    );
    report.by_day = byDay.rows;
  }

  return report;
}

// --- Kulutusennuste ---
//
// Idea: menekki on sidoksissa tapahtuman kokoon. Kun tiedetään paljonko tuotetta on
// kulunut aiemmissa tapahtumissa ja kuinka monta orgia niissä oli, saadaan kerroin
// (kulutus / orgi tai kulutus / orgi / päivä), jolla tulevan tapahtuman tarve arvioidaan.
// Kaikki summat lasketaan liikelokista — mitään ei tallenneta valmiiksi laskettuna.

export interface ForecastInput {
  eventIds: number[];
  orgCount: number;
  days: number;
  category?: string;
}

interface ForecastHistoryRow {
  event_id: number;
  event_name: string;
  /** pg palauttaa timestamptz:n Date-oliona; JSON-vastauksessa se on ISO-merkkijono. */
  starts_at: Date | string | null;
  org_count: number;
  days: number;
  consumed: number;
  /** Sponsoreilta saatu määrä tässä tapahtumassa (lisäyskirjaukset). */
  sponsored: number;
  per_org: number;
  per_org_day: number;
}

export async function forecastReport(input: ForecastInput) {
  const { eventIds, orgCount, days, category } = input;

  // Pohjatapahtumat. Ilman orgien määrää tapahtumaa ei voi käyttää kertoimen
  // laskentaan — se palautetaan erikseen, jotta käyttöliittymä voi huomauttaa.
  const evRes = await query(
    `SELECT e.id, e.name, e.starts_on AS starts_at, em.org_count, em.days_effective
     FROM events e
     JOIN event_metrics em ON em.event_id = e.id
     WHERE e.id = ANY($1)
     ORDER BY COALESCE(e.starts_on, e.created_at::date)`,
    [eventIds]
  );

  const usable = evRes.rows.filter((r: any) => Number(r.org_count) > 0);
  const skipped = evRes.rows
    .filter((r: any) => !(Number(r.org_count) > 0))
    .map((r: any) => ({ event_id: r.id, name: r.name }));

  const basis = {
    org_count: orgCount,
    days,
    events_used: usable.map((r: any) => ({
      event_id: r.id,
      name: r.name,
      starts_at: r.starts_at,
      org_count: Number(r.org_count),
      days: Number(r.days_effective),
    })),
    events_skipped: skipped,
  };

  if (usable.length === 0) return { basis, items: [] };

  const usableIds = usable.map((r: any) => r.id);
  const meta = new Map<number, { name: string; starts_at: string | null; org_count: number; days: number }>();
  for (const r of usable) {
    meta.set(r.id, {
      name: r.name,
      starts_at: r.starts_at,
      org_count: Number(r.org_count),
      days: Number(r.days_effective),
    });
  }

  // Kulutus per tuote per tapahtuma. Vain kulutus-tyyppi: se on ainoa joka kuvaa
  // pysyvää menekkiä (vienti/palautus liikuttavat palautuvia edestakaisin).
  // Sponsoroitu = paljonko tavarasta saapui varastoon lahjoituksena (lisäysrivit).
  // Se ei vaikuta kulutukseen eikä ennusteeseen, vaan kertoo mistä tarve katettiin.
  const params: any[] = [usableIds];
  let catCond = '';
  if (category !== undefined) {
    params.push(category);
    catCond = `AND i.category = $${params.length}`;
  }
  const consRes = await query(
    `SELECT m.event_id, m.item_id,
            SUM(m.quantity) FILTER (WHERE m.type = 'kulutus') AS consumed,
            COALESCE(SUM(m.quantity) FILTER (WHERE m.type = 'lisays' AND m.sponsored), 0) AS sponsored
     FROM movements m
     JOIN items i ON i.id = m.item_id
     WHERE m.voided = FALSE AND m.event_id = ANY($1)
       AND (m.type = 'kulutus' OR (m.type = 'lisays' AND m.sponsored)) ${catCond}
     GROUP BY m.event_id, m.item_id
     HAVING COALESCE(SUM(m.quantity) FILTER (WHERE m.type = 'kulutus'), 0) > 0
         OR COALESCE(SUM(m.quantity) FILTER (WHERE m.type = 'lisays' AND m.sponsored), 0) > 0`,
    params
  );

  const itemIds = Array.from(new Set(consRes.rows.map((r: any) => Number(r.item_id))));
  if (itemIds.length === 0) return { basis, items: [] };

  const itemRes = await query(
    `SELECT i.id, i.name, i.category, i.unit, i.pack_size, i.pack_unit, i.archived,
            i.group_id, f.group_name, f.base_unit AS group_base_unit, f.factor AS group_factor,
            COALESCE(vs.qty, 0) AS stock_now
     FROM items i
     LEFT JOIN varasto_stock vs ON vs.item_id = i.id
     LEFT JOIN item_group_factor f ON f.item_id = i.id
     WHERE i.id = ANY($1)
     ORDER BY i.category, i.name`,
    [itemIds]
  );

  const history = new Map<number, ForecastHistoryRow[]>();
  for (const r of consRes.rows) {
    const itemId = Number(r.item_id);
    const ev = meta.get(Number(r.event_id));
    if (!ev) continue;
    const consumed = Number(r.consumed ?? 0);
    if (!history.has(itemId)) history.set(itemId, []);
    history.get(itemId)!.push({
      event_id: Number(r.event_id),
      event_name: ev.name,
      starts_at: ev.starts_at,
      org_count: ev.org_count,
      days: ev.days,
      consumed,
      sponsored: Number(r.sponsored ?? 0),
      per_org: consumed / ev.org_count,
      per_org_day: consumed / (ev.org_count * ev.days),
    });
  }

  const items = itemRes.rows.map((it: any) => {
    const rows = (history.get(Number(it.id)) ?? []).sort((a, b) => ts(a.starts_at) - ts(b.starts_at));
    const totalConsumed = sum(rows.map((r) => r.consumed));
    const totalOrgs = sum(rows.map((r) => r.org_count));
    const totalOrgDays = sum(rows.map((r) => r.org_count * r.days));

    // Painotettu keskiarvo: iso tapahtuma painaa enemmän kuin pieni.
    const perOrg = totalOrgs > 0 ? totalConsumed / totalOrgs : 0;
    const perOrgDay = totalOrgDays > 0 ? totalConsumed / totalOrgDays : 0;

    const estPerOrg = perOrg * orgCount;
    const estPerOrgDay = perOrgDay * orgCount * days;
    const stockNow = Number(it.stock_now);

    // Sponsoriosuus skaalataan orgeihin samoin kuin tarve, jotta luvut ovat
    // samalla rivillä vertailukelpoisia myös eri kokoisen tapahtuman kanssa.
    const sponsoredRows = rows.filter((r) => r.sponsored > 0);
    const totalSponsored = sum(rows.map((r) => r.sponsored));
    const sponsoredPerOrg = totalOrgs > 0 ? totalSponsored / totalOrgs : 0;

    return {
      item_id: Number(it.id),
      name: it.name,
      category: it.category,
      unit: it.unit,
      pack_size: it.pack_size,
      pack_unit: it.pack_unit,
      archived: it.archived,
      group_id: it.group_id === null ? null : Number(it.group_id),
      group_name: it.group_name ?? null,
      group_base_unit: it.group_base_unit ?? null,
      group_factor: it.group_factor === null || it.group_factor === undefined ? null : Number(it.group_factor),
      // Sponsorit: montako tapahtumaa sisälsi lahjoituksia ja paljonko niitä oli.
      sponsored_events: sponsoredRows.length,
      total_sponsored: totalSponsored,
      sponsored_per_org: sponsoredPerOrg,
      sponsored_estimate: sponsoredPerOrg * orgCount,
      // Luottamus: montako tapahtumaa arvion takana ja kuinka paljon hajontaa.
      events_used: rows.length,
      events_total: usable.length,
      per_org_min: rows.length ? Math.min(...rows.map((r) => r.per_org)) : 0,
      per_org_max: rows.length ? Math.max(...rows.map((r) => r.per_org)) : 0,
      per_org_day_min: rows.length ? Math.min(...rows.map((r) => r.per_org_day)) : 0,
      per_org_day_max: rows.length ? Math.max(...rows.map((r) => r.per_org_day)) : 0,
      total_consumed: totalConsumed,
      per_org: perOrg,
      per_org_day: perOrgDay,
      estimate_per_org: estPerOrg,
      estimate_per_org_day: estPerOrgDay,
      stock_now: stockNow,
      to_buy_per_org: Math.max(0, estPerOrg - stockNow),
      to_buy_per_org_day: Math.max(0, estPerOrgDay - stockNow),
      history: rows,
    };
  });

  const groups = await buildGroupForecast(items, meta, usable.length, orgCount, days);

  return { basis, items, groups };
}

// Ryhmätason kooste: brändi vaihtuu tapahtumien välissä, tarve ei. Tuotteiden määrät
// muunnetaan ryhmän perusyksikköön (item_group_factor) ja summataan tapahtumittain.
// Tuote jonka määrää ei voi muuntaa jätetään summasta pois ja raportoidaan erikseen.
async function buildGroupForecast(
  items: any[],
  meta: Map<number, { name: string; starts_at: string | null; org_count: number; days: number }>,
  eventsTotal: number,
  orgCount: number,
  days: number
) {
  const groupIds = Array.from(
    new Set(items.map((i) => i.group_id).filter((g: number | null): g is number => g !== null))
  );
  if (groupIds.length === 0) return [];

  // Ryhmän varastosaldo lasketaan kaikista jäsentuotteista, myös niistä joita ei ole
  // kulutettu valituissa tapahtumissa (esim. juuri ostettu uusi merkki).
  const memberRes = await query(
    `SELECT i.id, i.name, i.unit, i.archived, f.group_id, f.group_name, f.base_unit, f.factor,
            COALESCE(vs.qty, 0) AS stock_now
     FROM items i
     JOIN item_group_factor f ON f.item_id = i.id
     LEFT JOIN varasto_stock vs ON vs.item_id = i.id
     WHERE f.group_id = ANY($1)
     ORDER BY i.name`,
    [groupIds]
  );

  const perGroupEvent = new Map<number, Map<number, { consumed: number; sponsored: number }>>();
  for (const it of items) {
    if (it.group_id === null || it.group_factor === null) continue;
    if (!perGroupEvent.has(it.group_id)) perGroupEvent.set(it.group_id, new Map());
    const byEvent = perGroupEvent.get(it.group_id)!;
    for (const h of it.history as ForecastHistoryRow[]) {
      const cur = byEvent.get(h.event_id) ?? { consumed: 0, sponsored: 0 };
      cur.consumed += h.consumed * it.group_factor;
      cur.sponsored += h.sponsored * it.group_factor;
      byEvent.set(h.event_id, cur);
    }
  }

  return groupIds
    .map((gid) => {
      const members = memberRes.rows.filter((m: any) => Number(m.group_id) === gid);
      const first = members[0];
      const baseUnit = first?.base_unit ?? items.find((i) => i.group_id === gid)?.group_base_unit ?? '';
      const groupName = first?.group_name ?? items.find((i) => i.group_id === gid)?.group_name ?? '';

      const rows = Array.from(perGroupEvent.get(gid)?.entries() ?? [])
        .map(([eventId, v]) => {
          const ev = meta.get(eventId)!;
          return {
            event_id: eventId,
            event_name: ev.name,
            starts_at: ev.starts_at,
            org_count: ev.org_count,
            days: ev.days,
            consumed: v.consumed,
            sponsored: v.sponsored,
            per_org: v.consumed / ev.org_count,
            per_org_day: v.consumed / (ev.org_count * ev.days),
          };
        })
        .sort((a, b) => ts(a.starts_at) - ts(b.starts_at));

      const totalConsumed = sum(rows.map((r) => r.consumed));
      const totalOrgs = sum(rows.map((r) => r.org_count));
      const totalOrgDays = sum(rows.map((r) => r.org_count * r.days));
      const perOrg = totalOrgs > 0 ? totalConsumed / totalOrgs : 0;
      const perOrgDay = totalOrgDays > 0 ? totalConsumed / totalOrgDays : 0;
      const estPerOrg = perOrg * orgCount;
      const estPerOrgDay = perOrgDay * orgCount * days;

      const stockNow = sum(
        members.filter((m: any) => m.factor !== null).map((m: any) => Number(m.stock_now) * Number(m.factor))
      );
      const totalSponsored = sum(rows.map((r) => r.sponsored));
      const sponsoredPerOrg = totalOrgs > 0 ? totalSponsored / totalOrgs : 0;

      return {
        group_id: gid,
        name: groupName,
        base_unit: baseUnit,
        events_used: rows.length,
        events_total: eventsTotal,
        per_org_min: rows.length ? Math.min(...rows.map((r) => r.per_org)) : 0,
        per_org_max: rows.length ? Math.max(...rows.map((r) => r.per_org)) : 0,
        per_org_day_min: rows.length ? Math.min(...rows.map((r) => r.per_org_day)) : 0,
        per_org_day_max: rows.length ? Math.max(...rows.map((r) => r.per_org_day)) : 0,
        total_consumed: totalConsumed,
        per_org: perOrg,
        per_org_day: perOrgDay,
        estimate_per_org: estPerOrg,
        estimate_per_org_day: estPerOrgDay,
        stock_now: stockNow,
        to_buy_per_org: Math.max(0, estPerOrg - stockNow),
        to_buy_per_org_day: Math.max(0, estPerOrgDay - stockNow),
        sponsored_events: rows.filter((r) => r.sponsored > 0).length,
        total_sponsored: totalSponsored,
        sponsored_per_org: sponsoredPerOrg,
        sponsored_estimate: sponsoredPerOrg * orgCount,
        // Yhteismitattomat jäsenet: puuttuva tai eri pakkausyksikkö kuin ryhmän perusyksikkö.
        incompatible_items: members
          .filter((m: any) => m.factor === null && !m.archived)
          .map((m: any) => ({ item_id: Number(m.id), name: m.name, unit: m.unit })),
        history: rows,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fi'));
}

function sum(ns: number[]): number {
  return ns.reduce((a, b) => a + b, 0);
}

// Aikaleima järjestämistä varten; puuttuva päivämäärä menee ensimmäiseksi.
function ts(v: Date | string | null): number {
  return v ? new Date(v).getTime() : 0;
}

// --- Vapaa kulutustilasto ---
//
// Kokonaiskulutus per tuote valituista tapahtumista + tapahtumakohtainen erittely
// aikajärjestyksessä (kertymäkäyrän piirtämiseen). Ilman event_ids-suodatinta
// mukaan tulee koko historia, myös ilman tapahtumaleimaa kirjatut.
export async function totalsReport(filters: {
  eventIds?: number[];
  itemId?: number;
  category?: string;
}) {
  const conds = ["m.type = 'kulutus'", 'm.voided = FALSE'];
  const params: any[] = [];
  if (filters.eventIds !== undefined) {
    params.push(filters.eventIds);
    conds.push(`m.event_id = ANY($${params.length})`);
  }
  if (filters.itemId !== undefined) {
    params.push(filters.itemId);
    conds.push(`m.item_id = $${params.length}`);
  }
  if (filters.category !== undefined) {
    params.push(filters.category);
    conds.push(`i.category = $${params.length}`);
  }
  const where = conds.join(' AND ');

  const totals = await query(
    `SELECT i.id AS item_id, i.name, i.category, i.unit, i.pack_size, i.pack_unit,
            SUM(m.quantity) AS total_unit,
            CASE WHEN i.pack_size IS NOT NULL THEN SUM(m.quantity) * i.pack_size END AS total_secondary,
            COUNT(DISTINCT m.event_id)::int AS events_used
     FROM movements m JOIN items i ON i.id = m.item_id
     WHERE ${where}
     GROUP BY i.id
     ORDER BY i.category, i.name`,
    params
  );

  const byEvent = await query(
    `SELECT m.item_id, m.event_id, e.name AS event_name,
            COALESCE(e.starts_on, e.created_at::date) AS event_at,
            SUM(m.quantity) AS maara_unit,
            CASE WHEN i.pack_size IS NOT NULL THEN SUM(m.quantity) * i.pack_size END AS maara_sekundaari
     FROM movements m
     JOIN items i ON i.id = m.item_id
     LEFT JOIN events e ON e.id = m.event_id
     WHERE ${where}
     GROUP BY m.item_id, m.event_id, e.name, e.starts_on, e.created_at, i.pack_size
     ORDER BY event_at NULLS FIRST, m.item_id`,
    params
  );

  return { items: totals.rows, by_event: byEvent.rows };
}

// --- Riittävyys ---
//
// Kysymys: riittääkö tuote tapahtuman loppuun asti? Menekki lasketaan tämän
// tapahtuman omista päivistä — keskiarvon lisäksi otetaan talteen havaittu
// vaihteluväli, ja *vaihteluväli itse määrittää verdiktin*. Näin mitään
// kynnysarvoa ei tarvitse kovakoodata: mitä tasaisempi menekki on ollut, sitä
// kapeampi "tiukalla"-vyöhyke.
//
// Nimittäjänä ovat vain ne päivät, joilla on kulutuskirjaus — lokista ei voi
// erottaa "ei kulutettu" ja "ei kirjattu" toisistaan. Sama tulkinta on jo
// event_metrics.days_effective-näkymässä. Valinta on konservatiivinen: nopeus
// jää korkeammaksi ja varoitus tulee ennemmin liian aikaisin kuin myöhään.

export type RunwayVerdict = 'riittaa' | 'tiukalla' | 'ei_riita' | 'ei_verdiktia';

export interface RunwayItem {
  item_id: number;
  name: string;
  category: string;
  unit: string;
  pack_size: number | null;
  pack_unit: string | null;
  stock_now: number;
  consumed_total: number;
  /** Päivät joilla on kulutuskirjaus — arvion pohjan laajuus. */
  n_days: number;
  /** Menekki on vain rakennuspäiviltä, joten "riittää" olisi katteeton lupaus. */
  build_only: boolean;
  rate_avg: number;
  rate_min: number;
  rate_max: number;
  /** Riittoisuus päivinä keskimenekillä. */
  runway_avg: number | null;
  /** Lyhin riittoisuus (suurin havaittu päivämenekki). */
  runway_min: number | null;
  /** Pisin riittoisuus (pienin havaittu päivämenekki); null = menekki 0 jonain päivänä. */
  runway_max: number | null;
  verdict: RunwayVerdict;
  /** Puuttuva määrä keskimenekillä laskettuna, null jos ei puutu. */
  to_buy: number | null;
  /** Puuttuva määrä jos jokainen jäljellä oleva päivä olisi kovin havaittu päivä. */
  to_buy_worst: number | null;
}

export interface RunwayReport {
  event: {
    id: number;
    name: string;
    active: boolean;
    starts_on: string | null;
    opens_on: string | null;
    /** Viimeinen päivä. Ilman tätä jäljellä olevia päiviä ei tiedetä. */
    ends_on: string | null;
    /** Avauspäivää ei ole vielä saavutettu: menekki on rakennusajalta. */
    before_opening: boolean;
    elapsed_days: number | null;
    remaining_days: number | null;
  };
  items: RunwayItem[];
}

const VERDICT_ORDER: Record<RunwayVerdict, number> = {
  ei_riita: 0,
  tiukalla: 1,
  riittaa: 2,
  ei_verdiktia: 3,
};

export async function runwayReport(eventId: number): Promise<RunwayReport | null> {
  // Kaikki päivät ovat cateringpäiviä (vaihtuu klo 06). Kuluva päivä on jo mukana
  // varastosaldossa, joten jäljellä = loppupäivä − tänään; ennen alkua koko kesto.
  const evRes = await query(
    `SELECT e.id, e.name, COALESCE(e.id = active_event_id(), FALSE) AS active,
            e.starts_on, e.opens_on, e.ends_on,
            -- CASE, koska GREATEST ohittaa NULLin: puuttuva päivä näyttäisi nollalta.
            CASE WHEN e.ends_on IS NOT NULL THEN
              GREATEST(0, LEAST(e.ends_on - catering_day(now()), e.ends_on - e.starts_on + 1)) END AS remaining_days,
            CASE WHEN e.starts_on IS NOT NULL THEN
              GREATEST(0, catering_day(now()) - e.starts_on + 1) END AS elapsed_days,
            COALESCE(catering_day(now()) < e.opens_on, FALSE) AS before_opening
     FROM events e
     WHERE e.id = $1`,
    [eventId]
  );
  if (evRes.rows.length === 0) return null;
  const ev = evRes.rows[0];
  const remaining: number | null = ev.remaining_days;

  // Rakennuspäivien menekki on murto-osa avoimien päivien menekistä. Siksi tuotteelle
  // käytetään avauspäivästä alkaneita päiviä heti kun niitä on, ja muuten rakennuspäiviä.
  const { rows } = await query(
    `WITH daily AS (
       SELECT m.item_id, catering_day(m.created_at) AS pvm, SUM(m.quantity) AS qty,
              COALESCE(catering_day(m.created_at) < e.opens_on, FALSE) AS build
       FROM movements m JOIN events e ON e.id = m.event_id
       WHERE m.type = 'kulutus' AND m.voided = FALSE AND m.event_id = $1
       GROUP BY m.item_id, pvm, build
     ), used AS (
       SELECT *, bool_and(build) OVER (PARTITION BY item_id) AS build_only FROM daily
     )
     SELECT d.item_id, i.name, i.category, i.unit, i.pack_size, i.pack_unit, d.build_only,
            COUNT(*)::int AS n_days,
            SUM(d.qty) AS consumed_total,
            MIN(d.qty) AS rate_min,
            MAX(d.qty) AS rate_max,
            COALESCE(vs.qty, 0) AS stock_now
     FROM used d
     JOIN items i ON i.id = d.item_id
     LEFT JOIN varasto_stock vs ON vs.item_id = d.item_id
     WHERE d.build_only OR NOT d.build
     GROUP BY d.item_id, d.build_only, i.name, i.category, i.unit, i.pack_size, i.pack_unit, vs.qty
     ORDER BY i.name`,
    [eventId]
  );

  const items: RunwayItem[] = [];
  for (const r of rows) {
    const nDays = Number(r.n_days);
    const consumed = Number(r.consumed_total);
    // Ilman menekkiä ei ole nopeutta eikä arviota — rivi jätetään kokonaan pois.
    if (nDays <= 0 || consumed <= 0) continue;

    const stock = Number(r.stock_now);
    const rateAvg = consumed / nDays;
    const rateMin = Math.max(Number(r.rate_min), 0);
    const rateMax = Math.max(Number(r.rate_max), 0);

    items.push({
      item_id: r.item_id,
      name: r.name,
      category: r.category,
      unit: r.unit,
      pack_size: r.pack_size === null ? null : Number(r.pack_size),
      pack_unit: r.pack_unit,
      stock_now: stock,
      consumed_total: consumed,
      n_days: nDays,
      rate_avg: rateAvg,
      rate_min: rateMin,
      rate_max: rateMax,
      runway_avg: runway(stock, rateAvg),
      runway_min: runway(stock, rateMax),
      runway_max: runway(stock, rateMin),
      build_only: r.build_only,
      verdict: capBuild(verdictFor(stock, rateAvg, rateMin, rateMax, remaining), r.build_only),
      to_buy: shortfall(stock, rateAvg, remaining),
      to_buy_worst: shortfall(stock, rateMax, remaining),
    });
  }

  // Riskijärjestys: pahin ensin, sisäisesti lyhimmän riittoisuuden mukaan.
  items.sort((a, b) => {
    const d = VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict];
    if (d !== 0) return d;
    const ra = a.runway_avg ?? Infinity;
    const rb = b.runway_avg ?? Infinity;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'fi');
  });

  return {
    event: {
      id: ev.id,
      name: ev.name,
      active: ev.active,
      starts_on: ev.starts_on,
      opens_on: ev.opens_on,
      ends_on: ev.ends_on,
      before_opening: ev.before_opening,
      elapsed_days: ev.elapsed_days,
      remaining_days: remaining,
    },
    items,
  };
}

// Rakennuspäivien menekistä voi päätellä että tavara loppuu, muttei että se riittää.
function capBuild(v: RunwayVerdict, buildOnly: boolean): RunwayVerdict {
  return buildOnly && v === 'riittaa' ? 'ei_verdiktia' : v;
}

/** Montako päivää saldo kestää annetulla päivämenekillä; null jos menekki on 0. */
function runway(stock: number, rate: number): number | null {
  if (rate <= 0) return null;
  return Math.max(stock, 0) / rate;
}

/** Paljonko puuttuu, jos jäljellä olevat päivät kuluvat annetulla menekillä. */
function shortfall(stock: number, rate: number, remaining: number | null): number | null {
  if (remaining === null || remaining <= 0 || rate <= 0) return null;
  const missing = rate * remaining - stock;
  return missing > 0 ? missing : null;
}

// Verdikti tulee havaitusta vaihteluvälistä, ei kiinteästä rajasta:
// riittää = kestää myös kovimman havaitun päivän toistuessa,
// ei riitä = loppuu kesken jopa lievimmällä havaitulla päivällä,
// tiukalla = siltä väliltä. Yhden päivän datalla min = max, jolloin verdikti on binäärinen.
function verdictFor(
  stock: number,
  rateAvg: number,
  rateMin: number,
  rateMax: number,
  remaining: number | null
): RunwayVerdict {
  if (remaining === null || remaining <= 0 || rateAvg <= 0) return 'ei_verdiktia';
  if (stock >= rateMax * remaining) return 'riittaa';
  if (stock < rateMin * remaining) return 'ei_riita';
  return 'tiukalla';
}

// Kulutus per tuote per päivä (koko historia tai suodatettuna).
export async function consumptionReport(filters: {
  event_id?: number;
  date?: string;
  item_id?: number;
  category?: string;
}) {
  const conds = ["m.type = 'kulutus'", 'm.voided = FALSE'];
  const params: any[] = [];
  let i = 1;
  if (filters.event_id !== undefined) {
    conds.push(`m.event_id = $${i++}`);
    params.push(filters.event_id);
  }
  if (filters.item_id !== undefined) {
    conds.push(`m.item_id = $${i++}`);
    params.push(filters.item_id);
  }
  if (filters.category !== undefined) {
    conds.push(`i.category = $${i++}`);
    params.push(filters.category);
  }
  if (filters.date !== undefined) {
    conds.push(`catering_day(m.created_at) = $${i++}`);
    params.push(filters.date);
  }

  const { rows } = await query(
    `SELECT catering_day(m.created_at) AS pvm,
            i.id AS item_id, i.name, i.category, i.unit, i.pack_size, i.pack_unit,
            SUM(m.quantity) AS maara_unit,
            SUM(m.quantity) * i.pack_size AS maara_sekundaari
     FROM movements m JOIN items i ON i.id = m.item_id
     WHERE ${conds.join(' AND ')}
     GROUP BY pvm, i.id
     ORDER BY pvm, i.name`,
    params
  );
  return rows;
}
