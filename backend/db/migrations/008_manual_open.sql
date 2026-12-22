-- 008_manual_open.sql — käsin avattu tapahtuma ei jää auki loputtomiin.

-- Cateringpäivä jona admin avasi tapahtuman käsin. Jo avoimet saavat tämän päivän,
-- jotta nykytila säilyy päivityksessä.
ALTER TABLE events ADD COLUMN opened_on DATE;
UPDATE events SET opened_on = catering_day(now()) WHERE status_override = 'open';

-- Käsin avattu voittaa, kunnes sen loppupäivä on ohi tai seuraava tapahtuma alkaa.
-- Loppupäivän jälkeen avattu (ends_on < opened_on) pysyy auki: admin avasi sen tietoisesti.
CREATE OR REPLACE FUNCTION active_event_id() RETURNS INT
LANGUAGE sql STABLE AS $$
  SELECT e.id FROM events e
  WHERE (e.status_override = 'open'
         AND (e.ends_on IS NULL OR e.ends_on >= catering_day(now()) OR e.ends_on < e.opened_on)
         AND NOT EXISTS (SELECT 1 FROM events n
                         WHERE n.id <> e.id AND n.status_override IS NULL
                           AND n.starts_on > e.opened_on AND n.starts_on <= catering_day(now())))
     OR (e.status_override IS NULL AND catering_day(now()) BETWEEN e.starts_on AND e.ends_on)
  ORDER BY (e.status_override IS NOT NULL) DESC, e.starts_on DESC NULLS LAST, e.id DESC
  LIMIT 1
$$;
