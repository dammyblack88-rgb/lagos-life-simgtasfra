const fs = require('fs');
const path = require('path');

let skippedGitLfsPointers = 0;

function isGitLfsPointer(filePath) {
	const descriptor = fs.openSync(filePath, 'r');
	try {
		const header = Buffer.alloc(64);
		const bytesRead = fs.readSync(descriptor, header, 0, header.length, 0);
		const isPointer = header.toString('utf8', 0, bytesRead)
			.indexOf('version https://git-lfs.github.com/spec/v1') === 0;
		if (isPointer) {
			skippedGitLfsPointers += 1;
			console.warn('Skipping unavailable Git LFS asset: ' + filePath);
		}
		return isPointer;
	} finally {
		fs.closeSync(descriptor);
	}
}

const characterDirectory = path.join(__dirname, '..', 'build', 'assets', 'characters');
const manifestPath = path.join(characterDirectory, 'manifest.json');

fs.mkdirSync(characterDirectory, { recursive: true });

const characters = fs.readdirSync(characterDirectory)
	.filter((fileName) => /\.glb$/i.test(fileName))
	.filter((fileName) => !/^one_world_african_male_test\.glb$/i.test(fileName))
	.filter((fileName) => !isGitLfsPointer(path.join(characterDirectory, fileName)))
	.sort()
	.map((fileName) => 'build/assets/characters/' + fileName);

const publicCharacterDirectory = path.join(
	__dirname,
	'..',
	'public',
	'models',
	'characters'
);
const publicCharacters = fs.existsSync(publicCharacterDirectory) ?
	fs.readdirSync(publicCharacterDirectory)
		.filter((fileName) => /\.glb$/i.test(fileName))
		.filter((fileName) => !/^one_world_african_male_test\.glb$/i.test(fileName))
		.filter((fileName) => !isGitLfsPointer(path.join(publicCharacterDirectory, fileName)))
		.sort((first, second) => {
			const rank = (fileName) => {
				const name = fileName.toLowerCase();
				if (name.indexOf('player_') === 0) return 0;
				if (name.indexOf('lagos_hawker') === 0) return 1;
				if (name.indexOf('conductor') >= 0) return 2;
				if (name.indexOf('ankara') >= 0) return 3;
				return 4;
			};
			return rank(first) - rank(second) || first.localeCompare(second);
		})
		.map((fileName) => '/public/models/characters/' + encodeURIComponent(fileName)) :
	[];
characters.push.apply(characters, publicCharacters);

const textureDirectory = path.join(__dirname, '..', 'build', 'assets', 'textures');
const textureManifestPath = path.join(textureDirectory, 'manifest.json');
const textureFiles = {
	asphalt: 'asphalt.jpg',
	sidewalk: 'sidewalk.jpg',
	facade: 'facade.jpg'
};
const textures = {};

fs.mkdirSync(textureDirectory, { recursive: true });
Object.keys(textureFiles).forEach((textureName) => {
	const fileName = textureFiles[textureName];
	if (fs.existsSync(path.join(textureDirectory, fileName))) {
		textures[textureName] = 'build/assets/textures/' + fileName;
	}
});

fs.writeFileSync(
	manifestPath,
	JSON.stringify({ characters }, null, 2) + '\n'
);
console.log('Character manifest updated with ' + characters.length + ' GLB file(s).');
fs.writeFileSync(
	textureManifestPath,
	JSON.stringify({ textures }, null, 2) + '\n'
);
console.log('Lagos texture manifest updated with ' + Object.keys(textures).length + ' optional texture(s).');

const publicModelsDirectory = path.join(__dirname, '..', 'public', 'models');
const localModelManifestPath = path.join(
	__dirname,
	'..',
	'public',
	'MANIFEST',
	'local_model_manifest.json'
);
const localModelAssets = [];
[
	{ folder: 'vehicles' },
	{ folder: 'props' }
].forEach((group) => {
	const directory = path.join(publicModelsDirectory, group.folder);
	if (!fs.existsSync(directory)) {
		return;
	}

	fs.readdirSync(directory)
		.filter((fileName) => /\.glb$/i.test(fileName))
		.filter((fileName) => !/^one_world_african_male_test\.glb$/i.test(fileName))
		.filter((fileName) => !isGitLfsPointer(path.join(directory, fileName)))
		.sort()
		.forEach((fileName, index) => {
			const stem = fileName.replace(/\.glb$/i, '');
			const slug = stem.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
			const tags = stem.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
			const category = group.folder === 'vehicles' ? 'vehicles' :
				tags.some((tag) => tag.indexOf('market') >= 0 || tag.indexOf('stall') >= 0) ? 'markets' :
					tags.some((tag) => tag.indexOf('median') >= 0 || tag.indexOf('road') >= 0) ? 'roads' :
						tags.some((tag) => tag.indexOf('building') >= 0 || tag.indexOf('bungalow') >= 0) ? 'buildings' :
							tags.some((tag) => tag.indexOf('pole') >= 0 ||
								tag.indexOf('streetlight') >= 0 || tag === 'street') ?
								'street_props' : 'props';
			localModelAssets.push({
				id: 'aaa_custom_models_' + group.folder + '_' + slug,
				category,
				region: 'GLOBAL',
				url: '/public/models/' + group.folder + '/' + encodeURIComponent(fileName),
				size_bytes: fs.statSync(path.join(directory, fileName)).size,
				tags: tags.concat([category]),
				preload: true
			});
		});
});

[
	'danfo_weathered.glb',
	'keke_napep.glb'
].forEach((fileName) => {
	const filePath = path.join(publicModelsDirectory, fileName);
	if (!fs.existsSync(filePath) || isGitLfsPointer(filePath)) {
		return;
	}

	const stem = fileName.replace(/\.glb$/i, '');
	const slug = stem.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
	const tags = stem.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
	localModelAssets.push({
		id: 'aaa_custom_models_vehicles_root_' + slug,
		category: 'vehicles',
		region: 'NG_LAGOS',
		url: '/public/models/' + encodeURIComponent(fileName),
		size_bytes: fs.statSync(filePath).size,
		tags: tags.concat(['vehicle', 'vehicles']),
		preload: true
	});
});

fs.mkdirSync(path.dirname(localModelManifestPath), { recursive: true });
fs.writeFileSync(
	localModelManifestPath,
	JSON.stringify({ schema_version: 1, assets: localModelAssets }, null, 2) + '\n'
);
console.log('Local vehicle/prop model manifest updated with ' + localModelAssets.length + ' GLB file(s).');

const dracoSourceDirectory = path.join(
	__dirname,
	'..',
	'node_modules',
	'three',
	'examples',
	'js',
	'libs',
	'draco',
	'gltf'
);
const dracoOutputDirectory = path.join(__dirname, '..', 'public', 'vendor', 'draco');
const dracoFiles = [
	'draco_decoder.js',
	'draco_decoder.wasm',
	'draco_wasm_wrapper.js'
];

fs.mkdirSync(dracoOutputDirectory, { recursive: true });
dracoFiles.forEach((fileName) => {
	const sourcePath = path.join(dracoSourceDirectory, fileName);
	if (!fs.existsSync(sourcePath)) {
		throw new Error('Required Three.js Draco decoder is missing: ' + sourcePath);
	}
	fs.copyFileSync(sourcePath, path.join(dracoOutputDirectory, fileName));
});
console.log('Copied the Three.js Draco decoder files into public/vendor/draco/.');
if (skippedGitLfsPointers > 0) {
	console.warn(
		'Skipped ' + skippedGitLfsPointers +
		' Git LFS pointer file(s). Restore the model files with git lfs pull.'
	);
}
