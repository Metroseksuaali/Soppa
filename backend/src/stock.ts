import { PoolClient } from 'pg';
import { HttpError } from './util';

// Saldon lukeminen ja laskennan kirjaaminen transaktion sisällä. Kirjaussivun "Laske" ja
// tarkastukset (routes/checks.ts) käyttävät samaa applyCount-sääntöä.

export interface LockedItem {
  id: number;
  name: string;
  returnable: boolean;
  archived: boolean;
}

// Lukitsee tuoterivin ja tarkistaa että se on olemassa (serialisoi rinnakkaiset kirjaukset).
export async function lockItem(client: PoolClient, itemId: number): Promise<LockedItem> {
  const { rows } = await client.query(
    'SELECT id, name, returnable, archived FROM items WHERE id = $1 FOR UPDATE',
    [itemId]
  );
  if (rows.length === 0) throw new HttpError(404, 'Tuotetta ei löydy');
  return rows[0];
}

export async function currentStock(client: PoolClient, itemId: number): Promise<number> {
  const { rows } = await client.query('SELECT qty FROM varasto_stock WHERE item_id = $1', [itemId]);
  return Number(rows[0]?.qty ?? 0);
}

// Paljonko tuotetta on ulkona tietyssä sijainnissa juuri nyt.
export async function locationOut(client: PoolClient, itemId: number, locationId: number): Promise<number> {
  const { rows } = await client.query(
    'SELECT qty FROM location_stock WHERE item_id = $1 AND location_id = $2',
    [itemId, locationId]
  );
  return Number(rows[0]?.qty ?? 0);
}

export async function activeEventId(client: PoolClient): Promise<number | null> {
  const { rows } = await client.query('SELECT active_event_id() AS id');
  return rows[0].id;
}

// Unohtaa tuotteen laskennat keskeneräisistä tarkastuksista, jolloin se näkyy taas
// laskemattomana. Kutsujan pitää pitää tuoterivin lukko.
export async function forgetOpenCounts(client: PoolClient, itemId: number, checkId: number | null = null) {
  await client.query(
    `DELETE FROM check_counts cc USING stock_checks c
     WHERE c.id = cc.check_id AND c.completed_at IS NULL
       AND cc.item_id = $1 AND ($2::int IS NULL OR c.id = $2)`,
    [itemId, checkId]
  );
}

// Saldo saa mennä miinukselle, mutta vain kun kirjaaja on nähnyt varoituksen.
export async function assertStockOrAllowed(
  client: PoolClient,
  itemId: number,
  quantity: number,
  allowNegative: boolean
) {
  if (allowNegative) return;
  const stock = await currentStock(client, itemId);
  if (stock - quantity < 0) {
    throw new HttpError(409, `Varastosaldo ei riitä (saldo ${String(stock).replace('.', ',')})`);
  }
}

// Laskettu määrä poikkeaa saldosta niin paljon, että se pitää vahvistaa.
export class CountNeedsConfirm extends Error {
  constructor(
    public expected: number,
    public counted: number
  ) {
    super('Laskettu määrä poikkeaa saldosta');
  }
}

export interface CountResult {
  status: 'ok' | 'missing';
  expected: number;
  counted: number;
  movementId: number | null;
}

// Korjaa varastosaldon laskettuun määrään.
//   vaje, kuluva tuote, tapahtuma käynnissä -> kulutus (unohtunut kirjaus on menekkiä)
//   kaikki muut erot                        -> inventointi (pelkkä saldokorjaus)
// holdMissing: palautuvan vajetta ei korjata, vaan se jää puuttuvaksi (purku).
export async function applyCount(
  client: PoolClient,
  opts: {
    item: LockedItem;
    counted: number;
    userId: number;
    confirm: boolean;
    checkId?: number;
    note?: string | null;
    holdMissing?: boolean;
  }
): Promise<CountResult> {
  const { item, counted } = opts;
  const expected = await currentStock(client, item.id);
  const delta = Math.round((counted - expected) * 1000) / 1000;

  const diff = Math.abs(delta);
  const large = diff >= 2 && diff >= Math.abs(expected) * 0.2;
  if (large && !opts.confirm) throw new CountNeedsConfirm(expected, counted);

  if (delta < 0 && item.returnable && opts.holdMissing) {
    return { status: 'missing', expected, counted, movementId: null };
  }
  // Tarkastuksessa täsmäävä luku jää check_counts-tauluun, joten nollakirjausta ei tarvita.
  if (delta === 0 && opts.checkId) return { status: 'ok', expected, counted, movementId: null };

  const eventId = await activeEventId(client);
  const consumed = delta < 0 && !item.returnable && eventId !== null;
  const { rows } = await client.query(
    `INSERT INTO movements (item_id, type, quantity, counted, event_id, user_id, note, check_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      item.id,
      consumed ? 'kulutus' : 'inventointi',
      consumed ? -delta : delta,
      counted,
      eventId,
      opts.userId,
      opts.note ?? null,
      opts.checkId ?? null,
    ]
  );
  return { status: 'ok', expected, counted, movementId: rows[0].id };
}
