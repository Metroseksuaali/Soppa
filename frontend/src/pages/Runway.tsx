import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, EventRow, RunwayItem, RunwayReport, RunwayVerdict } from '../api';
import { Spinner, ErrorMsg, CategoryChip } from '../components/ui';
import { RunwayBar } from '../components/RunwayBar';
import { fmtQty, fmtQtyApprox, fmtDate, fmtDays } from '../lib/format';
import { t } from '../i18n';

// Riittävyys: kestääkö varastosaldo tapahtuman loppuun asti.
//
// Kaikki luvut tulevat backendistä johdettuina lokista — sivu ei laske omia
// arvioita eikä käytä kynnysarvoja. Ilman kulutuskirjauksia tuotteesta ei
// synny riviä: arviota ei esitetä ilman dataa.

const VERDICT_CHIP: Record<RunwayVerdict, string> = {
  ei_riita: 'bg-red-500/10 text-red-700 dark:text-red-300',
  tiukalla: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  riittaa: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  ei_verdiktia: 'bg-surface-2 text-fg',
};

export function RunwayPage() {
  const [params] = useSearchParams();
  const [eventId, setEventId] = useState<number | null>(null);

  const { data: events } = useQuery({
    queryKey: ['events', 'list'],
    queryFn: () => api.get<EventRow[]>('/events'),
  });

  // Alusta query-parametrista tai aktiivisesta tapahtumasta (sama kuvio kuin Raporteissa).
  useEffect(() => {
    const e = params.get('event');
    if (e) {
      setEventId(parseInt(e, 10));
      return;
    }
    if (events && eventId === null) {
      const active = events.find((x) => x.active) ?? events[0];
      if (active) setEventId(active.id);
    }
  }, [params, events]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['runway', eventId],
    queryFn: () => api.get<RunwayReport>(`/reports/runway?event_id=${eventId}`),
    enabled: eventId !== null,
  });

  return (
    <div className="space-y-4 md:max-w-3xl">
      <div>
        <h1 className="text-xl font-bold">{t.runway.title}</h1>
        <p className="text-sm text-fg-muted mt-1">{t.runway.intro}</p>
      </div>

      <div className="card p-4">
        <label className="label">{t.runway.event}</label>
        <select
          className="input"
          value={eventId ?? ''}
          onChange={(e) => setEventId(e.target.value ? parseInt(e.target.value, 10) : null)}
        >
          <option value="">{t.runway.chooseEvent}</option>
          {events?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.active ? t.runway.activeSuffix : ''}
            </option>
          ))}
        </select>
      </div>

      {eventId === null && <div className="text-fg-subtle text-center py-8">{t.runway.choosePrompt}</div>}
      {isLoading && <Spinner />}
      {error && <ErrorMsg error={error} />}

      {data && <RunwayResult report={data} />}
    </div>
  );
}

function RunwayResult({ report }: { report: RunwayReport }) {
  const { event, items } = report;
  const remaining = event.remaining_days;

  if (items.length === 0) {
    return <div className="card p-4 text-sm text-fg-muted">{t.runway.noConsumption}</div>;
  }

  const bad = items.filter((i) => i.verdict === 'ei_riita').length;
  const tight = items.filter((i) => i.verdict === 'tiukalla').length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{event.name}</h2>
        {remaining !== null && remaining > 0 && (
          <span className="text-sm text-fg-muted">{t.runway.remaining(remaining)}</span>
        )}
      </div>

      {/* Miksi verdiktiä ei voi antaa — kerrotaan suoraan eikä arvata kestoa. */}
      {event.ends_on === null && (
        <div className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm">
          {t.runway.noDuration}{' '}
          <Link to="/tapahtumat" className="underline font-medium">
            {t.runway.setDuration}
          </Link>
        </div>
      )}
      {event.before_opening && event.opens_on && (
        <div className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm">
          {t.runway.beforeOpening(fmtDate(event.opens_on))}
        </div>
      )}
      {remaining === 0 && (
        <div className="rounded-lg bg-surface-2 text-fg-muted px-3 py-2 text-sm">{t.runway.eventOver}</div>
      )}

      {remaining !== null && remaining > 0 && (
        <div className="text-sm font-medium">
          {bad === 0 && tight === 0 ? (
            !items.some((i) => i.build_only) && <span className="text-emerald-700 dark:text-emerald-300">{t.runway.allOk}</span>
          ) : (
            <span className="flex flex-wrap gap-2">
              {bad > 0 && <span className="chip bg-red-500/10 text-red-700 dark:text-red-300">{t.runway.summaryBad(bad)}</span>}
              {tight > 0 && (
                <span className="chip bg-amber-500/10 text-amber-700 dark:text-amber-300">{t.runway.summaryTight(tight)}</span>
              )}
            </span>
          )}
        </div>
      )}

      <div className="card divide-y divide-line">
        {items.map((it) => (
          <RunwayRow key={it.item_id} item={it} remainingDays={remaining} />
        ))}
      </div>
    </>
  );
}

function RunwayRow({ item, remainingDays }: { item: RunwayItem; remainingDays: number | null }) {
  const qty = (n: number) => fmtQty(n, item.unit, item.pack_size, item.pack_unit);
  const approx = (n: number) => fmtQtyApprox(n, item.unit, item.pack_size, item.pack_unit);
  // Tiukalla voi tarkoittaa myös, ettei saldo riitä edes keskimenekillä — vihje sen mukaan.
  const hint = item.verdict === 'tiukalla' && item.to_buy !== null ? 'tiukalla_vajaa' : item.verdict;
  const hasVerdict = item.verdict !== 'ei_verdiktia' && remainingDays !== null && remainingDays > 0;

  // Sanamuoto datan mukaan: yksi päivä ei ole keskiarvo eikä siitä saa vaihteluväliä.
  const basis = item.n_days === 1 ? t.runway.basisOne : t.runway.basisMany(item.n_days);

  return (
    <div className="p-4">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/inventaario/${item.item_id}`} className="font-medium text-fg">
          {item.name}
        </Link>
        <div className="flex items-center gap-1.5 shrink-0">
          <CategoryChip category={item.category} />
          {hasVerdict && (
            <span className={`chip ${VERDICT_CHIP[item.verdict]}`}>{t.runway.verdicts[item.verdict]}</span>
          )}
        </div>
      </div>

      {hasVerdict && (
        <RunwayBar
          runwayAvg={item.runway_avg}
          runwayMin={item.runway_min}
          runwayMax={item.runway_max}
          remainingDays={remainingDays}
          verdict={item.verdict}
          showBand={item.n_days > 1}
          ariaLabel={t.runway.barAria(
            item.name,
            item.runway_avg === null ? '—' : t.runway.days(fmtDays(item.runway_avg)),
            remainingDays
          )}
        />
      )}

      <div className="mt-2 text-sm">
        <span className="font-medium">{lastsText(item)}</span>
        <span className="text-fg-subtle"> · {basis}</span>
        {item.build_only && <span className="text-fg-subtle"> · {t.runway.buildOnly}</span>}
      </div>

      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <Stat label={t.runway.stockNow} value={qty(item.stock_now)} />
        <Stat label={t.runway.rate} value={approx(item.rate_avg)} />
      </div>

      {/* Puuttuva määrä: "ei riitä" kertoo keskimenekin vajeen, "tiukalla" sen
          vajeen joka syntyisi vain jos jokainen päivä olisi kovin havaittu. */}
      {item.to_buy !== null && (
        <div
          className={`mt-1.5 text-sm font-semibold ${
            item.verdict === 'ei_riita' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300'
          }`}
        >{t.runway.shortfall(approx(item.to_buy))}</div>
      )}
      {item.to_buy === null && item.verdict === 'tiukalla' && item.to_buy_worst !== null && (
        <div className="mt-1.5 text-sm text-amber-700 dark:text-amber-300">
          {t.runway.shortfallWorst(approx(item.to_buy_worst))}
        </div>
      )}

      {hasVerdict && (
        <div className="mt-1 text-xs text-fg-subtle">{t.runway.verdictHint[hint]}</div>
      )}
    </div>
  );
}

// Riittoisuus sanoina. Vaihteluväli näytetään vain kun se on olemassa ja kertoo
// jotain — yhden päivän pohjalla min = max, jolloin väli olisi harhaanjohtava.
function lastsText(item: RunwayItem): string {
  if (item.runway_avg === null) return t.runway.lasts('—');
  if (item.runway_avg === 0) return t.runway.runOut;
  if (item.runway_max === null) return t.runway.lastsOver(t.runway.days(fmtDays(item.runway_min ?? 0)));
  if (item.n_days > 1 && item.runway_min !== null && item.runway_max > item.runway_min) {
    return t.runway.lastsRange(fmtDays(item.runway_min), t.runway.days(fmtDays(item.runway_max)));
  }
  return t.runway.lasts(t.runway.days(fmtDays(item.runway_avg)));
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-fg-subtle">{label}: </span>
      <span className="font-medium text-fg nums">{value}</span>
    </div>
  );
}
