// GLB asset cache with refcounts and GPU-memory disposal. three.js and loaders are passed in (no import by path),
// so this file runs under the template CSP (script-src 'self') and in Node tests with a fake loader.

/** Preferred LOD level per device tier (0 = full detail). */
export const TIER_LOD = Object.freeze({ high: 0, mid: 1, low: 2 });

/**
 * Coarsest available level not above the tier's preference; the finest one when none qualifies.
 * @param {{ level: number, file: string }[]} lods
 * @param {"low"|"mid"|"high"} tier
 */
export function pickLod(lods, tier = "mid") {
  const want = TIER_LOD[tier] ?? TIER_LOD.mid;
  const sorted = [...lods].sort((a, b) => a.level - b.level);
  return sorted.filter(l => l.level <= want).pop() ?? sorted[0];
}

/** Device tier from cheap signals; callers may override (e.g. from the template's PERF governor). */
export function detectTier({ renderer, nav = globalThis.navigator } = {}) {
  const mem = nav?.deviceMemory ?? 4, cores = nav?.hardwareConcurrency ?? 4;
  const touch = (nav?.maxTouchPoints ?? 0) > 0;
  const maxTex = renderer?.capabilities?.maxTextureSize ?? 8192;
  if (mem <= 2 || cores <= 2 || maxTex < 4096) return "low";
  if (touch || mem <= 4) return "mid";
  return "high";
}

/** Frees every geometry, material and texture under the loaded glTF scenes, each once. */
export function disposeGltf(gltf) {
  const seen = new Set();
  const free = o => { if (o && !seen.has(o) && typeof o.dispose === "function") { seen.add(o); o.dispose(); } };
  for (const root of gltf?.scenes ?? (gltf?.scene ? [gltf.scene] : [])) {
    root.traverse(node => {
      free(node.geometry);
      for (const m of [node.material].flat()) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v && v.isTexture) free(v);
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) free(u.value);
        free(m);
      }
      if (node.skeleton?.boneTexture) free(node.skeleton.boneTexture);
    });
  }
  return seen.size;
}

/**
 * @param {{
 *   THREE?: object,                  accepted for API symmetry; not needed by the cache itself
 *   GLTFLoader: new (manager?: any) => { loadAsync(url: string): Promise<any>, setDRACOLoader?(d: any): void, setMeshoptDecoder?(d: any): void },
 *   DRACOLoader?: new () => { setDecoderPath(p: string): void, dispose?(): void },
 *   dracoPath?: string, MeshoptDecoder?: any, KTX2Loader?: any, renderer?: any, ktx2Path?: string,
 *   tier?: "low"|"mid"|"high"
 * }} deps
 */
export function createAssetManager({ GLTFLoader, DRACOLoader, dracoPath = "/templates/engine/vendor/draco/", MeshoptDecoder, KTX2Loader, ktx2Path = "/templates/engine/vendor/basis/", renderer, tier = "mid" }) {
  if (typeof GLTFLoader !== "function") throw new TypeError("createAssetManager: GLTFLoader class is required");
  const loader = new GLTFLoader();
  let draco = null, ktx2 = null;
  if (DRACOLoader) { draco = new DRACOLoader(); draco.setDecoderPath(dracoPath); loader.setDRACOLoader?.(draco); }
  if (MeshoptDecoder) loader.setMeshoptDecoder?.(MeshoptDecoder);   // Blender plan: meshopt compression
  if (KTX2Loader && renderer) { ktx2 = new KTX2Loader().setTranscoderPath(ktx2Path).detectSupport(renderer); loader.setKTX2Loader?.(ktx2); }

  /** @type {Map<string, { promise: Promise<any>, refs: number, gltf: any }>} */
  const cache = new Map();

  return {
    tier,
    pickLod: lods => pickLod(lods, tier),
    /** Loads once per URL; every call adds a reference that `release` must return. */
    load(url) {
      let e = cache.get(url);
      if (!e) {
        e = { refs: 0, gltf: null, promise: null };
        e.promise = loader.loadAsync(url).then(g => { e.gltf = g; return g; }, err => {
          if (cache.get(url) === e) cache.delete(url);   // a failed load must not poison the cache
          throw err;
        });
        cache.set(url, e);
      }
      e.refs++;
      return e.promise;
    },
    /** Drops one reference; frees GPU memory at zero. */
    release(url) {
      const e = cache.get(url);
      if (!e) return false;
      if (--e.refs > 0) return false;
      this.dispose(url);
      return true;
    },
    /** Frees now, whatever the refcount (room unload, context loss). */
    dispose(url) {
      const e = cache.get(url);
      if (!e) return 0;
      cache.delete(url);
      if (e.gltf) return disposeGltf(e.gltf);
      e.promise.then(disposeGltf, () => {});   // still loading: free when it lands
      return 0;
    },
    refCount: url => cache.get(url)?.refs ?? 0,
    has: url => cache.has(url),
    urls: () => [...cache.keys()],
    disposeAll() { for (const u of [...cache.keys()]) this.dispose(u); draco?.dispose?.(); ktx2?.dispose?.(); }
  };
}
