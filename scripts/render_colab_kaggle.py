#!/usr/bin/env python3
"""Import, optionally bake/render, and export a Lagos asset using Blender."""

import argparse
import os
import shutil
import subprocess
import sys

try:
    import bpy
except ImportError:
    bpy = None


def parse_arguments(arguments):
    parser = argparse.ArgumentParser(
        description="Process a Blender, GLB, glTF, or FBX asset and export a GLB."
    )
    parser.add_argument("--input", required=True, help="Source asset path.")
    parser.add_argument("--output", required=True, help="Output GLB path.")
    parser.add_argument(
        "--device", choices=("auto", "gpu", "cpu"), default="auto"
    )
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--texture-size", type=int, default=1024)
    parser.add_argument("--bake-diffuse", action="store_true")
    parser.add_argument("--render-output", help="Optional PNG preview output.")
    return parser.parse_args(arguments)


def blender_arguments():
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1 :]
    return sys.argv[1:]


def launch_blender(arguments):
    blender = os.environ.get("BLENDER_BIN") or shutil.which("blender")
    if not blender:
        raise RuntimeError(
            "Blender was not found. Install it in the notebook or set BLENDER_BIN."
        )
    command = [
        blender,
        "--background",
        "--python",
        os.path.abspath(__file__),
        "--",
    ] + arguments
    return subprocess.call(command)


def import_source(filepath):
    extension = os.path.splitext(filepath)[1].lower()
    if extension == ".blend":
        bpy.ops.wm.open_mainfile(filepath=filepath)
    elif extension in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=filepath)
    elif extension == ".fbx":
        bpy.ops.import_scene.fbx(filepath=filepath)
    else:
        raise ValueError("Supported inputs are .blend, .glb, .gltf, and .fbx.")


def configure_cycles(scene, requested_device, samples):
    cycles_addon = bpy.context.preferences.addons.get("cycles")
    if cycles_addon is None:
        raise RuntimeError("This Blender installation does not include Cycles.")

    preferences = cycles_addon.preferences
    preferences.get_devices()
    gpu_devices = [device for device in preferences.devices if device.type != "CPU"]

    if requested_device == "gpu" and not gpu_devices:
        raise RuntimeError(
            "No supported Cycles GPU was detected. Select a GPU notebook with "
            "working Blender CUDA/OptiX support, or use --device cpu."
        )

    use_gpu = bool(gpu_devices) and requested_device != "cpu"
    for device in preferences.devices:
        device.use = use_gpu and device.type != "CPU"

    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU" if use_gpu else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    print("Cycles device:", "GPU" if use_gpu else "CPU")


def bake_diffuse(scene, texture_size, output_directory):
    mesh_objects = [
        obj
        for obj in scene.objects
        if obj.type == "MESH" and obj.data.uv_layers.active is not None
    ]
    if not mesh_objects:
        raise RuntimeError(
            "Diffuse baking needs at least one mesh with an active UV map."
        )

    scene.render.bake.margin = 8
    scene.render.bake.use_pass_color = True
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False

    for obj in mesh_objects:
        image = bpy.data.images.new(
            name="Baked_" + obj.name,
            width=texture_size,
            height=texture_size,
            alpha=False,
        )
        material_slots = list(obj.data.materials)
        if not material_slots:
            material = bpy.data.materials.new(name="Baked_" + obj.name)
            obj.data.materials.append(material)
            material_slots = [material]

        for material in material_slots:
            if material is None:
                continue
            material.use_nodes = True
            nodes = material.node_tree.nodes
            for node in nodes:
                node.select = False
            image_node = nodes.new("ShaderNodeTexImage")
            image_node.image = image
            image_node.select = True
            nodes.active = image_node

        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})

        image_path = os.path.join(output_directory, image.name + ".png")
        image.filepath_raw = image_path
        image.file_format = "PNG"
        image.save()
        image.pack()
        print("Baked:", image_path)


def downscale_textures(max_size):
    for image in bpy.data.images:
        if image.source not in ("FILE", "GENERATED") or not image.has_data:
            continue
        width, height = image.size
        longest_side = max(width, height)
        if longest_side <= max_size or longest_side <= 0:
            continue
        scale = max_size / float(longest_side)
        image.scale(max(1, int(width * scale)), max(1, int(height * scale)))
        if image.packed_file is None:
            image.pack()
        print("Resized texture:", image.name, "to", tuple(image.size))


def process_with_blender(arguments):
    options = parse_arguments(arguments)
    source = os.path.abspath(options.input)
    output = os.path.abspath(options.output)
    if not os.path.isfile(source):
        raise FileNotFoundError("Input asset does not exist: " + source)
    if os.path.normcase(source) == os.path.normcase(output):
        raise ValueError("Output must not overwrite the source asset.")
    if not 1 <= options.samples <= 512:
        raise ValueError("--samples must be between 1 and 512.")
    if not 64 <= options.texture_size <= 4096:
        raise ValueError("--texture-size must be between 64 and 4096.")

    output_directory = os.path.dirname(output)
    os.makedirs(output_directory, exist_ok=True)
    import_source(source)
    scene = bpy.context.scene
    if scene is None:
        raise RuntimeError("The input did not provide an active Blender scene.")

    if options.bake_diffuse or options.render_output:
        configure_cycles(scene, options.device, options.samples)
    if options.bake_diffuse:
        bake_directory = os.path.join(output_directory, "baked_textures")
        os.makedirs(bake_directory, exist_ok=True)
        bake_diffuse(scene, options.texture_size, bake_directory)

    downscale_textures(options.texture_size)

    if options.render_output:
        if scene.camera is None:
            raise RuntimeError("--render-output requires an active scene camera.")
        scene.render.resolution_percentage = 50
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = os.path.abspath(options.render_output)
        render_directory = os.path.dirname(scene.render.filepath)
        if render_directory:
            os.makedirs(render_directory, exist_ok=True)
        bpy.ops.render.render(write_still=True)

    bpy.ops.export_scene.gltf(
        filepath=output,
        export_format="GLB",
        export_apply=True,
        export_image_format="AUTO",
        export_animations=True,
        export_skins=True,
    )
    print("Exported:", output, os.path.getsize(output), "bytes")


def main():
    arguments = blender_arguments()
    if bpy is None:
        parse_arguments(arguments)
        return launch_blender(arguments)
    process_with_blender(arguments)
    return 0


if __name__ == "__main__":
    sys.exit(main())
