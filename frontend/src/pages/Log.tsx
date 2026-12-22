import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, Download, Utensils, ClipboardList, Trash2 } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, lookupBarcode, CountResponse, EventRow, Item, Location, RemoveReason, StoragePlace } from '../api';
import { Spinner, ErrorMsg, CountConfirm, movementStyle } from '../components/ui';
import { ItemThumb } from '../components/ItemPhoto';
import { ScanButton, SCAN_IN_FIELD } from '../components/BarcodeScanner';
import { countSummary, fmtQty, fmtNum, parseNum } from '../lib/format';
import { t } from '../i18n';

type Action = 'lisays' | 'vienti' | 'palautus' | 'kulutus' | 'inventointi' | 'poisto';

// Ikoni on osa kirjaustyypin tunnistetta värin rinnalla: nuolen suunta kertoo
// mihin tavara liikkuu, mikä erottaa Vien ja Palautuksen toisistaan nopeammin
// kuin pelkkä teksti.
const ACTIONS: {
  key: Action;
  label: string;
  icon: typeof Plus;
  needsLoc: boolean;
  returnableOnly: boolean;
}[] = [
  { key: 'lisays', label: t.log.actions.lisays, icon: Plus, needsLoc: false, returnableOnly: false },
  { key: 'vienti', label: t.log.actions.vienti, icon: Upload, needsLoc: true, returnableOnly: true },
  { key: 'palautus', label: t.log.actions.palautus, icon: Download, needsLoc: true, returnableOnly: true },
  { key: 'kulutus', label: t.log.actions.kulutus, icon: Utensils, needsLoc: false, returnableOnly: false },
  { key: 'inventointi', label: t.log.actions.inventointi, icon: ClipboardList, needsLoc: false, returnableOnly: false },
  { key: 'poisto', label: t.log.actions.poisto, icon: Trash2, needsLoc: false, returnableOnly: false },
];

const REASONS: RemoveReason[] = ['lootti', 'rikkoontunut', 'kadonnut', 'pilaantunut'];

const LAST_LOC_KEY = 'catering_last_location';

export function LogPage() {
  const [params] = useSearchParams();
  const qc = useQueryClient();

  const [itemId, setItemId] = useState<number | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [quantity, setQuantity] = useState('');
  const [counted, setCounted] = useState('');
  const [locationId, setLocationId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  // Ei oletusta: unohtunut valinta ei saa kirjautua ostoksi.
  const [sponsored, setSponsored] = useState<boolean | null>(null);
  const [reason, setReason] = useState<RemoveReason | null>(null);
  const [toConfirm, setToConfirm] = useState<CountResponse | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [scanMsg, setScanMsg] = useState<{ text: string; hint?: string } | null>(null);

  const { data: items, isLoading: itemsLoading } = useQuery({
    queryKey: ['items', 'all-active'],
    queryFn: () => api.get<Item[]>('/items?archived=false'),
  });
  const { data: locations } = useQuery({
    queryKey: ['locations', 'active'],
    queryFn: () => api.get<Location[]>('/locations?active=true'),
  });

  const { data: places } = useQuery({
    queryKey: ['places'],
    queryFn: () => api.get<StoragePlace[]>('/places'),
  });
  const { data: activeEvent } = useQuery({
    queryKey: ['events', 'active'],
    queryFn: () => api.get<EventRow | null>('/events/active'),
  });

  const selectedItem = useMemo(() => items?.find((i) => i.id === itemId) ?? null, [items, itemId]);

  // Alusta query-parametreista.
  useEffect(() => {
    const a = params.get('action') as Action | null;
    if (a && ACTIONS.some((x) => x.key === a)) chooseAction(a);
    const it = params.get('item');
    if (it) setItemId(parseInt(it, 10));
  }, [params]);

  // Viimeksi käytetty sijainti esitäyttyy vain vientiin ja palautukseen. Käytössä ja
  // poistossa se alkaa tyhjänä, ettei kirjaus osu edellisen viennin sijaintiin.
  function chooseAction(a: Action) {
    setAction(a);
    const saved = a === 'vienti' || a === 'palautus' ? localStorage.getItem(LAST_LOC_KEY) : null;
    setLocationId(saved ? parseInt(saved, 10) : null);
    setDone(null);
    mutation.reset();
  }

  const actionCfg = ACTIONS.find((a) => a.key === action) ?? null;

  // Kuluvaa tuotetta ei voi viedä eikä palauttaa. Ennen tämä yhdistelmä vaihtoi
  // toiminnon lisäykseksi vaiti — nyt se estää tallennuksen ja kerrotaan syy,
  // ettei käyttäjä kirjaa muuta kuin luuli kirjaavansa.
  const actionBlocked = !!selectedItem && !!actionCfg?.returnableOnly && !selectedItem.returnable;
  const sijainnit = (locations ?? []).filter((l) => l.kind === 'sijainti');

  const showLocation =
    !!actionCfg && (actionCfg.needsLoc || action === 'kulutus' || (action === 'poisto' && !!selectedItem?.returnable));
  // Piilotettu kenttä ei saa vaikuttaa: sijainti on voitu valita edelliselle tuotteelle.
  const usedLocation = showLocation ? locationId : null;

  // Varasto vähenee kaikissa näissä; sijainnista poistettaessa varasto ei muutu.
  const takesStock =
    action === 'vienti' || action === 'kulutus' || (action === 'poisto' && usedLocation === null);
  const after = selectedItem && takesStock ? selectedItem.stock - (parseNum(quantity) || 0) : 0;
  const goesNegative = takesStock && parseNum(quantity) > 0 && after < 0;

  const mutation = useMutation({
    mutationFn: async (confirmCount: boolean): Promise<unknown> => {
      if (!itemId) throw new Error(t.log.chooseItemError);
      const base = { item_id: itemId, note: note || null };
      const out = { ...base, quantity: parseNum(quantity), location_id: usedLocation };
      // Varoitus on ollut näkyvissä vain jos goesNegative; muuten palvelin torjuu.
      const allow_negative = goesNegative;
      switch (action) {
        case 'lisays':
          return api.post('/movements/add', { ...base, quantity: out.quantity, sponsored });
        case 'vienti':
          return api.post('/movements/deploy', { ...out, allow_negative });
        case 'palautus':
          return api.post('/movements/return', out);
        case 'kulutus':
          return api.post('/movements/consume', { ...out, allow_negative });
        case 'poisto':
          return api.post('/movements/remove', { ...out, reason, allow_negative });
        case 'inventointi':
          return api.post('/movements/inventory', { ...base, counted: parseNum(counted), confirm: confirmCount });
      }
    },
    onSuccess: (res) => {
      if (action === 'inventointi') {
        const c = res as CountResponse;
        if (c.status === 'confirm') {
          setToConfirm(c);
          return;
        }
      }
      setToConfirm(null);
      if (actionCfg?.needsLoc && locationId) localStorage.setItem(LAST_LOC_KEY, String(locationId));
      const name = selectedItem?.name ?? '';
      const label = t.movementTypes[action!];
      const what =
        action === 'inventointi'
          ? `${name}. ${countSummary(res as CountResponse, selectedItem?.unit ?? '')}`
          : `${name}, ${fmtNum(parseNum(quantity))} ${selectedItem?.unit ?? ''}`;
      setDone(t.log.done(label, what));
      // Toiminto jää valituksi (samaa kirjataan usein monta peräkkäin), tuote ei.
      setItemId(null);
      setQuantity('');
      setCounted('');
      setNote('');
      setSponsored(null);
      setReason(null);
      if (!actionCfg?.needsLoc) setLocationId(null);
      qc.invalidateQueries();
    },
    // Saldo on voinut muuttua toisen kirjauksen takia: hae se, niin varoitus tulee näkyviin.
    onError: () => {
      setToConfirm(null);
      qc.invalidateQueries({ queryKey: ['items'] });
    },
  });

  // Vienti/palautus koskee vain palautuvia tuotteita → suodata tuotelista niihin.
  const filteredItems = (items ?? []).filter(
    (i) =>
      i.name.toLowerCase().includes(search.toLowerCase()) &&
      (!actionCfg?.returnableOnly || i.returnable)
  );

  // Viivakoodi vain valitsee tuotteen — määrä ja toiminto kysytään kuten ennenkin.
  async function onScan(code: string) {
    setScanMsg(null);
    try {
      const found = await lookupBarcode(code);
      if (!found) {
        setScanMsg({ text: t.barcode.notFound(code), hint: t.barcode.notFoundHint });
        return;
      }
      // Kirjata voi vain aktiivisia tuotteita; arkistoitu ei ole valintalistalla.
      if (!(items ?? []).some((i) => i.id === found.id)) {
        setScanMsg({ text: t.barcode.archivedItem(found.name) });
        return;
      }
      setItemId(found.id);
      setSearch('');
    } catch {
      setScanMsg({ text: t.barcode.lookupFailed });
    }
  }

  const canSubmit =
    !!itemId &&
    !actionBlocked &&
    !!actionCfg &&
    (action === 'inventointi' ? parseNum(counted) >= 0 : parseNum(quantity) > 0) &&
    (!actionCfg.needsLoc || !!locationId) &&
    (action !== 'lisays' || sponsored !== null) &&
    (action !== 'poisto' || reason !== null);

  // Laskija ei saa nähdä saldoa ennen kuin luku on syötetty.
  const blind = action === 'inventointi';
  const itemPlaces = (places ?? []).filter((p) => itemId !== null && p.item_ids.includes(itemId));

  if (itemsLoading) return <Spinner />;

  return (
    <div className="space-y-4 md:max-w-xl">
      <div>
        <div className="section-title">{t.log.title}</div>
        <h1 className={`text-xl font-bold leading-tight ${action ? movementStyle[action].ink : ''}`}>
          {actionCfg?.label ?? t.log.chooseAction}
        </h1>
      </div>

      {done && (
        <div className="rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2 text-sm flex justify-between items-center">
          <span>{done}</span>
          <button onClick={() => setDone(null)} aria-label={t.common.close} className="font-bold h-touch w-touch shrink-0">
            ×
          </button>
        </div>
      )}

      {/* 1. Toiminto. Mitään ei ole valmiiksi valittuna: se on valittava sen mukaan mitä tehdään. */}
      <div className="card p-4">
        <label className="label">{t.log.step1Action}</label>
        <div className="grid grid-cols-3 gap-2">
          {ACTIONS.map((a) => {
            const st = movementStyle[a.key];
            const Icon = a.icon;
            const noEvent = a.key === 'kulutus' && activeEvent === null;
            const disabled = noEvent || (!!selectedItem && a.returnableOnly && !selectedItem.returnable);
            return (
              <button
                key={a.key}
                aria-pressed={action === a.key}
                onClick={() => chooseAction(a.key)}
                disabled={disabled}
                title={noEvent ? t.log.consumeNeedsEvent : disabled ? t.log.returnableOnlyShort : undefined}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-2.5 min-h-touch rounded-lg text-sm font-semibold border-2 transition-colors ${
                  action === a.key
                    ? `${st.bg} ${st.ink} border-current`
                    : disabled
                      ? 'bg-surface text-fg-subtle border-line opacity-50 cursor-not-allowed'
                      : 'bg-surface text-fg-muted border-line hover:text-fg'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {a.label}
              </button>
            );
          })}
        </div>
        {activeEvent === null && <p className="mt-2 text-xs text-fg-muted">{t.log.consumeNeedsEvent}</p>}
        {actionBlocked && selectedItem && action && (
          <div className="mt-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm">
            {t.log.returnableOnlyBlocked(t.log.actions[action], selectedItem.name)}
          </div>
        )}
      </div>

      {/* 2. Tuote */}
      <div className="card p-4">
        <label className="label">{t.log.step2Item}</label>
        {selectedItem ? (
          <div className="flex items-center gap-3">
            <ItemThumb item={selectedItem} />
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{selectedItem.name}</div>
              <div className="text-sm text-fg-muted nums">
                {!blind && (
                  <>
                    {t.log.balance(fmtQty(selectedItem.stock, selectedItem.unit, selectedItem.pack_size, selectedItem.pack_unit))}
                    {' · '}
                  </>
                )}
                {selectedItem.returnable ? t.common.returnable : t.common.consumable}
              </div>
            </div>
            <button
              className="text-brand-ink text-sm font-medium min-h-touch px-2"
              onClick={() => {
                setItemId(null);
                setScanMsg(null);
              }}
            >
              {t.log.change}
            </button>
          </div>
        ) : (
          <div>
            {/* Kerro miksi lista on lyhyempi kuin inventaariossa. */}
            {actionCfg?.returnableOnly && (
              <div className="text-xs text-fg-subtle mb-2">{t.log.onlyReturnableShown}</div>
            )}
            <div className="relative mb-2">
              <input
                className="input pr-11"
                placeholder={t.inventory.search}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <ScanButton onDetect={onScan} className={SCAN_IN_FIELD} />
            </div>

            {scanMsg && (
              <div className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm mb-2">
                {scanMsg.text}
                {scanMsg.hint && <span className="block text-xs mt-1">{scanMsg.hint}</span>}
              </div>
            )}
            <div className="max-h-56 overflow-y-auto divide-y divide-line">
              {filteredItems.map((i) => (
                <button
                  key={i.id}
                  onClick={() => {
                    setItemId(i.id);
                    setSearch('');
                  }}
                  className="w-full text-left py-2.5 flex items-center gap-3"
                >
                  <ItemThumb item={i} size="sm" />
                  <span className="font-medium flex-1 min-w-0 truncate">{i.name}</span>
                  {!blind && (
                    <span className={`text-sm nums ${i.stock < 0 ? 'text-red-600 dark:text-red-400' : 'text-fg-muted'}`}>
                      {fmtNum(i.stock)} {i.unit}
                    </span>
                  )}
                </button>
              ))}
              {filteredItems.length === 0 && (
                <div className="text-fg-subtle text-sm py-3">
                  {actionCfg?.returnableOnly && search === '' ? t.log.noReturnable : t.log.noMatches}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Määrä / laskettu — vaatii tuotteen (yksikkö ja nykysaldo). */}
      {selectedItem && actionCfg && action && !actionBlocked && (
        <div className="card p-4 space-y-3">
            {action === 'inventointi' ? (
              <div>
                <label className="label">{t.log.step3Counted(selectedItem.unit)}</label>
                <input
                  className="input text-lg"
                  inputMode="decimal"
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                />
                <p className="text-xs text-fg-subtle mt-1">
                  {itemPlaces.length > 1 && `${t.log.countAllPlaces(itemPlaces.map((p) => p.name).join(', '))} `}
                  {t.log.countBlind}
                </p>
              </div>
            ) : (
              <div>
                <label className="label">{t.log.step3Quantity(selectedItem.unit)}</label>
                <input
                  className="input text-lg"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="0"
                />
                {goesNegative && (
                  <p className="mt-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 px-3 py-2 text-sm">
                    {t.log.negativeWarning(`${fmtNum(after)} ${selectedItem.unit}`)}
                  </p>
                )}
              </div>
            )}

            {action === 'poisto' && (
              <Choice
                label={t.log.reason}
                options={REASONS.map((r) => [r, t.removeReasons[r]])}
                value={reason}
                onChange={setReason}
              />
            )}

            {showLocation && (
              <div>
                <label className="label">
                  {action === 'poisto' ? t.log.removeFrom : t.log.location}
                  {action === 'kulutus' ? t.log.locationOptional : ''}
                </label>
                <select
                  className="input"
                  value={locationId ?? ''}
                  onChange={(e) => setLocationId(e.target.value ? parseInt(e.target.value, 10) : null)}
                >
                  <option value="">
                    {action === 'poisto'
                      ? t.log.fromStorage
                      : action === 'kulutus'
                        ? t.log.noLocationOption
                        : t.log.chooseLocation}
                  </option>
                  {sijainnit.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {action === 'lisays' && (
              <Choice
                label={t.log.origin}
                options={[
                  [false, t.log.bought],
                  [true, t.log.fromSponsor],
                ]}
                value={sponsored}
                onChange={setSponsored}
              />
            )}

            <div>
              <label className="label">{t.itemForm.noteLabel}</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            {mutation.error && <ErrorMsg error={mutation.error} />}

            <button className="btn-primary w-full" disabled={!canSubmit || mutation.isPending} onClick={() => mutation.mutate(false)}>
              {mutation.isPending ? t.common.saving : t.log.confirm(actionCfg.label)}
            </button>
        </div>
      )}

      {toConfirm && selectedItem && (
        <CountConfirm
          item={selectedItem.name}
          unit={selectedItem.unit}
          expected={toConfirm.expected!}
          counted={toConfirm.counted!}
          pending={mutation.isPending}
          onConfirm={() => mutation.mutate(true)}
          onCancel={() => setToConfirm(null)}
        />
      )}
    </div>
  );
}

// Pakollinen valinta ilman oletusta.
function Choice<T extends string | boolean>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`min-h-touch rounded-lg px-3 text-sm font-medium border transition-colors ${
              value === v ? 'bg-brand text-brand-fg border-brand' : 'bg-surface text-fg-muted border-line-strong hover:text-fg'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
