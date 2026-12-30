export type VideoFormat = '9:16' | '16:9';

export type VideoStyle = 'misty_horror' | 'funny_chaos' | 'rank_story';

export type BackdropId =
  | 'midnight_mystery'
  | 'rank_plaza'
  | 'day_street'
  | 'mansion_sunset'
  | 'school_hallway'
  | 'diner_neon'
  | 'rooftop_storm';

export type WeatherType = 'clear' | 'rain' | 'snow' | 'sparkles' | 'confetti' | 'fog' | 'music_notes' | 'water';

export type CameraMotion =
  | 'wide_street'
  | 'hero_closeup'
  | 'low_angle'
  | 'group_react'
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'shake'
  | 'static';

export type SfxCue = 'none' | 'boom' | 'chime' | 'whoosh' | 'cash' | 'alarm' | 'heartbeat';

export type MusicMood = 'suspense' | 'mystery' | 'emotional' | 'upbeat' | 'dramatic' | 'none';

export type CharacterPose =
  | 'idle'
  | 'walk'
  | 'wave'
  | 'jump'
  | 'cry'
  | 'point'
  | 'shrug'
  | 'shocked'
  | 'dance'
  | 'hide';

export type CharacterExpression =
  | 'neutral'
  | 'happy'
  | 'wink'
  | 'shocked'
  | 'angry'
  | 'sad'
  | 'smirk'
  | 'rich'
  | 'scared'
  | 'hum'
  | 'taped'
  | 'wavy';

export type HairStyle = 'short' | 'spiky' | 'long' | 'bob' | 'cap' | 'crown' | 'hoodie' | 'tophat' | 'police' | 'alien_hood';

export type AccessoryType = 'none' | 'crown' | 'glasses' | 'halo' | 'cap' | 'headphones' | 'bow' | 'headband' | 'sash' | 'chain';

export type OutfitStyle = 'casual' | 'hoodie' | 'suit' | 'pajamas' | 'uniform' | 'dress' | 'mayor' | 'striped_sweater';

export type BodyBuild = 'normal' | 'buff' | 'tiny';

export type OverheadColor = 'red' | 'gold' | 'green' | 'blue' | 'purple' | 'white';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type VoiceEngine = 'unlimited' | 'gemini';

export type CaptionStyle = 'single_yellow' | 'bold_yellow' | 'creator_orange' | 'clean_white' | 'neon_mint';

export interface TownCharacter {
  id: string;
  name: string;
  role: string;
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  accessory: AccessoryType;
  outfitStyle?: OutfitStyle;
  bodyBuild?: BodyBuild;
  chestLabel?: string; // e.g., "200", "1", "$0"
  scale?: number; // e.g., 1.0 normal, 1.85 towering boss character
  neckLength?: number; // optional tall slender neck for eerie boss characters
}

export interface SceneCastMember {
  characterId: string;
  x: number; // 0.16 to 0.84 normalized horizontal position
  z?: number; // optional depth offset (-2 to +2)
  facing: 'left' | 'right' | 'front';
  pose: CharacterPose;
  expression: CharacterExpression;
  overheadTag: string;
  overheadColor: OverheadColor;
  speechBubble?: string;
}

export interface StoryScene {
  id: string;
  order: number;
  heading: string;
  narration: string;
  speaker: string; // 'Narrator' or character name
  captionHighlight: string;
  durationSec: number;
  backdrop: BackdropId;
  weather: WeatherType;
  camera: CameraMotion;
  sfx: SfxCue;
  signText?: string; // optional glowing 3D overhead sign like "FESTIVAL NIGHT"
  titleTag?: string; // optional bold top-of-frame meme label like "DAD", "BOSS", "PANIC"
  lanterns?: boolean; // optional hanging festival string lanterns
  crowd?: boolean; // optional misty background crowd row
  cast: SceneCastMember[];
  // Runtime-only or persisted voiceover audio (data URL excluded from localStorage when large)
  audioDataUrl?: string;
  audioDurationSec?: number;
  voiceUsed?: VoiceName;
  voiceEngine?: VoiceEngine;
  audioRate?: number;
  audioDetune?: number;
}

export interface YouTubeKit {
  titles: string[];
  description: string;
  tags: string[];
  pinnedComment: string;
  thumbnailText: string;
  thumbnailSubtext: string;
  thumbnailBackdrop: BackdropId;
}

export interface Episode {
  id: string;
  title: string;
  townRule: string;
  premise: string;
  tone: string;
  videoStyle?: VideoStyle;
  format: VideoFormat;
  musicMood: MusicMood;
  musicVolume: number; // 0 to 1
  voiceName: VoiceName;
  voiceStyle: string;
  captionStyle: CaptionStyle;
  characters: TownCharacter[];
  scenes: StoryScene[];
  youtubeKit: YouTubeKit;
  createdAt: string;
  updatedAt: string;
  isStarter?: boolean;
}

export interface StoryIdea {
  title: string;
  townRule: string;
  hook: string;
  tone: string;
  backdrop: BackdropId;
}
