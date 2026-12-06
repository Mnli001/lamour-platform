// baked surfaces draw as MeshBasicMaterial (app.js bakedRoom): normal/roughness/occlusion maps are downloaded for nothing
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune } from '@gltf-transform/functions'; import draco3d from 'draco3dgltf';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f), lit = new Set();   // materials on props without atlas UVs stay lit at runtime: keep their maps
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (!p.getAttribute('TEXCOORD_1') && p.getMaterial()) lit.add(p.getMaterial());
  for (const m of doc.getRoot().listMaterials()) if (!lit.has(m) && m.getMetallicFactor() <= 0.5) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); }
  await doc.transform(prune({ keepAttributes: true })); await io.write(f, doc);   // keepAttributes: TEXCOORD_1 (the atlas) feeds no texture in the file, plain prune deletes it
}
