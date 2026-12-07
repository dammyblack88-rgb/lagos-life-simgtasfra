import * as THREE from 'three';

export type NigerianPlateClass = 'private' | 'commercial';

interface PlatePrefix
{
	state: string;
	prefixes: string[];
}

const platePrefixes: PlatePrefix[] = [
	{ state: 'LAGOS', prefixes: ['KJA', 'EPE', 'LAG'] },
	{ state: 'ABUJA', prefixes: ['ABJ'] },
	{ state: 'RIVERS', prefixes: ['PHC'] },
	{ state: 'KANO', prefixes: ['KAN'] },
	{ state: 'OYO', prefixes: ['OYO'] },
	{ state: 'ENUGU', prefixes: ['ENU'] }
];

let registrationSequence: number = 0;

function getRegistration(stateHeader: string): string
{
	const sequence = registrationSequence++;
	const state = stateHeader.trim().toUpperCase();
	const match = platePrefixes.filter((entry) => entry.state === state)[0];
	const prefixes = match === undefined ? ['LAG'] : match.prefixes;
	const prefix = prefixes[sequence % prefixes.length];
	const digits = ('000' + ((sequence * 73 + 732) % 1000)).slice(-3);
	const firstLetter = String.fromCharCode(65 + (sequence * 7) % 26);
	const secondLetter = String.fromCharCode(65 + (sequence * 11 + 23) % 26);
	return prefix + '-' + digits + firstLetter + secondLetter;
}

export function attachNigerianLicensePlates(
	vehicle: THREE.Object3D,
	scene: THREE.Object3D,
	plateClass: NigerianPlateClass
): THREE.Material[]
{
	const bounds = new THREE.Box3().setFromObject(vehicle);
	const width = bounds.max.x - bounds.min.x;
	const length = bounds.max.z - bounds.min.z;
	if (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0)
	{
		throw new Error('Cannot place Nigerian license plates on a vehicle without valid bounds.');
	}

	const plateWidth = Math.min(0.82, Math.max(0.48, width * 0.52));
	const plateHeight = plateWidth * 0.31;
	const centerX = (bounds.min.x + bounds.max.x) * 0.5;
	const plateY = Math.max(bounds.min.y + (bounds.max.y - bounds.min.y) * 0.32, 0.3);
	const frontZ = bounds.max.z + 0.02;
	const rearZ = bounds.min.z - 0.02;
	const stateHeader = typeof scene.userData.plateState === 'string' ?
		scene.userData.plateState : 'LAGOS';
	const code = typeof scene.userData.plateNumber === 'string' ?
		scene.userData.plateNumber : getRegistration(stateHeader);
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = 192;

	const context = canvas.getContext('2d');
	if (context === null)
	{
		throw new Error('Unable to create the Nigerian vehicle plate texture.');
	}
	context.fillStyle = '#f6f5eb';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.strokeStyle = '#202321';
	context.lineWidth = 9;
	context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
	context.fillStyle = '#157a45';
	context.fillRect(14, 14, canvas.width - 28, 42);
	context.fillStyle = '#ffffff';
	context.font = 'bold 27px Arial';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillText(stateHeader.toUpperCase(), canvas.width / 2, 35);
	context.fillStyle = plateClass === 'commercial' ? '#b9252e' : '#204f9d';
	context.font = 'bold 66px Arial';
	context.fillText(code, canvas.width / 2, 111);
	context.fillStyle = '#303834';
	context.font = 'bold 17px Arial';
	context.fillText('FEDERAL REPUBLIC OF NIGERIA', canvas.width / 2, 167);

	const texture = new THREE.CanvasTexture(canvas);
	texture.encoding = THREE.sRGBEncoding;
	texture.minFilter = THREE.LinearFilter;
	texture.magFilter = THREE.LinearFilter;
	texture.generateMipmaps = false;
	const frameMaterial = new THREE.MeshStandardMaterial({
		color: 0x171918,
		metalness: 0.28,
		roughness: 0.48
	});
	const plateMaterial = new THREE.MeshStandardMaterial({
		map: texture,
		metalness: 0.16,
		roughness: 0.62,
		side: THREE.DoubleSide
	});
	const frameGeometry = new THREE.BoxGeometry(
		plateWidth + 0.035,
		plateHeight + 0.035,
		0.035
	);
	const faceGeometry = new THREE.PlaneGeometry(plateWidth, plateHeight);
	const mount = (z: number, rear: boolean): void =>
	{
		const group = new THREE.Group();
		group.position.set(centerX, plateY, z);
		if (rear)
		{
			group.rotation.y = Math.PI;
		}
		group.add(new THREE.Mesh(frameGeometry, frameMaterial));
		const face = new THREE.Mesh(faceGeometry, plateMaterial);
		face.position.z = 0.019;
		group.add(face);
		vehicle.add(group);
	};

	mount(frontZ, false);
	mount(rearZ, true);
	return [frameMaterial, plateMaterial];
}
