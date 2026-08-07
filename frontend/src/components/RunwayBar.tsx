import { RunwayVerdict } from '../api';
import { t } from '../i18n';

// Riittävyyspalkki: montako päivää varastosaldo kestää verrattuna siihen, montako
// päivää tapahtumaa on vielä jäljellä.
//
// Skaala on tarkoituksella sama kaikilla riveillä (0 … jäljellä × 2), jolloin
// tapahtuman loppumerkki osuu aina puoliväliin. Näin "palkki ei yllä merkkiin"
// on opittavissa yhdellä katseella ja rivit ovat keskenään vertailukelpoisia.
//
// Piirretään diveillä eikä SVG:llä: yksiakselinen palkki ei hyödy vektorista, ja
// näin merkkiviiva pysyy terävänä 1 px:nä eivätkä mitat veny skaalauksessa.
// Tumman teeman ylikirjoitukset osuvat suoraan bg-luokkiin (index.css).

const VERDICT_BAR: Record<RunwayVerdict, string> = {
  ei_riita: 'bg-red-500',
  tiukalla: 'bg-amber-500',
  riittaa: 'bg-emerald-500',
  ei_verdiktia: 'bg-slate-400',
};

interface RunwayBarProps {
  /** Riittoisuus päivinä keskimenekillä. */
  runwayAvg: number | null;
  /** Lyhin riittoisuus (kovin havaittu päivämenekki). */
  runwayMin: number | null;
  /** Pisin riittoisuus; null = rajaton. */
  runwayMax: number | null;
  remainingDays: number;
  verdict: RunwayVerdict;
  /** Vaihteluvälivyöhyke piirretään vain kun pohjana on useampi päivä. */
  showBand?: boolean;
  ariaLabel: string;
  compact?: boolean;
}

export function RunwayBar({
  runwayAvg,
  runwayMin,
  runwayMax,
  remainingDays,
  verdict,
  showBand = true,
  ariaLabel,
  compact = false,
}: RunwayBarProps) {
  // Ilman jäljellä olevia päiviä ei ole mitään mihin verrata.
  if (remainingDays <= 0) return null;

  const domain = remainingDays * 2;
  // null = rajaton riittoisuus (jonain päivänä menekki oli 0) -> palkin loppuun asti.
  const pct = (v: number | null) => (v === null ? 100 : Math.min(Math.max(v, 0) / domain, 1) * 100);

  const avgPct = pct(runwayAvg);
  const bandFrom = pct(runwayMin);
  const bandTo = pct(runwayMax);
  const clipped = runwayAvg === null || runwayAvg > domain;
  const color = VERDICT_BAR[verdict];

  return (
    <div className={compact ? 'mt-1' : 'mt-2'}>
      <div className="relative">
        <div
          className={`relative rounded-full bg-slate-200 overflow-hidden ${compact ? 'h-2' : 'h-3'}`}
          role="img"
          aria-label={ariaLabel}
        >
          {showBand && bandTo > bandFrom && (
            <div
              className={`absolute inset-y-0 opacity-40 ${color}`}
              style={{ left: `${bandFrom}%`, width: `${bandTo - bandFrom}%` }}
            />
          )}
          <div
            className={`absolute inset-y-0 left-0 ${color} ${clipped ? 'rounded-l-full' : 'rounded-full'}`}
            style={{ width: `${avgPct}%` }}
          />
        </div>

        {/* Tapahtuman loppu. Skaalasta johtuen aina puolivälissä. */}
        <div
          className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-slate-500"
          aria-hidden="true"
        />
      </div>

      {!compact && (
        <div className="relative h-4 mt-0.5">
          <span className="absolute left-1/2 -translate-x-1/2 text-[10px] text-slate-400 whitespace-nowrap">
            {t.runway.barEnd}
          </span>
        </div>
      )}
    </div>
  );
}
