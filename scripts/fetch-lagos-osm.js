const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const districts = [
	{ id: 'oshodi', latitude: 6.5568, longitude: 3.3488 },
	{ id: 'maryland', latitude: 6.5712865, longitude: 3.3645255 },
	{ id: 'surulere', latitude: 6.4972, longitude: 3.3614 },
	{ id: 'third_mainland_bridge', latitude: 6.4955, longitude: 3.3985, radiusMeters: 2500 }
];
const endpoints = [
	'https://overpass.osm.ch/api/interpreter',
	'https://overpass.private.coffee/api/interpreter',
	'https://overpass-api.de/api/interpreter',
	'https://overpass.kumi.systems/api/interpreter'
];
const outputDirectory = path.join(__dirname, '..', 'build', 'assets', 'map-data');
const legacyDataDirectory = path.join(__dirname, '..', 'build', 'assets', 'lagos', 'osm');
const tileSize = 512;
const worldChunkSize = 128;
const mapRadius = process.env.LAGOS_MAP_RADIUS_METERS === undefined ?
	450 :
	Number(process.env.LAGOS_MAP_RADIUS_METERS);
const retryCount = 2;
const initialRetryDelayMs = 3000;
const forceRefresh = process.argv.indexOf('--force') !== -1 ||
	process.env.LAGOS_REFRESH_OSM === '1';
const crcTable = new Uint32Array(256);

if (!Number.isFinite(mapRadius) || mapRadius < 100 || mapRadius > 5000) {
	throw new Error('LAGOS_MAP_RADIUS_METERS must be between 100 and 5000.');
}

for (let index = 0; index < 256; index++) {
	let crc = index;
	for (let bit = 0; bit < 8; bit++) {
		crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
	}
	crcTable[index] = crc >>> 0;
}

async function requestDistrict(district, endpoint, radius) {
	const filters = [
		'way(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[highway];',
		'way(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[building];',
		'way(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[bridge];',
		'relation(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[building];',
		'node(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[amenity];',
		'node(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[shop];',
		'node(around:' + radius + ',' + district.latitude + ',' + district.longitude + ')[tourism];'
	];
	const query = '[out:json][timeout:30];(\n' + filters.join('\n') + '\n);out center geom;';
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 33000);

	try {
		const response = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded',
				'User-Agent': 'LagosOpenWorld/1.0 (offline map pack builder)'
			},
			body: 'data=' + encodeURIComponent(query),
			signal: controller.signal
		});
		if (!response.ok) {
			throw new Error('Overpass returned HTTP ' + response.status);
		}

		const responseText = await response.text();
		let result;
		try {
			result = JSON.parse(responseText);
		} catch (error) {
			throw new Error('Overpass returned non-JSON data: ' + responseText.slice(0, 120).replace(/\s+/g, ' '));
		}
		if (!result || !Array.isArray(result.elements) || result.elements.length === 0) {
			throw new Error('Overpass returned no usable map features.');
		}
		return {
			district: district.id,
			center: { latitude: district.latitude, longitude: district.longitude },
			radiusMeters: radius,
			source: 'openstreetmap-overpass',
			attribution: '© OpenStreetMap contributors',
			license: 'Open Database License (ODbL) 1.0',
			generatedAt: new Date().toISOString(),
			elements: result.elements
		};
	} finally {
		clearTimeout(timeout);
	}
}

function delay(milliseconds) {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function requestDistrictWithRetries(district, endpoint, radius) {
	for (let attempt = 0; attempt <= retryCount; attempt++) {
		try {
			return await requestDistrict(district, endpoint, radius);
		} catch (error) {
			if (attempt === retryCount) {
				throw error;
			}
			const waitMs = initialRetryDelayMs * Math.pow(2, attempt);
			console.warn(
				district.id + ': retry ' + (attempt + 1) + '/' + retryCount +
				' in ' + waitMs + 'ms: ' + error.message
			);
			await delay(waitMs);
		}
	}
	throw new Error(district.id + ': Overpass retries exhausted unexpectedly.');
}

function readVerifiedPack(packPath, district, radius) {
	if (!fs.existsSync(packPath)) {
		return undefined;
	}
	try {
		const cached = JSON.parse(fs.readFileSync(packPath, 'utf8'));
		if (!cached || !Array.isArray(cached.elements) || cached.elements.length === 0 ||
			cached.source !== 'openstreetmap-overpass' ||
			typeof cached.radiusMeters !== 'number' || cached.radiusMeters < radius ||
			cached.district !== district.id || !cached.center ||
			typeof cached.center.latitude !== 'number' ||
			typeof cached.center.longitude !== 'number' ||
			Math.abs(cached.center.latitude - district.latitude) > 0.000001 ||
			Math.abs(cached.center.longitude - district.longitude) > 0.000001) {
			return undefined;
		}
		return cached;
	} catch (error) {
		console.warn(district.id + ': cached OSM pack could not be read: ' + error.message);
		return undefined;
	}
}

async function fetchDistrict(district, radius) {
	const cachedPath = path.join(legacyDataDirectory, district.id + '.json');
	if (!forceRefresh) {
		const cached = readVerifiedPack(cachedPath, district, radius);
		if (cached !== undefined) {
			cached.district = district.id;
			console.log(district.id + ': reusing the verified OSM cache.');
			return cached;
		}
	}
	for (let endpointIndex = 0; endpointIndex < endpoints.length; endpointIndex++) {
		const endpoint = endpoints[endpointIndex];
		try {
			const data = await requestDistrictWithRetries(district, endpoint, radius);
			console.log(district.id + ': fetched ' + data.elements.length + ' OSM features.');
			return data;
		} catch (error) {
			console.warn(district.id + ': ' + endpoint + ' failed: ' + error.message);
			if (endpointIndex < endpoints.length - 1) {
				await delay(initialRetryDelayMs);
			}
		}
	}
	if (!forceRefresh) {
		const cached = readVerifiedPack(cachedPath, district, radius);
		if (cached !== undefined) {
			cached.district = district.id;
			console.warn(district.id + ': using previously saved OSM data because Overpass is unavailable.');
			return cached;
		}
	}
	throw new Error(
		district.id + ': no verified OSM map pack is available. ' +
		'Connect to an Overpass endpoint or install a valid cached pack, then retry.'
	);
}

function crc32(buffer) {
	let crc = 0xffffffff;
	for (let index = 0; index < buffer.length; index++) {
		crc = crcTable[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
	const typeBuffer = Buffer.from(type, 'ascii');
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const checksumData = Buffer.concat([typeBuffer, data]);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(checksumData), 0);
	return Buffer.concat([length, typeBuffer, data, checksum]);
}

function encodePng(pixels) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(tileSize, 0);
	header.writeUInt32BE(tileSize, 4);
	header[8] = 8;
	header[9] = 6;
	header[10] = 0;
	header[11] = 0;
	header[12] = 0;
	const scanlines = Buffer.alloc((tileSize * 4 + 1) * tileSize);
	for (let y = 0; y < tileSize; y++) {
		const rowOffset = y * (tileSize * 4 + 1);
		scanlines[rowOffset] = 0;
		pixels.copy(scanlines, rowOffset + 1, y * tileSize * 4, (y + 1) * tileSize * 4);
	}
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		pngChunk('IHDR', header),
		pngChunk('IDAT', zlib.deflateSync(scanlines, { level: 8 })),
		pngChunk('IEND', Buffer.alloc(0))
	]);
}

function project(point, center) {
	return {
		x: 64 + (point.lon - center.longitude) * 111320 *
			Math.cos(center.latitude * Math.PI / 180),
		z: 64 + (center.latitude - point.lat) * 111320
	};
}

function tilePoint(point, center, chunkX, chunkZ) {
	const world = project(point, center);
	return {
		x: (world.x - chunkX * worldChunkSize) / worldChunkSize * tileSize,
		y: (world.z - chunkZ * worldChunkSize) / worldChunkSize * tileSize
	};
}

function paintCircle(pixels, cx, cy, radius, color) {
	const minX = Math.max(0, Math.floor(cx - radius));
	const maxX = Math.min(tileSize - 1, Math.ceil(cx + radius));
	const minY = Math.max(0, Math.floor(cy - radius));
	const maxY = Math.min(tileSize - 1, Math.ceil(cy + radius));
	const radiusSquared = radius * radius;
	for (let y = minY; y <= maxY; y++) {
		for (let x = minX; x <= maxX; x++) {
			const dx = x - cx;
			const dy = y - cy;
			if (dx * dx + dy * dy <= radiusSquared) {
				const offset = (y * tileSize + x) * 4;
				pixels[offset] = color[0];
				pixels[offset + 1] = color[1];
				pixels[offset + 2] = color[2];
				pixels[offset + 3] = 255;
			}
		}
	}
}

function paintLine(pixels, start, end, width, color) {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
	for (let step = 0; step <= steps; step++) {
		const amount = step / steps;
		paintCircle(pixels, start.x + dx * amount, start.y + dy * amount, width / 2, color);
	}
}

function paintPolygon(pixels, points, color) {
	if (points.length < 3) {
		return;
	}
	let minY = tileSize - 1;
	let maxY = 0;
	points.forEach((point) => {
		minY = Math.max(0, Math.min(minY, Math.floor(point.y)));
		maxY = Math.min(tileSize - 1, Math.max(maxY, Math.ceil(point.y)));
	});
	for (let y = minY; y <= maxY; y++) {
		const intersections = [];
		for (let index = 0; index < points.length; index++) {
			const start = points[index];
			const end = points[(index + 1) % points.length];
			if ((start.y <= y && end.y > y) || (end.y <= y && start.y > y)) {
				intersections.push(start.x + (y - start.y) * (end.x - start.x) / (end.y - start.y));
			}
		}
		intersections.sort((a, b) => a - b);
		for (let index = 1; index < intersections.length; index += 2) {
			const minX = Math.max(0, Math.ceil(intersections[index - 1]));
			const maxX = Math.min(tileSize - 1, Math.floor(intersections[index]));
			for (let x = minX; x <= maxX; x++) {
				const offset = (y * tileSize + x) * 4;
				pixels[offset] = color[0];
				pixels[offset + 1] = color[1];
				pixels[offset + 2] = color[2];
				pixels[offset + 3] = 255;
			}
		}
	}
}

function getGeometry(element) {
	if (Array.isArray(element.geometry)) {
		return element.geometry;
	}
	if (Array.isArray(element.members)) {
		const outer = element.members.find((member) => member.role === 'outer' && Array.isArray(member.geometry));
		if (outer) {
			return outer.geometry;
		}
	}
	return [];
}

function roadWidth(highway) {
	if (highway === 'motorway' || highway === 'trunk' || highway === 'primary') {
		return 10;
	}
	if (highway === 'secondary' || highway === 'tertiary') {
		return 7;
	}
	return 4;
}

function createGroundTile(data, chunkX, chunkZ) {
	const pixels = Buffer.alloc(tileSize * tileSize * 4);
	for (let offset = 0; offset < pixels.length; offset += 4) {
		pixels[offset] = 139;
		pixels[offset + 1] = 119;
		pixels[offset + 2] = 86;
		pixels[offset + 3] = 255;
	}

	const buildingColors = [
		[175, 149, 112],
		[191, 170, 134],
		[133, 129, 111],
		[161, 133, 106]
	];
	data.elements.forEach((element, index) => {
		const tags = element.tags || {};
		const geometry = getGeometry(element);
		if (typeof tags.building !== 'string' || geometry.length < 3) {
			return;
		}
		const points = geometry.map((point) => tilePoint(point, data.center, chunkX, chunkZ));
		paintPolygon(pixels, points, buildingColors[Math.abs(element.id || index) % buildingColors.length]);
	});

	data.elements.forEach((element) => {
		const tags = element.tags || {};
		const geometry = getGeometry(element);
		if (typeof tags.highway !== 'string' || geometry.length < 2) {
			return;
		}
		for (let index = 1; index < geometry.length; index++) {
			const start = tilePoint(geometry[index - 1], data.center, chunkX, chunkZ);
			const end = tilePoint(geometry[index], data.center, chunkX, chunkZ);
			const width = roadWidth(tags.highway) / worldChunkSize * tileSize;
			paintLine(pixels, start, end, width + 2, [177, 150, 108]);
			paintLine(pixels, start, end, width, [64, 68, 66]);
			if (width >= 24) {
				const dx = end.x - start.x;
				const dy = end.y - start.y;
				const length = Math.sqrt(dx * dx + dy * dy);
				const dashCount = Math.floor(length / 32);
				for (let dash = 0; dash < dashCount; dash += 2) {
					const from = dash / dashCount;
					const to = Math.min(1, (dash + 1) / dashCount);
					paintLine(pixels, {
						x: start.x + dx * from,
						y: start.y + dy * from
					}, {
						x: start.x + dx * to,
						y: start.y + dy * to
					}, 1.5, [215, 205, 169]);
				}
			}
		}
	});
	return encodePng(pixels);
}

function createGroundTiles(data, districtDirectory) {
	const groundDirectory = path.join(districtDirectory, 'ground');
	fs.mkdirSync(groundDirectory, { recursive: true });
	const tiles = [];
	for (let chunkX = -4; chunkX <= 4; chunkX++) {
		for (let chunkZ = -4; chunkZ <= 4; chunkZ++) {
			const filename = chunkX + '_' + chunkZ + '.png';
			fs.writeFileSync(path.join(groundDirectory, filename), createGroundTile(data, chunkX, chunkZ));
			tiles.push({
				chunkX,
				chunkZ,
				path: '/build/assets/map-data/' + data.district + '/ground/' + filename
			});
		}
	}
	return tiles;
}

async function main() {
	fs.mkdirSync(outputDirectory, { recursive: true });
	fs.mkdirSync(legacyDataDirectory, { recursive: true });
	for (let index = 0; index < districts.length; index++) {
		const district = districts[index];
		const radius = district.radiusMeters || mapRadius;
		const outputPath = path.join(outputDirectory, district.id, 'map.json');
		if (!forceRefresh && readVerifiedPack(outputPath, district, radius) !== undefined) {
			console.log(district.id + ': verified map pack already installed; skipping.');
			continue;
		}

		const data = await fetchDistrict(district, radius);
		const cachedData = Object.assign({}, data);
		delete cachedData.groundTiles;
		delete cachedData.groundTileSource;
		const cachedPath = path.join(legacyDataDirectory, data.district + '.json');
		const cachedTemporaryPath = cachedPath + '.tmp';
		fs.writeFileSync(cachedTemporaryPath, JSON.stringify(cachedData));
		fs.renameSync(cachedTemporaryPath, cachedPath);

		data.groundTiles = createGroundTiles(data, path.join(outputDirectory, data.district));
		data.groundTileSource = 'offline-osm-vector-raster';
		fs.mkdirSync(path.dirname(outputPath), { recursive: true });
		const temporaryPath = outputPath + '.tmp';
		fs.writeFileSync(temporaryPath, JSON.stringify(data));
		fs.renameSync(temporaryPath, outputPath);
		console.log(
			data.district + ': wrote ' + data.groundTiles.length +
			' offline 512x512 vector ground tiles and map metadata.'
		);
		if (index < districts.length - 1) {
			await delay(initialRetryDelayMs);
		}
	}
	console.log('Offline Lagos map packs saved to ' + outputDirectory);
	console.log('Ground rasters are generated from OSM vectors, not satellite imagery.');
}

main().catch((error) => {
	console.error('Unable to prepare Lagos map data.', error);
	process.exitCode = 1;
});
