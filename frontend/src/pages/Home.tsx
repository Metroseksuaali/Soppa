import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Upload, Download, Utensils, ClipboardList, Warehouse, MapPin, Calendar, TrendingUp, Gauge, Layers, Users, ChevronRight } from 'lucide-react';
import { api, EventRow, RunwayReport, StockRow } from '../api';
import { useAuth } from '../auth';
import { Spinner } from '../components/ui';
import { RunwayBar } from '../components/RunwayBar';
import { fmtQty, fmtDays } from '../lib/format';
import { t } from '../i18n';

const quickActions = [
  { action: 'lisays', label: t.home.actions.lisays, icon: Plus },
  { action: 'vienti', label: t.home.actions.vienti, icon: Upload },
  { action: 'palautus', label: t.home.actions.palautus, icon: Download },
  { action: 'kulutus', label: t.home.actions.kulutus, icon: Utensils },
  { action: 'inventointi', label: t.home.actions.inventointi, icon: ClipboardList },
];

export function HomePage() {
  const { user } = useAuth();
  const { data: activeEvent, isLoading } = useQuery({
    queryKey: ['events', 'active'],
    queryFn: () => api.get<EventRow | null>('/events/active'),
  });
  const { data: stock } = useQuery({
    queryKey: ['stock'],
    queryFn: () => api.get<StockRow[]>('/stock'),
  });

  if (isLoading) return <Spinner />;

  // Näytä muutama pieni saldo huomiona.
  const low = (stock ?? []).filter((s) => s.stock <= 0).slice(0, 5);

  return (
    <div className="space-y-6">
      {activeEvent ? (
        <EventHeader event={activeEvent} />
      ) : (
        <div className="rounded-control bg-warn-soft text-warn px-4 py-3 text-sm">
          {t.home.noEventNotice}{' '}
          <Link to="/tapahtumat" className="underline font-medium">
            {t.home.setEvent}
          </Link>
        </div>
      )}

      <div>
        <h2 className="text-sm font-semibold text-ink-2 mb-2">{t.home.quickActions}</h2>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.action}
                to={`/kirjaa?action=${a.action}`}
                className="card p-4 flex flex-col items-center gap-2 hover:bg-raised active:scale-[0.98] transition-[background-color,transform] duration-150"
              >
                <Icon className="w-6 h-6 text-accent" />
                <span className="font-medium text-sm">{a.label}</span>
              </Link>
            );
          })}
          <Link
            to="/inventaario"
            className="card p-4 flex flex-col items-center gap-2 hover:bg-raised active:scale-[0.98] transition-[background-color,transform] duration-150"
          >
            <Warehouse className="w-6 h-6 text-accent" />
            <span className="font-medium text-sm">{t.home.warehouse}</span>
          </Link>
        </div>
      </div>

      {activeEvent && <RunwayWarning eventId={activeEvent.id} />}

      {low.length > 0 && (
        <div className="card p-4">
          <h2 className="text-sm font-semibold text-ink-2 mb-2">{t.home.outOfStock}</h2>
          <ul className="divide-y divide-line">
            {low.map((s) => (
              <li key={s.item_id} className="flex justify-between py-2 text-sm">
                <Link to={`/inventaario/${s.item_id}`} className="font-medium text-ink">
                  {s.name}
                </Link>
                <span className="text-danger font-medium">
                  {fmtQty(s.stock, s.unit, s.pack_size, s.pack_unit)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Työpöydällä samat linkit ovat sivupalkissa. */}
      <div className="grid grid-cols-2 gap-3 md:hidden">
        <Link to="/sijainnit" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <MapPin className="w-5 h-5 text-ink-2" />
          {t.home.locations}
        </Link>
        <Link to="/tapahtumat" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <Calendar className="w-5 h-5 text-ink-2" />
          {t.home.events}
        </Link>
        <Link to="/riittavyys" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <Gauge className="w-5 h-5 text-ink-2" />
          {t.runway.title}
        </Link>
        <Link to="/ennuste" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <TrendingUp className="w-5 h-5 text-ink-2" />
          {t.home.forecast}
        </Link>
        <Link to="/tuonti" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <Upload className="w-5 h-5 text-ink-2" />
          {t.home.importData}
        </Link>
        <Link to="/tuoteryhmat" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink">
          <Layers className="w-5 h-5 text-ink-2" />
          {t.home.groups}
        </Link>
        {user?.is_admin && (
          <Link to="/kayttajat" className="card p-4 flex items-center gap-3 text-sm font-medium text-ink col-span-2">
            <Users className="w-5 h-5 text-ink-2" />
            {t.home.users}
          </Link>
        )}
      </div>
    </div>
  );
}

// Tapahtuman nimi ja jäljellä olevat päivät. Ilman kestoa päiviä ei tiedetä,
// joten silloin kerrotaan vain että tapahtuma on aktiivinen.
function EventHeader({ event }: { event: EventRow }) {
  const { data } = useQuery({
    queryKey: ['runway', event.id],
    queryFn: () => api.get<RunwayReport>(`/reports/runway?event_id=${event.id}`),
  });
  const remaining = data?.event.remaining_days ?? null;

  return (
    <div>
      <h1 className="text-2xl font-semibold">{event.name}</h1>
      <p className="mt-1 text-sm text-ink-2">
        {remaining !== null && remaining > 0 ? t.runway.remaining(remaining) : t.home.activeEventTag}
      </p>
    </div>
  );
}

// Varoitus siitä, mikä on loppumassa kesken aktiivisen tapahtuman. Renderöityy
// vain jos oikeasti on jotain kerrottavaa — ei tyhjää laatikkoa eikä
// "kaikki hyvin" -riviä, joka opettaisi ohittamaan kortin.
function RunwayWarning({ eventId }: { eventId: number }) {
  const { data } = useQuery({
    queryKey: ['runway', eventId],
    queryFn: () => api.get<RunwayReport>(`/reports/runway?event_id=${eventId}`),
  });

  const remaining = data?.event.remaining_days ?? null;
  if (!data || remaining === null || remaining <= 0) return null;

  const risky = data.items.filter((i) => i.verdict === 'ei_riita' || i.verdict === 'tiukalla');
  if (risky.length === 0) return null;

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-ink-2">{t.home.runwayWarning}</h2>
        <Link to={`/riittavyys?event=${eventId}`} className="text-sm text-accent font-medium inline-flex items-center">
          {t.home.runwayAll}
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
      <ul className="space-y-4">
        {risky.slice(0, 3).map((it, i, shown) => (
          <li key={it.item_id}>
            <div className="flex justify-between items-baseline gap-2 text-sm">
              <Link to={`/inventaario/${it.item_id}`} className="font-medium text-ink">
                {it.name}
              </Link>
              <span className={it.verdict === 'ei_riita' ? 'text-danger font-medium' : 'text-warn'}>
                {it.runway_avg === 0
                  ? t.runway.runOut
                  : it.runway_avg !== null && t.runway.lasts(t.runway.days(fmtDays(it.runway_avg)))}
              </span>
            </div>
            <RunwayBar
              runwayAvg={it.runway_avg}
              runwayMin={it.runway_min}
              runwayMax={it.runway_max}
              remainingDays={remaining}
              verdict={it.verdict}
              showBand={it.n_days > 1}
              ariaLabel={t.runway.barAria(
                it.name,
                it.runway_avg === null ? '—' : t.runway.days(fmtDays(it.runway_avg)),
                remaining
              )}
              compact
              showEndLabel={i === shown.length - 1}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
