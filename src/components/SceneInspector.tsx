import { useState } from 'react';
import { Download, Loader2, Mic, RefreshCw } from 'lucide-react';
import { BACKDROP_LIST } from '../data/presets';
import type {
  BackdropId,
  CameraMotion,
  CharacterExpression,
  CharacterPose,
  OverheadColor,
  SceneCastMember,
  SfxCue,
  StoryScene,
  TownCharacter,
  VoiceName,
  WeatherType,
} from '../types';
import { downloadBlob, sanitizeFilename } from '../lib/exportUtils';

interface SceneInspectorProps {
  scene: StoryScene;
  characters: TownCharacter[];
  voiceName: VoiceName;
  townRule: string;
  onUpdateScene: (updated: StoryScene) => void;
  onGenerateVoice: (sceneId: string) => void;
  isGeneratingVoice: boolean;
}

const WEATHER_OPTIONS: { id: WeatherType; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'fog', label: 'Heavy fog' },
  { id: 'water', label: 'Rising water' },
  { id: 'music_notes', label: 'Music notes' },
  { id: 'rain', label: 'Rain' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'snow', label: 'Snow' },
  { id: 'confetti', label: 'Confetti' },
];

const CAMERA_OPTIONS: { id: CameraMotion; label: string }[] = [
  { id: 'wide_street', label: 'Wide street' },
  { id: 'hero_closeup', label: 'Hero close-up' },
  { id: 'low_angle', label: 'Low angle' },
  { id: 'group_react', label: 'Group react' },
  { id: 'zoom_in', label: 'Zoom in' },
  { id: 'zoom_out', label: 'Zoom out' },
  { id: 'pan_left', label: 'Pan left' },
  { id: 'pan_right', label: 'Pan right' },
  { id: 'shake', label: 'Twist shake' },
  { id: 'static', label: 'Static' },
];

const SFX_OPTIONS: { id: SfxCue; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'whoosh', label: 'Whoosh' },
  { id: 'boom', label: 'Twist boom' },
  { id: 'chime', label: 'Reveal chime' },
  { id: 'cash', label: 'Cash ping' },
  { id: 'alarm', label: 'Alert beep' },
  { id: 'heartbeat', label: 'Heartbeat' },
];

const POSE_OPTIONS: CharacterPose[] = [
  'idle',
  'wave',
  'walk',
  'shocked',
  'jump',
  'dance',
  'hide',
  'point',
  'shrug',
  'cry',
];

const EXPRESSION_OPTIONS: CharacterExpression[] = [
  'neutral',
  'wavy',
  'wink',
  'happy',
  'shocked',
  'scared',
  'hum',
  'taped',
  'smirk',
  'angry',
  'sad',
  'rich',
];

const OVERHEAD_COLORS: OverheadColor[] = ['gold', 'purple', 'red', 'green', 'blue', 'white'];

export function SceneInspector({
  scene,
  characters,
  voiceName,
  townRule,
  onUpdateScene,
  onGenerateVoice,
  isGeneratingVoice,
}: SceneInspectorProps) {
  const [isRewriting, setIsRewriting] = useState(false);
  const [rewriteError, setRewriteError] = useState<string | null>(null);

  const updateCastMember = (index: number, patch: Partial<SceneCastMember>) => {
    const nextCast = scene.cast.map((m, i) => (i === index ? { ...m, ...patch } : m));
    onUpdateScene({ ...scene, cast: nextCast });
  };

  const handleRewrite = async () => {
    setIsRewriting(true);
    setRewriteError(null);
    try {
      const res = await fetch('/api/rewrite-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          narration: scene.narration,
          townRule,
          direction: 'Make this sharper, punchier, and more suspenseful for YouTube Shorts',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not rewrite scene');

      const nextCast = scene.cast.map((m, idx) =>
        idx === 0 && data.speechBubble ? { ...m, speechBubble: data.speechBubble } : m
      );
      onUpdateScene({
        ...scene,
        narration: data.narration || scene.narration,
        captionHighlight: data.captionHighlight || scene.captionHighlight,
        cast: nextCast,
        audioDataUrl: undefined,
        audioDurationSec: undefined,
      });
    } catch (err) {
      setRewriteError(err instanceof Error ? err.message : 'Rewrite failed.');
    } finally {
      setIsRewriting(false);
    }
  };

  const handleDownloadWav = async () => {
    if (!scene.audioDataUrl) return;
    const res = await fetch(scene.audioDataUrl);
    const blob = await res.blob();
    downloadBlob(blob, `${sanitizeFilename(scene.heading)}-scene-${scene.order}.wav`);
  };

  return (
    <div className="bg-[#121721] border border-white/[0.08] rounded-xl p-4 space-y-5 h-full overflow-y-auto max-h-[760px]">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.07]">
        <div>
          <p className="text-xs text-slate-400 tabular-nums">Scene {scene.order}</p>
          <h3 className="font-display text-base font-semibold text-white">{scene.heading}</h3>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400 pt-1">
          {(scene.audioDurationSec || scene.durationSec).toFixed(1)}s
        </span>
      </div>

      {/* Narration */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-300" htmlFor="scene-narration">
            Voiceover script
          </label>
          <button
            type="button"
            onClick={() => void handleRewrite()}
            disabled={isRewriting}
            className="inline-flex items-center gap-1 text-xs text-[#FF8657] hover:text-[#FFA380] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isRewriting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            Punch up
          </button>
        </div>
        <textarea
          id="scene-narration"
          value={scene.narration}
          onChange={(e) =>
            onUpdateScene({
              ...scene,
              narration: e.target.value,
              audioDataUrl: undefined,
              audioDurationSec: undefined,
            })
          }
          rows={3}
          className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-sm text-slate-100 resize-none"
        />
        {rewriteError && <p className="text-xs text-red-400">{rewriteError}</p>}

        {/* Voice generation controls */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onGenerateVoice(scene.id)}
            disabled={isGeneratingVoice}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            {isGeneratingVoice ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            {isGeneratingVoice
              ? 'Generating…'
              : scene.audioDataUrl
                ? `Regenerate voice (${voiceName})`
                : `Generate voice (${voiceName})`}
          </button>
          {scene.audioDataUrl && (
            <button
              type="button"
              onClick={() => void handleDownloadWav()}
              aria-label="Download scene WAV"
              className="p-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {scene.audioDataUrl && (
          <p className="text-xs text-emerald-400">
            Free voice ready · {(scene.audioDurationSec || 0).toFixed(1)}s MP3 synced to captions
          </p>
        )}
      </div>

      {/* Caption highlight & duration */}
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-2 space-y-1">
          <label className="text-xs text-slate-400" htmlFor="scene-highlight">
            Highlight phrase
          </label>
          <input
            id="scene-highlight"
            type="text"
            value={scene.captionHighlight}
            onChange={(e) => onUpdateScene({ ...scene, captionHighlight: e.target.value })}
            placeholder="Key words"
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs text-slate-100"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-slate-400" htmlFor="scene-duration">
            Seconds
          </label>
          <input
            id="scene-duration"
            type="number"
            min={2}
            max={45}
            step={0.5}
            value={scene.durationSec}
            onChange={(e) =>
              onUpdateScene({
                ...scene,
                durationSec: Math.max(2, Math.min(45, Number(e.target.value) || 5.5)),
              })
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs font-mono tabular-nums text-slate-100"
          />
        </div>
      </div>

      {/* Backdrop picker */}
      <div className="space-y-2">
        <span className="text-xs font-medium text-slate-300">Town location</span>
        <div className="grid grid-cols-3 gap-1.5">
          {BACKDROP_LIST.map((b) => {
            const active = scene.backdrop === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onUpdateScene({ ...scene, backdrop: b.id as BackdropId })}
                className={`relative rounded-lg overflow-hidden aspect-[16/10] border transition-all cursor-pointer ${
                  active ? 'border-[#FF5A1F] ring-1 ring-[#FF5A1F]' : 'border-white/10 hover:border-white/30'
                }`}
              >
                <img
                  src={b.src}
                  alt={b.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 py-1">
                  <p className="text-[10px] font-medium text-white truncate">{b.label}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Camera, Weather, SFX */}
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1">
          <label className="text-[11px] text-slate-400">Camera</label>
          <select
            value={scene.camera}
            onChange={(e) => onUpdateScene({ ...scene, camera: e.target.value as CameraMotion })}
            className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
          >
            {CAMERA_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-slate-400">Weather</label>
          <select
            value={scene.weather}
            onChange={(e) => onUpdateScene({ ...scene, weather: e.target.value as WeatherType })}
            className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
          >
            {WEATHER_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-slate-400">Sound cue</label>
          <select
            value={scene.sfx}
            onChange={(e) => onUpdateScene({ ...scene, sfx: e.target.value as SfxCue })}
            className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
          >
            {SFX_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 3D street sign, top meme label, festival lanterns & background crowd */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[11px] text-slate-400" htmlFor="scene-sign">
              Street sign
            </label>
            <input
              id="scene-sign"
              type="text"
              value={scene.signText || ''}
              onChange={(e) => onUpdateScene({ ...scene, signText: e.target.value })}
              placeholder="FESTIVAL NIGHT"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-slate-400" htmlFor="scene-titletag">
              Top label
            </label>
            <input
              id="scene-titletag"
              type="text"
              value={scene.titleTag || ''}
              onChange={(e) => onUpdateScene({ ...scene, titleTag: e.target.value })}
              placeholder="DAD / BOSS"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs text-slate-100"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateScene({
                ...scene,
                crowd: !(scene.crowd ?? (scene.backdrop === 'midnight_mystery' && scene.weather !== 'water')),
              })
            }
            className={`py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              (scene.crowd ?? (scene.backdrop === 'midnight_mystery' && scene.weather !== 'water'))
                ? 'bg-[#FF5A1F]/20 border-[#FF5A1F] text-[#FFB08E]'
                : 'bg-[#0B0E14] border-white/[0.1] text-slate-300 hover:border-white/25'
            }`}
          >
            {(scene.crowd ?? (scene.backdrop === 'midnight_mystery' && scene.weather !== 'water'))
              ? 'Crowd on'
              : 'Crowd off'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateScene({ ...scene, lanterns: !scene.lanterns })}
            className={`py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              scene.lanterns
                ? 'bg-[#FF5A1F]/20 border-[#FF5A1F] text-[#FFB08E]'
                : 'bg-[#0B0E14] border-white/[0.1] text-slate-300 hover:border-white/25'
            }`}
          >
            {scene.lanterns ? 'Lanterns on' : 'Lanterns off'}
          </button>
        </div>
      </div>

      {/* Cast & overhead badges */}
      <div className="space-y-3 pt-2 border-t border-white/[0.07]">
        <p className="text-xs font-medium text-slate-300">Characters & overhead tags</p>
        {scene.cast.map((member, idx) => {
          const char = characters.find((c) => c.id === member.characterId) || characters[0];
          return (
            <div key={`${member.characterId}-${idx}`} className="p-3 rounded-lg bg-[#0B0E14] border border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: char?.shirtColor || '#FF5A1F' }}
                  />
                  <select
                    value={member.characterId}
                    onChange={(e) => updateCastMember(idx, { characterId: e.target.value })}
                    className="bg-transparent text-xs font-semibold text-white focus:outline-none truncate"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#0B0E14]">
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  {OVERHEAD_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => updateCastMember(idx, { overheadColor: col })}
                      aria-label={`Tag color ${col}`}
                      className={`w-3.5 h-3.5 rounded-full cursor-pointer ${
                        member.overheadColor === col ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0B0E14]' : 'opacity-60 hover:opacity-100'
                      }`}
                      style={{
                        backgroundColor:
                          col === 'red'
                            ? '#DC2626'
                            : col === 'gold'
                              ? '#F59E0B'
                              : col === 'purple'
                                ? '#9333EA'
                                : col === 'green'
                                  ? '#10B981'
                                  : col === 'blue'
                                    ? '#2563EB'
                                    : '#F8FAFC',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={member.overheadTag}
                  onChange={(e) => updateCastMember(idx, { overheadTag: e.target.value })}
                  placeholder="Overhead (e.g. 1 WORD)"
                  className="px-2 py-1 rounded bg-[#121721] border border-white/[0.08] text-xs text-slate-100"
                />
                <input
                  type="text"
                  value={member.speechBubble || ''}
                  onChange={(e) => updateCastMember(idx, { speechBubble: e.target.value })}
                  placeholder="Bubble line (optional)"
                  className="px-2 py-1 rounded bg-[#121721] border border-white/[0.08] text-xs text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={member.pose}
                  onChange={(e) => updateCastMember(idx, { pose: e.target.value as CharacterPose })}
                  className="px-2 py-1 rounded bg-[#121721] border border-white/[0.08] text-xs text-slate-200 capitalize"
                >
                  {POSE_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      Pose: {p}
                    </option>
                  ))}
                </select>
                <select
                  value={member.expression}
                  onChange={(e) =>
                    updateCastMember(idx, { expression: e.target.value as CharacterExpression })
                  }
                  className="px-2 py-1 rounded bg-[#121721] border border-white/[0.08] text-xs text-slate-200 capitalize"
                >
                  {EXPRESSION_OPTIONS.map((ex) => (
                    <option key={ex} value={ex}>
                      Face: {ex}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
