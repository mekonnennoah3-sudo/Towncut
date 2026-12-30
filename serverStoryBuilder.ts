export interface StoryIdeaItem {
  title: string;
  townRule: string;
  hook: string;
  tone: string;
  backdrop: string;
}

const IDEA_BANK: StoryIdeaItem[] = [
  {
    title: 'Every Jump Costs $100',
    townRule: 'Every time you jump, $100 vanishes from the balance above your head.',
    hook: 'In this town, every jump costs one hundred dollars—and the floor just started shaking.',
    tone: 'Dramatic twist',
    backdrop: 'day_street',
  },
  {
    title: 'Your Shadow Talks at Night',
    townRule: 'After sunset, every citizen’s shadow whispers their biggest secret aloud.',
    hook: 'In this town, your shadow tells your secrets every night—except mine never speaks.',
    tone: 'Spooky rumor',
    backdrop: 'midnight_mystery',
  },
  {
    title: 'Only 10 Words a Day',
    townRule: 'A glowing counter floats above every head allowing only 10 spoken words per day.',
    hook: 'In this town, everyone only gets ten words a day—and I wasted nine before breakfast.',
    tone: 'Mystery suspense',
    backdrop: 'school_hallway',
  },
  {
    title: 'Never Look in Mirrors After 9 PM',
    townRule: 'Anyone who looks in a mirror after nine swaps places with their reflection.',
    hook: 'In this town, nobody looks in mirrors after nine—until my reflection knocked on the glass.',
    tone: 'Spooky rumor',
    backdrop: 'midnight_mystery',
  },
  {
    title: 'Floating Lies Turn Neon Red',
    townRule: 'Every lie you tell pops a glowing red crown above your head for one hour.',
    hook: 'In this town, lying gives you a red crown—so why does the mayor wear twelve?',
    tone: 'Dramatic twist',
    backdrop: 'mansion_sunset',
  },
  {
    title: 'The Town That Pays You to Sleep',
    townRule: 'Every minute you sleep earns $10, while staying awake drains your bank account.',
    hook: 'In this town, sleeping makes you rich—and I just stayed awake for seventy hours.',
    tone: 'Rich vs. poor',
    backdrop: 'diner_neon',
  },
  {
    title: 'Don’t Laugh in Class',
    townRule: 'Laughing indoors shrinks you by one inch every single time.',
    hook: 'In this town, laughing makes you shrink—and the class clown is now three inches tall.',
    tone: 'Funny chaos',
    backdrop: 'school_hallway',
  },
  {
    title: 'Blinking Gives Away Your Heart',
    townRule: 'Every citizen starts with 500 blinks a day displayed above their head.',
    hook: 'In this town, blinking is limited—and the tallest stranger never closes his eyes.',
    tone: 'Spooky rumor',
    backdrop: 'rooftop_storm',
  },
  {
    title: 'One Umbrella for Everyone',
    townRule: 'Rain turns into gold coins, except it only falls once a year on Friday night.',
    hook: 'In this town, it rains coins once a year—and I forgot my bucket.',
    tone: 'Rich vs. poor',
    backdrop: 'rooftop_storm',
  },
  {
    title: 'The Midnight Diner Bell',
    townRule: 'When the corner diner bell rings at midnight, everyone freezes except one person.',
    hook: 'In this town, midnight freezes everyone—except tonight the cook winked at me.',
    tone: 'Mystery suspense',
    backdrop: 'diner_neon',
  },
  {
    title: 'Zero Seconds Left',
    townRule: 'A timer over your head counts down until your luckiest minute ever.',
    hook: 'In this town, everyone sees when their luck peaks—and mine stopped at zero yesterday.',
    tone: 'Heartwarming',
    backdrop: 'day_street',
  },
  {
    title: 'The Tallest House Wins',
    townRule: 'Every good deed adds one bright window to your home on Maple Street.',
    hook: 'In this town, kindness builds your house—so why is the quietest kid’s tower touching the stars?',
    tone: 'Heartwarming',
    backdrop: 'mansion_sunset',
  },
];

function cleanSentence(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return 'In this town, nobody breaks the rule after sunset.';
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

function makeTitleFromRule(topic: string): string {
  const stripped = topic
    .replace(/^in this town,?\s*/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
  if (!stripped) return 'In This Town, Nobody Breaks the Rule';
  const short = stripped.length > 44 ? `${stripped.slice(0, 44).replace(/\s+\S*$/, '')}` : stripped;
  const titled = short.charAt(0).toUpperCase() + short.slice(1);
  return titled.length <= 50 ? `In This Town, ${titled}` : titled;
}

export function buildFallbackIdeas(theme: string): StoryIdeaItem[] {
  const lower = theme.toLowerCase();
  const preferred = IDEA_BANK.filter(
    (item) =>
      lower &&
      (item.tone.toLowerCase().includes(lower.split(' ')[0]) ||
        lower.includes(item.tone.toLowerCase().split(' ')[0]))
  );
  const rest = IDEA_BANK.filter((item) => !preferred.includes(item));
  const combined = [...preferred, ...rest];
  // Shuffle lightly so Fresh ideas always feels fresh
  for (let i = combined.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined.slice(0, 6);
}

export function buildFallbackRewrite(narration: string, direction: string) {
  const cleaned = cleanSentence(narration).replace(/\.$/, '');
  const tag = direction.toLowerCase().includes('funny')
    ? 'And somehow it got even worse.'
    : direction.toLowerCase().includes('twist')
      ? 'Except nobody noticed the rule changed.'
      : 'And then everyone froze.';
  const words = cleaned.split(/\s+/).slice(0, 18).join(' ');
  const out = `${words}. ${tag}`;
  const highlight = words.split(/\s+/).slice(-2).join(' ') || 'Wait';
  return {
    narration: out,
    captionHighlight: highlight,
    speechBubble: 'Wait a second!',
  };
}

export function buildFallbackEpisode(params: {
  topic: string;
  tone: string;
  videoStyle?: string;
  sceneCount: number;
  targetDurationSec?: number;
  preferredBackdrop: string;
  protagonistName: string;
}) {
  const rule = cleanSentence(params.topic);
  const heroName = params.protagonistName.trim() || 'Leo';
  const title = makeTitleFromRule(params.topic);
  const videoStyle =
    params.videoStyle === 'rank_story' || params.videoStyle === 'funny_chaos'
      ? params.videoStyle
      : 'misty_horror';
  const targetSec = Math.max(
    20,
    Math.min(540, Math.round(params.targetDurationSec || params.sceneCount * 6.5 || 45))
  );
  const count = Math.max(
    4,
    Math.min(
      60,
      params.sceneCount ||
        (targetSec <= 120 ? Math.round(targetSec / 5.2) : Math.round(targetSec / 9.2))
    )
  );

  if (videoStyle === 'rank_story') {
    const characters = [
      {
        id: 'hero',
        name: heroName,
        role: 'Unranked Hero',
        skinColor: '#FDE047',
        shirtColor: '#3B82F6',
        pantsColor: '#22C55E',
        hairColor: '#FACC15',
        hairStyle: 'crown',
        accessory: 'crown',
        outfitStyle: 'casual',
        bodyBuild: 'normal',
        chestLabel: '',
        scale: 1.0,
      },
      {
        id: 'rival',
        name: 'Kira',
        role: 'S-Rank Star',
        skinColor: '#F2C9A0',
        shirtColor: '#A855F7',
        pantsColor: '#1E293B',
        hairColor: '#F472B6',
        hairStyle: 'long',
        accessory: 'halo',
        outfitStyle: 'casual',
        bodyBuild: 'normal',
        chestLabel: '',
        scale: 1.0,
      },
      {
        id: 'mayor',
        name: 'Judge Cole',
        role: 'Rank Inspector',
        skinColor: '#D6A17B',
        shirtColor: '#1E3A8A',
        pantsColor: '#0F172A',
        hairColor: '#CBD5E1',
        hairStyle: 'tophat',
        accessory: 'sash',
        outfitStyle: 'mayor',
        bodyBuild: 'normal',
        chestLabel: '',
        scale: 1.05,
      },
      {
        id: 'buddy',
        name: 'Sam',
        role: 'Best Friend',
        skinColor: '#D1A076',
        shirtColor: '#22C55E',
        pantsColor: '#334155',
        hairColor: '#3B2314',
        hairStyle: 'spiky',
        accessory: 'none',
        outfitStyle: 'hoodie',
        bodyBuild: 'normal',
        chestLabel: '',
        scale: 0.96,
      },
    ];

    const baseBeats = [
      {
        heading: 'The Ranker',
        narration: `${rule} Every morning, everyone lines up beneath The Ranker in Rank Plaza.`,
        speaker: 'Narrator',
        captionHighlight: 'The Ranker',
        durationSec: 5.2,
        backdrop: 'rank_plaza',
        weather: 'sparkles',
        camera: 'wide_street',
        sfx: 'chime',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'rival', x: 0.25, facing: 'front', pose: 'wave', expression: 'happy', overheadTag: 'S 2', overheadColor: 'gold' },
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'idle', expression: 'wavy', overheadTag: '? ?', overheadColor: 'purple' },
          { characterId: 'buddy', x: 0.75, facing: 'front', pose: 'idle', expression: 'neutral', overheadTag: 'A 412', overheadColor: 'purple' },
        ],
      },
      {
        heading: 'Rainbow Lanes',
        narration: `S-Rank gets the golden lane, A-Rank gets purple, and F-Rank sweeps the gray curb.`,
        speaker: 'Narrator',
        captionHighlight: 'golden lane',
        durationSec: 5.0,
        backdrop: 'rank_plaza',
        weather: 'clear',
        camera: 'pan_right',
        sfx: 'whoosh',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'rival', x: 0.34, facing: 'right', pose: 'point', expression: 'smirk', overheadTag: 'S 2', overheadColor: 'gold' },
          { characterId: 'mayor', x: 0.66, facing: 'left', pose: 'idle', expression: 'neutral', overheadTag: 'A 412', overheadColor: 'purple' },
        ],
      },
      {
        heading: 'My Turn',
        narration: `${heroName} stepped onto the wooden platform—and every dial on The Ranker started spinning wild.`,
        speaker: 'Narrator',
        captionHighlight: 'spinning wild',
        durationSec: 5.4,
        backdrop: 'rank_plaza',
        weather: 'sparkles',
        camera: 'zoom_in',
        sfx: 'alarm',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'shocked', expression: 'wavy', overheadTag: '? ?', overheadColor: 'purple', speechBubble: 'Is it broken?' },
        ],
      },
      {
        heading: 'Wrong Badge',
        narration: `The whole square gasped when a glowing question mark popped right over ${heroName}'s crown.`,
        speaker: 'Narrator',
        captionHighlight: 'question mark',
        durationSec: 5.0,
        backdrop: 'rank_plaza',
        weather: 'clear',
        camera: 'group_react',
        sfx: 'boom',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'buddy', x: 0.25, facing: 'right', pose: 'shocked', expression: 'scared', overheadTag: 'C 908', overheadColor: 'green' },
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'shrug', expression: 'wavy', overheadTag: '? ?', overheadColor: 'purple' },
          { characterId: 'mayor', x: 0.75, facing: 'left', pose: 'point', expression: 'angry', overheadTag: 'S 1', overheadColor: 'gold' },
        ],
      },
      {
        heading: 'Sent To F-Lane',
        narration: `Judge Cole tossed ${heroName} straight into the F-Lane while everyone pointed and laughed.`,
        speaker: 'Judge Cole',
        captionHighlight: 'F-Lane',
        durationSec: 5.1,
        backdrop: 'day_street',
        weather: 'clear',
        camera: 'low_angle',
        sfx: 'whoosh',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.34, facing: 'front', pose: 'cry', expression: 'wavy', overheadTag: 'F 3412', overheadColor: 'red' },
          { characterId: 'rival', x: 0.66, facing: 'left', pose: 'wave', expression: 'smirk', overheadTag: 'S 2', overheadColor: 'gold' },
        ],
      },
      {
        heading: 'Secret Glitch',
        narration: `That night, The Ranker flashed bright gold and printed one message nobody was supposed to see.`,
        speaker: 'Narrator',
        captionHighlight: 'bright gold',
        durationSec: 5.2,
        backdrop: 'rank_plaza',
        weather: 'sparkles',
        camera: 'hero_closeup',
        sfx: 'heartbeat',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'shocked', expression: 'shocked', overheadTag: 'S 0', overheadColor: 'gold', speechBubble: 'Wait... zero?!' },
        ],
      },
      {
        heading: 'Rank Revealed',
        narration: `Turns out, the machine wasn't broken—${heroName} was Rank S-Zero, the owner of the entire town.`,
        speaker: 'Narrator',
        captionHighlight: 'Rank S-Zero',
        durationSec: 5.5,
        backdrop: 'rank_plaza',
        weather: 'confetti',
        camera: 'wide_street',
        sfx: 'cash',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'rival', x: 0.25, facing: 'right', pose: 'shocked', expression: 'shocked', overheadTag: 'A 2', overheadColor: 'purple' },
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'jump', expression: 'happy', overheadTag: 'S 0', overheadColor: 'gold' },
          { characterId: 'buddy', x: 0.75, facing: 'left', pose: 'dance', expression: 'happy', overheadTag: 'S 1', overheadColor: 'gold' },
        ],
      },
      {
        heading: 'What Is Yours?',
        narration: `If The Ranker scanned you today, what letter would pop up? Comment your rank below.`,
        speaker: 'Narrator',
        captionHighlight: 'Comment your rank',
        durationSec: 4.5,
        backdrop: 'rank_plaza',
        weather: 'sparkles',
        camera: 'hero_closeup',
        sfx: 'chime',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'point', expression: 'wink', overheadTag: '? ?', overheadColor: 'purple', speechBubble: 'Comment!' },
        ],
      },
    ];

    const extraBeats = [
      {
        heading: 'Lane Rules',
        narration: `Even the vending machine checked your badge before letting you buy a soda.`,
        speaker: 'Narrator',
        captionHighlight: 'checked your badge',
        durationSec: 4.8,
        backdrop: 'school_hallway',
        weather: 'clear',
        camera: 'pan_left',
        sfx: 'chime',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'buddy', x: 0.36, facing: 'right', pose: 'shrug', expression: 'neutral', overheadTag: 'A 412', overheadColor: 'purple' },
          { characterId: 'hero', x: 0.64, facing: 'left', pose: 'idle', expression: 'wavy', overheadTag: '? ?', overheadColor: 'purple' },
        ],
      },
      {
        heading: 'The Recount',
        narration: `Judge Cole rebooted The Ranker three times, and the screen only rattled louder.`,
        speaker: 'Narrator',
        captionHighlight: 'three times',
        durationSec: 5.0,
        backdrop: 'rank_plaza',
        weather: 'sparkles',
        camera: 'shake',
        sfx: 'alarm',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'mayor', x: 0.34, facing: 'right', pose: 'point', expression: 'angry', overheadTag: 'S 1', overheadColor: 'gold' },
          { characterId: 'hero', x: 0.66, facing: 'left', pose: 'hide', expression: 'wavy', overheadTag: '? ?', overheadColor: 'purple' },
        ],
      },
      {
        heading: 'Crown Glow',
        narration: `Out of nowhere, ${heroName}'s tiny gold crown lit up the entire plaza like sunrise.`,
        speaker: 'Narrator',
        captionHighlight: 'lit up',
        durationSec: 5.0,
        backdrop: 'rank_plaza',
        weather: 'confetti',
        camera: 'zoom_in',
        sfx: 'chime',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'jump', expression: 'shocked', overheadTag: 'S 0', overheadColor: 'gold' },
        ],
      },
    ];

    const pool = [...baseBeats.slice(0, 5), ...extraBeats, ...baseBeats.slice(5)];
    let selected: typeof baseBeats;
    if (count <= baseBeats.length) {
      selected = baseBeats.slice(0, count);
    } else {
      selected = pool.slice(0, Math.min(count, pool.length));
      let i = 0;
      while (selected.length < count) {
        const b = extraBeats[i % extraBeats.length];
        selected.splice(selected.length - 1, 0, {
          ...b,
          heading: `${b.heading} ${Math.floor(i / extraBeats.length) + 2}`,
        });
        i += 1;
      }
    }
    const rawTotal = selected.reduce((sum, s) => sum + s.durationSec, 0) || 1;
    const scale = targetSec / rawTotal;
    return {
      title: title.slice(0, 62),
      townRule: rule,
      premise: `Everyone in town gets ranked by The Ranker—until ${heroName} breaks the machine with an impossible badge.`,
      videoStyle: 'rank_story',
      musicMood: 'dramatic',
      characters,
      scenes: selected.map((t, idx) => ({
        ...t,
        durationSec: Number(Math.max(3.0, Math.min(18.0, t.durationSec * scale)).toFixed(1)),
        id: `s${idx + 1}`,
        order: idx + 1,
      })),
      youtubeKit: {
        titles: [
          title.slice(0, 62),
          `In This Town, Everyone Has A Rank... (Roblox)`,
          `The Ranker Gave Me "? ?" And Broke The Town!`,
        ],
        description: `${rule}\n\nWatch ${heroName} step onto The Ranker and shock the entire plaza!\n\n#roblox #inthistown #rank #storytime`,
        tags: ['roblox', 'in this town', 'everyone has a rank', 'roblox story', 'the ranker', 'plot twist', 'roblox animation', 'gaming story', 'youtube', 'rank plaza'],
        pinnedComment: 'What rank would The Ranker give you? S, A, C, F, or ? ?!',
        thumbnailText: 'RANK: ? ?',
        thumbnailSubtext: 'EVERYONE HAS A RANK',
        thumbnailBackdrop: 'rank_plaza',
      },
    };
  }

  if (videoStyle === 'funny_chaos') {
    const characters = [
      {
        id: 'dad',
        name: 'Buff Dad',
        role: 'Giant Dad',
        skinColor: '#F2C9A0',
        shirtColor: '#EF4444',
        pantsColor: '#1E293B',
        hairColor: '#3B2314',
        hairStyle: 'short',
        accessory: 'none',
        outfitStyle: 'casual',
        bodyBuild: 'buff',
        chestLabel: '',
        scale: 1.18,
      },
      {
        id: 'boss',
        name: 'Big Boss',
        role: 'Town Boss',
        skinColor: '#D6A17B',
        shirtColor: '#22C55E',
        pantsColor: '#0F172A',
        hairColor: '#111827',
        hairStyle: 'spiky',
        accessory: 'chain',
        outfitStyle: 'casual',
        bodyBuild: 'buff',
        chestLabel: '',
        scale: 1.24,
      },
      {
        id: 'hero',
        name: heroName,
        role: 'Panicking Kid',
        skinColor: '#F2C9A0',
        shirtColor: '#A855F7',
        pantsColor: '#1E293B',
        hairColor: '#451A03',
        hairStyle: 'spiky',
        accessory: 'none',
        outfitStyle: 'hoodie',
        bodyBuild: 'tiny',
        chestLabel: '',
        scale: 0.94,
      },
      {
        id: 'friend',
        name: 'Zoe',
        role: 'Best Friend',
        skinColor: '#B57B56',
        shirtColor: '#38BDF8',
        pantsColor: '#334155',
        hairColor: '#1E1B18',
        hairStyle: 'bob',
        accessory: 'bow',
        outfitStyle: 'casual',
        bodyBuild: 'normal',
        chestLabel: '',
        scale: 0.96,
      },
    ];

    const baseBeats = [
      {
        heading: 'Meet Dad',
        narration: `${rule} And my dad took that rule way too seriously.`,
        speaker: 'Narrator',
        captionHighlight: 'way too seriously',
        durationSec: 4.8,
        backdrop: 'day_street',
        weather: 'clear',
        camera: 'low_angle',
        sfx: 'boom',
        titleTag: 'DAD',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'dad', x: 0.5, facing: 'front', pose: 'point', expression: 'angry', overheadTag: 'LVL 999', overheadColor: 'red' },
        ],
      },
      {
        heading: 'Panic Mode',
        narration: `Every time I accidentally broke the rule, ${heroName} sprinted straight down the sidewalk.`,
        speaker: 'Narrator',
        captionHighlight: 'sprinted straight',
        durationSec: 4.6,
        backdrop: 'day_street',
        weather: 'clear',
        camera: 'shake',
        sfx: 'alarm',
        titleTag: 'PANIC',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.34, facing: 'right', pose: 'shocked', expression: 'scared', overheadTag: 'OOPS', overheadColor: 'gold', speechBubble: 'MY BAD!!' },
          { characterId: 'dad', x: 0.68, facing: 'left', pose: 'walk', expression: 'angry', overheadTag: 'STOP', overheadColor: 'red' },
        ],
      },
      {
        heading: 'The Boss Arrives',
        narration: `Then Big Boss rolled up wearing a giant silver chain and laughed at the whole street.`,
        speaker: 'Narrator',
        captionHighlight: 'giant silver chain',
        durationSec: 5.0,
        backdrop: 'diner_neon',
        weather: 'sparkles',
        camera: 'low_angle',
        sfx: 'boom',
        titleTag: 'BOSS',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'boss', x: 0.5, facing: 'front', pose: 'idle', expression: 'smirk', overheadTag: 'BOSS', overheadColor: 'green', speechBubble: 'My street now.' },
        ],
      },
      {
        heading: 'Dad Vs Boss',
        narration: `Dad flexed so hard the curb cracked—and Big Boss immediately dropped his sunglasses.`,
        speaker: 'Narrator',
        captionHighlight: 'curb cracked',
        durationSec: 4.8,
        backdrop: 'day_street',
        weather: 'clear',
        camera: 'group_react',
        sfx: 'whoosh',
        titleTag: 'FLEX',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'dad', x: 0.28, facing: 'right', pose: 'point', expression: 'angry', overheadTag: 'MAX', overheadColor: 'red' },
          { characterId: 'boss', x: 0.72, facing: 'left', pose: 'shocked', expression: 'scared', overheadTag: 'UH OH', overheadColor: 'gold' },
        ],
      },
      {
        heading: 'Total Chaos',
        narration: `Suddenly, Big Boss tripped over a tiny skateboard and accidentally broke the rule twice.`,
        speaker: 'Narrator',
        captionHighlight: 'broke the rule twice',
        durationSec: 5.0,
        backdrop: 'day_street',
        weather: 'confetti',
        camera: 'shake',
        sfx: 'boom',
        titleTag: 'FAIL',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'hero', x: 0.28, facing: 'right', pose: 'jump', expression: 'happy', overheadTag: 'LOL', overheadColor: 'purple' },
          { characterId: 'boss', x: 0.68, facing: 'front', pose: 'cry', expression: 'scared', overheadTag: '-100', overheadColor: 'red' },
        ],
      },
      {
        heading: 'Dance Victory',
        narration: `So now ${heroName} runs the block—and Big Boss has to do Dad's push-ups.`,
        speaker: 'Narrator',
        captionHighlight: 'runs the block',
        durationSec: 4.6,
        backdrop: 'day_street',
        weather: 'confetti',
        camera: 'wide_street',
        sfx: 'cash',
        titleTag: 'WIN',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'dad', x: 0.25, facing: 'front', pose: 'dance', expression: 'happy', overheadTag: 'MVP', overheadColor: 'red' },
          { characterId: 'hero', x: 0.5, facing: 'front', pose: 'jump', expression: 'wink', overheadTag: '#1', overheadColor: 'gold' },
          { characterId: 'friend', x: 0.75, facing: 'front', pose: 'dance', expression: 'happy', overheadTag: 'GG', overheadColor: 'blue' },
        ],
      },
    ];

    const extraBeats = [
      {
        heading: 'Run Faster',
        narration: `Even Zoe yelled across the street telling ${heroName} to stop blinking and run!`,
        speaker: 'Zoe',
        captionHighlight: 'run',
        durationSec: 4.4,
        backdrop: 'school_hallway',
        weather: 'clear',
        camera: 'pan_right',
        sfx: 'whoosh',
        titleTag: 'RUN',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'friend', x: 0.34, facing: 'right', pose: 'wave', expression: 'shocked', overheadTag: 'HURRY', overheadColor: 'blue' },
          { characterId: 'hero', x: 0.66, facing: 'left', pose: 'shocked', expression: 'scared', overheadTag: 'HELP', overheadColor: 'purple' },
        ],
      },
      {
        heading: 'Chain Flex',
        narration: `Big Boss polished his silver chain and tried to look twice as scary as Dad.`,
        speaker: 'Narrator',
        captionHighlight: 'twice as scary',
        durationSec: 4.8,
        backdrop: 'diner_neon',
        weather: 'sparkles',
        camera: 'zoom_in',
        sfx: 'chime',
        titleTag: 'BOSS',
        signText: '',
        lanterns: false,
        cast: [
          { characterId: 'boss', x: 0.5, facing: 'front', pose: 'point', expression: 'smirk', overheadTag: 'DRIP', overheadColor: 'green' },
        ],
      },
    ];

    const pool = [...baseBeats.slice(0, 4), ...extraBeats, ...baseBeats.slice(4)];
    let selected: typeof baseBeats;
    if (count <= baseBeats.length) {
      selected = baseBeats.slice(0, count);
    } else {
      selected = pool.slice(0, Math.min(count, pool.length));
      let i = 0;
      while (selected.length < count) {
        const b = extraBeats[i % extraBeats.length];
        selected.splice(selected.length - 1, 0, {
          ...b,
          heading: `${b.heading} ${Math.floor(i / extraBeats.length) + 2}`,
        });
        i += 1;
      }
    }
    const rawTotal = selected.reduce((sum, s) => sum + s.durationSec, 0) || 1;
    const scale = targetSec / rawTotal;
    return {
      title: title.slice(0, 62),
      townRule: rule,
      premise: `Buff Dad and Big Boss turn a weird town rule into total comedy chaos for ${heroName}.`,
      videoStyle: 'funny_chaos',
      musicMood: 'upbeat',
      characters,
      scenes: selected.map((t, idx) => ({
        ...t,
        durationSec: Number(Math.max(3.0, Math.min(18.0, t.durationSec * scale)).toFixed(1)),
        id: `s${idx + 1}`,
        order: idx + 1,
      })),
      youtubeKit: {
        titles: [
          title.slice(0, 62),
          `Buff Dad vs The Boss In This Roblox Town!`,
          `Never Break The Rule Near DAD... (Roblox Funny)`,
        ],
        description: `${rule}\n\nWatch Buff Dad, Big Boss, and ${heroName} turn this town rule into pure chaos!\n\n#roblox #funny #inthistown #shorts`,
        tags: ['roblox', 'roblox funny', 'in this town', 'buff dad', 'shorts', 'roblox stories', 'comedy', 'meme', 'viral shorts', 'gaming'],
        pinnedComment: 'Who wins the flex battle: DAD or BOSS? Comment below!',
        thumbnailText: 'DAD vs BOSS',
        thumbnailSubtext: 'IN THIS TOWN...',
        thumbnailBackdrop: 'day_street',
      },
    };
  }

  const openSet = params.preferredBackdrop || 'midnight_mystery';
  const altSet = openSet === 'midnight_mystery' ? 'day_street' : 'midnight_mystery';

  const characters = [
    {
      id: 'hero',
      name: heroName,
      role: 'Protagonist',
      skinColor: '#D6A17B',
      shirtColor: '#F59E0B',
      pantsColor: '#1E293B',
      hairColor: '#3B2314',
      hairStyle: 'spiky',
      accessory: 'headband',
      outfitStyle: 'hoodie',
      chestLabel: '1',
      scale: 1.0,
    },
    {
      id: 'mayor',
      name: 'Mayor Vance',
      role: 'Town Mayor',
      skinColor: '#E5B89B',
      shirtColor: '#1E3A8A',
      pantsColor: '#0F172A',
      hairColor: '#CBD5E1',
      hairStyle: 'tophat',
      accessory: 'sash',
      outfitStyle: 'mayor',
      chestLabel: '',
      scale: 1.04,
    },
    {
      id: 'stranger',
      name: 'The Tall Stranger',
      role: 'Mysterious Guest',
      skinColor: '#E2E8F0',
      shirtColor: '#0F172A',
      pantsColor: '#020617',
      hairColor: '#020617',
      hairStyle: 'short',
      accessory: 'none',
      outfitStyle: 'suit',
      chestLabel: '',
      scale: 1.72,
    },
    {
      id: 'neighbor',
      name: 'Maya',
      role: 'Neighbor',
      skinColor: '#B57B56',
      shirtColor: '#EC4899',
      pantsColor: '#334155',
      hairColor: '#1E1B18',
      hairStyle: 'bob',
      accessory: 'bow',
      outfitStyle: 'dress',
      chestLabel: '',
      scale: 0.96,
    },
  ];

  const templates = [
    {
      heading: 'The Town Rule',
      narration: `${rule} Everyone plays it safe—except ${heroName}.`,
      speaker: 'Narrator',
      captionHighlight: heroName,
      durationSec: 5.2,
      backdrop: openSet,
      weather: openSet === 'midnight_mystery' ? 'music_notes' : 'clear',
      camera: 'wide_street',
      sfx: 'whoosh',
      signText: '',
      lanterns: false,
      cast: [
        {
          characterId: 'hero',
          x: 0.5,
          facing: 'front',
          pose: 'walk',
          expression: 'wink',
          overheadTag: 'RULE #1',
          overheadColor: 'gold',
          speechBubble: 'Watch this.',
        },
      ],
    },
    {
      heading: 'Everyone Panics',
      narration: `The whole block guards the rule like their life depends on it.`,
      speaker: 'Narrator',
      captionHighlight: 'whole block',
      durationSec: 4.8,
      backdrop: altSet,
      weather: 'clear',
      camera: 'group_react',
      sfx: 'alarm',
      signText: '',
      lanterns: false,
      cast: [
        {
          characterId: 'neighbor',
          x: 0.25,
          facing: 'front',
          pose: 'shocked',
          expression: 'scared',
          overheadTag: 'NO!',
          overheadColor: 'red',
        },
        {
          characterId: 'hero',
          x: 0.5,
          facing: 'front',
          pose: 'shrug',
          expression: 'smirk',
          overheadTag: '?',
          overheadColor: 'gold',
        },
        {
          characterId: 'mayor',
          x: 0.75,
          facing: 'front',
          pose: 'point',
          expression: 'angry',
          overheadTag: 'LAW',
          overheadColor: 'blue',
        },
      ],
    },
    {
      heading: 'The Warning',
      narration: `Mayor Vance warned that breaking the rule calls the Tall Stranger straight down Maple Street.`,
      speaker: 'Mayor Vance',
      captionHighlight: 'Tall Stranger',
      durationSec: 5.4,
      backdrop: 'midnight_mystery',
      weather: 'fog',
      camera: 'low_angle',
      sfx: 'boom',
      signText: '',
      lanterns: false,
      cast: [
        {
          characterId: 'hero',
          x: 0.3,
          facing: 'right',
          pose: 'shocked',
          expression: 'shocked',
          overheadTag: 'WAIT',
          overheadColor: 'white',
        },
        {
          characterId: 'stranger',
          x: 0.66,
          facing: 'left',
          pose: 'idle',
          expression: 'neutral',
          overheadTag: '???',
          overheadColor: 'red',
        },
      ],
    },
    {
      heading: 'Festival Night',
      narration: `Then on Festival Night, ${heroName} broke the rule right beneath the glowing lanterns.`,
      speaker: 'Narrator',
      captionHighlight: 'Festival Night',
      durationSec: 5.0,
      backdrop: 'midnight_mystery',
      weather: 'sparkles',
      camera: 'wide_street',
      sfx: 'chime',
      signText: 'FESTIVAL NIGHT',
      lanterns: true,
      cast: [
        {
          characterId: 'hero',
          x: 0.38,
          facing: 'front',
          pose: 'dance',
          expression: 'happy',
          overheadTag: '100%',
          overheadColor: 'gold',
        },
        {
          characterId: 'neighbor',
          x: 0.64,
          facing: 'front',
          pose: 'wave',
          expression: 'shocked',
          overheadTag: 'STOP!',
          overheadColor: 'red',
        },
      ],
    },
    {
      heading: 'He Arrives',
      narration: `The music stopped. The street went silent. And the Tall Stranger stepped out of the fog.`,
      speaker: 'Narrator',
      captionHighlight: 'went silent',
      durationSec: 5.2,
      backdrop: 'rooftop_storm',
      weather: 'rain',
      camera: 'low_angle',
      sfx: 'heartbeat',
      signText: '',
      lanterns: true,
      cast: [
        {
          characterId: 'hero',
          x: 0.28,
          facing: 'right',
          pose: 'hide',
          expression: 'scared',
          overheadTag: '!',
          overheadColor: 'red',
        },
        {
          characterId: 'stranger',
          x: 0.66,
          facing: 'front',
          pose: 'walk',
          expression: 'neutral',
          overheadTag: '',
          overheadColor: 'white',
        },
      ],
    },
    {
      heading: 'The Plot Twist',
      narration: `Turns out, he wasn't angry at all—he just wanted ${heroName} to teach him how to break the rule too.`,
      speaker: 'Narrator',
      captionHighlight: 'teach him',
      durationSec: 5.5,
      backdrop: 'midnight_mystery',
      weather: 'confetti',
      camera: 'hero_closeup',
      sfx: 'chime',
      signText: 'FESTIVAL NIGHT',
      lanterns: true,
      cast: [
        {
          characterId: 'hero',
          x: 0.36,
          facing: 'right',
          pose: 'jump',
          expression: 'happy',
          overheadTag: 'DEAL!',
          overheadColor: 'green',
          speechBubble: 'Watch me!',
        },
        {
          characterId: 'stranger',
          x: 0.64,
          facing: 'left',
          pose: 'dance',
          expression: 'happy',
          overheadTag: 'FRIEND',
          overheadColor: 'gold',
        },
      ],
    },
    {
      heading: 'New Town Rule',
      narration: `By sunrise, the mayor ripped up the old law and declared a new rule for everyone on the block.`,
      speaker: 'Narrator',
      captionHighlight: 'new rule',
      durationSec: 4.9,
      backdrop: 'day_street',
      weather: 'confetti',
      camera: 'group_react',
      sfx: 'cash',
      signText: '',
      lanterns: false,
      cast: [
        {
          characterId: 'mayor',
          x: 0.28,
          facing: 'front',
          pose: 'wave',
          expression: 'happy',
          overheadTag: 'FREE',
          overheadColor: 'green',
        },
        {
          characterId: 'hero',
          x: 0.52,
          facing: 'front',
          pose: 'jump',
          expression: 'wink',
          overheadTag: '#1',
          overheadColor: 'gold',
        },
        {
          characterId: 'neighbor',
          x: 0.75,
          facing: 'front',
          pose: 'dance',
          expression: 'happy',
          overheadTag: 'WIN',
          overheadColor: 'green',
        },
      ],
    },
    {
      heading: 'Your Turn',
      narration: `What rule would you break first in this town? Comment below before sundown.`,
      speaker: 'Narrator',
      captionHighlight: 'Comment below',
      durationSec: 4.4,
      backdrop: openSet,
      weather: 'sparkles',
      camera: 'hero_closeup',
      sfx: 'chime',
      signText: '',
      lanterns: false,
      cast: [
        {
          characterId: 'hero',
          x: 0.5,
          facing: 'front',
          pose: 'point',
          expression: 'wink',
          overheadTag: 'YOU?',
          overheadColor: 'gold',
          speechBubble: 'Comment!',
        },
      ],
    },
  ];

  const extraMiddleBeats = [
    {
      heading: 'Whispered Rumors',
      narration: `Every kid at school whispered about what happened to the last person who tested the law.`,
      speaker: 'Narrator',
      captionHighlight: 'last person',
      durationSec: 5.0,
      backdrop: 'school_hallway',
      weather: 'clear',
      camera: 'pan_right',
      sfx: 'heartbeat',
      signText: '',
      lanterns: false,
      cast: [
        { characterId: 'neighbor', x: 0.34, facing: 'right', pose: 'shrug', expression: 'scared', overheadTag: 'SHH!', overheadColor: 'red' },
        { characterId: 'hero', x: 0.66, facing: 'left', pose: 'idle', expression: 'neutral', overheadTag: 'WHY?', overheadColor: 'gold' },
      ],
    },
    {
      heading: 'The Locked Sign',
      narration: `Down by the corner diner, the old warning board started blinking red right at midnight.`,
      speaker: 'Narrator',
      captionHighlight: 'blinking red',
      durationSec: 5.0,
      backdrop: 'diner_neon',
      weather: 'fog',
      camera: 'zoom_in',
      sfx: 'alarm',
      signText: 'NO BREAKING',
      lanterns: false,
      cast: [
        { characterId: 'hero', x: 0.5, facing: 'front', pose: 'shocked', expression: 'shocked', overheadTag: '00:10', overheadColor: 'red' },
      ],
    },
    {
      heading: 'Close Call',
      narration: `${heroName} froze halfway across the square as footsteps echoed straight behind the fence.`,
      speaker: 'Narrator',
      captionHighlight: 'footsteps echoed',
      durationSec: 5.2,
      backdrop: 'midnight_mystery',
      weather: 'fog',
      camera: 'shake',
      sfx: 'whoosh',
      signText: '',
      lanterns: false,
      cast: [
        { characterId: 'hero', x: 0.42, facing: 'right', pose: 'hide', expression: 'scared', overheadTag: '!', overheadColor: 'red' },
      ],
    },
    {
      heading: 'Secret Clue',
      narration: `Taped behind the mayor's statue was a dusty note: "He is only watching because he is lonely."`,
      speaker: 'Narrator',
      captionHighlight: 'lonely',
      durationSec: 5.2,
      backdrop: openSet,
      weather: 'sparkles',
      camera: 'hero_closeup',
      sfx: 'chime',
      signText: '',
      lanterns: false,
      cast: [
        { characterId: 'hero', x: 0.36, facing: 'front', pose: 'point', expression: 'shocked', overheadTag: 'CLUE', overheadColor: 'blue' },
        { characterId: 'neighbor', x: 0.66, facing: 'left', pose: 'idle', expression: 'neutral', overheadTag: 'READ IT', overheadColor: 'white' },
      ],
    },
    {
      heading: 'Midnight Pact',
      narration: `Maya begged ${heroName} to go home, yet ${heroName} refused to spend another night living in fear.`,
      speaker: 'Maya',
      captionHighlight: 'living in fear',
      durationSec: 5.2,
      backdrop: 'mansion_sunset',
      weather: 'clear',
      camera: 'pan_left',
      sfx: 'heartbeat',
      signText: '',
      lanterns: false,
      cast: [
        { characterId: 'neighbor', x: 0.32, facing: 'right', pose: 'cry', expression: 'sad', overheadTag: 'STAY', overheadColor: 'blue' },
        { characterId: 'hero', x: 0.66, facing: 'left', pose: 'wave', expression: 'wink', overheadTag: 'BRAVE', overheadColor: 'gold' },
      ],
    },
    {
      heading: 'The Crowd Gathers',
      narration: `By ten o'clock, every single window snapped open and the whole neighborhood held its breath.`,
      speaker: 'Narrator',
      captionHighlight: 'held its breath',
      durationSec: 5.0,
      backdrop: 'midnight_mystery',
      weather: 'fog',
      camera: 'wide_street',
      sfx: 'heartbeat',
      signText: '',
      lanterns: true,
      cast: [
        { characterId: 'mayor', x: 0.28, facing: 'front', pose: 'shocked', expression: 'scared', overheadTag: 'NO!', overheadColor: 'red' },
        { characterId: 'hero', x: 0.52, facing: 'front', pose: 'idle', expression: 'smirk', overheadTag: 'WATCH', overheadColor: 'gold' },
        { characterId: 'neighbor', x: 0.76, facing: 'front', pose: 'shocked', expression: 'shocked', overheadTag: '?!', overheadColor: 'white' },
      ],
    },
    {
      heading: 'Final Countdown',
      narration: `Three seconds. Two seconds. One—and the rule was officially shattered in front of everyone.`,
      speaker: 'Narrator',
      captionHighlight: 'officially shattered',
      durationSec: 5.0,
      backdrop: 'midnight_mystery',
      weather: 'music_notes',
      camera: 'zoom_in',
      sfx: 'boom',
      signText: 'ZERO',
      lanterns: true,
      cast: [
        { characterId: 'hero', x: 0.5, facing: 'front', pose: 'jump', expression: 'wink', overheadTag: '00:00', overheadColor: 'red' },
      ],
    },
    {
      heading: 'Face To Face',
      narration: `For five agonizing seconds, nobody breathed while the Tall Stranger leaned straight down.`,
      speaker: 'Narrator',
      captionHighlight: 'nobody breathed',
      durationSec: 5.1,
      backdrop: 'midnight_mystery',
      weather: 'fog',
      camera: 'low_angle',
      sfx: 'heartbeat',
      signText: '',
      lanterns: false,
      cast: [
        { characterId: 'stranger', x: 0.36, facing: 'right', pose: 'idle', expression: 'neutral', overheadTag: '...', overheadColor: 'white' },
        { characterId: 'hero', x: 0.66, facing: 'left', pose: 'idle', expression: 'scared', overheadTag: 'GULP', overheadColor: 'gold' },
      ],
    },
  ];

  // Assemble opening + rich middle beats + climax + finale to cleanly fit 4 to 24 scenes
  const orderedPool = [
    templates[0],
    templates[1],
    templates[2],
    ...extraMiddleBeats,
    templates[3],
    templates[4],
    templates[5],
    templates[6],
    templates[7],
  ];

  let selected: typeof templates;
  if (count <= templates.length) {
    selected = templates.slice(0, count);
  } else {
    selected = orderedPool.slice(0, Math.min(count, orderedPool.length));
    // If count exceeds pool size, append crisp callback beats before the finale
    let extraIdx = 0;
    while (selected.length < count) {
      const base = extraMiddleBeats[extraIdx % extraMiddleBeats.length];
      selected.splice(selected.length - 1, 0, {
        ...base,
        heading: `${base.heading} Pt. ${Math.floor(extraIdx / extraMiddleBeats.length) + 2}`,
      });
      extraIdx += 1;
    }
  }

  const rawTotal = selected.reduce((sum, s) => sum + s.durationSec, 0) || 1;
  const scale = targetSec / rawTotal;

  const scenes = selected.map((t, idx) => ({
    ...t,
    durationSec: Number(Math.max(3.0, Math.min(18.0, t.durationSec * scale)).toFixed(1)),
    id: `s${idx + 1}`,
    order: idx + 1,
  }));

  return {
    title: title.slice(0, 62),
    townRule: rule,
    premise: `${heroName} challenges the town's strangest rule on Festival Night and uncovers a shocking twist.`,
    musicMood: params.tone.toLowerCase().includes('funny') ? 'upbeat' : 'suspense',
    characters,
    scenes,
    youtubeKit: {
      titles: [
        title.slice(0, 62),
        `${title.slice(0, 44)}... (WAIT FOR THE END)`,
        `I Broke the #1 Rule in This Roblox Town!`,
      ],
      description: `${rule}\n\nWatch what happens when ${heroName} finally breaks the rule on Festival Night!\n\n#roblox #inthistown #shorts #storytime`,
      tags: [
        'roblox',
        'in this town',
        'roblox stories',
        'youtube shorts',
        'roblox storytime',
        'plot twist',
        'town rules',
        'roblox animation',
        'viral shorts',
        'gaming stories',
      ],
      pinnedComment: 'Would you break this town rule or play it safe? Tell us below!',
      thumbnailText: 'RULE BROKEN!',
      thumbnailSubtext: 'IN THIS TOWN...',
      thumbnailBackdrop: openSet,
    },
  };
}
