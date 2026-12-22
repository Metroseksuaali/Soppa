import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronRight } from 'lucide-react';
import {
  api,
  lookupBarcode,
  CheckItem,
  CheckKind,
  CheckMissing,
  CheckPlace,
  CountResponse,
  LastCheck,
  StockCheck,
} from '../api';
import { Spinner, ErrorMsg, CountConfirm } from '../components/ui';
import { ItemThumb } from '../components/ItemPhoto';
import { ScanButton, SCAN_IN_FIELD } from '../components/BarcodeScanner';
import { countSummary, fmtDate, fmtDateTime, fmtNum, parseNum } from '../lib/format';
import { t } from '../i18n';

const KINDS: CheckKind[] = ['yo', 'purku'];
const isDone = (p: CheckPlace) => p.items.every((i) => i.counted !== null);
const placeName = (p: CheckPlace) => p.name ?? t.check.noPlace;

// Yötarkastus ja purkuinventaario. Laji ja avattu paikka ovat osoitteessa, joten
// puhelimen paluunappi vie paikasta takaisin paikkalistaan.
export function CheckPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const kind: CheckKind = params.get('kind') === 'purku' ? 'purku' : 'yo';
  const placeId = params.get('place');

  // Muut laskevat samaan aikaan: pidä edistyminen tuoreena.
  const { data: check, isLoading, error } = useQuery({
    queryKey: ['check', kind],
    queryFn: () => api.get<StockCheck | null>(`/checks/current?kind=${kind}`),
    refetchInterval: 10_000,
  });
  const { data: last } = useQuery({
    queryKey: ['check', 'last'],
    queryFn: () => api.get<LastCheck[]>('/checks/last'),
  });
  const start = useMutation({
    mutationFn: () => api.post<StockCheck>('/checks', { kind }),
    onSuccess: (c) => qc.setQueryData(['check', kind], c),
  });

  const place = check?.places.find((p) => String(p.id) === placeId);
  if (check && place) return <PlaceCount key={place.id} check={check} place={place} />;

  const prev = last?.find((l) => l.kind === kind);

  return (
    <div className="space-y-4 md:max-w-2xl">
      <h1 className="text-xl font-bold">{t.check.title}</h1>

      <div className="grid grid-cols-2 gap-1 bg-surface-2 rounded-xl p-1">
        {KINDS.map((k) => (
          <button
            key={k}
            aria-pressed={k === kind}
            onClick={() => {
              start.reset();
              setParams({ kind: k }, { replace: true });
            }}
            className={`py-2 min-h-touch rounded-lg text-sm font-semibold transition-colors ${
              k === kind ? 'bg-brand text-brand-fg' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {t.check.kinds[k]}
          </button>
        ))}
      </div>

      {isLoading && <Spinner />}
      {error && <ErrorMsg error={error} />}

      {check === null && (
        <div className="card p-4 space-y-3">
          <p className="text-sm text-fg-muted">{t.check.intro[kind]}</p>
          <p className="text-xs text-fg-subtle">{t.common.cateringDay}</p>
          {prev && (
            <p className="text-xs text-fg-subtle nums">
              {t.check.last(fmtDateTime(prev.completed_at), prev.completed_by_name)}
            </p>
          )}
          {start.error && <ErrorMsg error={start.error} />}
          <button className="btn-primary w-full" disabled={start.isPending} onClick={() => start.mutate()}>
            {t.check.start}
          </button>
        </div>
      )}

      {check && <Overview check={check} />}
    </div>
  );
}

function Overview({ check }: { check: StockCheck }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const purku = check.kind === 'purku';
  const rows = check.places.flatMap((p) => p.items);
  const counted = rows.filter((i) => i.counted !== null).length;

  const complete = useMutation({
    mutationFn: () => api.post(`/checks/${check.id}/complete`),
    onSuccess: () => {
      qc.invalidateQueries();
      navigate('/');
    },
  });

  return (
    <>
      <div>
        <div className="flex justify-between text-sm nums">
          <span className="font-medium">{t.check.day(fmtDate(check.day))}</span>
          <span className="text-fg-muted">{t.check.progress(counted, rows.length)}</span>
        </div>
        <div className="my-1.5 h-2 rounded-full bg-surface-2 border border-line overflow-hidden" aria-hidden>
          <div className="h-full bg-brand" style={{ width: `${(100 * counted) / (rows.length || 1)}%` }} />
        </div>
        <p className="text-xs text-fg-subtle">{t.common.cateringDay}</p>
      </div>

      {purku && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t.check.stepLocations}</h2>
          {check.locations.length === 0 && <p className="text-sm text-fg-muted">{t.check.allReturned}</p>}
          {check.locations.map((l) => (
            <div key={l.id} className="card">
              <Link to={`/sijainnit/${l.id}`} className="flex items-center gap-3 p-4">
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">{l.name}</span>
                  <span className="block text-xs text-fg-muted">{t.locations.itemsOut(l.items_out)}</span>
                </span>
                <ChevronRight className="w-5 h-5 text-fg-subtle" />
              </Link>
              <Assign checkId={check.id} kind={check.kind} area={`location:${l.id}`} value={l.assigned?.id} name={l.name} />
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        {purku && <h2 className="font-semibold">{t.check.stepCount}</h2>}
        {rows.length === 0 && <p className="text-sm text-fg-muted">{t.check.empty}</p>}
        {check.places.map((p) => (
          <div key={p.id} className="card">
            <Link to={`/tarkastus?kind=${check.kind}&place=${p.id}`} className="flex items-center gap-3 p-4">
              <span className="flex-1 min-w-0">
                <span className="block font-medium truncate">{placeName(p)}</span>
                <span className="block text-xs text-fg-muted nums">
                  {t.check.progress(p.items.filter((i) => i.counted !== null).length, p.items.length)}
                </span>
              </span>
              {isDone(p) && <Check className="w-5 h-5 text-emerald-700 dark:text-emerald-300" aria-hidden />}
              <ChevronRight className="w-5 h-5 text-fg-subtle" />
            </Link>
            {purku && (
              <Assign checkId={check.id} kind={check.kind} area={`place:${p.id}`} value={p.assigned?.id} name={placeName(p)} />
            )}
          </div>
        ))}
        {check.places.some((p) => p.id === 0) && (
          <p className="text-xs text-fg-subtle">
            {t.check.noPlaceHint}{' '}
            <Link to="/sailytyspaikat" className="text-brand-ink font-medium">
              {t.places.title}
            </Link>
          </p>
        )}
      </section>

      {purku && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t.check.stepMissing}</h2>
          {check.missing.length === 0 ? (
            <p className="text-sm text-fg-muted">{t.check.noMissing}</p>
          ) : (
            <>
              <p className="text-xs text-fg-muted">{t.check.missingHint}</p>
              <ul className="card divide-y divide-line">
                {check.missing.map((m) => (
                  // Määrä avaimessa: kun osa on merkitty, kenttä saa uuden oletuksen.
                  <MissingRow key={`${m.item_id}-${m.location_id}-${m.qty}`} checkId={check.id} row={m} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {complete.error && <ErrorMsg error={complete.error} />}
      <button
        className="btn-primary w-full"
        disabled={complete.isPending}
        onClick={() => {
          const extra = check.missing.length ? ` ${t.check.missingLeft(check.missing.length)}` : '';
          if (confirm(t.check.completeConfirm(rows.length - counted) + extra)) complete.mutate();
        }}
      >
        {t.check.complete}
      </button>
    </>
  );
}

function Assign({
  checkId,
  kind,
  area,
  value,
  name,
}: {
  checkId: number;
  kind: CheckKind;
  area: string;
  value?: number;
  name: string;
}) {
  const qc = useQueryClient();
  const { data: people } = useQuery({
    queryKey: ['people'],
    queryFn: () => api.get<{ id: number; display_name: string }[]>('/checks/people'),
  });
  const mut = useMutation({
    mutationFn: (user_id: number | null) => api.put(`/checks/${checkId}/assignment`, { area, user_id }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['check', kind] }),
  });
  return (
    <div className="px-4 pb-3">
      <select
        className="input"
        aria-label={`${t.check.assign}: ${name}`}
        value={value ?? ''}
        disabled={mut.isPending}
        onChange={(e) => mut.mutate(e.target.value ? parseInt(e.target.value, 10) : null)}
      >
        <option value="">{t.check.unassigned}</option>
        {people?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.display_name}
          </option>
        ))}
      </select>
      {mut.error && <ErrorMsg error={mut.error} />}
    </div>
  );
}

function MissingRow({ checkId, row }: { checkId: number; row: CheckMissing }) {
  const qc = useQueryClient();
  const [qty, setQty] = useState(fmtNum(row.qty));
  const mut = useMutation({
    mutationFn: (reason: 'kadonnut' | 'rikkoontunut') => {
      const body = { item_id: row.item_id, quantity: parseNum(qty), reason };
      return row.location_id === null
        ? api.post(`/checks/${checkId}/missing`, body)
        : api.post('/movements/remove', { ...body, location_id: row.location_id });
    },
    onSettled: () => qc.invalidateQueries(),
  });
  const valid = parseNum(qty) > 0 && parseNum(qty) <= row.qty + 0.0005;
  return (
    <li className="p-4 space-y-2">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-medium truncate">{row.name}</div>
          <div className="text-xs text-fg-muted">
            {row.location_name ? t.check.missingAt(row.location_name) : t.check.missingStorage}
          </div>
        </div>
        <input
          className="input w-20 text-right nums"
          inputMode="decimal"
          aria-label={t.check.quantity(row.name)}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
        <span className="text-sm text-fg-muted">{row.unit}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(['kadonnut', 'rikkoontunut'] as const).map((r) => (
          <button
            key={r}
            className="btn-secondary"
            disabled={!valid || mut.isPending}
            onClick={() => {
              if (confirm(t.check.missingConfirm(`${qty} ${row.unit}`, row.name, t.removeReasons[r]))) mut.mutate(r);
            }}
          >
            {t.removeReasons[r]}
          </button>
        ))}
      </div>
      {mut.error && <ErrorMsg error={mut.error} />}
    </li>
  );
}

// Yhden paikan laskenta. Rivi ei näytä saldoa ennen kuin luku on tallennettu.
function PlaceCount({ check, place }: { check: StockCheck; place: CheckPlace }) {
  const [q, setQ] = useState('');
  const [scanned, setScanned] = useState<{ id: number; name: string } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  async function onScan(code: string) {
    setScanError(null);
    setScanned(null);
    try {
      const item = await lookupBarcode(code);
      if (item && place.items.some((i) => i.item_id === item.id)) setScanned(item);
      else setScanError(item ? t.log.noMatches : t.barcode.notFound(code));
    } catch {
      setScanError(t.barcode.lookupFailed);
    }
  }

  const visible = (i: CheckItem) =>
    scanned ? i.item_id === scanned.id : i.name.toLowerCase().includes(q.toLowerCase());

  return (
    <div className="space-y-4 md:max-w-2xl">
      <Link
        to={`/tarkastus?kind=${check.kind}`}
        className="inline-flex items-center gap-1 min-h-touch text-brand-ink text-sm font-medium"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.check.kinds[check.kind]}
      </Link>
      <div>
        <h1 className="text-xl font-bold">{placeName(place)}</h1>
        <p className="text-sm text-fg-muted nums">
          {t.check.progress(place.items.filter((i) => i.counted !== null).length, place.items.length)}
        </p>
      </div>

      <div className="relative">
        <input
          className="input pr-11"
          placeholder={t.inventory.search}
          aria-label={t.inventory.search}
          value={scanned?.name ?? q}
          onChange={(e) => {
            setScanned(null);
            setQ(e.target.value);
          }}
        />
        <ScanButton onDetect={onScan} className={SCAN_IN_FIELD} />
      </div>
      {scanned && (
        <button className="btn-secondary" onClick={() => setScanned(null)}>
          {t.check.showAll}
        </button>
      )}
      {scanError && (
        <div className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm">{scanError}</div>
      )}

      {/* Suodatus piilottaa rivit eikä poista niitä, jottei syötetty luku katoa haussa. */}
      <ul className="card divide-y divide-line">
        {place.items.map((i) => (
          <CountRow key={i.item_id} check={check} placeId={place.id} item={i} hidden={!visible(i)} />
        ))}
      </ul>
      {!place.items.some(visible) && <p className="text-sm text-fg-subtle">{t.log.noMatches}</p>}
    </div>
  );
}

function CountRow({
  check,
  placeId,
  item,
  hidden,
}: {
  check: StockCheck;
  placeId: number;
  item: CheckItem;
  hidden: boolean;
}) {
  const qc = useQueryClient();
  const [value, setValue] = useState('');
  const [result, setResult] = useState<CountResponse | null>(null);

  const mut = useMutation({
    mutationFn: (confirm: boolean) =>
      api.post<CountResponse>(`/checks/${check.id}/count`, {
        item_id: item.item_id,
        place_id: placeId === 0 ? null : placeId,
        counted: parseNum(value),
        confirm,
      }),
    onSuccess: (r) => {
      setResult(r);
      if (r.status !== 'confirm') {
        setValue('');
        qc.invalidateQueries();
      }
    },
    onError: () => {
      setResult(null);
      qc.invalidateQueries({ queryKey: ['check', check.kind] });
    },
  });

  const done = item.counted !== null;
  return (
    <li className={hidden ? 'hidden' : 'p-3'}>
      <form
        className="flex items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (parseNum(value) >= 0 && !mut.isPending) mut.mutate(false);
        }}
      >
        <ItemThumb item={{ ...item, id: item.item_id }} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="font-medium text-sm truncate">{item.name}</div>
          <div className="text-xs text-fg-muted nums">
            {done && (
              <span className="text-emerald-700 dark:text-emerald-300">
                {t.item.counted(`${fmtNum(item.counted)} ${item.unit}`)} · {item.counted_by_name}
              </span>
            )}
            {!done && item.place_count > 1 && t.check.otherPlaces(item.place_count - 1)}
          </div>
        </div>
        <input
          className="input w-20 text-right nums"
          inputMode="decimal"
          aria-label={t.check.quantity(item.name)}
          placeholder={item.unit}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          className={done && value === '' ? 'btn-secondary px-3' : 'btn-primary px-3'}
          aria-label={`${t.common.save}: ${item.name}`}
          disabled={!(parseNum(value) >= 0) || mut.isPending}
        >
          <Check className="w-5 h-5" />
        </button>
      </form>
      {result && result.status !== 'confirm' && (
        <p className="mt-1 text-xs text-fg-muted nums" role="status">
          {countSummary(result, item.unit)}
        </p>
      )}
      {mut.error && <ErrorMsg error={mut.error} />}
      {result?.status === 'confirm' && (
        <CountConfirm
          item={item.name}
          unit={item.unit}
          expected={result.expected!}
          counted={result.counted!}
          pending={mut.isPending}
          onConfirm={() => mut.mutate(true)}
          onCancel={() => setResult(null)}
        />
      )}
    </li>
  );
}
