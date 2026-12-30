import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { BACKDROP_LIST } from '../data/presets';
import type { BackdropId, Episode, YouTubeKit } from '../types';
import { Roblox3DStage } from '../lib/roblox3dStage';
import { downloadBlob, formatTimecode, getSceneDuration, sanitizeFilename } from '../lib/exportUtils';

interface YouTubeKitViewProps {
  episode: Episode;
  onUpdateKit: (patch: Partial<YouTubeKit>) => void;
}

export function YouTubeKitView({ episode, onUpdateKit }: YouTubeKitViewProps) {
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<Roblox3DStage | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const chapterDescription = useMemo(() => {
    let cursor = 0;
    const chapters = episode.scenes.map((s) => {
      const line = `${formatTimecode(cursor)} ${s.heading}`;
      cursor += getSceneDuration(s);
      return line;
    });
    return `${episode.youtubeKit.description.trim()}\n\nChapters:\n${chapters.join('\n')}`;
  }, [episode.scenes, episode.youtubeKit.description]);

  useEffect(() => {
    const stage = new Roblox3DStage(1280, 720);
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = thumbCanvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    stage.renderThumbnail(canvas, episode);
  }, [episode]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleDownloadThumb = () => {
    const canvas = thumbCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, `${sanitizeFilename(episode.title)}-thumbnail.png`);
    }, 'image/png');
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-6 space-y-8">
      <div className="pb-5 border-b border-white/[0.08]">
        <p className="text-xs text-slate-400">
          Packaging · {episode.format === '9:16' ? 'YouTube Shorts' : 'YouTube Video'}
        </p>
        <h2 className="font-display text-2xl font-bold text-white mt-1">YouTube upload kit</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live Thumbnail Studio */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-xl overflow-hidden bg-[#121721] border border-white/[0.08]">
            <canvas
              ref={thumbCanvasRef}
              width={1280}
              height={720}
              className="w-full h-auto block"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#121721] border border-white/[0.08] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-slate-400" htmlFor="thumb-sub">
                  Top banner text
                </label>
                <input
                  id="thumb-sub"
                  type="text"
                  value={episode.youtubeKit.thumbnailSubtext}
                  onChange={(e) => onUpdateKit({ thumbnailSubtext: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-slate-400" htmlFor="thumb-main">
                  Headline hook
                </label>
                <input
                  id="thumb-main"
                  type="text"
                  value={episode.youtubeKit.thumbnailText}
                  onChange={(e) => onUpdateKit({ thumbnailText: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs text-slate-400">Thumbnail backdrop</span>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {BACKDROP_LIST.map((b) => {
                  const active = episode.youtubeKit.thumbnailBackdrop === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onUpdateKit({ thumbnailBackdrop: b.id as BackdropId })}
                      className={`aspect-[16/10] rounded-md overflow-hidden border cursor-pointer ${
                        active ? 'border-[#FF5A1F] ring-1 ring-[#FF5A1F]' : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      <img
                        src={b.src}
                        alt={b.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadThumb}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download thumbnail (1280 × 720 PNG)
            </button>
          </div>
        </div>

        {/* Right: Titles, Description, Tags, Pinned Comment */}
        <div className="lg:col-span-6 space-y-5">
          {/* Titles */}
          <div className="space-y-2.5">
            <h3 className="font-display text-base font-semibold text-white">Title options</h3>
            <div className="space-y-2">
              {episode.youtubeKit.titles.map((title, idx) => (
                <div
                  key={`${title}-${idx}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#121721] border border-white/[0.08]"
                >
                  <p className="text-sm text-slate-100">{title}</p>
                  <button
                    type="button"
                    onClick={() => void copyText(`title-${idx}`, title)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === `title-${idx}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === `title-${idx}` ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">Description & chapters</h3>
              <button
                type="button"
                onClick={() => void copyText('desc', chapterDescription)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-slate-200 cursor-pointer"
              >
                {copiedKey === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'desc' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-300 leading-relaxed p-4 rounded-xl bg-[#121721] border border-white/[0.08]">
              {chapterDescription}
            </pre>
          </div>

          {/* Pinned comment */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">Pinned comment</h3>
              <button
                type="button"
                onClick={() => void copyText('comment', episode.youtubeKit.pinnedComment)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-slate-200 cursor-pointer"
              >
                {copiedKey === 'comment' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'comment' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-sm text-slate-200 p-4 rounded-xl bg-[#121721] border border-white/[0.08]">
              {episode.youtubeKit.pinnedComment}
            </p>
          </div>

          {/* SEO tags */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">YouTube tags</h3>
              <button
                type="button"
                onClick={() => void copyText('tags', episode.youtubeKit.tags.join(', '))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs text-slate-200 cursor-pointer"
              >
                {copiedKey === 'tags' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'tags' ? 'Copied' : 'Copy tags'}
              </button>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed p-4 rounded-xl bg-[#121721] border border-white/[0.08]">
              {episode.youtubeKit.tags.join(', ')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
