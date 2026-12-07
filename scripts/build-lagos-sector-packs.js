const fs = require('fs');
const path = require('path');

const mapDirectory = path.resolve(__dirname, '../map_packs');
const sourcePath = path.join(mapDirectory, 'third_mainland_bridge.geojson');
const outputPath = path.join(mapDirectory, 'third_mainland_bridge.playable.geojson');
const metersPerDegree = 111320;
const referenceLatitude = 6.5;
const longitudeScale = Math.cos(referenceLatitude * Math.PI / 180);
const bufferMeters = 350;

function collectCoordinates(value, points)
{
	if (!Array.isArray(value))
	{
		return;
	}
	if (value.length >= 2 && typeof value[0] === 'number' &&
		typeof value[1] === 'number')
	{
		points.push([value[0] * metersPerDegree * longitudeScale, -value[1] * metersPerDegree]);
		return;
	}
	value.forEach((entry) => collectCoordinates(entry, points));
}

function pointSegmentDistanceSquared(point, start, end)
{
	const dx = end[0] - start[0];
	const dz = end[1] - start[1];
	const lengthSquared = dx * dx + dz * dz;
	const amount = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
		((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / lengthSquared
	));
	const closestX = start[0] + dx * amount;
	const closestZ = start[1] + dz * amount;
	const offsetX = point[0] - closestX;
	const offsetZ = point[1] - closestZ;
	return offsetX * offsetX + offsetZ * offsetZ;
}

function isNearBridge(points, segments, radiusSquared)
{
	return points.some((point) =>
		segments.some((segment) =>
			pointSegmentDistanceSquared(point, segment[0], segment[1]) <= radiusSquared
		)
	);
}

const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
if (!Array.isArray(source.features))
{
	throw new Error('The Third Mainland source map must contain GeoJSON features.');
}

const bridgeSegments = [];
source.features.forEach((feature) =>
{
	if (feature.properties?.name !== 'Third Mainland Bridge' ||
		feature.geometry?.type !== 'LineString' ||
		!Array.isArray(feature.geometry.coordinates))
	{
		return;
	}
	const points = [];
	collectCoordinates(feature.geometry.coordinates, points);
	for (let index = 1; index < points.length; index++)
	{
		bridgeSegments.push([points[index - 1], points[index]]);
	}
});
if (bridgeSegments.length === 0)
{
	throw new Error('No OSM Third Mainland Bridge line geometry was found.');
}

const radiusSquared = bufferMeters * bufferMeters;
const features = source.features.filter((feature) =>
{
	const properties = feature.properties || {};
	if (properties.name === 'Third Mainland Bridge' && properties.bridge === 'yes')
	{
		return true;
	}

	const points = [];
	collectCoordinates(feature.geometry && feature.geometry.coordinates, points);
	if (points.length === 0)
	{
		return false;
	}

	if (typeof properties.highway === 'string')
	{
		return isNearBridge(points, bridgeSegments, radiusSquared);
	}
	if (typeof properties.building === 'string')
	{
		const center = points.reduce((sum, point) =>
			[sum[0] + point[0] / points.length, sum[1] + point[1] / points.length],
			[0, 0]
		);
		return isNearBridge([center], bridgeSegments, radiusSquared);
	}

	const isPlace = typeof properties.name === 'string' ||
		typeof properties.amenity === 'string' ||
		typeof properties.shop === 'string' ||
		typeof properties.office === 'string' ||
		typeof properties.tourism === 'string';
	return isPlace && isNearBridge(points, bridgeSegments, radiusSquared);
});

if (features.length === 0)
{
	throw new Error('The playable Third Mainland corridor pack is empty.');
}

fs.writeFileSync(outputPath, JSON.stringify({
	type: 'FeatureCollection',
	source: 'OpenStreetMap contributors',
	license: 'ODbL-1.0',
	derived_from: 'third_mainland_bridge.geojson',
	corridor_buffer_meters: bufferMeters,
	features
}));

console.log(
	'Built Third Mainland playable map with ' + features.length + ' of ' +
	source.features.length + ' OSM features (' +
	(fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2) + ' MiB).'
);
