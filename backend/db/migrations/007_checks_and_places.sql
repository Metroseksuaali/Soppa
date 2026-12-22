-- 007_checks_and_places.sql — cateringpäivä, tapahtuman päivämäärät, poistot,
-- säilytyspaikat sekä yötarkastus ja purkuinventaario.

-- --- Cateringpäivä ---------------------------------------------------------
-- Vuorokausi vaihtuu klo 06 Helsingin aikaa, jotta yövuoron kirjaukset ja tarkastus
-- kuuluvat sille päivälle jota ne koskevat. AINOA paikka jossa raja on määritelty.
CREATE OR REPLACE FUNCTION catering_day(ts TIMESTAMPTZ) RETURNS DATE
LANGUAGE sql STABLE AS $$
  SELECT ((ts AT TIME ZONE 'Europe/Helsinki') - interval '6 hours')::date
$$;

-- --- Tapahtuman päivämäärät ------------------------------------------------
-- Aktiivisuutta ei tallenneta: se johdetaan päivämääristä (active_event_id()).
-- Admin voi ohittaa päivämäärät käsin (status_override).
ALTER TABLE events ADD COLUMN starts_on DATE;  -- ensimmäinen päivä, rakennus mukaan lukien
ALTER TABLE events ADD COLUMN opens_on DATE;   -- varsinainen avauspäivä
ALTER TABLE events ADD COLUMN ends_on DATE;    -- viimeinen päivä, purku mukaan lukien
ALTER TABLE events ADD COLUMN status_override TEXT
  CHECK (status_override IN ('open', 'closed'));

UPDATE events SET starts_on = catering_day(starts_at) WHERE starts_at IS NOT NULL;
UPDATE events
   SET ends_on = GREATEST(starts_on, COALESCE(catering_day(ends_at), starts_on + days - 1))
 WHERE starts_on IS NOT NULL AND (ends_at IS NOT NULL OR days IS NOT NULL);
-- Nykytila säilyy: aktiivinen pysyy auki, jo käynnistetyt ja suljetut pysyvät kiinni.
UPDATE events SET status_override = CASE WHEN active THEN 'open' ELSE 'closed' END
 WHERE active OR starts_at IS NOT NULL;

ALTER TABLE events ADD CONSTRAINT events_dates_order CHECK (
  (ends_on IS NULL OR (starts_on IS NOT NULL AND ends_on >= starts_on)) AND
  (opens_on IS NULL OR (starts_on IS NOT NULL AND opens_on >= starts_on
                        AND (ends_on IS NULL OR opens_on <= ends_on)))
);
ALTER TABLE events DROP COLUMN active;
COMMENT ON COLUMN events.starts_at IS 'Vanha aktivointihetki, ei enää käytössä: ks. starts_on';
COMMENT ON COLUMN events.ends_at IS 'Vanha sulkemishetki, ei enää käytössä: ks. ends_on';

-- Käsin avattu voittaa, muuten se jonka päivämäärät kattavat kuluvan cateringpäivän.
CREATE OR REPLACE FUNCTION active_event_id() RETURNS INT
LANGUAGE sql STABLE AS $$
  SELECT id FROM events
  WHERE status_override = 'open'
     OR (status_override IS NULL AND catering_day(now()) BETWEEN starts_on AND ends_on)
  ORDER BY (status_override IS NOT NULL) DESC, starts_on DESC NULLS LAST, id DESC
  LIMIT 1
$$;

-- Kesto: käsin syötetty (vanhat tapahtumat) > päivämääräväli > käyttöpäivien määrä > 1.
CREATE OR REPLACE VIEW event_metrics AS
SELECT
  e.id AS event_id,
  e.org_count,
  e.days AS days_manual,
  COALESCE(
    e.days,
    e.ends_on - e.starts_on + 1,
    NULLIF((
      SELECT COUNT(DISTINCT catering_day(m.created_at))
      FROM movements m
      WHERE m.event_id = e.id AND m.voided = FALSE AND m.type = 'kulutus'
    ), 0),
    1
  )::int AS days_effective
FROM events e;

-- --- Säilytyspaikat --------------------------------------------------------
-- Vain laskentalistan jaottelu: saldo on yhteinen eikä siirtoja kirjata. Tuote voi
-- olla useassa paikassa yhtä aikaa (kylmiö + jääkaappi).
CREATE TABLE storage_places (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT REFERENCES users(id)
);
CREATE UNIQUE INDEX storage_places_name_uniq ON storage_places (lower(name)) WHERE active;

CREATE TABLE item_storage (
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  place_id INT NOT NULL REFERENCES storage_places(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, place_id)
);
CREATE INDEX idx_item_storage_place ON item_storage(place_id);

-- --- Tarkastukset ----------------------------------------------------------
CREATE TABLE stock_checks (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('yo', 'purku')),
  day DATE NOT NULL,                       -- cateringpäivä jota tarkastus koskee
  event_id INT REFERENCES events(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by INT NOT NULL REFERENCES users(id),
  completed_at TIMESTAMPTZ,
  completed_by INT REFERENCES users(id)
);
-- Yksi keskeneräinen per laji: kaikki laskijat päätyvät samaan tarkastukseen.
CREATE UNIQUE INDEX one_open_check ON stock_checks (kind) WHERE completed_at IS NULL;

CREATE TABLE check_counts (
  check_id INT NOT NULL REFERENCES stock_checks(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES items(id),
  place_id INT REFERENCES storage_places(id),  -- NULL = tuotteella ei ole paikkaa
  counted NUMERIC(12,3) NOT NULL CHECK (counted >= 0),
  counted_by INT NOT NULL REFERENCES users(id),
  counted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (check_id, item_id, place_id)
);

-- Purun työnjako: kuka hoitaa minkäkin alueen.
CREATE TABLE check_assignments (
  check_id INT NOT NULL REFERENCES stock_checks(id) ON DELETE CASCADE,
  area TEXT NOT NULL CHECK (area ~ '^(place|location):[0-9]+$'),  -- place:0 = ei paikkaa
  user_id INT NOT NULL REFERENCES users(id),
  PRIMARY KEY (check_id, area)
);

-- --- Kirjaukset ------------------------------------------------------------
ALTER TABLE movements DROP CONSTRAINT movements_type_check;
ALTER TABLE movements ADD CONSTRAINT movements_type_check
  CHECK (type IN ('lisays','vienti','palautus','kulutus','inventointi','poisto'));
ALTER TABLE movements ADD COLUMN reason TEXT;
ALTER TABLE movements ADD CONSTRAINT movements_reason_check CHECK (
  (type = 'poisto' AND reason IS NOT NULL
     AND reason IN ('lootti','rikkoontunut','kadonnut','pilaantunut'))
  OR (type <> 'poisto' AND reason IS NULL)
);
ALTER TABLE movements ADD COLUMN check_id INT REFERENCES stock_checks(id); -- syntyi tarkastuksesta
ALTER TABLE movements ADD COLUMN voided_by INT REFERENCES users(id);
ALTER TABLE movements ADD COLUMN voided_at TIMESTAMPTZ;
CREATE INDEX idx_mov_check ON movements(check_id) WHERE check_id IS NOT NULL;

-- Poisto ilman sijaintia vähentää varastoa, sijainnin kanssa sijainnin saldoa
-- (esim. lavalle kadonnut tuoli on jo pois varastosaldosta).
CREATE OR REPLACE VIEW varasto_stock AS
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

CREATE OR REPLACE VIEW location_stock AS
SELECT m.item_id, m.location_id,
  COALESCE(SUM(CASE m.type WHEN 'vienti' THEN m.quantity
                           WHEN 'palautus' THEN -m.quantity
                           WHEN 'poisto' THEN -m.quantity END), 0) AS qty
FROM movements m
WHERE m.voided = FALSE AND m.location_id IS NOT NULL
  AND m.type IN ('vienti','palautus','poisto')
GROUP BY m.item_id, m.location_id;
