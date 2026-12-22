import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarRange, Users } from 'lucide-react';
import { api, EventRow } from '../api';
import { useAuth } from '../auth';
import { Spinner, ErrorMsg } from '../components/ui';
import { fmtDate } from '../lib/format';
import { t } from '../i18n';

// Tyhjä syöte -> null (luku poistetaan), muuten kokonaisluku.
function parseCount(s: string): number | null {
  const n = parseInt(s.replace(/\s/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function EventsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ['events', 'list'],
    queryFn: () => api.get<EventRow[]>('/events'),
  });

  return (
    <div className="space-y-4 md:max-w-2xl">
      <div>
        <h1 className="text-xl font-bold">{t.events.title}</h1>
        <p className="text-sm text-fg-muted mt-1">{t.events.datesHint}</p>
      </div>

      {user?.is_admin && (
        <div className="card p-4">
          <EventForm onSaved={() => qc.invalidateQueries()} />
        </div>
      )}

      {isLoading && <Spinner />}
      {error && <ErrorMsg error={error} />}

      <ul className="space-y-2">
        {data?.map((e) => (
          <EventCard key={e.id} event={e} admin={!!user?.is_admin} />
        ))}
      </ul>
    </div>
  );
}

function EventCard({ event: e, admin }: { event: EventRow; admin: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);

  // null palauttaa tapahtuman seuraamaan päivämääriä.
  const statusMut = useMutation({
    mutationFn: (status_override: EventRow['status_override']) =>
      api.patch(`/events/${e.id}`, { status_override }),
    onSuccess: () => qc.invalidateQueries(),
  });

  return (
    <li className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold flex items-center gap-2 flex-wrap">
            {e.name}
            {e.active && <span className="chip bg-accent-soft text-accent-ink">{t.events.activeTag}</span>}
            {e.status_override && e.starts_on && (
              <span className="chip bg-surface-2 text-fg-muted">
                {e.status_override === 'open' ? t.events.manualOpen : t.events.manualClosed}
              </span>
            )}
          </div>
          <div className="text-xs text-fg-subtle mt-1 nums">
            {e.starts_on && e.ends_on ? t.events.dates(fmtDate(e.starts_on), fmtDate(e.ends_on)) : t.events.noDates}
            {e.opens_on && ` · ${t.events.opens(fmtDate(e.opens_on))}`}
          </div>
        </div>
        <Link to={`/raportit?event=${e.id}`} className="text-sm text-brand-ink font-medium">
          {t.events.report}
        </Link>
      </div>

      {editing ? (
        <EventForm
          event={e}
          onSaved={() => {
            qc.invalidateQueries();
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span
              className={`chip inline-flex items-center gap-1 ${
                e.org_count
                  ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {e.org_count ? t.events.orgCountShort(e.org_count) : t.events.orgCountMissing}
            </span>
            <span className="chip inline-flex items-center gap-1 bg-surface-2 text-fg">
              <CalendarRange className="w-3.5 h-3.5" />
              {t.events.daysShort(e.days_effective)}
              {e.days_manual === null && !e.ends_on && t.events.daysAuto}
            </span>
          </div>

          {admin && (
            <div className="flex gap-2 flex-wrap">
              <button className="btn-secondary flex-1" onClick={() => setEditing(true)}>
                {t.events.edit}
              </button>
              {e.active ? (
                <button
                  className="btn-danger flex-1"
                  disabled={statusMut.isPending}
                  onClick={() => {
                    if (confirm(t.events.closeConfirm(e.name))) statusMut.mutate('closed');
                  }}
                >
                  {t.events.close}
                </button>
              ) : (
                <button className="btn-secondary flex-1" disabled={statusMut.isPending} onClick={() => statusMut.mutate('open')}>
                  {t.events.activate}
                </button>
              )}
              {e.status_override && e.starts_on && e.ends_on && (
                <button className="btn-secondary flex-1" disabled={statusMut.isPending} onClick={() => statusMut.mutate(null)}>
                  {t.events.followDates}
                </button>
              )}
            </div>
          )}
          {statusMut.error && <ErrorMsg error={statusMut.error} />}
        </>
      )}
    </li>
  );
}

// Uusi tapahtuma tai olemassa olevan muokkaus. Kesto tulee päivämääristä; käsin sen voi
// antaa vain vanhalle tapahtumalle, jonka päiviä ei tiedetä.
function EventForm({ event, onSaved, onCancel }: { event?: EventRow; onSaved: () => void; onCancel?: () => void }) {
  const [name, setName] = useState(event?.name ?? '');
  const [orgCount, setOrgCount] = useState(event?.org_count?.toString() ?? '');
  const [days, setDays] = useState(event?.days_manual?.toString() ?? '');
  const [startsOn, setStartsOn] = useState(event?.starts_on ?? '');
  const [opensOn, setOpensOn] = useState(event?.opens_on ?? '');
  const [endsOn, setEndsOn] = useState(event?.ends_on ?? '');

  const hasDates = !!startsOn && !!endsOn;
  const anyDate = !!startsOn || !!opensOn || !!endsOn;
  // Päivien lähetys nollaa käsin tehdyn avauksen, joten lähetetään vain kun ne muuttuivat.
  const datesChanged =
    startsOn !== (event?.starts_on ?? '') || opensOn !== (event?.opens_on ?? '') || endsOn !== (event?.ends_on ?? '');

  const saveMut = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        org_count: parseCount(orgCount),
        ...(hasDates ? {} : { days: parseCount(days) }),
        ...(hasDates && datesChanged
          ? { dates: { starts_on: startsOn, opens_on: opensOn || null, ends_on: endsOn } }
          : {}),
        // Kaikki päivät tyhjennetty: poistetaan ne myös tapahtumalta.
        ...(event && datesChanged && !anyDate ? { dates: null } : {}),
      };
      return event ? api.patch(`/events/${event.id}`, body) : api.post('/events', body);
    },
    onSuccess: () => {
      if (!event) {
        for (const reset of [setName, setOrgCount, setDays, setStartsOn, setOpensOn, setEndsOn]) reset('');
      }
      onSaved();
    },
  });

  const dates: [string, string, (v: string) => void][] = [
    [t.events.startsOn, startsOn, setStartsOn],
    [t.events.opensOn, opensOn, setOpensOn],
    [t.events.endsOn, endsOn, setEndsOn],
  ];
  // Uudella tapahtumalla päivät ovat pakolliset; vajaita päiviä ei tallenneta kenellekään.
  const valid = !!name.trim() && (hasDates || (!!event && (!anyDate || !datesChanged)));

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) saveMut.mutate();
      }}
    >
      <label className="block">
        <span className="label">{t.common.name}</span>
        <input
          className="input"
          placeholder={t.events.newPlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {dates.map(([label, value, set]) => (
          <label key={label} className="block">
            <span className="label">{label}</span>
            <input className="input" type="date" value={value} onChange={(e) => set(e.target.value)} />
          </label>
        ))}
      </div>
      <div className="grid gap-3 grid-cols-2">
        <label className="block">
          <span className="label">{t.events.orgCount}</span>
          <input
            className="input"
            type="number"
            min={1}
            inputMode="numeric"
            value={orgCount}
            onChange={(e) => setOrgCount(e.target.value)}
          />
        </label>
        {event && !hasDates && (
          <label className="block">
            <span className="label">{t.events.days}</span>
            <input
              className="input"
              type="number"
              min={1}
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </label>
        )}
      </div>
      {saveMut.error && <ErrorMsg error={saveMut.error} />}
      <div className="flex gap-2">
        {onCancel && (
          <button type="button" className="btn-secondary flex-1" onClick={onCancel}>
            {t.common.back}
          </button>
        )}
        <button className="btn-primary flex-1" disabled={!valid || saveMut.isPending}>
          {saveMut.isPending ? t.common.saving : event ? t.common.save : t.common.create}
        </button>
      </div>
    </form>
  );
}
