import * as CANNON from 'cannon';
import * as THREE from 'three';

export interface MarylandSafehouseRoom {
	interiorPosition: THREE.Vector3;
	entrancePosition: THREE.Vector3;
	isNearEntrance: (position: THREE.Vector3) => boolean;
}

export function createMarylandSafehouseRoom(
	scene: THREE.Scene,
	physicsWorld: CANNON.World
): MarylandSafehouseRoom
{
	const center = new THREE.Vector3(54, 0, 54);
	const root = new THREE.Group();
	root.name = 'Maryland_Safehouse_Room';
	root.position.copy(center);

	const wall = new THREE.MeshStandardMaterial({ color: 0xb9a58a, roughness: 0.96 });
	const exposedPlaster = new THREE.MeshStandardMaterial({ color: 0x7d6954, roughness: 1 });
	const plasterFlake = new THREE.MeshStandardMaterial({ color: 0xd5c4a4, roughness: 1 });
	const trim = new THREE.MeshStandardMaterial({ color: 0x66513b, roughness: 0.9 });
	const bars = new THREE.MeshStandardMaterial({ color: 0x252b2b, metalness: 0.7, roughness: 0.48 });
	const louver = new THREE.MeshStandardMaterial({ color: 0x4c584e, roughness: 0.86 });
	const windowGlass = new THREE.MeshStandardMaterial({
		color: 0x72583d,
		emissive: 0x3b210d,
		transparent: true,
		opacity: 0.42,
		roughness: 0.3
	});

	const addBox = (
		name: string,
		size: THREE.Vector3,
		position: THREE.Vector3,
		material: THREE.Material,
		collidable: boolean = true
	): THREE.Mesh =>
	{
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(size.x, size.y, size.z),
			material
		);
		mesh.name = name;
		mesh.position.copy(position);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		root.add(mesh);

		if (collidable)
		{
			const body = new CANNON.Body({ mass: 0 });
			body.addShape(new CANNON.Box(new CANNON.Vec3(
				size.x / 2,
				size.y / 2,
				size.z / 2
			)));
			body.position.set(
				center.x + position.x,
				center.y + position.y,
				center.z + position.z
			);
			physicsWorld.addBody(body);
		}
		return mesh;
	};

	const addWallPatch = (
		name: string,
		points: Array<[number, number]>,
		position: THREE.Vector3,
		material: THREE.Material
	): void =>
	{
		const shape = new THREE.Shape();
		shape.moveTo(points[0][0], points[0][1]);
		points.slice(1).forEach((point) => shape.lineTo(point[0], point[1]));
		shape.closePath();
		const patch = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
		patch.name = name;
		patch.position.copy(position);
		patch.castShadow = false;
		patch.receiveShadow = false;
		root.add(patch);
	};

	addBox(
		'Safehouse_Floor',
		new THREE.Vector3(5.8, 0.18, 5),
		new THREE.Vector3(0, 0.09, 0),
		trim
	);
	addBox(
		'Safehouse_Roof',
		new THREE.Vector3(5.8, 0.2, 5),
		new THREE.Vector3(0, 3.1, 0),
		wall
	);
	addBox(
		'Safehouse_Wall_Left',
		new THREE.Vector3(0.2, 3, 5),
		new THREE.Vector3(-2.7, 1.6, 0),
		wall
	);
	addBox(
		'Safehouse_Wall_Right',
		new THREE.Vector3(0.2, 3, 5),
		new THREE.Vector3(2.7, 1.6, 0),
		wall
	);
	addBox(
		'Safehouse_Back_Left',
		new THREE.Vector3(1.9, 3, 0.2),
		new THREE.Vector3(-1.75, 1.6, -2.4),
		wall
	);
	addBox(
		'Safehouse_Back_Right',
		new THREE.Vector3(1.9, 3, 0.2),
		new THREE.Vector3(1.75, 1.6, -2.4),
		wall
	);
	addBox(
		'Safehouse_Window_Sill',
		new THREE.Vector3(1.6, 0.25, 0.2),
		new THREE.Vector3(0, 1.32, -2.4),
		wall
	);
	addBox(
		'Safehouse_Window_Header',
		new THREE.Vector3(1.6, 0.4, 0.2),
		new THREE.Vector3(0, 2.8, -2.4),
		wall
	);
	addBox(
		'Safehouse_Window_Glass',
		new THREE.Vector3(1.58, 1.08, 0.04),
		new THREE.Vector3(0, 2.02, -2.32),
		windowGlass,
		false
	);

	[-1.7, 1.7].forEach((x) =>
	{
		addBox(
			'Safehouse_Entry_Pier_' + x,
			new THREE.Vector3(2, 3, 0.2),
			new THREE.Vector3(x, 1.6, 2.4),
			wall
		);
	});
	addBox(
		'Safehouse_Entry_Header',
		new THREE.Vector3(1.4, 0.5, 0.2),
		new THREE.Vector3(0, 2.85, 2.4),
		wall
	);
	addBox(
		'Safehouse_Entry_Frame',
		new THREE.Vector3(1.55, 0.08, 0.12),
		new THREE.Vector3(0, 2.55, 2.52),
		trim,
		false
	);

	for (let index = 0; index < 6; index++)
	{
		addBox(
			'Safehouse_Louver_' + index,
			new THREE.Vector3(1.48, 0.065, 0.08),
			new THREE.Vector3(0, 1.58 + index * 0.17, -2.27),
			louver,
			false
		);
	}
	[-0.52, 0, 0.52].forEach((x) =>
	{
		addBox(
			'Safehouse_Burglar_Bar_' + x,
			new THREE.Vector3(0.055, 1.12, 0.07),
			new THREE.Vector3(x, 2.02, -2.18),
			bars,
			false
		);
	});

	addWallPatch(
		'Safehouse_Peeling_Plaster_A',
		[[-0.45, 0], [0.2, 0.08], [0.48, 0.32], [0.18, 0.58], [-0.28, 0.5], [-0.52, 0.22]],
		new THREE.Vector3(-1.9, 0.72, 2.502),
		exposedPlaster
	);
	addWallPatch(
		'Safehouse_Peeling_Plaster_A_Flake',
		[[-0.22, 0.1], [0.12, 0.12], [0.29, 0.32], [0.02, 0.45], [-0.24, 0.34]],
		new THREE.Vector3(-1.9, 0.72, 2.505),
		plasterFlake
	);
	addWallPatch(
		'Safehouse_Peeling_Plaster_B',
		[[-0.38, 0], [0.3, 0.04], [0.45, 0.24], [0.1, 0.42], [-0.34, 0.31]],
		new THREE.Vector3(1.95, 1.55, 2.502),
		exposedPlaster
	);

	const ceilingLamp = new THREE.Mesh(
		new THREE.SphereGeometry(0.12, 10, 8),
		new THREE.MeshStandardMaterial({
			color: 0xffc477,
			emissive: 0xff9f43,
			emissiveIntensity: 1.2
		})
	);
	ceilingLamp.name = 'Safehouse_Warm_Ceiling_Lamp';
	ceilingLamp.position.set(0, 2.86, 0.15);
	ceilingLamp.castShadow = false;
	ceilingLamp.receiveShadow = false;
	root.add(ceilingLamp);
	const warmLight = new THREE.PointLight(0xffb86b, 1.25, 8);
	warmLight.name = 'Safehouse_Warm_Interior_Light';
	warmLight.position.set(0, 2.65, 0.15);
	warmLight.castShadow = false;
	root.add(warmLight);

	scene.add(root);

	const entrancePosition = center.clone().add(new THREE.Vector3(0, 0, 3.35));
	return {
		interiorPosition: center.clone().add(new THREE.Vector3(0, 1, 0)),
		entrancePosition,
		isNearEntrance: (position: THREE.Vector3): boolean =>
		{
			const dx = position.x - entrancePosition.x;
			const dz = position.z - entrancePosition.z;
			return dx * dx + dz * dz <= 2.5 * 2.5;
		}
	};
}
