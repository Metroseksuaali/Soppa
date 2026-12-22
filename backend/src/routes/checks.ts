import { Router } from 'express';
import { z } from 'zod';
import { query, withTx } from '../db';
import { asyncHandler, HttpError } from '../util';
import { requireAuth } from '../auth';
import { applyCount, CountNeedsConfirm, lockItem } from '../stock';

// Yötarkastus (kuluvat tuotteet) ja purkuinventaario (kaikki).
//
// Tuote voi olla monessa säilytyspaikassa mutta saldo on yhteinen, joten saldo korjataan
// vasta kun tuotteen kaikki paikat on laskettu. Laskematta jäänyt tuote ei muutu.
// Vastauksissa EI ole saldoja: laskija ei saa nähdä odotettua määrää etukäteen.
export const checksRouter = Router();

checksRouter.use(requireAuth);

const kindSchema = z.enum(['yo', 'purku']);

// Vanhentunut keskeneräinen tarkastus (c), jota ei enää jatketa.
//   yo:    edelliseltä päivältä eikä kukaan ole laskenut kahteen tuntiin. Klo 06 raja ei
//          siis katkaise laskentaa kesken.
//   purku: aiemmalta päivältä ja nyt on käynnissä jo toinen tapahtuma.
const STALE = `(c.day < catering_day(now()) AND CASE c.kind
  WHEN 'yo' THEN GREATEST(c.created_at, (SELECT MAX(x.counted_at) FROM check_counts x WHERE x.check_id = c.id))
                 < now() - interval '2 hours'
  ELSE active_event_id() IS NOT NULL AND c.event_id IS DISTINCT FROM active_event_id()
END)`;

// Keskeneräinen tarkastus tai null.
checksRouter.get(
  '/current',
  asyncHandler(async (req, res) => {
    const kind = kindSchema.parse(req.query.kind);
    const { rows } = await query(
      `SELECT c.id FROM stock_checks c WHERE c.kind = $1 AND c.completed_at IS NULL AND NOT ${STALE}`,
      [kind]
    );
    res.json(rows[0] ? await loadCheck(rows[0].id) : null);
  })
);

// Viimeksi valmistunut tarkastus lajeittain (etusivu ja aloitusnäkymä).
checksRouter.get(
  '/last',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT DISTINCT ON (c.kind) c.kind, c.day, c.completed_at, u.display_name AS completed_by_name,
              c.day = catering_day(now()) AS is_today
       FROM stock_checks c JOIN users u ON u.id = c.completed_by
       ORDER BY c.kind, c.completed_at DESC`
    );
    res.json(rows);
  })
);

// Henkilöt työnjakoa varten (käyttäjähallinta on vain adminille).
checksRouter.get(
  '/people',
  asyncHandler(async (_req, res) => {
    const { rows } = await query('SELECT id, display_name FROM users WHERE active ORDER BY display_name');
    res.json(rows);
  })
);

// Aloita tai liity käynnissä olevaan.
checksRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { kind } = z.object({ kind: kindSchema }).parse(req.body);
    const id = await withTx(async (client) => {
      // Kesken jäänyt vanha tarkastus suljetaan sellaisenaan.
      await client.query(
        `UPDATE stock_checks c SET completed_at = now(), completed_by = created_by
         WHERE c.kind = $1 AND c.completed_at IS NULL AND ${STALE}`,
        [kind]
      );
      await client.query(
        `INSERT INTO stock_checks (kind, day, event_id, created_by)
         VALUES ($1, catering_day(now()), active_event_id(), $2)
         ON CONFLICT (kind) WHERE completed_at IS NULL DO NOTHING`,
        [kind, req.user!.id]
      );
      const { rows } = await client.query(
        'SELECT id FROM stock_checks WHERE kind = $1 AND completed_at IS NULL',
        [kind]
      );
      return rows[0].id as number;
    });
    res.status(201).json(await loadCheck(id));
  })
);

const countSchema = z.object({
  item_id: z.number().int().positive(),
  place_id: z.number().int().positive().nullable(),
  counted: z.number().min(0),
  confirm: z.boolean().default(false),
});

checksRouter.post(
  '/:id/count',
  asyncHandler(async (req, res) => {
    const checkId = parseInt(req.params.id, 10);
    const b = countSchema.parse(req.body);
    try {
      const result = await withTx(async (client) => {
        const chk = await client.query(
          'SELECT kind FROM stock_checks WHERE id = $1 AND completed_at IS NULL FOR SHARE',
          [checkId]
        );
        if (chk.rows.length === 0) throw new HttpError(409, 'Tarkastus on jo päätetty');

        const item = await lockItem(client, b.item_id);
        const places: (number | null)[] = (
          await client.query('SELECT place_id FROM item_storage WHERE item_id = $1', [item.id])
        ).rows.map((r) => r.place_id);
        if (places.length === 0) places.push(null);
        if (!places.includes(b.place_id)) {
          throw new HttpError(409, 'Tuotteen säilytyspaikka on vaihtunut. Avaa lista uudelleen.');
        }

        await client.query(
          `INSERT INTO check_counts (check_id, item_id, place_id, counted, counted_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (check_id, item_id, place_id) DO UPDATE
             SET counted = EXCLUDED.counted, counted_by = EXCLUDED.counted_by, counted_at = now()`,
          [checkId, item.id, b.place_id, b.counted, req.user!.id]
        );

        // Uudelleenlaskenta korvaa saman tarkastuksen aiemman korjauksen.
        await client.query(
          `UPDATE movements SET voided = TRUE, voided_by = $3, voided_at = now()
           WHERE check_id = $1 AND item_id = $2 AND voided = FALSE`,
          [checkId, item.id, req.user!.id]
        );

        const counts = (
          await client.query(
            'SELECT place_id, counted FROM check_counts WHERE check_id = $1 AND item_id = $2',
            [checkId, item.id]
          )
        ).rows.filter((r) => places.includes(r.place_id));
        if (counts.length < places.length) return { status: 'partial' as const };

        const sum = counts.reduce((a, r) => a + Number(r.counted), 0);
        const r = await applyCount(client, {
          item,
          counted: Math.round(sum * 1000) / 1000,
          userId: req.user!.id,
          confirm: b.confirm,
          checkId,
          holdMissing: chk.rows[0].kind === 'purku',
        });
        return { status: r.status, expected: r.expected, counted: r.counted };
      });
      res.json(result);
    } catch (e) {
      // Transaktio on peruttu: lukua ei ole tallennettu ennen vahvistusta.
      if (!(e instanceof CountNeedsConfirm)) throw e;
      res.json({ status: 'confirm', expected: e.expected, counted: e.counted });
    }
  })
);

const assignSchema = z.object({
  area: z.string().regex(/^(place|location):\d+$/),
  user_id: z.number().int().positive().nullable(),
});

checksRouter.put(
  '/:id/assignment',
  asyncHandler(async (req, res) => {
    const checkId = parseInt(req.params.id, 10);
    const b = assignSchema.parse(req.body);
    const open = await query('SELECT 1 FROM stock_checks WHERE id = $1 AND completed_at IS NULL', [checkId]);
    if (open.rows.length === 0) throw new HttpError(409, 'Tarkastus on jo päätetty');
    if (b.user_id === null) {
      await query('DELETE FROM check_assignments WHERE check_id = $1 AND area = $2', [checkId, b.area]);
    } else {
      await query(
        `INSERT INTO check_assignments (check_id, area, user_id) VALUES ($1, $2, $3)
         ON CONFLICT (check_id, area) DO UPDATE SET user_id = EXCLUDED.user_id`,
        [checkId, b.area, b.user_id]
      );
    }
    res.json({ ok: true });
  })
);

// Merkitse varastolaskennassa puuttuva palautuva tavara poistetuksi. Vaje tarkistetaan
// lukon sisällä, jottei kaksi purkajaa kirjaa samaa puutetta kahteen kertaan.
const missingSchema = z.object({
  item_id: z.number().int().positive(),
  quantity: z.number().positive(),
  reason: z.enum(['kadonnut', 'rikkoontunut']),
});

checksRouter.post(
  '/:id/missing',
  asyncHandler(async (req, res) => {
    const checkId = parseInt(req.params.id, 10);
    const b = missingSchema.parse(req.body);
    await withTx(async (client) => {
      const chk = await client.query(
        `SELECT 1 FROM stock_checks WHERE id = $1 AND kind = 'purku' AND completed_at IS NULL FOR SHARE`,
        [checkId]
      );
      if (chk.rows.length === 0) throw new HttpError(409, 'Tarkastus on jo päätetty');
      const item = await lockItem(client, b.item_id);
      const { rows } = await client.query(`SELECT qty FROM (${SHORTAGE}) s WHERE item_id = $2`, [checkId, item.id]);
      const missing = Number(rows[0]?.qty ?? 0);
      if (b.quantity > missing + 0.0005) {
        throw new HttpError(409, `Tuotetta puuttuu enää ${Math.max(0, Math.round(missing * 1000) / 1000)}`);
      }
      await client.query(
        `INSERT INTO movements (item_id, type, quantity, reason, event_id, user_id)
         VALUES ($1, 'poisto', $2, $3, active_event_id(), $4)`,
        [item.id, b.quantity, b.reason, req.user!.id]
      );
    });
    res.status(201).json({ ok: true });
  })
);

checksRouter.post(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const { rowCount } = await query(
      `UPDATE stock_checks SET completed_at = now(), completed_by = $2
       WHERE id = $1 AND completed_at IS NULL`,
      [parseInt(req.params.id, 10), req.user!.id]
    );
    if (rowCount === 0) throw new HttpError(409, 'Tarkastus on jo päätetty');
    res.json({ ok: true });
  })
);

// Laskenta kuuluu tuotteen nykyiseen paikkaan (tai tuotteella ei ole paikkaa lainkaan).
const CURRENT_PLACE = `(
  EXISTS (SELECT 1 FROM item_storage s WHERE s.item_id = cc.item_id AND s.place_id = cc.place_id)
  OR (cc.place_id IS NULL AND NOT EXISTS (SELECT 1 FROM item_storage s WHERE s.item_id = cc.item_id))
)`;

// Tarkastuksen $1 palautuvat, joita laskettiin vähemmän kuin saldo laskentahetkellä oli.
// Laskennan jälkeiset kirjaukset (esim. palautus lavalta) eivät muuta vajetta, paitsi
// kadonneeksi tai rikkoontuneeksi merkitseminen, joka selittää sen.
const SHORTAGE = `
  SELECT i.id AS item_id, i.name, i.unit, vs.qty - COALESCE(later.qty, 0) - t.counted AS qty
  FROM (SELECT cc.item_id, SUM(cc.counted) AS counted, COUNT(*) AS n, MAX(cc.counted_at) AS at
        FROM check_counts cc WHERE cc.check_id = $1 AND ${CURRENT_PLACE} GROUP BY cc.item_id) t
  JOIN items i ON i.id = t.item_id AND i.returnable
  JOIN varasto_stock vs ON vs.item_id = i.id
  LEFT JOIN LATERAL (
    SELECT SUM(CASE WHEN m.type IN ('lisays','palautus','inventointi') THEN m.quantity
                    WHEN m.type IN ('vienti','kulutus') THEN -m.quantity
                    WHEN m.type = 'poisto' AND m.location_id IS NULL
                         AND m.reason NOT IN ('kadonnut','rikkoontunut') THEN -m.quantity
                    ELSE 0 END) AS qty
    FROM movements m WHERE m.item_id = i.id AND m.voided = FALSE AND m.created_at > t.at
  ) later ON TRUE
  WHERE vs.qty - COALESCE(later.qty, 0) > t.counted
    AND t.n = GREATEST(1, (SELECT COUNT(*) FROM item_storage s WHERE s.item_id = i.id))`;

async function loadCheck(id: number) {
  const chk = await query(
    `SELECT c.id, c.kind, c.day, c.event_id, e.name AS event_name, c.created_at
     FROM stock_checks c LEFT JOIN events e ON e.id = c.event_id WHERE c.id = $1`,
    [id]
  );
  const check = chk.rows[0];
  const purku = check.kind === 'purku';

  // Listalla ovat tuotteet joita on tai joita tässä tapahtumassa on liikuteltu. Pelkkä
  // saldo ei riitä ehdoksi: unohtunut lisäys löytyy vain jos nollasaldoinenkin lasketaan.
  const { rows } = await query(
    `SELECT i.id AS item_id, i.name, i.unit, i.pack_size, i.pack_unit, i.returnable,
            (p.item_id IS NOT NULL) AS has_photo, p.updated_at AS photo_updated_at,
            sp.id AS place_id, sp.name AS place_name,
            (SELECT COUNT(*)::int FROM item_storage x WHERE x.item_id = i.id) AS place_count,
            cc.counted, u.display_name AS counted_by_name
     FROM items i
     LEFT JOIN item_storage s ON s.item_id = i.id
     LEFT JOIN storage_places sp ON sp.id = s.place_id
     LEFT JOIN item_photos p ON p.item_id = i.id
     LEFT JOIN check_counts cc
       ON cc.check_id = $1 AND cc.item_id = i.id AND cc.place_id IS NOT DISTINCT FROM s.place_id
     LEFT JOIN users u ON u.id = cc.counted_by
     WHERE i.archived = FALSE AND ($2 OR i.returnable = FALSE)
       AND (EXISTS (SELECT 1 FROM varasto_stock vs WHERE vs.item_id = i.id AND vs.qty <> 0)
         OR EXISTS (SELECT 1 FROM movements m
                    WHERE m.item_id = i.id AND m.voided = FALSE AND m.event_id = $3)
         OR EXISTS (SELECT 1 FROM check_counts c2 WHERE c2.check_id = $1 AND c2.item_id = i.id))
     ORDER BY sp.name NULLS LAST, i.name`,
    [id, purku, check.event_id]
  );

  const assignments = await query(
    `SELECT a.area, a.user_id, u.display_name FROM check_assignments a
     JOIN users u ON u.id = a.user_id WHERE a.check_id = $1`,
    [id]
  );
  const assigned = new Map(assignments.rows.map((a) => [a.area, { id: a.user_id, name: a.display_name }]));

  const places = new Map<number, any>();
  for (const { place_id, place_name, ...item } of rows) {
    const key = place_id ?? 0;
    if (!places.has(key)) {
      places.set(key, { id: key, name: place_name, assigned: assigned.get(`place:${key}`) ?? null, items: [] });
    }
    places.get(key).items.push(item);
  }

  const result: any = { ...check, places: [...places.values()], locations: [], missing: [] };
  if (!purku) return result;

  const outs = await query(
    `SELECT ls.location_id, l.name AS location_name, i.id AS item_id, i.name, i.unit, ls.qty
     FROM location_stock ls JOIN locations l ON l.id = ls.location_id JOIN items i ON i.id = ls.item_id
     WHERE ls.qty > 0 ORDER BY l.name, i.name`
  );
  const locations = new Map<number, any>();
  for (const r of outs.rows) {
    if (!locations.has(r.location_id)) {
      locations.set(r.location_id, {
        id: r.location_id,
        name: r.location_name,
        assigned: assigned.get(`location:${r.location_id}`) ?? null,
        items_out: 0,
      });
    }
    locations.get(r.location_id).items_out++;
  }
  result.locations = [...locations.values()];

  // Puuttuvat: yhä sijainnissa olevat sekä varastossa laskettua suurempi saldo.
  const short = await query(`${SHORTAGE} ORDER BY i.name`, [id]);
  result.missing = [
    ...outs.rows,
    ...short.rows.map((r) => ({ ...r, location_id: null, location_name: null })),
  ];
  return result;
}
