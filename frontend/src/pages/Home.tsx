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
  { action: 'lisays', label: t.home.actions.lisays, icon: Plus, color: 'bg-emerald-600' },
  { action: 'vienti', label: t.home.actions.vienti, icon: Upload, color: 'bg-sky-600' },
  { action: 'palautus', label: t.home.actions.palautus, icon: Download, color: 'bg-indigo-600' },
  { action: 'kulutus', label: t.home.actions.kulutus, icon: Utensils, color: 'bg-rose-600' },
  { action: 'inventointi', label: t.home.actions.inventointi, icon: ClipboardList, color: 'bg-amber-600' },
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
    <div className="space-y-5">
      <div className="card p-4">
        <div className="text-sm text-slate-500">{t.home.welcome(user?.display_name ?? '')}</div>
        {activeEvent ? (
          <div className="mt-1">
            <div className="text-lg font-bold">{activeEvent.name}</div>
            <span className="chip bg-emerald-100 text-emerald-800 mt-1">{t.home.activeEventTag}</span>
          </div>
        ) : (
          <div className="mt-2 rounded-xl bg-amber-50 text-amber-800 px-4 py-3 text-sm">
            {t.home.noEventNotice}{' '}
            <Link to="/tapahtumat" className="underline font-medium">
              {t.home.setEvent}
            </Link>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-slate-500 mb-2 px-1">{t.home.quickActions}</h2>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {quickActions.map((a) => {
            const Icon = a.icon;
            return (
              <Link
                key={a.action}
                to={`/kirjaa?action=${a.action}`}
                className={`${a.color} text-white rounded-2xl p-4 flex flex-col items-center gap-1 shadow-sm active:scale-[0.98] transition`}
              >
                <Icon className="w-7 h-7" />
                <span className="font-semibold text-sm">{a.label}</span>
              </Link>
            );
          })}
          <Link
            to="/inventaario"
            className="bg-slate-700 text-white rounded-2xl p-4 flex flex-col items-center gap-1 shadow-sm active:scale-[0.98] transition"
          >
            <Warehouse className="w-7 h-7" />
            <span className="font-semibold text-sm">{t.home.warehouse}</span>
          </Link>
        </div>
      </div>

      {activeEvent && <RunwayWarning eventId={activeEvent.id} />}

      {low.length > 0 && (
        <div className="card p-4">
          <h2 className="text-sm font-semibold text-slate-500 mb-2">{t.home.outOfStock}</h2>
          <ul className="divide-y divide-slate-100">
            {low.map((s) => (
              <li key={s.item_id} className="flex justify-between py-2 text-sm">
                <Link to={`/inventaario/${s.item_id}`} className="font-medium text-slate-700">
                  {s.name}
                </Link>
                <span className="text-red-600 font-semibold">
                  {fmtQty(s.stock, s.unit, s.pack_size, s.pack_unit)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Link to="/sijainnit" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <MapPin className="w-5 h-5 text-slate-500" />
          {t.home.locations}
        </Link>
        <Link to="/tapahtumat" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <Calendar className="w-5 h-5 text-slate-500" />
          {t.home.events}
        </Link>
        <Link to="/riittavyys" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <Gauge className="w-5 h-5 text-slate-500" />
          {t.runway.title}
        </Link>
        <Link to="/ennuste" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <TrendingUp className="w-5 h-5 text-slate-500" />
          {t.home.forecast}
        </Link>
        <Link to="/tuonti" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <Upload className="w-5 h-5 text-slate-500" />
          {t.home.importData}
        </Link>
        <Link to="/tuoteryhmat" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700">
          <Layers className="w-5 h-5 text-slate-500" />
          {t.home.groups}
        </Link>
        {user?.is_admin && (
          <Link to="/kayttajat" className="card p-4 flex items-center justify-center gap-2 font-medium text-slate-700 col-span-2">
            <Users className="w-5 h-5 text-slate-500" />
            {t.home.users}
          </Link>
        )}
      </div>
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
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="text-sm font-semibold text-slate-500">{t.home.runwayWarning}</h2>
        <Link to={`/riittavyys?event=${eventId}`} className="text-sm text-brand font-medium inline-flex items-center">
          {t.home.runwayAll}
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
      <ul className="space-y-3">
        {risky.slice(0, 3).map((it) => (
          <li key={it.item_id}>
            <div className="flex justify-between items-baseline gap-2 text-sm">
              <Link to={`/inventaario/${it.item_id}`} className="font-medium text-slate-700">
                {it.name}
              </Link>
              <span className={it.verdict === 'ei_riita' ? 'text-red-600 font-semibold' : 'text-amber-700'}>
                {it.runway_avg !== null && t.runway.lasts(t.runway.days(fmtDays(it.runway_avg)))}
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
            />
          </li>
        ))}
      </ul>
      <div className="mt-2 text-xs text-slate-400">{t.runway.remaining(remaining)}</div>
    </div>
  );
}
