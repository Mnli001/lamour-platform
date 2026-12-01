#!/bin/sh
# Bake every irradiance volume of the master, one Blender process per volume (see bake_lighting.py).
# Usage: sh bake_all.sh [ids...]   e.g.  sh bake_all.sh 02 07
cd "$(dirname "$0")"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
IDS="${*:-01 02 03 04 06 07 08 09 12 13}"
fail=""
for id in $IDS; do
  out=$("$B" -b out/LAMOUR_GRAND_MUSEUM.blend --python bake_lighting.py -- "$id" 2>&1)
  echo "$out" | grep -E "BAKE_VOLUME_(OK|FAILED)"
  echo "$out" | grep -q "BAKE_VOLUME_OK" || fail="$fail $id"
done
echo "BAKE_ALL_DONE failed:${fail:- none}"
