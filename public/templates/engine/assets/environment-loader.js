// Streams rooms of an environment manifest (contracts/environment.js) through an asset manager.
// No three.js import: geometry handling stays in the asset manager; this file only decides what to load.
import { neighbours } from "../contracts/environment.js";

/**
 * @param {{ assets: ReturnType<import("./asset-manager.js").createAssetManager>,
 *           manifest: import("../contracts/environment.js").EnvironmentManifest,
 *           baseUrl?: string, onError?: (err: unknown, roomId: string) => void }} opts
 */
export function createEnvironmentLoader({ assets, manifest, baseUrl = "", onError = () => {} }) {
  const rooms = new Map(manifest.rooms.map(r => [r.id, r]));
  /** @type {Map<string, { promise: Promise<any>, urls: string[] }>} */
  const loaded = new Map();
  const url = f => baseUrl + f;
  const room = id => { const r = rooms.get(id); if (!r) throw new Error(`unknown room "${id}"`); return r; };

  function loadRoom(id, { preloadNeighbours = true } = {}) {
    const r = room(id);
    let e = loaded.get(id);
    if (!e) {
      // collision is a GLB or inline boxes (Blender world v1.1); inline boxes need no fetch
      const urls = [url(assets.pickLod(r.lod).file), ...(r.collision.file ? [url(r.collision.file)] : [])];
      e = { urls, promise: null };
      e.promise = Promise.all(urls.map(u => assets.load(u))).then(([scene, collision = r.collision]) => ({ id, room: r, scene, collision, lighting: r.lighting,
        corridors: (manifest.corridors ?? []).filter(c => c.from === id || c.to === id) }), err => {
        // give back what did load, so a retry starts clean
        if (loaded.get(id) === e) { loaded.delete(id); urls.forEach(u => assets.release(u)); }
        throw err;
      });
      loaded.set(id, e);
    }
    if (preloadNeighbours) e.promise.then(() => preload(neighbours(manifest, id)), () => {});
    return e.promise;
  }

  /** Background loads; failures go to onError instead of rejecting. */
  function preload(ids) {
    return Promise.all(ids.map(id => loadRoom(id, { preloadNeighbours: false }).catch(err => { onError(err, id); return null; })));
  }

  function unloadRoom(id) {
    const e = loaded.get(id);
    if (!e) return false;
    loaded.delete(id);
    e.urls.forEach(u => assets.release(u));
    return true;
  }

  /** Room whose bounds contain the point; null in corridors and outside. Smallest room wins on overlap. */
  function roomAt([x, y, z]) {
    let best = null, vol = Infinity;
    for (const r of manifest.rooms) {
      const { min, max } = r.bounds;
      if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2]) continue;
      const v = (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]);
      if (v < vol) { vol = v; best = r.id; }
    }
    return best;
  }

  /** Corridor containing the point (its nav area obb, else bounds), or null. Rooms take priority: call roomAt first. */
  function corridorAt([x, y, z]) {
    for (const c of manifest.corridors ?? []) {
      if (!c.bounds) continue;
      const { min, max } = c.bounds;
      if (y < min[1] - 0.5 || y > max[1]) continue;
      const a = c.area;
      if (a && Array.isArray(a.center)) {
        // obb yaw: radians about three +Y (local +X -> (cos, 0, -sin))
        const dx = x - a.center[0], dz = z - a.center[2], co = Math.cos(a.yaw ?? 0), si = Math.sin(a.yaw ?? 0);
        if (Math.abs(dx * co - dz * si) <= a.half_extents[0] && Math.abs(dx * si + dz * co) <= a.half_extents[2]) return c;
      } else if (x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]) return c;
    }
    return null;
  }

  /** Keeps `id` and its neighbours, unloads everything else. */
  function enterRoom(id) {
    const keep = new Set([id, ...neighbours(manifest, id)]);
    for (const other of [...loaded.keys()]) if (!keep.has(other)) unloadRoom(other);
    return loadRoom(id);
  }

  return { loadRoom, preload, unloadRoom, roomAt, corridorAt, enterRoom, neighbours: id => neighbours(manifest, id), loaded: () => [...loaded.keys()] };
}
