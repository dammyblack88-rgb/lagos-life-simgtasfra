import argparse
import os
import sys

import bpy


def parse_arguments():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Render a bounded Blender smoke preview.")
    parser.add_argument("--output", required=True)
    parser.add_argument("--device", choices=("cpu", "gpu"), default="cpu")
    parser.add_argument("--samples", type=int, default=1)
    parser.add_argument("--resolution", type=int, default=256)
    return parser.parse_args(arguments)


def configure_gpu(scene):
    cycles_addon = bpy.context.preferences.addons.get("cycles")
    if cycles_addon is None:
        raise RuntimeError("This Blender build does not provide the Cycles add-on.")

    preferences = cycles_addon.preferences
    preferences.get_devices()
    devices = [device for device in preferences.devices if device.type != "CPU"]
    if not devices:
        raise RuntimeError(
            "No Cycles GPU device was detected. Configure a supported GPU backend "
            "on the runner or disable ENABLE_GPU_RENDER."
        )

    for device in devices:
        device.use = True
    scene.cycles.device = "GPU"


def main():
    arguments = parse_arguments()
    if arguments.samples < 1 or arguments.samples > 128:
        raise ValueError("--samples must be between 1 and 128.")
    if arguments.resolution < 32 or arguments.resolution > 1024:
        raise ValueError("--resolution must be between 32 and 1024.")

    scene = bpy.context.scene
    if scene is None or scene.camera is None:
        raise RuntimeError("The .blend file needs an active scene camera to render.")

    scene.render.engine = "CYCLES"
    scene.cycles.samples = arguments.samples
    scene.render.resolution_x = arguments.resolution
    scene.render.resolution_y = arguments.resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.abspath(arguments.output)

    if arguments.device == "gpu":
        configure_gpu(scene)
    else:
        scene.cycles.device = "CPU"

    output_directory = os.path.dirname(scene.render.filepath)
    if output_directory:
        os.makedirs(output_directory, exist_ok=True)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
