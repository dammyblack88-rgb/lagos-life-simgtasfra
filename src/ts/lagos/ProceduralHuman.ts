import * as THREE from 'three';

export interface CharacterModel
{
	scene: THREE.Object3D;
	animations: THREE.AnimationClip[];
}

const requiredAnimationNames: string[] = [
	'idle',
	'walk',
	'start_forward',
	'start_back_left',
	'start_back_right',
	'start_left',
	'start_right',
	'start_walk',
	'run',
	'sprint',
	'stop',
	'jump_idle',
	'jump_running',
	'falling',
	'drop_idle',
	'drop_running',
	'drop_running_roll',
	'rotate_left',
	'rotate_right',
	'open_door_standing_left',
	'open_door_standing_right',
	'close_door_standing_left',
	'close_door_standing_right',
	'close_door_sitting_left',
	'close_door_sitting_right',
	'stand_up_left',
	'stand_up_right',
	'driving',
	'sitting',
	'sitting_shift_left',
	'sitting_shift_right',
	'punch_left',
	'punch_right',
	'kick_left',
	'kick_right',
	'block',
	'dodge',
	'hit_react'
];

const animationAliases: { [name: string]: string[] } = {
	idle: ['idle', 'standing idle', 'idle breathing', 'stand'],
	walk: ['walk', 'walking', 'walk cycle'],
	run: ['run', 'running', 'jog', 'jogging'],
	sprint: ['sprint', 'sprinting']
};

interface HumanPalette
{
	skin: number;
	shirt: number;
	trousers: number;
	hair: number;
	accessory?: number;
	headwear?: number;
	reflective?: boolean;
	tie?: boolean;
	facialHair?: boolean;
}

const skinTones = [0x75452f, 0x8e573b, 0xa66c49, 0x653d2d, 0xb47a55, 0x9b6244];
const pedestrianShirts = [0x315e67, 0x9a583b, 0x9a8b68, 0x394b72, 0x687341, 0x67485d];
const pedestrianTrousers = [0x343338, 0x3c4650, 0x51483c, 0x292d32];
let fabricTexture: THREE.CanvasTexture | null = null;

function getPalette(archetype: string, variant: number): HumanPalette
{
	const clothing: { [key: string]: number } = {
		Player: 0x315666,
		Hawker: 0xe87528,
		'Street Hawker': 0xe87528,
		Conductor: 0xe0b91a,
		LASTMA: 0x26884f,
		Police: 0x293d70,
		'Corporate Worker': 0x394550,
		'Danfo Passenger': 0x785947
	};
	const palette: HumanPalette = {
		skin: skinTones[Math.abs(variant) % skinTones.length],
		shirt: clothing[archetype] || pedestrianShirts[Math.abs(variant) % pedestrianShirts.length],
		trousers: archetype === 'Corporate Worker' ? 0x222c36 :
			archetype === 'Player' ? 0x354352 :
				pedestrianTrousers[Math.abs(variant) % pedestrianTrousers.length],
		hair: variant % 3 === 1 ? 0x33231e : 0x211c1b,
		facialHair: Math.abs(variant) % 4 === 2
	};

	if (archetype === 'LASTMA' || archetype === 'Conductor')
	{
		palette.accessory = 0xffd75e;
		palette.reflective = true;
	}
	if (archetype === 'Police')
	{
		palette.headwear = 0x263957;
	}
	else if (archetype === 'Street Hawker' || archetype === 'Hawker')
	{
		palette.headwear = 0x8c4c32;
	}
	else if (archetype === 'Conductor')
	{
		palette.headwear = 0x4b3b20;
	}
	if (archetype === 'Corporate Worker')
	{
		palette.tie = true;
	}

	return palette;
}

const sphereGeometry = new THREE.SphereGeometry(1, 16, 12);
const detailSphereGeometry = new THREE.SphereGeometry(1, 12, 10);
const torsoGeometry = new THREE.LatheGeometry([
	new THREE.Vector2(0.115, 0),
	new THREE.Vector2(0.18, 0.035),
	new THREE.Vector2(0.215, 0.14),
	new THREE.Vector2(0.195, 0.34),
	new THREE.Vector2(0.145, 0.49),
	new THREE.Vector2(0.12, 0.53)
], 18);
const faceGeometry = new THREE.LatheGeometry([
	new THREE.Vector2(0.025, -0.18),
	new THREE.Vector2(0.075, -0.16),
	new THREE.Vector2(0.112, -0.11),
	new THREE.Vector2(0.133, -0.035),
	new THREE.Vector2(0.14, 0.045),
	new THREE.Vector2(0.132, 0.115),
	new THREE.Vector2(0.098, 0.16),
	new THREE.Vector2(0.045, 0.18)
], 18);

function getFabricTexture(): THREE.CanvasTexture
{
	if (fabricTexture !== null)
	{
		return fabricTexture;
	}

	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 128;
	const context = canvas.getContext('2d');
	if (context === null)
	{
		throw new Error('Unable to create the procedural clothing texture.');
	}
	context.fillStyle = '#ecebe5';
	context.fillRect(0, 0, canvas.width, canvas.height);
	for (let index = 0; index < 64; index += 1)
	{
		const offset = (index * 37) % canvas.height;
		context.strokeStyle = index % 2 === 0 ? 'rgba(72, 65, 53, 0.09)' : 'rgba(255, 255, 255, 0.22)';
		context.lineWidth = 1;
		context.beginPath();
		context.moveTo(0, offset);
		context.lineTo(canvas.width, offset + (index % 3) - 1);
		context.stroke();
	}

	fabricTexture = new THREE.CanvasTexture(canvas);
	fabricTexture.wrapS = THREE.RepeatWrapping;
	fabricTexture.wrapT = THREE.RepeatWrapping;
	fabricTexture.repeat.set(3, 3);
	fabricTexture.anisotropy = 1;
	return fabricTexture;
}

function createClothMaterial(color: number): THREE.MeshStandardMaterial
{
	const texture = getFabricTexture();
	return new THREE.MeshStandardMaterial({
		color,
		roughness: 0.9,
		roughnessMap: texture,
		bumpMap: texture,
		bumpScale: 0.008
	});
}

function addSphere(
	parent: THREE.Object3D,
	name: string,
	material: THREE.Material,
	position: THREE.Vector3,
	scale: THREE.Vector3,
	detail: boolean = false
): THREE.Mesh
{
	const mesh = new THREE.Mesh(detail ? detailSphereGeometry : sphereGeometry, material);
	mesh.name = name;
	mesh.position.copy(position);
	mesh.scale.copy(scale);
	mesh.castShadow = false;
	mesh.receiveShadow = false;
	parent.add(mesh);
	return mesh;
}

function addLimb(
	parent: THREE.Object3D,
	name: string,
	material: THREE.Material,
	position: THREE.Vector3,
	scale: THREE.Vector3
): THREE.Mesh
{
	return addSphere(parent, name, material, position, scale);
}

export function createProceduralHuman(archetype: string, variant: number = 0): THREE.Group
{
	const palette = getPalette(archetype, variant);
	const root = new THREE.Group();
	root.name = 'LagosHuman_' + archetype.replace(/\s+/g, '_');

	const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.88 });
	const shirt = createClothMaterial(palette.shirt);
	const trousers = createClothMaterial(palette.trousers);
	const hair = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.94 });
	const shoes = new THREE.MeshStandardMaterial({ color: 0x252326, roughness: 0.82 });
	const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xd8c9b8, roughness: 0.72 });
	const eyeDark = new THREE.MeshStandardMaterial({ color: 0x211714, roughness: 0.62 });
	const mouth = new THREE.MeshStandardMaterial({ color: 0x53352d, roughness: 0.9 });
	const accent = new THREE.MeshStandardMaterial({
		color: palette.accessory || 0xc3bca9,
		roughness: 0.64,
		metalness: 0.04
	});

	const torso = new THREE.Group();
	torso.name = 'Human_Torso';
	torso.position.y = 0.88;
	root.add(torso);
	const torsoMesh = new THREE.Mesh(torsoGeometry, shirt);
	torsoMesh.name = 'Human_Shirt';
	torsoMesh.castShadow = false;
	torso.add(torsoMesh);

	const collarMaterial = new THREE.MeshStandardMaterial({
		color: new THREE.Color(palette.shirt).multiplyScalar(0.72),
		roughnessMap: getFabricTexture(),
		bumpMap: getFabricTexture(),
		bumpScale: 0.008,
		roughness: 0.88
	});
	const collar = new THREE.Mesh(
		new THREE.TorusGeometry(0.091, 0.012, 5, 12),
		archetype === 'Corporate Worker' ? accent : collarMaterial
	);
	collar.name = 'Human_Collar';
	collar.rotation.x = Math.PI / 2;
	collar.position.set(0, 0.48, 0);
	torso.add(collar);
	if (archetype !== 'Corporate Worker')
	{
		[-1, 1].forEach((side) =>
		{
			const collarPoint = new THREE.Shape();
			collarPoint.moveTo(0, 0);
			collarPoint.lineTo(side * 0.045, -0.012);
			collarPoint.lineTo(side * 0.029, -0.064);
			collarPoint.closePath();
			const collarTip = new THREE.Mesh(new THREE.ShapeGeometry(collarPoint), collarMaterial);
			collarTip.name = 'Human_CollarTip_' + side;
			collarTip.position.set(side * 0.036, 0.475, 0.15);
			torso.add(collarTip);
		});
		const placket = new THREE.Mesh(
			new THREE.BoxGeometry(0.034, 0.15, 0.008),
			collarMaterial
		);
		placket.name = 'Human_ShirtPlacket';
		placket.position.set(0, 0.32, 0.201);
		torso.add(placket);
		const pocket = new THREE.Mesh(
			new THREE.BoxGeometry(0.078, 0.082, 0.008),
			collarMaterial
		);
		pocket.name = 'Human_ShirtPocket';
		pocket.position.set(0.105, 0.25, 0.181);
		torso.add(pocket);
	}

	const pelvis = new THREE.Group();
	pelvis.name = 'Human_Pelvis';
	pelvis.position.y = 0.74;
	root.add(pelvis);
	addSphere(
		pelvis,
		'Human_Hips',
		trousers,
		new THREE.Vector3(0, 0.015, 0),
		new THREE.Vector3(0.205, 0.17, 0.135)
	);
	if (archetype === 'Player' || archetype === 'Corporate Worker')
	{
		const belt = new THREE.Mesh(
			new THREE.BoxGeometry(0.35, 0.035, 0.25),
			shoes
		);
		belt.name = 'Human_Belt';
		belt.position.set(0, 0.105, 0);
		pelvis.add(belt);
		const buckle = new THREE.Mesh(
			new THREE.BoxGeometry(0.035, 0.025, 0.01),
			accent
		);
		buckle.name = 'Human_BeltBuckle';
		buckle.position.set(0, 0.105, 0.131);
		pelvis.add(buckle);
	}

	const neck = new THREE.Mesh(
		new THREE.CylinderGeometry(0.055, 0.07, 0.16, 10, 1),
		skin
	);
	neck.name = 'Human_Neck';
	neck.position.y = 1.43;
	root.add(neck);

	const head = new THREE.Group();
	head.name = 'Human_Head';
	head.position.set(0, 1.57, 0);
	root.add(head);
	const face = new THREE.Mesh(faceGeometry, skin);
	face.name = 'Human_Face';
	head.add(face);
	addSphere(
		head,
		'Human_Nose',
		skin,
		new THREE.Vector3(0, -0.006, 0.132),
		new THREE.Vector3(0.021, 0.029, 0.029),
		true
	);
	addSphere(
		head,
		'Human_Mouth',
		mouth,
		new THREE.Vector3(0, -0.064, 0.121),
		new THREE.Vector3(0.035, 0.006, 0.006),
		true
	);
	for (let side = -1; side <= 1; side += 2)
	{
		addSphere(
			head,
			'Human_Ear_' + side,
			skin,
			new THREE.Vector3(side * 0.139, -0.01, 0),
			new THREE.Vector3(0.024, 0.043, 0.032),
			true
		);
		addSphere(
			head,
			'Human_Eye_' + side,
			eyeWhite,
			new THREE.Vector3(side * 0.048, 0.018, 0.12),
			new THREE.Vector3(0.017, 0.009, 0.007),
			true
		);
		addSphere(
			head,
			'Human_Iris_' + side,
			eyeDark,
			new THREE.Vector3(side * 0.048, 0.018, 0.126),
			new THREE.Vector3(0.007, 0.007, 0.004),
			true
		);
		addSphere(
			head,
			'Human_Brow_' + side,
			hair,
			new THREE.Vector3(side * 0.048, 0.04, 0.122),
			new THREE.Vector3(0.021, 0.005, 0.005),
			true
		);
	}

	const hairCap = addSphere(
		head,
		'Human_Hair',
		hair,
		new THREE.Vector3(0, 0.12, -0.005),
		new THREE.Vector3(0.143, variant % 3 === 0 ? 0.067 : 0.052, 0.132)
	);
	if (variant % 3 === 2)
	{
		hairCap.scale.set(0.135, 0.045, 0.12);
		hairCap.position.y = 0.132;
	}
	if (palette.facialHair)
	{
		addSphere(
			head,
			'Human_FacialHair',
			hair,
			new THREE.Vector3(0, -0.092, 0.035),
			new THREE.Vector3(0.092, 0.032, 0.085),
			true
		);
	}
	if (palette.headwear !== undefined)
	{
		const headwearMaterial = new THREE.MeshStandardMaterial({
			color: palette.headwear,
			roughness: 0.82
		});
		const cap = new THREE.Mesh(
			new THREE.CylinderGeometry(0.102, 0.122, 0.055, 12, 1),
			headwearMaterial
		);
		cap.name = 'Human_Headwear';
		cap.position.set(0, 0.157, -0.005);
		head.add(cap);
		addSphere(
			head,
			'Human_HeadwearTop',
			headwearMaterial,
			new THREE.Vector3(0, 0.183, -0.005),
			new THREE.Vector3(0.105, 0.028, 0.11),
			true
		);
	}

	for (let side = -1; side <= 1; side += 2)
	{
		const shoulder = new THREE.Group();
		shoulder.name = 'Human_Shoulder_' + side;
		shoulder.position.set(side * 0.205, 1.27, 0);
		root.add(shoulder);
		addSphere(
			shoulder,
			'Human_ShoulderCap_' + side,
			shirt,
			new THREE.Vector3(0, -0.015, 0),
			new THREE.Vector3(0.074, 0.084, 0.076)
		);

		const upperArm = new THREE.Group();
		upperArm.name = 'Human_UpperArm_' + side;
		shoulder.add(upperArm);
		addLimb(
			upperArm,
			'Human_UpperArmMesh_' + side,
			shirt,
			new THREE.Vector3(0, -0.145, 0),
			new THREE.Vector3(0.066, 0.16, 0.067)
		);

		const elbow = new THREE.Group();
		elbow.name = 'Human_Elbow_' + side;
		elbow.position.y = -0.285;
		upperArm.add(elbow);
		addSphere(
			elbow,
			'Human_ElbowJoint_' + side,
			skin,
			new THREE.Vector3(0, 0, 0),
			new THREE.Vector3(0.053, 0.057, 0.052),
			true
		);
		addLimb(
			elbow,
			'Human_Forearm_' + side,
			skin,
			new THREE.Vector3(0, -0.115, 0.005),
			new THREE.Vector3(0.048, 0.137, 0.052)
		);
		const hand = new THREE.Group();
		hand.name = 'Human_Hand_' + side;
		hand.position.set(0, -0.245, 0.012);
		elbow.add(hand);
		addSphere(
			hand,
			'Human_Palm_' + side,
			skin,
			new THREE.Vector3(0, -0.018, 0.01),
			new THREE.Vector3(0.04, 0.056, 0.03),
			true
		);

		const thigh = new THREE.Group();
		thigh.name = 'Human_Thigh_' + side;
		thigh.position.set(side * 0.11, 0.72, 0);
		root.add(thigh);
		addLimb(
			thigh,
			'Human_ThighMesh_' + side,
			trousers,
			new THREE.Vector3(0, -0.16, 0),
			new THREE.Vector3(0.104, 0.195, 0.105)
		);

		const knee = new THREE.Group();
		knee.name = 'Human_Knee_' + side;
		knee.position.y = -0.32;
		thigh.add(knee);
		addSphere(
			knee,
			'Human_Kneecap_' + side,
			trousers,
			new THREE.Vector3(0, 0, 0.005),
			new THREE.Vector3(0.082, 0.078, 0.085),
			true
		);
		addLimb(
			knee,
			'Human_Calf_' + side,
			trousers,
			new THREE.Vector3(0, -0.16, 0),
			new THREE.Vector3(0.073, 0.17, 0.078)
		);

		const foot = new THREE.Group();
		foot.name = 'Human_Foot_' + side;
		foot.position.y = -0.325;
		knee.add(foot);
		const shoe = new THREE.Mesh(sphereGeometry, shoes);
		shoe.name = 'Human_Shoe_' + side;
		shoe.position.set(0, -0.02, 0.042);
		shoe.scale.set(0.055, 0.04, 0.095);
		shoe.castShadow = false;
		foot.add(shoe);
		const sole = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.018, 0.16), shoes);
		sole.name = 'Human_ShoeSole_' + side;
		sole.position.set(0, -0.043, 0.042);
		foot.add(sole);
	}

	if (palette.reflective)
	{
		const band = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.035, 0.012), accent);
		band.name = 'Human_Reflective_Workwear';
		band.position.set(0, 0.21, 0.195);
		torso.add(band);
	}
	if (palette.tie)
	{
		const tie = new THREE.Mesh(
			new THREE.BoxGeometry(0.045, 0.23, 0.018),
			new THREE.MeshStandardMaterial({ color: 0x7d3434, roughness: 0.78 })
		);
		tie.name = 'Human_Tie';
		tie.position.set(0, 0.29, 0.198);
		torso.add(tie);
		for (let index = 0; index < 3; index += 1)
		{
			addSphere(
				torso,
				'Human_ShirtButton_' + index,
				accent,
				new THREE.Vector3(0, 0.34 - index * 0.075, 0.201),
				new THREE.Vector3(0.008, 0.008, 0.004),
				true
			);
		}
	}

	return root;
}

export function createLocomotionClips(): THREE.AnimationClip[]
{
	return requiredAnimationNames.map((name) =>
	{
		if (name === 'idle')
		{
			return new THREE.AnimationClip(name, 3, [
				new THREE.NumberKeyframeTrack(
					'Human_Torso.scale[y]',
					[0, 1.5, 3],
					[1, 1.012, 1]
				)
			]);
		}
		if (name === 'walk') return createGaitClip(name, 0.82, 0.42);
		if (name === 'run') return createGaitClip(name, 0.56, 0.62);
		if (name === 'sprint') return createGaitClip(name, 0.42, 0.78);
		if (name.indexOf('punch_') === 0 || name.indexOf('kick_') === 0 ||
			name === 'block' || name === 'dodge' || name === 'hit_react')
		{
			return createCombatClip(name);
		}
		return new THREE.AnimationClip(name, 0.5, []);
	});
}

export function withRequiredCharacterAnimations(
	animations: THREE.AnimationClip[]
): THREE.AnimationClip[]
{
	const result = animations.slice();
	requiredAnimationNames.forEach((name) =>
	{
		const matchingClip = findCharacterAnimation(result, name);
		if (matchingClip === undefined)
		{
			const source = getCharacterAnimationFallback(result, name);
			result.push(source === undefined ?
				new THREE.AnimationClip(name, 0.5, []) :
				new THREE.AnimationClip(name, source.duration, source.tracks));
		}
		else if (matchingClip.name !== name)
		{
			result.push(new THREE.AnimationClip(
				name,
				matchingClip.duration,
				matchingClip.tracks
			));
		}
	});
	return result;
}

function findCharacterAnimation(
	animations: THREE.AnimationClip[],
	name: string
): THREE.AnimationClip | undefined
{
	const aliases = animationAliases[name] || [name.replace(/_/g, ' ')];
	return animations.filter((clip) =>
	{
		const normalizedName = normalizeAnimationName(clip.name);
		const nameParts = clip.name.split(/[|/:\\]+/).map(normalizeAnimationName);
		return aliases.some((alias) =>
		{
			const normalizedAlias = normalizeAnimationName(alias);
			return normalizedName === normalizedAlias ||
				normalizedName.endsWith(' ' + normalizedAlias) ||
				nameParts.indexOf(normalizedAlias) !== -1;
		});
	})[0];
}

function getCharacterAnimationFallback(
	animations: THREE.AnimationClip[],
	name: string
): THREE.AnimationClip | undefined
{
	if (name === 'sprint')
	{
		return findCharacterAnimation(animations, 'run') ||
			findCharacterAnimation(animations, 'walk') ||
			findCharacterAnimation(animations, 'sprint');
	}
	if (name === 'walk' || name === 'run')
	{
		return findCharacterAnimation(animations, name === 'walk' ? 'walk' : 'run') ||
			findCharacterAnimation(animations, name === 'walk' ? 'run' : 'walk') ||
			findCharacterAnimation(animations, 'sprint');
	}
	if (name === 'start_forward' || name === 'start_walk' ||
		name === 'start_back_left' || name === 'start_back_right' ||
		name === 'start_left' || name === 'start_right' || name === 'stop')
	{
		return findCharacterAnimation(animations, 'walk') ||
			findCharacterAnimation(animations, 'run') ||
			findCharacterAnimation(animations, 'sprint');
	}
	return undefined;
}

function normalizeAnimationName(name: string): string
{
	return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function createGaitClip(name: string, duration: number, stride: number): THREE.AnimationClip
{
	const times: number[] = [];
	const pelvisValues: number[] = [];
	const pelvisYawValues: number[] = [];
	const torsoValues: number[] = [];
	const torsoYawValues: number[] = [];
	const tracks: THREE.KeyframeTrack[] = [];
	const samples = 8;

	for (let sample = 0; sample <= samples; sample += 1)
	{
		const phase = (sample / samples) * Math.PI * 2;
		times.push((sample / samples) * duration);
		pelvisValues.push(0.74 + Math.abs(Math.sin(phase * 2)) * stride * 0.018);
		pelvisYawValues.push(Math.sin(phase) * stride * 0.025);
		torsoValues.push(name === 'walk' ? 0 : -0.025);
		torsoYawValues.push(-Math.sin(phase) * stride * 0.035);
	}

	tracks.push(
		new THREE.NumberKeyframeTrack('Human_Pelvis.position[y]', times, pelvisValues),
		new THREE.NumberKeyframeTrack('Human_Pelvis.rotation[y]', times, pelvisYawValues),
		new THREE.NumberKeyframeTrack('Human_Torso.rotation[x]', times, torsoValues),
		new THREE.NumberKeyframeTrack('Human_Torso.rotation[y]', times, torsoYawValues),
		new THREE.NumberKeyframeTrack(
			'Human_Torso.rotation[z]',
			times,
			times.map((time) => Math.sin((time / duration) * Math.PI * 2) * stride * 0.035)
		),
		new THREE.NumberKeyframeTrack(
			'Human_Head.rotation[y]',
			times,
			times.map((time) => -Math.sin((time / duration) * Math.PI * 2) * stride * 0.025)
		)
	);

	for (const side of [-1, 1])
	{
		const phaseOffset = side === 1 ? 0 : Math.PI;
		const legValues = times.map((time) =>
			Math.sin((time / duration) * Math.PI * 2 + phaseOffset) * stride
		);
		const armValues = legValues.map((angle) => -angle * 0.72);
		const kneeValues = times.map((time) =>
			Math.max(0, Math.sin((time / duration) * Math.PI * 2 + phaseOffset)) *
			(name === 'walk' ? 0.18 : 0.38)
		);
		const elbowFlexValues = times.map((time) =>
			0.08 + Math.max(0, Math.sin((time / duration) * Math.PI * 2 + phaseOffset)) *
				(name === 'walk' ? 0.1 : 0.16)
		);
		const footValues = times.map((time) =>
			-Math.max(0, Math.sin((time / duration) * Math.PI * 2 + phaseOffset)) * 0.22
		);
		const shoulderSwayValues = times.map((time) =>
			Math.sin((time / duration) * Math.PI * 2 + phaseOffset) *
				stride * 0.035 * side
		);
		tracks.push(
			new THREE.NumberKeyframeTrack('Human_Shoulder_' + side + '.rotation[z]', times, shoulderSwayValues),
			new THREE.NumberKeyframeTrack('Human_Thigh_' + side + '.rotation[x]', times, legValues),
			new THREE.NumberKeyframeTrack('Human_Knee_' + side + '.rotation[x]', times, kneeValues),
			new THREE.NumberKeyframeTrack('Human_UpperArm_' + side + '.rotation[x]', times, armValues),
			new THREE.NumberKeyframeTrack('Human_Elbow_' + side + '.rotation[x]', times, elbowFlexValues),
			new THREE.NumberKeyframeTrack('Human_Foot_' + side + '.rotation[x]', times, footValues)
		);
	}

	return new THREE.AnimationClip(name, duration, tracks);
}

function createCombatClip(name: string): THREE.AnimationClip
{
	const duration = name.indexOf('kick_') === 0 ? 0.62 :
		name === 'block' ? 0.8 : name === 'dodge' ? 0.38 : 0.44;
	const tracks: THREE.KeyframeTrack[] = [];

	if (name === 'block')
	{
		for (const side of [-1, 1])
		{
			tracks.push(
				new THREE.NumberKeyframeTrack(
					'Human_UpperArm_' + side + '.rotation[x]',
					[0, duration * 0.25, duration],
					[-0.2, -1.05, -0.2]
				),
				new THREE.NumberKeyframeTrack(
					'Human_Elbow_' + side + '.rotation[x]',
					[0, duration * 0.25, duration],
					[0, -0.85, 0]
				)
			);
		}
		tracks.push(
			new THREE.NumberKeyframeTrack(
				'Human_Torso.rotation[x]',
				[0, duration * 0.25, duration],
				[0, 0.08, 0]
			)
		);
	}
	else if (name === 'dodge')
	{
		tracks.push(
			new THREE.NumberKeyframeTrack(
				'Human_Torso.rotation[z]',
				[0, duration * 0.35, duration],
				[0, 0.32, 0]
			),
			new THREE.NumberKeyframeTrack(
				'Human_Pelvis.position[y]',
				[0, duration * 0.35, duration],
				[0.74, 0.65, 0.74]
			)
		);
	}
	else if (name === 'hit_react')
	{
		for (const side of [-1, 1])
		{
			tracks.push(
				new THREE.NumberKeyframeTrack(
					'Human_UpperArm_' + side + '.rotation[x]',
					[0, duration * 0.3, duration],
					[0, -0.8, 0]
				)
			);
		}
		tracks.push(
			new THREE.NumberKeyframeTrack(
				'Human_Torso.rotation[x]',
				[0, duration * 0.3, duration],
				[0, 0.2, 0]
			)
		);
	}
	else
	{
		const side = name.endsWith('left') ? -1 : 1;
		const isKick = name.indexOf('kick_') === 0;
		const limb = isKick ? 'Human_Thigh_' : 'Human_UpperArm_';
		const joint = isKick ? 'Human_Knee_' : 'Human_Elbow_';
		const swing = isKick ? 0.95 : -1.45;
		tracks.push(
			new THREE.NumberKeyframeTrack(
				limb + side + '.rotation[x]',
				[0, duration * 0.25, duration * 0.58, duration],
				[0, swing * 0.45, swing, 0]
			),
			new THREE.NumberKeyframeTrack(
				joint + side + '.rotation[x]',
				[0, duration * 0.25, duration * 0.58, duration],
				[0, isKick ? -0.28 : -0.25, isKick ? -0.12 : -0.65, 0]
			),
			new THREE.NumberKeyframeTrack(
				'Human_Torso.rotation[y]',
				[0, duration * 0.25, duration * 0.58, duration],
				[0, side * 0.14, side * 0.28, 0]
			)
		);
	}

	return new THREE.AnimationClip(name, duration, tracks);
}
