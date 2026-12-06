import type { GameCharacter, GameProject, GameScene, PlotNode } from '../types/game';
import { createBlankProject, createEmptyGrid } from './starterProject';
import { BIOMES, type BiomeKey } from '../utils/biomes';
import { tl } from '../i18n/extra';

/** Ready-made beginner projects: small, complete, and every step already wired. */

const atmosphere = (key: BiomeKey): GameScene['atmosphere'] => {
  const b = BIOMES.find((x) => x.key === key)!;
  return { timeOfDay: b.timeOfDay, skyTop: b.skyTop, skyBottom: b.skyBottom, groundColor: b.groundColor, weather: b.weather, accentProp: b.accentProp };
};

const npcLook = (id: string, name: string, colors: { hair: string; outfit: string; theme: string }, extra: Partial<GameCharacter> = {}): GameCharacter => ({
  id,
  name,
  role: tl('Персонаж', 'Character'),
  bio: '',
  themeColor: colors.theme,
  voicePitch: 1,
  spriteSize: 16,
  avatarMode: 'builder',
  defaultExpression: 'neutral',
  stats: { hp: 100, speed: 5, attack: 10, startingItems: '' },
  customStats: [{ id: 'hp', name: 'HP', type: 'number', value: '100', maxValue: '100', showInHud: false }],
  avatar: {
    archetype: 'mage',
    skinTone: '#f3d2b3',
    hairStyle: 'long',
    hairColor: colors.hair,
    eyeColor: '#63c74d',
    outfitStyle: 'robe',
    outfitColor: colors.outfit,
    accentColor: '#feae34',
    accessory: 'none',
    heldItem: 'none',
    amulet: 'none',
  },
  ...extra,
});

const node = (n: Partial<PlotNode> & Pick<PlotNode, 'id' | 'type' | 'title'>): PlotNode => ({
  x: 0,
  y: 0,
  text: '',
  expression: 'neutral',
  speakerPosition: 'center',
  stageEffect: 'none',
  sfxType: 'none',
  ...n,
});

/** Lay steps out left-to-right, branches on separate rows, so the graph reads at a glance. */
const layout = (nodes: PlotNode[], rows: Record<string, [number, number]>) =>
  nodes.map((n) => (rows[n.id] ? { ...n, x: 60 + rows[n.id][0] * 265, y: 80 + rows[n.id][1] * 160 } : n));

/** Visual novel: 3 backgrounds, 2 characters, a counter, a choice that changes it, a gated option and 2 endings. */
export function createStoryTemplate(): GameProject {
  const p = createBlankProject('visual-novel');
  const hero = { ...p.characters[0], name: tl('Аня', 'Anya') };
  const mira = npcLook('char_mira', tl('Мира', 'Mira'), { hair: '#b13e53', outfit: '#68386c', theme: '#f77622' });
  const scenes: GameScene[] = [
    { ...p.scenes[0], id: 'scene_city', name: tl('Ночной город', 'Night city'), atmosphere: atmosphere('citadel'), entryNodeId: 'n_start' },
    { ...p.scenes[0], id: 'scene_grove', name: tl('Роща на закате', 'Sunset grove'), atmosphere: atmosphere('sunset'), entryNodeId: '' },
    { ...p.scenes[0], id: 'scene_ruins', name: tl('Старые руины', 'Old ruins'), atmosphere: atmosphere('ruins'), entryNodeId: '' },
  ];
  const trust = { id: 'var_trust', name: tl('доверие', 'trust'), type: 'number' as const, initialValue: '0', description: tl('Растёт, когда Аня помогает Мире', 'Grows when Anya helps Mira') };
  const nodes = layout(
    [
      node({ id: 'n_start', type: 'start', title: tl('Начало', 'Opening'), sceneId: 'scene_city', text: tl('Полночь. Город спит, и только в окне старой башни горит свет.', 'Midnight. The city sleeps — only a window in the old tower is lit.'), nextNodeId: 'n_meet' }),
      node({ id: 'n_meet', type: 'dialogue', title: tl('Встреча', 'Meeting'), characterId: mira.id, sceneId: 'scene_city', expression: 'surprised', text: tl('Ты тоже видишь этот свет? Я иду туда. Пойдёшь со мной?', 'You see that light too? I am going there. Will you come?'), nextNodeId: 'n_choice1' }),
      node({
        id: 'n_choice1',
        type: 'choice',
        title: tl('Пойти с Мирой?', 'Go with Mira?'),
        characterId: hero.id,
        sceneId: 'scene_city',
        text: tl('Что ответишь?', 'What will you say?'),
        choices: [
          { id: 'c1a', text: tl('Конечно, вместе не страшно', 'Sure, it is less scary together'), targetNodeId: 'n_grove', effectVarId: trust.id, effectOp: 'add', effectValue: '1' },
          { id: 'c1b', text: tl('Иди одна, я посмотрю издалека', 'Go alone, I will watch from afar'), targetNodeId: 'n_grove' },
        ],
      }),
      node({ id: 'n_grove', type: 'narration', title: tl('Дорога через рощу', 'Road through the grove'), sceneId: 'scene_grove', text: tl('Тропа вывела к роще. Светлячки кружат над травой, а башня всё ближе.', 'The path leads to a grove. Fireflies circle the grass; the tower is closer now.'), nextNodeId: 'n_ruins' }),
      node({ id: 'n_ruins', type: 'dialogue', title: tl('У двери', 'At the door'), characterId: mira.id, sceneId: 'scene_ruins', text: tl('Дверь заперта. Кажется, тут нужен кто-то, кому я доверяю…', 'The door is locked. I think it needs someone I trust…'), nextNodeId: 'n_choice2' }),
      node({
        id: 'n_choice2',
        type: 'choice',
        title: tl('Как открыть дверь?', 'How to open the door?'),
        characterId: hero.id,
        sceneId: 'scene_ruins',
        text: tl('Что делаешь?', 'What do you do?'),
        choices: [
          { id: 'c2a', text: tl('Взять Миру за руку и открыть вместе', 'Take Mira’s hand and open it together'), targetNodeId: 'n_end_good', conditionVarId: trust.id, conditionOp: 'gte', conditionValue: '1' },
          { id: 'c2b', text: tl('Попробовать выбить дверь', 'Try to break the door'), targetNodeId: 'n_end_alone' },
        ],
      }),
      node({ id: 'n_end_good', type: 'ending', title: tl('Свет в башне', 'Light in the tower'), endingTitle: tl('Свет в башне', 'Light in the tower'), sceneId: 'scene_ruins', text: tl('Дверь открылась сама. Внутри — тёплый свет и старая карта звёзд. Ваше путешествие только начинается.', 'The door opens by itself. Inside: warm light and an old star map. Your journey has just begun.') }),
      node({ id: 'n_end_alone', type: 'ending', title: tl('Закрытая дверь', 'The closed door'), endingTitle: tl('Закрытая дверь', 'The closed door'), sceneId: 'scene_ruins', text: tl('Дверь не поддалась. Мира ушла одна, а свет в окне погас.', 'The door did not move. Mira left alone, and the light went out.') }),
    ],
    { n_start: [0, 0], n_meet: [1, 0], n_choice1: [2, 0], n_grove: [3, 0], n_ruins: [4, 0], n_choice2: [5, 0], n_end_good: [6, 0], n_end_alone: [6, 1] },
  );
  return {
    ...p,
    title: tl('Свет в башне', 'Light in the Tower'),
    subtitle: tl('Короткая история с выбором', 'A short story with choices'),
    characters: [hero, mira],
    scenes,
    startingSceneId: 'scene_city',
    titleBgSceneId: 'scene_city',
    variables: [trust],
    plotNodes: nodes,
    startNodeId: 'n_start',
  };
}

/** Top-down RPG: talk to an NPC, find the item in a chest, bring it back — the classic fetch quest. */
export function createQuestTemplate(): GameProject {
  const p = createBlankProject('topdown-rpg');
  const hero = { ...p.characters[0], name: tl('Путник', 'Traveller') };
  const boris = npcLook('char_boris', tl('Борис', 'Boris'), { hair: '#f4f4f4', outfit: '#7a3b1e', theme: '#feae34' }, {
    avatar: { archetype: 'rogue', skinTone: '#c68a5e', hairStyle: 'short', hairColor: '#f4f4f4', eyeColor: '#5a6988', outfitStyle: 'cloak', outfitColor: '#7a3b1e', accentColor: '#feae34', accessory: 'none', heldItem: 'staff', amulet: 'none' },
  });
  const w = 14;
  const h = 9;
  const tiles = createEmptyGrid(w, h, 'grass');
  const set = (x: number, y: number, t: (typeof tiles)[number]) => (tiles[y * w + x] = t);
  for (let x = 2; x <= 11; x++) set(x, 4, 'path');
  for (let x = 4; x <= 9; x++) set(x, 7, 'water');
  set(11, 6, 'chest');
  set(2, 2, 'tree');
  set(3, 2, 'tree');
  set(10, 2, 'house');
  set(12, 2, 'flower');
  const hasLantern = { id: 'var_lantern', name: tl('есть_фонарь', 'has_lantern'), type: 'boolean' as const, initialValue: 'false', description: tl('Включается, когда фонарь найден', 'Turns on when the lantern is found') };
  const questTaken = { id: 'var_quest', name: tl('квест_взят', 'quest_taken'), type: 'boolean' as const, initialValue: 'false', description: tl('Игрок пообещал помочь Борису', 'The player promised to help Boris') };
  const scene: GameScene = {
    ...p.scenes[0],
    id: 'scene_village',
    name: tl('Деревня у реки', 'Riverside village'),
    tiles,
    collisions: tiles.map((t) => t === 'wall' || t === 'water' || t === 'tree' || t === 'house'),
    playerSpawn: { x: 2, y: 4 },
    npcs: [
      { id: 'npc_boris', characterId: boris.id, x: 7, y: 3, label: boris.name, startNodeId: 'n_return', conditionVarId: hasLantern.id, conditionOp: 'eq', conditionValue: 'true', fallbackNodeId: 'n_ask' },
    ],
    triggers: [
      { id: 'trig_chest', type: 'pickup_chest', x: 11, y: 6, label: tl('Сундук у реки', 'Chest by the river'), rewardItemId: 'item_lantern', once: true, conditionVarId: questTaken.id, conditionOp: 'eq', conditionValue: 'true' },
    ],
  };
  const nodes = layout(
    [
      node({ id: 'n_ask', type: 'dialogue', title: tl('Просьба Бориса', 'Boris asks'), characterId: boris.id, sceneId: scene.id, text: tl('Путник! Я уронил фонарь у реки, а без него не дойду домой. Поищешь в сундуке у воды?', 'Traveller! I dropped my lantern by the river and cannot get home without it. Will you check the chest by the water?'), nextNodeId: 'n_choice' }),
      node({
        id: 'n_choice',
        type: 'choice',
        title: tl('Помочь Борису?', 'Help Boris?'),
        characterId: hero.id,
        sceneId: scene.id,
        text: tl('Что ответишь?', 'What will you say?'),
        choices: [
          { id: 'q1', text: tl('Конечно, сейчас найду', 'Sure, I will find it'), targetNodeId: 'n_go', effectVarId: questTaken.id, effectOp: 'set', effectValue: 'true' },
          { id: 'q2', text: tl('Позже', 'Later'), targetNodeId: 'n_later' },
        ],
      }),
      node({ id: 'n_go', type: 'narration', title: tl('Задание взято', 'Quest taken'), sceneId: scene.id, text: tl('Сундук стоит справа у реки. Подойди к нему.', 'The chest is to the right, by the river. Walk up to it.') }),
      node({ id: 'n_later', type: 'dialogue', title: tl('Борис ждёт', 'Boris waits'), characterId: boris.id, sceneId: scene.id, text: tl('Хорошо… я подожду здесь.', 'All right… I will wait here.') }),
      node({ id: 'n_return', type: 'dialogue', title: tl('Фонарь найден', 'Lantern found'), characterId: boris.id, sceneId: scene.id, expression: 'happy', text: tl('Мой фонарь! Спасибо, путник. Заходи вечером на чай.', 'My lantern! Thank you, traveller. Come by for tea tonight.'), nextNodeId: 'n_end' }),
      node({ id: 'n_end', type: 'ending', title: tl('Свет в окне', 'A light in the window'), endingTitle: tl('Свет в окне', 'A light in the window'), sceneId: scene.id, text: tl('Борис дома, в окне горит фонарь, а у тебя в деревне появился друг.', 'Boris is home, his lantern glows in the window — and you have a friend in the village.') }),
    ],
    { n_ask: [0, 0], n_choice: [1, 0], n_go: [2, 0], n_later: [2, 1], n_return: [0, 2], n_end: [1, 2] },
  );
  return {
    ...p,
    title: tl('Фонарь Бориса', 'Boris’s Lantern'),
    subtitle: tl('Квест «найди и принеси»', 'A find-and-bring quest'),
    characters: [hero, boris],
    scenes: [scene],
    startingSceneId: scene.id,
    titleBgSceneId: scene.id,
    variables: [hasLantern, questTaken],
    items: [{ id: 'item_lantern', name: tl('Фонарь', 'Lantern'), icon: '🏮', description: tl('Фонарь Бориса', 'Boris’s lantern'), linkedFlagId: hasLantern.id, isKeyItem: true }],
    plotNodes: nodes,
    startNodeId: undefined,
  };
}
