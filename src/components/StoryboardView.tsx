import { ArrowLeft, ArrowRight, Copy, Loader2, Mic, Plus, Trash2 } from 'lucide-react';
import { BACKDROPS } from '../data/presets';
import type { Episode, StoryScene } from '../types';
import { formatTimecode, getSceneDuration, getTotalDuration, slugifyId } from '../lib/exportUtils';

interface StoryboardViewProps {
  episode: Episode;
  activeSceneId: string;
  onSelectScene: (id: string, switchToStudio?: boolean) => void;
  onUpdateScenes: (scenes: StoryScene[]) => void;
  onGenerateVoice: (sceneId: string) => void;
  onGenerateAllVoices: () => void;
  voicingSceneId: string | null;
  isGeneratingVoices: boolean;
}

export function StoryboardView({
  episode,
  activeSceneId,
  onSelectScene,
  onUpdateScenes,
  onGenerateVoice,
  onGenerateAllVoices,
  voicingSceneId,
  isGeneratingVoices,
}: StoryboardViewProps) {
  const renumber = (list: StoryScene[]) => list.map((s, i) => ({ ...s, order: i + 1 }));

  const handleMove = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= episode.scenes.length) return;
    const copy = [...episode.scenes];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onUpdateScenes(renumber(copy));
  };

  const handleDuplicate = (idx: number) => {
    const src = episode.scenes[idx];
    const dup: StoryScene = {
      ...src,
      id: slugifyId('scene'),
      heading: `${src.heading} (copy)`,
      audioDataUrl: undefined,
      audioDurationSec: undefined,
    };
    const copy = [...episode.scenes];
    copy.splice(idx + 1, 0, dup);
    onUpdateScenes(renumber(copy));
  };

  const handleDelete = (idx: number) => {
    if (episode.scenes.length <= 1) return;
    const copy = episode.scenes.filter((_, i) => i !== idx);
    onUpdateScenes(renumber(copy));
    if (episode.scenes[idx].id === activeSceneId) {
      onSelectScene(copy[0].id);
    }
  };

  const handleAddScene = () => {
    const last = episode.scenes[episode.scenes.length - 1];
    const newScene: StoryScene = {
      id: slugifyId('scene'),
      order: episode.scenes.length + 1,
      heading: 'New Scene',
      narration: 'And that is when the entire town realized the rule had changed forever.',
      speaker: 'Narrator',
      captionHighlight: 'rule had changed',
      durationSec: 5.5,
      backdrop: last?.backdrop || 'day_street',
      weather: 'clear',
      camera: 'zoom_in',
      sfx: 'whoosh',
      cast: [
        {
          characterId: episode.characters[0]?.id || 'hero',
          x: 0.5,
          facing: 'right',
          pose: 'shocked',
          expression: 'shocked',
          overheadTag: 'NEW RULE',
          overheadColor: 'gold',
        },
      ],
    };
    onUpdateScenes(renumber([...episode.scenes, newScene]));
    onSelectScene(newScene.id);
  };

  let cursor = 0;

  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <p className="text-xs text-slate-400">
            {episode.scenes.length} scenes · {formatTimecode(getTotalDuration(episode))} runtime · {episode.format}
          </p>
          <h2 className="font-display text-2xl font-bold text-white mt-1">{episode.title}</h2>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">{episode.townRule}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGenerateAllVoices}
            disabled={isGeneratingVoices}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeneratingVoices ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            {isGeneratingVoices ? 'Generating voices…' : 'Generate all voices'}
          </button>
          <button
            type="button"
            onClick={handleAddScene}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add scene
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {episode.scenes.map((scene, idx) => {
          const start = cursor;
          const dur = getSceneDuration(scene);
          cursor += dur;
          const backdrop = BACKDROPS[scene.backdrop] || BACKDROPS.day_street;
          const isSelected = scene.id === activeSceneId;
          const isVoicing = voicingSceneId === scene.id;

          return (
            <div
              key={scene.id}
              className={`flex flex-col rounded-xl overflow-hidden bg-[#121721] border transition-colors ${
                isSelected ? 'border-[#FF5A1F]' : 'border-white/[0.08] hover:border-white/[0.18]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectScene(scene.id, true)}
                className="relative aspect-[16/9] w-full overflow-hidden text-left cursor-pointer group"
              >
                <img
                  src={backdrop.src}
                  alt={backdrop.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono tabular-nums text-slate-300">
                      {formatTimecode(start)} · Scene {scene.order}
                    </p>
                    <h3 className="font-display text-base font-semibold text-white">{scene.heading}</h3>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-white/90">{dur.toFixed(1)}s</span>
                </div>
              </button>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <p className="text-sm text-slate-200 leading-relaxed">{scene.narration}</p>
                  <p className="text-xs text-slate-400">
                    {backdrop.label} · {scene.camera.replace('_', ' ')} · {scene.weather} ·{' '}
                    {scene.audioDataUrl ? 'Voice ready' : 'Needs voice'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move scene earlier"
                      className="p-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === episode.scenes.length - 1}
                      aria-label="Move scene later"
                      className="p-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 text-slate-200 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(idx)}
                      aria-label="Duplicate scene"
                      className="p-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(idx)}
                      disabled={episode.scenes.length <= 1}
                      aria-label="Delete scene"
                      className="p-1.5 rounded-md bg-white/[0.06] hover:bg-red-500/20 disabled:opacity-30 text-slate-300 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onGenerateVoice(scene.id)}
                    disabled={isVoicing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-[#FF5A1F] text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    {isVoicing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mic className="w-3 h-3" />}
                    {scene.audioDataUrl ? 'Re-voice' : 'Voice'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
