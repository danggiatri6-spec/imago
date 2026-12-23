#!/usr/bin/env python3
"""Audit a Ruth Max avatar asset in Blender and emit a machine-readable JSON report.

Usage:
  blender --background --python scripts/blender/audit_ruth_max.py -- \
    --input public/avatars/ruth-max/maxine.glb \
    --output public/avatars/ruth-max/audit/maxine-audit.json
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Input .glb, .gltf, .dae, or .blend")
    parser.add_argument("--output", required=True, help="Output JSON report path")
    parser.add_argument("--clean-scene", action="store_true", help="Clear the current scene before import")
    return parser.parse_args(argv)


def import_asset(filepath):
    ext = os.path.splitext(filepath)[1].lower()
    if ext == ".blend":
        with bpy.data.libraries.load(filepath, link=False) as (data_from, data_to):
            data_to.objects = list(data_from.objects)
        for obj in data_to.objects:
            if obj is not None and obj.name not in bpy.context.scene.objects:
                bpy.context.scene.collection.objects.link(obj)
        return
    if ext in (".glb", ".gltf"):
        if not hasattr(bpy.ops.import_scene, "gltf"):
            raise RuntimeError("This Blender build has no glTF importer. Enable the glTF 2.0 importer.")
        bpy.ops.import_scene.gltf(filepath=filepath)
        return
    if ext == ".dae":
        if not hasattr(bpy.ops.wm, "collada_import"):
            raise RuntimeError("This Blender build has no Collada importer. Use Blender 3.6 with Collada support, or convert the DAE to GLB first.")
        bpy.ops.wm.collada_import(filepath=filepath)
        return
    raise RuntimeError("Unsupported input extension: " + ext)


def vec3(values):
    return [round(float(v), 6) for v in values]


def object_report(obj):
    item = {
        "name": obj.name,
        "type": obj.type,
        "parent": obj.parent.name if obj.parent else None,
        "worldLocation": vec3(obj.matrix_world.translation),
        "worldScale": vec3(obj.matrix_world.to_scale()),
        "dimensions": vec3(obj.dimensions),
        "materials": [slot.material.name if slot.material else None for slot in obj.material_slots],
        "modifiers": [{"name": m.name, "type": m.type} for m in obj.modifiers],
        "vertexGroups": [g.name for g in obj.vertex_groups],
    }
    if obj.type == "MESH":
        mesh = obj.data
        item["mesh"] = {
            "vertices": len(mesh.vertices),
            "edges": len(mesh.edges),
            "polygons": len(mesh.polygons),
            "uvLayers": [],
            "materialSlots": len(obj.material_slots),
        }
        for layer in mesh.uv_layers:
            coords = [loop.uv[:] for loop in layer.data]
            if coords:
                us = [p[0] for p in coords]
                vs = [p[1] for p in coords]
                bounds = [min(us), min(vs), max(us), max(vs)]
            else:
                bounds = None
            item["mesh"]["uvLayers"].append({
                "name": layer.name,
                "loopCount": len(layer.data),
                "boundsMinUMaxV": [round(float(v), 6) for v in bounds] if bounds else None,
            })
        item["mesh"]["polygonMaterialIndices"] = sorted(set(p.material_index for p in mesh.polygons))
        item["mesh"]["hasArmatureModifier"] = any(m.type == "ARMATURE" for m in obj.modifiers)
    elif obj.type == "ARMATURE":
        arm = obj.data
        item["armature"] = {
            "boneCount": len(arm.bones),
            "bones": [{
                "name": b.name,
                "parent": b.parent.name if b.parent else None,
                "useDeform": b.use_deform,
                "head": vec3(b.head_local),
                "tail": vec3(b.tail_local),
            } for b in arm.bones],
        }
    return item


def main():
    args = parse_args()
    source = os.path.abspath(args.input)
    output = os.path.abspath(args.output)
    if not os.path.isfile(source):
        raise FileNotFoundError("Input asset not found: " + source)

    if args.clean_scene:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)

    before = {obj.name for obj in bpy.context.scene.objects}
    import_asset(source)
    imported = [obj for obj in bpy.context.scene.objects if obj.name not in before]
    if not imported:
        imported = list(bpy.context.scene.objects)

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bounds = []
    for obj in imported:
        if obj.type == "MESH":
            evaluated = obj.evaluated_get(depsgraph)
            for corner in evaluated.bound_box:
                bounds.append(obj.matrix_world @ Vector(corner))
    overall = None
    if bounds:
        overall = {
            "min": vec3([min(v[i] for v in bounds) for i in range(3)]),
            "max": vec3([max(v[i] for v in bounds) for i in range(3)]),
        }

    armatures = [o for o in imported if o.type == "ARMATURE"]
    meshes = [o for o in imported if o.type == "MESH"]
    report = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "blenderVersion": bpy.app.version_string,
        "source": source,
        "scene": bpy.context.scene.name,
        "summary": {
            "objectCount": len(imported),
            "meshCount": len(meshes),
            "armatureCount": len(armatures),
            "totalVertices": sum(len(o.data.vertices) for o in meshes),
            "totalPolygons": sum(len(o.data.polygons) for o in meshes),
            "worldBounds": overall,
            "headLikeObjectNameHints": [o.name for o in meshes if any(k in o.name.lower() for k in ("head", "face", "skull"))],
            "bodyLikeObjectNameHints": [o.name for o in meshes if any(k in o.name.lower() for k in ("body", "upper", "lower", "torso"))],
        },
        "objects": [object_report(o) for o in imported],
        "notes": [
            "Name-based head/body hints are not proof of anatomical mesh boundaries.",
            "UV bounds are reported per layer; inspect actual UV islands and compare with SL BOM templates.",
            "Vertex groups and armature bones do not prove correct weights or animation deformation; validate in Blender.",
            "This report does not determine clothing compatibility or license compliance.",
        ],
    }
    os.makedirs(os.path.dirname(output) or ".", exist_ok=True)
    with open(output, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print("Wrote audit report:", output)
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
