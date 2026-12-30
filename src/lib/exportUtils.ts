import type { Episode, StoryScene } from '../types';

const STORAGE_KEY = 'towncut_episodes_v2';

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function getSceneDuration(scene: StoryScene): number {
  if (scene.audioDurationSec && scene.audioDurationSec > 1.2) {
    return scene.audioDurationSec + 0.35;
  }
  return Math.max(2.0, Math.min(45, Number(scene.durationSec) || 5.5));
}

export function getTotalDuration(episode: Episode): number {
  return episode.scenes.reduce((acc, s) => acc + getSceneDuration(s), 0);
}

export function buildSrt(episode: Episode): string {
  const toSrtTime = (s: number) => {
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = Math.floor(s % 60);
    const ms = Math.round((s - Math.floor(s)) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  let cursor = 0;
  return episode.scenes
    .map((scene, idx) => {
      const dur = getSceneDuration(scene);
      const start = cursor;
      const end = cursor + dur;
      cursor = end;
      return `${idx + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${scene.narration.trim()}\n`;
    })
    .join('\n');
}

export function buildScriptText(episode: Episode): string {
  const lines = [
    `${episode.title}`,
    `Rule: ${episode.townRule}`,
    `Format: ${episode.format === '9:16' ? 'YouTube Shorts (9:16)' : 'YouTube Video (16:9)'}`,
    `Total Runtime: ${formatTimecode(getTotalDuration(episode))}`,
    '',
  ];
  let cursor = 0;
  episode.scenes.forEach((s, i) => {
    lines.push(`[${formatTimecode(cursor)}] Scene ${i + 1}: ${s.heading}`);
    lines.push(`${s.speaker}: ${s.narration}`);
    lines.push('');
    cursor += getSceneDuration(s);
  });
  return lines.join('\n');
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'towncut-episode';
}

export function loadSavedEpisodes(): Episode[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed as Episode[];
  } catch {
    return null;
  }
}

export function persistEpisodes(episodes: Episode[]) {
  try {
    // Strip large WAV audio data URLs before persisting to avoid hitting 5MB localStorage limits
    const light = episodes.map((ep) => ({
      ...ep,
      scenes: ep.scenes.map(({ audioDataUrl: _drop, ...rest }) => rest),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(light));
  } catch (err) {
    console.warn('Could not persist episodes:', err);
  }
}

export function slugifyId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
