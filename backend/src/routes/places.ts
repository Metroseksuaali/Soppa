import { Router } from 'express';
import { PoolClient } from 'pg';
import { z } from 'zod';
import { query, withTx } from '../db';
import { asyncHandler, HttpError } from '../util';
import { requireAuth, requireAdmin } from '../auth';
import { forgetOpenCounts, lockItem } from '../stock';

// Säilytyspaikat: missä tuotetta pidetään (kylmiö, jääkaappi). Vain laskentalistan
// jaottelu — paikoilla ei ole omaa saldoa eikä siirtoja kirjata.
export const placesRouter = Router();

placesRouter.use(requireAuth);

placesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT p.id, p.name,
              COALESCE(array_agg(i.id) FILTER (WHERE i.id IS NOT NULL), '{}') AS item_ids
       FROM storage_places p
       LEFT JOIN item_storage s ON s.place_id = p.id
       LEFT JOIN items i ON i.id = s.item_id AND i.archived = FALSE
       WHERE p.active
       GROUP BY p.id ORDER BY p.name`
    );
    res.json(rows);
  })
);

const nameSchema = z.object({ name: z.string().trim().min(1).max(80) });

placesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name } = nameSchema.parse(req.body);
    const { rows } = await query(
      'INSERT INTO storage_places (name, created_by) VALUES ($1, $2) RETURNING id, name',
      [name, req.user!.id]
    );
    res.status(201).json({ ...rows[0], item_ids: [] });
  })
);

// Irrottaa tuotteen paikasta. Kesken olevan tarkastuksen luvut eivät enää kata samoja
// paikkoja, joten tuote on laskettava uudelleen.
async function detach(client: PoolClient, placeId: number, itemId: number) {
  await lockItem(client, itemId);
  const { rowCount } = await client.query('DELETE FROM item_storage WHERE place_id = $1 AND item_id = $2', [
    placeId,
    itemId,
  ]);
  if (rowCount) await forgetOpenCounts(client, itemId);
}

// Poisto piilottaa paikan ja irrottaa tuotteet; vanhat laskennat säilyvät.
placesRouter.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    await withTx(async (client) => {
      const { rowCount } = await client.query(
        'UPDATE storage_places SET active = FALSE WHERE id = $1 AND active',
        [id]
      );
      if (rowCount === 0) throw new HttpError(404, 'Säilytyspaikkaa ei löydy');
      const { rows } = await client.query('SELECT item_id FROM item_storage WHERE place_id = $1 ORDER BY item_id', [id]);
      for (const { item_id } of rows) await detach(client, id, item_id);
    });
    res.json({ ok: true });
  })
);

placesRouter.put(
  '/:id/items/:itemId',
  asyncHandler(async (req, res) => {
    const { rowCount } = await query(
      `INSERT INTO item_storage (place_id, item_id)
       SELECT p.id, i.id FROM storage_places p, items i
       WHERE p.id = $1 AND p.active AND i.id = $2
       ON CONFLICT (item_id, place_id) DO UPDATE SET place_id = EXCLUDED.place_id`,
      [parseInt(req.params.id, 10), parseInt(req.params.itemId, 10)]
    );
    if (rowCount === 0) throw new HttpError(404, 'Paikkaa tai tuotetta ei löydy');
    res.json({ ok: true });
  })
);

placesRouter.delete(
  '/:id/items/:itemId',
  asyncHandler(async (req, res) => {
    await withTx((client) => detach(client, parseInt(req.params.id, 10), parseInt(req.params.itemId, 10)));
    res.json({ ok: true });
  })
);
