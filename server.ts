import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { synthesizeEdgeNeuralSpeech } from './serverEdgeTts.ts';
import {
  buildFallbackEpisode,
  buildFallbackIdeas,
  buildFallbackRewrite,
} from './serverStoryBuilder.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client for text/structured generation
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const ALLOWED_BACKDROPS = new Set([
  'day_street',
  'midnight_mystery',
  'mansion_sunset',
  'school_hallway',
  'diner_neon',
  'rooftop_storm',
  'rank_plaza',
]);

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenced?.[1]) return fenced[1].trim();
  const brace = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (brace?.[1]) return brace[1].trim();
  return trimmed;
}

function formatApiError(
  err: unknown,
  context: 'text' | 'voice' = 'text'
): {
  status: number;
  code: string;
  message: string;
  retryIn?: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      code: 'missing_key',
      message: 'GEMINI_API_KEY is missing. Please add it in Settings > Secrets.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      code: 'auth_error',
      message: 'Your Gemini API key could not be verified. Please check it in Settings > Secrets.',
    };
  }
  if (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    /high demand|overloaded|temporarily unavailable/i.test(msg)
  ) {
    return {
      status: 503,
      code: 'service_busy',
      message: 'The story writer is briefly busy right now. Please try again in a few seconds.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit exceeded')) {
    const retryMatch = msg.match(/retry in\s+([0-9hms]+)/i);
    const retryIn = retryMatch?.[1];
    const isDaily = /per day/i.test(msg);
    const tip =
      context === 'voice'
        ? 'Voiceovers always run free and unlimited with no API key needed.'
        : 'Wait for your free-tier quota to reset, or upgrade your key in Settings > Secrets. Starter templates and free voiceovers still work anytime.';
    const message = isDaily
      ? `Daily free-tier Gemini limit reached${retryIn ? `. Retry in ${retryIn}` : ''}. ${tip}`
      : `Rate limit reached${retryIn ? `. Please wait ${retryIn}` : ''}. ${tip}`;
    return {
      status: 429,
      code: isDaily ? 'rate_limit_daily' : 'rate_limit_minute',
      message,
      retryIn,
    };
  }
  return {
    status: 500,
    code: 'api_error',
    message: msg || 'Something went wrong while calling Gemini.',
  };
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    /high demand|overloaded|temporarily unavailable|ECONNRESET|fetch failed/i.test(msg)
  );
}

async function runWithTransientRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isTransientError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const TEXT_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-helium',
];
const modelCooldownUntil = new Map<string, number>();

function isRateLimitError(err: unknown): { hit: boolean; daily: boolean } {
  const msg = err instanceof Error ? err.message : String(err);
  const hit =
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    /rate limit/i.test(msg);
  return { hit, daily: /per day/i.test(msg) };
}

async function callTextModelWithFallback(options: {
  system_instruction: string;
  input: string;
  response_format: Record<string, unknown>;
}): Promise<{ text: string; modelUsed: string }> {
  const now = Date.now();
  const candidates = TEXT_MODEL_CHAIN.filter(
    (m) => (modelCooldownUntil.get(m) || 0) <= now
  );
  const order = candidates.length > 0 ? candidates : TEXT_MODEL_CHAIN;

  let lastErr: unknown = new Error('No story models available right now.');
  for (const model of order) {
    try {
      const interaction = await runWithTransientRetry(
        () =>
          ai.interactions.create({
            model,
            system_instruction: options.system_instruction,
            input: options.input,
            store: false,
            response_format: options.response_format as never,
          }),
        1
      );
      if (interaction.output_text) {
        return { text: interaction.output_text, modelUsed: model };
      }
      lastErr = new Error(`${model} returned an empty response.`);
    } catch (err) {
      lastErr = err;
      const rl = isRateLimitError(err);
      if (rl.hit) {
        // Put exhausted models on cooldown so future requests skip them immediately
        modelCooldownUntil.set(
          model,
          Date.now() + (rl.daily ? 30 * 60_000 : 45_000)
        );
      } else if (isTransientError(err)) {
        modelCooldownUntil.set(model, Date.now() + 25_000);
      }
      console.warn(
        `story-router skipping ${model}: ${
          rl.hit ? (rl.daily ? 'daily quota' : 'minute quota') : 'transient error'
        }`
      );
    }
  }
  throw lastErr;
}

function clampString(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const clean = value.trim();
  return clean.length > 0 ? clean.slice(0, maxLen) : fallback;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Generate a complete Roblox "In This Town" episode script, characters, storyboard & YouTube Kit
app.post('/api/generate-story', async (req, res) => {
  try {
    const topic = clampString(req.body?.topic, '', 320);
    if (!topic) {
      res.status(400).json({ error: 'Please enter a town rule or story idea.' });
      return;
    }

    const format = req.body?.format === '16:9' ? '16:9' : '9:16';
    const rawStyle = String(req.body?.videoStyle || 'misty_horror');
    const videoStyle =
      rawStyle === 'funny_chaos' || rawStyle === 'rank_story' ? rawStyle : 'misty_horror';
    const tone = clampString(req.body?.tone, 'Dramatic twist', 60);
    const targetDurationRaw = Number(req.body?.targetDurationSec);
    const sceneCountRaw = Number(req.body?.sceneCount);
    const targetDurationSec = Number.isFinite(targetDurationRaw)
      ? Math.max(20, Math.min(540, Math.round(targetDurationRaw)))
      : Number.isFinite(sceneCountRaw)
        ? Math.max(20, Math.min(540, Math.round(sceneCountRaw * 6.5)))
        : 45;
    const defaultSceneCount =
      targetDurationSec <= 120
        ? Math.round(targetDurationSec / 5.2)
        : Math.round(targetDurationSec / 9.2);
    const sceneCount = Number.isFinite(sceneCountRaw)
      ? Math.max(4, Math.min(60, Math.round(sceneCountRaw)))
      : Math.max(4, Math.min(60, defaultSceneCount));
    const avgSecPerScene = Math.max(4.0, Math.min(12.0, targetDurationSec / sceneCount));
    const defaultBackdrop = videoStyle === 'rank_story' ? 'rank_plaza' : videoStyle === 'funny_chaos' ? 'day_street' : 'midnight_mystery';
    const preferredBackdrop = ALLOWED_BACKDROPS.has(req.body?.preferredBackdrop)
      ? String(req.body.preferredBackdrop)
      : defaultBackdrop;
    const protagonistName = clampString(req.body?.protagonistName, '', 30);

    const styleGuidance =
      videoStyle === 'funny_chaos'
        ? 'STYLE: Funny Chaos (exaggerated comedy meme Roblox story). Make dad/boss/rival characters huge and muscular using bodyBuild="buff" (add accessory="chain" on bosses) and make nervous kids bodyBuild="tiny" or "normal". Put punchy 1-word uppercase titleTag labels on almost every scene (like "DAD", "BOSS", "PANIC", "RUN", "OOPS", "WIN"). Keep the humor absurd, snappy, and hilarious.'
        : videoStyle === 'rank_story'
          ? 'STYLE: Rank Story (sunny town with a giant glowing "The Ranker" machine and rainbow rank lanes). Use backdrop="rank_plaza" for main square scenes. Give every character a circular rank pill overheadTag formatted strictly as "<LETTER> <NUMBER>" like "S 2", "A 412", "B 88", "C 908", "F 3412", or "? ?". Use overheadColor="gold" for S, "purple" for A/special, "blue" for B, "green" for C, "red" for F/danger. Use expression="wavy" for nervous/confused hero moments.'
          : 'STYLE: Misty Mystery Story. Favor backdrop="midnight_mystery" with atmospheric weather="fog", "rain", or "water" (flooding), crowd=true for shocked town reaction shots, and outfits like "striped_sweater" or hairStyle="alien_hood" for quirky heroes.';

    const systemInstruction = [
      'You are an elite viral YouTube Shorts & Roblox storytelling director who writes "In this town..." stories that get millions of views.',
      'Your stories open immediately with "In this town, [unusual rule]..." and feature crisp, fast-paced, emotional narration with iconic floating overhead badges above Roblox characters (like "1 WORD", "$0", "00:05", "S 2", "A 412", "? ?").',
      `Every scene MUST be punchy, visual, and spoken naturally in 1 to 2 short sentences so it pairs cleanly with a ${avgSecPerScene.toFixed(1)}-second voiceover clip.`,
      'Always build escalating tension across the middle scenes, a shocking twist near the end, and a snappy final hook or comment-bait line.',
      'Keep everything YouTube-safe, family-friendly, imaginative, and free of profanity or real-world violence.',
      'Use ONLY the exact enum values specified in the JSON schema for backdrop, weather, camera, sfx, musicMood, pose, expression, hairStyle, accessory, outfitStyle, bodyBuild, and overheadColor.',
      styleGuidance,
    ].join(' ');

    const userPrompt = [
      `Create a complete ${format === '9:16' ? 'vertical YouTube Shorts (9:16)' : 'widescreen YouTube video (16:9)'} Roblox "In this town..." episode.`,
      `Video style: ${videoStyle}`,
      `Story premise / town rule: "${topic}"`,
      `Tone / genre: ${tone}`,
      `Target total video duration: ~${targetDurationSec} seconds (strictly between 20 seconds and 9 minutes / 540 seconds total)`,
      `Number of scenes: exactly ${sceneCount} scenes (~${avgSecPerScene.toFixed(1)}s each)`,
      sceneCount > 20
        ? 'LONG-FORM STRUCTURE: Write a full multi-act arc (Hook -> World Rules -> Escalating Challenges -> Midpoint Reveal -> Climax -> Twist -> Resolution -> Outro) with 2 to 3 crisp spoken sentences per scene so it fills the full runtime naturally.'
        : 'Keep each scene punchy (1 to 2 short spoken sentences) for rapid Shorts pacing.',
      `Suggested opening backdrop: ${preferredBackdrop}`,
      protagonistName ? `Main character name: ${protagonistName}` : 'Invent relatable, catchy character names.',
      'Return crisp, visually diverse scene staging with 1 to 3 characters per scene positioned cleanly between x=0.22 and x=0.78 (no overlapping x values within the same scene — space them at least 0.22 apart!).',
      'Give characters distinct vibrant blocky shirt colors and clear contrasting overheadTag strings representing the town rule.',
    ].join('\n');

    let parsed: unknown;
    let source = 'gemini';
    try {
      const result = await callTextModelWithFallback({
        system_instruction: systemInstruction,
        input: userPrompt,
        response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Catchy episode title under 65 characters' },
            townRule: { type: 'string', description: 'One-sentence rule of the town' },
            premise: { type: 'string', description: 'Short 1-sentence summary of the plot' },
            musicMood: {
              type: 'string',
              enum: ['suspense', 'mystery', 'emotional', 'upbeat', 'dramatic'],
            },
            characters: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  role: { type: 'string' },
                  skinColor: { type: 'string', description: 'Hex color like #F2C9A0 or #D1A076 or #8D5A3B or #F8DE7E' },
                  shirtColor: { type: 'string', description: 'Vibrant hex color' },
                  pantsColor: { type: 'string', description: 'Hex color' },
                  hairColor: { type: 'string', description: 'Hex color' },
                  hairStyle: {
                    type: 'string',
                    enum: ['short', 'spiky', 'long', 'bob', 'cap', 'crown', 'hoodie', 'tophat', 'police', 'alien_hood'],
                  },
                  accessory: {
                    type: 'string',
                    enum: ['none', 'crown', 'glasses', 'halo', 'cap', 'headphones', 'bow', 'headband', 'sash', 'chain'],
                  },
                  outfitStyle: {
                    type: 'string',
                    enum: ['casual', 'hoodie', 'suit', 'pajamas', 'uniform', 'dress', 'mayor', 'striped_sweater'],
                  },
                  bodyBuild: {
                    type: 'string',
                    enum: ['normal', 'buff', 'tiny'],
                    description: 'normal for standard avatar, buff for huge muscular dad/boss comedy build, tiny for small kid build',
                  },
                  chestLabel: {
                    type: 'string',
                    description: 'Optional short chest badge like 200 or 1 or empty string',
                  },
                  scale: {
                    type: 'number',
                    description: '1.0 for normal character, up to 1.8 for a giant/tall villain or boss',
                  },
                },
                required: [
                  'id',
                  'name',
                  'role',
                  'skinColor',
                  'shirtColor',
                  'pantsColor',
                  'hairColor',
                  'hairStyle',
                  'accessory',
                ],
              },
            },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  order: { type: 'integer' },
                  heading: { type: 'string', description: '2-4 word scene beat label' },
                  narration: { type: 'string', description: '1-2 short spoken sentences for TTS voiceover' },
                  speaker: { type: 'string', description: 'Narrator or character name' },
                  captionHighlight: { type: 'string', description: 'One impactful word or short phrase inside narration to highlight' },
                  durationSec: { type: 'number', description: 'Estimated seconds between 4.0 and 12.0' },
                  backdrop: {
                    type: 'string',
                    enum: [
                      'midnight_mystery',
                      'day_street',
                      'mansion_sunset',
                      'school_hallway',
                      'diner_neon',
                      'rooftop_storm',
                      'rank_plaza',
                    ],
                  },
                  weather: {
                    type: 'string',
                    enum: ['clear', 'rain', 'snow', 'sparkles', 'confetti', 'fog', 'music_notes', 'water'],
                  },
                  camera: {
                    type: 'string',
                    enum: [
                      'wide_street',
                      'hero_closeup',
                      'low_angle',
                      'group_react',
                      'zoom_in',
                      'zoom_out',
                      'pan_left',
                      'pan_right',
                      'shake',
                      'static',
                    ],
                  },
                  sfx: {
                    type: 'string',
                    enum: ['none', 'boom', 'chime', 'whoosh', 'cash', 'alarm', 'heartbeat'],
                  },
                  signText: { type: 'string', description: 'Optional glowing neon street sign like FESTIVAL NIGHT or empty string' },
                  titleTag: { type: 'string', description: 'Optional bold 1-word uppercase meme label at the top of the frame like DAD, BOSS, PANIC, or empty string' },
                  lanterns: { type: 'boolean', description: 'True to hang glowing festival lanterns across the street' },
                  crowd: { type: 'boolean', description: 'True to show a shocked crowd standing in the background' },
                  cast: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        characterId: { type: 'string' },
                        x: { type: 'number', description: 'Horizontal position between 0.2 and 0.8' },
                        facing: { type: 'string', enum: ['left', 'right', 'front'] },
                        pose: {
                          type: 'string',
                          enum: ['idle', 'walk', 'wave', 'jump', 'cry', 'point', 'shrug', 'shocked', 'dance', 'hide'],
                        },
                        expression: {
                          type: 'string',
                          enum: ['neutral', 'happy', 'wink', 'shocked', 'angry', 'sad', 'smirk', 'rich', 'scared', 'hum', 'taped', 'wavy'],
                        },
                        overheadTag: { type: 'string', description: 'Short overhead badge like 3 WORDS, $0, S 2, A 412, ? ?, or empty string' },
                        overheadColor: {
                          type: 'string',
                          enum: ['red', 'gold', 'green', 'blue', 'white', 'purple'],
                        },
                        speechBubble: { type: 'string', description: 'Optional short 2-5 word spoken reaction bubble' },
                      },
                      required: [
                        'characterId',
                        'x',
                        'facing',
                        'pose',
                        'expression',
                        'overheadTag',
                        'overheadColor',
                      ],
                    },
                  },
                },
                required: [
                  'id',
                  'order',
                  'heading',
                  'narration',
                  'speaker',
                  'captionHighlight',
                  'durationSec',
                  'backdrop',
                  'weather',
                  'camera',
                  'sfx',
                  'cast',
                ],
              },
            },
            youtubeKit: {
              type: 'object',
              properties: {
                titles: {
                  type: 'array',
                  items: { type: 'string' },
                  description: '3 viral YouTube title variations',
                },
                description: { type: 'string', description: 'Engaging YouTube description with hashtags' },
                tags: {
                  type: 'array',
                  items: { type: 'string' },
                  description: '10 relevant SEO tags',
                },
                pinnedComment: { type: 'string', description: 'Question to spark comments' },
                thumbnailText: { type: 'string', description: 'Bold 2-4 word thumbnail text in caps' },
                thumbnailSubtext: { type: 'string', description: 'Short kicker like IN THIS TOWN...' },
                thumbnailBackdrop: {
                  type: 'string',
                  enum: [
                    'day_street',
                    'midnight_mystery',
                    'mansion_sunset',
                    'school_hallway',
                    'diner_neon',
                    'rooftop_storm',
                    'rank_plaza',
                  ],
                },
              },
              required: [
                'titles',
                'description',
                'tags',
                'pinnedComment',
                'thumbnailText',
                'thumbnailSubtext',
                'thumbnailBackdrop',
              ],
            },
          },
          required: ['title', 'townRule', 'premise', 'musicMood', 'characters', 'scenes', 'youtubeKit'],
        },
        },
      });
      parsed = JSON.parse(extractJsonString(result.text));
      source = result.modelUsed;
    } catch (modelErr) {
      const { code, message } = formatApiError(modelErr, 'text');
      console.warn(`generate-story fallback [${code}]: ${message}`);
      parsed = buildFallbackEpisode({
        topic,
        tone,
        videoStyle,
        sceneCount,
        targetDurationSec,
        preferredBackdrop,
        protagonistName,
      });
      source = 'story-director';
    }

    if (parsed && typeof parsed === 'object') {
      const ep = parsed as Record<string, unknown>;
      ep.videoStyle = videoStyle;
      if (Array.isArray(ep.scenes) && ep.scenes.length > 0) {
        const scenesArr = ep.scenes as Array<Record<string, unknown>>;
        const currentTotal = scenesArr.reduce(
          (sum, s) => sum + (Number(s.durationSec) || avgSecPerScene),
          0
        );
        const shouldScale =
          currentTotal > 0 && Math.abs(currentTotal - targetDurationSec) / targetDurationSec > 0.12;
        const factor = shouldScale ? targetDurationSec / currentTotal : 1;
        ep.scenes = scenesArr.map((s, idx) => ({
          ...s,
          id: typeof s.id === 'string' && s.id.trim() ? s.id : `s${idx + 1}`,
          order: idx + 1,
          durationSec: Number(
            Math.max(3.0, Math.min(18.0, (Number(s.durationSec) || avgSecPerScene) * factor)).toFixed(1)
          ),
        }));
      }
    }
    res.json({ episode: parsed, source });
  } catch (err) {
    const { status, code, message } = formatApiError(err, 'text');
    console.warn(`generate-story [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code });
  }
});

// Brainstorm 6 fresh viral Roblox "In This Town" story ideas
app.post('/api/generate-ideas', async (req, res) => {
  try {
    const theme = clampString(req.body?.theme, 'unexpected plot twists', 120);

    try {
      const result = await callTextModelWithFallback({
        system_instruction:
          'You brainstorm viral, family-friendly Roblox "In this town..." YouTube Shorts story concepts. Every concept has a bizarre visual rule that shows up above characters\' heads (timers, word counts, money, secrets, heart meters, laws) and a built-in twist.',
        input: `Generate 6 fresh, original Roblox "In this town..." story ideas inspired by "${theme}". Make every idea immediately clickable and visually striking.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                townRule: { type: 'string' },
                hook: { type: 'string', description: 'Opening line starting with In this town,' },
                tone: { type: 'string' },
                backdrop: {
                  type: 'string',
                  enum: [
                    'day_street',
                    'midnight_mystery',
                    'mansion_sunset',
                    'school_hallway',
                    'diner_neon',
                    'rooftop_storm',
                  ],
                },
              },
              required: ['title', 'townRule', 'hook', 'tone', 'backdrop'],
            },
          },
        },
      });
      const ideas = JSON.parse(extractJsonString(result.text));
      res.json({ ideas, source: result.modelUsed });
    } catch (modelErr) {
      const { code, message } = formatApiError(modelErr, 'text');
      console.warn(`generate-ideas fallback [${code}]: ${message}`);
      res.json({ ideas: buildFallbackIdeas(theme), source: 'story-director' });
    }
  } catch (err) {
    const { status, code, message } = formatApiError(err, 'text');
    console.warn(`generate-ideas [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code });
  }
});

// Rewrite/punch-up a single scene narration
app.post('/api/rewrite-scene', async (req, res) => {
  try {
    const narration = clampString(req.body?.narration, '', 600);
    const townRule = clampString(req.body?.townRule, '', 240);
    const direction = clampString(req.body?.direction, 'More dramatic and punchy', 160);

    if (!narration) {
      res.status(400).json({ error: 'Scene narration is required.' });
      return;
    }

    try {
      const result = await callTextModelWithFallback({
        system_instruction:
          'You rewrite a single Roblox "In this town..." YouTube Shorts scene narration to maximize hook retention and emotional impact. Keep it to 1-2 short spoken sentences under 30 words.',
        input: `Town rule: "${townRule}"\nCurrent line: "${narration}"\nDirection: "${direction}"\nReturn the improved narration, a short captionHighlight phrase, and an optional 2-4 word speechBubble.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              narration: { type: 'string' },
              captionHighlight: { type: 'string' },
              speechBubble: { type: 'string' },
            },
            required: ['narration', 'captionHighlight', 'speechBubble'],
          },
        },
      });
      res.json(JSON.parse(extractJsonString(result.text)));
    } catch (modelErr) {
      const { code, message } = formatApiError(modelErr, 'text');
      console.warn(`rewrite-scene fallback [${code}]: ${message}`);
      res.json(buildFallbackRewrite(narration, direction));
    }
  } catch (err) {
    const { status, code, message } = formatApiError(err, 'text');
    console.warn(`rewrite-scene [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code });
  }
});

const UNLIMITED_VOICE_PROFILES: Record<
  string,
  { tl: string; rate: number; detune: number }
> = {
  Puck: { tl: 'en-US', rate: 1.08, detune: 0 },
  Charon: { tl: 'en-GB', rate: 1.02, detune: 0 },
  Kore: { tl: 'en-AU', rate: 1.04, detune: 0 },
  Fenrir: { tl: 'en-US', rate: 1.0, detune: 0 },
  Zephyr: { tl: 'en-CA', rate: 1.1, detune: 0 },
};

function chunkSpeechText(text: string, maxLen = 175): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks: string[] = [];
  const sentences = cleaned.split(/(?<=[.!?—,;:])\s+/);
  let current = '';

  const pushWords = (segment: string) => {
    const words = segment.split(' ');
    for (const w of words) {
      if (!current) {
        current = w.slice(0, maxLen);
      } else if (current.length + 1 + w.length <= maxLen) {
        current += ` ${w}`;
      } else {
        chunks.push(current);
        current = w.slice(0, maxLen);
      }
    }
  };

  for (const s of sentences) {
    if (!s) continue;
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushWords(s);
    } else if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxLen) {
      current += ` ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function synthesizeUnlimitedSpeech(
  text: string,
  voice: string
): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: string;
  engineUsed: 'unlimited';
  rate: number;
  detune: number;
}> {
  const profile = UNLIMITED_VOICE_PROFILES[voice] || UNLIMITED_VOICE_PROFILES.Puck;

  // Primary: natural studio neural storyteller voices (zero rate limits, native prosody)
  try {
    const neuralMp3 = await synthesizeEdgeNeuralSpeech(text, voice);
    return {
      audioBase64: neuralMp3.toString('base64'),
      mimeType: 'audio/mpeg',
      voice,
      engineUsed: 'unlimited',
      rate: 1.0,
      detune: 0,
    };
  } catch (edgeErr) {
    console.warn(
      'Neural voice fallback:',
      edgeErr instanceof Error ? edgeErr.message : String(edgeErr)
    );
  }

  // Secondary HTTPS fallback so voiceover never fails even if neural socket is unavailable
  const chunks = chunkSpeechText(text, 175);
  if (chunks.length === 0) {
    throw new Error('Text is empty.');
  }

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8` +
      `&tl=${encodeURIComponent(profile.tl)}` +
      `&client=tw-ob` +
      `&q=${encodeURIComponent(chunk)}`;

    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!response.ok) {
      throw new Error(`Unlimited voice service returned HTTP ${response.status}.`);
    }
    const arr = await response.arrayBuffer();
    buffers.push(Buffer.from(arr));
  }

  return {
    audioBase64: Buffer.concat(buffers).toString('base64'),
    mimeType: 'audio/mpeg',
    voice,
    engineUsed: 'unlimited',
    rate: profile.rate,
    detune: 0,
  };
}

async function synthesizeGeminiSpeech(
  text: string,
  voice: string,
  style: string
): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: string;
  engineUsed: 'gemini';
  rate: number;
  detune: number;
}> {
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Voiceover audio was not returned.');
  }

  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
    voice,
    engineUsed: 'gemini',
    rate: 1.0,
    detune: 0,
  };
}

// Generate spoken voiceover for a single line (Unlimited engine default, or Gemini AI with auto-fallback)
app.post('/api/generate-voice', async (req, res) => {
  try {
    const text = clampString(req.body?.text, '', 1200);
    if (!text) {
      res.status(400).json({ error: 'Text is required for voiceover generation.' });
      return;
    }

    const requestedVoice = typeof req.body?.voice === 'string' ? req.body.voice : 'Puck';
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';
    const engine = req.body?.engine === 'gemini' ? 'gemini' : 'unlimited';
    const style = clampString(
      req.body?.style,
      'Energetic, dramatic YouTube Shorts storyteller with clear pacing and suspenseful pauses',
      180
    );

    if (engine === 'unlimited') {
      const result = await synthesizeUnlimitedSpeech(text, voice);
      res.json(result);
      return;
    }

    try {
      const result = await synthesizeGeminiSpeech(text, voice, style);
      res.json(result);
    } catch (geminiErr) {
      const { code, message } = formatApiError(geminiErr, 'voice');
      console.warn(`generate-voice gemini fallback [${code}]: ${message}`);
      const fallback = await synthesizeUnlimitedSpeech(text, voice);
      res.json({
        ...fallback,
        fallbackFromGemini: true,
        fallbackReason: message,
      });
    }
  } catch (err) {
    const { status, code, message, retryIn } = formatApiError(err, 'voice');
    console.warn(`generate-voice [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code, retryIn });
  }
});

// Generate exact per-scene voiceover clips for an entire episode with ZERO rate limits
app.post('/api/generate-episode-scenes-voice', async (req, res) => {
  try {
    const rawScenes = Array.isArray(req.body?.scenes) ? req.body.scenes : [];
    const scenes = rawScenes
      .filter(
        (s: unknown): s is { id: string; text: string } =>
          Boolean(s) &&
          typeof (s as { id?: unknown }).id === 'string' &&
          typeof (s as { text?: unknown }).text === 'string' &&
          (s as { text: string }).text.trim().length > 0
      )
      .slice(0, 65)
      .map((s: { id: string; text: string }) => ({
        id: s.id.trim().slice(0, 80),
        text: s.text.trim().slice(0, 900),
      }));

    if (scenes.length === 0) {
      res.status(400).json({ error: 'At least one scene line is required.' });
      return;
    }

    const requestedVoice = typeof req.body?.voice === 'string' ? req.body.voice : 'Puck';
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';

    // Process in small batches of 4 so 20s-to-9m episodes voice reliably without flooding sockets
    const clips: Array<{ id: string } & Awaited<ReturnType<typeof synthesizeUnlimitedSpeech>>> = [];
    const batchSize = 4;
    for (let i = 0; i < scenes.length; i += batchSize) {
      const batch = scenes.slice(i, i + batchSize);
      const batchClips = await Promise.all(
        batch.map(async (scene: { id: string; text: string }) => {
          const audio = await synthesizeUnlimitedSpeech(scene.text, voice);
          return {
            id: scene.id,
            ...audio,
          };
        })
      );
      clips.push(...batchClips);
    }

    res.json({
      clips,
      voice,
      engineUsed: 'unlimited',
    });
  } catch (err) {
    const { status, code, message } = formatApiError(err);
    console.warn(`generate-episode-scenes-voice [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code });
  }
});

// Generate full episode voiceover in ONE single TTS request (Gemini AI with auto-fallback to Unlimited)
app.post('/api/generate-episode-voice', async (req, res) => {
  try {
    const lines = Array.isArray(req.body?.lines)
      ? req.body.lines
          .filter((l: unknown): l is string => typeof l === 'string' && l.trim().length > 0)
          .slice(0, 12)
          .map((l: string) => l.trim().slice(0, 420))
      : [];

    if (lines.length === 0) {
      res.status(400).json({ error: 'At least one scene line is required.' });
      return;
    }

    const requestedVoice = typeof req.body?.voice === 'string' ? req.body.voice : 'Puck';
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';
    const style = clampString(
      req.body?.style,
      'Energetic, dramatic YouTube Shorts storyteller with clear natural pauses between scenes',
      180
    );

    const fullScript = lines.join(' ... \n\n');

    try {
      const result = await synthesizeGeminiSpeech(fullScript, voice, style);
      res.json({
        ...result,
        lineCount: lines.length,
      });
    } catch (geminiErr) {
      const { code, message } = formatApiError(geminiErr, 'voice');
      console.warn(`generate-episode-voice gemini fallback [${code}]: ${message}`);
      const fallback = await synthesizeUnlimitedSpeech(lines.join(' '), voice);
      res.json({
        ...fallback,
        lineCount: lines.length,
        fallbackFromGemini: true,
        fallbackReason: message,
      });
    }
  } catch (err) {
    const { status, code, message, retryIn } = formatApiError(err, 'voice');
    console.warn(`generate-episode-voice [${status}/${code}]: ${message}`);
    res.status(status).json({ error: message, code, retryIn });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TownCut server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
