#!/usr/bin/env bash
# Phone build of the palace: out/web (Blender export) -> out/web_lite (what 3d.html?engine=1 loads by default).
#   bash build_web_lite.sh            (run from art/blender; needs Node, fetches @gltf-transform/cli once)
# Rooms and shared props: geometry simplified, textures max 512 px WebP, Draco. Baked rooms (output/lightmaps, made by
# gpu/job_bake_lightmaps.py + gpu/lightmap_post.py) are copied with their lightmap and shrunk the same way.
set -euo pipefail
cd "$(dirname "$0")"
T="npx -y @gltf-transform/cli@4.5.1"
P=${LAMOUR_PACK:-.}   # the art pack (out/, output/) may live outside this checkout
SRC=$P/out/web; DST=$P/out/web_lite; LM=$P/output/lightmaps
mkdir -p "$DST/lightmaps"
q() { grep -vE "npm warn|Decoded KHR_draco" || true; }
# props keep their node tree: the engine finds each asset by node userData.asset_id
$T optimize "$SRC/props_shared.glb" "$DST/props_shared.glb" --compress draco --flatten false --join false --instance false \
  --palette false --simplify-ratio 0.4 --simplify-error 0.001 --texture-compress webp --texture-size 512 2>&1 | q | tail -1
for f in "$SRC"/room_*_lod1.glb; do
  # --palette false: PHOTO_SLOT_* materials must keep their names (the couple's photos are put on them by name)
  $T optimize "$f" "$DST/$(basename "$f")" --compress draco --palette false --simplify-ratio 0.3 --simplify-error 0.002 \
    --texture-compress webp --texture-size 512 2>&1 | q | tail -1
done
cp "$SRC/web_manifest.json" "$DST/"
( cd tools_js && { [ -d node_modules ] || npm i --silent; } && node lite_trees.mjs )   # trees and shrubs down to phone weight
for j in "$LM"/room_*_lm.json; do
  [ -e "$j" ] || continue
  id=$(basename "$j" | cut -c6-7); lmimg=$(python -c "import json,sys;print(json.load(open(sys.argv[1]))['lightmap'])" "$j")
  [ -e "$LM/$lmimg" ] || { echo "skip $id: run gpu/lightmap_post.py first"; continue; }
  # light lives in the second UV set: no simplify (it broke arches into facets) and 2048 px textures (1024 smeared parquet and marble)
  $T optimize "$LM/room_${id}_lm.glb" "$DST/lightmaps/room_${id}_lm.glb" --compress draco --palette false --flatten false --join false \
    --instance false --prune-attributes false --simplify false --texture-compress webp --texture-size 2048 2>&1 | q | tail -1
  node tools_js/strip_lm_maps.mjs "$DST/lightmaps/room_${id}_lm.glb"   # baked surfaces draw unlit: their normal/roughness maps are dead weight
  cp "$LM/$lmimg" "$j" "$DST/lightmaps/"
  [ -e "$LM/room_${id}_albedo.webp" ] && cp "$LM/room_${id}_albedo.webp" "$DST/lightmaps/"
done
# one index so the engine asks for lightmaps only where they exist
python -c "import json,glob,os,sys;d=sys.argv[1];json.dump({json.load(open(f))['room']:json.load(open(f)) for f in sorted(glob.glob(os.path.join(d,'room_*_lm.json')))},open(os.path.join(d,'index.json'),'w'),indent=1)" "$DST/lightmaps"
du -sh "$DST"
