import type { GameProject, StoryVariable, StudioTab } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { listUnifiedVariables } from './variableEngine';
import { tl } from '../i18n/extra';
import { gameStartNodeId } from './plotStart';

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  /** Only matters when publishing (shown on the Build page, not counted as a story problem). */
  release?: boolean;
  message: string;
  targetTab: StudioTab;
  nodeId?: string;
}

export function isValueValidForType(val: string | undefined, type: StoryVariable['type']): boolean {
  const v = (val ?? '').trim();
  if (type === 'boolean') return v === 'true' || v === 'false';
  if (type === 'number') return v !== '' && !Number.isNaN(Number(v));
  return true;
}

export function normalizeValueForVariable(
  val: string | undefined,
  variable: StoryVariable,
): string {
  const raw = (val ?? '').trim();
  if (variable.type === 'number') {
    const n = Number(raw);
    return Number.isNaN(n) ? '1' : String(n);
  }
  if (variable.type === 'boolean') {
    return raw === 'false' ? 'false' : 'true';
  }
  return raw || 'true';
}

export function validateProject(project: GameProject, t: TranslationStrings): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodeIds = new Set(project.plotNodes.map((n) => n.id));
  const varMap = new Map(
    listUnifiedVariables(project).map((v) => [
      v.id,
      { id: v.id, name: v.displayLabel, type: v.type, initialValue: v.initialValue, description: '' },
    ]),
  );

  // 0. Check Scenes & Characters for missing custom assets / entry nodes
  for (const sc of project.scenes) {
    if (sc.visualMode === 'custom' && !sc.customImageDataUrl) {
      issues.push({
        id: `scene_missing_img_${sc.id}`,
        severity: 'warning',
        message: `${sc.name}: ${t.valMissingBgImage}`,
        targetTab: 'scenes',
      });
    }
    const sceneUsed = project.plotNodes.some((n) => n.sceneId === sc.id || n.targetSceneId === sc.id) || project.startingSceneId === sc.id;
    if (project.genre !== 'topdown-rpg' && !sceneUsed && (!sc.entryNodeId || !nodeIds.has(sc.entryNodeId))) {
      issues.push({
        id: `scene_missing_entry_${sc.id}`,
        severity: 'warning',
        message: `${sc.name}: ${tl('сцена не используется ни в одном шаге сюжета', 'scene is not used by any story step')}`,
        targetTab: 'scenes',
      });
    }
  }

  for (const ch of project.characters) {
    if (ch.avatarMode === 'custom' && !ch.customImageDataUrl) {
      issues.push({
        id: `char_missing_img_${ch.id}`,
        severity: 'warning',
        message: `${ch.name}: ${t.valMissingCustomSprite}`,
        targetTab: 'characters',
      });
    }
  }

  // 1. Check for Ending node
  if (!project.plotNodes.some((n) => n.type === 'ending')) {
    issues.push({
      id: 'missing_ending',
      severity: 'warning',
      message: t.valNoEnding,
      targetTab: 'plot',
    });
  }

  // 2. Reachability check from scene entry nodes & NPC start nodes
  const reachable = new Set<string>();
  const queue: string[] = [];
  project.scenes.forEach((s) => {
    if (s.entryNodeId) queue.push(s.entryNodeId);
    s.npcs.forEach((n) => {
      if (n.startNodeId) queue.push(n.startNodeId);
      if (n.fallbackNodeId) queue.push(n.fallbackNodeId);
    });
    (s.triggers || []).forEach((tr) => {
      if (tr.targetNodeId) queue.push(tr.targetNodeId);
    });
  });
  const start = gameStartNodeId(project);
  if (start) queue.push(start);
  else if (project.genre !== 'topdown-rpg' && project.plotNodes[0]?.id) queue.push(project.plotNodes[0].id);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (reachable.has(id) || !nodeIds.has(id)) continue;
    reachable.add(id);
    const node = project.plotNodes.find((n) => n.id === id);
    if (!node) continue;
    if (node.nextNodeId) queue.push(node.nextNodeId);
    (node.choices || []).forEach((c) => {
      if (c.targetNodeId) queue.push(c.targetNodeId);
    });
    (node.type === 'branch' ? node.branches || [] : []).forEach((r) => {
      if (r.targetNodeId) queue.push(r.targetNodeId);
    });
  }

  for (const node of project.plotNodes) {
    if (!reachable.has(node.id)) {
      issues.push({
        id: `orphan_${node.id}`,
        severity: 'warning',
        message: `${t.valUnusedNode}: "${node.title}"`,
        targetTab: 'plot',
        nodeId: node.id,
      });
    }

    if (node.type === 'minigame') {
      const g = node.wordGame;
      if (!g || !g.words.length) {
        issues.push({ id: `mg_words_${node.id}`, severity: 'error', message: `${tl('В мини-игре нет слов', 'The mini-game has no words')}: "${node.title}"`, targetTab: 'plot', nodeId: node.id });
      }
      if (g && (!g.reactors.length || g.reactors.some((r) => !r.varId || !varMap.has(r.varId)))) {
        issues.push({ id: `mg_react_${node.id}`, severity: 'warning', message: `${tl('В мини-игре не выбраны переменные очков', 'The mini-game has no points variables')}: "${node.title}"`, targetTab: 'plot', nodeId: node.id });
      }
    }

    if (node.type === 'branch') {
      const rules = node.branches || [];
      if (!rules.length && !node.nextNodeId) {
        issues.push({ id: `branch_empty_${node.id}`, severity: 'error', message: `${tl('Условие не настроено', 'Condition is not set up')}: "${node.title}"`, targetTab: 'plot', nodeId: node.id });
      }
      rules.forEach((r, idx) => {
        if (!r.varId || !r.targetNodeId || !nodeIds.has(r.targetNodeId)) {
          issues.push({ id: `branch_rule_${node.id}_${r.id}`, severity: 'error', message: `${tl('В условии не выбрана переменная или шаг', 'A condition rule has no variable or step')}: "${node.title}" (#${idx + 1})`, targetTab: 'plot', nodeId: node.id });
        }
      });
    }

    if (node.type === 'choice') {
      if (!node.choices || node.choices.length === 0) {
        issues.push({
          id: `empty_choices_${node.id}`,
          severity: 'error',
          message: `${t.valEmptyNext}: "${node.title}"`,
          targetTab: 'plot',
          nodeId: node.id,
        });
      }
      (node.choices || []).forEach((ch, idx) => {
        if (!ch.targetNodeId || !nodeIds.has(ch.targetNodeId)) {
          issues.push({
            id: `broken_choice_${node.id}_${ch.id}`,
            severity: 'error',
            message: `${t.valChoiceMissingTarget}: "${node.title}" (#${idx + 1})`,
            targetTab: 'plot',
            nodeId: node.id,
          });
        }
        if (ch.conditionVarId) {
          const v = varMap.get(ch.conditionVarId);
          if (v && !isValueValidForType(ch.conditionValue, v.type)) {
            issues.push({
              id: `type_cond_${node.id}_${ch.id}`,
              severity: 'warning',
              message: `${t.valTypeMismatch}: "${v.name}" (${v.type})`,
              targetTab: 'plot',
              nodeId: node.id,
            });
          }
        }
        if (ch.effectVarId) {
          const v = varMap.get(ch.effectVarId);
          if (v && v.type === 'boolean' && ch.effectOp === 'add') {
            issues.push({
              id: `type_eff_${node.id}_${ch.id}`,
              severity: 'warning',
              message: `${t.valTypeMismatch}: "${v.name}"`,
              targetTab: 'plot',
              nodeId: node.id,
            });
          }
        }
      });
    } else if (node.type !== 'ending') {
      if (node.nextNodeId && !nodeIds.has(node.nextNodeId)) {
        issues.push({
          id: `broken_next_${node.id}`,
          severity: 'error',
          message: `${t.valEmptyNext}: "${node.title}"`,
          targetTab: 'plot',
          nodeId: node.id,
        });
      } else if (!node.nextNodeId && project.genre !== 'topdown-rpg' && reachable.has(node.id) && !(node.type === 'branch' && node.branchMode === 'highest' && (node.branches || []).length)) {
        // not an error (the game shows "The End"), but usually the author forgot the link
        issues.push({
          id: `dead_end_${node.id}`,
          severity: 'warning',
          message: tl('Шаг никуда не ведёт — после него игра покажет «Конец»: "{0}"', 'This step leads nowhere — the game will show “The End” after it: "{0}"').replace('{0}', node.title),
          targetTab: 'plot',
          nodeId: node.id,
        });
      }
    }

    if (node.type === 'variable' && node.variableId) {
      const v = varMap.get(node.variableId);
      if (v && !isValueValidForType(node.variableValue, v.type)) {
        issues.push({
          id: `type_varnode_${node.id}`,
          severity: 'warning',
          message: `${t.valTypeMismatch}: "${v.name}" (${v.type})`,
          targetTab: 'plot',
          nodeId: node.id,
        });
      }
    }
  }

  const ru = /[а-я]/i.test(t.navPlot);
  void ru;
  const L = tl;
  for (const node of project.plotNodes) {
    if (node.type === 'gameplay') {
      const g = node.gameplay;
      const sc = g && project.scenes.find((s) => s.id === g.sceneId);
      if (!g || !sc) {
        issues.push({ id: `gp_scene_${node.id}`, severity: 'error', message: `${node.title}: ${L('не выбрана локация для игровой сцены', 'no location selected')}`, targetTab: 'plot', nodeId: node.id });
        continue;
      }
      const sx = g.spawnX ?? sc.playerSpawn.x;
      const sy = g.spawnY ?? sc.playerSpawn.y;
      if (g.objective === 'reach' && (g.x === undefined || g.y === undefined || (Math.abs(g.x - sx) <= (g.radius || 0) && Math.abs(g.y - sy) <= (g.radius || 0)))) {
        issues.push({ id: `gp_reach_${node.id}`, severity: 'warning', message: `${node.title}: ${L('цель задания совпадает с точкой старта — кликните на мини-карте, куда игрок должен дойти', 'the target is on the start cell — click the mini-map to set it')}`, targetTab: 'plot', nodeId: node.id });
      }
      if (g.objective === 'trigger' && !(sc.triggers || []).some((tr) => tr.id === g.triggerId)) {
        issues.push({ id: `gp_trig_${node.id}`, severity: 'error', message: `${node.title}: ${L('выберите триггер для задания', 'pick a trigger for the objective')}`, targetTab: 'plot', nodeId: node.id });
      }
      if (g.objective === 'talk' && g.characterId && !sc.npcs.some((n) => n.characterId === g.characterId)) {
        issues.push({ id: `gp_talk_${node.id}`, severity: 'warning', message: `${node.title}: ${L('этого персонажа нет на карте задания', 'that character is not placed on the map')}`, targetTab: 'plot', nodeId: node.id });
      }
      if (g.objective === 'collect' && !g.itemId) {
        issues.push({ id: `gp_item_${node.id}`, severity: 'error', message: `${node.title}: ${L('выберите предмет для задания', 'pick an item')}`, targetTab: 'plot', nodeId: node.id });
      }
      if (g.objective === 'var' && !g.varId) {
        issues.push({ id: `gp_var_${node.id}`, severity: 'error', message: `${node.title}: ${L('выберите переменную для условия', 'pick a variable')}`, targetTab: 'plot', nodeId: node.id });
      }
    }
    if (node.type === 'input' && !node.inputVarId && !node.inputCharacterId) {
      issues.push({ id: `input_target_${node.id}`, severity: 'warning', message: `${node.title}: ${L('введённый текст никуда не сохраняется — выберите переменную или персонажа', 'the typed text is not stored anywhere')}`, targetTab: 'plot', nodeId: node.id });
    }
  }
  const appId = (project.steamAppId || '480').replace(/[^0-9]/g, '');
  if (!appId || appId === '480') {
    issues.push({
      id: 'steam_appid_test',
      severity: 'warning',
      release: true,
      message: L('Steam App ID = 480 (тестовое приложение Valve). Перед загрузкой в Steam укажите App ID своей игры из Steamworks.', 'Steam App ID is 480 (Valve test app). Set your own App ID from Steamworks before uploading.'),
      targetTab: 'release',
    });
  }

  return issues;
}
