import * as THREE from 'three';

// Procedural locomotion for the rigged samurai (shadowflame_samurai.glb,
// 147 joints, CC_Base naming, no authored clips). Every track targets a bone
// verified against the GLB skin. Clips loop over one stride / one breath.

const TAU = Math.PI * 2;
const RATE = 30; // keyframes per second, enough for smooth interpolation

// Bone names exactly as they appear in the GLB skin.
export const SAMURAI_BONES = {
  hip: 'CC_Base_Hip_03',
  waist: 'CC_Base_Waist_037',
  spine1: 'CC_Base_Spine01_038',
  spine2: 'CC_Base_Spine02_039',
  head: 'CC_Base_Head_042',
  lThigh: 'CC_Base_L_Thigh_05',
  lCalf: 'CC_Base_L_Calf_06',
  lFoot: 'CC_Base_L_Foot_07',
  rThigh: 'CC_Base_R_Thigh_020',
  rCalf: 'CC_Base_R_Calf_023',
  rFoot: 'CC_Base_R_Foot_024',
  lClav: 'CC_Base_L_Clavicle_053',
  lUpArm: 'CC_Base_L_Upperarm_054',
  lForearm: 'CC_Base_L_Forearm_055',
  rClav: 'CC_Base_R_Clavicle_077',
  rUpArm: 'CC_Base_R_Upperarm_078',
  rForearm: 'CC_Base_R_Forearm_081',
};

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

// Build a quaternion track from a function returning [x, y, z] Euler angles
// (radians, bone-local) at time t in seconds.
function bendTrack(bone, duration, fn) {
  const n = Math.max(2, Math.round(duration * RATE));
  const times = new Float32Array(n + 1);
  const values = new Float32Array((n + 1) * 4);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * duration;
    const [x, y, z] = fn(t);
    _e.set(x, y, z);
    _q.setFromEuler(_e);
    times[i] = t;
    values.set([_q.x, _q.y, _q.z, _q.w], i * 4);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
}

/**
 * idle: slow breathing, relaxed arms, weight shifting between the feet.
 * walk: one full stride (both legs) with counter-swinging arms and a
 *       contralateral spine twist.
 * ride: seated posture for the horse: thighs forward, torso upright.
 */
export function buildSamuraiClips() {
  const B = SAMURAI_BONES;
  const idleDur = 4.0;
  const idle = new THREE.AnimationClip('idle', idleDur, [
    bendTrack(B.spine1, idleDur, t => [Math.sin(t * TAU / idleDur) * 0.012, 0, 0]),
    bendTrack(B.spine2, idleDur, t => [Math.sin(t * TAU / idleDur) * 0.018, 0, 0]),
    bendTrack(B.head, idleDur, t => [0, Math.sin(t * TAU / (idleDur * 1.5)) * 0.04, 0]),
    bendTrack(B.lUpArm, idleDur, () => [0.12, 0, -0.18]),
    bendTrack(B.rUpArm, idleDur, () => [0.12, 0, 0.18]),
    bendTrack(B.lForearm, idleDur, () => [-0.35, 0, 0]),
    bendTrack(B.rForearm, idleDur, () => [-0.35, 0, 0]),
  ]);

  const walkDur = 0.9; // one full stride
  const legSwing = 0.42;
  const knee = 0.55;
  const armSwing = 0.32;
  const walk = new THREE.AnimationClip('walk', walkDur, [
    bendTrack(B.lThigh, walkDur, t => [Math.sin(TAU * t / walkDur) * legSwing, 0, 0]),
    bendTrack(B.rThigh, walkDur, t => [-Math.sin(TAU * t / walkDur) * legSwing, 0, 0]),
    bendTrack(B.lCalf, walkDur, t => [-Math.max(0, -Math.sin(TAU * t / walkDur)) * knee, 0, 0]),
    bendTrack(B.rCalf, walkDur, t => [-Math.max(0, Math.sin(TAU * t / walkDur)) * knee, 0, 0]),
    bendTrack(B.lUpArm, walkDur, t => [-Math.sin(TAU * t / walkDur) * armSwing, 0, -0.12]),
    bendTrack(B.rUpArm, walkDur, t => [Math.sin(TAU * t / walkDur) * armSwing, 0, 0.12]),
    bendTrack(B.waist, walkDur, t => [0, Math.sin(TAU * t / walkDur) * 0.05, 0]),
    bendTrack(B.spine1, walkDur, t => [0, -Math.sin(TAU * t / walkDur) * 0.04, 0]),
  ]);

  const rideDur = 1.2; // gentle gait sway, seat stays upright
  const ride = new THREE.AnimationClip('ride', rideDur, [
    bendTrack(B.lThigh, rideDur, () => [-1.1, 0, 0]),
    bendTrack(B.rThigh, rideDur, () => [-1.1, 0, 0]),
    bendTrack(B.lCalf, rideDur, () => [1.2, 0, 0]),
    bendTrack(B.rCalf, rideDur, () => [1.2, 0, 0]),
    bendTrack(B.spine1, rideDur, t => [Math.sin(TAU * t / rideDur) * 0.02, 0, 0]),
    bendTrack(B.lUpArm, rideDur, () => [0.5, 0, -0.1]),
    bendTrack(B.rUpArm, rideDur, () => [0.5, 0, 0.1]),
  ]);

  return { idle, walk, ride };
}
