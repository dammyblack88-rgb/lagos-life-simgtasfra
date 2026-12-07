import * as THREE from 'three';

import { createLocomotionClips, createProceduralHuman } from './ProceduralHuman';
import { DanfoBus } from '../vehicles/DanfoBus';

export type LagosWorkshopAssetKind =
	'player' | 'pedestrian' | 'hawker' | 'conductor' |
	'danfo' | 'street-stall' | 'market-kiosk' | 'bus-stop' | 'water-jerrycan';

export interface LagosWorkshopAsset
{
	scene: THREE.Group;
	animations: THREE.AnimationClip[];
	fileName: string;
	copyPath: string;
}

function box(
	parent: THREE.Object3D,
	name: string,
	size: THREE.Vector3,
	position: THREE.Vector3,
	material: THREE.Material
): THREE.Mesh
{
	const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
	mesh.name = name;
	mesh.position.copy(position);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function cylinder(
	parent: THREE.Object3D,
	name: string,
	radiusTop: number,
	radiusBottom: number,
	height: number,
	position: THREE.Vector3,
	material: THREE.Material
): THREE.Mesh
{
	const mesh = new THREE.Mesh(
		new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 12, 1),
		material
	);
	mesh.name = name;
	mesh.position.copy(position);
	mesh.castShadow = true;
	mesh.receiveShadow = true;
	parent.add(mesh);
	return mesh;
}

function makeSignTexture(lines: string[], background: string, foreground: string): THREE.CanvasTexture
{
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = 192;
	const context = canvas.getContext('2d');
	if (context === null)
	{
		throw new Error('Unable to create a Lagos asset sign texture.');
	}

	context.fillStyle = background;
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.strokeStyle = foreground;
	context.lineWidth = 8;
	context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
	context.fillStyle = foreground;
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.font = 'bold 42px Arial';
	context.fillText(lines[0] || '', canvas.width / 2, 70);
	context.font = 'bold 24px Arial';
	context.fillText(lines[1] || '', canvas.width / 2, 130);

	const texture = new THREE.CanvasTexture(canvas);
	texture.minFilter = THREE.LinearFilter;
	texture.magFilter = THREE.LinearFilter;
	texture.generateMipmaps = false;
	return texture;
}

function createStreetStall(): THREE.Group
{
	const root = new THREE.Group();
	root.name = 'Lagos_Market_Street_Stall';
	const timber = new THREE.MeshStandardMaterial({ color: 0x68472e, roughness: 0.92 });
	const wornTimber = new THREE.MeshStandardMaterial({ color: 0x8b6240, roughness: 0.9 });
	const canopyColors = [0xe8c75e, 0x315e4b, 0xd8d0b4, 0x9b5438];
	const produceColors = [0xb44a32, 0xd59b32, 0x547b3b];

	box(root, 'Stall_Countertop', new THREE.Vector3(1.9, 0.13, 0.82), new THREE.Vector3(0, 0.92, 0), wornTimber);
	box(root, 'Stall_Counter_Front', new THREE.Vector3(1.84, 0.55, 0.09), new THREE.Vector3(0, 0.58, 0.37), timber);
	for (let side = -1; side <= 1; side += 2)
	{
		box(root, 'Stall_Leg_' + side, new THREE.Vector3(0.1, 0.9, 0.1), new THREE.Vector3(side * 0.78, 0.46, 0.26), timber);
		cylinder(root, 'Stall_Canopy_Pole_' + side, 0.035, 0.045, 1.9, new THREE.Vector3(side * 0.82, 1.83, -0.22), timber);
	}

	canopyColors.forEach((color, index) =>
	{
		const material = new THREE.MeshStandardMaterial({ color, roughness: 0.88 });
		box(
			root,
			'Stall_Canopy_Stripe_' + index,
			new THREE.Vector3(0.48, 0.08, 1.36),
			new THREE.Vector3(-0.72 + index * 0.48, 2.02, -0.2),
			material
		);
	});

	produceColors.forEach((color, index) =>
	{
		const material = new THREE.MeshStandardMaterial({ color, roughness: 0.76 });
		const basket = box(
			root,
			'Stall_Produce_Crate_' + index,
			new THREE.Vector3(0.46, 0.23, 0.34),
			new THREE.Vector3(-0.55 + index * 0.55, 1.1, 0.02),
			timber
		);
		basket.userData.produceColor = color;
		for (let fruit = 0; fruit < 3; fruit += 1)
		{
			const item = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), material);
			item.name = 'Stall_Produce_' + index + '_' + fruit;
			item.position.set(-0.68 + index * 0.55 + fruit * 0.12, 1.27, 0.02);
			root.add(item);
		}
	});

	return root;
}

function createMarketKiosk(): THREE.Group
{
	const root = new THREE.Group();
	root.name = 'Lagos_Market_Kiosk';
	const wall = new THREE.MeshStandardMaterial({ color: 0x806347, roughness: 0.92 });
	const dark = new THREE.MeshStandardMaterial({ color: 0x2d2924, roughness: 0.82 });
	const roof = new THREE.MeshStandardMaterial({ color: 0x65736a, roughness: 0.86 });
	const sign = new THREE.MeshBasicMaterial({
		map: makeSignTexture(['POS • AIRTIME • WATER', 'MARYLAND • LAGOS'], '#244a43', '#f3d880'),
		toneMapped: false
	});

	box(root, 'Kiosk_Back', new THREE.Vector3(2.2, 1.65, 0.12), new THREE.Vector3(0, 0.92, -0.67), wall);
	box(root, 'Kiosk_Left', new THREE.Vector3(0.12, 1.65, 1.45), new THREE.Vector3(-1.04, 0.92, 0), wall);
	box(root, 'Kiosk_Right', new THREE.Vector3(0.12, 1.65, 1.45), new THREE.Vector3(1.04, 0.92, 0), wall);
	box(root, 'Kiosk_Counter', new THREE.Vector3(2.08, 0.13, 0.52), new THREE.Vector3(0, 0.88, 0.48), dark);
	box(root, 'Kiosk_Roof', new THREE.Vector3(2.45, 0.14, 1.8), new THREE.Vector3(0, 1.82, 0), roof);
	for (let rib = -4; rib <= 4; rib += 1)
	{
		box(
			root,
			'Kiosk_Roof_Rib_' + rib,
			new THREE.Vector3(0.018, 0.025, 1.74),
			new THREE.Vector3(rib * 0.27, 1.9, 0),
			dark
		);
	}
	const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.46), sign);
	signBoard.name = 'Kiosk_Sign';
	signBoard.position.set(0, 1.48, 0.77);
	root.add(signBoard);
	box(root, 'Kiosk_Crate', new THREE.Vector3(0.42, 0.42, 0.42), new THREE.Vector3(0.62, 0.22, 0.72), wall);

	return root;
}

function createBusStopSign(): THREE.Group
{
	const root = new THREE.Group();
	root.name = 'Lagos_Bus_Stop_Sign';
	const metal = new THREE.MeshStandardMaterial({ color: 0x454947, metalness: 0.35, roughness: 0.58 });
	const signMaterial = new THREE.MeshBasicMaterial({
		map: makeSignTexture(['BUS STOP', 'MARYLAND • OSHODI'], '#17463c', '#f3d880'),
		toneMapped: false
	});

	cylinder(root, 'Bus_Stop_Pole', 0.045, 0.065, 2.55, new THREE.Vector3(0, 1.28, 0), metal);
	const board = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.62), signMaterial);
	board.name = 'Bus_Stop_Board';
	board.position.set(0, 2.18, 0.02);
	root.add(board);
	box(root, 'Bus_Stop_Foot', new THREE.Vector3(0.48, 0.12, 0.48), new THREE.Vector3(0, 0.08, 0), metal);

	return root;
}

function createWaterJerrycan(): THREE.Group
{
	const root = new THREE.Group();
	root.name = 'Lagos_Water_Jerrycan';
	const blue = new THREE.MeshStandardMaterial({ color: 0x2c6382, roughness: 0.62 });
	const capMaterial = new THREE.MeshStandardMaterial({ color: 0xe7d79a, roughness: 0.72 });

	const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.3), blue);
	body.name = 'Jerrycan_Body';
	body.position.y = 0.33;
	body.castShadow = true;
	root.add(body);
	const neck = cylinder(root, 'Jerrycan_Neck', 0.085, 0.105, 0.12, new THREE.Vector3(0.11, 0.7, 0), blue);
	neck.rotation.z = -0.26;
	const cap = cylinder(root, 'Jerrycan_Cap', 0.075, 0.075, 0.035, new THREE.Vector3(0.127, 0.764, 0), capMaterial);
	cap.rotation.z = -0.26;
	box(root, 'Jerrycan_Handle', new THREE.Vector3(0.17, 0.035, 0.09), new THREE.Vector3(-0.05, 0.68, 0), capMaterial);

	return root;
}

export function createLagosWorkshopAsset(
	kind: LagosWorkshopAssetKind,
	variant: number = 0
): LagosWorkshopAsset
{
	if (kind === 'player' || kind === 'pedestrian' || kind === 'hawker' || kind === 'conductor')
	{
		const archetype = kind === 'player' ? 'Player' :
			kind === 'pedestrian' ? 'Lagos Pedestrian' :
				kind === 'hawker' ? 'Street Hawker' : 'Conductor';
		return {
			scene: createProceduralHuman(archetype, variant),
			animations: createLocomotionClips(),
			fileName: kind === 'player' ? 'lagos-player.glb' : 'lagos-' + kind + '.glb',
			copyPath: 'build/assets/characters/'
		};
	}

	if (kind === 'danfo')
	{
		const model = DanfoBus.createModel();
		return {
			scene: model.scene as THREE.Group,
			animations: model.animations,
			fileName: 'danfo.glb',
			copyPath: 'build/assets/'
		};
	}

	const props: { [key: string]: () => THREE.Group } = {
		'street-stall': createStreetStall,
		'market-kiosk': createMarketKiosk,
		'bus-stop': createBusStopSign,
		'water-jerrycan': createWaterJerrycan
	};
	const fileNames: { [key: string]: string } = {
		'street-stall': 'lagos-street-stall.glb',
		'market-kiosk': 'lagos-market-kiosk.glb',
		'bus-stop': 'lagos-bus-stop.glb',
		'water-jerrycan': 'lagos-water-jerrycan.glb'
	};
	const factory = props[kind];
	if (factory === undefined)
	{
		throw new Error('Unsupported Lagos workshop asset: ' + kind);
	}

	return {
		scene: factory(),
		animations: [],
		fileName: fileNames[kind],
		copyPath: 'build/assets/props/'
	};
}
