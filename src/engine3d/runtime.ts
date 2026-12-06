/** Entry point bundled into exported games (window.IFEngine). */
import { MapWorld, webglAvailable } from './world';
import { setVoxelLibrary } from './voxel';

(window as unknown as { IFEngine: unknown }).IFEngine = { MapWorld, webglAvailable, setVoxelLibrary };
