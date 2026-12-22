import { CountResponse } from '../api';
import { t } from '../i18n';

// Numeroiden ja kaksoisyksikön muotoilu suomeksi.

// Jäsennä käyttäjän syöttämä luku: poista välilyönnit (myös sitovat) tuhaterottimina
// ja hyväksy pilkku desimaalierottimena. Esim. "6 850" -> 6850, "2,5" -> 2.5.
export function parseNum(s: string): number {
  return parseFloat(s.replace(/\s/g, '').replace(',', '.'));
}

export function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined) return '0';
  // Näytä enintään 3 desimaalia, poista turhat nollat, pilkku desimaalierottimena.
  const rounded = Math.round(n * 1000) / 1000;
  return rounded.toLocaleString('fi-FI', { maximumFractionDigits: 3 });
}

// "12 pkt (2,0 kg)" jos pack_size, muuten "12 pkt".
export function fmtQty(
  qty: number,
  unit: string,
  packSize?: number | null,
  packUnit?: string | null
): string {
  const base = `${fmtNum(qty)} ${unit}`;
  if (packSize && packUnit) {
    // Sitova välilyönti: suluissa oleva määrä ei saa katketa kahdelle riville.
    return `${base} (${fmtNum(qty * packSize)}\u00a0${packUnit})`;
  }
  return base;
}

// Arvioitu määrä (päivämenekki, vajaus): yksi desimaali riittää, koska luku on
// keskiarvo. Alle yhden määrissä kaksi merkitsevää numeroa, ettei pieni menekki
// pyöristy nollaan.
export function fmtQtyApprox(
  qty: number,
  unit: string,
  packSize?: number | null,
  packUnit?: string | null
): string {
  const approx = (n: number) =>
    fmtNum(Math.abs(n) >= 1 ? Math.round(n * 10) / 10 : Number(n.toPrecision(2)));
  const base = `${approx(qty)} ${unit}`;
  return packSize && packUnit ? `${base} (${approx(qty * packSize)}\u00a0${packUnit})` : base;
}

// Päivien määrä riittävyysarviossa. Alle kymmenen päivää yhdellä desimaalilla
// ("2,4"), sen yli pyöristettynä — desimaali ei kerro mitään kun päiviä on paljon.
export function fmtDays(days: number): string {
  if (days < 10) return (Math.round(days * 10) / 10).toLocaleString('fi-FI', { maximumFractionDigits: 1 });
  return String(Math.round(days));
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('fi-FI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Pelkkä päivä 'VVVV-KK-PP'. Date lukee sen UTC-keskiyönä, joten se myös muotoillaan
// UTC:nä: muuten UTC:n länsipuolella näkyisi edellinen päivä.
export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('fi-FI', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Etumerkki lokinäkymään.
export function typeSign(type: string, quantity = 0): '+' | '−' | '' {
  if (type === 'lisays' || type === 'palautus') return '+';
  if (type === 'vienti' || type === 'kulutus' || type === 'poisto') return '−';
  // Laskennan korjaus voi olla kumpaan suuntaan tahansa.
  if (type === 'inventointi' && quantity !== 0) return quantity > 0 ? '+' : '−';
  return '';
}

// Laskennan tulos yhtenä rivinä: täsmäsikö luku vai paljonko saldoa korjattiin.
export function countSummary(r: CountResponse, unit: string): string {
  if (r.status === 'partial') return t.count.partial;
  const diff = (r.counted ?? 0) - (r.expected ?? 0);
  if (Math.abs(diff) < 0.0005) return t.count.match;
  if (r.status === 'missing') return t.count.missing(`${fmtNum(-diff)} ${unit}`);
  return t.count.corrected(`${fmtNum(r.expected)} ${unit}`, `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff))}`);
}
