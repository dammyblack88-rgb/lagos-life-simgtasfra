import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path


FACTORY_ROOT = Path(__file__).resolve().parent
REPO_ROOT = FACTORY_ROOT.parent.parent
RAW_ASSETS = FACTORY_ROOT / "RAW_ASSETS"
V2_ASSETS = FACTORY_ROOT / "V2_GLOBAL_EDITION"
OUTPUT = FACTORY_ROOT / "OUTPUT"
PLAYABLE_GAME = OUTPUT / "PLAYABLE_GAME"
MANIFEST_DIR = FACTORY_ROOT / "MANIFEST"
WORLD_MANIFEST = MANIFEST_DIR / "world_manifest.json"
STATE_FILE = MANIFEST_DIR / ".auto_pipeline_state.json"
SOURCES_DIR = FACTORY_ROOT / "SOURCES"
GAME_ROOT = Path(os.environ.get(
    "ONE_WORLD_GAME_ROOT",
    str(REPO_ROOT)
))
PUBLIC_ROOT = GAME_ROOT / "public"
PUBLIC_ASSETS = PUBLIC_ROOT / "world-assets"
PUBLIC_MANIFEST = PUBLIC_ROOT / "MANIFEST" / "world_manifest.json"
BLENDER = Path(os.environ.get(
    "BLENDER_EXE",
    r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
))
POLL_SECONDS = 2.0
STABLE_SECONDS = 1.5
DEFAULT_LAGOS_DISTRICTS = [
    "oshodi",
    "maryland",
    "surulere",
    "third_mainland_bridge",
    "lagos_lagoon"
]
EXCLUDED_V2_DIRS = {
    "00_v1_inventory",
    "11_exports",
    "12_manifests",
    "13_tools",
    "14_exports"
}


def utc_now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def write_json_atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8"
    )
    os.replace(str(temporary), str(path))


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


DEFAULT_BUDGETS = {
    "max_triangles": 8000,
    "max_materials": 8,
    "max_images": 4,
    "max_textures": 4,
    "max_meshes": 16,
    "max_animations": 0,
    "max_skin_joints": 0,
    "max_bytes": 2 * 1024 * 1024,
}


def read_glb_json(path):
    path = Path(path)
    data = path.read_bytes()
    if len(data) < 20 or data[0:4] != b"glTF":
        raise RuntimeError("Not a binary glTF (GLB) file: " + str(path))
    version = int.from_bytes(data[4:8], "little")
    if version != 2:
        raise RuntimeError("Only glTF 2.0 GLB files are supported: " + str(path))
    json_length = int.from_bytes(data[12:16], "little")
    json_type = data[16:20]
    if json_type != b"JSON":
        raise RuntimeError("GLB JSON chunk is missing: " + str(path))
    try:
        return json.loads(data[20:20 + json_length].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RuntimeError("GLB JSON chunk is invalid: " + str(path)) from error


def glb_stats(path):
    path = Path(path)
    document = read_glb_json(path)
    accessors = document.get("accessors", [])
    meshes = document.get("meshes", [])
    triangles = 0
    primitives = 0
    for mesh in meshes:
        for primitive in mesh.get("primitives", []):
            primitives += 1
            if "indices" in primitive:
                index = primitive["indices"]
                if 0 <= index < len(accessors):
                    triangles += accessors[index].get("count", 0) // 3
            elif "POSITION" in primitive.get("attributes", {}):
                position = primitive["attributes"]["POSITION"]
                if 0 <= position < len(accessors):
                    triangles += accessors[position].get("count", 0) // 3

    minimum = None
    maximum = None
    for mesh in meshes:
        for primitive in mesh.get("primitives", []):
            position = primitive.get("attributes", {}).get("POSITION")
            if position is None or not (0 <= position < len(accessors)):
                continue
            accessor = accessors[position]
            if "min" in accessor and "max" in accessor:
                if minimum is None:
                    minimum = list(accessor["min"])
                    maximum = list(accessor["max"])
                else:
                    minimum = [min(a, b) for a, b in zip(minimum, accessor["min"])]
                    maximum = [max(a, b) for a, b in zip(maximum, accessor["max"])]

    skins = document.get("skins", [])
    joint_count = sum(len(skin.get("joints", [])) for skin in skins)
    return {
        "path": str(path),
        "bytes": path.stat().st_size,
        "sha256": file_hash(path),
        "nodes": len(document.get("nodes", [])),
        "meshes": len(meshes),
        "primitives": primitives,
        "triangles": triangles,
        "materials": len(document.get("materials", [])),
        "images": len(document.get("images", [])),
        "textures": len(document.get("textures", [])),
        "animations": len(document.get("animations", [])),
        "skins": len(skins),
        "skin_joints": joint_count,
        "bounds_min": minimum,
        "bounds_max": maximum,
    }


def validate_glb(path, budgets=None):
    merged = dict(DEFAULT_BUDGETS)
    if budgets:
        merged.update(budgets)
    stats = glb_stats(path)
    problems = []
    checks = [
        ("triangles", "max_triangles"),
        ("materials", "max_materials"),
        ("images", "max_images"),
        ("textures", "max_textures"),
        ("meshes", "max_meshes"),
        ("animations", "max_animations"),
        ("skin_joints", "max_skin_joints"),
        ("bytes", "max_bytes"),
    ]
    for key, budget_key in checks:
        limit = merged.get(budget_key)
        if isinstance(limit, (int, float)) and stats[key] > limit:
            problems.append(
                key + " " + str(stats[key]) + " exceeds budget " + str(limit)
            )
    return stats, problems


def resolve_factory_path(value, metadata_path):
    if not isinstance(value, str) or not value:
        raise RuntimeError("A required asset path is missing from the metadata.")
    candidate = Path(value)
    if candidate.is_absolute():
        return candidate
    factory_candidate = (FACTORY_ROOT / candidate).resolve()
    if factory_candidate.exists():
        return factory_candidate
    return (metadata_path.parent / candidate).resolve()


def run_blender_source(source_script, output_glb, collision_output=None):
    if not BLENDER.is_file():
        raise RuntimeError("Blender executable not found: " + str(BLENDER))
    source_script = Path(source_script)
    output_glb = Path(output_glb)
    if not source_script.is_file():
        raise RuntimeError("Blender source script not found: " + str(source_script))
    output_glb.parent.mkdir(parents=True, exist_ok=True)
    command = [
        str(BLENDER),
        "--background",
        "--python",
        str(source_script),
        "--",
        "--output",
        str(output_glb),
    ]
    if collision_output is not None:
        Path(collision_output).parent.mkdir(parents=True, exist_ok=True)
        command.extend(["--collision-output", str(collision_output)])
    completed = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=600,
        check=False,
    )
    if completed.returncode != 0 or not output_glb.is_file():
        raise RuntimeError(
            "Blender source build failed for " + str(source_script) + "\n"
            + completed.stdout[-5000:] + "\n" + completed.stderr[-5000:]
        )
    if collision_output is not None and not Path(collision_output).is_file():
        raise RuntimeError("Blender did not write the collision GLB.")
    print(completed.stdout[-2000:])


def merge_manifest_record(record):
    manifest = read_json(
        PUBLIC_MANIFEST,
        {"schema_version": 1, "project": "ONE_WORLD", "assets": []},
    )
    if not isinstance(manifest, dict):
        raise RuntimeError("The public world manifest has an invalid shape.")
    assets = manifest.get("assets")
    if not isinstance(assets, list):
        assets = []
    replaced = False
    for index, asset in enumerate(assets):
        if isinstance(asset, dict) and asset.get("id") == record["id"]:
            assets[index] = record
            replaced = True
            break
    if not replaced:
        assets.append(record)
    manifest["schema_version"] = 1
    manifest["project"] = "ONE_WORLD"
    manifest["assets"] = assets
    manifest["updated_utc"] = utc_now()
    write_json_atomic(PUBLIC_MANIFEST, manifest)
    write_json_atomic(WORLD_MANIFEST, manifest)
    return len(assets)


def integrate_asset(metadata_path, dry_run=False):
    metadata_path = Path(metadata_path).resolve()
    metadata = read_json(metadata_path, None)
    if not isinstance(metadata, dict):
        raise RuntimeError("Integration metadata must be a JSON object: " + str(metadata_path))

    def required_string(key):
        value = metadata.get(key)
        if not isinstance(value, str) or not value.strip():
            raise RuntimeError("Integration metadata is missing '" + key + "'.")
        return value.strip()

    asset_id = required_string("id")
    category = required_string("category")
    region = metadata.get("region") or "NG_LAGOS"
    districts = metadata.get("districts")
    if not isinstance(districts, list):
        districts = list(DEFAULT_LAGOS_DISTRICTS) if region == "NG_LAGOS" else []
    tags = metadata.get("tags")
    if not isinstance(tags, list) or not tags:
        tags = [category]
    budgets = dict(DEFAULT_BUDGETS)
    if isinstance(metadata.get("budgets"), dict):
        budgets.update(metadata["budgets"])

    visual_source = resolve_factory_path(metadata.get("visual_glb"), metadata_path)
    if not visual_source.is_file():
        raise RuntimeError("Visual GLB does not exist: " + str(visual_source))

    staged_visual = OUTPUT / category / (asset_id + ".glb")
    if metadata.get("normalize", True):
        run_blender_export(visual_source, staged_visual, offline=False)
    else:
        staged_visual.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(visual_source, staged_visual)

    visual_stats, visual_problems = validate_glb(staged_visual, budgets)
    collision_source = None
    collision_stats = None
    collision_problems = []
    if metadata.get("collision_glb"):
        collision_source = resolve_factory_path(metadata["collision_glb"], metadata_path)
        if not collision_source.is_file():
            raise RuntimeError("Collision GLB does not exist: " + str(collision_source))
        collision_budgets = dict(DEFAULT_BUDGETS)
        collision_budgets.update({
            "max_triangles": 64,
            "max_materials": 1,
            "max_images": 0,
            "max_textures": 0,
            "max_animations": 0,
            "max_skin_joints": 0,
        })
        collision_stats, collision_problems = validate_glb(
            collision_source, collision_budgets
        )

    problems = visual_problems + collision_problems
    if problems:
        raise RuntimeError(
            "Asset validation failed for " + asset_id + ":\n- " + "\n- ".join(problems)
        )

    if dry_run:
        print(json.dumps({
            "dry_run": True,
            "id": asset_id,
            "category": category,
            "visual": visual_stats,
            "collision": collision_stats,
            "districts": districts,
            "tags": tags,
        }, indent=2))
        return

    public_relative = Path("world-assets") / category / staged_visual.name
    public_visual = PUBLIC_ROOT / public_relative
    copy_if_changed(staged_visual, public_visual, visual_stats["sha256"])

    attribution = metadata.get("attribution")
    if not isinstance(attribution, dict):
        attribution = {}
    record = {
        "id": asset_id,
        "category": category,
        "region": region,
        "districts": districts,
        "tags": tags,
        "file": (Path("public") / public_relative).as_posix(),
        "url": "/public/" + public_relative.as_posix(),
        "sha256": visual_stats["sha256"],
        "size_bytes": visual_stats["bytes"],
        "preload": bool(metadata.get("preload", False)),
        "source_file": str(metadata_path),
        "license": attribution.get("license"),
        "author": attribution.get("author"),
        "derived_from": attribution.get("source"),
    }
    if metadata.get("chunk"):
        record["chunk"] = metadata["chunk"]
    if isinstance(metadata.get("collision"), dict):
        record["collision"] = metadata["collision"]

    if collision_source is not None:
        collision_public_relative = (
            Path("world-assets") / category / ("collision_" + asset_id + ".glb")
        )
        collision_destination = PUBLIC_ROOT / collision_public_relative
        copy_if_changed(
            collision_source,
            collision_destination,
            collision_stats["sha256"],
        )
        record["collision_file"] = (
            Path("public") / collision_public_relative
        ).as_posix()
        record["collision_url"] = "/public/" + collision_public_relative.as_posix()
        record["collision_sha256"] = collision_stats["sha256"]
        record["collision_size_bytes"] = collision_stats["bytes"]

    attribution_document = {
        "asset_id": asset_id,
        "category": category,
        "region": region,
        "districts": districts,
        "author": attribution.get("author"),
        "license": attribution.get("license"),
        "source": attribution.get("source"),
        "source_file": str(metadata_path),
        "visual": {
            "file": public_relative.as_posix(),
            "sha256": visual_stats["sha256"],
            "triangles": visual_stats["triangles"],
            "materials": visual_stats["materials"],
        },
        "collision": None if collision_stats is None else {
            "file": record.get("collision_file"),
            "sha256": collision_stats["sha256"],
            "triangles": collision_stats["triangles"],
        },
    }
    attribution_path = public_visual.with_name(
        public_visual.stem + ".attribution.json"
    )
    write_json_atomic(attribution_path, attribution_document)

    total = merge_manifest_record(record)
    print(
        "Integrated " + asset_id + " as " + category +
        " (" + str(visual_stats["triangles"]) + " triangles, " +
        str(visual_stats["materials"]) + " materials); manifest assets: " + str(total)
    )


def safe_slug(value):
    slug = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return slug or "asset"


def read_json(path, default):
    if not path.is_file():
        return default
    with path.open("r", encoding="utf-8") as source:
        return json.load(source)


def state_data():
    state = read_json(STATE_FILE, {"processed": {}})
    if not isinstance(state, dict) or not isinstance(state.get("processed"), dict):
        raise RuntimeError("The pipeline state file has an invalid shape.")
    return state


def save_state(state):
    write_json_atomic(STATE_FILE, state)


def state_namespaces(state):
    entries = state.get("processed", {})
    by_source = {}
    by_output = {}
    for source, record in entries.items():
        if not isinstance(record, dict):
            continue
        by_source[source] = record
        output = record.get("file")
        if isinstance(output, str):
            by_output[output.replace("\\", "/")] = record
    return by_source, by_output


def source_roots():
    return [
        ("raw", RAW_ASSETS),
        ("v2", V2_ASSETS)
    ]


def discover_sources():
    found = []
    for source_kind, root in source_roots():
        if not root.is_dir():
            continue
        for path in root.rglob("*"):
            if not path.is_file() or path.suffix.lower() != ".glb":
                continue
            relative_parts = [part.lower() for part in path.relative_to(root).parts]
            if source_kind == "v2" and any(
                part in EXCLUDED_V2_DIRS for part in relative_parts
            ):
                continue
            found.append((source_kind, root, path))
    return sorted(found, key=lambda item: str(item[2]).lower())


def category_for(source_kind, root, source):
    parts = [part.lower().replace("-", "_") for part in source.relative_to(root).parts[:-1]]
    filename = source.stem.lower().replace("-", "_")
    words = " ".join(parts + [filename])
    if any(token in words for token in ("market", "stall", "bazaar")):
        return "markets"
    if any(token in words for token in ("incident", "accident", "breakdown", "pothole")):
        return "incidents"
    if any(token in words for token in ("water", "lagoon", "flood", "river")):
        return "water"
    if any(token in words for token in ("character", "people", "pedestrian", "npc")):
        return "characters"
    if any(token in words for token in ("weapon", "baton", "pistol", "rifle", "briefcase")):
        return "weapons"
    if any(token in words for token in ("vehicle", "transport", "danfo", "keke", "car", "truck", "motorcycle")):
        return "vehicles"
    if any(token in words for token in ("building", "residential", "commercial", "house")):
        return "buildings"
    if any(token in words for token in ("bridge", "infrastructure", "drain", "electricity", "utility")):
        return "infrastructure"
    if any(token in words for token in ("road", "street", "highway")):
        return "roads"
    if any(token in words for token in ("environment", "vegetation", "tree", "weather", "palm")):
        return "environment"
    if any(token in words for token in ("street_props", "street_props", "pole", "light", "prop")):
        return "street_props"
    if any(token in words for token in ("geography", "district", "chunk", "terrain")):
        return "district_chunks"
    if "traffic" in words:
        return "traffic"
    if source_kind == "raw":
        return safe_slug(parts[0]) if parts else "props"
    return "props"


def state_names():
    registry = V2_ASSETS / "01_GEOGRAPHY" / "Nigeria" / "state_registry.txt"
    if not registry.is_file():
        return set()
    return {
        line.strip().casefold()
        for line in registry.read_text(encoding="utf-8-sig").splitlines()
        if line.strip()
    }


def region_for(source_kind, root, source, states):
    parts = [part.strip().casefold().replace("_", " ") for part in source.relative_to(root).parts]
    if source_kind == "raw":
        return "NG_LAGOS"
    if "lagos" in parts:
        return "NG_LAGOS"
    for part in parts:
        if part in states:
            compact = safe_slug(part).upper()
            return "NG_FCT" if compact == "FEDERAL_CAPITAL_TERRITORY" else "NG_" + compact
    if "nigeria" in parts or "nigerian states" in parts:
        return "NG_NIGERIA"
    return "GLOBAL"


def districts_for(source_kind, root, source, region):
    parts = [
        safe_slug(part)
        for part in source.relative_to(root).parts
    ]
    recognized = set(DEFAULT_LAGOS_DISTRICTS)
    found = [part for part in parts if part in recognized]
    if found:
        return sorted(set(found))
    if region == "NG_LAGOS":
        return list(DEFAULT_LAGOS_DISTRICTS)
    return []


def source_record(source_kind, root, source):
    category = category_for(source_kind, root, source)
    region = region_for(source_kind, root, source, state_names())
    relative = source.relative_to(root).with_suffix("")
    asset_id = safe_slug(source_kind + "_" + category + "_" + "_".join(relative.parts))
    filename = asset_id + ".glb"
    output_relative = Path(category) / filename
    return {
        "id": asset_id,
        "category": category,
        "region": region,
        "districts": districts_for(source_kind, root, source, region),
        "tags": sorted(set(
            [category] + [
                safe_slug(token)
                for token in re.split(r"[_\-\s]+", source.stem)
                if token
            ]
        )),
        "file": (Path("OUTPUT") / output_relative).as_posix(),
        "output_path": OUTPUT / output_relative,
        "preload": False,
        "source_file": str(source)
    }


def run_blender_export(source, destination, offline=False):
    if not BLENDER.is_file():
        raise RuntimeError("Blender executable not found: " + str(BLENDER))
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.stem + ".processing.glb")
    if temporary.exists():
        temporary.unlink()
    command = [
        str(BLENDER),
        "--background",
        "--python",
        str(Path(__file__).resolve()),
        "--",
        "--worker",
        str(source),
        str(temporary)
    ]
    if offline:
        command.append("--offline")
    completed = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=600,
        check=False
    )
    if completed.returncode != 0 or not temporary.is_file():
        raise RuntimeError(
            "Blender export failed for " + str(source) + "\n"
            + completed.stdout[-5000:] + "\n" + completed.stderr[-5000:]
        )
    os.replace(str(temporary), str(destination))


def worker_main(arguments):
    import bpy
    from mathutils import Vector

    offline = len(arguments) == 3 and arguments[2] == "--offline"
    if len(arguments) not in (2, 3) or (len(arguments) == 3 and not offline):
        raise RuntimeError("Blender worker expects a source GLB and output GLB.")
    source = Path(arguments[0])
    destination = Path(arguments[1])
    if not source.is_file() or source.suffix.lower() != ".glb":
        raise RuntimeError("Source must be an existing .glb file: " + str(source))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    imported = list(bpy.context.selected_objects)
    if not imported:
        raise RuntimeError("The source GLB imported no selected objects.")
    mesh_objects = [obj for obj in imported if obj.type == "MESH"]
    if not mesh_objects:
        raise RuntimeError("The source GLB contains no mesh objects.")

    if offline:
        digest = hashlib.sha256(source.name.encode("utf-8")).digest()
        color = tuple(0.25 + value / 255.0 * 0.55 for value in digest[:3]) + (1.0,)
        for obj in mesh_objects:
            if len(obj.data.materials) > 0 and any(obj.data.materials):
                continue
            material = bpy.data.materials.new("Offline_Procedural_PBR")
            material.diffuse_color = color
            material.use_nodes = True
            principled = material.node_tree.nodes.get("Principled BSDF")
            if principled is None:
                raise RuntimeError("Blender did not provide a Principled BSDF node.")
            principled.inputs["Base Color"].default_value = color
            principled.inputs["Roughness"].default_value = 0.82
            principled.inputs["Metallic"].default_value = 0.08
            if len(obj.data.materials) == 0:
                obj.data.materials.append(material)
            else:
                obj.data.materials[0] = material

    has_armature = any(obj.type == "ARMATURE" for obj in imported)
    if not has_armature:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in mesh_objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objects[0]
        bpy.ops.object.transform_apply(
            location=False,
            rotation=True,
            scale=True
        )
    else:
        print("Preserving armature transforms to protect animation data.")

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    corners = []
    for obj in mesh_objects:
        evaluated = obj.evaluated_get(depsgraph)
        corners.extend(
            evaluated.matrix_world @ Vector(corner)
            for corner in evaluated.bound_box
        )
    if not corners:
        raise RuntimeError("The source GLB has no usable mesh bounds.")
    minimum = Vector((
        min(point.x for point in corners),
        min(point.y for point in corners),
        min(point.z for point in corners)
    ))
    maximum = Vector((
        max(point.x for point in corners),
        max(point.y for point in corners),
        max(point.z for point in corners)
    ))
    offset = Vector((
        (minimum.x + maximum.x) * 0.5,
        (minimum.y + maximum.y) * 0.5,
        minimum.z
    ))

    normalization_root = bpy.data.objects.new("Asset_Normalization_Root", None)
    bpy.context.scene.collection.objects.link(normalization_root)
    for obj in imported:
        if obj.parent is None:
            obj.parent = normalization_root
    normalization_root.location = -offset

    bpy.ops.object.select_all(action="DESELECT")
    for obj in imported:
        obj.select_set(True)
    normalization_root.select_set(True)
    bpy.context.view_layer.objects.active = normalization_root
    destination.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(destination),
        export_format="GLB",
        use_selection=True,
        export_apply=True
    )
    if not destination.is_file() or destination.stat().st_size == 0:
        raise RuntimeError("Blender did not write the normalized GLB.")
    print("Normalized asset:", source.name, "->", destination)


def copy_if_changed(source, destination, source_hash):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.is_file() and file_hash(destination) == source_hash:
        return
    temporary = destination.with_name(destination.name + ".syncing")
    shutil.copy2(source, temporary)
    os.replace(str(temporary), str(destination))


def infer_output_category(path):
    if path.parent != OUTPUT:
        return safe_slug(path.parent.name)
    name = path.stem.lower()
    if name.startswith("building_"):
        return "buildings"
    if name.startswith("vehicle_"):
        return "vehicles"
    if name.startswith("environment_"):
        return "environment"
    if name.startswith("infrastructure_"):
        return "infrastructure"
    if name.startswith("road_"):
        return "roads"
    if name.startswith("prop_market") or "market" in name:
        return "markets"
    if name.startswith("prop_"):
        return "street_props"
    return "props"


def existing_manifest_maps():
    manifest = read_json(WORLD_MANIFEST, {"assets": []})
    assets = manifest.get("assets", []) if isinstance(manifest, dict) else []
    by_file = {}
    by_id = {}
    for asset in assets:
        if not isinstance(asset, dict):
            continue
        file_name = asset.get("file")
        asset_id = asset.get("id")
        if isinstance(file_name, str):
            by_file[file_name.replace("\\", "/")] = asset
        if isinstance(asset_id, str):
            by_id[asset_id] = asset
    return by_file, by_id


def publish_manifest(state):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    MANIFEST_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_ASSETS.mkdir(parents=True, exist_ok=True)
    output_by_name = {}
    for path in OUTPUT.rglob("*.glb"):
        if path.is_file() and PLAYABLE_GAME not in path.parents:
            output_by_name[path.relative_to(FACTORY_ROOT).as_posix()] = path

    existing_by_file, _ = existing_manifest_maps()
    _, state_by_output = state_namespaces(state)
    assets = []
    for relative_file, path in sorted(output_by_name.items()):
        previous = existing_by_file.get(relative_file, {})
        pipeline_record = state_by_output.get(relative_file, {})
        category = (
            pipeline_record.get("category")
            or previous.get("category")
            or infer_output_category(path)
        )
        asset_id = (
            pipeline_record.get("id")
            or previous.get("id")
            or safe_slug("factory_" + path.stem)
        )
        region = (
            pipeline_record.get("region")
            or previous.get("region")
            or "NG_LAGOS"
        )
        districts = (
            pipeline_record.get("districts")
            or previous.get("districts")
            or (DEFAULT_LAGOS_DISTRICTS if region == "NG_LAGOS" else [])
        )
        tags = previous.get("tags") or pipeline_record.get("tags") or sorted(
            set([category] + [
                safe_slug(token)
                for token in re.split(r"[_\-\s]+", path.stem)
                if token
            ])
        )
        digest = file_hash(path)
        public_relative = Path("world-assets") / category / path.name
        public_destination = PUBLIC_ROOT / public_relative
        copy_if_changed(path, public_destination, digest)
        assets.append({
            "id": asset_id,
            "category": category,
            "region": region,
            "districts": districts,
            "tags": tags,
            "file": relative_file,
            "url": "/public/" + public_relative.as_posix(),
            "sha256": digest,
            "size_bytes": path.stat().st_size,
            "preload": bool(
                pipeline_record.get("preload", previous.get("preload", False))
            ),
            "source_file": pipeline_record.get("source_file")
                or previous.get("source_file")
        })

    for path in sorted((PUBLIC_ROOT / "models").glob("*.glb")):
        category = infer_output_category(path)
        if path.stem in ("danfo_bus", "sedan_taxi"):
            category = "vehicles"
        elif path.stem == "nepa_pole":
            category = "street_props"
        elif path.stem in ("block_wall", "sand_pile", "cement_stack"):
            category = "props"
        elif path.stem == "road_median":
            category = "roads"
        digest = file_hash(path)
        tags = sorted(set(
            [category] + [
                safe_slug(token)
                for token in re.split(r"[_\-\s]+", path.stem)
                if token
            ]
        ))
        assets.append({
            "id": path.stem,
            "category": category,
            "region": "NG_LAGOS",
            "districts": list(DEFAULT_LAGOS_DISTRICTS),
            "tags": tags,
            "file": path.relative_to(GAME_ROOT).as_posix(),
            "url": "/public/models/" + path.name,
            "sha256": digest,
            "size_bytes": path.stat().st_size,
            "preload": True,
            "source_file": None
        })

    ids = set()
    unique_assets = []
    for asset in assets:
        if asset["id"] in ids:
            raise RuntimeError("Duplicate manifest asset id: " + asset["id"])
        ids.add(asset["id"])
        unique_assets.append(asset)
    manifest = {
        "schema_version": 1,
        "project": "ONE_WORLD",
        "updated_utc": utc_now(),
        "assets": unique_assets
    }
    write_json_atomic(WORLD_MANIFEST, manifest)
    write_json_atomic(PUBLIC_MANIFEST, manifest)
    return len(unique_assets)


def process_source(source_kind, root, source, state, offline=False):
    record = source_record(source_kind, root, source)
    destination = record.pop("output_path")
    relative_source = str(source.resolve())
    stats = source.stat()
    signature = {
        "size": stats.st_size,
        "mtime_ns": stats.st_mtime_ns
    }
    old_record = state["processed"].get(relative_source, {})
    if old_record.get("size") == signature["size"] and \
            old_record.get("mtime_ns") == signature["mtime_ns"] and \
            destination.is_file():
        return False

    print("Processing", source, "as", record["category"], record["region"])
    run_blender_export(source, destination, offline)
    digest = file_hash(destination)
    record["sha256"] = digest
    record["size_bytes"] = destination.stat().st_size
    record["file"] = destination.relative_to(FACTORY_ROOT).as_posix()
    record["mtime_ns"] = signature["mtime_ns"]
    record["source_size"] = signature["size"]
    state["processed"][relative_source] = record
    save_state(state)
    total = publish_manifest(state)
    print("Synced", record["id"], "SHA-256", digest, "manifest assets", total)
    return True


def run_once(offline=False):
    state = state_data()
    files = discover_sources()
    processed_count = 0
    for source_kind, root, source in files:
        if process_source(source_kind, root, source, state, offline):
            processed_count += 1
    total = publish_manifest(state)
    print(
        "Asset sync complete:",
        processed_count,
        "source file(s) processed;",
        total,
        "manifest asset(s)."
    )


def run_watch(ignore_initial=False, offline=False):
    state = state_data()
    signatures = {}
    stable_since = {}
    initial_signatures = {}
    if ignore_initial:
        initial_signatures = {
            str(source.resolve()): (source.stat().st_size, source.stat().st_mtime_ns)
            for _, _, source in discover_sources()
        }
    watch_mode = "new or changed" if ignore_initial else "all"
    print("Watching", watch_mode, "GLB assets in", RAW_ASSETS, "and", V2_ASSETS)
    print("Stop with Ctrl+C.")
    while True:
        now = time.time()
        for source_kind, root, source in discover_sources():
            key = str(source.resolve())
            stat = source.stat()
            signature = (stat.st_size, stat.st_mtime_ns)
            if initial_signatures.get(key) == signature:
                continue
            initial_signatures.pop(key, None)
            processed = state["processed"].get(key, {})
            if (
                processed.get("size") == stat.st_size
                and processed.get("mtime_ns") == stat.st_mtime_ns
                and (FACTORY_ROOT / processed.get("file", "")).is_file()
            ):
                signatures.pop(key, None)
                stable_since.pop(key, None)
                continue
            if signatures.get(key) != signature:
                signatures[key] = signature
                stable_since[key] = now
                continue
            if now - stable_since.get(key, now) < STABLE_SECONDS:
                continue
            try:
                process_source(source_kind, root, source, state, offline)
            except Exception as error:
                print("Asset sync failed:", source, str(error), file=sys.stderr)
                stable_since[key] = now
        time.sleep(POLL_SECONDS)


def blender_worker_arguments():
    if "--" not in sys.argv:
        return None
    arguments = sys.argv[sys.argv.index("--") + 1:]
    if arguments and arguments[0] == "--worker":
        return arguments[1:]
    return None


def main():
    parser = argparse.ArgumentParser(
        description="Normalize and publish the ONE WORLD GLB asset library."
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--watch", action="store_true", help="Watch and process all current and future inputs.")
    mode.add_argument("--watch-new", action="store_true", help="Ignore unchanged inputs present at startup.")
    mode.add_argument("--once", action="store_true", help="Process current inputs and publish.")
    mode.add_argument("--publish-only", action="store_true", help="Publish existing OUTPUT assets without processing inputs.")
    parser.add_argument("--offline", action="store_true", help="Use only local Blender processing and procedural PBR fallbacks.")
    parser.add_argument("--build-source", metavar="SCRIPT", help="Run one Blender source script and write its visual GLB.")
    parser.add_argument("--output", metavar="GLB", help="Output path for --build-source.")
    parser.add_argument("--collision-output", metavar="GLB", help="Optional collision GLB path for --build-source.")
    parser.add_argument("--validate", metavar="GLB", help="Validate one GLB against the default prop budgets.")
    parser.add_argument("--integrate", metavar="METADATA", help="Validate, normalize, and merge one asset without rebuilding the manifest.")
    parser.add_argument("--dry-run", action="store_true", help="Validate integration input without publishing files or editing manifests.")
    args = parser.parse_args()
    if args.offline:
        print("Offline mode enabled; no network requests will be made.")
    if args.build_source:
        if not args.output:
            parser.error("--build-source requires --output.")
        collision = Path(args.collision_output) if args.collision_output else None
        run_blender_source(Path(args.build_source), Path(args.output), collision)
        print("Built", args.output)
        return
    if args.validate:
        stats, problems = validate_glb(args.validate)
        print(json.dumps(stats, indent=2))
        if problems:
            print("Validation failed:\n- " + "\n- ".join(problems), file=sys.stderr)
            sys.exit(1)
        print("Validation passed.")
        return
    if args.integrate:
        integrate_asset(args.integrate, dry_run=args.dry_run)
        return
    if args.watch:
        run_watch(offline=args.offline)
    elif args.watch_new:
        run_watch(ignore_initial=True, offline=args.offline)
    elif args.publish_only:
        total = publish_manifest(state_data())
        print("Published", total, "existing output asset(s) without processing source folders.")
    else:
        run_once(args.offline)


if __name__ == "__main__":
    worker_arguments = blender_worker_arguments()
    if worker_arguments is not None:
        worker_main(worker_arguments)
    else:
        main()
