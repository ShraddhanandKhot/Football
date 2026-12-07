import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/SkeletonUtils.js';

// ---------------------------------------------------------------------------
// Shared rigged-character assets.  striker.glb is the outfield build (all ten
// outfield players), keeper.glb is the goalkeeper.  Each GLB carries eight
// hair meshes and the game shows one per player.  Every player gets a
// SkeletonUtils clone so skinned meshes keep their own skeleton while sharing
// geometry and clips.
// ---------------------------------------------------------------------------

const SOURCES = {
  striker: './public/models/striker.glb?v=40',
  keeper: './public/models/keeper.glb?v=40',
};

const loader = new GLTFLoader();
const assets = { striker: null, keeper: null };
const waiting = { striker: [], keeper: [] };
let started = false;

function load(kind) {
  if (assets[kind]) return;
  loader.loadAsync(SOURCES[kind])
    .then((gltf) => {
      assets[kind] = gltf;
      const cbs = waiting[kind].splice(0);
      for (const cb of cbs) cb(gltf);
      const names = gltf.animations.map((a) => a.name).join(', ');
      console.info(`[characters] ${kind} ready (${names})`);
    })
    .catch((err) => {
      console.warn(`[characters] could not load ${kind}`, err);
      const cbs = waiting[kind].splice(0);
      for (const cb of cbs) cb(null);
    });
}

export function preloadCharacters() {
  if (started) return;
  started = true;
  load('striker');
  load('keeper');
}

export function whenCharacterReady(kind, cb) {
  preloadCharacters();
  if (assets[kind]) cb(assets[kind]);
  else waiting[kind].push(cb);
}

export function cloneCharacter(gltf) {
  return cloneSkeleton(gltf.scene);
}
