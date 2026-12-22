import { Router } from 'express';
import { z } from 'zod';
import { query, withTx } from '../db';
import { PoolClient } from 'pg';
import { asyncHandler, HttpError } from '../util';
import { requireAuth, requireAdmin } from '../auth';
import { buildEventReport } from '../reports';

export const eventsRouter = Router();

eventsRouter.use(requireAuth);

// Tapahtuman perusrivi + ennustelaskennan mitat (org_count, kesto).
const EVENT_COLS = `e.id, e.name, COALESCE(e.id = active_event_id(), FALSE) AS active,
                    e.starts_on, e.opens_on, e.ends_on, e.status_override, e.created_at,
                    em.org_count, em.days_manual, em.days_effective`;

eventsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT ${EVENT_COLS}, e.created_by
       FROM events e JOIN event_metrics em ON em.event_id = e.id
       ORDER BY e.created_at DESC`
    );
    res.json(rows);
  })
);

eventsRouter.get(
  '/active',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT ${EVENT_COLS}
       FROM events e JOIN event_metrics em ON em.event_id = e.id
       WHERE e.id = active_event_id()`
    );
    res.json(rows[0] ?? null);
  })
);

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Päivämäärä muodossa VVVV-KK-PP')
  .refine((d) => new Date(`${d}T00:00:00Z`).toJSON()?.startsWith(d) ?? false, 'Virheellinen päivämäärä');

// Päivämäärät annetaan aina yhdessä, jotta niiden järjestys voidaan tarkistaa.
const datesSchema = z.object({
  starts_on: dateSchema,
  opens_on: dateSchema.nullable(),
  ends_on: dateSchema,
});

const createSchema = z.object({
  name: z.string().trim().min(1),
  org_count: z.number().int().positive().nullable().optional(),
  days: z.number().int().positive().max(365).nullable().optional(),
  dates: datesSchema.nullable().optional(),
});

// Asettaa päivät. Kesto tulee jatkossa niistä, ja käsin tehty avaus/sulku nollautuu:
// uudet päivät kertovat mitä admin haluaa.
async function setDates(client: PoolClient, id: number, d: z.infer<typeof datesSchema>) {
  if (d.ends_on < d.starts_on) throw new HttpError(400, 'Loppupäivä on ennen alkupäivää');
  if (d.opens_on && (d.opens_on < d.starts_on || d.opens_on > d.ends_on)) {
    throw new HttpError(400, 'Avauspäivän pitää olla alku- ja loppupäivän välissä');
  }
  await client.query(
    `UPDATE events SET starts_on = $2, opens_on = $3, ends_on = $4, days = NULL,
                       status_override = NULL, opened_on = NULL
     WHERE id = $1`,
    [id, d.starts_on, d.opens_on, d.ends_on]
  );
  await assertNoOverlap(client, id);
}

// Tapahtuman tallennetut päivät eivät saa osua toisen, sulkemattoman tapahtuman päiviin.
async function assertNoOverlap(client: PoolClient, id: number) {
  const { rows } = await client.query(
    `SELECT o.name FROM events e
     JOIN events o ON o.id <> e.id AND o.status_override IS DISTINCT FROM 'closed'
                  AND o.starts_on <= e.ends_on AND o.ends_on >= e.starts_on
     WHERE e.id = $1 LIMIT 1`,
    [id]
  );
  if (rows.length > 0) throw new HttpError(409, `Päivät menevät päällekkäin tapahtuman ${rows[0].name} kanssa`);
}

async function fetchEvent(client: PoolClient, id: number) {
  const { rows } = await client.query(
    `SELECT ${EVENT_COLS}
     FROM events e JOIN event_metrics em ON em.event_id = e.id
     WHERE e.id = $1`,
    [id]
  );
  if (rows.length === 0) throw new HttpError(404, 'Tapahtumaa ei löydy');
  return rows[0];
}

eventsRouter.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const event = await withTx(async (client) => {
      const ins = await client.query(
        `INSERT INTO events (name, created_by, org_count, days) VALUES ($1, $2, $3, $4) RETURNING id`,
        [body.name, req.user!.id, body.org_count ?? null, body.days ?? null]
      );
      const id = ins.rows[0].id;
      if (body.dates) await setDates(client, id, body.dates);
      return fetchEvent(client, id);
    });
    res.status(201).json(event);
  })
);

const patchSchema = createSchema.partial().extend({
  dates: datesSchema.nullable().optional(), // null = poista päivät
  // 'open' = avaa heti, 'closed' = sulje heti, null = seuraa päivämääriä.
  status_override: z.enum(['open', 'closed']).nullable().optional(),
});

eventsRouter.patch(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const body = patchSchema.parse(req.body);

    const result = await withTx(async (client) => {
      await fetchEvent(client, id); // 404 ennen muutoksia
      for (const key of ['name', 'org_count', 'days'] as const) {
        if (body[key] !== undefined) {
          await client.query(`UPDATE events SET ${key} = $1 WHERE id = $2`, [body[key], id]);
        }
      }
      if (body.dates) await setDates(client, id, body.dates);
      if (body.dates === null) {
        await client.query('UPDATE events SET starts_on = NULL, opens_on = NULL, ends_on = NULL WHERE id = $1', [id]);
      }
      if (body.status_override !== undefined) {
        // Vain yksi voi olla käsin avattu kerrallaan. Myös aktiivisen sulkeminen nollaa muut
        // avaukset, jottei sen syrjäyttämä vanha tapahtuma aktivoidu uudelleen.
        await client.query(
          `UPDATE events SET status_override = NULL, opened_on = NULL
           WHERE id <> $1 AND status_override = 'open'
             AND ($2 = 'open' OR ($2 = 'closed' AND active_event_id() = $1))`,
          [id, body.status_override]
        );
        await client.query(
          `UPDATE events SET status_override = $2,
                             opened_on = CASE WHEN $2 = 'open' THEN catering_day(now()) END
           WHERE id = $1`,
          [id, body.status_override]
        );
        if (body.status_override === null) await assertNoOverlap(client, id);
      }
      return fetchEvent(client, id);
    });
    res.json(result);
  })
);

eventsRouter.get(
  '/:id/report',
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const groupByDay = req.query.group_by === 'day';
    const report = await buildEventReport(id, groupByDay);
    if (!report) throw new HttpError(404, 'Tapahtumaa ei löydy');
    res.json(report);
  })
);
