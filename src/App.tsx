import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { Loader2, LogOut, RefreshCw, UserRound, Wand2 } from 'lucide-react';
import {
  BACKDROP_LIST,
  CAPTION_STYLES,
  MUSIC_MOOD_OPTIONS,
  QUICK_IDEAS,
  STARTER_EPISODES,
  TONE_OPTIONS,
  VIDEO_STYLE_OPTIONS,
  VOICE_OPTIONS,
} from './data/presets';
import type {
  BackdropId,
  CaptionStyle,
  Episode,
  MusicMood,
  StoryIdea,
  StoryScene,
  VideoFormat,
  VideoStyle,
  VoiceName,
  YouTubeKit,
} from './types';
import { audioEngine } from './lib/audioEngine';
import { loadSavedEpisodes, persistEpisodes, slugifyId } from './lib/exportUtils';
import { VideoPlayer } from './components/VideoPlayer';
import { SceneInspector } from './components/SceneInspector';
import { StoryboardView } from './components/StoryboardView';
import { YouTubeKitView } from './components/YouTubeKitView';
import { auth } from './lib/firebase';
import {
  deleteUserEpisode,
  loadUserEpisodes,
  saveUserEpisode,
  syncUserProfile,
} from './lib/firestoreSync';
import { AuthModal } from './components/AuthModal';
import { LibraryView } from './components/LibraryView';

type NavTab = 'studio' | 'storyboard' | 'youtube' | 'library';

export default function App() {
  const [tab, setTab] = useState<NavTab>('studio');
  const [episodes, setEpisodes] = useState<Episode[]>(() => loadSavedEpisodes() || STARTER_EPISODES);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(
    () => (loadSavedEpisodes() || STARTER_EPISODES)[0].id
  );
  const activeEpisode = useMemo(
    () => episodes.find((e) => e.id === activeEpisodeId) || episodes[0],
    [episodes, activeEpisodeId]
  );

  const [activeSceneId, setActiveSceneId] = useState<string>(
    () => activeEpisode.scenes[0]?.id || ''
  );

  // Story Generator form state
  const [topicInput, setTopicInput] = useState('');
  const [genStyle, setGenStyle] = useState<VideoStyle>('rank_story');
  const [genFormat, setGenFormat] = useState<VideoFormat>('16:9');
  const [genTone, setGenTone] = useState<string>('Dramatic twist');
  const [genDurationSec, setGenDurationSec] = useState<number>(45);
  // Short videos (~5.2s/scene); long-form up to 9 min scales to ~9-10s/scene (max 60 scenes)
  const genSceneCount =
    genDurationSec <= 120
      ? Math.max(4, Math.min(24, Math.round(genDurationSec / 5.2)))
      : Math.max(24, Math.min(60, Math.round(genDurationSec / 9.2)));
  const formatGenLength = (sec: number) =>
    sec < 60
      ? `${sec}s`
      : sec % 60 === 0
        ? `${sec / 60}m`
        : `${Math.floor(sec / 60)}m ${sec % 60}s`;
  const [genBackdrop, setGenBackdrop] = useState<BackdropId>('rank_plaza');
  const [genVoice, setGenVoice] = useState<VoiceName>('Puck');
  const [protagonistName, setProtagonistName] = useState('');

  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);

  const [ideas, setIdeas] = useState<StoryIdea[]>(QUICK_IDEAS);
  const [isBrainstorming, setIsBrainstorming] = useState(false);

  const [voicingSceneId, setVoicingSceneId] = useState<string | null>(null);
  const [isGeneratingAllVoices, setIsGeneratingAllVoices] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [useBrowserVoice, setUseBrowserVoice] = useState(false);

  // Firebase Auth & Account Menu state
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);

  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Subscribe to Firebase Auth state & load user's synced episodes once signed in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (!user) return;

      try {
        if (user.emailVerified) {
          await syncUserProfile(user);
        }
        const remote = await loadUserEpisodes(user);
        if (remote.length > 0) {
          setEpisodes((prev) => {
            const byId = new Map<string, Episode>();
            remote.forEach((ep) => byId.set(ep.id, ep));
            prev.forEach((ep) => {
              if (!byId.has(ep.id)) byId.set(ep.id, ep);
            });
            return Array.from(byId.values());
          });
        }
      } catch (err) {
        console.warn('Cloud account sync skipped:', err);
      }
    });
    return unsubscribe;
  }, []);

  // Close account dropdown when clicking outside
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [accountMenuOpen]);

  // Keep activeSceneId aligned when switching episodes
  useEffect(() => {
    if (!activeEpisode.scenes.some((s) => s.id === activeSceneId)) {
      setActiveSceneId(activeEpisode.scenes[0]?.id || '');
    }
  }, [activeEpisode, activeSceneId]);

  // Persist episode library changes to localStorage
  useEffect(() => {
    persistEpisodes(episodes);
  }, [episodes]);

  // Debounced cloud sync of active episode for verified signed-in creators
  useEffect(() => {
    if (!authReady || !currentUser || !currentUser.emailVerified || !activeEpisode) return;
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      void saveUserEpisode(currentUser, activeEpisode).catch((err) => {
        console.warn('Episode cloud save skipped:', err);
      });
    }, 1500);
    return () => {
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    };
  }, [activeEpisode, authReady, currentUser]);

  const activeScene = useMemo(
    () => activeEpisode.scenes.find((s) => s.id === activeSceneId) || activeEpisode.scenes[0],
    [activeEpisode, activeSceneId]
  );

  const updateActiveEpisode = useCallback(
    (updater: (ep: Episode) => Episode) => {
      setEpisodes((prev) =>
        prev.map((ep) =>
          ep.id === activeEpisode.id
            ? { ...updater(ep), updatedAt: new Date().toISOString() }
            : ep
        )
      );
    },
    [activeEpisode.id]
  );

  const handleUpdateScene = useCallback(
    (updated: StoryScene) => {
      updateActiveEpisode((ep) => ({
        ...ep,
        scenes: ep.scenes.map((s) => (s.id === updated.id ? updated : s)),
      }));
    },
    [updateActiveEpisode]
  );

  const handleUpdateScenes = useCallback(
    (nextScenes: StoryScene[]) => {
      updateActiveEpisode((ep) => ({ ...ep, scenes: nextScenes }));
    },
    [updateActiveEpisode]
  );

  const handleUpdateKit = useCallback(
    (patch: Partial<YouTubeKit>) => {
      updateActiveEpisode((ep) => ({
        ...ep,
        youtubeKit: { ...ep.youtubeKit, ...patch },
      }));
    },
    [updateActiveEpisode]
  );

  const handleBrainstormIdeas = async () => {
    setIsBrainstorming(true);
    setStoryError(null);
    try {
      const res = await fetch('/api/generate-ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: genTone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate ideas.');
      if (Array.isArray(data.ideas) && data.ideas.length > 0) {
        setIdeas(data.ideas.slice(0, 6));
      }
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Failed to brainstorm ideas.');
    } finally {
      setIsBrainstorming(false);
    }
  };

  const handleGenerateEpisode = async (overrideTopic?: string) => {
    const prompt = (overrideTopic ?? topicInput).trim();
    if (!prompt) {
      setStoryError('Enter a town rule or pick an idea below first.');
      promptInputRef.current?.focus();
      return;
    }

    setIsGeneratingStory(true);
    setStoryError(null);
    setVoiceError(null);

    try {
      const res = await fetch('/api/generate-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: prompt,
          videoStyle: genStyle,
          format: genFormat,
          tone: genTone,
          sceneCount: genSceneCount,
          targetDurationSec: genDurationSec,
          preferredBackdrop: genBackdrop,
          protagonistName: protagonistName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Story generation failed.');

      const generated = data.episode;
      if (!generated || !Array.isArray(generated.scenes) || generated.scenes.length === 0) {
        throw new Error('The story returned no scenes. Please try again.');
      }

      const newEpisode: Episode = {
        id: slugifyId('ep'),
        title: generated.title || prompt.slice(0, 52),
        townRule: generated.townRule || prompt,
        premise: generated.premise || prompt,
        tone: genTone,
        videoStyle: genStyle,
        format: genFormat,
        musicMood: (generated.musicMood || 'suspense') as MusicMood,
        musicVolume: 0.26,
        voiceName: genVoice,
        voiceStyle: 'Fast-paced, dramatic YouTube Shorts storyteller with suspenseful pauses',
        captionStyle: 'single_yellow',
        characters: Array.isArray(generated.characters) ? generated.characters : [],
        scenes: generated.scenes.map((s: StoryScene, i: number) => ({
          ...s,
          id: s.id || slugifyId(`s${i + 1}`),
          order: i + 1,
        })),
        youtubeKit: {
          titles: generated.youtubeKit?.titles || [generated.title || prompt],
          description: generated.youtubeKit?.description || generated.townRule || '',
          tags: generated.youtubeKit?.tags || ['roblox', 'in this town', 'shorts'],
          pinnedComment: generated.youtubeKit?.pinnedComment || 'What would you do in this town?',
          thumbnailText: generated.youtubeKit?.thumbnailText || 'NEW RULE!',
          thumbnailSubtext: generated.youtubeKit?.thumbnailSubtext || 'IN THIS TOWN...',
          thumbnailBackdrop: generated.youtubeKit?.thumbnailBackdrop || genBackdrop,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      setEpisodes((prev) => [newEpisode, ...prev]);
      setActiveEpisodeId(newEpisode.id);
      setActiveSceneId(newEpisode.scenes[0]?.id || '');
      setTopicInput('');
      setTab('studio');
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Could not create episode.');
    } finally {
      setIsGeneratingStory(false);
    }
  };

  const computeEffectiveDuration = (
    rawDuration: number,
    rate = 1.0,
    detune = 0
  ) => {
    const speed = Math.max(0.7, Math.min(1.4, rate)) * Math.pow(2, detune / 1200);
    return rawDuration / speed;
  };

  const generateVoiceForScene = useCallback(
    async (scene: StoryScene, voice: VoiceName, style: string) => {
      const res = await fetch('/api/generate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: scene.narration,
          voice,
          style,
          engine: 'unlimited',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voiceover generation failed.');

      const dataUrl = `data:${data.mimeType || 'audio/mpeg'};base64,${data.audioBase64}`;
      const decoded = await audioEngine.decodeAudioUrl(dataUrl);
      const rate = typeof data.rate === 'number' ? data.rate : 1.0;
      const detune = typeof data.detune === 'number' ? data.detune : 0;
      const durationSec = decoded
        ? computeEffectiveDuration(decoded.duration, rate, detune)
        : scene.durationSec;

      updateActiveEpisode((ep) => ({
        ...ep,
        scenes: ep.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                audioDataUrl: dataUrl,
                audioDurationSec: durationSec,
                voiceUsed: voice,
                voiceEngine: 'unlimited',
                audioRate: rate,
                audioDetune: detune,
              }
            : s
        ),
      }));
    },
    [updateActiveEpisode]
  );

  const handleGenerateSingleVoice = async (sceneId: string) => {
    const target = activeEpisode.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    setVoicingSceneId(sceneId);
    setVoiceError(null);
    setVoiceNotice(null);
    try {
      await generateVoiceForScene(
        target,
        activeEpisode.voiceName,
        activeEpisode.voiceStyle
      );
      setVoiceNotice('Scene voiceover ready (free & unlimited).');
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice generation failed.');
    } finally {
      setVoicingSceneId(null);
    }
  };

  // Voices all scenes using the free unlimited neural storyteller engine with zero limits
  const handleGenerateAllVoices = async (force = false) => {
    const missing = force
      ? activeEpisode.scenes
      : activeEpisode.scenes.filter((s) => !s.audioDataUrl);
    if (missing.length === 0) return;

    setIsGeneratingAllVoices(true);
    setVoiceError(null);
    setVoiceNotice(null);

    try {
      const batchSize = 10;
      let totalVoiced = 0;

      for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize);
        if (missing.length > batchSize) {
          setVoiceNotice(
            `Voicing scenes ${i + 1}–${Math.min(i + batchSize, missing.length)} of ${missing.length} (free & unlimited)...`
          );
        }

        const res = await fetch('/api/generate-episode-scenes-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scenes: batch.map((s) => ({ id: s.id, text: s.narration })),
            voice: activeEpisode.voiceName,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Voice generation failed.');

        const clips: {
          id: string;
          audioBase64: string;
          mimeType?: string;
          rate?: number;
          detune?: number;
        }[] = Array.isArray(data.clips) ? data.clips : [];

        const updates = new Map<
          string,
          { dataUrl: string; durationSec: number; rate: number; detune: number }
        >();

        for (const clip of clips) {
          const dataUrl = `data:${clip.mimeType || 'audio/mpeg'};base64,${clip.audioBase64}`;
          const decoded = await audioEngine.decodeAudioUrl(dataUrl);
          const rate = typeof clip.rate === 'number' ? clip.rate : 1.0;
          const detune = typeof clip.detune === 'number' ? clip.detune : 0;
          if (decoded) {
            updates.set(clip.id, {
              dataUrl,
              durationSec: computeEffectiveDuration(decoded.duration, rate, detune),
              rate,
              detune,
            });
          }
        }

        totalVoiced += updates.size;
        updateActiveEpisode((ep) => ({
          ...ep,
          scenes: ep.scenes.map((s) => {
            const u = updates.get(s.id);
            if (!u) return s;
            return {
              ...s,
              audioDataUrl: u.dataUrl,
              audioDurationSec: u.durationSec,
              voiceUsed: ep.voiceName,
              voiceEngine: 'unlimited',
              audioRate: u.rate,
              audioDetune: u.detune,
            };
          }),
        }));
      }

      setVoiceNotice(
        `Voiced all ${totalVoiced} scenes (free & unlimited) — ready to play and export!`
      );
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice generation failed.');
    } finally {
      setVoicingSceneId(null);
      setIsGeneratingAllVoices(false);
    }
  };

  const handleNewEpisodeClick = () => {
    setTab('studio');
    window.setTimeout(() => {
      promptInputRef.current?.focus();
    }, 60);
  };

  const handleDuplicateEpisode = (id: string) => {
    const src = episodes.find((e) => e.id === id);
    if (!src) return;
    const copy: Episode = {
      ...src,
      id: slugifyId('ep'),
      title: `${src.title} (copy)`,
      isStarter: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setEpisodes((prev) => [copy, ...prev]);
    setActiveEpisodeId(copy.id);
    setActiveSceneId(copy.scenes[0]?.id || '');
  };

  const handleDeleteEpisode = (id: string) => {
    if (episodes.length <= 1) return;
    const remaining = episodes.filter((e) => e.id !== id);
    setEpisodes(remaining);
    if (activeEpisodeId === id) {
      setActiveEpisodeId(remaining[0].id);
      setActiveSceneId(remaining[0].scenes[0]?.id || '');
    }
    if (currentUser && currentUser.emailVerified) {
      void deleteUserEpisode(currentUser, id).catch((err) => {
        console.warn('Cloud delete skipped:', err);
      });
    }
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    try {
      await signOut(auth);
      setAccountNotice(null);
    } catch (err) {
      console.warn('Sign out failed:', err);
    }
  };

  const handleResendVerification = async () => {
    if (!currentUser) return;
    try {
      await sendEmailVerification(currentUser);
      setAccountNotice('Verification email sent. Check your inbox and reload once verified.');
    } catch (err) {
      setAccountNotice(
        err instanceof Error ? err.message : 'Could not send verification email right now.'
      );
    }
  };

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'studio', label: 'Studio' },
    { id: 'storyboard', label: 'Storyboard' },
    { id: 'youtube', label: 'YouTube Kit' },
    { id: 'library', label: 'Library' },
  ];

  const userInitial = (
    currentUser?.displayName ||
    currentUser?.email ||
    'U'
  )
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex flex-col">
      {/* Clean 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 px-4 md:px-8 flex items-center justify-between gap-6 bg-[#0B0E14] border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setTab('studio')}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          TownCut
        </button>

        <nav className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#FF5A1F]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {currentUser ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-lg bg-[#121721] hover:bg-[#19202e] border border-white/[0.1] text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[#FF5A1F]/25 text-[#FFB08E] flex items-center justify-center text-[11px] font-bold">
                    {userInitial}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {currentUser.displayName || currentUser.email?.split('@')[0] || 'Account'}
                </span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#121721] border border-white/[0.12] shadow-2xl p-3 space-y-2.5 z-40">
                  <div className="pb-2 border-b border-white/[0.08]">
                    <p className="text-xs font-semibold text-white truncate">
                      {currentUser.displayName || 'Creator'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {currentUser.email}
                    </p>
                  </div>

                  {!currentUser.emailVerified && (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-2 space-y-1.5">
                      <p className="text-[11px] text-amber-100 leading-snug">
                        Verify your email to turn on cloud episode sync.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleResendVerification()}
                        className="text-[11px] font-semibold text-amber-200 hover:text-white cursor-pointer"
                      >
                        Resend verification email
                      </button>
                    </div>
                  )}

                  {accountNotice && (
                    <p className="text-[11px] text-emerald-200 leading-snug">{accountNotice}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full inline-flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthModalMode('signin');
                setAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#121721] hover:bg-[#19202e] border border-white/[0.1] text-slate-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <UserRound className="w-3.5 h-3.5" />
              Sign in
            </button>
          )}

          <button
            type="button"
            onClick={handleNewEpisodeClick}
            className="px-4 py-2 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            New episode
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1">
        {tab === 'studio' && (
          <div className="max-w-[1480px] mx-auto px-4 md:px-6 py-5 space-y-5">
            {/* Compact Episode Context Bar */}
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white text-balance">
                  {activeEpisode.title}
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  {activeEpisode.townRule}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <label className="flex items-center gap-1.5">
                  Format
                  <select
                    value={activeEpisode.format}
                    onChange={(e) =>
                      updateActiveEpisode((ep) => ({
                        ...ep,
                        format: e.target.value as VideoFormat,
                      }))
                    }
                    className="bg-[#121721] border border-white/[0.1] rounded-md px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="9:16">Shorts 9:16</option>
                    <option value="16:9">Video 16:9</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  Music
                  <select
                    value={activeEpisode.musicMood}
                    onChange={(e) =>
                      updateActiveEpisode((ep) => ({
                        ...ep,
                        musicMood: e.target.value as MusicMood,
                      }))
                    }
                    className="bg-[#121721] border border-white/[0.1] rounded-md px-2 py-1 text-xs text-slate-100"
                  >
                    {MUSIC_MOOD_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  Captions
                  <select
                    value={activeEpisode.captionStyle}
                    onChange={(e) =>
                      updateActiveEpisode((ep) => ({
                        ...ep,
                        captionStyle: e.target.value as CaptionStyle,
                      }))
                    }
                    className="bg-[#121721] border border-white/[0.1] rounded-md px-2 py-1 text-xs text-slate-100"
                  >
                    {CAPTION_STYLES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  Voice
                  <select
                    value={activeEpisode.voiceName}
                    onChange={(e) =>
                      updateActiveEpisode((ep) => ({
                        ...ep,
                        voiceName: e.target.value as VoiceName,
                      }))
                    }
                    className="bg-[#121721] border border-white/[0.1] rounded-md px-2 py-1 text-xs text-slate-100"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>

                <span className="text-[11px] text-emerald-300 font-medium whitespace-nowrap">
                  Free voice
                </span>
              </div>
            </div>

            {voiceError && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-100">
                <span>{voiceError}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {!useBrowserVoice && (
                    <button
                      type="button"
                      onClick={() => setUseBrowserVoice(true)}
                      className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-50 font-medium cursor-pointer"
                    >
                      Use browser voice preview
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setVoiceError(null)}
                    className="px-2 py-1 text-amber-200/80 hover:text-white cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {voiceNotice && !voiceError && (
              <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200">
                <span>{voiceNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoiceNotice(null)}
                  className="text-emerald-200/80 hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* 3-Column Studio Workbench */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left Column: AI Episode Creator */}
              <aside className="lg:col-span-3 bg-[#121721] border border-white/[0.08] rounded-xl p-4 space-y-4 h-full overflow-y-auto max-h-[760px]">
                <div className="pb-3 border-b border-white/[0.07]">
                  <h2 className="font-display text-base font-semibold text-white">
                    Create episode
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Describe an "In this town..." rule and build the full script, scenes, and YouTube kit.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] text-slate-400">Video style</span>
                  <div className="grid grid-cols-3 gap-1">
                    {VIDEO_STYLE_OPTIONS.map((st) => {
                      const active = genStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setGenStyle(st.id);
                            setGenFormat(st.defaultFormat);
                            setGenBackdrop(st.defaultBackdrop);
                            setGenTone(st.defaultTone);
                          }}
                          className={`px-1.5 py-1.5 rounded-lg border text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#FF5A1F]/20 border-[#FF5A1F] text-white'
                              : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-white'
                          }`}
                        >
                          <p className="text-[11px] font-semibold leading-tight">{st.label}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="town-topic" className="text-xs font-medium text-slate-300">
                    Town rule or story idea
                  </label>
                  <textarea
                    ref={promptInputRef}
                    id="town-topic"
                    rows={3}
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="In this town, every time you jump you lose $100..."
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">Format</label>
                    <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#0B0E14] border border-white/[0.08]">
                      {(['9:16', '16:9'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setGenFormat(fmt)}
                          className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            genFormat === fmt ? 'bg-[#1F2736] text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label className="text-slate-400" htmlFor="gen-length">Length</label>
                      <span className="font-mono tabular-nums text-slate-200">{formatGenLength(genDurationSec)} ({genSceneCount} sc)</span>
                    </div>
                    <input
                      id="gen-length"
                      type="range"
                      min={20}
                      max={540}
                      step={10}
                      value={genDurationSec}
                      onChange={(e) => setGenDurationSec(Number(e.target.value))}
                      className="w-full accent-[#FF5A1F] cursor-pointer mt-1.5"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {[
                    { label: '30s', sec: 30 },
                    { label: '1m', sec: 60 },
                    { label: '3m', sec: 180 },
                    { label: '5m', sec: 300 },
                    { label: '9m', sec: 540 },
                  ].map((preset) => (
                    <button
                      key={preset.sec}
                      type="button"
                      onClick={() => setGenDurationSec(preset.sec)}
                      className={`flex-1 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                        genDurationSec === preset.sec
                          ? 'bg-[#FF5A1F]/15 border-[#FF5A1F]/50 text-[#FF9068]'
                          : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-white hover:border-white/[0.16]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">Tone</label>
                    <select
                      value={genTone}
                      onChange={(e) => setGenTone(e.target.value)}
                      className="w-full px-2 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
                    >
                      {TONE_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">Narrator</label>
                    <select
                      value={genVoice}
                      onChange={(e) => setGenVoice(e.target.value as VoiceName)}
                      className="w-full px-2 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400" htmlFor="hero-name">
                      Hero name
                    </label>
                    <input
                      id="hero-name"
                      type="text"
                      value={protagonistName}
                      onChange={(e) => setProtagonistName(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] focus:border-[#FF5A1F] focus:outline-none text-xs text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">Opening set</label>
                    <select
                      value={genBackdrop}
                      onChange={(e) => setGenBackdrop(e.target.value as BackdropId)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100"
                    >
                      {BACKDROP_LIST.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGenerateEpisode()}
                  disabled={isGeneratingStory}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FF5A1F] hover:bg-[#e84c14] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isGeneratingStory ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4" />
                  )}
                  {isGeneratingStory ? 'Writing episode…' : 'Generate episode'}
                </button>

                {storyError && (
                  <p className="text-xs text-red-400 leading-relaxed">{storyError}</p>
                )}

                {/* Viral Idea Brainstormer */}
                <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">Story starters</span>
                    <button
                      type="button"
                      onClick={() => void handleBrainstormIdeas()}
                      disabled={isBrainstorming}
                      className="inline-flex items-center gap-1 text-xs text-[#FF8657] hover:text-[#FFA380] disabled:opacity-50 cursor-pointer"
                    >
                      {isBrainstorming ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      Fresh ideas
                    </button>
                  </div>

                  <div className="space-y-2">
                    {ideas.map((idea, idx) => (
                      <button
                        key={`${idea.title}-${idx}`}
                        type="button"
                        onClick={() => {
                          setTopicInput(idea.hook);
                          setGenBackdrop(idea.backdrop);
                          setGenTone(idea.tone);
                        }}
                        className="w-full text-left p-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#171E2B] border border-white/[0.06] hover:border-white/[0.16] transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-white">{idea.title}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{idea.townRule}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </aside>

              {/* Center Column: Animated Blocky-Town Video Preview & Export */}
              <section className="lg:col-span-6 flex flex-col">
                <VideoPlayer
                  episode={activeEpisode}
                  activeSceneId={activeScene?.id || ''}
                  onSelectScene={setActiveSceneId}
                  onGenerateAllVoices={(force) => void handleGenerateAllVoices(force)}
                  isGeneratingVoices={isGeneratingAllVoices}
                  useBrowserVoice={useBrowserVoice}
                />
              </section>

              {/* Right Column: Active Scene Inspector */}
              <aside className="lg:col-span-3">
                {activeScene && (
                  <SceneInspector
                    scene={activeScene}
                    characters={activeEpisode.characters}
                    voiceName={activeEpisode.voiceName}
                    townRule={activeEpisode.townRule}
                    onUpdateScene={handleUpdateScene}
                    onGenerateVoice={(id) => void handleGenerateSingleVoice(id)}
                    isGeneratingVoice={voicingSceneId === activeScene.id}
                  />
                )}
              </aside>
            </div>
          </div>
        )}

        {tab === 'storyboard' && (
          <StoryboardView
            episode={activeEpisode}
            activeSceneId={activeScene?.id || ''}
            onSelectScene={(id, switchToStudio) => {
              setActiveSceneId(id);
              if (switchToStudio) setTab('studio');
            }}
            onUpdateScenes={handleUpdateScenes}
            onGenerateVoice={(id) => void handleGenerateSingleVoice(id)}
            onGenerateAllVoices={() => void handleGenerateAllVoices()}
            voicingSceneId={voicingSceneId}
            isGeneratingVoices={isGeneratingAllVoices}
          />
        )}

        {tab === 'youtube' && (
          <YouTubeKitView episode={activeEpisode} onUpdateKit={handleUpdateKit} />
        )}

        {tab === 'library' && (
          <LibraryView
            episodes={episodes}
            activeEpisodeId={activeEpisode.id}
            onOpenEpisode={(id) => {
              setActiveEpisodeId(id);
              const target = episodes.find((e) => e.id === id);
              if (target?.scenes[0]) setActiveSceneId(target.scenes[0].id);
              setTab('studio');
            }}
            onDuplicateEpisode={handleDuplicateEpisode}
            onDeleteEpisode={handleDeleteEpisode}
            onNewEpisode={handleNewEpisodeClick}
          />
        )}
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
      />
    </div>
  );
}
