import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, EventRow, EventReport, ConsumptionRow, RemoveReason } from '../api';
import { Download } from 'lucide-react';
import { Spinner, ErrorMsg, QtyStack } from '../components/ui';
import { fmtQty, fmtNum, fmtDate } from '../lib/format';
import { t } from '../i18n';

const REASONS: RemoveReason[] = ['lootti', 'rikkoontunut', 'kadonnut', 'pilaantunut'];

// "Lootti 2, Kadonnut 1"
function reasonList(it: EventReport['items'][number]): string {
  return REASONS.filter((r) => it[`removed_${r}`] > 0)
    .map((r) => `${t.removeReasons[r]} ${fmtNum(it[`removed_${r}`])}`)
    .join(', ');
}

export function ReportsPage() {
  const [params] = useSearchParams();
  const [eventId, setEventId] = useState<number | null>(null);

  const { data: events } = useQuery({
    queryKey: ['events', 'list'],
    queryFn: () => api.get<EventRow[]>('/events'),
  });

  // Alusta query-parametrista tai aktiivisesta tapahtumasta.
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

  const { data: report, isLoading, error } = useQuery({
    queryKey: ['report', eventId],
    queryFn: () => api.get<EventReport>(`/events/${eventId}/report?group_by=day`),
    enabled: eventId !== null,
  });

  function exportCsv() {
    if (!report) return;
    const rows: string[][] = [];
    const c = t.reports.csv;
    rows.push([c.item, c.category, c.added, c.consumed, c.removed, ...REASONS.map((r) => t.removeReasons[r]), c.outNow, c.stock, c.unit, c.weight]);
    for (const it of report.items) {
      const secondary = it.pack_size ? `${fmtNum(it.consumed * it.pack_size)} ${it.pack_unit ?? ''}` : '';
      rows.push([
        it.name,
        t.categories[it.category] ?? it.category,
        fmtNum(it.added),
        fmtNum(it.consumed),
        fmtNum(it.removed),
        ...REASONS.map((r) => fmtNum(it[`removed_${r}`])),
        fmtNum(it.out_now),
        fmtNum(it.stock_now),
        it.unit,
        secondary,
      ]);
    }
    if (report.by_day?.length) {
      rows.push([]);
      rows.push([c.day, c.item, c.consumption, c.unit, c.weightPlain]);
      for (const d of report.by_day) {
        rows.push([
          d.pvm,
          d.name,
          fmtNum(d.maara_unit),
          d.unit,
          d.maara_sekundaari != null ? `${fmtNum(d.maara_sekundaari)} ${d.pack_unit ?? ''}` : '',
        ]);
      }
    }
    const csv = rows.map((r) => r.map((c) => `"${(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t.reports.fileName}_${report.event.name.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t.reports.title}</h1>

      <div className="card p-4">
        <label className="label">{t.reports.event}</label>
        <select
          className="input"
          value={eventId ?? ''}
          onChange={(e) => setEventId(e.target.value ? parseInt(e.target.value, 10) : null)}
        >
          <option value="">{t.reports.chooseEvent}</option>
          {events?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.active ? t.reports.activeSuffix : ''}
            </option>
          ))}
        </select>
      </div>

      {eventId === null && <div className="text-fg-subtle text-center py-8">{t.reports.choosePrompt}</div>}
      {isLoading && <Spinner />}
      {error && <ErrorMsg error={error} />}

      {report && (
        <>
          <div className="flex justify-between items-center">
            <h2 className="font-semibold">{report.event.name}</h2>
            <button className="btn-secondary inline-flex items-center gap-1.5 py-2 px-3 text-sm" onClick={exportCsv}>
              <Download className="w-4 h-4" />
              {t.reports.exportCsv}
            </button>
          </div>

          <div className="card p-4">
            <h3 className="font-semibold mb-3 text-sm text-fg-muted">{t.reports.perItem}</h3>
            {report.items.length === 0 && <div className="text-fg-subtle text-sm">{t.reports.noMovements}</div>}
            {report.items.length > 0 && <ItemTable items={report.items} />}
            <div className="space-y-3 md:hidden">
              {report.items.map((it) => (
                <div key={it.item_id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="font-medium">{it.name}</div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-1 text-sm">
                    <Stat label={t.reports.added} value={fmtQty(it.added, it.unit, it.pack_size, it.pack_unit)} />
                    {it.added_sponsored > 0 && (
                      <Stat
                        label={t.reports.addedSponsored}
                        value={fmtQty(it.added_sponsored, it.unit, it.pack_size, it.pack_unit)}
                      />
                    )}
                    <Stat label={t.reports.consumed} value={fmtQty(it.consumed, it.unit, it.pack_size, it.pack_unit)} />
                    {it.removed > 0 && <Stat label={t.reports.removed} value={`${fmtNum(it.removed)} ${it.unit} (${reasonList(it)})`} />}
                    <Stat label={t.reports.outNow} value={fmtQty(it.out_now, it.unit, it.pack_size, it.pack_unit)} />
                    <Stat label={t.reports.stockNow} value={fmtQty(it.stock_now, it.unit, it.pack_size, it.pack_unit)} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {report.by_day && report.by_day.length > 0 && (
            <div className="card p-4">
              <h3 className="font-semibold text-sm text-fg-muted">{t.reports.perDay}</h3>
              <p className="text-xs text-fg-subtle mb-3">{t.common.cateringDay}</p>
              <div className="space-y-4">
                {groupByDay(report.by_day).map(([pvm, rows]) => (
                  <div key={pvm}>
                    <div className="text-sm font-semibold text-fg mb-1 nums">{fmtDate(pvm)}</div>
                    <ul className="divide-y divide-line">
                      {rows.map((d) => (
                        <li key={d.item_id} className="flex justify-between py-1.5 text-sm">
                          <span>{d.name}</span>
                          <span className="font-medium nums">
                            {fmtQty(d.maara_unit, d.unit, d.pack_size, d.pack_unit)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Työpöydän taulukko: luvut omissa sarakkeissaan, jotta tuotteita voi verrata allekkain.
// Mobiilissa sarakkeet eivät mahdu, joten siellä samat luvut ovat tuotekohtaisina riveinä.
function ItemTable({ items }: { items: EventReport['items'] }) {
  const cell = 'py-2 pl-4 align-top';
  return (
    <table className="hidden md:table w-full text-sm">
      <thead>
        <tr className="text-fg-muted border-b border-line-strong">
          <th className="py-2 text-left font-medium">{t.reports.item}</th>
          {[t.reports.added, t.reports.consumed, t.reports.removed, t.reports.outNow, t.reports.stockNow].map((h) => (
            <th key={h} className="py-2 pl-4 text-right font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {items.map((it) => {
          const u = { unit: it.unit, packSize: it.pack_size, packUnit: it.pack_unit };
          return (
            <tr key={it.item_id}>
              <td className="py-2 align-top font-medium">{it.name}</td>
              <td className={cell}>
                <QtyStack qty={it.added} {...u} />
                {it.added_sponsored > 0 && (
                  <span className="block text-right text-xs nums text-fg-muted">
                    {t.reports.sponsoredPart(`${fmtNum(it.added_sponsored)} ${it.unit}`)}
                  </span>
                )}
              </td>
              <td className={cell}>
                <QtyStack qty={it.consumed} {...u} className={it.consumed === 0 ? 'text-fg-muted' : ''} />
              </td>
              <td className={cell}>
                <QtyStack qty={it.removed} {...u} className={it.removed === 0 ? 'text-fg-muted' : ''} />
                {it.removed > 0 && <span className="block text-right text-xs text-fg-muted">{reasonList(it)}</span>}
              </td>
              <td className={cell}>
                <QtyStack qty={it.out_now} {...u} className={it.out_now === 0 ? 'text-fg-muted' : ''} />
              </td>
              <td className={cell}>
                <QtyStack qty={it.stock_now} {...u} className="font-medium" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-fg-subtle">{label}: </span>
      <span className="font-medium text-fg nums">{value}</span>
    </div>
  );
}

function groupByDay(rows: ConsumptionRow[]): [string, ConsumptionRow[]][] {
  const map = new Map<string, ConsumptionRow[]>();
  for (const r of rows ?? []) {
    const key = typeof r.pvm === 'string' ? r.pvm.slice(0, 10) : String(r.pvm);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(r);
  }
  return Array.from(map.entries());
}
