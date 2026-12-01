# Blender → web pipeline (L'AMOUR Grand Museum)

The master `.blend` stays the editable source. Exports are derived from it by script and never edited by hand.

## Output layout

```
art/blender/export/
  manifest.json          the only contract between Blender and the site
  rooms/<room_id>.glb    one lightweight GLB per room (baked textures, Draco/meshopt optional)
  textures/              shared KTX2/WebP textures, if not embedded
```

## Collections in the master file

One top-level collection per room: `ROOM_<room_id>` (e.g. `ROOM_rotunda`). Inside it, sub-collections by role:

| Prefix | Role | Exported as |
|---|---|---|
| `STATIC_` | walls, floors, ceilings, fixed decor | merged mesh per material |
| `FURN_` | furniture | separate meshes |
| `INTERACT_` | things the visitor can use (seat, piano, table) | node + anchor |
| `ANIM_` | animated objects (chandelier sway, fountain) | node + glTF animation |
| `FRAME_00`..`FRAME_11` | customisable photo frames; the picture plane is `FRAME_xx_IMG` | node; site swaps the texture |
| `SCREEN_00`.. | video screens; plane `SCREEN_xx_IMG` | node; site applies video texture |
| `DOOR_<to_room>` | doorway to another room | node + door entry |
| `COL_` | collision meshes, hidden, low poly | separate, not rendered |
| `NAV_` | navigation points (empties) | position only, in manifest |
| `ENTRY_<name>` | spawn/entry points (empties, -Y forward) | position only, in manifest |

Rules:
- Units metres, +Z up in Blender (glTF exporter converts to +Y up). Scale applied (1,1,1), rotation applied on meshes.
- Room origins stay where they are today; the manifest stores each room's world position so rooms can load separately and still line up.
- Picture planes have UVs 0–1 filling the opening, so any uploaded photo maps without stretching (site letterboxes).
- Procedural materials are baked to Base Color / ORM / Normal (1K–2K) before export.

## manifest.json

See `manifest.example.json`. Field rules:
- Positions `[x, y, z]` in glTF space (metres, +Y up); rotations are yaw in degrees.
- `photoSlots[].slot` maps to the museum draft `frames[slot]` (0–11). `sculptures` map to `sculpt[0..2]`.
- `node` is the exact object name inside the room GLB.
- `deps` lists files the room needs besides its GLB.
- Bump `version` whenever a field changes meaning.

## Not done here

- No website, backend or template changes; integration happens separately.
