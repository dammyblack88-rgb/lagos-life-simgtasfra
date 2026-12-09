"""Original low-poly Lagos suya grill cart for the ONE WORLD asset factory.

Run headless:
    blender --background --python tools/asset_factory/SOURCES/lagos_suya_cart.py -- \
        --output tools/asset_factory/SOURCES/output/lagos_suya_cart.glb \
        --collision-output tools/asset_factory/SOURCES/output/lagos_suya_cart_collision.glb

Geometry is authored in metres with the cart resting on z=0 so the shared
factory normalizer can place its base at ground level. The export uses glTF's
default Y-up conversion, matching the runtime Three.js scene.
"""

import math
import sys
from pathlib import Path

import bpy


def parse_arguments():
    if "--" in sys.argv:
        arguments = sys.argv[sys.argv.index("--") + 1:]
    else:
        arguments = []
    output = None
    collision_output = None
    index = 0
    while index < len(arguments):
        token = arguments[index]
        if token == "--output" and index + 1 < len(arguments):
            output = Path(arguments[index + 1])
            index += 2
        elif token == "--collision-output" and index + 1 < len(arguments):
            collision_output = Path(arguments[index + 1])
            index += 2
        else:
            raise SystemExit("Unknown or incomplete argument: " + token)
    if output is None:
        raise SystemExit("--output is required")
    return output, collision_output


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def make_material(name, color, roughness=0.8, metallic=0.0,
                  emission=None, emission_strength=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    node = material.node_tree.nodes.get("Principled BSDF")
    if node is None:
        raise RuntimeError("Principled BSDF node is unavailable.")
    node.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Metallic"].default_value = metallic
    if emission is not None:
        if "Emission Color" in node.inputs:
            node.inputs["Emission Color"].default_value = (
                emission[0], emission[1], emission[2], 1.0
            )
        elif "Emission" in node.inputs:
            node.inputs["Emission"].default_value = (
                emission[0], emission[1], emission[2], 1.0
            )
        if "Emission Strength" in node.inputs:
            node.inputs["Emission Strength"].default_value = emission_strength
    material.diffuse_color = (color[0], color[1], color[2], 1.0)
    return material


def assign_material(obj, material):
    obj.data.materials.append(material)


def add_box(name, size, location, material, rotation=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    assign_material(obj, material)
    return obj


def add_cylinder(name, radius, depth, location, material,
                 rotation=(0.0, 0.0, 0.0), vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    assign_material(obj, material)
    return obj


def build_visual():
    rust = make_material("Suya_Cart_Rust", (0.40, 0.13, 0.06), roughness=0.78)
    metal = make_material("Suya_Cart_Metal", (0.07, 0.075, 0.08),
                          roughness=0.45, metallic=0.65)
    canopy = make_material("Suya_Canopy_Yellow", (0.80, 0.56, 0.08),
                           roughness=0.85)
    wood = make_material("Suya_Wood", (0.28, 0.18, 0.10), roughness=0.9)
    charcoal = make_material("Suya_Charcoal", (0.08, 0.045, 0.03),
                             roughness=1.0, emission=(0.85, 0.22, 0.04),
                             emission_strength=1.4)
    enamel = make_material("Suya_Enamel_Plate", (0.82, 0.82, 0.78),
                           roughness=0.35, metallic=0.05)

    parts = []
    wheel_rotation = (0.0, math.pi / 2.0, 0.0)
    for side in (-1, 1):
        parts.append(add_cylinder(
            "Wheel", 0.34, 0.12, (side * 0.62, 0.0, 0.34),
            metal, rotation=wheel_rotation,
        ))
        parts.append(add_cylinder(
            "WheelHub", 0.12, 0.14, (side * 0.62, 0.0, 0.34),
            rust, rotation=wheel_rotation,
        ))
    parts.append(add_cylinder(
        "Axle", 0.04, 1.30, (0.0, 0.0, 0.34), metal,
        rotation=wheel_rotation, vertices=8,
    ))

    parts.append(add_box("CartBody", (1.25, 0.72, 0.50),
                         (0.0, 0.0, 0.72), rust))
    parts.append(add_box("CartRim", (1.31, 0.78, 0.05),
                         (0.0, 0.0, 0.98), metal))
    parts.append(add_box("LowerShelf", (1.16, 0.64, 0.05),
                         (0.0, 0.0, 0.50), wood))

    parts.append(add_box("GrillTray", (0.86, 0.52, 0.10),
                         (0.0, 0.0, 1.05), metal))
    parts.append(add_box("CharcoalBed", (0.78, 0.44, 0.05),
                         (0.0, 0.0, 1.11), charcoal))
    for index in range(6):
        offset_y = -0.18 + index * 0.072
        parts.append(add_box(
            "Skewer", (0.66, 0.018, 0.018),
            (0.0, offset_y, 1.15), wood,
        ))

    for side_x in (-1, 1):
        for side_y in (-1, 1):
            parts.append(add_cylinder(
                "CanopyPole", 0.025, 1.75,
                (side_x * 0.62, side_y * 0.40, 1.84), metal,
                vertices=8,
            ))

    parts.append(add_box("CanopyTarp", (1.62, 1.12, 0.07),
                         (0.0, 0.0, 2.74), canopy,
                         rotation=(math.radians(2.0), 0.0, 0.0)))
    parts.append(add_box("ValanceFront", (1.62, 0.04, 0.20),
                         (0.0, 0.55, 2.62), canopy))
    parts.append(add_box("ValanceBack", (1.62, 0.04, 0.20),
                         (0.0, -0.55, 2.62), canopy))
    parts.append(add_box("AccentStripe", (1.27, 0.02, 0.12),
                         (0.0, -0.372, 0.82), canopy))
    parts.append(add_box("SignBoard", (0.70, 0.04, 0.28),
                         (0.0, -0.38, 2.38), rust))

    for side_x in (-1, 1):
        parts.append(add_cylinder(
            "Handle", 0.028, 0.62, (side_x * 0.50, -0.46, 0.86),
            metal, rotation=(math.pi / 2.0, 0.0, 0.0), vertices=8,
        ))
    for index in range(3):
        parts.append(add_cylinder(
            "Plate", 0.13, 0.025,
            (0.48, 0.22, 1.02 + index * 0.03), enamel,
        ))
    return parts


def join_parts(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return joined


def build_collision():
    material = make_material("Suya_Cart_Collision", (0.05, 0.45, 0.12),
                             roughness=1.0)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.60))
    collision = bpy.context.active_object
    collision.name = "UCX_Lagos_Suya_Cart"
    collision.scale = (1.50, 1.10, 1.20)
    assign_material(collision, material)
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return collision


def export_selected(obj, destination):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    destination.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(destination),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
    )
    if not destination.is_file() or destination.stat().st_size == 0:
        raise RuntimeError("Blender did not write " + str(destination))


def main():
    output, collision_output = parse_arguments()
    reset_scene()
    visual = join_parts(build_visual(), "Lagos_Suya_Cart")
    export_selected(visual, output)
    print("Wrote visual asset:", output)
    if collision_output is not None:
        collision = build_collision()
        export_selected(collision, collision_output)
        print("Wrote collision asset:", collision_output)


if __name__ == "__main__":
    main()
