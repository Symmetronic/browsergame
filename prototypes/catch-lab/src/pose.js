// Shared geometry of the look: camera behind the cat's shoulder, aim ray onto the water.
import * as THREE from "three";
import { CAT_POS, WATER_Y } from "./world.js";

const V3 = THREE.Vector3;
const Y = new V3(0, 1, 0);

export function yawOf(q) {
  const f = new V3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
}
export function forwardOf(q) {
  return new V3(0, 0, -1).applyQuaternion(q);
}
// Over-the-shoulder camera: behind the cat, slightly to the right, turning with the look.
export function cameraPos(q, out = new V3()) {
  const yaw = yawOf(q);
  out.set(0.9, 1.7, 3.0).applyAxisAngle(Y, yaw).add(CAT_POS);
  return out;
}
export function aimPoint(q) {
  const pos = cameraPos(q);
  const dir = forwardOf(q);
  if (dir.y > -0.012) return null;
  const t = (WATER_Y - pos.y) / dir.y;
  return pos.addScaledVector(dir, t);
}
// Angle between the look direction and the direction to a point.
export function angleTo(q, p) {
  const pos = cameraPos(q);
  const to = p.clone().sub(pos).normalize();
  return forwardOf(q).angleTo(to);
}
