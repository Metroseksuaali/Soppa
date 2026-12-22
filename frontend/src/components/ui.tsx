import { KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fmtNum } from '../lib/format';
import { t } from '../i18n';

export function Spinner() {
  return (
    <div className="flex justify-center py-10">
      <div className="h-7 w-7 rounded-full border-[3px] border-line border-t-brand animate-spin" />
    </div>
  );
}

export function ErrorMsg({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : t.app.unknownError;
  return (
    <div className="rounded-lg bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-300 px-3 py-2 text-sm">
      {msg}
    </div>
  );
}

type ModalProps = { onClose: () => void; title: string; children: ReactNode };

export function Modal({ open, ...props }: ModalProps & { open: boolean }) {
  return open ? <OpenModal {...props} /> : null;
}

// Oma komponentti, jotta avaaja luetaan ennen kuin sisällön autoFocus ehtii siirtää kohdistuksen.
function OpenModal({ onClose, title, children }: ModalProps) {
  const [opener] = useState(() => document.activeElement);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [opener]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab' || !panel.current) return;
    // Sarkain kiertää ikkunan sisällä eikä karkaa sen taakse.
    const stops = panel.current.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="relative z-10 w-full sm:max-w-md outline-none bg-surface border-t sm:border border-line rounded-t-2xl sm:rounded-xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-bold text-fg">{title}</h2>
          <button
            onClick={onClose}
            aria-label={t.common.close}
            className="-mr-1 inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-lg text-fg-subtle hover:bg-surface-2 hover:text-fg transition-colors"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const CONFIRM_SECONDS = 5;

// Laskettu määrä poikkeaa paljon saldosta. Tallennus aukeaa vasta viiveen jälkeen, jotta
// luku ehditään oikeasti tarkistaa eikä varoitusta kuitata ohi. Renderöi vain kun tarvitaan:
// laskuri alkaa komponentin luonnista.
export function CountConfirm({
  item,
  unit,
  expected,
  counted,
  pending,
  onConfirm,
  onCancel,
}: {
  item: string;
  unit: string;
  expected: number;
  counted: number;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [left, setLeft] = useState(CONFIRM_SECONDS);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const diff = counted - expected;

  return (
    <Modal open onClose={onCancel} title={t.count.confirmTitle}>
      <p className="text-sm text-fg-muted">{t.count.confirmBody(item)}</p>
      <dl className="my-3 grid grid-cols-3 gap-2 text-center">
        {[
          [t.count.counted, fmtNum(counted)],
          [t.count.expected, fmtNum(expected)],
          [t.count.diff, `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff))}`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-surface-2 py-2">
            <dt className="text-xs text-fg-muted">{label}</dt>
            <dd className="font-bold nums">
              {value} {unit}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2">
        <button className="btn-secondary flex-1" onClick={onCancel}>
          {t.count.recount}
        </button>
        <button className="btn-primary flex-1 nums" disabled={left > 0 || pending} onClick={onConfirm}>
          {left > 0 ? t.count.saveIn(left) : t.common.save}
        </button>
      </div>
    </Modal>
  );
}

// Kirjaustyypin väri — yksi lähde, jotta sama kirjaustyyppi on samanvärinen
// joka näkymässä. Väri kertoo mitä kirjaus tekee saldolle; ks. DESIGN.md
// "Värin merkitys". Käyttäjä nyt: Kirjaa-sivun toimintovalitsin ja otsikko.
export const movementStyle: Record<string, { bg: string; ink: string }> = {
  lisays: { bg: 'bg-emerald-500/10', ink: 'text-emerald-700 dark:text-emerald-300' },
  vienti: { bg: 'bg-sky-500/10', ink: 'text-sky-700 dark:text-sky-300' },
  palautus: { bg: 'bg-indigo-500/10', ink: 'text-indigo-700 dark:text-indigo-300' },
  kulutus: { bg: 'bg-rose-500/10', ink: 'text-rose-700 dark:text-rose-300' },
  inventointi: { bg: 'bg-amber-500/10', ink: 'text-amber-700 dark:text-amber-300' },
  poisto: { bg: 'bg-red-500/10', ink: 'text-red-700 dark:text-red-300' },
};

export function CategoryChip({ category }: { category: string }) {
  const styles: Record<string, string> = {
    ruoka: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    tavara: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    kaluste: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  };
  return (
    <span className={`chip ${styles[category] ?? 'bg-surface-2 text-fg-muted'}`}>
      {t.categoriesShort[category]}
    </span>
  );
}

// Määrä kahdella rivillä: laskentayksikkö ja sen alla pakkausyksikkö ("12 pkt" / "6 kg").
export function QtyStack({
  qty,
  unit,
  packSize,
  packUnit,
  className = '',
}: {
  qty: number;
  unit: string;
  packSize?: number | null;
  packUnit?: string | null;
  className?: string;
}) {
  return (
    <span className={`block text-right nums whitespace-nowrap ${className}`}>
      <span className="block">
        {fmtNum(qty)} {unit}
      </span>
      {!!packSize && packUnit && qty !== 0 && (
        <span className="block text-xs font-normal text-fg-muted">
          {fmtNum(qty * packSize)} {packUnit}
        </span>
      )}
    </span>
  );
}
