import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Modal } from './ui';
import { fmtDate } from '../lib/format';
import { t } from '../i18n';

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Päivämääräkenttä suomalaisella kalenterilla. Selaimen oma type="date" noudattaa selaimen
// kieltä, joten englanninkielisessä selaimessa viikko alkaisi sunnuntaista ja muoto olisi
// MM/DD/YYYY. Arvo on 'VVVV-KK-PP' tai tyhjä.
export function DateField({
  label,
  value,
  onChange,
  openAt,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Päivä, jonka kuukaudesta tyhjän kentän kalenteri avautuu. */
  openAt?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <span className="label">{label}</span>
      <button
        type="button"
        className="input flex items-center justify-between gap-2 text-left"
        aria-haspopup="dialog"
        aria-label={`${label}: ${value ? fmtDate(value) : t.calendar.choose}`}
        onClick={() => setOpen(true)}
      >
        <span className={value ? 'nums' : 'text-fg-subtle'}>{value ? fmtDate(value) : t.calendar.choose}</span>
        <CalendarDays className="w-[18px] h-[18px] text-fg-subtle shrink-0" aria-hidden />
      </button>
      {/* Portaali: lomakkeen sisällä ikkunan sulkunappi lähettäisi lomakkeen. */}
      {open &&
        createPortal(
          <Modal open onClose={() => setOpen(false)} title={label}>
            <Calendar
              value={value}
              openAt={value || openAt}
              onPick={(v) => {
                onChange(v);
                setOpen(false);
              }}
            />
          </Modal>,
          document.body
        )}
    </div>
  );
}

function Calendar({ value, openAt, onPick }: { value: string; openAt?: string; onPick: (v: string) => void }) {
  const now = new Date();
  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  const [year, month] = (openAt || today).split('-').map(Number);
  // Näytettävä kuukausi yhtenä lukuna, jotta siirtyminen vuoden yli on pelkkä yhteenlasku.
  const [shown, setShown] = useState(year * 12 + month - 1);
  const y = Math.floor(shown / 12);
  const m = shown % 12;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const blanks = (new Date(y, m, 1).getDay() + 6) % 7; // maanantai = 0

  const nav = (delta: number, text: string, Icon: typeof ChevronLeft) => (
    <button
      type="button"
      aria-label={text}
      title={text}
      onClick={() => setShown(shown + delta)}
      className="inline-flex items-center justify-center h-touch w-touch rounded-lg text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
    >
      <Icon className="w-[18px] h-[18px]" />
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center">
        {nav(-12, t.calendar.prevYear, ChevronsLeft)}
        {nav(-1, t.calendar.prevMonth, ChevronLeft)}
        <span className="flex-1 text-center text-sm font-semibold nums" aria-live="polite">
          {t.calendar.months[m]} {y}
        </span>
        {nav(1, t.calendar.nextMonth, ChevronRight)}
        {nav(12, t.calendar.nextYear, ChevronsRight)}
      </div>
      <div className="grid grid-cols-7 text-center">
        {t.calendar.weekdays.map((d) => (
          <span key={d} className="text-xs text-fg-subtle py-1">
            {d}
          </span>
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = iso(y, m, i + 1);
          return (
            <button
              key={day}
              type="button"
              aria-label={fmtDate(day)}
              aria-pressed={day === value}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
              style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
              className={`min-h-touch rounded-lg text-sm nums transition-colors ${
                day === value
                  ? 'bg-brand text-brand-fg font-semibold'
                  : day === today
                    ? 'text-brand-ink font-semibold hover:bg-surface-2'
                    : 'text-fg hover:bg-surface-2'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      {value && (
        <button type="button" className="btn-secondary w-full" onClick={() => onPick('')}>
          {t.calendar.clear}
        </button>
      )}
    </div>
  );
}
