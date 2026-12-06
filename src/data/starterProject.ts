import type { Cutscene, GameGenre, GameProject, MusicTrack, TileType } from '../types/game';
import { getUiLang, tl } from '../i18n/extra';

export const BUILTIN_MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'bgm_starlight',
    name: 'Starlight Observatory',
    source: 'builtin',
    mood: 'starlight',
    bpm: 82,
    description: 'Dreamy ambient synth for sci-fi mysteries and night skies.',
  },
  {
    id: 'bgm_village',
    name: 'Lantern Grove Village',
    source: 'builtin',
    mood: 'village',
    bpm: 96,
    description: 'Warm, cozy melody for peaceful towns and friendly NPCs.',
  },
  {
    id: 'bgm_mystery',
    name: 'Whispering Ruins',
    source: 'builtin',
    mood: 'mystery',
    bpm: 74,
    description: 'Mysterious echoing tones for vaults, caves, and secrets.',
  },
  {
    id: 'bgm_adventure',
    name: 'Horizon Quest',
    source: 'builtin',
    mood: 'adventure',
    bpm: 120,
    description: 'Upbeat RPG adventure theme for exploration and travel.',
  },
  {
    id: 'bgm_piano',
    name: 'Memories & Choices',
    source: 'builtin',
    mood: 'piano',
    bpm: 70,
    description: 'Gentle emotional theme for cutscenes and endings.',
  },
  {
    id: 'bgm_boss',
    name: 'Shadow Confrontation',
    source: 'builtin',
    mood: 'boss',
    bpm: 138,
    description: 'Dramatic high-tension rhythm for climactic cutscenes.',
  },
];

export const createEmptyGrid = (width = 14, height = 9, fill: TileType = 'grass'): TileType[] => {
  const tiles: TileType[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        tiles.push('wall');
      } else {
        tiles.push(fill);
      }
    }
  }
  return tiles;
};

const createVillageGrid = (): TileType[] => {
  const w = 14;
  const h = 9;
  const tiles = createEmptyGrid(w, h, 'grass');
  const set = (x: number, y: number, t: TileType) => {
    if (x >= 0 && x < w && y >= 0 && y < h) tiles[y * w + x] = t;
  };
  for (let x = 2; x <= 11; x++) set(x, 4, 'path');
  for (let y = 2; y <= 6; y++) set(6, y, 'path');
  set(2, 2, 'water');
  set(3, 2, 'water');
  set(2, 3, 'water');
  set(3, 3, 'water');
  set(9, 2, 'flower');
  set(10, 2, 'flower');
  set(9, 6, 'flower');
  set(10, 6, 'flower');
  set(12, 4, 'portal');
  set(4, 6, 'wood');
  set(5, 6, 'wood');
  return tiles;
};

const createShrineGrid = (): TileType[] => {
  const w = 14;
  const h = 9;
  const tiles = createEmptyGrid(w, h, 'stone');
  const set = (x: number, y: number, t: TileType) => {
    if (x >= 0 && x < w && y >= 0 && y < h) tiles[y * w + x] = t;
  };
  for (let x = 2; x <= 11; x++) set(x, 4, 'wood');
  set(1, 4, 'portal');
  set(5, 2, 'water');
  set(8, 2, 'water');
  set(5, 6, 'water');
  set(8, 6, 'water');
  set(11, 4, 'flower');
  return tiles;
};

export function createBlankProject(genre: GameGenre = 'visual-novel'): GameProject {
  const sceneId = 'scene_1';
  const heroId = 'char_hero';
  const startNodeId = 'node_start';
  return {
    version: 2,
    id: `proj_${Date.now()}`,
    title: tl('Новая игра', 'New Game'),
    subtitle: '',
    author: tl('Инди-разработчик', 'Indie Developer'),
    genre,
    accentColor: '#0099db',
    startingSceneId: sceneId,
    titleBgSceneId: sceneId,
    resolution: '1920x1080',
    dialogueBoxColor: '#090d18',
    fontStyle: 'sans',
    textSpeed: 'normal',
    gameLanguage: getUiLang(),
    autoSaveEnabled: true,
    performanceMode: 'auto',
    buildVersion: '1.0.0',
    steamAppId: '480',
    steamDepotId: '481',
    uiSettings: {
      menuLayout: 'centered',
      dialogueOpacity: 0.92,
      dialogueRadius: 16,
      hudVisible: true,
      pauseEnabled: true,
      showSpeakerTag: true,
      settingsEnabled: true,
    },
    assets: [],
    items: [],
    customTiles: [],
    customProps: [],
    gameTranslations: {},
    variables: [],
    musicTracks: [...BUILTIN_MUSIC_TRACKS],
    cutscenes: [],
    characters: [
      {
        id: heroId,
        name: tl('Герой', 'Hero'),
        role: tl('Главный герой', 'Protagonist'),
        bio: '',
        themeColor: '#2ce8f5',
        voicePitch: 1.0,
        isPlayer: true,
        spriteSize: 16,
        avatarMode: 'builder',
        defaultExpression: 'neutral',
        stats: { hp: 100, speed: 5, attack: 10, startingItems: '' },
        customStats: [
          { id: 'hp', name: 'HP', type: 'number', value: '100', maxValue: '100', showInHud: true },
        ],
        avatar: {
          archetype: 'hero',
          skinTone: '#e8b796',
          hairStyle: 'short',
          hairColor: '#262b44',
          eyeColor: '#2ce8f5',
          outfitStyle: 'jacket',
          outfitColor: '#0099db',
          accentColor: '#feae34',
          accessory: 'none',
          heldItem: 'none',
          amulet: 'none',
        },
      },
    ],
    scenes: [
      {
        id: sceneId,
        name: (({ ru: 'Сцена', zh: '场景', ja: 'シーン', ko: '장면' } as Record<string, string>)[getUiLang()] || 'Scene') + ' 1',
        description: '',
        visualMode: 'atmosphere',
        atmosphere: {
          timeOfDay: 'day',
          skyTop: '#0284c7',
          skyBottom: '#7dd3fc',
          groundColor: '#15803d',
          accentProp: 'mountains',
          weather: 'none',
        },
        entryNodeId: genre === 'visual-novel' ? startNodeId : '',
        gridWidth: 14,
        gridHeight: 9,
        tiles: createEmptyGrid(14, 9, 'grass'),
        foregroundTiles: new Array(14 * 9).fill(null),
        playerSpawn: { x: 2, y: 4 },
        npcs: [],
        triggers: [],
        placedProps: [],
        placedCharacters: [],
      },
    ],
    plotNodes: [
      {
        id: startNodeId,
        type: 'start',
        title: ({ ru: 'Начало', zh: '开始', ja: 'はじまり', ko: '시작' } as Record<string, string>)[getUiLang()] || 'Start',
        x: 100,
        y: 120,
        expression: 'neutral',
        sceneId,
        text: '',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function createStarterProject(genre: GameGenre = 'visual-novel'): GameProject {
  const isRpg = genre === 'topdown-rpg';

  const starterCutscenes: Cutscene[] = [
    {
      id: 'cut_awakening',
      title: isRpg ? 'Shrine Gate Awakening' : 'Star Vault Opening',
      description: 'Cinematic transition played right between dialogues when unlocking the gate.',
      musicTrackId: 'bgm_piano',
      frames: [
        {
          id: 'frame_1',
          sceneId: 'scene_1',
          characterId: 'char_aria',
          expression: 'surprised',
          caption: isRpg
            ? 'Suddenly, the ancient lanterns ignite in golden light across the grove...'
            : 'A beam of starlight pierces the clouds as the Vault coordinates align...',
          cameraEffect: 'zoom-in',
          durationSec: 4,
        },
        {
          id: 'frame_2',
          sceneId: 'scene_2',
          characterId: 'char_hero',
          expression: 'happy',
          caption: 'The sealed passage opens before you. A new chapter begins!',
          cameraEffect: 'pan-right',
          durationSec: 4,
        },
      ],
    },
  ];

  return {
    version: 2,
    id: `proj_${Date.now()}`,
    title: isRpg ? 'Lantern Grove Quest' : 'Echoes of Starlight',
    subtitle: isRpg
      ? 'A cozy 2D adventure across enchanted ruins'
      : 'An interactive sci-fi mystery above the clouds',
    author: 'Indie Creator',
    genre,
    accentColor: isRpg ? '#10b981' : '#8b5cf6',
    startingSceneId: 'scene_1',
    titleMusicTrackId: isRpg ? 'bgm_village' : 'bgm_starlight',
    updatedAt: new Date().toISOString(),
    musicTracks: [...BUILTIN_MUSIC_TRACKS],
    cutscenes: starterCutscenes,
    variables: [
      {
        id: 'var_trust',
        name: 'Trust',
        type: 'number',
        initialValue: '1',
        description: 'How much your companion trusts you',
      },
      {
        id: 'var_key',
        name: 'HasStarKey',
        type: 'boolean',
        initialValue: 'false',
        description: 'Unlocks the hidden vault ending',
      },
    ],
    characters: [
      {
        id: 'char_aria',
        name: isRpg ? 'Elder Rowan' : 'Aria',
        role: isRpg ? 'Village Keeper' : 'Astromancer',
        bio: isRpg
          ? 'Protector of the Lantern Grove who knows ancient trail secrets.'
          : 'Lead navigator of the Sky Observatory searching for lost constellations.',
        themeColor: '#a78bfa',
        voicePitch: 1.15,
        avatarMode: 'builder',
        defaultExpression: 'happy',
        avatar: {
          skinTone: '#f5cfa0',
          hairStyle: isRpg ? 'hood' : 'long',
          hairColor: isRpg ? '#cbd5e1' : '#38bdf8',
          eyeColor: '#6366f1',
          outfitStyle: 'robe',
          outfitColor: '#4c1d95',
          accentColor: '#f59e0b',
          accessory: isRpg ? 'glasses' : 'crown',
        },
      },
      {
        id: 'char_kael',
        name: isRpg ? 'Kitsune Spirit' : 'Kael',
        role: isRpg ? 'Shrine Guardian' : 'Sky Sentinel',
        bio: isRpg
          ? 'Playful spirit watching over the ancient stones.'
          : 'Veteran scout guarding the upper spire.',
        themeColor: '#34d399',
        voicePitch: 0.92,
        avatarMode: 'builder',
        defaultExpression: 'neutral',
        avatar: {
          skinTone: '#e8b48a',
          hairStyle: 'spiky',
          hairColor: isRpg ? '#f97316' : '#f43f5e',
          eyeColor: '#10b981',
          outfitStyle: isRpg ? 'cloak' : 'armor',
          outfitColor: '#0f766e',
          accentColor: '#38bdf8',
          accessory: 'scarf',
        },
      },
      {
        id: 'char_hero',
        name: 'You (Nova)',
        role: 'Protagonist',
        bio: 'The player character stepping into a new world.',
        themeColor: '#f59e0b',
        voicePitch: 1.0,
        avatarMode: 'builder',
        defaultExpression: 'surprised',
        avatar: {
          skinTone: '#f1c27d',
          hairStyle: 'short',
          hairColor: '#1e293b',
          eyeColor: '#f59e0b',
          outfitStyle: 'jacket',
          outfitColor: '#1d4ed8',
          accentColor: '#fbbf24',
          accessory: 'visor',
        },
      },
    ],
    scenes: [
      {
        id: 'scene_1',
        name: isRpg ? 'Lantern Village Square' : 'Sky Observatory Deck',
        description: isRpg
          ? 'Walk around the square, talk to Elder Rowan, or enter the portal east.'
          : 'A starlit glass balcony overlooking a neon-lit cloud city.',
        visualMode: 'atmosphere',
        musicTrackId: isRpg ? 'bgm_village' : 'bgm_starlight',
        atmosphere: {
          timeOfDay: isRpg ? 'sunset' : 'night',
          skyTop: isRpg ? '#1e1b4b' : '#090d1f',
          skyBottom: isRpg ? '#ea580c' : '#312e81',
          groundColor: isRpg ? '#14532d' : '#1e293b',
          accentProp: isRpg ? 'forest' : 'city',
          weather: isRpg ? 'fireflies' : 'stars',
        },
        entryNodeId: 'node_start',
        gridWidth: 14,
        gridHeight: 9,
        tiles: createVillageGrid(),
        playerSpawn: { x: 2, y: 4 },
        triggers: [
          {
            id: 'trig_chest_1',
            type: 'pickup_chest',
            x: 10,
            y: 2,
            label: 'Star Key Chest',
            rewardVarId: 'var_key',
            rewardValue: 'true',
            once: true,
          },
          {
            id: 'trig_portal_1',
            type: 'portal',
            x: 12,
            y: 4,
            label: 'To Shrine / Vault',
            targetSceneId: 'scene_2',
          },
        ],
        npcs: [
          {
            id: 'npc_1',
            characterId: 'char_aria',
            x: 6,
            y: 3,
            label: isRpg ? 'Elder Rowan' : 'Aria',
            startNodeId: 'node_dia_1',
          },
          {
            id: 'npc_2',
            characterId: 'char_kael',
            x: 9,
            y: 5,
            label: isRpg ? 'Kitsune' : 'Kael',
            startNodeId: 'node_choice_1',
          },
        ],
      },
      {
        id: 'scene_2',
        name: isRpg ? 'Whispering Shrine' : 'Ancient Star Vault',
        description: isRpg
          ? 'Mysterious stone courtyard humming with old magic.'
          : 'A hidden chamber floating in orbit where constellations are forged.',
        visualMode: 'atmosphere',
        musicTrackId: 'bgm_mystery',
        atmosphere: {
          timeOfDay: 'neon',
          skyTop: '#020617',
          skyBottom: '#0f766e',
          groundColor: '#1e1b4b',
          accentProp: 'ruins',
          weather: 'fireflies',
        },
        entryNodeId: 'node_vault',
        gridWidth: 14,
        gridHeight: 9,
        tiles: createShrineGrid(),
        playerSpawn: { x: 2, y: 4 },
        triggers: [
          {
            id: 'trig_portal_2',
            type: 'portal',
            x: 1,
            y: 4,
            label: 'Back to Square',
            targetSceneId: 'scene_1',
          },
        ],
        npcs: [
          {
            id: 'npc_3',
            characterId: 'char_kael',
            x: 10,
            y: 4,
            label: 'Vault Keeper',
            startNodeId: 'node_vault',
          },
        ],
      },
    ],
    plotNodes: [
      {
        id: 'node_start',
        type: 'start',
        title: 'Opening Scene',
        x: 60,
        y: 160,
        text: 'Begin Adventure',
        nextNodeId: 'node_narr_1',
      },
      {
        id: 'node_narr_1',
        type: 'narration',
        title: 'Set the Mood',
        x: 300,
        y: 160,
        text: isRpg
          ? 'Lanterns flicker along the cobblestone path as dusk settles over the grove.'
          : 'High above the cloudline, the observatory telescope hums with a strange signal.',
        nextNodeId: 'node_dia_1',
      },
      {
        id: 'node_dia_1',
        type: 'dialogue',
        title: 'First Greeting',
        x: 560,
        y: 160,
        characterId: 'char_aria',
        expression: 'happy',
        text: isRpg
          ? 'Ah, Nova! You arrived just in time. The Whispering Shrine awakened tonight!'
          : 'Nova! Look at the star chart—someone unlocked the Ancient Star Vault!',
        nextNodeId: 'node_choice_1',
      },
      {
        id: 'node_choice_1',
        type: 'choice',
        title: 'Player Response',
        x: 840,
        y: 160,
        characterId: 'char_hero',
        expression: 'surprised',
        text: 'How do you respond?',
        choices: [
          {
            id: 'ch_1',
            text: '"Take this Star Key—let us investigate together!"',
            targetNodeId: 'node_var_key',
            effectVarId: 'var_trust',
            effectOp: 'add',
            effectValue: '1',
          },
          {
            id: 'ch_2',
            text: '"Wait here. I should check the perimeter first."',
            targetNodeId: 'node_dia_cautious',
          },
        ],
      },
      {
        id: 'node_var_key',
        type: 'variable',
        title: 'Obtain Star Key',
        x: 1120,
        y: 80,
        text: 'You received the glowing Star Key!',
        variableId: 'var_key',
        variableOp: 'set',
        variableValue: 'true',
        nextNodeId: 'node_cutscene_1',
      },
      {
        id: 'node_cutscene_1',
        type: 'cutscene',
        title: 'Gate Awakening Cutscene',
        x: 1380,
        y: 80,
        cutsceneId: 'cut_awakening',
        text: 'Playing cinematic cutscene...',
        nextNodeId: 'node_scene_vault',
      },
      {
        id: 'node_dia_cautious',
        type: 'dialogue',
        title: 'Scout Warning',
        x: 1120,
        y: 280,
        characterId: 'char_kael',
        expression: 'angry',
        text: 'Careful! Shadows are moving near the outer ridge. Stay sharp if you head inside.',
        nextNodeId: 'node_ending_scout',
      },
      {
        id: 'node_scene_vault',
        type: 'scene_change',
        title: 'Enter Vault / Shrine',
        x: 1640,
        y: 80,
        text: 'Traveling to the hidden chamber...',
        targetSceneId: 'scene_2',
        nextNodeId: 'node_vault',
      },
      {
        id: 'node_vault',
        type: 'dialogue',
        title: 'Vault Discovery',
        x: 1900,
        y: 80,
        characterId: 'char_aria',
        expression: 'surprised',
        text: 'The crystal core responds to your Star Key! You unlocked the true mystery of this world.',
        nextNodeId: 'node_ending_true',
      },
      {
        id: 'node_ending_true',
        type: 'ending',
        title: 'True Ending',
        x: 2160,
        y: 80,
        endingTitle: 'Keeper of Starlight',
        text: 'Together with your companion, you restored the ancient beacon and opened a new chapter!',
      },
      {
        id: 'node_ending_scout',
        type: 'ending',
        title: 'Cautious Ending',
        x: 1380,
        y: 280,
        endingTitle: 'Guardian at the Gate',
        text: 'You secured the perimeter before dawn, saving the secret for another expedition.',
      },
    ],
  };
}
