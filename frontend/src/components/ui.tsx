import { ReactNode } from 'react';
import { X } from 'lucide-react';
import { fmtNum } from '../lib/format';
import { t } from '../i18n';

export function Spinner() {
  return (
    <div className="flex justify-center py-10">
      <div className="h-8 w-8 rounded-full border-2 border-line-strong border-t-accent animate-spin" />
    </div>
  );
}

export function ErrorMsg({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : t.app.unknownError;
  return <div className="rounded-control bg-danger-soft text-danger px-4 py-3 text-sm">{msg}</div>;
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative z-10 w-full sm:max-w-md bg-surface rounded-t-2xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label={t.photo.close} className="-mr-2 p-2 text-ink-3 hover:text-ink">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Kategoria on tieto, ei tila: hiljaista tekstiä. Väri on varattu tilamerkeille (.chip).
export function CategoryLabel({ category }: { category: string }) {
  return <span className="text-xs text-ink-3">{t.categoriesShort[category]}</span>;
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
    <span className={`block text-right whitespace-nowrap ${className}`}>
      <span className="block">
        {fmtNum(qty)} {unit}
      </span>
      {!!packSize && packUnit && qty !== 0 && (
        <span className="block text-xs font-normal text-ink-3">
          {fmtNum(qty * packSize)} {packUnit}
        </span>
      )}
    </span>
  );
}
