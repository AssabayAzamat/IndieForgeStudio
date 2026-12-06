// Bundles the WebGL map engine and the game-logic runtime into standalone scripts that exported games inline.
import { build } from 'esbuild';
const common = { bundle: true, minify: true, format: 'iife', target: 'es2019', legalComments: 'none', logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/engine3d/runtime.ts'], outfile: 'src/generated/engine3d.runtime.js.txt' });
await build({ ...common, entryPoints: ['src/logic/runtime.ts'], outfile: 'src/generated/logic.runtime.js.txt' });
console.log('engine3d + logic runtimes bundled');
