/** Entry point bundled into exported games (window.IFLogic). */
import { LogicRuntime } from './engine';
import { LOGIC_TRIGGERS, runLogicTrigger } from './triggers';

(window as unknown as { IFLogic: unknown }).IFLogic = { LogicRuntime, runLogicTrigger, LOGIC_TRIGGERS };
