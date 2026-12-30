import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Episode } from '../types';
import { audioEngine } from '../lib/audioEngine';
import { Roblox3DStage } from '../lib/roblox3dStage';
import {
  buildScriptText,
  buildSrt,
  downloadBlob,
  formatTimecode,
  getSceneDuration,
  getTotalDuration,
  sanitizeFilename,
} from '../lib/exportUtils';

interface VideoPlayerProps {
  episode: Episode;
  activeSceneId: string;
  onSelectScene: (id: string) => void;
  onGenerateAllVoices: (force?: boolean) => void;
  isGeneratingVoices: boolean;
  useBrowserVoice: boolean;
}

export function VideoPlayer({
  episode,
  activeSceneId,
  onSelectScene,
  onGenerateAllVoices,
  isGeneratingVoices,
  useBrowserVoice,
}: VideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<Roblox3DStage | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const playheadRef = useRef<number>(0);
  const currentSceneIdxRef = useRef<number>(-1);
  const idleTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const isVertical = episode.format === '9:16';
  const canvasWidth = isVertical ? 720 : 1280;
  const canvasHeight = isVertical ? 1280 : 720;

  // Initialize shared 3D Roblox Three.js stage once
  useEffect(() => {
    const stage = new Roblox3DStage(canvasWidth, canvasHeight);
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build cumulative timeline boundaries for each scene
  const timeline = useMemo(() => {
    let cursor = 0;
    return episode.scenes.map((scene) => {
      const duration = getSceneDuration(scene);
      const start = cursor;
      const end = cursor + duration;
      cursor = end;
      return { scene, start, end, duration };
    });
  }, [episode.scenes]);

  const totalDuration = useMemo(() => getTotalDuration(episode), [episode]);
  const voicedCount = useMemo(
    () => episode.scenes.filter((s) => Boolean(s.audioDataUrl)).length,
    [episode.scenes]
  );

  useEffect(() => {
    audioEngine.setMuted(isMuted);
  }, [isMuted]);

  useEffect(() => {
    audioEngine.setMusicVolume(episode.musicVolume);
  }, [episode.musicVolume]);

  const findSceneAtTime = useCallback(
    (t: number) => {
      for (let i = 0; i < timeline.length; i += 1) {
        if (t < timeline[i].end || i === timeline.length - 1) {
          return { index: i, entry: timeline[i] };
        }
      }
      return { index: 0, entry: timeline[0] };
    },
    [timeline]
  );

  const drawAtTime = useCallback(
    (t: number, overrideElapsed?: number) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage || timeline.length === 0) return;
      const { entry } = findSceneAtTime(t);
      const localElapsed = overrideElapsed ?? Math.max(0, t - entry.start);
      stage.renderToCanvas(canvas, episode, entry.scene, localElapsed, entry.duration);
    },
    [episode, findSceneAtTime, timeline.length]
  );

  // Clean up playback loops on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      audioEngine.stopAll();
    };
  }, []);

  // Live gentle idle animation when paused so 3D characters blink & breathe smoothly
  useEffect(() => {
    if (isPlaying || isExporting) return;
    const foundIdx = timeline.findIndex((item) => item.scene.id === activeSceneId);
    const entry = foundIdx >= 0 ? timeline[foundIdx] : timeline[0];
    if (!entry) return;

    playheadRef.current = entry.start + 0.55;
    currentSceneIdxRef.current = foundIdx >= 0 ? foundIdx : 0;
    setCurrentTime(entry.start);

    const startMs = performance.now();
    let active = true;

    const tickIdle = () => {
      if (!active) return;
      const elapsed = 0.8 + ((performance.now() - startMs) / 1000) % 24;
      drawAtTime(entry.start + 0.55, elapsed);
      const delay = stageRef.current?.isSoftwareGl ? 140 : 33;
      idleTimerRef.current = window.setTimeout(tickIdle, delay);
    };
    tickIdle();

    return () => {
      active = false;
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [activeSceneId, drawAtTime, isExporting, isPlaying, timeline, canvasWidth, canvasHeight]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioEngine.stopAll();
  }, []);

  const triggerSceneAudio = useCallback(
    (idx: number, offsetSec = 0) => {
      const entry = timeline[idx];
      if (!entry) return;
      if (entry.scene.sfx && entry.scene.sfx !== 'none' && offsetSec < 0.25) {
        audioEngine.playSfx(entry.scene.sfx);
      }
      if (entry.scene.audioDataUrl) {
        audioEngine.stopBrowserSpeech();
        void audioEngine.playVoice(
          entry.scene.audioDataUrl,
          offsetSec,
          entry.scene.audioRate ?? 1.0,
          entry.scene.audioDetune ?? 0
        );
      } else {
        audioEngine.stopVoice();
        if (useBrowserVoice && offsetSec < 0.4) {
          audioEngine.speakBrowserLine(entry.scene.narration);
        } else {
          audioEngine.stopBrowserSpeech();
        }
      }
    },
    [timeline, useBrowserVoice]
  );

  const startPlayback = useCallback(
    (fromTime?: number) => {
      if (timeline.length === 0) return;
      audioEngine.ensureContext();
      const startPos =
        fromTime !== undefined
          ? fromTime
          : playheadRef.current >= totalDuration - 0.1
            ? 0
            : playheadRef.current;
      playheadRef.current = startPos;
      setCurrentTime(startPos);
      const { index, entry } = findSceneAtTime(startPos);
      currentSceneIdxRef.current = index;
      onSelectScene(entry.scene.id);

      audioEngine.startMusic(episode.musicMood);
      triggerSceneAudio(index, Math.max(0, startPos - entry.start));

      setIsPlaying(true);
      lastFrameTimeRef.current = performance.now();

      const step = (now: number) => {
        const dt = Math.min(0.1, (now - lastFrameTimeRef.current) / 1000);
        lastFrameTimeRef.current = now;
        const nextT = playheadRef.current + dt;

        if (nextT >= totalDuration) {
          playheadRef.current = 0;
          setCurrentTime(0);
          stopPlayback();
          return;
        }

        playheadRef.current = nextT;
        setCurrentTime(nextT);
        drawAtTime(nextT);

        const nextScene = findSceneAtTime(nextT);
        if (nextScene.index !== currentSceneIdxRef.current) {
          currentSceneIdxRef.current = nextScene.index;
          onSelectScene(nextScene.entry.scene.id);
          triggerSceneAudio(nextScene.index, 0);
        }

        rafRef.current = requestAnimationFrame(step);
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [
      drawAtTime,
      episode.musicMood,
      findSceneAtTime,
      onSelectScene,
      stopPlayback,
      timeline.length,
      totalDuration,
      triggerSceneAudio,
    ]
  );

  const handleTogglePlay = () => {
    if (isExporting) return;
    if (isPlaying) stopPlayback();
    else startPlayback();
  };

  const handleRestart = () => {
    if (isExporting) return;
    stopPlayback();
    startPlayback(0);
  };

  const handleScrub = (val: number) => {
    if (isExporting) return;
    const clamped = Math.max(0, Math.min(totalDuration, val));
    playheadRef.current = clamped;
    setCurrentTime(clamped);
    const { index, entry } = findSceneAtTime(clamped);
    currentSceneIdxRef.current = index;
    onSelectScene(entry.scene.id);
    drawAtTime(clamped);
    if (isPlaying) {
      triggerSceneAudio(index, Math.max(0, clamped - entry.start));
    }
  };

  const handleExportVideo = async () => {
    if (isExporting || !canvasRef.current || timeline.length === 0) return;
    stopPlayback();
    setExportNotice(null);

    if (typeof MediaRecorder === 'undefined') {
      setExportNotice('Your browser does not support video recording. Try Chrome or Edge.');
      return;
    }

    const canvas = canvasRef.current;
    audioEngine.ensureContext();
    setIsExporting(true);
    setExportProgress(0);

    try {
      const videoStream = canvas.captureStream(30);
      const audioStream = audioEngine.getRecordingStream();
      const combined = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks(),
      ]);

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const recorder = new MediaRecorder(
        combined,
        mimeType ? { mimeType, videoBitsPerSecond: 4_500_000 } : undefined
      );

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const finished = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
        };
      });

      drawAtTime(0, 0);
      recorder.start(250);
      audioEngine.startMusic(episode.musicMood);

      let recTime = 0;
      let lastIdx = -1;
      let prevNow = performance.now();

      await new Promise<void>((resolve) => {
        const recordTick = (now: number) => {
          const dt = Math.min(0.08, (now - prevNow) / 1000);
          prevNow = now;
          recTime += dt;

          if (recTime >= totalDuration) {
            setExportProgress(100);
            resolve();
            return;
          }

          drawAtTime(recTime);
          setCurrentTime(recTime);
          setExportProgress(Math.min(99, Math.round((recTime / totalDuration) * 100)));

          const active = findSceneAtTime(recTime);
          if (active.index !== lastIdx) {
            lastIdx = active.index;
            onSelectScene(active.entry.scene.id);
            triggerSceneAudio(active.index, 0);
          }
          requestAnimationFrame(recordTick);
        };
        requestAnimationFrame(recordTick);
      });

      audioEngine.stopAll();
      recorder.stop();
      const blob = await finished;
      downloadBlob(
        blob,
        `${sanitizeFilename(episode.title)}-${episode.format === '9:16' ? 'short' : 'video'}.webm`
      );
      setExportNotice('3D Roblox video downloaded (.webm) — ready to upload to YouTube!');
    } catch (err) {
      console.error('Export failed:', err);
      setExportNotice('Export interrupted. Please keep the tab open and try again.');
    } finally {
      audioEngine.stopAll();
      setIsExporting(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* 3D WebGL Stage Canvas Container */}
      <div className="relative flex-1 min-h-[380px] flex items-center justify-center bg-[#07090D] border border-white/[0.08] rounded-xl overflow-hidden p-4">
        <div
          className={`relative flex items-center justify-center rounded-lg overflow-hidden shadow-2xl border border-white/10 ${
            isVertical ? 'h-full max-h-[600px] aspect-[9/16]' : 'w-full max-w-[760px] aspect-[16/9]'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={canvasWidth}
            height={canvasHeight}
            onClick={handleTogglePlay}
            className="w-full h-full block cursor-pointer"
          />

          {!isPlaying && !isExporting && (
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label="Play preview"
              className="absolute inset-0 flex items-center justify-center bg-black/10 hover:bg-black/20 transition-colors cursor-pointer group"
            >
              <span className="w-16 h-16 rounded-full bg-[#FF5A1F] text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                <Play className="w-7 h-7 fill-white ml-1" />
              </span>
            </button>
          )}

          {isExporting && (
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between px-3 py-2 rounded-lg bg-black/80 text-white text-xs font-medium">
              <span className="flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5A1F]" />
                Recording 3D video…
              </span>
              <span className="font-mono tabular-nums">{exportProgress}%</span>
            </div>
          )}
        </div>
      </div>

      {/* Transport & Scrubber */}
      <div className="mt-3 px-4 py-3.5 rounded-xl bg-[#121721] border border-white/[0.08] space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono tabular-nums text-slate-200">
              {formatTimecode(currentTime)}{' '}
              <span className="text-slate-500">/ {formatTimecode(totalDuration)}</span>
            </span>
            <span className="truncate max-w-[60%]">
              3D Stage · {episode.scenes.length} scenes · {voicedCount}/{episode.scenes.length} voiced · {episode.format}
            </span>
          </div>

          <div className="relative flex items-center gap-1 h-2.5">
            {timeline.map((item) => {
              const widthPct =
                totalDuration > 0 ? (item.duration / totalDuration) * 100 : 100 / timeline.length;
              const isSelected = item.scene.id === activeSceneId;
              const playedPct =
                currentTime <= item.start
                  ? 0
                  : currentTime >= item.end
                    ? 100
                    : ((currentTime - item.start) / item.duration) * 100;
              return (
                <button
                  key={item.scene.id}
                  type="button"
                  onClick={() => handleScrub(item.start + 0.05)}
                  style={{ width: `${widthPct}%` }}
                  title={`Scene ${item.scene.order}: ${item.scene.heading}`}
                  className={`relative h-full rounded-sm overflow-hidden transition-opacity ${
                    isSelected ? 'bg-white/20 ring-1 ring-[#FF5A1F]' : 'bg-white/10 hover:bg-white/15'
                  }`}
                >
                  <div className="h-full bg-[#FF5A1F]" style={{ width: `${playedPct}%` }} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
              {isPlaying ? 'Pause' : 'Play preview'}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              disabled={isExporting}
              aria-label="Restart episode"
              className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onGenerateAllVoices(voicedCount >= episode.scenes.length)}
              disabled={isGeneratingVoices || isExporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-50 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingVoices ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              {isGeneratingVoices
                ? 'Voicing…'
                : voicedCount < episode.scenes.length
                  ? 'Voice all scenes'
                  : 'Re-voice all'}
            </button>

            <button
              type="button"
              onClick={() =>
                downloadBlob(
                  new Blob([buildSrt(episode)], { type: 'text/plain;charset=utf-8' }),
                  `${sanitizeFilename(episode.title)}.srt`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              SRT
            </button>

            <button
              type="button"
              onClick={() =>
                downloadBlob(
                  new Blob([buildScriptText(episode)], { type: 'text/plain;charset=utf-8' }),
                  `${sanitizeFilename(episode.title)}-script.txt`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Script
            </button>

            <button
              type="button"
              onClick={() => void handleExportVideo()}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-white disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              {isExporting ? `Exporting ${exportProgress}%` : 'Export video'}
            </button>
          </div>
        </div>

        {exportNotice && (
          <p className="text-xs text-slate-300 pt-1 border-t border-white/[0.06]">{exportNotice}</p>
        )}
      </div>
    </div>
  );
}
