import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ClipboardCheck, ClipboardList, Utensils } from 'lucide-react';
import { api, EventRow, LastCheck, Movement, RunwayReport, StockCheck, StockRow } from '../api';
import { useAuth } from '../auth';
import { ErrorMsg, Spinner, movementStyle } from '../components/ui';
import { RunwayBar } from '../components/RunwayBar';
import { fmtDateTime, fmtNum, fmtQty, fmtDays, typeSign } from '../lib/format';
import { t } from '../i18n';

// Etusivu on vuoron työpöytä, ei toinen valikko: kaksi yleisintä toimintoa, se mikä
// vaatii huomiota nyt ja viimeisimmät kirjaukset, joista virheen voi perua heti.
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

  const negative = (stock ?? []).filter((s) => s.stock < 0);
  // Vain tässä tapahtumassa liikkuneet kuluvat: lavalle viedyt tuolit eivät ole loppu.
  const out = (stock ?? []).filter((s) => s.stock === 0 && s.in_event && !s.returnable);

  return (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-fg-subtle">{t.home.welcome(user?.display_name ?? '')}</div>
        {activeEvent ? (
          <div className="mt-0.5 flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-fg leading-tight">{activeEvent.name}</h1>
            <span className="chip bg-accent-soft text-accent-ink">{t.home.activeEventTag}</span>
          </div>
        ) : (
          <div className="mt-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {t.home.noEventNotice}{' '}
            {user?.is_admin && (
              <Link to="/tapahtumat" className="underline font-semibold">
                {t.home.setEvent}
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {activeEvent && (
          <Link
            to="/kirjaa?action=kulutus"
            className={`card flex flex-col items-center justify-center gap-1 h-24 font-semibold ${movementStyle.kulutus.ink}`}
          >
            <Utensils className="w-5 h-5" />
            {t.log.actions.kulutus}
          </Link>
        )}
        <Link
          to="/kirjaa?action=inventointi"
          className={`card flex flex-col items-center justify-center gap-1 h-24 font-semibold ${movementStyle.inventointi.ink} ${
            activeEvent ? '' : 'col-span-2'
          }`}
        >
          <ClipboardList className="w-5 h-5" />
          {t.log.actions.inventointi}
        </Link>
      </div>

      {activeEvent && <NightCheckLink />}

      {negative.length > 0 && (
        <div className="card px-3 py-2.5">
          <h2 className="section-title">{t.home.checkStock}</h2>
          <p className="text-xs text-fg-muted mb-1">{t.home.checkStockHint}</p>
          <StockList rows={negative} to={(id) => `/kirjaa?action=inventointi&item=${id}`} />
        </div>
      )}

      {activeEvent && <RunwayWarning eventId={activeEvent.id} />}

      {out.length > 0 && (
        <div className="card px-3 py-2.5">
          <h2 className="section-title mb-1">{t.home.outOfStock}</h2>
          <StockList rows={out} to={(id) => `/inventaario/${id}`} />
        </div>
      )}

      <RecentMovements />
    </div>
  );
}

function StockList({ rows, to }: { rows: StockRow[]; to: (id: number) => string }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((s) => (
        <li key={s.item_id}>
          <Link to={to(s.item_id)} className="flex items-center justify-between gap-3 min-h-touch text-sm">
            <span className="font-medium text-fg truncate">{s.name}</span>
            <span className="text-red-600 dark:text-red-400 font-semibold nums shrink-0">
              {fmtQty(s.stock, s.unit, s.pack_size, s.pack_unit)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NightCheckLink() {
  const { data: check } = useQuery({
    queryKey: ['check', 'yo'],
    queryFn: () => api.get<StockCheck | null>('/checks/current?kind=yo'),
  });
  const { data: last } = useQuery({
    queryKey: ['check', 'last'],
    queryFn: () => api.get<LastCheck[]>('/checks/last'),
  });
  if (check === undefined || last === undefined) return null;

  const rows = check?.places.flatMap((p) => p.items) ?? [];
  const today = last.find((l) => l.kind === 'yo' && l.is_today);
  const status = check
    ? t.home.nightCheckOpen(rows.filter((i) => i.counted !== null).length, rows.length)
    : today
      ? t.home.nightCheckDone(today.completed_by_name)
      : t.home.nightCheckTodo;

  return (
    <Link to="/tarkastus" className="card flex items-center gap-3 px-3 py-2.5">
      <ClipboardCheck className="w-[18px] h-[18px] text-fg-subtle shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{t.home.nightCheck}</span>
        <span className="block text-xs text-fg-muted nums">{status}</span>
      </span>
      <ChevronRight className="w-4 h-4 text-fg-subtle shrink-0" />
    </Link>
  );
}

function RecentMovements() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['movements', 'recent'],
    queryFn: () => api.get<Movement[]>('/movements?limit=8'),
  });
  const voidMut = useMutation({
    mutationFn: (id: number) => api.post(`/movements/${id}/void`),
    onSettled: () => qc.invalidateQueries(),
  });

  return (
    <div className="card px-3 py-2.5">
      <h2 className="section-title mb-1">{t.home.recent}</h2>
      {voidMut.error && <ErrorMsg error={voidMut.error} />}
      {data?.length === 0 && <p className="text-sm text-fg-subtle">{t.home.noRecent}</p>}
      <ul className="divide-y divide-line">
        {data?.map((m) => (
          <li key={m.id} className={`flex items-center gap-2 min-h-touch py-1.5 ${m.voided ? 'opacity-50' : ''}`}>
            <Link to={`/inventaario/${m.item_id}`} className="flex-1 min-w-0">
              <span className="block text-sm font-medium truncate">{m.item_name}</span>
              <span className="block text-xs text-fg-subtle nums truncate">
                <span className={movementStyle[m.type].ink}>{t.movementTypes[m.type]}</span>
                {m.reason && ` (${t.removeReasons[m.reason]})`} · {fmtDateTime(m.created_at)} · {m.user_name}
              </span>
            </Link>
            <span className="text-sm font-semibold nums shrink-0">
              {typeSign(m.type, m.quantity)}
              {fmtNum(Math.abs(m.quantity))} {m.unit}
            </span>
            {m.voided ? (
              <span className="text-xs text-fg-subtle">{t.item.voided}</span>
            ) : (
              (user?.is_admin || m.user_id === user?.id) && (
                <button
                  className="text-xs text-red-600 dark:text-red-400 font-medium min-h-touch px-2 shrink-0"
                  disabled={voidMut.isPending}
                  onClick={() => {
                    if (confirm(t.item.voidConfirm)) voidMut.mutate(m.id);
                  }}
                >
                  {t.item.voidButton}
                </button>
              )
            )}
          </li>
        ))}
      </ul>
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
    <div className="card px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="section-title">{t.home.runwayWarning}</h2>
        <Link to={`/riittavyys?event=${eventId}`} className="text-sm text-brand-ink font-medium inline-flex items-center">
          {t.home.runwayAll}
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
      <ul className="space-y-3">
        {risky.slice(0, 3).map((it, i, shown) => (
          <li key={it.item_id}>
            <div className="flex justify-between items-baseline gap-2 text-sm">
              <Link to={`/inventaario/${it.item_id}`} className="font-medium text-fg">
                {it.name}
              </Link>
              <span className={it.verdict === 'ei_riita' ? 'text-red-600 dark:text-red-400 font-semibold nums shrink-0' : 'text-amber-700 dark:text-amber-300 nums shrink-0'}>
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
      <div className="mt-2 text-xs text-fg-subtle">{t.runway.remaining(remaining)}</div>
    </div>
  );
}
