import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter';
import {
	createLagosWorkshopAsset,
	LagosWorkshopAsset,
	LagosWorkshopAssetKind
} from './lagos/LagosAssetFactory';

function getElement<T extends HTMLElement>(id: string): T
{
	const element = document.getElementById(id);
	if (element === null)
	{
		throw new Error('Asset Workshop is missing required element #' + id + '.');
	}
	return element as T;
}

const canvas = getElement<HTMLCanvasElement>('preview');
const viewer = canvas.parentElement;
if (viewer === null)
{
	throw new Error('Asset Workshop preview canvas has no viewer container.');
}

const assetType = getElement<HTMLSelectElement>('asset-type');
const variantInput = getElement<HTMLInputElement>('variant');
const variantValue = getElement<HTMLElement>('variant-value');
const animationSelect = getElement<HTMLSelectElement>('animation');
const assetName = getElement<HTMLInputElement>('asset-name');
const exportButton = getElement<HTMLButtonElement>('export');
const importInput = getElement<HTMLInputElement>('import-glb');
const promptInput = getElement<HTMLTextAreaElement>('asset-prompt');
const avoidInput = getElement<HTMLTextAreaElement>('asset-avoid');
const copyPromptButton = getElement<HTMLButtonElement>('copy-prompt');
const previewBlockoutButton = getElement<HTMLButtonElement>('preview-blockout');
const status = getElement<HTMLElement>('status');
const destination = getElement<HTMLElement>('destination');
const resetButton = getElement<HTMLButtonElement>('reset-view');
const variantControl = getElement<HTMLElement>('variant-control');
const librarySearch = getElement<HTMLInputElement>('library-search');
const librarySelect = getElement<HTMLSelectElement>('library-assets');
const loadLibraryButton = getElement<HTMLButtonElement>('load-library-asset');
const meshInspector = getElement<HTMLElement>('mesh-inspector');
const assetSummary = getElement<HTMLElement>('asset-summary');
const roughnessInput = getElement<HTMLInputElement>('pbr-roughness');
const roughnessValue = getElement<HTMLElement>('pbr-roughness-value');
const metalnessInput = getElement<HTMLInputElement>('pbr-metalness');
const metalnessValue = getElement<HTMLElement>('pbr-metalness-value');
const applyPbrButton = getElement<HTMLButtonElement>('apply-pbr');
const showBoundsInput = getElement<HTMLInputElement>('show-bounds');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(viewer.clientWidth, viewer.clientHeight, false);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171e1e);

const camera = new THREE.PerspectiveCamera(38, viewer.clientWidth / viewer.clientHeight, 0.05, 100);
camera.position.set(3.2, 2.4, 5.2);

scene.add(new THREE.HemisphereLight(0xffe6c6, 0x343936, 1.2));
const keyLight = new THREE.DirectionalLight(0xffdfb1, 2.0);
keyLight.position.set(-3, 7, 5);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xa6c8d3, 0.65);
fillLight.position.set(4, 3, -4);
scene.add(fillLight);

const ground = new THREE.Mesh(
	new THREE.PlaneGeometry(80, 80),
	new THREE.MeshStandardMaterial({ color: 0x454947, roughness: 0.96 })
);
ground.name = 'Preview_Ground';
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.015;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(16, 16, 0xb18a43, 0x626963);
grid.position.y = 0.002;
scene.add(grid);

const previewPivot = new THREE.Group();
previewPivot.name = 'Preview_Rotation';
scene.add(previewPivot);

let activeAsset: LagosWorkshopAsset;
let animationMixer: THREE.AnimationMixer | null = null;
let isImportedAsset = false;
let activeCatalogEntry: WorkshopCatalogEntry | null = null;
let importedCopyPath: string | null = null;
let catalogEntries: WorkshopCatalogEntry[] = [];
let boundsHelper: THREE.BoxHelper | null = null;
let selectedObjectHelper: THREE.BoxHelper | null = null;
let cameraTargetHeight = 0.9;
let isDragging = false;
let previousPointerX = 0;
const clock = new THREE.Clock();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/public/vendor/draco/');
dracoLoader.setWorkerLimit(1);
dracoLoader.preload();
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

interface WorkshopCatalogEntry
{
	id: string;
	category: string;
	url: string;
	source_file?: string | null;
	tags?: string[];
	size_bytes?: number;
	license?: string;
}

interface AssetPromptPreset
{
	prompt: string;
	avoid: string;
}

const promptPresets: { [key: string]: AssetPromptPreset } = {
	player: {
		prompt: 'Photorealistic full-body adult Nigerian man from Lagos, natural West African facial features and dark-brown skin, short neat low haircut, realistic adult proportions, wearing understated Lagos everyday streetwear: a slightly worn teal polo shirt, charcoal trousers and practical dark sneakers. Neutral symmetrical A-pose, arms held slightly away from the torso, hands visible with separated fingers, feet flat, front three-quarter view. Detailed but game-ready topology, clean UV unwrap, realistic PBR fabric and skin textures, one character only, neutral studio lighting, plain background. No logos or readable text.',
		avoid: 'cartoon, toy, mannequin, exaggerated muscles, giant head, bulky shoulders, fused fingers, extra limbs, props, text, logo, watermark, background'
	},
	pedestrian: {
		prompt: 'Photorealistic full-body everyday Lagos pedestrian, adult Nigerian person with natural dark-brown skin and realistic West African facial features, subtle low haircut, relaxed neutral A-pose with hands visible and feet flat. Contemporary modest street clothing with believable fabric folds, worn practical shoes, natural adult proportions, clean game-ready topology and UVs, PBR skin and fabric textures, single person, neutral studio background, no props, no logo, no readable text.',
		avoid: 'cartoon, toy, mannequin, exaggerated anatomy, fused arms, extra fingers, extra limbs, props, text, logo, watermark, background scene'
	},
	hawker: {
		prompt: 'Photorealistic full-body adult Lagos street vendor, Nigerian woman with natural dark-brown skin and realistic West African facial features, modest everyday patterned blouse and practical skirt or trousers, simple headwrap, comfortable flat footwear. Neutral symmetrical A-pose, arms slightly away from body, hands visible, feet flat. Realistic cloth weave and folds, clean game-ready topology and UV unwrap, natural proportions, single character, neutral studio background, no tray or props, no logo or readable text.',
		avoid: 'cartoon, toy, caricature, exaggerated features, fused fingers, extra limbs, held objects, text, logo, watermark, background'
	},
	conductor: {
		prompt: 'Photorealistic full-body adult Lagos danfo bus conductor, Nigerian man with natural dark-brown skin and realistic West African facial features, short practical haircut, worn everyday polo shirt with a simple reflective vest, dark trousers and comfortable sneakers. Neutral A-pose, visible separated hands, feet flat, realistic adult proportions and cloth folds, game-ready topology, clean UVs, PBR materials, single character, neutral studio background, no logos or readable text.',
		avoid: 'cartoon, toy, caricature, exaggerated muscles, fused fingers, extra limbs, bus, props, text, logo, watermark, background'
	},
	danfo: {
		prompt: 'Photorealistic game-ready Lagos danfo minibus, compact boxy 1980s panel van silhouette inspired by a VW T3 but with no brand badges or logos. Worn mustard-yellow body, dark green side stripe, black bumpers, realistic glass reflections, sliding passenger door, visible front cab, four properly placed rubber wheels, simple wooden passenger benches visible through the windows, believable weathering and road dust. Three-quarter front view, entire vehicle in frame, correct vehicle proportions, clean optimized topology, UV-unwrapped 1K PBR textures, isolated studio background, wheels and body as separate named parts. No extra wheels, no readable route text, no scenery.',
		avoid: 'cartoon, toy, miniature, wrong number of wheels, floating wheels, warped body, duplicate doors, logo, badge, readable text, watermark, road, people, background'
	},
	'street-stall': {
		prompt: 'Photorealistic small roadside market stall found on a Lagos street, weathered timber counter, simple striped fabric sun canopy, a few neat baskets of produce, practical construction and believable scale. Three-quarter view, whole prop isolated, realistic wood grain, faded cloth and dirt, optimized game-ready mesh, clean UVs, 1K PBR textures, neutral studio background, no people, no readable brand text.',
		avoid: 'cartoon, toy, fantasy market, crowded scene, people, floating objects, unreadable text, logo, watermark, background'
	},
	'market-kiosk': {
		prompt: 'Photorealistic compact Lagos roadside kiosk, weathered painted plywood and corrugated metal roof, service opening and small counter, practical proportions, subtle sun fading, dust and rain wear. Three-quarter view, single complete building prop, game-ready optimized topology, clean UV unwrap and 1K PBR materials, isolated neutral background. Leave signboard blank for game text; no people, logos or readable words.',
		avoid: 'cartoon, toy, luxury shop, glass skyscraper, people, floating roof, text, logo, watermark, street scene'
	},
	'bus-stop': {
		prompt: 'Photorealistic simple Lagos bus-stop roadside sign, painted dark-green rectangular sign plate on a weathered galvanized steel pole, compact concrete foot, blank plate for later route lettering. Full object visible, three-quarter view, realistic chipped paint and metal, optimized low-poly game asset, clean UVs, PBR materials, neutral isolated background. No people, no readable text, no logos.',
		avoid: 'cartoon, toy, complex terminal, people, extra poles, text, logo, watermark, background'
	},
	'water-jerrycan': {
		prompt: 'Photorealistic used blue 20-litre Nigerian water jerrycan, molded plastic body with believable handle and screw cap, mild scratches and dust, correct everyday scale. Single prop, three-quarter view, clean game-ready mesh, UV unwrapped, realistic PBR plastic texture, isolated neutral studio background, no label, no logo, no text.',
		avoid: 'cartoon, toy, glass bottle, warped handle, extra caps, text, logo, watermark, background'
	}
};

function setStatus(message: string): void
{
	status.textContent = message;
}

function parseCatalogAssets(value: unknown, label: string): WorkshopCatalogEntry[]
{
	if (typeof value !== 'object' || value === null ||
		!Array.isArray((value as { assets?: unknown }).assets))
	{
		throw new Error(label + ' has an invalid asset list.');
	}

	return (value as { assets: unknown[] }).assets.map((item) =>
	{
		if (typeof item !== 'object' || item === null)
		{
			throw new Error(label + ' contains an invalid asset record.');
		}
		const entry = item as WorkshopCatalogEntry;
		if (typeof entry.id !== 'string' || typeof entry.category !== 'string' ||
			typeof entry.url !== 'string' || entry.url.indexOf('/public/') !== 0 ||
			entry.url.indexOf('..') >= 0)
		{
			throw new Error(label + ' contains an incomplete or unsafe asset URL.');
		}
		return entry;
	});
}

function renderCatalogOptions(): void
{
	const query = librarySearch.value.trim().toLowerCase();
	const matches = catalogEntries.filter((entry) =>
		(entry.id + ' ' + entry.category + ' ' + (entry.tags || []).join(' '))
			.toLowerCase().indexOf(query) >= 0
	).sort((left, right) => left.id.localeCompare(right.id));

	while (librarySelect.firstChild !== null)
	{
		librarySelect.removeChild(librarySelect.firstChild);
	}
	if (matches.length === 0)
	{
		const option = document.createElement('option');
		option.value = '';
		option.textContent = catalogEntries.length === 0 ?
			'No published local GLBs found' : 'No assets match this search';
		librarySelect.appendChild(option);
		return;
	}

	matches.forEach((entry) =>
	{
		const option = document.createElement('option');
		option.value = entry.id;
		option.textContent = entry.id + ' · ' + entry.category;
		librarySelect.appendChild(option);
	});
}

function loadAssetCatalog(): void
{
	const urls = [
		'/public/MANIFEST/world_manifest.json',
		'/public/MANIFEST/local_model_manifest.json'
	];
	const failures: string[] = [];
	const requests = urls.map((url) =>
		fetch(url, { cache: 'no-store' }).then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status);
			}
			return response.json();
		}).then((manifest) => parseCatalogAssets(manifest, url)).catch((error) =>
		{
			failures.push(url + ': ' +
				(error instanceof Error ? error.message : 'request failed'));
			return [];
		})
	);

	Promise.all(requests).then((groups) =>
	{
		const byId: { [id: string]: WorkshopCatalogEntry } = Object.create(null);
		groups.forEach((entries) =>
		{
			entries.forEach((entry) => { byId[entry.id] = entry; });
		});
		catalogEntries = Object.keys(byId).map((id) => byId[id]);
		renderCatalogOptions();
		if (failures.length > 0)
		{
			setStatus('Loaded ' + catalogEntries.length + ' local asset(s); manifest issue(s): ' +
				failures.join(' | ') + '. File import remains available.');
		}
		else
		{
			setStatus('Loaded ' + catalogEntries.length + ' published local GLB asset(s).');
		}
	});
}

function copyPathForCategory(category: string): string
{
	if (category.toLowerCase() === 'vehicles')
	{
		return 'public/models/vehicles/';
	}
	if (category.toLowerCase() === 'characters')
	{
		return 'public/models/characters/';
	}
	return 'public/models/props/';
}

function loadSelectedLibraryAsset(): void
{
	const entry = catalogEntries.filter((candidate) => candidate.id === librarySelect.value)[0];
	if (entry === undefined)
	{
		setStatus('Select a published local model, or use the GLB file importer.');
		return;
	}

	loadLibraryButton.disabled = true;
	setStatus('Loading local asset ' + entry.id + '…');
	gltfLoader.load(
		entry.url,
		(gltf) =>
		{
			try
			{
				const root = new THREE.Group();
				root.add(gltf.scene);
				setImportedPreview({
					scene: root,
					animations: gltf.animations,
					fileName: entry.id + '.glb',
					copyPath: copyPathForCategory(entry.category)
				}, entry.id + '.glb', copyPathForCategory(entry.category));
				activeCatalogEntry = entry;
				inspectAsset();
				setStatus('Loaded ' + entry.id +
					'. Review the source and licence fields before redistribution.');
			}
			catch (error)
			{
				setStatus('Could not inspect ' + entry.id + ': ' +
					(error instanceof Error ? error.message : 'invalid model.'));
			}
			loadLibraryButton.disabled = false;
		},
		undefined,
		(error) =>
		{
			setStatus('Could not load ' + entry.url + ': ' + error.message);
			loadLibraryButton.disabled = false;
		}
	);
}

function updatePromptPreset(): void
{
	const preset = promptPresets[assetType.value];
	if (preset === undefined)
	{
		throw new Error('No AI prompt is available for this asset category.');
	}
	promptInput.value = preset.prompt;
	avoidInput.value = preset.avoid;
}

function copyPrompt(): void
{
	const prompt = promptInput.value.trim();
	if (prompt.length === 0)
	{
		setStatus('Add a prompt description before copying it.');
		return;
	}
	const text = prompt + '\nAvoid: ' + avoidInput.value.trim();
	if (navigator.clipboard === undefined)
	{
		promptInput.focus();
		promptInput.select();
		setStatus('Clipboard is unavailable here. Select and copy the prompt text manually.');
		return;
	}
	navigator.clipboard.writeText(text).then(
		() => setStatus('Prompt copied. Paste it into the external AI generator.'),
		() =>
		{
			promptInput.focus();
			promptInput.select();
			setStatus('Clipboard access was denied. Select and copy the prompt text manually.');
		}
	);
}

function getCopyPath(kind: string): string
{
	if (kind === 'danfo')
	{
		return 'public/models/vehicles/';
	}
	if (kind === 'street-stall' || kind === 'market-kiosk' ||
		kind === 'bus-stop' || kind === 'water-jerrycan')
	{
		return 'public/models/props/';
	}
	return 'public/models/characters/';
}

function getSafeFileName(value: string): string
{
	const safeName = value.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
	if (safeName.length === 0)
	{
		throw new Error('Enter a filename using letters, numbers, dashes, or underscores.');
	}
	return safeName + '.glb';
}

function updateDestination(): void
{
	destination.textContent = 'After download, copy to: ' +
		(isImportedAsset ? importedCopyPath || getCopyPath(assetType.value) : activeAsset.copyPath) +
		getSafeFileName(assetName.value);
}

interface TextureSlot
{
	name: string;
	texture: THREE.Texture;
}

function getTextureSlots(material: THREE.Material): TextureSlot[]
{
	const pbr = material as THREE.MeshStandardMaterial;
	const candidates: Array<{ name: string; texture?: THREE.Texture }> = [
		{ name: 'base color', texture: pbr.map },
		{ name: 'normal', texture: pbr.normalMap },
		{ name: 'roughness', texture: pbr.roughnessMap },
		{ name: 'metalness', texture: pbr.metalnessMap },
		{ name: 'ambient occlusion', texture: pbr.aoMap },
		{ name: 'emissive', texture: pbr.emissiveMap },
		{ name: 'alpha', texture: pbr.alphaMap },
		{ name: 'bump', texture: pbr.bumpMap },
		{ name: 'displacement', texture: pbr.displacementMap }
	];
	return candidates.filter((slot): slot is { name: string; texture: THREE.Texture } =>
		slot.texture instanceof THREE.Texture)
		.map((slot) => ({ name: slot.name, texture: slot.texture }));
}

function getTextureDimensions(texture: THREE.Texture): string
{
	const image = texture.image as {
		width?: number;
		height?: number;
		naturalWidth?: number;
		naturalHeight?: number;
	};
	const width = image.naturalWidth || image.width || 0;
	const height = image.naturalHeight || image.height || 0;
	return width > 0 && height > 0 ? width + '×' + height : 'dimensions unavailable';
}

function triangleCount(mesh: THREE.Mesh): number
{
	const geometry = mesh.geometry as THREE.BufferGeometry;
	const position = geometry.attributes.position;
	if (position === undefined)
	{
		return 0;
	}
	const elementCount = geometry.index === null ? position.count : geometry.index.count;
	return Math.floor(elementCount / 3);
}

function inspectAsset(): void
{
	const materials: THREE.Material[] = [];
	const textures: THREE.Texture[] = [];
	let meshCount = 0;
	let triangles = 0;
	let missingUvCount = 0;
	const meshRows: Array<{ object: THREE.Object3D; depth: number }> = [];
	let nodeCount = 0;

	function collect(object: THREE.Object3D, depth: number): void
	{
		nodeCount++;
		if (nodeCount <= 600)
		{
			meshRows.push({ object, depth });
		}
		const mesh = object as THREE.Mesh;
		if (mesh.isMesh)
		{
			meshCount++;
			triangles += triangleCount(mesh);
			if ((mesh.geometry as THREE.BufferGeometry).attributes.uv === undefined)
			{
				missingUvCount++;
			}
			const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			meshMaterials.forEach((material) =>
			{
				if (materials.indexOf(material) < 0)
				{
					materials.push(material);
					getTextureSlots(material).forEach((slot) =>
					{
						if (textures.indexOf(slot.texture) < 0)
						{
							textures.push(slot.texture);
						}
					});
				}
			});
		}
		object.children.forEach((child) => collect(child, depth + 1));
	}
	collect(activeAsset.scene, 0);

	while (meshInspector.firstChild !== null)
	{
		meshInspector.removeChild(meshInspector.firstChild);
	}
	meshRows.forEach((row) =>
	{
		const object = row.object;
		const button = document.createElement('button');
		button.type = 'button';
		button.setAttribute('role', 'treeitem');
		button.style.paddingLeft = (8 + row.depth * 12) + 'px';
		const mesh = object as THREE.Mesh;
		let description = (object.name || object.type) + ' · ' + object.type;
		if (mesh.isMesh)
		{
			const geometry = mesh.geometry as THREE.BufferGeometry;
			const materialsForMesh = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			const materialNames = materialsForMesh.map((material) => material.name || material.type);
			description += ' · ' + triangleCount(mesh) + ' tris · UV0 ' +
				(geometry.attributes.uv === undefined ? 'missing' : 'present') +
				' · ' + materialNames.join(', ');
		}
		button.textContent = description;
		button.addEventListener('click', () => selectObjectForInspection(object));
		meshInspector.appendChild(button);
	});
	if (nodeCount > meshRows.length)
	{
		const note = document.createElement('p');
		note.className = 'note';
		note.textContent = 'Hierarchy display capped at 600 nodes; statistics include the full model.';
		meshInspector.appendChild(note);
	}

	const textureDetails: string[] = [];
	materials.forEach((material) =>
	{
		getTextureSlots(material).forEach((slot) =>
		{
			textureDetails.push((material.name || material.type) + ' · ' +
				slot.name + ' · ' + getTextureDimensions(slot.texture));
		});
	});
	const animationNames = activeAsset.animations.map((clip) => clip.name || '(unnamed)');
	const sourceDetails = activeCatalogEntry === null ?
		'Source: user-selected file; provenance not recorded\nLicence: not verified' :
		'Source: ' + (activeCatalogEntry.source_file || 'not recorded') +
			'\nLicence: ' + (activeCatalogEntry.license || 'not recorded');
	assetSummary.textContent =
		'Meshes: ' + meshCount + '   Triangles: ' + triangles +
		'\nMaterials: ' + materials.length + '   Unique textures: ' + textures.length +
		'\nMeshes missing UV0: ' + missingUvCount +
		'\nAnimations: ' + (animationNames.length > 0 ? animationNames.join(', ') : 'none') +
		'\nTexture slots:\n' + (textureDetails.length > 0 ? textureDetails.join('\n') : 'none detected') +
		'\n' + sourceDetails;
}

function selectObjectForInspection(object: THREE.Object3D): void
{
	if (selectedObjectHelper !== null)
	{
		scene.remove(selectedObjectHelper);
		selectedObjectHelper = null;
	}
	selectedObjectHelper = new THREE.BoxHelper(object, new THREE.Color(0xe8c86d));
	scene.add(selectedObjectHelper);
}

function updateBoundsHelper(): void
{
	if (boundsHelper !== null)
	{
		scene.remove(boundsHelper);
		boundsHelper = null;
	}
	if (showBoundsInput.checked && activeAsset !== undefined)
	{
		boundsHelper = new THREE.BoxHelper(activeAsset.scene, new THREE.Color(0x62c5a0));
		scene.add(boundsHelper);
	}
}

function applyPbrValues(): void
{
	let updatedMaterials = 0;
	activeAsset.scene.traverse((object) =>
	{
		const mesh = object as THREE.Mesh;
		if (!mesh.isMesh)
		{
			return;
		}
		const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		materials.forEach((material) =>
		{
			if (material instanceof THREE.MeshStandardMaterial)
			{
				material.roughness = Number(roughnessInput.value);
				material.metalness = Number(metalnessInput.value);
				material.needsUpdate = true;
				updatedMaterials++;
			}
		});
	});
	setStatus(updatedMaterials > 0 ?
		'Applied PBR roughness and metalness to ' + updatedMaterials +
			' standard-material slot(s). Authored texture maps were preserved.' :
		'No MeshStandardMaterial slots were found; imported materials were left unchanged.');
	inspectAsset();
}

function updateAnimationOptions(): void
{
	while (animationSelect.firstChild !== null)
	{
		animationSelect.removeChild(animationSelect.firstChild);
	}
	const clips = activeAsset.animations.filter((clip) => clip.tracks.length > 0);
	clips.forEach((clip) =>
	{
		const option = document.createElement('option');
		option.value = clip.name;
		option.textContent = clip.name.charAt(0).toUpperCase() + clip.name.slice(1).replace(/_/g, ' ');
		animationSelect.appendChild(option);
	});
	animationSelect.disabled = clips.length === 0;
	if (clips.length > 0)
	{
		playAnimation(clips[0].name);
	}
	else
	{
		animationMixer = null;
		setStatus('Static asset ready. Import a rigged GLB to preview its animations.');
	}
}

function playAnimation(name: string): void
{
	const clip = activeAsset.animations.filter((candidate) => candidate.name === name)[0];
	if (clip === undefined || clip.tracks.length === 0)
	{
		return;
	}
	if (animationMixer !== null)
	{
		animationMixer.stopAllAction();
	}
	animationMixer = new THREE.AnimationMixer(activeAsset.scene);
	animationMixer.clipAction(clip).reset().play();
}

function fitCamera(size: THREE.Vector3): void
{
	const radius = Math.max(size.length() * 0.5, 0.85);
	cameraTargetHeight = Math.max(size.y * 0.43, 0.4);
	const halfVerticalFov = camera.fov * Math.PI / 360;
	const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * camera.aspect);
	const halfFov = Math.min(halfVerticalFov, halfHorizontalFov);
	const targetOffset = Math.abs(size.y * 0.5 - cameraTargetHeight);
	const distance = (radius + targetOffset) * 1.1 / Math.sin(halfFov);
	const viewDirection = new THREE.Vector3(0.9, 0.55, 2.05).normalize();
	camera.position.set(
		viewDirection.x * distance,
		cameraTargetHeight + viewDirection.y * distance,
		viewDirection.z * distance
	);
	camera.near = Math.max(0.02, radius / 100);
	camera.far = Math.max(50, distance + radius * 2);
	camera.lookAt(0, cameraTargetHeight, 0);
	camera.updateProjectionMatrix();
}

function setPreview(asset: LagosWorkshopAsset, filenameFromImport?: string): void
{
	if (animationMixer !== null)
	{
		animationMixer.stopAllAction();
		animationMixer = null;
	}
	if (boundsHelper !== null)
	{
		scene.remove(boundsHelper);
		boundsHelper = null;
	}
	if (selectedObjectHelper !== null)
	{
		scene.remove(selectedObjectHelper);
		selectedObjectHelper = null;
	}
	while (previewPivot.children.length > 0)
	{
		previewPivot.remove(previewPivot.children[0]);
	}

	activeAsset = asset;
	isImportedAsset = filenameFromImport !== undefined;
	activeCatalogEntry = null;
	importedCopyPath = null;
	asset.scene.updateMatrixWorld(true);
	const bounds = new THREE.Box3().setFromObject(asset.scene);
	if (bounds.isEmpty())
	{
		throw new Error('This asset has no visible 3D geometry to preview.');
	}
	const size = bounds.getSize(new THREE.Vector3());
	const center = bounds.getCenter(new THREE.Vector3());
	const centeredRoot = new THREE.Group();
	centeredRoot.name = 'Preview_Centered_Asset';
	centeredRoot.position.set(-center.x, -bounds.min.y, -center.z);
	centeredRoot.add(asset.scene);
	previewPivot.add(centeredRoot);
	previewPivot.rotation.set(0, 0, 0);

	fitCamera(size);

	const imported = isImportedAsset;
	assetName.value = imported ?
		filenameFromImport.replace(/\.glb$/i, '') + '-polished' :
		asset.fileName.replace(/\.glb$/i, '');
	variantControl.hidden = imported ||
		(assetType.value !== 'player' && assetType.value !== 'pedestrian' &&
			assetType.value !== 'hawker' && assetType.value !== 'conductor');
	inspectAsset();
	updateBoundsHelper();
	updateDestination();
	updateAnimationOptions();
	if (imported)
	{
		setStatus('Imported GLB preview ready. Check its licence before using it in the game.');
	}
	else if (asset.animations.length === 0)
	{
		setStatus('Asset preview ready.');
	}
	else
	{
		setStatus('Local blockout ready. Use the copied prompt and external generator for realistic output.');
	}
}

function setImportedPreview(
	asset: LagosWorkshopAsset,
	filename: string,
	copyPath: string
): void
{
	setPreview(asset, filename);
	importedCopyPath = copyPath;
	updateDestination();
}

function createSelectedAsset(): void
{
	const kind = assetType.value as LagosWorkshopAssetKind;
	const variation = Number(variantInput.value);
	setPreview(createLagosWorkshopAsset(kind, variation));
}

function resizeViewer(): void
{
	const width = Math.max(viewer.clientWidth, 1);
	const height = Math.max(viewer.clientHeight, 1);
	renderer.setSize(width, height, false);
	camera.aspect = width / height;
	camera.updateProjectionMatrix();
}

function animate(): void
{
	window.requestAnimationFrame(animate);
	const delta = Math.min(clock.getDelta(), 0.05);
	if (animationMixer !== null)
	{
		animationMixer.update(delta);
	}
	if (boundsHelper !== null)
	{
		boundsHelper.update();
	}
	if (selectedObjectHelper !== null)
	{
		selectedObjectHelper.update();
	}
	renderer.render(scene, camera);
}

function exportAsset(): void
{
	let filename: string;
	try
	{
		filename = getSafeFileName(assetName.value);
		updateDestination();
	}
	catch (error)
	{
		setStatus(error instanceof Error ? error.message : 'The filename is invalid.');
		return;
	}

	exportButton.disabled = true;
	setStatus('Packing mesh, materials, and animations into GLB…');
	const exportScene = new THREE.Scene();
	exportScene.name = 'Lagos_Original_Asset';
	exportScene.add(activeAsset.scene.clone(true));
	try
	{
		const exporter = new GLTFExporter();
		exporter.parse(
			exportScene,
			(result) =>
			{
				exportButton.disabled = false;
				if (!(result instanceof ArrayBuffer))
				{
					setStatus('GLB export failed: the exporter returned a non-binary result.');
					return;
				}

				const blob = new Blob([result], { type: 'model/gltf-binary' });
				const url = URL.createObjectURL(blob);
				const link = document.createElement('a');
				link.href = url;
				link.download = filename;
				document.body.appendChild(link);
				link.click();
				document.body.removeChild(link);
				window.setTimeout(() => URL.revokeObjectURL(url), 1000);
				setStatus('Downloaded ' + filename + '. Copy it to the path shown below the button.');
			},
			{
				binary: true,
				animations: activeAsset.animations,
				includeCustomExtensions: true
			}
		);
	}
	catch (error)
	{
		exportButton.disabled = false;
		setStatus('GLB export failed: ' +
			(error instanceof Error ? error.message : 'unknown exporter error.'));
	}
}

function importGLB(file: File): void
{
	const reader = new FileReader();
	reader.onerror = () =>
	{
		setStatus('Could not read the selected GLB file.');
	};
	reader.onload = () =>
	{
		if (!(reader.result instanceof ArrayBuffer))
		{
			setStatus('Could not read the selected GLB as binary data.');
			return;
		}

		setStatus('Loading and validating the imported GLB…');
		gltfLoader.parse(
			reader.result,
			'',
			(gltf) =>
			{
				try
				{
					const importedRoot = new THREE.Group();
					importedRoot.add(gltf.scene);
					setImportedPreview({
						scene: importedRoot,
						animations: gltf.animations,
						fileName: file.name,
						copyPath: getCopyPath(assetType.value)
					}, file.name, getCopyPath(assetType.value));
				}
				catch (error)
				{
					setStatus('The imported GLB could not be previewed: ' +
						(error instanceof Error ? error.message : 'invalid geometry.'));
				}
			},
			(error) =>
			{
				setStatus('GLB import failed: ' + error.message);
			}
		);
	};
	reader.readAsArrayBuffer(file);
}

assetType.addEventListener('change', createSelectedAsset);
assetType.addEventListener('change', updatePromptPreset);
variantInput.addEventListener('input', () =>
{
	variantValue.textContent = variantInput.value;
	createSelectedAsset();
});
animationSelect.addEventListener('change', () => playAnimation(animationSelect.value));
assetName.addEventListener('input', () =>
{
	try
	{
		updateDestination();
	}
	catch (error)
	{
		destination.textContent = error instanceof Error ? error.message : 'Enter a valid filename.';
	}
});
exportButton.addEventListener('click', exportAsset);
copyPromptButton.addEventListener('click', copyPrompt);
previewBlockoutButton.addEventListener('click', createSelectedAsset);
importInput.addEventListener('change', () =>
{
	const file = importInput.files === null ? null : importInput.files[0];
	if (file !== undefined && file !== null)
	{
		importGLB(file);
	}
});
librarySearch.addEventListener('input', renderCatalogOptions);
loadLibraryButton.addEventListener('click', loadSelectedLibraryAsset);
roughnessInput.addEventListener('input', () =>
{
	roughnessValue.textContent = Number(roughnessInput.value).toFixed(2);
});
metalnessInput.addEventListener('input', () =>
{
	metalnessValue.textContent = Number(metalnessInput.value).toFixed(2);
});
applyPbrButton.addEventListener('click', applyPbrValues);
showBoundsInput.addEventListener('change', updateBoundsHelper);
resetButton.addEventListener('click', () =>
{
	previewPivot.rotation.set(0, 0, 0);
	activeAsset.scene.updateMatrixWorld(true);
	fitCamera(new THREE.Box3().setFromObject(activeAsset.scene).getSize(new THREE.Vector3()));
});

canvas.addEventListener('pointerdown', (event) =>
{
	isDragging = true;
	previousPointerX = event.clientX;
	canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) =>
{
	if (isDragging)
	{
		previewPivot.rotation.y += (event.clientX - previousPointerX) * 0.008;
		previousPointerX = event.clientX;
	}
});
canvas.addEventListener('pointerup', () => { isDragging = false; });
canvas.addEventListener('pointercancel', () => { isDragging = false; });
canvas.addEventListener('wheel', (event) =>
{
	event.preventDefault();
	camera.position.multiplyScalar(event.deltaY > 0 ? 1.08 : 0.92);
	const offset = camera.position.clone().sub(new THREE.Vector3(0, cameraTargetHeight, 0));
	if (offset.length() < 1.1)
	{
		camera.position.copy(offset.normalize().multiplyScalar(1.1))
			.add(new THREE.Vector3(0, cameraTargetHeight, 0));
	}
	if (offset.length() > 20)
	{
		camera.position.copy(offset.normalize().multiplyScalar(20))
			.add(new THREE.Vector3(0, cameraTargetHeight, 0));
	}
	camera.lookAt(0, cameraTargetHeight, 0);
}, { passive: false });

window.addEventListener('resize', resizeViewer);
updatePromptPreset();
createSelectedAsset();
loadAssetCatalog();
animate();
