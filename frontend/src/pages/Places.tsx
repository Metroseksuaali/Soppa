import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Trash2 } from 'lucide-react';
import { api, Item, StoragePlace } from '../api';
import { useAuth } from '../auth';
import { Spinner, ErrorMsg } from '../components/ui';
import { t } from '../i18n';

export function PlacesPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['places'],
    queryFn: () => api.get<StoragePlace[]>('/places'),
  });
  const { data: items } = useQuery({
    queryKey: ['items', 'all-active'],
    queryFn: () => api.get<Item[]>('/items?archived=false'),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['places'] });
    qc.invalidateQueries({ queryKey: ['check'] });
  };
  const create = useMutation({
    mutationFn: () => api.post<StoragePlace>('/places', { name: name.trim() }),
    onSuccess: (p) => {
      setName('');
      setQ('');
      setOpen(p.id);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/places/${id}`),
    onSuccess: refresh,
  });
  const toggle = useMutation({
    mutationFn: (v: { place: number; item: number; on: boolean }) =>
      v.on ? api.put(`/places/${v.place}/items/${v.item}`) : api.del(`/places/${v.place}/items/${v.item}`),
    onSettled: refresh,
  });
  const failed = create.error ?? remove.error ?? toggle.error;

  return (
    <div className="space-y-4 md:max-w-2xl">
      <div>
        <h1 className="text-xl font-bold">{t.places.title}</h1>
        <p className="text-sm text-fg-muted mt-1">{t.places.intro}</p>
      </div>

      <form
        className="card p-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
        <input
          className="input"
          placeholder={t.places.newPlaceholder}
          aria-label={t.places.newPlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn-primary px-4" disabled={!name.trim() || create.isPending}>
          {t.common.add}
        </button>
      </form>
      {failed && <ErrorMsg error={failed} />}

      {isLoading && <Spinner />}
      {error && <ErrorMsg error={error} />}
      {data?.length === 0 && <p className="text-sm text-fg-subtle text-center py-6">{t.places.empty}</p>}

      <ul className="space-y-2">
        {data?.map((p) => (
          <li key={p.id} className="card">
            <div className="flex items-center">
              <button
                className="flex-1 min-w-0 flex items-center gap-2 p-4 text-left"
                aria-expanded={open === p.id}
                onClick={() => {
                  setOpen(open === p.id ? null : p.id);
                  setQ('');
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium truncate">{p.name}</span>
                  <span className="block text-xs text-fg-muted">{t.places.items(p.item_ids.length)}</span>
                </span>
                <ChevronDown
                  className={`w-5 h-5 text-fg-subtle transition-transform ${open === p.id ? 'rotate-180' : ''}`}
                />
              </button>
              {user?.is_admin && (
                <button
                  className="h-touch w-touch mr-2 inline-flex items-center justify-center rounded-lg text-fg-subtle hover:bg-surface-2"
                  aria-label={`${t.common.remove}: ${p.name}`}
                  title={t.common.remove}
                  onClick={() => {
                    if (confirm(t.places.removeConfirm(p.name, p.item_ids.length))) remove.mutate(p.id);
                  }}
                >
                  <Trash2 className="w-[18px] h-[18px]" />
                </button>
              )}
            </div>

            {open === p.id && (
              <div className="border-t border-line p-4 pt-3">
                <input
                  className="input mb-2"
                  placeholder={t.inventory.search}
                  aria-label={t.inventory.search}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <ul className="divide-y divide-line max-h-96 overflow-y-auto">
                  {items
                    ?.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()))
                    .map((i) => {
                      const others = data.filter((o) => o.id !== p.id && o.item_ids.includes(i.id));
                      return (
                        <li key={i.id}>
                          <label className="flex items-center gap-3 min-h-touch py-1 text-sm">
                            <input
                              type="checkbox"
                              className="h-5 w-5 shrink-0"
                              checked={p.item_ids.includes(i.id)}
                              disabled={toggle.isPending}
                              onChange={(e) => toggle.mutate({ place: p.id, item: i.id, on: e.target.checked })}
                            />
                            <span className="flex-1 min-w-0 truncate font-medium">{i.name}</span>
                            <span className="text-xs text-fg-subtle truncate max-w-[40%]">
                              {others.map((o) => o.name).join(', ')}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                </ul>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
