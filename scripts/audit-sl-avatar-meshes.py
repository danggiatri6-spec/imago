# Blender background audit script for SL / RuthAndRoth avatar assets.
# Read-only: does not modify or save the source .blend.
#
# Run:
# blender --background avatar_source.blend --python scripts/audit-sl-avatar-meshes.py -- --out avatar-mesh-audit.json

import bpy
import json
import sys
import os
from mathutils import Vector


def arg_after(flag, default):
    argv = sys.argv
    if flag in argv:
        i = argv.index(flag)
        if i + 1 < len(argv):
            return argv[i + 1]
    return default


def vec3(v):
    return [round(float(v.x), 6), round(float(v.y), 6), round(float(v.z), 6)]


def mesh_report(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    world = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    min_v = Vector((min(v.x for v in world), min(v.y for v in world), min(v.z for v in world)))
    max_v = Vector((max(v.x for v in world), max(v.y for v in world), max(v.z for v in world)))
    uv_layers = []
    for layer in mesh.uv_layers:
        coords = [loop.uv[:] for loop in layer.data]
        if coords:
            uv_layers.append({
                "name": layer.name,
                "loop_count": len(coords),
                "min": [round(min(uv[i] for uv in coords), 6) for i in (0, 1)],
                "max": [round(max(uv[i] for uv in coords), 6) for i in (0, 1)],
            })
        else:
            uv_layers.append({"name": layer.name, "loop_count": 0, "min": None, "max": None})

    materials = []
    for slot in obj.material_slots:
        materials.append({
            "slot_name": slot.name,
            "material_name": slot.material.name if slot.material else None,
        })

    armature_modifiers = []
    for modifier in obj.modifiers:
        item = {"name": modifier.name, "type": modifier.type}
        if modifier.type == "ARMATURE":
            item["armature_object"] = modifier.object.name if modifier.object else None
        armature_modifiers.append(item)

    shape_keys = []
    if mesh.shape_keys:
        for key in mesh.shape_keys.key_blocks:
            shape_keys.append({
                "name": key.name,
                "vertex_count": len(key.data),
                "slider_min": round(float(key.slider_min), 4),
                "slider_max": round(float(key.slider_max), 4),
                "value": round(float(key.value), 4),
                "relative_key": key.relative_key.name if key.relative_key else None,
            })

    return {
        "name": obj.name,
        "data_name": mesh.name,
        "vertex_count": len(mesh.vertices),
        "edge_count": len(mesh.edges),
        "polygon_count": len(mesh.polygons),
        "triangle_count": len(mesh.loop_triangles),
        "dimensions_local": vec3(obj.dimensions),
        "world_bounds": {"min": vec3(min_v), "max": vec3(max_v)},
        "uv_layers": uv_layers,
        "materials": materials,
        "vertex_groups": [group.name for group in obj.vertex_groups],
        "armature_modifiers": armature_modifiers,
        "shape_keys": shape_keys,
        "has_custom_normals": bool(mesh.has_custom_normals),
    }


def armature_report(obj):
    return {
        "name": obj.name,
        "bone_count": len(obj.data.bones),
        "bones": [{
            "name": bone.name,
            "parent": bone.parent.name if bone.parent else None,
            "head_local": vec3(bone.head_local),
            "tail_local": vec3(bone.tail_local),
            "use_deform": bool(bone.use_deform),
        } for bone in obj.data.bones],
    }


out_path = arg_after("--out", "avatar-mesh-audit.json")
scene = bpy.context.scene

report = {
    "blender_version": bpy.app.version_string,
    "source_blend": bpy.data.filepath,
    "scene": scene.name,
    "objects": [],
    "meshes": [],
    "armatures": [],
    "notes": [
        "Read-only structural audit; no mesh, UV, rig, or material data is modified.",
        "UV bounds are reported per UV layer. They do not prove compatibility with a particular SL atlas.",
        "Neck seam and facial-loop quality still require visual inspection in Blender.",
    ],
}

for obj in sorted(bpy.data.objects, key=lambda item: item.name.lower()):
    report["objects"].append({
        "name": obj.name,
        "type": obj.type,
        "parent": obj.parent.name if obj.parent else None,
        "location": vec3(obj.location),
        "rotation_euler": [round(float(v), 6) for v in obj.rotation_euler],
        "scale": vec3(obj.scale),
    })
    if obj.type == "MESH":
        report["meshes"].append(mesh_report(obj))
    elif obj.type == "ARMATURE":
        report["armatures"].append(armature_report(obj))

with open(out_path, "w", encoding="utf-8") as handle:
    json.dump(report, handle, ensure_ascii=False, indent=2)

print("Avatar mesh audit written:", os.path.abspath(out_path))
print("Meshes:", len(report["meshes"]), "| Armatures:", len(report["armatures"]))
