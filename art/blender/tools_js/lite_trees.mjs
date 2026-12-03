// Phone-weight trees and shrubs in out/web_lite/props_shared.glb (run after build_web_lite.sh):
//   node tools_js/lite_trees.mjs [ratio]       default ratio 0.08 of the vertices
// Only the meshes under props whose asset_id is a tree or shrub are simplified; everything else is left alone.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'lamour-platform', 'art', 'blender', 'out', 'web_lite', 'props_shared.glb');
const RATIO = +(process.argv[2] || 0.08);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
const doc = await io.read(FILE);
await MeshoptSimplifier.ready;
await doc.transform(weld());
const tris = p => (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
let before = 0, after = 0;
const seen = new Set();
for (const node of doc.getRoot().listNodes()) {
    if (!/jacaranda|shrub/.test(node.getExtras()?.asset_id || '')) continue;
    const stack = [node];
    while (stack.length) {
        const n = stack.pop(); stack.push(...n.listChildren());
        const mesh = n.getMesh(); if (!mesh || seen.has(mesh)) continue; seen.add(mesh);
        for (const p of mesh.listPrimitives()) {
            before += tris(p);
            simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: RATIO, error: 0.08, lockBorder: false });
            after += tris(p);
        }
    }
}
console.log('TREES', seen.size, 'meshes', Math.round(before), '->', Math.round(after), 'triangles');
if (!seen.size) throw new Error('no tree meshes found (asset_id extras missing?)');
await io.write(FILE, doc);
