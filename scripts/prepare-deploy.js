const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist', 'site');
const maxPageFileBytes = 25 * 1024 * 1024;
const omittedFiles = new Set(['models/legacy/world.glb']);
const copiedFiles = [];

function copyDirectory(source, destination, relativeDirectory = '') {
	if (!fs.existsSync(source)) {
		throw new Error('Required deploy directory is missing: ' + source);
	}
	fs.mkdirSync(destination, { recursive: true });

	fs.readdirSync(source, { withFileTypes: true }).forEach((entry) => {
		const relativePath = path.posix.join(
			relativeDirectory.replace(/\\/g, '/'),
			entry.name
		);
		if (omittedFiles.has(relativePath)) {
			console.log('Omitting oversized legacy-only model:', relativePath);
			return;
		}

		const sourcePath = path.join(source, entry.name);
		const destinationPath = path.join(destination, entry.name);
		if (entry.isDirectory()) {
			copyDirectory(sourcePath, destinationPath, relativePath);
			return;
		}
		if (!entry.isFile()) {
			return;
		}

		fs.copyFileSync(sourcePath, destinationPath);
		copiedFiles.push(destinationPath);
	});
}

function copyFile(source, destination) {
	if (!fs.existsSync(source)) {
		throw new Error('Required deploy file is missing: ' + source);
	}
	fs.mkdirSync(path.dirname(destination), { recursive: true });
	fs.copyFileSync(source, destination);
	copiedFiles.push(destination);
}

function main() {
	if (!output.startsWith(path.join(root, 'dist') + path.sep)) {
		throw new Error('Refusing to write outside dist/site.');
	}
	fs.rmSync(output, { recursive: true, force: true });
	fs.mkdirSync(output, { recursive: true });

	const lagosPage = path.join(root, 'lagos.html');
	copyFile(lagosPage, path.join(output, 'index.html'));
	copyFile(lagosPage, path.join(output, 'lagos.html'));

	[
		'lagos-launcher.js',
		'lagos-story.json',
		'ads-config.json',
		'asset-workshop.html',
		'favicon.ico',
		'build/sketchbook.min.js',
		'build/lagos-asset-workshop.js',
		'build/assets/characters/manifest.json',
		'build/assets/textures/manifest.json'
	].forEach((relativePath) => {
		copyFile(
			path.join(root, relativePath),
			path.join(output, relativePath)
		);
	});

	copyDirectory(path.join(root, 'public'), path.join(output, 'public'));
	if (fs.existsSync(path.join(root, 'stitch-ui'))) {
		copyDirectory(path.join(root, 'stitch-ui'), path.join(output, 'stitch-ui'));
	}

	[
		'maryland',
		'oshodi',
		'surulere',
		'third_mainland_bridge'
	].forEach((district) => {
		const relativePath = path.join('map_packs', district + '.road_graph.json');
		copyFile(
			path.join(root, relativePath),
			path.join(output, relativePath)
		);
	});

	const oversizedFiles = copiedFiles
		.map((filePath) => ({
			filePath,
			size: fs.statSync(filePath).size
		}))
		.filter((file) => file.size > maxPageFileBytes);
	if (oversizedFiles.length > 0) {
		throw new Error(
			'Cloudflare Pages Free limits an individual asset to 25 MiB. ' +
			'Reduce or omit: ' +
			oversizedFiles.map((file) => path.relative(output, file.filePath)).join(', ')
		);
	}

	console.log(
		'Prepared ' + copiedFiles.length + ' deploy files in ' +
		path.relative(root, output) + '.'
	);
}

main();
