import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildSamuraiClips } from './SamuraiClips.js';

// The player's body: shadowflame_samurai.glb (147-joint CC_Base rig). It is
// 193 model units tall, scaled here to the 1.78 m the rest of the game expects.
const ASSET_URL = '/assets/models/shadowflame_samurai.glb';
const MODEL_HEIGHT_UNITS = 193.03;
const TARGET_HEIGHT_M = 1.78;
const SCALE = TARGET_HEIGHT_M / MODEL_HEIGHT_UNITS;
// Hip joint sits at 103.685 units in bind pose: 0.956 m after scaling.
const HIP_HEIGHT_M = 103.685 * SCALE;
// Seated hip sits 0.115 m above the saddle bone (same contract as before).
const SADDLE_OFFSET = HIP_HEIGHT_M - 0.115;
const WALK_SPEED = 1.62;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export class SamuraiAvatar {
  constructor(ctx, player) {
    this.ctx = ctx;
    this.player = player;
    this.root = null;
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.ready = false;
    this.meshes = [];
  }

  async init(parent) {
    const gltf = await new GLTFLoader().loadAsync(ASSET_URL);
    this.root = gltf.scene;
    this.root.name = 'samuraiAvatar';
    this.root.scale.setScalar(SCALE);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);

    const sky = this.ctx.get('sky');
    const lighting = this.ctx.get('lighting');
    const maxAniso = this.ctx.renderer && this.ctx.renderer.capabilities
      ? Math.min(8, this.ctx.renderer.capabilities.getMaxAnisotropy())
      : 1;
    const seen = new Set();
    this.root.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      object.frustumCulled = false;
      this.meshes.push(object);
      if (lighting && lighting.requestShadowCaster) lighting.requestShadowCaster(object);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material || seen.has(material)) continue;
        seen.add(material);
        if (material.isMeshStandardMaterial) {
          material.envMapIntensity = Math.max(material.envMapIntensity, 1.15);
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
            if (material[key]) material[key].anisotropy = maxAniso;
          }
        }
        if (sky && sky.injectAerialPerspective) sky.injectAerialPerspective(material);
      }
    });

    this.mixer = new THREE.AnimationMixer(this.root);
    const clips = buildSamuraiClips();
    for (const [name, clip] of Object.entries(clips)) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.setEffectiveWeight(0);
      action.setLoop(THREE.LoopRepeat, Infinity);
      this.actions[name] = action;
    }

    parent.add(this.root);
    // Warm fill that follows the player, so the dark armour reads at night.
    // Lives on the parent group (not the scaled root) so its units are metres.
    this.fill = new THREE.PointLight(0xffd9a8, 2.5, 5, 2);
    this.fill.name = 'samuraiFill';
    this.fill.position.set(0.7, 1.4, 1.0);
    parent.add(this.fill);
    this.ready = true;
    this._playLoop('idle', 0);
    this.mixer.update(0);
    return this;
  }

  _playLoop(name, fade = 0.18) {
    if (this.current === name) return;
    const previous = this.current && this.actions[this.current];
    const next = this.actions[name];
    if (!next) return;
    next.paused = false;
    next.enabled = true;
    next.reset().setEffectiveWeight(1).play();
    if (previous && previous !== next) {
      if (fade > 0) {
        previous.crossFadeTo(next, fade, false);
      } else {
        previous.setEffectiveWeight(0).stop();
      }
    }
    this.current = name;
  }

  update(dt) {
    if (!this.ready) return;
    const player = this.player;
    // Sit the body into the saddle as the rider mounts.
    this.root.position.y = -SADDLE_OFFSET * clamp01(player.mountBlend || 0);

    if (player.mode === 'mounted') {
      this._playLoop('ride', 0.2);
      this.actions.ride.setEffectiveTimeScale(0.72 + (player.speed01 || 0) * 0.78);
    } else if ((player.speed01 || 0) > 0.035) {
      this._playLoop('walk', 0.16);
      const speed = Math.hypot(player.state.velocity.x, player.state.velocity.z);
      this.actions.walk.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / WALK_SPEED, 0.62, 2.35));
    } else {
      this._playLoop('idle', 0.24);
      this.actions.idle.setEffectiveTimeScale(1);
    }
    this.mixer.update(Math.min(dt || 0, 1 / 20));
  }

  debug(camera) {
    if (!this.root) return 'not loaded';
    const w = new THREE.Vector3();
    this.root.getWorldPosition(w);
    const d = camera ? camera.position.distanceTo(w).toFixed(2) : '?';
    return `ready=${this.ready} visible=${this.root.visible} at=${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)} camDist=${d}m`;
  }

  dispose() {
    if (!this.root) return;
    if (this.fill && this.fill.parent) this.fill.parent.remove(this.fill);
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.root);
    }
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    this.root.traverse((object) => {
      if (!object.isMesh) return;
      if (object.geometry) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value && value.isTexture) textures.add(value);
      }
    });
    for (const t of textures) t.dispose();
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
    if (this.root.parent) this.root.parent.remove(this.root);
    this.ready = false;
  }
}
