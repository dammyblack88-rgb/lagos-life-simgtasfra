import { Character } from '../characters/Character';
import { LagosCharacter } from '../characters/LagosCharacter';
import { GraphicsTier } from '../world/GraphicsTierManager';
import { LagosDistrict, LagosOSMData } from './RealLagosChunkBuilder';
import {
	CharacterModel,
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from './ProceduralHuman';
import {
	CityRegionManifest,
	GlobalIdentityOptions
} from './GlobalLifeSystem';
import {
	isLagosRoadGraphData,
	LagosRoadGraph
} from '../world/LagosTrafficManager';
import { World } from '../world/World';

export interface BootLagosOptions
{
	district?: LagosDistrict;
	mode?: 'dev' | 'ultra' | 'low' | 'medium' | 'high';
	identity?: GlobalIdentityOptions;
	offlineProcedural?: boolean;
}

interface CharacterManifest
{
	characters: string[];
}

function isRecord(value: unknown): value is { [key: string]: unknown }
{
	return typeof value === 'object' && value !== null;
}

function isMapCenter(value: unknown): value is { latitude: number; longitude: number }
{
	return isRecord(value) &&
		typeof value.latitude === 'number' && Number.isFinite(value.latitude) &&
		typeof value.longitude === 'number' && Number.isFinite(value.longitude);
}

function isDistrict(value: string): value is LagosDistrict
{
	return value === 'oshodi' || value === 'maryland' || value === 'surulere' ||
		value === 'third_mainland_bridge';
}

function getOptions(options: BootLagosOptions): {
	district: LagosDistrict;
	tier: GraphicsTier;
	offlineProcedural: boolean;
}
{
	const query = new URLSearchParams(window.location.search);
	const queryDistrict = query.get('district') || '';
	const district = options.district || (isDistrict(queryDistrict) ? queryDistrict : 'maryland');
	const mode = options.mode || query.get('mode') || 'medium';
	return {
		district,
		tier: mode === 'ultra' || mode === 'high' ?
			'Ultra PBR Mode' :
			mode === 'medium' ? 'Balanced Mode' : 'Dev Mode',
		offlineProcedural: options.offlineProcedural === undefined ?
			query.get('offline') !== '0' :
			options.offlineProcedural
	};
}

function loadMapData(district: LagosDistrict): Promise<LagosOSMData>
{
	const paths = [
		'/build/assets/map-data/' + district + '/map.json',
		'/build/assets/lagos/osm/' + district + '.json',
		'/public/data/lagos/osm/' + district + '.json'
	];
	const loadAt = (index: number): Promise<LagosOSMData> =>
		fetch(paths[index])
			.then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' while loading ' + district + ' OSM data.');
				}
				return response.json();
			})
			.then((data: unknown) =>
			{
				if (typeof data !== 'object' || data === null ||
					!Array.isArray((data as LagosOSMData).elements) ||
					typeof (data as LagosOSMData).source !== 'string' ||
					(data as LagosOSMData).source.indexOf('openstreetmap-') !== 0)
				{
					throw new Error('The saved ' + district + ' map pack is not verified OSM data.');
				}
				const mapData = data as LagosOSMData;
				const elements = mapData.elements.filter((element) => element.id > 0);
				if (!elements.some((element) =>
					typeof element.tags?.highway === 'string' &&
					Array.isArray(element.geometry) && element.geometry.length > 1
				))
				{
					throw new Error('The saved ' + district + ' OSM pack contains no road geometry.');
				}
				if (elements.length !== mapData.elements.length)
				{
					console.warn('Ignoring procedural placeholders in the ' + district + ' OSM map pack.');
				}
				return Object.assign({}, mapData, { elements });
			})
			.catch((error: Error) =>
			{
				if (index + 1 < paths.length)
				{
					return loadAt(index + 1);
				}
				throw error;
			});

	const loadPrimaryMap = loadPackGeoJSON(district).catch(() => loadAt(0));

	return loadPrimaryMap
		.catch((error: Error) =>
		{
			console.warn(
				'Using procedural Lagos geometry because no saved OSM map pack could be loaded.',
				error
			);
			return undefined;
		});
}

function loadPackGeoJSON(district: LagosDistrict): Promise<LagosOSMData>
{
	const fetchJSON = (path: string): Promise<unknown> =>
		fetch(path).then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status + ' while loading ' + path + '.');
			}
			return response.json();
		});

	return fetchJSON('/map_packs/manifest.json').then((manifest) =>
	{
		if (!isRecord(manifest) || manifest.data_source !== 'osm_verified' ||
			typeof manifest.attribution !== 'string' ||
			manifest.attribution.indexOf('OpenStreetMap') === -1 ||
			typeof manifest.license !== 'string' ||
			manifest.license.indexOf('ODbL') === -1 ||
			!isRecord(manifest.districts) ||
			!isRecord(manifest.districts[district]))
		{
			throw new Error('The local map-pack manifest is not verified OSM/ODbL data.');
		}

		const districtEntry = manifest.districts[district] as { [key: string]: unknown };
		if (!isMapCenter(districtEntry.center))
		{
			throw new Error('The local ' + district + ' OSM pack has no valid center.');
		}
		const center = districtEntry.center;
		const centerLatitude = center.latitude;
		const centerLongitude = center.longitude;
		const geoJSONPath = district === 'third_mainland_bridge' ?
			'/map_packs/third_mainland_bridge.playable.geojson' :
			'/map_packs/' + district + '.geojson';
		return fetchJSON(geoJSONPath).then((geojson) =>
		{
			if (!isRecord(geojson) || geojson.type !== 'FeatureCollection' ||
				!Array.isArray(geojson.features))
			{
				throw new Error('The local ' + district + ' OSM GeoJSON is not a feature collection.');
			}

			const elements = geojson.features.map((feature: unknown) =>
				convertPackFeature(feature)
			).filter((element) => element !== undefined);
			if (!elements.some((element) =>
				typeof element.tags?.highway === 'string' &&
				Array.isArray(element.geometry) && element.geometry.length > 1
			))
			{
				throw new Error('The local ' + district + ' OSM pack contains no road geometry.');
			}

			return {
				district,
				center: {
					latitude: centerLatitude,
					longitude: centerLongitude
				},
				source: 'openstreetmap-map-packs',
				elements
			};
		});
	});
}

function convertPackFeature(feature: unknown): LagosOSMData['elements'][number] | undefined
{
	if (!isRecord(feature) || !isRecord(feature.properties) ||
		!isRecord(feature.geometry) || typeof feature.geometry.type !== 'string')
	{
		return undefined;
	}

	const properties = feature.properties;
	const type = properties.element;
	const id = properties.id;
	if ((type !== 'node' && type !== 'way' && type !== 'relation') ||
		typeof id !== 'number' || !Number.isFinite(id) || id <= 0)
	{
		return undefined;
	}

	const tags: { [key: string]: string } = {};
	Object.keys(properties).forEach((key) =>
	{
		const value = properties[key];
		if (key !== 'element' && key !== 'id' && key !== 'map_layer' &&
			(typeof value === 'string' || typeof value === 'number'))
		{
			tags[key] = String(value);
		}
	});

	const coordinatesToPoints = (coordinates: unknown): Array<{ lat: number; lon: number }> =>
	{
		if (!Array.isArray(coordinates))
		{
			return [];
		}
		return coordinates.filter((coordinate: unknown) =>
		{
			return Array.isArray(coordinate) && coordinate.length >= 2 &&
				typeof coordinate[0] === 'number' && Number.isFinite(coordinate[0]) &&
				typeof coordinate[1] === 'number' && Number.isFinite(coordinate[1]);
		}).map((coordinate: number[]) => ({
			lat: coordinate[1],
			lon: coordinate[0]
		}));
	};

	if (feature.geometry.type === 'Point')
	{
		const points = coordinatesToPoints(feature.geometry.coordinates);
		return points.length === 0 ? undefined : {
			type,
			id,
			tags,
			lat: points[0].lat,
			lon: points[0].lon
		};
	}

	if (feature.geometry.type === 'LineString')
	{
		const geometry = coordinatesToPoints(feature.geometry.coordinates);
		return geometry.length < 2 ? undefined : { type, id, tags, geometry };
	}

	if (feature.geometry.type === 'Polygon')
	{
		const rings = feature.geometry.coordinates;
		const outerRing = Array.isArray(rings) ? rings[0] : undefined;
		const geometry = coordinatesToPoints(outerRing);
		return geometry.length < 3 ? undefined : {
			type,
			id,
			tags,
			...(type === 'relation' ?
				{ members: [{ type: 'way', role: 'outer', geometry }] } :
				{ geometry })
		};
	}
	return undefined;
}

function loadRoadGraph(
		district: LagosDistrict,
		mapData: LagosOSMData
): Promise<LagosRoadGraph | undefined>
{
	if (mapData === undefined || mapData.center === undefined || typeof mapData.source !== 'string')
	{
		return Promise.resolve(undefined);
	}

	const paths = [
		'/map_packs/' + district + '.road_graph.json',
		'/build/assets/map-data/' + district + '/road_graph.json'
	];
	const loadAt = (index: number): Promise<LagosRoadGraph> =>
		fetch(paths[index])
			.then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' while loading the ' + district + ' road graph.');
				}
				return response.json();
			})
			.then((data: unknown) =>
			{
				if (!isLagosRoadGraphData(data))
				{
					throw new Error('The saved ' + district + ' road graph is not a verified drive graph.');
				}
				return Object.assign({}, data, {
					source: mapData.source,
					center: mapData.center
				});
			})
			.catch((error: Error) =>
			{
				if (index + 1 < paths.length)
				{
					return loadAt(index + 1);
				}
				throw error;
			});
	return loadAt(0).catch((error: Error) =>
	{
		console.warn('No verified offline road graph was available; ambient traffic is disabled.', error);
		return undefined;
	});
}

function loadCharacterManifest(): Promise<string[]>
{
	return fetch('/build/assets/characters/manifest.json')
		.then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status + ' while loading the character manifest.');
			}
			return response.json();
		})
		.then((data: unknown) =>
		{
			if (typeof data !== 'object' || data === null ||
				!Array.isArray((data as CharacterManifest).characters))
			{
				throw new Error('The character manifest must contain a characters array.');
			}
			return (data as CharacterManifest).characters.filter((path) =>
				typeof path === 'string' &&
				/^(?:build\/assets\/characters\/|\/public\/models\/characters\/)[^/\\]+\.glb$/i.test(path)
			).sort((a, b) =>
				Number(/\/Xbot\.glb$/i.test(b)) - Number(/\/Xbot\.glb$/i.test(a))
			);
		})
		.catch((error: Error) =>
		{
			console.warn('No custom human GLB manifest was available; using procedural humans.', error);
			return [];
		});
}

function loadCityRegionManifest(): Promise<CityRegionManifest>
{
	return fetch('/public/MANIFEST/city-region-manifest.json')
		.then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status + ' while loading the city-region manifest.');
			}
			return response.json();
		})
		.then((data: unknown) =>
		{
			if (typeof data !== 'object' || data === null ||
				!Array.isArray((data as CityRegionManifest).countries) ||
				!Array.isArray((data as CityRegionManifest).life_paths))
			{
				throw new Error('The city-region manifest is missing countries or life_paths.');
			}
			return data as CityRegionManifest;
		});
}

function createPlayerModel(): CharacterModel
{
	return {
		scene: createProceduralHuman('Player', 0),
		animations: createLocomotionClips()
	};
}

function getPlayerStart(district: LagosDistrict, mapData?: LagosOSMData): {
	x: number;
	y: number;
	z: number;
}
{
	if (district !== 'third_mainland_bridge' || mapData === undefined ||
		mapData.center === undefined)
	{
		return { x: 64, y: LagosCharacter.standingHeight / 2, z: 64 };
	}

	const bridge = mapData.elements.filter((element) =>
		element.type === 'way' &&
		element.tags?.name === 'Third Mainland Bridge' &&
		element.tags?.bridge === 'yes' &&
		Array.isArray(element.geometry)
	)[0];
	if (bridge === undefined || !Array.isArray(bridge.geometry) ||
		bridge.geometry.length < 2)
	{
		return { x: 64, y: LagosCharacter.standingHeight / 2, z: 64 };
	}

	const northPoint = bridge.geometry.reduce((north, point) =>
		point.lat > north.lat ? point : north
	);
	const toWorld = (point: { lat: number; lon: number }): { x: number; z: number } =>
	({
		x: 64 + (point.lon - mapData.center.longitude) * 111320 *
			Math.cos(mapData.center.latitude * Math.PI / 180),
		z: 64 + (mapData.center.latitude - point.lat) * 111320
	});
	const endpoint = toWorld(northPoint);
	let nextPoint: { lat: number; lon: number } | undefined;
	let nearestDistanceSquared = Number.POSITIVE_INFINITY;
	bridge.geometry.forEach((point) =>
	{
		const projected = toWorld(point);
		const dx = projected.x - endpoint.x;
		const dz = projected.z - endpoint.z;
		const distanceSquared = dx * dx + dz * dz;
		if (distanceSquared > 1 && distanceSquared < nearestDistanceSquared)
		{
			nextPoint = point;
			nearestDistanceSquared = distanceSquared;
		}
	});
	if (nextPoint === undefined)
	{
		return {
			x: endpoint.x,
			y: 8.25 + LagosCharacter.standingHeight / 2,
			z: endpoint.z
		};
	}

	const next = toWorld(nextPoint);
	const directionX = next.x - endpoint.x;
	const directionZ = next.z - endpoint.z;
	const directionLength = Math.sqrt(directionX * directionX + directionZ * directionZ);
	return {
		x: endpoint.x + directionX / directionLength * 18,
		y: 8.25 + LagosCharacter.standingHeight / 2,
		z: endpoint.z + directionZ / directionLength * 18
	};
}

function spawnPlayer(world: World, model: CharacterModel, mapData?: LagosOSMData): void
{
	const player = new LagosCharacter({
		scene: model.scene,
		animations: withRequiredCharacterAnimations(model.animations)
	});
	player.name = 'Dare';
	player.userData.archetype = 'Player';
	const start = getPlayerStart(world.district, mapData);
	player.setPosition(start.x, start.y, start.z);
	world.graphicsTierManager.registerAdaptiveMaterials(player);
	world.add(player);
	player.takeControl();
}

export function bootLagos(options: BootLagosOptions = {}): Promise<World>
{
	const selected = getOptions(options);
	return Promise.all([
		loadMapData(selected.district),
		loadCharacterManifest(),
		loadCityRegionManifest()
	]).then((loaded) =>
	{
		const mapData = loaded[0];
		const characterPaths = loaded[1];
		const manifest = loaded[2];
		return loadRoadGraph(selected.district, mapData).then((roadGraph) =>
		{
			const world = new World(undefined, {
				district: selected.district,
				mapData,
				roadGraph,
				graphicsTier: selected.tier,
				offlineProcedural: selected.offlineProcedural,
				cityRegionManifest: manifest,
				globalIdentity: options.identity,
				suppressEmptyWorldWelcome: true
			});

			return new Promise<World>((resolve) =>
			{
				const fallback = (): void =>
				{
					world.lagosGameplayManager.notify(
						'Loaded ' + selected.district.charAt(0).toUpperCase() +
						selected.district.slice(1) + ' with procedural human fallback.'
					);
					spawnPlayer(world, createPlayerModel(), mapData);
					resolve(world);
				};

				if (characterPaths.length === 0)
				{
					fallback();
					return;
				}

				const playerPath = characterPaths.filter((path) =>
					/(?:^|\/)player_[^/]+\.glb$/i.test(path)
				)[0] || characterPaths[0];
				const npcPaths = characterPaths.filter((path) => path !== playerPath);
				world.lagosGLBLoader.load(
					playerPath,
					(gltf) =>
					{
						if (npcPaths.length > 0)
						{
							world.lagosGameplayManager.setNPCAssetPaths(npcPaths);
						}
						spawnPlayer(world, {
							scene: gltf.scene,
							animations: gltf.animations
						}, mapData);
						resolve(world);
					},
					(error) =>
					{
						console.error('Custom player GLB failed validation or loading.', error);
						world.lagosGameplayManager.notify('Custom human GLB failed; using procedural Dare.');
						fallback();
					},
					8000
				);
			});
		});
	});
}
