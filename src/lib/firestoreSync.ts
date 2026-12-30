import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { Episode } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

// Blueprint-synchronized constants (mirroring firebase-blueprint.json)
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_DISPLAY_NAME = 80;
const MAX_EMAIL = 200;
const MAX_PHOTO_URL = 500;
const MAX_TITLE = 120;
const MAX_TOWN_RULE = 400;
const MAX_PREMISE = 500;
const MAX_TONE = 80;
const MAX_VOICE_STYLE = 240;
const MAX_CHARACTERS = 16;
const MAX_SCENES = 20;

const ALLOWED_FORMATS = new Set(['9:16', '16:9']);
const ALLOWED_MOODS = new Set(['suspense', 'mystery', 'emotional', 'upbeat', 'dramatic', 'none']);
const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const ALLOWED_CAPTIONS = new Set([
  'single_yellow',
  'bold_yellow',
  'creator_orange',
  'clean_white',
  'neon_mint',
]);
const ALLOWED_PROVIDERS = new Set(['google.com', 'apple.com', 'password']);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return ID_REGEX.test(cleaned) && cleaned.length > 0 ? cleaned : `ep-${Date.now()}`;
}

function clip(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen) || fallback;
}

function normalizeProvider(user: User): 'google.com' | 'apple.com' | 'password' {
  const first = user.providerData[0]?.providerId;
  if (first && ALLOWED_PROVIDERS.has(first)) {
    return first as 'google.com' | 'apple.com' | 'password';
  }
  return 'password';
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.emailVerified || !ID_REGEX.test(user.uid)) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  const displayName = clip(
    user.displayName || user.email?.split('@')[0] || 'Creator',
    'Creator',
    MAX_DISPLAY_NAME
  );
  const photoURL = user.photoURL ? user.photoURL.slice(0, MAX_PHOTO_URL) : undefined;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email: clip(user.email || '', '', MAX_EMAIL),
        provider: normalizeProvider(user),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) patch.photoURL = photoURL;
      await updateDoc(ref, patch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function loadUserEpisodes(user: User): Promise<Episode[]> {
  if (!ID_REGEX.test(user.uid)) return [];
  const colPath = `users/${user.uid}/episodes`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'episodes'),
      where('ownerId', '==', user.uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAt =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString();
      const updatedAt =
        data.updatedAt instanceof Timestamp
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString();
      return {
        id: String(data.id || d.id),
        title: String(data.title || 'Untitled Episode'),
        townRule: String(data.townRule || ''),
        premise: String(data.premise || ''),
        tone: String(data.tone || 'Dramatic twist'),
        format: data.format === '16:9' ? '16:9' : '9:16',
        musicMood: ALLOWED_MOODS.has(data.musicMood) ? data.musicMood : 'suspense',
        musicVolume: typeof data.musicVolume === 'number' ? data.musicVolume : 0.18,
        voiceName: ALLOWED_VOICES.has(data.voiceName) ? data.voiceName : 'Puck',
        voiceStyle: String(data.voiceStyle || ''),
        captionStyle: ALLOWED_CAPTIONS.has(data.captionStyle)
          ? data.captionStyle
          : 'single_yellow',
        characters: Array.isArray(data.characters) ? data.characters : [],
        scenes: Array.isArray(data.scenes) ? data.scenes : [],
        youtubeKit: data.youtubeKit || {
          titles: [String(data.title || 'Untitled Episode')],
          description: '',
          tags: ['roblox', 'in this town', 'shorts'],
          pinnedComment: 'What would you do in this town?',
          thumbnailText: 'NEW RULE!',
          thumbnailSubtext: 'IN THIS TOWN...',
          thumbnailBackdrop: 'midnight_mystery',
        },
        createdAt,
        updatedAt,
      } as Episode;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveUserEpisode(user: User, episode: Episode): Promise<void> {
  if (!user.emailVerified || !ID_REGEX.test(user.uid)) return;
  const safeId = sanitizeId(episode.id);
  const docPath = `users/${user.uid}/episodes/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'episodes', safeId);

  // Strip large base64 audio data URLs so Firestore docs remain fast & under 1MB
  const cleanScenes = episode.scenes.slice(0, MAX_SCENES).map((s) => {
    const { audioDataUrl: _drop, ...rest } = s;
    return JSON.parse(JSON.stringify(rest));
  });
  const cleanChars = episode.characters
    .slice(0, MAX_CHARACTERS)
    .map((c) => JSON.parse(JSON.stringify(c)));

  const baseFields = {
    title: clip(episode.title, 'Untitled Episode', MAX_TITLE),
    townRule: clip(episode.townRule, '', MAX_TOWN_RULE),
    premise: clip(episode.premise, '', MAX_PREMISE),
    tone: clip(episode.tone, 'Dramatic twist', MAX_TONE),
    format: ALLOWED_FORMATS.has(episode.format) ? episode.format : '9:16',
    musicMood: ALLOWED_MOODS.has(episode.musicMood) ? episode.musicMood : 'suspense',
    musicVolume: Math.max(0, Math.min(1, Number(episode.musicVolume) || 0.18)),
    voiceName: ALLOWED_VOICES.has(episode.voiceName) ? episode.voiceName : 'Puck',
    voiceStyle: clip(episode.voiceStyle, '', MAX_VOICE_STYLE),
    captionStyle: ALLOWED_CAPTIONS.has(episode.captionStyle)
      ? episode.captionStyle
      : 'single_yellow',
    characters: cleanChars,
    scenes: cleanScenes,
    youtubeKit: JSON.parse(JSON.stringify(episode.youtubeKit || {})),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: safeId,
        ownerId: user.uid,
        ...baseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...baseFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteUserEpisode(user: User, episodeId: string): Promise<void> {
  if (!ID_REGEX.test(user.uid)) return;
  const safeId = sanitizeId(episodeId);
  const docPath = `users/${user.uid}/episodes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'episodes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
