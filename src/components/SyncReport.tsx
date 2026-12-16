import { useEffect, useState, useCallback } from 'react';
import { X, RefreshCw, Database, ListOrdered, User, Activity, Users, Link as LinkIcon, Plus, Trash2, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface StatRow { nome: string; squadra: string; gol: number; assist: number; fm: number; pv: number }
interface StandingRow {
  posizione: number; squadra: string; gare: number; vittorie: number;
  pareggi: number; sconfitte: number; gol_fatti: number; gol_subiti: number; punti: number;
}
interface CoachRow { squadra: string; allenatore: string; statuso: string | null }
interface FormationRow { squadra: string; matchday: number; titolari: string[] }
interface InjuryRow { squadra: string; matchday: number; players: { nome: string; nota?: string }[] }
interface DataSourceRow {
  id: string; source_key: string; label: string; url: string;
  parser_type: string; enabled: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export const SYNC_SOURCES: Record<string, { label: string; site: string }> = {
  stats: { label: 'Statistiche giocatori', site: 'fantacalcio.it' },
  formazioni: { label: 'Probabili formazioni', site: 'fantacalcio.it' },
  infortunati: { label: 'Infortunati', site: 'fantacalcio.it' },
  allenatori: { label: 'Allenatori', site: 'sport.sky.it' },
  classifica: { label: 'Classifica', site: 'whoscored.com' },
};

function fmColor(fm: number): string {
  if (fm >= 8) return 'text-green-400';
  if (fm >= 7) return 'text-yellow-400';
  if (fm >= 6) return 'text-orange-400';
  return 'text-gray-400';
}

type Section = 'stats' | 'formazioni' | 'infortunati' | 'allenatori' | 'classifica' | 'sorgenti';

function dedupeBySquadra<T extends { squadra: string; matchday: number }>(rows: T[]): T[] {
  const bySquadra = new Map<string, T>();
  for (const row of rows) {
    const key = row.squadra.trim().toLowerCase();
    const existing = bySquadra.get(key);
    if (!existing || row.matchday >= existing.matchday) bySquadra.set(key, row);
  }
  return [...bySquadra.values()];
}

/**
 * Contenuto del pannello dati: carica dal database tutto ciò che è stato
 * scaricato dai siti (fantacalcio.it, sport.sky.it, whoscored.com) e lo
 * mostra in schede. Usato sia nel modal dopo "Aggiorna dati" sia nella
 * scheda "Dati" dell'app.
 */
export function SyncReportContent() {
  const [section, setSection] = useState<Section>('stats');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [coaches, setCoaches] = useState<CoachRow[]>([]);
  const [formations, setFormations] = useState<FormationRow[]>([]);
  const [injuries, setInjuries] = useState<InjuryRow[]>([]);
  const [dataSources, setDataSources] = useState<DataSourceRow[]>([]);
  const [editingSource, setEditingSource] = useState<Record<string, string>>({});
  const [savingSource, setSavingSource] = useState<string | null>(null);
  const [newSource, setNewSource] = useState({ source_key: '', label: '', url: '' });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, standingsRes, coachesRes, formationsRes, injuriesRes, sourcesRes] = await Promise.all([
        supabase.from('player_stats').select('nome, squadra, gol, assist, fm, pv').order('fm', { ascending: false }),
        supabase.from('standings').select('*').order('posizione'),
        supabase.from('coaches').select('squadra, allenatore, statuso').order('squadra'),
        supabase.from('team_formations').select('squadra, matchday, titolari').order('squadra'),
        supabase.from('team_injuries').select('squadra, matchday, players').order('squadra'),
        supabase.from('data_sources').select('id, source_key, label, url, parser_type, enabled').order('created_at'),
      ]);
      if (statsRes.error) throw statsRes.error;
      if (standingsRes.error) throw standingsRes.error;
      if (coachesRes.error) throw coachesRes.error;
      if (formationsRes.error) throw formationsRes.error;
      if (injuriesRes.error) throw injuriesRes.error;

      setStats((statsRes.data ?? []) as StatRow[]);
      setStandings((standingsRes.data ?? []) as StandingRow[]);
      setCoaches((coachesRes.data ?? []) as CoachRow[]);
      setFormations(dedupeBySquadra((formationsRes.data ?? []) as FormationRow[]));
      setInjuries(dedupeBySquadra(((injuriesRes.data ?? []) as { squadra: string; matchday: number; players: unknown }[]).map((r) => ({
        squadra: r.squadra,
        matchday: r.matchday ?? 0,
        players: (r.players as InjuryRow['players']) ?? [],
      }))));
      setDataSources((sourcesRes.data ?? []) as DataSourceRow[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const tabs: { id: Section; label: string; count: number; icon: typeof User }[] = [
    { id: 'stats', label: 'Statistiche', count: stats.length, icon: Activity },
    { id: 'classifica', label: 'Classifica', count: standings.length, icon: ListOrdered },
    { id: 'allenatori', label: 'Allenatori', count: coaches.length, icon: User },
    { id: 'formazioni', label: 'Formazioni', count: formations.length, icon: Users },
    { id: 'infortunati', label: 'Infortunati', count: injuries.reduce((n, i) => n + i.players.length, 0), icon: Database },
    { id: 'sorgenti', label: 'Sorgenti', count: dataSources.length, icon: LinkIcon },
  ];

  async function saveSourceUrl(id: string) {
    const newUrl = editingSource[id];
    if (!newUrl) return;
    setSavingSource(id);
    const { error } = await supabase.from('data_sources').update({ url: newUrl }).eq('id', id);
    setSavingSource(null);
    if (error) { setError(error.message); return; }
    setDataSources((prev) => prev.map((s) => s.id === id ? { ...s, url: newUrl } : s));
    setEditingSource((prev) => { const cp = { ...prev }; delete cp[id]; return cp; });
  }

  async function toggleSource(ds: DataSourceRow) {
    const { error } = await supabase.from('data_sources').update({ enabled: !ds.enabled }).eq('id', ds.id);
    if (error) { setError(error.message); return; }
    setDataSources((prev) => prev.map((s) => s.id === ds.id ? { ...s, enabled: !s.enabled } : s));
  }

  async function deleteSource(id: string) {
    const { error } = await supabase.from('data_sources').delete().eq('id', id);
    if (error) { setError(error.message); return; }
    setDataSources((prev) => prev.filter((s) => s.id !== id));
  }

  async function addSource() {
    if (!newSource.source_key || !newSource.url || !newSource.label) return;
    const { data, error } = await supabase.from('data_sources').insert({
      source_key: newSource.source_key,
      label: newSource.label,
      url: newSource.url,
      parser_type: 'stats',
    }).select('id, source_key, label, url, parser_type, enabled').single();
    if (error) { setError(error.message); return; }
    setDataSources((prev) => [...prev, data as DataSourceRow]);
    setNewSource({ source_key: '', label: '', url: '' });
  }

  return (
    <>
      <div className="flex gap-1.5 px-5 py-3 border-b border-gray-800 overflow-x-auto">
        {tabs.map(({ id, label, count, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
              section === id ? 'bg-green-600/90 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
            <span className={`px-1.5 py-0.5 rounded text-[10px] ${section === id ? 'bg-green-800 text-green-200' : 'bg-gray-700 text-gray-300'}`}>
              {count}
            </span>
          </button>
        ))}
        <button
          onClick={load}
          disabled={loading}
          className="ml-auto p-1.5 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white transition disabled:opacity-50"
          aria-label="Ricarica dati"
          title="Ricarica"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <RefreshCw className="w-6 h-6 text-green-400 animate-spin" />
          </div>
        ) : error ? (
          <p className="text-red-400 text-sm text-center py-8">{error}</p>
        ) : (
          <>
            {section === 'stats' && (
              stats.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">Nessuna statistica ancora scaricata. Premi "Aggiorna dati" per scaricarla da fantacalcio.it.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-xs text-gray-500 uppercase sticky top-0 bg-gray-900">
                    <tr>
                      <th className="text-left py-2">Giocatore</th>
                      <th className="text-left py-2">Squadra</th>
                      <th className="text-center py-2">Gol</th>
                      <th className="text-center py-2">Ass</th>
                      <th className="text-center py-2">FM</th>
                      <th className="text-center py-2">PV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {stats.map((s) => (
                      <tr key={`${s.squadra}-${s.nome}`} className="hover:bg-gray-800/50">
                        <td className="py-1.5 font-medium text-gray-200">{s.nome}</td>
                        <td className="py-1.5 text-gray-400 text-xs">{s.squadra}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.gol}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.assist}</td>
                        <td className={`py-1.5 text-center font-semibold ${fmColor(s.fm)}`}>{s.fm.toFixed(2)}</td>
                        <td className="py-1.5 text-center text-gray-500">{s.pv}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}

            {section === 'classifica' && (
              standings.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">
                  Classifica non ancora scaricata. Premi "Aggiorna dati" per scaricarla da whoscored.com.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-xs text-gray-500 uppercase sticky top-0 bg-gray-900">
                    <tr>
                      <th className="text-center py-2">#</th>
                      <th className="text-left py-2">Squadra</th>
                      <th className="text-center py-2">G</th>
                      <th className="text-center py-2">V</th>
                      <th className="text-center py-2">N</th>
                      <th className="text-center py-2">P</th>
                      <th className="text-center py-2">GF</th>
                      <th className="text-center py-2">GS</th>
                      <th className="text-center py-2">Pti</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {standings.map((s) => (
                      <tr key={s.squadra} className="hover:bg-gray-800/50">
                        <td className="py-1.5 text-center text-gray-500">{s.posizione}</td>
                        <td className="py-1.5 font-medium text-gray-200">{s.squadra}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.gare}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.vittorie}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.pareggi}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.sconfitte}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.gol_fatti}</td>
                        <td className="py-1.5 text-center text-gray-300">{s.gol_subiti}</td>
                        <td className="py-1.5 text-center font-bold text-white">{s.punti}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}

            {section === 'allenatori' && (
              coaches.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">Nessun allenatore ancora scaricato. Premi "Aggiorna dati" per scaricarli da sport.sky.it.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {coaches.map((c) => (
                    <div key={c.squadra} className="flex items-center justify-between bg-gray-800/60 rounded-lg px-3 py-2">
                      <div>
                        <p className="text-sm font-semibold text-gray-200">{c.squadra}</p>
                        <p className="text-xs text-gray-400">{c.allenatore}</p>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        c.statuso === 'nuovo' ? 'bg-blue-900/60 text-blue-300' : 'bg-gray-700 text-gray-300'
                      }`}>
                        {c.statuso ?? 'confermato'}
                      </span>
                    </div>
                  ))}
                </div>
              )
            )}

            {section === 'formazioni' && (
              formations.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">Nessuna formazione ancora scaricata. Premi "Aggiorna dati" per scaricarle da fantacalcio.it.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {formations.map((f) => (
                    <div key={f.squadra} className="bg-gray-800/60 rounded-lg px-3 py-2">
                      <p className="text-sm font-semibold text-gray-200 mb-1">{f.squadra}</p>
                      <p className="text-xs text-gray-400 leading-relaxed">{f.titolari.join(' · ')}</p>
                    </div>
                  ))}
                </div>
              )
            )}

            {section === 'infortunati' && (
              injuries.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">Nessun infortunato ancora scaricato. Premi "Aggiorna dati" per scaricarli da fantacalcio.it.</p>
              ) : (
                <div className="space-y-2">
                  {injuries.map((i) => (
                    <div key={i.squadra} className="bg-gray-800/60 rounded-lg px-3 py-2">
                      <p className="text-sm font-semibold text-gray-200 mb-1">{i.squadra}</p>
                      {i.players.length === 0 ? (
                        <p className="text-xs text-gray-500">Nessuno</p>
                      ) : (
                        <ul className="text-xs text-gray-400">
                          {i.players.map((p) => (
                            <li key={p.nome}>
                              <span className="text-red-400">{p.nome}</span>
                              {p.nota ? ` — ${p.nota}` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}

            {section === 'sorgenti' && (
              <div className="space-y-3">
                <p className="text-sm text-gray-400">
                  Qui puoi modificare i link da cui l'app scarica i dati. Premi "Aggiorna dati" in alto per usare questi link.
                </p>
                {error && <p className="text-red-400 text-sm">{error}</p>}
                {dataSources.map((ds) => (
                  <div key={ds.id} className="bg-gray-800/60 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${ds.enabled ? 'bg-green-500' : 'bg-gray-600'}`} />
                        <span className="text-sm font-semibold text-gray-200 truncate">{ds.label}</span>
                        <code className="text-[10px] text-gray-500 bg-gray-900 px-1.5 py-0.5 rounded">{ds.source_key}</code>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => toggleSource(ds)}
                          className={`text-[10px] px-2 py-1 rounded font-semibold transition ${ds.enabled ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-green-700 text-green-200 hover:bg-green-600'}`}
                        >
                          {ds.enabled ? 'Disattiva' : 'Attiva'}
                        </button>
                        <button
                          onClick={() => deleteSource(ds.id)}
                          className="p-1 rounded text-red-400 hover:bg-red-900/40 transition"
                          aria-label="Elimina"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={editingSource[ds.id] ?? ds.url}
                        onChange={(e) => setEditingSource((prev) => ({ ...prev, [ds.id]: e.target.value }))}
                        className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-green-500 transition"
                        placeholder="https://..."
                      />
                      {editingSource[ds.id] && editingSource[ds.id] !== ds.url ? (
                        <button
                          onClick={() => saveSourceUrl(ds.id)}
                          disabled={savingSource === ds.id}
                          className="px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Salva
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}

                <div className="border-t border-gray-800 pt-3">
                  <p className="text-xs text-gray-500 mb-2 flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" />
                    Aggiungi una nuova sorgente
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newSource.label}
                      onChange={(e) => setNewSource((p) => ({ ...p, label: e.target.value }))}
                      placeholder="Nome (es. Risultati)"
                      className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-green-500 transition w-full sm:w-40"
                    />
                    <input
                      type="text"
                      value={newSource.source_key}
                      onChange={(e) => setNewSource((p) => ({ ...p, source_key: e.target.value.toLowerCase().replace(/\s+/g, '_') }))}
                      placeholder="chiave (es. risultati)"
                      className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-green-500 transition w-full sm:w-32"
                    />
                    <input
                      type="url"
                      value={newSource.url}
                      onChange={(e) => setNewSource((p) => ({ ...p, url: e.target.value }))}
                      placeholder="https://..."
                      className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-green-500 transition"
                    />
                    <button
                      onClick={addSource}
                      disabled={!newSource.source_key || !newSource.url || !newSource.label}
                      className="px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Aggiungi
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="px-5 py-3 border-t border-gray-800 text-[11px] text-gray-500">
        Fonti configurabili dalla scheda "Sorgenti" · Premi "Aggiorna dati" in alto per scaricare
      </div>
    </>
  );
}

export default function SyncReport({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-green-400" />
              Dati scaricati dai siti
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              fonti: fantacalcio.it · sport.sky.it · whoscored.com
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white transition"
            aria-label="Chiudi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <SyncReportContent />
      </div>
    </div>
  );
}
