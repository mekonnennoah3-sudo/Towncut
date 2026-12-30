import { useMemo, useState } from 'react';
import { Copy, FolderOpen, Search, Trash2 } from 'lucide-react';
import { BACKDROPS } from '../data/presets';
import type { Episode } from '../types';
import { formatTimecode, getTotalDuration } from '../lib/exportUtils';

interface LibraryViewProps {
  episodes: Episode[];
  activeEpisodeId: string;
  onOpenEpisode: (id: string) => void;
  onDuplicateEpisode: (id: string) => void;
  onDeleteEpisode: (id: string) => void;
  onNewEpisode: () => void;
}

export function LibraryView({
  episodes,
  activeEpisodeId,
  onOpenEpisode,
  onDuplicateEpisode,
  onDeleteEpisode,
  onNewEpisode,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | '9:16' | '16:9'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return episodes.filter((ep) => {
      if (formatFilter !== 'all' && ep.format !== formatFilter) return false;
      if (!q) return true;
      return (
        ep.title.toLowerCase().includes(q) ||
        ep.townRule.toLowerCase().includes(q) ||
        ep.tone.toLowerCase().includes(q)
      );
    });
  }, [episodes, formatFilter, query]);

  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <p className="text-xs text-slate-400 tabular-nums">{episodes.length} saved episodes</p>
          <h2 className="font-display text-2xl font-bold text-white mt-1">Episode library</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search episodes…"
              className="pl-8 pr-3 py-2 rounded-lg bg-[#121721] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs text-slate-100 w-52"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121721] border border-white/[0.08]">
            {(['all', '9:16', '16:9'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  formatFilter === fmt ? 'bg-[#FF5A1F] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {fmt === 'all' ? 'All' : fmt === '9:16' ? 'Shorts 9:16' : 'Video 16:9'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-20 text-center space-y-3 rounded-xl bg-[#121721] border border-white/[0.08]">
          <p className="font-display text-lg font-semibold text-white">No episodes match your filter</p>
          <p className="text-sm text-slate-400">Try clearing your search or generate a fresh town rule.</p>
          <button
            type="button"
            onClick={onNewEpisode}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] text-white text-sm font-medium cursor-pointer"
          >
            Create new episode
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((ep) => {
            const firstBackdrop = BACKDROPS[ep.scenes[0]?.backdrop || 'day_street'] || BACKDROPS.day_street;
            const isCurrent = ep.id === activeEpisodeId;
            return (
              <div
                key={ep.id}
                className={`flex flex-col rounded-xl overflow-hidden bg-[#121721] border transition-colors ${
                  isCurrent ? 'border-[#FF5A1F]' : 'border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="relative aspect-[16/9] overflow-hidden">
                  <img
                    src={firstBackdrop.src}
                    alt={ep.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                    <p className="text-xs text-slate-200 tabular-nums">
                      {ep.format} · {ep.scenes.length} scenes · {formatTimecode(getTotalDuration(ep))}
                    </p>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-semibold text-white">{ep.title}</h3>
                    <p className="text-xs text-slate-400 line-clamp-2">{ep.townRule}</p>
                    <p className="text-[11px] text-slate-500 pt-1">
                      {ep.tone} · Voice: {ep.voiceName}
                      {ep.isStarter ? ' · Starter template' : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => onOpenEpisode(ep.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      {isCurrent ? 'Open in studio' : 'Load episode'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onDuplicateEpisode(ep.id)}
                        aria-label="Duplicate episode"
                        className="p-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEpisode(ep.id)}
                        disabled={episodes.length <= 1}
                        aria-label="Delete episode"
                        className="p-1.5 rounded-md bg-white/[0.07] hover:bg-red-500/20 disabled:opacity-30 text-slate-300 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
