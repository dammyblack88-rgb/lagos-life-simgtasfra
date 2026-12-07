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
	const district = options.district || (isDistrict(queryDistrict) ? queryDistrict : 'oshodi');
	const mode = options.mode || query.get('mode') || 'low';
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

	return loadAt(0)
		.catch((error: Error) =>
		{
			console.warn('Using procedural Lagos geometry because no saved map pack could be loaded.', error);
			return undefined;
		});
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
		'/build/assets/map-data/' + district + '/road_graph.json',
		'/map_packs/' + district + '.road_graph.json'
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

function spawnPlayer(world: World, model: CharacterModel): void
{
	const player = new LagosCharacter({
		scene: model.scene,
		animations: withRequiredCharacterAnimations(model.animations)
	});
	player.name = 'Dare';
	player.userData.archetype = 'Player';
	player.setPosition(64, LagosCharacter.standingHeight / 2, 64);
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
					spawnPlayer(world, createPlayerModel());
					resolve(world);
				};

				if (characterPaths.length === 0)
				{
					fallback();
					return;
				}

				world.lagosGLBLoader.load(
					characterPaths[0],
					(gltf) =>
					{
						world.lagosGameplayManager.setNPCAssetPaths(characterPaths);
						spawnPlayer(world, {
							scene: gltf.scene,
							animations: gltf.animations
						});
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
