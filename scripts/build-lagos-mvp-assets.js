const fs = require('fs');
const path = require('path');

const outputRoot = path.join(__dirname, '..', 'public', 'models');
const COMPONENT = {
	FLOAT: 5126,
	UNSIGNED_BYTE: 5121
};

function align4(value)
{
	return (value + 3) & ~3;
}

function normalize(vector)
{
	const length = Math.sqrt(vector[0] * vector[0] +
		vector[1] * vector[1] + vector[2] * vector[2]);
	return length === 0 ? [0, 1, 0] :
		[vector[0] / length, vector[1] / length, vector[2] / length];
}

function createBuilder(name, materialDefinitions, rigged)
{
	const materials = materialDefinitions.map((definition) => ({
		name: definition.name,
		pbrMetallicRoughness: {
			baseColorFactor: definition.color,
			metallicFactor: definition.metallic || 0,
			roughnessFactor: definition.roughness === undefined ? 0.82 : definition.roughness
		},
		alphaMode: definition.alphaMode || 'OPAQUE',
		doubleSided: definition.doubleSided === true
	}));
	const parts = [];

	function addPart(partName, material, positions, normals, extras, joints)
	{
		parts.push({
			name: partName,
			material,
			positions,
			normals,
			extras: extras || {},
			joints,
			nodePosition: rigged ? [0, 0, 0] : (extras && extras.position) || [0, 0, 0]
		});
	}

	function addBox(partName, center, size, material, extras, joint)
	{
		const positions = [];
		const normals = [];
		const faces = [
			{ n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
			{ n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
			{ n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
			{ n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
			{ n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
			{ n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] }
		];
		const triangles = [0, 1, 2, 0, 2, 3];
		faces.forEach((face) =>
		{
			triangles.forEach((index) =>
			{
				const vertex = face.v[index];
				positions.push(
					(rigged ? center[0] : 0) + vertex[0] * size[0] / 2,
					(rigged ? center[1] : 0) + vertex[1] * size[1] / 2,
					(rigged ? center[2] : 0) + vertex[2] * size[2] / 2
				);
				normals.push(face.n[0], face.n[1], face.n[2]);
			});
		});
		const partExtras = Object.assign({}, extras || {});
		if (!rigged)
		{
			partExtras.position = center;
		}
		addPart(partName, material, positions, normals, partExtras, joint);
	}

	function addEllipsoid(partName, center, radii, material, joint, segments)
	{
		const positions = [];
		const normals = [];
		const rows = 8;
		const columns = segments || 12;
		const points = [];
		for (let row = 0; row <= rows; row += 1)
		{
			const phi = Math.PI * row / rows;
			points[row] = [];
			for (let column = 0; column <= columns; column += 1)
			{
				const theta = Math.PI * 2 * column / columns;
				points[row][column] = [
					Math.sin(phi) * Math.cos(theta),
					Math.cos(phi),
					Math.sin(phi) * Math.sin(theta)
				];
			}
		}
		for (let row = 0; row < rows; row += 1)
		{
			for (let column = 0; column < columns; column += 1)
			{
				const a = points[row][column];
				const b = points[row + 1][column];
				const c = points[row + 1][column + 1];
				const d = points[row][column + 1];
				[[a, b, d], [b, c, d]].forEach((triangle) =>
				{
					triangle.forEach((point) =>
					{
						positions.push(
							(rigged ? center[0] : 0) + point[0] * radii[0],
							(rigged ? center[1] : 0) + point[1] * radii[1],
							(rigged ? center[2] : 0) + point[2] * radii[2]
						);
						normals.push(normalize([
							point[0] / radii[0],
							point[1] / radii[1],
							point[2] / radii[2]
						]));
					});
				});
			}
		}
		addPart(partName, material, positions, normals,
			rigged ? {} : { position: center }, joint);
	}

	function addCylinder(partName, center, radius, length, material, axis, extras)
	{
		const positions = [];
		const normals = [];
		const segments = 16;
		const alongX = axis === 'x';
		for (let index = 0; index < segments; index += 1)
		{
			const first = index * Math.PI * 2 / segments;
			const second = (index + 1) * Math.PI * 2 / segments;
			const ringPoint = (angle, sign) => alongX ?
				[sign * length / 2, Math.cos(angle) * radius, Math.sin(angle) * radius] :
				[Math.cos(angle) * radius, sign * length / 2, Math.sin(angle) * radius];
			const p0 = ringPoint(first, -1);
			const p1 = ringPoint(second, -1);
			const p2 = ringPoint(second, 1);
			const p3 = ringPoint(first, 1);
			[[p0, p1, p2], [p0, p2, p3]].forEach((triangle) =>
			{
				triangle.forEach((point) =>
				{
					positions.push(
						(rigged ? center[0] : 0) + point[0],
						(rigged ? center[1] : 0) + point[1],
						(rigged ? center[2] : 0) + point[2]
					);
					normals.push(alongX ?
						0 : normalize([point[0], 0, point[2]])[0],
						alongX ? normalize([0, point[1], point[2]])[1] : 0,
						alongX ? normalize([0, point[1], point[2]])[2] :
							normalize([point[0], 0, point[2]])[2]);
				});
			});
			const centerA = alongX ? [-length / 2, 0, 0] : [0, -length / 2, 0];
			const centerB = alongX ? [length / 2, 0, 0] : [0, length / 2, 0];
			const capNormalA = alongX ? [-1, 0, 0] : [0, -1, 0];
			const capNormalB = alongX ? [1, 0, 0] : [0, 1, 0];
			[[centerA, p1, p0, capNormalA], [centerB, p3, p2, capNormalB]]
				.forEach((face) =>
				{
					for (let pointIndex = 0; pointIndex < 3; pointIndex += 1)
					{
						const point = face[pointIndex];
						positions.push(
							center[0] + point[0],
							center[1] + point[1],
							center[2] + point[2]
						);
						normals.push(face[3][0], face[3][1], face[3][2]);
					}
				});
		}
		const partExtras = Object.assign({}, extras || {});
		if (!rigged)
		{
			partExtras.position = center;
		}
		addPart(partName, material, positions, normals, partExtras, -1);
	}

	return {
		name,
		materials,
		parts,
		addBox,
		addEllipsoid,
		addCylinder
	};
}

function makeDanfo()
{
	const model = createBuilder('Original Lagos Danfo T3', [
		{ name: 'Faded yellow paint', color: [0.82, 0.61, 0.08, 1], roughness: 0.91 },
		{ name: 'Black rubber and trim', color: [0.045, 0.05, 0.048, 1], roughness: 0.96 },
		{ name: 'Smoky glass', color: [0.1, 0.2, 0.22, 0.56], roughness: 0.3, metallic: 0.08, alphaMode: 'BLEND' },
		{ name: 'Weathered steel', color: [0.31, 0.3, 0.26, 1], roughness: 0.82, metallic: 0.55 },
		{ name: 'Interior wood', color: [0.28, 0.15, 0.07, 1], roughness: 0.93 },
		{ name: 'Headlamp glass', color: [0.91, 0.78, 0.44, 1], roughness: 0.28, metallic: 0.15 },
		{ name: 'Rust patches', color: [0.25, 0.105, 0.045, 1], roughness: 0.98 }
	]);
	const box = model.addBox;
	box('Danfo_Lower_Body', [0, 0.78, 0], [1.78, 0.52, 4.05], 0);
	box('Danfo_Roof', [0, 1.91, -0.02], [1.68, 0.16, 3.93], 0);
	box('Danfo_Front_Cowl', [0, 1.09, 1.84], [1.66, 0.37, 0.29], 0);
	box('Danfo_Rear_Panel', [0, 1.29, -1.92], [1.66, 0.91, 0.12], 0);
	box('Danfo_Left_Sill', [-0.86, 0.51, 0], [0.07, 0.17, 3.72], 6);
	box('Danfo_Right_Sill', [0.86, 0.51, 0], [0.07, 0.17, 3.72], 6);
	box('Danfo_Left_Front_Panel', [-0.81, 1.4, 1.24], [0.12, 0.9, 1.08], 0);
	box('Danfo_Left_Rear_Panel', [-0.81, 1.4, -1.25], [0.12, 0.9, 1.13], 0);
	box('Danfo_Right_Side_Panel', [0.81, 1.4, -0.02], [0.12, 0.9, 3.55], 0);
	box('Danfo_Left_Front_Window', [-0.8, 1.57, 0.54], [0.035, 0.49, 0.61], 2);
	box('Danfo_Left_Rear_Window', [-0.8, 1.57, -0.52], [0.035, 0.49, 0.61], 2);
	box('Danfo_Right_Window_Front', [0.8, 1.57, 0.85], [0.035, 0.49, 0.66], 2);
	box('Danfo_Right_Window_Rear', [0.8, 1.57, -0.86], [0.035, 0.49, 0.66], 2);
	box('Danfo_Windshield', [0, 1.53, 1.78], [1.4, 0.54, 0.035], 2);
	box('Danfo_Rear_Window', [0, 1.64, -1.86], [1.36, 0.39, 0.035], 2);
	box('Danfo_Dashboard', [0, 1.12, 1.43], [1.36, 0.12, 0.46], 1);
	box('Danfo_Bench_Front', [-0.02, 1.02, 0.3], [1.35, 0.16, 0.49], 4);
	box('Danfo_Bench_Rear', [-0.02, 1.02, -1.14], [1.35, 0.16, 0.49], 4);
	box('Danfo_Front_Bumper', [0, 0.65, 2.08], [1.92, 0.16, 0.16], 1);
	box('Danfo_Rear_Bumper', [0, 0.64, -2.08], [1.92, 0.16, 0.16], 1);
	box('Danfo_Roof_Rack', [0, 2.04, -0.35], [1.15, 0.06, 1.26], 3);
	box('Danfo_Front_Plate', [0, 0.9, 2.13], [0.7, 0.19, 0.025], 3);
	box('Danfo_Rear_Plate', [0, 1.03, -2.085], [0.7, 0.19, 0.025], 3);
	for (const side of [-1, 1])
	{
		box('Danfo_Headlamp_' + side, [side * 0.56, 1.05, 2.02], [0.27, 0.19, 0.06], 5);
		box('Danfo_TailLamp_' + side, [side * 0.58, 1.15, -2], [0.19, 0.24, 0.06], 5);
		for (const axle of [-1, 1])
		{
			model.addCylinder(
				'Danfo_Wheel_' + (side < 0 ? 'Left' : 'Right') +
					(axle > 0 ? '_Front' : '_Rear'),
				[side * 0.91, 0.39, axle * 1.32],
				0.37,
				0.24,
				1,
				'x',
				{ data: 'wheel', steering: axle > 0 ? 'true' : 'false', drive: axle > 0 ? 'fwd' : 'rwd' }
			);
			model.addCylinder(
				'Danfo_Steel_Hub_' + side + '_' + axle,
				[side * 1.045, 0.39, axle * 1.32],
				0.17,
				0.025,
				3,
				'x'
			);
		}
	}
	return {
		model,
		extras: {
			plateState: 'LAGOS',
			plateNumber: 'EPE 732XY',
			provenance: 'Original procedural geometry; no external model assets'
		}
	};
}

function makeKeke()
{
	const model = createBuilder('Original Lagos Keke NAPEP', [
		{ name: 'Faded yellow enamel', color: [0.85, 0.64, 0.08, 1], roughness: 0.9 },
		{ name: 'Frame and rubber', color: [0.035, 0.045, 0.045, 1], roughness: 0.95 },
		{ name: 'Smoky clear panels', color: [0.13, 0.24, 0.26, 0.46], roughness: 0.28, alphaMode: 'BLEND' },
		{ name: 'Seat vinyl', color: [0.19, 0.1, 0.065, 1], roughness: 0.88 },
		{ name: 'Metal frame', color: [0.34, 0.34, 0.31, 1], roughness: 0.6, metallic: 0.52 },
		{ name: 'Lamp glass', color: [0.92, 0.79, 0.44, 1], roughness: 0.3 }
	]);
	const box = model.addBox;
	box('Keke_Lower_Body', [0, 0.59, -0.08], [1.48, 0.48, 1.78], 0);
	box('Keke_Front_Nose', [0, 0.87, 0.81], [1.35, 0.63, 0.25], 0);
	box('Keke_Canopy_Roof', [0, 1.91, -0.04], [1.55, 0.12, 1.62], 0);
	box('Keke_Windshield', [0, 1.42, 0.77], [1.24, 0.56, 0.035], 2);
	box('Keke_Left_Side_Clear_Panel', [-0.72, 1.4, -0.05], [0.03, 0.47, 1.1], 2);
	box('Keke_Right_Side_Clear_Panel', [0.72, 1.4, -0.05], [0.03, 0.47, 1.1], 2);
	box('Keke_Driver_Seat', [-0.28, 0.91, 0.31], [0.44, 0.18, 0.47], 3);
	box('Keke_Passenger_Bench', [0.2, 0.91, -0.48], [1.02, 0.18, 0.43], 3);
	box('Keke_Front_Plate', [0, 0.63, 0.96], [0.42, 0.14, 0.025], 4);
	for (const side of [-1, 1])
	{
		model.addCylinder('Keke_Canopy_Support_' + side,
			[side * 0.68, 1.42, -0.13], 0.035, 1.02, 4, 'y');
		model.addCylinder('Keke_Headlamp_' + side,
			[side * 0.47, 0.89, 0.95], 0.09, 0.07, 5, 'x');
		model.addCylinder('Keke_Rear_Wheel_' + side,
			[side * 0.7, 0.34, -0.56], 0.31, 0.18, 1, 'x',
			{ data: 'wheel', steering: 'false', drive: 'rwd' });
	}
	model.addCylinder('Keke_Front_Wheel',
		[0, 0.34, 0.96], 0.31, 0.2, 1, 'x',
		{ data: 'wheel', steering: 'true', drive: 'fwd' });
	model.addCylinder('Keke_Front_Hub', [0.12, 0.34, 0.96], 0.13, 0.025, 4, 'x');
	return {
		model,
		extras: {
			plateState: 'LAGOS',
			plateNumber: 'EPE 732XY',
			provenance: 'Original procedural geometry; no external model assets'
		}
	};
}

function makeCharacter(role)
{
	const palettes = {
		player: { shirt: 0, pants: 1, skin: 2, hair: 3, shoes: 4, accent: 5 },
		conductor: { shirt: 5, pants: 1, skin: 2, hair: 3, shoes: 4, accent: 0 },
		ankara: { shirt: 6, pants: 7, skin: 2, hair: 3, shoes: 4, accent: 5 },
		hawker: { shirt: 8, pants: 1, skin: 2, hair: 3, shoes: 4, accent: 0 }
	};
	const model = createBuilder('Original Nigerian ' + role + ' character', [
		{ name: 'Teal cotton shirt', color: [0.035, 0.39, 0.37, 1], roughness: 0.96 },
		{ name: 'Deep indigo denim', color: [0.055, 0.11, 0.22, 1], roughness: 0.95 },
		{ name: 'Warm brown skin', color: [0.31, 0.14, 0.075, 1], roughness: 0.84 },
		{ name: 'Natural dark hair', color: [0.035, 0.027, 0.022, 1], roughness: 0.96 },
		{ name: 'Off-white sneakers', color: [0.82, 0.81, 0.73, 1], roughness: 0.78 },
		{ name: 'Sun-faded yellow cloth', color: [0.76, 0.49, 0.06, 1], roughness: 0.94 },
		{ name: 'Ankara indigo cloth', color: [0.12, 0.12, 0.38, 1], roughness: 0.96 },
		{ name: 'Ankara coral wrap', color: [0.68, 0.18, 0.14, 1], roughness: 0.96 },
		{ name: 'Market green cotton', color: [0.12, 0.29, 0.16, 1], roughness: 0.96 },
		{ name: 'Eye whites', color: [0.82, 0.75, 0.63, 1], roughness: 0.65 },
		{ name: 'Dark eyes', color: [0.025, 0.018, 0.013, 1], roughness: 0.45 }
	], true);
	const colors = palettes[role];
	const box = model.addBox;
	const ellipsoid = model.addEllipsoid;
	const root = 0;
	const pelvis = 1;
	const spine = 2;
	const head = 3;
	const leftArm = 4;
	const rightArm = 5;
	const leftLeg = 6;
	const rightLeg = 7;

	ellipsoid('Pelvis', [0, 0.88, 0], [0.3, 0.22, 0.2], colors.pants, pelvis);
	box('Torso', [0, 1.22, 0], [0.48, 0.58, 0.27], colors.shirt, {}, spine);
	ellipsoid('Neck', [0, 1.53, 0], [0.085, 0.11, 0.09], colors.skin, spine);
	ellipsoid('Head', [0, 1.68, 0], [0.17, 0.22, 0.15], colors.skin, head, 16);
	ellipsoid('Hair_Cap', [0, 1.82, -0.018], [0.175, 0.11, 0.158], colors.hair, head);
	for (const side of [-1, 1])
	{
		ellipsoid('Ear_' + side, [side * 0.17, 1.67, -0.002], [0.035, 0.055, 0.035], colors.skin, head);
		ellipsoid('Eye_White_' + side, [side * 0.064, 1.70, 0.137], [0.026, 0.018, 0.012], 9, head);
		ellipsoid('Eye_' + side, [side * 0.064, 1.70, 0.149], [0.011, 0.012, 0.008], 10, head);
		ellipsoid('Upper_Arm_' + side, [side * 0.31, 1.25, 0], [0.105, 0.22, 0.11],
			colors.shirt, side < 0 ? leftArm : rightArm);
		ellipsoid('Forearm_' + side, [side * 0.36, 0.96, 0.01], [0.075, 0.2, 0.075],
			colors.skin, side < 0 ? leftArm : rightArm);
		ellipsoid('Hand_' + side, [side * 0.36, 0.76, 0.02], [0.065, 0.085, 0.05],
			colors.skin, side < 0 ? leftArm : rightArm);
		const legJoint = side < 0 ? leftLeg : rightLeg;
		box('Trouser_Leg_' + side, [side * 0.105, 0.55, 0], [0.18, 0.57, 0.19],
			colors.pants, {}, legJoint);
		ellipsoid('Shoe_' + side, [side * 0.105, 0.085, 0.055], [0.105, 0.065, 0.17],
			colors.shoes, legJoint);
	}
	ellipsoid('Nose', [0, 1.66, 0.153], [0.033, 0.047, 0.035], colors.skin, head);
	box('Mouth', [0, 1.60, 0.143], [0.055, 0.012, 0.012], 3, {}, head);
	if (role === 'ankara')
	{
		box('Ankara_Upper_Wrap', [0, 1.28, 0.14], [0.39, 0.27, 0.012], colors.accent);
		box('Ankara_Skirt', [0, 0.74, 0], [0.48, 0.35, 0.3], colors.shirt);
		box('Ankara_Head_Wrap', [0, 1.82, 0.005], [0.35, 0.12, 0.31], colors.accent, {}, head);
	}
	if (role === 'conductor')
	{
		box('Conductor_Shoulder_Sash', [0, 1.36, 0.145], [0.13, 0.43, 0.018], colors.accent);
		box('Conductor_Shirt_Pocket', [-0.13, 1.31, 0.143], [0.095, 0.1, 0.016], colors.accent);
	}
	if (role === 'hawker')
	{
		box('Hawker_Crossbody_Strap', [0.05, 1.22, 0.15], [0.06, 0.48, 0.02], colors.accent);
		box('Hawker_Waist_Bag', [0.08, 0.91, 0.16], [0.2, 0.15, 0.09], colors.shirt);
	}

	const joints = [
		{ name: 'root', parent: -1, translation: [0, 0, 0] },
		{ name: 'pelvis', parent: root, translation: [0, 0.88, 0] },
		{ name: 'spine', parent: pelvis, translation: [0, 0.25, 0] },
		{ name: 'head', parent: spine, translation: [0, 0.46, 0] },
		{ name: 'upper_arm.L', parent: spine, translation: [-0.25, 0.18, 0] },
		{ name: 'upper_arm.R', parent: spine, translation: [0.25, 0.18, 0] },
		{ name: 'thigh.L', parent: pelvis, translation: [-0.105, -0.04, 0] },
		{ name: 'thigh.R', parent: pelvis, translation: [0.105, -0.04, 0] }
	];
	return {
		model,
		joints,
		extras: {
			archetype: role,
			provenance: 'Original procedural character geometry and skeleton; no external model assets'
		}
	};
}

function makeProp(name)
{
	const model = createBuilder(name, [
		{ name: 'Weathered concrete', color: [0.36, 0.34, 0.3, 1], roughness: 0.98 },
		{ name: 'Dark painted steel', color: [0.065, 0.08, 0.075, 1], roughness: 0.86, metallic: 0.26 },
		{ name: 'Faded safety yellow', color: [0.73, 0.51, 0.08, 1], roughness: 0.94 },
		{ name: 'Terracotta paint', color: [0.49, 0.17, 0.1, 1], roughness: 0.95 },
		{ name: 'Wood', color: [0.29, 0.16, 0.075, 1], roughness: 0.96 },
		{ name: 'Dull aluminum', color: [0.49, 0.5, 0.46, 1], roughness: 0.56, metallic: 0.58 },
		{ name: 'Garri grain', color: [0.72, 0.54, 0.28, 1], roughness: 0.99 },
		{ name: 'Water', color: [0.2, 0.47, 0.52, 0.72], roughness: 0.2, metallic: 0.08, alphaMode: 'BLEND' },
		{ name: 'Original wrapper colors', color: [0.2, 0.34, 0.15, 1], roughness: 0.66, metallic: 0.12 },
		{ name: 'Cloth', color: [0.52, 0.23, 0.08, 1], roughness: 0.97 }
	]);
	return model;
}

function assetDefinitions()
{
	const player = makeCharacter('player');
	const conductor = makeCharacter('conductor');
	const ankara = makeCharacter('ankara');
	const hawker = makeCharacter('hawker');
	const construction = makeProp('Lagos Construction Plot Kit');
	construction.addBox('Plot_Ground_Slab', [0, 0.06, 0], [4, 0.12, 4], 0);
	for (const side of [-1, 1])
	{
		construction.addBox('Boundary_Wall_' + side, [side * 1.9, 0.4, 0],
			[0.18, 0.7, 3.8], 0);
		construction.addBox('Boundary_Wall_Back_' + side, [0, 0.4, side * 1.9],
			[3.8, 0.7, 0.18], side < 0 ? 0 : 3);
	}
	construction.addBox('Plot_Entry_Lintel', [0, 1.18, 1.89], [1.25, 0.13, 0.18], 2);
	construction.addBox('Original_Site_Board', [1.1, 0.82, 1.82], [0.8, 0.92, 0.08], 4);
	construction.addBox('Plot_Board_Stripe', [1.1, 1.03, 1.77], [0.68, 0.12, 0.025], 2);

	const streetProps = makeProp('Lagos Street Props Set');
	streetProps.addBox('Utility_Pole_Wood', [-2.4, 2.3, 0], [0.18, 4.6, 0.18], 4);
	streetProps.addBox('Pole_Crossarm', [-2.4, 4.25, 0], [1.2, 0.12, 0.16], 1);
	for (let index = 0; index < 3; index += 1)
	{
		streetProps.addCylinder('Ceramic_Insulator_' + index,
			[-2.8 + index * 0.4, 4.37, 0], 0.09, 0.16, 5, 'y');
	}
	streetProps.addCylinder('Market_Umbrella_Pole', [0.3, 1.25, 0], 0.035, 2.5, 1, 'y');
	streetProps.addEllipsoid('Market_Umbrella_Canopy', [0.3, 2.5, 0],
		[1.05, 0.25, 1.05], 2, -1, 16);
	streetProps.addBox('Painted_Road_Bollard', [2.4, 0.55, 0], [0.22, 1.1, 0.22], 0);
	streetProps.addBox('Bollard_Safety_Band', [2.4, 0.72, 0], [0.23, 0.18, 0.23], 2);
	streetProps.addBox('Directional_Sign_Post', [3.65, 1.35, 0], [0.09, 2.7, 0.09], 1);
	streetProps.addBox('Original_District_Sign', [3.65, 2.25, 0], [1.2, 0.62, 0.11], 1);
	streetProps.addBox('Sign_Color_Field', [3.65, 2.25, 0.065], [1.08, 0.49, 0.025], 2);

	const garriBasin = makeProp('Garri Basin');
	garriBasin.addCylinder('Aluminum_Basin_Bottom', [0, 0.2, 0], 0.62, 0.16, 5, 'y');
	garriBasin.addCylinder('Aluminum_Basin_Rim', [0, 0.31, 0], 0.67, 0.045, 5, 'y');
	garriBasin.addEllipsoid('Dry_Garri', [0, 0.34, 0], [0.53, 0.12, 0.53], 6);
	garriBasin.addBox('Wooden_Scoop_Handle', [0.55, 0.38, 0.02], [0.58, 0.055, 0.08], 4);

	const soakedGarri = makeProp('Soaked Garri Bowl');
	soakedGarri.addCylinder('Bowl_Base', [0, 0.08, 0], 0.38, 0.12, 4, 'y');
	soakedGarri.addCylinder('Bowl_Outer_Rim', [0, 0.3, 0], 0.48, 0.06, 3, 'y');
	soakedGarri.addEllipsoid('Soaked_Garri', [0, 0.28, 0], [0.4, 0.12, 0.4], 6);
	soakedGarri.addEllipsoid('Water_Surface', [0, 0.34, 0], [0.38, 0.025, 0.38], 7);
	soakedGarri.addEllipsoid('Groundnut_Serving', [0.14, 0.38, -0.08], [0.07, 0.035, 0.06], 2);

	const snack = makeProp('Original Wrapped Street Snack');
	snack.addCylinder('Wrapped_Snack_Packet', [0, 0.08, 0], 0.14, 1.05, 8, 'x');
	snack.addCylinder('Packet_End_Left', [-0.55, 0.08, 0], 0.075, 0.12, 9, 'x');
	snack.addCylinder('Packet_End_Right', [0.55, 0.08, 0], 0.075, 0.12, 9, 'x');
	snack.addBox('Original_Snack_Label', [0, 0.08, 0.139], [0.36, 0.13, 0.012], 2);

	return [
		{ folder: 'vehicles', file: 'danfo_weathered.glb', builder: makeDanfo },
		{ folder: 'vehicles', file: 'keke_napep.glb', builder: makeKeke },
		{ folder: 'props', file: 'construction_plot.glb', builder: () => ({ model: construction }) },
		{ folder: 'props', file: 'lagos_street_props.glb', builder: () => ({ model: streetProps }) },
		{ folder: 'props', file: 'garri_basin.glb', builder: () => ({ model: garriBasin }) },
		{ folder: 'props', file: 'soaked_garri_bowl.glb', builder: () => ({ model: soakedGarri }) },
		{ folder: 'props', file: 'gala_snack.glb', builder: () => ({ model: snack }) },
		{ folder: 'characters', file: 'player_lagos.glb', builder: () => player },
		{ folder: 'characters', file: 'danfo_conductor_01.glb', builder: () => conductor },
		{ folder: 'characters', file: 'npc_ankara_woman.glb', builder: () => ankara },
		{ folder: 'characters', file: 'lagos_hawker.glb', builder: () => hawker }
	];
}

function appendBinary(binaryChunks, byteLength, data, componentType)
{
	const start = align4(byteLength.value);
	if (start > byteLength.value)
	{
		binaryChunks.push(Buffer.alloc(start - byteLength.value));
	}
	const buffer = componentType === COMPONENT.UNSIGNED_BYTE ?
		Buffer.from(data) : Buffer.from(new Float32Array(data).buffer);
	binaryChunks.push(buffer);
	byteLength.value = start + buffer.length;
	return { byteOffset: start, byteLength: buffer.length };
}

function writeGlb(asset, filePath)
{
	const binaryChunks = [];
	const binaryLength = { value: 0 };
	const bufferViews = [];
	const accessors = [];
	const meshes = [];
	const nodes = [];
	const skins = [];
	const animations = [];
	let skinIndex = -1;
	let rigNodes = [];

	function accessor(data, componentType, type, count, target, bounds)
	{
		const view = appendBinary(binaryChunks, binaryLength, data, componentType);
		const viewIndex = bufferViews.length;
		bufferViews.push({
			buffer: 0,
			byteOffset: view.byteOffset,
			byteLength: view.byteLength,
			target
		});
		const item = {
			bufferView: viewIndex,
			componentType,
			count,
			type
		};
		if (bounds !== undefined)
		{
			item.min = bounds.min;
			item.max = bounds.max;
		}
		accessors.push(item);
		return accessors.length - 1;
	}

	const rootNode = {
		name: asset.model.name,
		children: [],
		extras: asset.extras || {
			provenance: 'Original procedural geometry; no external model assets'
		}
	};
	nodes.push(rootNode);
	if (asset.joints !== undefined)
	{
		const jointNodeStart = nodes.length;
		rigNodes = asset.joints.map((joint, index) =>
		{
			const node = { name: joint.name, translation: joint.translation };
			if (joint.parent >= 0)
			{
				const parent = nodes[jointNodeStart + joint.parent];
				parent.children = parent.children || [];
				parent.children.push(jointNodeStart + index);
			}
			else
			{
				rootNode.children.push(jointNodeStart + index);
			}
			nodes.push(node);
			return jointNodeStart + index;
		});
		skinIndex = 0;
		const globalTranslations = asset.joints.map((joint) =>
		{
			let translation = [0, 0, 0];
			let current = joint;
			while (current !== undefined && current.parent >= 0)
			{
				translation = [
					translation[0] + current.translation[0],
					translation[1] + current.translation[1],
					translation[2] + current.translation[2]
				];
				current = asset.joints[current.parent];
			}
			if (current !== undefined)
			{
				translation = [
					translation[0] + current.translation[0],
					translation[1] + current.translation[1],
					translation[2] + current.translation[2]
				];
			}
			return translation;
		});
		const inverseBindMatrices = [];
		globalTranslations.forEach((translation) =>
		{
			inverseBindMatrices.push(
				1, 0, 0, 0,
				0, 1, 0, 0,
				0, 0, 1, 0,
				-translation[0], -translation[1], -translation[2], 1
			);
		});
		const inverseBindAccessor = accessor(
			inverseBindMatrices,
			COMPONENT.FLOAT,
			'MAT4',
			asset.joints.length,
			undefined
		);
		skins.push({
			name: 'Original low-poly character skeleton',
			inverseBindMatrices: inverseBindAccessor,
			skeleton: rigNodes[0],
			joints: rigNodes
		});
	}

	const materialGroups = new Map();
	if (asset.joints !== undefined)
	{
		asset.model.parts.forEach((part) =>
		{
			if (!materialGroups.has(part.material))
			{
				materialGroups.set(part.material, {
					material: part.material,
					positions: [],
					normals: [],
					joints: [],
					weights: []
				});
			}
			const group = materialGroups.get(part.material);
			group.positions.push.apply(group.positions, part.positions);
			group.normals.push.apply(group.normals, part.normals);
			const vertexCount = part.positions.length / 3;
			const joint = Math.max(0, Math.min(asset.joints.length - 1, part.joints || 0));
			for (let index = 0; index < vertexCount; index += 1)
			{
				group.joints.push(joint, 0, 0, 0);
				group.weights.push(1, 0, 0, 0);
			}
		});
	}
	else
	{
		asset.model.parts.forEach((part, index) =>
		{
			materialGroups.set('part_' + index, {
				material: part.material,
				positions: part.positions,
				normals: part.normals,
				joints: [],
				weights: [],
				name: part.name,
				extras: part.extras,
				nodePosition: part.nodePosition
			});
		});
	}

	materialGroups.forEach((group) =>
	{
		const positions = group.positions;
		const minima = [Infinity, Infinity, Infinity];
		const maxima = [-Infinity, -Infinity, -Infinity];
		for (let index = 0; index < positions.length; index += 3)
		{
			for (let axis = 0; axis < 3; axis += 1)
			{
				minima[axis] = Math.min(minima[axis], positions[index + axis]);
				maxima[axis] = Math.max(maxima[axis], positions[index + axis]);
			}
		}
		const attributes = {
			POSITION: accessor(
				group.positions, COMPONENT.FLOAT, 'VEC3', positions.length / 3,
				34962, { min: minima, max: maxima }
			),
			NORMAL: accessor(group.normals, COMPONENT.FLOAT, 'VEC3',
				group.normals.length / 3, 34962)
		};
		if (asset.joints !== undefined)
		{
			attributes.JOINTS_0 = accessor(
				group.joints, COMPONENT.UNSIGNED_BYTE, 'VEC4',
				group.joints.length / 4, 34962
			);
			attributes.WEIGHTS_0 = accessor(
				group.weights, COMPONENT.FLOAT, 'VEC4',
				group.weights.length / 4, 34962
			);
		}
		meshes.push({
			name: asset.model.name + ' ' + asset.model.materials[group.material].name,
			primitives: [{
				attributes,
				material: group.material,
				mode: 4
			}]
		});
		const node = {
			name: group.name || asset.model.name + '_Material_' + group.material,
			mesh: meshes.length - 1
		};
		if (group.nodePosition !== undefined)
		{
			node.translation = group.nodePosition;
		}
		if (group.extras !== undefined && Object.keys(group.extras).length > 0)
		{
			node.extras = Object.assign({}, group.extras);
			delete node.extras.position;
		}
		if (skinIndex >= 0)
		{
			node.skin = skinIndex;
		}
		nodes.push(node);
		rootNode.children.push(nodes.length - 1);
	});

	if (asset.joints !== undefined)
	{
		const jointIndex = {};
		asset.joints.forEach((joint, index) => { jointIndex[joint.name] = index; });
		[
			{ name: 'idle', duration: 2, amplitude: 0.035 },
			{ name: 'walk', duration: 0.82, amplitude: 0.48 },
			{ name: 'run', duration: 0.56, amplitude: 0.68 },
			{ name: 'sprint', duration: 0.42, amplitude: 0.82 }
		].forEach((clip) =>
		{
			const input = accessor([0, clip.duration / 2, clip.duration],
				COMPONENT.FLOAT, 'SCALAR', 3, undefined, { min: [0], max: [clip.duration] });
			const samplers = [];
			const channels = [];
			const addRotationChannel = (boneName, angles) =>
			{
				const values = [];
				angles.forEach((angle) =>
				{
					values.push(Math.sin(angle / 2), 0, 0, Math.cos(angle / 2));
				});
				const output = accessor(values, COMPONENT.FLOAT, 'VEC4', 3);
				samplers.push({ input, output, interpolation: 'LINEAR' });
				channels.push({
					sampler: samplers.length - 1,
					target: { node: rigNodes[jointIndex[boneName]], path: 'rotation' }
				});
			};
			const isIdle = clip.name === 'idle';
			addRotationChannel('thigh.L', isIdle ? [0, 0, 0] :
				[0, clip.amplitude, 0]);
			addRotationChannel('thigh.R', isIdle ? [0, 0, 0] :
				[0, -clip.amplitude, 0]);
			addRotationChannel('upper_arm.L', isIdle ? [0, 0, 0] :
				[0, -clip.amplitude * 0.72, 0]);
			addRotationChannel('upper_arm.R', isIdle ? [0, 0, 0] :
				[0, clip.amplitude * 0.72, 0]);
			animations.push({ name: clip.name, samplers, channels });
		});
	}

	const binary = Buffer.concat(binaryChunks);
	const json = {
		asset: { version: '2.0', generator: 'Lagos MVP procedural asset builder' },
		scene: 0,
		scenes: [{ nodes: [0] }],
		nodes,
		meshes,
		materials: asset.model.materials,
		bufferViews,
		accessors,
		buffers: [{ byteLength: binary.length }]
	};
	if (skins.length > 0)
	{
		json.skins = skins;
	}
	if (animations.length > 0)
	{
		json.animations = animations;
	}

	const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
	const jsonPaddedLength = align4(jsonBytes.length);
	const binaryPaddedLength = align4(binary.length);
	const totalLength = 12 + 8 + jsonPaddedLength + 8 + binaryPaddedLength;
	const header = Buffer.alloc(12);
	header.writeUInt32LE(0x46546c67, 0);
	header.writeUInt32LE(2, 4);
	header.writeUInt32LE(totalLength, 8);
	const jsonHeader = Buffer.alloc(8);
	jsonHeader.writeUInt32LE(jsonPaddedLength, 0);
	jsonHeader.writeUInt32LE(0x4e4f534a, 4);
	const paddedJson = Buffer.alloc(jsonPaddedLength, 0x20);
	jsonBytes.copy(paddedJson);
	const binHeader = Buffer.alloc(8);
	binHeader.writeUInt32LE(binaryPaddedLength, 0);
	binHeader.writeUInt32LE(0x004e4942, 4);
	const paddedBinary = Buffer.alloc(binaryPaddedLength);
	binary.copy(paddedBinary);
	fs.writeFileSync(filePath, Buffer.concat([
		header, jsonHeader, paddedJson, binHeader, paddedBinary
	]));
}

function validateGlb(filePath, character)
{
	const file = fs.readFileSync(filePath);
	if (file.length < 28 || file.readUInt32LE(0) !== 0x46546c67 ||
		file.readUInt32LE(4) !== 2 || file.readUInt32LE(8) !== file.length)
	{
		throw new Error('Generated file is not a valid GLB 2.0 container: ' + filePath);
	}
	const jsonLength = file.readUInt32LE(12);
	if (file.readUInt32LE(16) !== 0x4e4f534a || jsonLength > file.length - 20)
	{
		throw new Error('GLB JSON chunk is missing or truncated: ' + filePath);
	}
	const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
	if (gltf.asset.version !== '2.0' || !gltf.meshes || gltf.meshes.length === 0)
	{
		throw new Error('GLB does not contain a glTF 2.0 mesh scene: ' + filePath);
	}
	const triangles = gltf.meshes.reduce((sum, mesh) =>
		sum + mesh.primitives.reduce((primitiveSum, primitive) =>
		{
			const position = gltf.accessors[primitive.attributes.POSITION];
			return primitiveSum + (primitive.indices === undefined ?
				position.count / 3 : gltf.accessors[primitive.indices].count / 3);
		}, 0), 0);
	if (triangles <= 0 || (character && triangles > 8000))
	{
		throw new Error('GLB triangle count is invalid for this asset: ' + filePath);
	}
	if (character)
	{
		const requiredClips = ['idle', 'walk', 'run', 'sprint'];
		const clipNames = (gltf.animations || []).map((clip) => clip.name);
		if (!gltf.skins || gltf.skins.length === 0 ||
			requiredClips.some((name) => clipNames.indexOf(name) < 0))
		{
			throw new Error('Character GLB must include a skin and locomotion clips: ' + filePath);
		}
		gltf.meshes.forEach((mesh) =>
		{
			mesh.primitives.forEach((primitive) =>
			{
				if (primitive.attributes.JOINTS_0 === undefined ||
					primitive.attributes.WEIGHTS_0 === undefined)
				{
					throw new Error('Skinned character geometry is missing joint weights: ' + filePath);
				}
			});
		});
	}
	else if (/\/vehicles\//.test(filePath))
	{
		const nodes = gltf.nodes || [];
		const wheels = nodes.filter((node) =>
			node.extras && node.extras.data === 'wheel');
		if (wheels.length < 3 || !gltf.nodes[0].extras ||
			gltf.nodes[0].extras.plateNumber !== 'EPE 732XY')
		{
			throw new Error('Vehicle GLB is missing wheel pivots or its Lagos plate metadata: ' + filePath);
		}
	}
}

function isGeneratedOriginal(filePath)
{
	try
	{
		const file = fs.readFileSync(filePath);
		if (file.readUInt32LE(0) !== 0x46546c67 || file.readUInt32LE(4) !== 2)
		{
			return false;
		}
		const jsonLength = file.readUInt32LE(12);
		const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
		const provenance = gltf.nodes && gltf.nodes[0] &&
			gltf.nodes[0].extras && gltf.nodes[0].extras.provenance;
		return typeof provenance === 'string' &&
			provenance.indexOf('Original procedural') === 0;
	}
	catch (error)
	{
		return false;
	}
}

function main()
{
	const definitions = assetDefinitions();
	let created = 0;
	definitions.forEach((definition) =>
	{
		const directory = path.join(outputRoot, definition.folder);
		const filePath = path.join(directory, definition.file);
		const isCharacter = definition.folder === 'characters';
		if (fs.existsSync(filePath) && !isGeneratedOriginal(filePath))
		{
			validateGlb(filePath, isCharacter);
			console.log('Preserving existing asset: ' +
				path.relative(path.join(__dirname, '..'), filePath));
			return;
		}
		fs.mkdirSync(directory, { recursive: true });
		writeGlb(definition.builder(), filePath);
		validateGlb(filePath, isCharacter);
		created += 1;
		console.log('Generated original GLB: ' +
			path.relative(path.join(__dirname, '..'), filePath));
	});
	console.log('Lagos MVP asset build complete: ' + created +
		' new GLB(s); existing files were preserved.');
}

main();
