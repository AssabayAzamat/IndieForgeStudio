import type { MapTrigger } from '../types/game';
import type { LogicRuntime } from './engine';

export const LOGIC_TRIGGERS = ['battle', 'trap', 'guard_shrine', 'heal_zone', 'status_zone', 'logic_chest', 'shop', 'reward', 'logic_event'];

/**
 * Runs a game-logic trigger. Returns false when its requirements are not met (the trigger must then
 * NOT be marked as fired), true otherwise. Shared by the in-app playtest and exported games.
 */
export async function runLogicTrigger(rt: LogicRuntime, trig: MapTrigger, sceneId: string): Promise<boolean> {
  if (!rt.rules.enabled || !LOGIC_TRIGGERS.includes(trig.type)) return false;
  const T = rt.t;
  if (trig.minLevel && rt.state.level < trig.minLevel) {
    rt.host.toast(`🔒 ${T.needLevel} ${trig.minLevel}`);
    return false;
  }
  if (trig.requireItemId) {
    if (rt.count(trig.requireItemId) <= 0) {
      const it = rt.itemInfo(trig.requireItemId);
      rt.host.toast(`🔒 ${T.requires}: ${it.icon} ${it.name}`);
      return false;
    }
    if (trig.requireItemConsumed) rt.removeItem(trig.requireItemId, 1);
  }
  if (trig.message) rt.host.toast(trig.message);
  switch (trig.type) {
    case 'battle':
      if (trig.enemyIds?.length) {
        await rt.startBattle(trig.enemyIds, { initiative: trig.initiative, canFlee: trig.canFlee, winNodeId: trig.winNodeId, loseNodeId: trig.loseNodeId });
      }
      break;
    case 'trap':
      rt.damageParty(Math.max(1, trig.amount ?? 10), trig.statusId, `💥 ${trig.label || T.trap.replace(/[!！]/, '')}`);
      break;
    case 'heal_zone':
      if (trig.amount) rt.healAll(false, trig.amount);
      else rt.healAll(true);
      if (trig.statusId) for (const m of rt.state.members) rt.applyStatusTo(m.statuses, trig.statusId);
      rt.host.toast(`💚 ${T.restored}`);
      break;
    case 'guard_shrine':
    case 'status_zone': {
      const id = trig.statusId || (trig.type === 'guard_shrine' ? 'guard_up' : '');
      const st = rt.rules.statuses.find((s) => s.id === id);
      if (st) {
        for (const m of rt.state.members) rt.applyStatusTo(m.statuses, id);
        rt.host.toast(`${st.icon} ${st.name}`);
        rt.renderHud();
      }
      break;
    }
    case 'logic_chest':
      if (trig.chestTypeId) await rt.openChest(trig.chestTypeId, `${sceneId}:${trig.id}`);
      break;
    case 'shop':
      if (trig.shopId) rt.openShop(trig.shopId);
      break;
    case 'reward':
      if (trig.gold) rt.addGold(trig.gold);
      if (trig.rewardItemId) rt.addItem(trig.rewardItemId, 1);
      if (trig.amount) rt.gainXp(trig.amount, trig.label);
      break;
  }
  rt.emit('trigger_fired', trig.id);
  return true;
}
