import * as THREE from 'three';
import * as CANNON from 'cannon';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { AssetInstanceTransform, WorldAssetCollision } from '../world/AssetLoader';
import { ChunkAssetEnqueuer, ChunkAssetPriority, ChunkCoordinates, SmartChunkQueue } from '../world/SmartChunkQueue';
import { World } from '../world/World';
import {
	OfflineLagosMapPack,
	OfflineMapElement,
	OfflineMapInspector,
	OfflineMapLocation
} from './OfflineMapInspector';
import { IUpdatable } from '../interfaces/IUpdatable';
import { GeographicBounds, LagosMapTiles, SatelliteMosaic } from './LagosMapTiles';
import { CreatorStudioSite } from '../world/CreatorStudioTypes';

export type LagosDistrict = 'oshodi' | 'maryland' | 'surulere' | 'third_mainland_bridge';

type OSMPoint = { lat: number; lon: number };
type OSMWay = OfflineMapElement;

export interface LagosOSMData extends OfflineLagosMapPack {}

interface ProjectedPoint
{
	x: number;
	z: number;
}

interface RoadSegment
{
	start: ProjectedPoint;
	end: ProjectedPoint;
	width: number;
	elevated: boolean;
	name?: string;
	highway: string;
	lanes?: number;
	oneway?: 1 | -1;
}

interface BuildingFootprint
{
	center: ProjectedPoint;
	width: number;
	depth: number;
	height: number;
	variant: number;
	points: ProjectedPoint[];
	name?: string;
	amenity?: string;
	buildingType?: string;
	shop?: string;
	address?: string;
}

interface BusStop
{
	position: ProjectedPoint;
	name?: string;
}

interface NamedPlace
{
	position: ProjectedPoint;
	name: string;
	category: string;
}

export interface LagosRobberySite
{
	id: string;
	name: string;
	kind: LagosBusinessKind;
	source: 'osm' | 'procedural';
	position: ProjectedPoint;
	width: number;
	depth: number;
	rotation: number;
	elevation: number;
}

interface ChunkContent
{
	roads: RoadSegment[];
	buildings: BuildingFootprint[];
	busStops: BusStop[];
	namedPlaces: NamedPlace[];
	robberySites: LagosRobberySite[];
}

interface GroundChunkResource
{
	mesh: THREE.Mesh;
	geometry: THREE.BufferGeometry;
	devMaterial: THREE.MeshBasicMaterial;
	ultraMaterial: THREE.MeshStandardMaterial;
	collider: CANNON.Body;
	texture: THREE.Texture;
	texturePriority: number;
}

interface DistrictCenter
{
	latitude: number;
	longitude: number;
}

type LagosBusinessKind = 'bank' | 'atm' | 'pos' | 'shop';

interface RoadsideBusinessLocation
{
	position: ProjectedPoint;
	rotation: number;
	elevation: number;
}

interface LagoonBoat
{
	chunkKey: string;
	mesh: THREE.Group;
	centerX: number;
	centerZ: number;
	travelLength: number;
	lateralOffset: number;
	progress: number;
	travelsAlongZ: boolean;
}

interface MarketAnchor
{
	position: ProjectedPoint;
	rotationY: number;
	scale: number;
	chunkKey: string;
	name: string;
}

interface MarketAnchorBounds
{
	minX: number;
	maxX: number;
	minZ: number;
	maxZ: number;
}

interface ManifestCollisionTarget
{
	x: number;
	z: number;
	chunkKey: string;
}

const districtCenters: { [district: string]: DistrictCenter } = {
	oshodi: { latitude: 6.5568, longitude: 3.3488 },
	maryland: { latitude: 6.5712865, longitude: 3.3645255 },
	surulere: { latitude: 6.4972, longitude: 3.3614 },
	third_mainland_bridge: { latitude: 6.4955, longitude: 3.3985 }
};

export class RealLagosChunkBuilder implements IUpdatable
{
	public updateOrder: number = 10;

	private static readonly chunkSize: number = 128;
	private static readonly terrainSegments: number = 16;
	private static elevationWarningShown: boolean = false;
	private static satelliteWarningShown: boolean = false;
	private static offlineGroundWarningShown: boolean = false;
	private world: World;
	private district: LagosDistrict;
	private mapData: LagosOSMData;
	private offlineProcedural: boolean;
	private mapInspector: OfflineMapInspector;
	private chunkContents: { [key: string]: ChunkContent } = {};
	private collisionBodies: { [key: string]: CANNON.Body[] } = {};
	private marketAnchor: MarketAnchor | undefined;
	private marketAnchorColliders: { [key: string]: CANNON.Body } = {};
	private groundChunks: { [key: string]: GroundChunkResource } = {};
	private groundTilePaths: { [key: string]: string } = {};
	private waterTexture: THREE.CanvasTexture;
	private waterOffset: number = 0;
	private lagoonBoats: LagoonBoat[] = [];
	private lagoonBoatHullGeometry: THREE.BoxGeometry;
	private lagoonBoatBowGeometry: THREE.ConeGeometry;
	private lagoonBoatCabinGeometry: THREE.BoxGeometry;
	private lagoonBoatHullMaterial: THREE.MeshStandardMaterial;
	private lagoonBoatCabinMaterial: THREE.MeshStandardMaterial;
	private asphalt: THREE.MeshStandardMaterial;
	private devAsphalt: THREE.MeshBasicMaterial;
	private concrete: THREE.MeshStandardMaterial;
	private devConcrete: THREE.MeshBasicMaterial;
	private buildingBatchConcrete: THREE.MeshStandardMaterial;
	private devBuildingBatchConcrete: THREE.MeshBasicMaterial;
	private buildingMaterials: THREE.MeshStandardMaterial[] = [];
	private devBuildingMaterials: THREE.MeshBasicMaterial[] = [];
	private windowGeometry: THREE.BoxGeometry;
	private balconyGeometry: THREE.BoxGeometry;
	private balconyGrilleGeometry: THREE.BoxGeometry;
	private rooftopTankGeometry: THREE.CylinderGeometry;
	private rooftopTankLidGeometry: THREE.CylinderGeometry;
	private utilityPoleGeometry: THREE.CylinderGeometry;
	private marketUmbrellaGeometry: THREE.ConeGeometry;
	private marketUmbrellaPoleGeometry: THREE.CylinderGeometry;
	private billboardPostGeometry: THREE.BoxGeometry;
	private billboardBoardGeometry: THREE.BoxGeometry;
	private billboardPosterGeometry: THREE.PlaneGeometry;
	private shopSignGeometry: THREE.PlaneGeometry;
	private streetSignGeometry: THREE.PlaneGeometry;
	private gantryPostGeometry: THREE.BoxGeometry;
	private gantryBeamGeometry: THREE.BoxGeometry;
	private gantryBraceGeometry: THREE.BoxGeometry;
	private gantryBoardGeometry: THREE.BoxGeometry;
	private gantryLabelGeometry: THREE.BufferGeometry;
	private windowMaterial: THREE.MeshStandardMaterial;
	private devWindowMaterial: THREE.MeshBasicMaterial;
	private balconyGrilleMaterial: THREE.MeshStandardMaterial;
	private devBalconyGrilleMaterial: THREE.MeshBasicMaterial;
	private shopSignMaterial: THREE.MeshBasicMaterial;
	private gantrySteelMaterial: THREE.MeshStandardMaterial;
	private gantryBoardMaterial: THREE.MeshBasicMaterial;
	private gantryLabelMaterial: THREE.MeshBasicMaterial;
	private directionalSignAtlas: THREE.CanvasTexture;
	private billboardPosterMaterials: THREE.MeshBasicMaterial[] = [];
	private rooftopTankMaterial: THREE.MeshStandardMaterial;
	private devRooftopTankMaterial: THREE.MeshBasicMaterial;
	private marketUmbrellaMaterial: THREE.MeshBasicMaterial;
	private marketUmbrellaPoleMaterial: THREE.MeshBasicMaterial;
	private billboardPostMaterial: THREE.MeshBasicMaterial;
	private billboardBoardMaterial: THREE.MeshBasicMaterial;
	private whiteMarking: THREE.MeshBasicMaterial;
	private yellowMarking: THREE.MeshBasicMaterial;
	private barrierBlack: THREE.MeshBasicMaterial;
	private barrierWhite: THREE.MeshBasicMaterial;
	private lampMaterial: THREE.MeshStandardMaterial;
	private devLampMaterial: THREE.MeshBasicMaterial;
	private lampPoolMaterial: THREE.MeshBasicMaterial;
	private roofTerracotta: THREE.MeshStandardMaterial;
	private roofMetal: THREE.MeshStandardMaterial;
	private shopfrontMaterial: THREE.MeshStandardMaterial;
	private businessGeometry: THREE.BoxGeometry;
	private businessSignGeometry: THREE.PlaneGeometry;
	private businessBodyMaterials: { [kind: string]: THREE.MeshStandardMaterial } = {};
	private businessRoofMaterials: { [kind: string]: THREE.MeshStandardMaterial } = {};
	private businessSignMaterials: { [kind: string]: THREE.MeshBasicMaterial } = {};
	private marylandGeneratorLoader: GLTFLoader;
	private marylandGeneratorModel: THREE.Group;
	private marylandGeneratorLoadStarted: boolean = false;
	private marylandGeneratorLoadCallbacks: (() => void)[] = [];
	private marylandGeneratorOwnedCount: number = 0;

	constructor(
		world: World,
		district: LagosDistrict,
		mapData?: LagosOSMData,
		offlineProcedural: boolean = false
	)
	{
		this.world = world;
		this.district = district;
		this.mapData = mapData;
		this.offlineProcedural = offlineProcedural;
		this.marylandGeneratorLoader = new GLTFLoader();
		this.mapInspector = mapData === undefined ? undefined : new OfflineMapInspector(mapData);
		if (mapData !== undefined && Array.isArray(mapData.groundTiles))
		{
			mapData.groundTiles.forEach((tile) =>
			{
				if (typeof tile.chunkX === 'number' && typeof tile.chunkZ === 'number' &&
					typeof tile.path === 'string')
				{
					this.groundTilePaths[tile.chunkX + ',' + tile.chunkZ] = tile.path;
				}
			});
		}

		this.asphalt = new THREE.MeshStandardMaterial({
			color: 0x45484b,
			map: world.surfaceTextures.asphalt,
			normalMap: world.surfaceTextures.asphaltNormal,
			roughnessMap: world.surfaceTextures.asphaltRoughness,
			normalScale: new THREE.Vector2(0.28, 0.28),
			roughness: 0.88,
			metalness: 0
		});
		this.devAsphalt = new THREE.MeshBasicMaterial({
			color: 0x777777,
			map: world.surfaceTextures.asphalt
		});
		this.concrete = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete,
			normalMap: world.surfaceTextures.concreteNormal,
			roughnessMap: world.surfaceTextures.concreteRoughness,
			normalScale: new THREE.Vector2(0.22, 0.22),
			roughness: 0.94
		});
		this.devConcrete = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete
		});
		this.buildingBatchConcrete = this.concrete.clone();
		this.devBuildingBatchConcrete = this.devConcrete.clone();
		this.windowGeometry = new THREE.BoxGeometry(1, 1, 0.08);
		this.balconyGeometry = new THREE.BoxGeometry(1, 0.12, 0.55);
		this.balconyGrilleGeometry = new THREE.BoxGeometry(1, 1, 1);
		this.rooftopTankGeometry = new THREE.CylinderGeometry(0.55, 0.65, 1.25, 8);
		this.rooftopTankLidGeometry = new THREE.CylinderGeometry(0.57, 0.57, 0.07, 8);
		this.utilityPoleGeometry = new THREE.CylinderGeometry(0.09, 0.13, 6.4, 5);
		this.marketUmbrellaGeometry = new THREE.ConeGeometry(1.35, 0.55, 8);
		this.marketUmbrellaPoleGeometry = new THREE.CylinderGeometry(0.035, 0.05, 2.65, 5);
		this.billboardPostGeometry = new THREE.BoxGeometry(0.22, 4.1, 0.22);
		this.billboardBoardGeometry = new THREE.BoxGeometry(7.2, 3.65, 0.18);
		this.billboardPosterGeometry = new THREE.PlaneGeometry(6.95, 3.42);
		this.shopSignGeometry = new THREE.PlaneGeometry(1, 0.34);
		this.gantryPostGeometry = new THREE.BoxGeometry(0.2, 7.2, 0.2);
		this.gantryBeamGeometry = new THREE.BoxGeometry(1, 0.24, 0.24);
		this.gantryBraceGeometry = new THREE.BoxGeometry(1, 0.12, 0.12);
		this.gantryBoardGeometry = new THREE.BoxGeometry(11.8, 1.25, 0.18);
		this.gantryLabelGeometry = this.createDirectionalSignLabelGeometry();
		this.directionalSignAtlas = this.createDirectionalSignAtlas();
		this.gantrySteelMaterial = new THREE.MeshStandardMaterial({
			color: 0x626765,
			metalness: 0.48,
			roughness: 0.66
		});
		this.gantryBoardMaterial = new THREE.MeshBasicMaterial({ color: 0x075536 });
		this.gantryLabelMaterial = new THREE.MeshBasicMaterial({
			map: this.directionalSignAtlas,
			side: THREE.FrontSide
		});
		this.billboardPosterMaterials = [0, 1, 2, 3, 4].map((variant) =>
			new THREE.MeshBasicMaterial({
				map: this.createRoadsideBillboardTexture(variant),
				side: THREE.DoubleSide
			})
		);
		this.streetSignGeometry = new THREE.PlaneGeometry(1.65, 0.42);
		this.windowMaterial = new THREE.MeshStandardMaterial({
			color: 0x385968,
			roughness: 0.28,
			metalness: 0.12,
			emissive: 0x14212a,
			emissiveIntensity: 0.18
		});
		this.devWindowMaterial = new THREE.MeshBasicMaterial({ color: 0x385968 });
		this.balconyGrilleMaterial = new THREE.MeshStandardMaterial({
			color: 0x292f30,
			metalness: 0.32,
			roughness: 0.72
		});
		this.devBalconyGrilleMaterial = new THREE.MeshBasicMaterial({ color: 0x292f30 });
		this.rooftopTankMaterial = new THREE.MeshStandardMaterial({
			color: 0x292d2b,
			roughness: 0.78
		});
		this.devRooftopTankMaterial = new THREE.MeshBasicMaterial({ color: 0x292d2b });
		this.marketUmbrellaMaterial = new THREE.MeshBasicMaterial({
			color: 0xd49a38,
			side: THREE.DoubleSide
		});
		this.marketUmbrellaPoleMaterial = new THREE.MeshBasicMaterial({ color: 0x453c32 });
		this.billboardPostMaterial = new THREE.MeshBasicMaterial({ color: 0x505555 });
		this.billboardBoardMaterial = new THREE.MeshBasicMaterial({ color: 0x101b20 });
		this.whiteMarking = new THREE.MeshBasicMaterial({
			color: 0xd9d3c4,
			transparent: true,
			opacity: 0.76,
			depthWrite: false
		});
		this.yellowMarking = new THREE.MeshBasicMaterial({
			color: 0xb99a55,
			transparent: true,
			opacity: 0.72,
			depthWrite: false
		});
		this.barrierBlack = new THREE.MeshBasicMaterial({ color: 0x171818 });
		this.barrierWhite = new THREE.MeshBasicMaterial({ color: 0xe2dfd3 });
		this.lampMaterial = new THREE.MeshStandardMaterial({
			color: 0xffc56d,
			emissive: 0xff8a30,
			emissiveIntensity: 1.2
		});
		this.devLampMaterial = new THREE.MeshBasicMaterial({ color: 0xffc56d });
		this.lampPoolMaterial = new THREE.MeshBasicMaterial({
			map: RealLagosChunkBuilder.createLampPoolTexture(),
			color: 0xffb257,
			transparent: true,
			opacity: 0.5,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			fog: false,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -2
		});
		this.roofTerracotta = new THREE.MeshStandardMaterial({
			color: 0x8e4d32,
			map: world.surfaceTextures.roofTerracotta,
			normalMap: world.surfaceTextures.concreteNormal,
			roughnessMap: world.surfaceTextures.concreteRoughness,
			roughness: 0.88
		});
		this.roofMetal = new THREE.MeshStandardMaterial({
			color: 0x4c5960,
			map: world.surfaceTextures.roofMetal,
			normalMap: world.surfaceTextures.concreteNormal,
			roughnessMap: world.surfaceTextures.concreteRoughness,
			roughness: 0.74,
			metalness: 0.08
		});
		this.shopfrontMaterial = new THREE.MeshStandardMaterial({
			color: 0x263e42,
			metalness: 0.12,
			roughness: 0.34
		});
		this.shopSignMaterial = new THREE.MeshBasicMaterial({
			map: this.createMapLabel(
				'MAMA TITI STORES\nPROVISIONS / AIRTIME / POS',
				'#28574c',
				512,
				128
			),
			side: THREE.DoubleSide
		});
		this.businessGeometry = new THREE.BoxGeometry(1, 1, 1);
		this.businessSignGeometry = new THREE.PlaneGeometry(1, 1);
		const businessStyles: { [kind: string]: {
			body: number;
			roof: number;
			sign: string;
			label: string;
		} } = {
			pos: { body: 0xc98d36, roof: 0x39464a, sign: '#81551d', label: 'POS\nPAYMENTS' },
			atm: { body: 0x506875, roof: 0x273b4a, sign: '#173c57', label: 'ATM\nCASH POINT' },
			bank: { body: 0xb9b5a7, roof: 0x47535a, sign: '#0c633e', label: 'COMMERCIAL\nBANK' },
			shop: { body: 0xb2824f, roof: 0x42635e, sign: '#8a3c20', label: 'CORNER\nSHOP' }
		};
		Object.keys(businessStyles).forEach((kind) =>
		{
			const style = businessStyles[kind];
			const signTexture = this.createMapLabel(style.label, style.sign, 256, 128);
			this.businessBodyMaterials[kind] = new THREE.MeshStandardMaterial({
				color: style.body,
				roughness: 0.86
			});
			this.businessRoofMaterials[kind] = new THREE.MeshStandardMaterial({
				color: style.roof,
				roughness: 0.74
			});
			this.businessSignMaterials[kind] = new THREE.MeshBasicMaterial({
				map: signTexture,
				side: THREE.DoubleSide
			});
			world.sky.csm.setupMaterial(this.businessBodyMaterials[kind]);
			world.sky.csm.setupMaterial(this.businessRoofMaterials[kind]);
		});
		this.waterTexture = this.createWaterTexture();
		this.lagoonBoatHullGeometry = new THREE.BoxGeometry(4.2, 0.32, 1.15);
		this.lagoonBoatBowGeometry = new THREE.ConeGeometry(0.58, 0.9, 5);
		this.lagoonBoatCabinGeometry = new THREE.BoxGeometry(1.1, 0.62, 0.86);
		this.lagoonBoatHullMaterial = new THREE.MeshStandardMaterial({
			color: 0x735033,
			roughness: 0.84
		});
		this.lagoonBoatCabinMaterial = new THREE.MeshStandardMaterial({
			color: 0x344c50,
			roughness: 0.76
		});
		world.sky.csm.setupMaterial(this.lagoonBoatHullMaterial);
		world.sky.csm.setupMaterial(this.lagoonBoatCabinMaterial);

		const colors = [0x9b8a73, 0x988875, 0xa08f7b, 0x948571, 0x9d8d78];
		colors.forEach((color) =>
		{
			this.buildingMaterials.push(new THREE.MeshStandardMaterial({
				color,
				map: world.surfaceTextures.facade,
				normalMap: world.surfaceTextures.facadeNormal,
				roughnessMap: world.surfaceTextures.facadeRoughness,
				normalScale: new THREE.Vector2(0.16, 0.16),
				roughness: 0.9,
				metalness: 0
			}));
			this.devBuildingMaterials.push(new THREE.MeshBasicMaterial({
				color,
				map: world.surfaceTextures.facade
			}));
		});

		const queue: SmartChunkQueue = world.smartChunkQueue;
		[
			this.asphalt,
			this.devAsphalt,
			this.concrete,
			this.devConcrete,
			this.buildingBatchConcrete,
			this.devBuildingBatchConcrete,
			this.windowMaterial,
			this.devWindowMaterial,
			this.windowGeometry,
			this.balconyGeometry,
			this.balconyGrilleGeometry,
			this.rooftopTankGeometry,
			this.rooftopTankLidGeometry,
			this.utilityPoleGeometry,
			this.marketUmbrellaGeometry,
			this.marketUmbrellaPoleGeometry,
			this.billboardPostGeometry,
			this.billboardBoardGeometry,
			this.billboardPosterGeometry,
			this.shopSignGeometry,
			this.streetSignGeometry,
			this.gantryPostGeometry,
			this.gantryBeamGeometry,
			this.gantryBraceGeometry,
			this.gantryBoardGeometry,
			this.gantryLabelGeometry,
			this.gantrySteelMaterial,
			this.gantryBoardMaterial,
			this.gantryLabelMaterial,
			this.whiteMarking,
			this.yellowMarking,
			this.barrierBlack,
			this.barrierWhite,
			this.lampMaterial,
			this.devLampMaterial,
			this.roofTerracotta,
			this.roofMetal,
			this.shopfrontMaterial,
			this.balconyGrilleMaterial,
			this.devBalconyGrilleMaterial,
			this.shopSignMaterial,
			this.waterTexture
		].concat(this.buildingMaterials, this.devBuildingMaterials).forEach((material) =>
		{
			queue.registerPersistentResource(material);
		});
		this.billboardPosterMaterials.forEach((material) =>
		{
			queue.registerPersistentResource(material);
			if (material.map !== null)
			{
				queue.registerPersistentResource(material.map);
			}
		});
		[
			this.lagoonBoatHullGeometry,
			this.lagoonBoatBowGeometry,
			this.lagoonBoatCabinGeometry,
			this.lagoonBoatHullMaterial,
			this.lagoonBoatCabinMaterial
		].forEach((resource) => queue.registerPersistentResource(resource));
		if (this.shopSignMaterial.map !== null)
		{
			queue.registerPersistentResource(this.shopSignMaterial.map);
		}
		queue.registerPersistentResource(this.directionalSignAtlas);
		queue.registerPersistentResource(this.rooftopTankMaterial);
		queue.registerPersistentResource(this.devRooftopTankMaterial);
		queue.registerPersistentResource(this.marketUmbrellaMaterial);
		queue.registerPersistentResource(this.marketUmbrellaPoleMaterial);
		queue.registerPersistentResource(this.billboardPostMaterial);
		queue.registerPersistentResource(this.billboardBoardMaterial);
		queue.registerPersistentResource(this.lampPoolMaterial);
		if (this.lampPoolMaterial.map !== null)
		{
			queue.registerPersistentResource(this.lampPoolMaterial.map);
		}
		queue.registerPersistentResource(this.businessGeometry);
		queue.registerPersistentResource(this.businessSignGeometry);
		Object.keys(this.businessBodyMaterials).forEach((kind) =>
		{
			queue.registerPersistentResource(this.businessBodyMaterials[kind]);
			queue.registerPersistentResource(this.businessRoofMaterials[kind]);
			queue.registerPersistentResource(this.businessSignMaterials[kind]);
			const signMap = this.businessSignMaterials[kind].map;
			if (signMap !== null)
			{
				queue.registerPersistentResource(signMap);
			}
		});
		world.graphicsTierManager.registerWetSurfaceMaterial(this.asphalt);
		world.sky.csm.setupMaterial(this.asphalt);
		world.sky.csm.setupMaterial(this.gantrySteelMaterial);
		world.sky.csm.setupMaterial(this.concrete);
		world.sky.csm.setupMaterial(this.buildingBatchConcrete);
		this.buildingMaterials.forEach((material) => world.sky.csm.setupMaterial(material));
		world.sky.csm.setupMaterial(this.roofTerracotta);
		world.sky.csm.setupMaterial(this.roofMetal);
		world.sky.csm.setupMaterial(this.balconyGrilleMaterial);
		if (district === 'third_mainland_bridge')
		{
			world.registerUpdatable(this);
		}
		if (mapData !== undefined)
		{
			this.indexOSMData(mapData);
		}
	}

	public update(timeStep: number): void
	{
		this.waterOffset = (this.waterOffset + timeStep * 0.006) % 1;
		this.waterTexture.offset.x = this.waterOffset;
		this.waterTexture.offset.y = this.waterOffset * 0.35;
		this.lagoonBoats.forEach((boat) =>
		{
			boat.progress = (boat.progress + timeStep * 0.012) % 1;
			const along = (boat.progress - 0.5) * boat.travelLength;
			if (boat.travelsAlongZ)
			{
				boat.mesh.position.set(
					boat.centerX + boat.lateralOffset,
					0.16,
					boat.centerZ + along
				);
			}
			else
			{
				boat.mesh.position.set(
					boat.centerX + along,
					0.16,
					boat.centerZ + boat.lateralOffset
				);
			}
		});
	}

	public get hasOSMData(): boolean
	{
		return this.mapData !== undefined &&
			typeof this.mapData.source === 'string' &&
			this.mapData.source.indexOf('openstreetmap-') === 0;
	}

	public get hasMapData(): boolean
	{
		return this.mapData !== undefined && this.mapData.elements.length > 0;
	}

	public getMapInspector(): OfflineMapInspector
	{
		if (this.mapInspector === undefined)
		{
			throw new Error('Offline map inspector is unavailable because this district has no map pack.');
		}
		return this.mapInspector;
	}

	public inspectLocationAtWorld(x: number, z: number): OfflineMapLocation
	{
		return this.mapInspector === undefined ?
			{ streetName: 'Unnamed street', landmarkName: 'No named landmark nearby' } :
			this.mapInspector.inspectWorldPosition(x, z);
	}

	public getNearbyRobberySite(
		x: number,
		z: number,
		maxDistance: number
	): LagosRobberySite | undefined
	{
		const chunk = this.chunkForPoint({ x, z });
		let nearest: LagosRobberySite | undefined;
		let nearestDistance = maxDistance;
		for (let offsetX = -1; offsetX <= 1; offsetX++)
		{
			for (let offsetZ = -1; offsetZ <= 1; offsetZ++)
			{
				const key = (chunk.x + offsetX) + ',' + (chunk.z + offsetZ);
				const content = this.chunkContents[key];
				if (content === undefined)
				{
					continue;
				}
				content.robberySites.forEach((site) =>
				{
					const dx = Math.max(0, Math.abs(x - site.position.x) - site.width * 0.5);
					const dz = Math.max(0, Math.abs(z - site.position.z) - site.depth * 0.5);
					const distance = Math.sqrt(dx * dx + dz * dz);
					if (distance < nearestDistance)
					{
						nearest = site;
						nearestDistance = distance;
					}
				});
			}
		}
		return nearest;
	}

	public getCreatorStudioSites(): CreatorStudioSite[]
	{
		const sites: CreatorStudioSite[] = [];
		Object.keys(this.chunkContents).forEach((key) =>
		{
			this.chunkContents[key].robberySites.forEach((site) =>
			{
				if (site.kind === 'shop')
				{
					sites.push({
						id: site.id,
						name: site.name,
						kind: 'shop',
						position: { x: site.position.x, z: site.position.z },
						width: site.width,
						depth: site.depth,
						rotation: site.rotation,
						elevation: site.elevation
					});
				}
			});
		});
		return sites.sort((first, second) => first.id.localeCompare(second.id));
	}

	public loadChunk(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer
	): void
	{
		const content = this.getChunkContent(chunk.key);
		this.ensureProceduralBusinesses(chunk, content);
		const bodies: CANNON.Body[] = [];
		this.collisionBodies[chunk.key] = bodies;
		this.enqueueGround(chunk, root, enqueue, bodies, content);

		if (content.roads.length === 0 && content.buildings.length === 0 &&
			content.busStops.length === 0 && content.namedPlaces.length === 0)
		{
			this.buildProceduralFallback(chunk, root, enqueue, bodies);
			this.enqueueProceduralBusinesses(chunk, root, enqueue, content.robberySites);
			return;
		}

		const roads = content.roads.slice();
		if (chunk.x === 0 && chunk.z === 0 && !this.hasRoadNearSpawn(roads))
		{
			roads.push({
				start: { x: 32, z: 64 },
				end: { x: 96, z: 64 },
				width: 8,
				elevated: false,
				highway: 'primary'
			});
		}
		roads.forEach((road) =>
		{
			this.enqueueRoad(chunk, enqueue, bodies, road);
		});
		this.enqueueRoadVisuals(chunk, root, enqueue, roads);
		this.enqueueStreetSigns(chunk, root, enqueue, roads);
		this.enqueueBusShelters(chunk, root, enqueue, roads, content.busStops);
		this.enqueueNamedPlaceSigns(chunk, root, enqueue, content.namedPlaces);
		this.enqueueDirectionalSigns(chunk, root, enqueue, roads);
		this.enqueuePoliceBooth(chunk, root, enqueue, roads);
		this.enqueueBlackStallionBillboard(chunk, root, enqueue, roads);
		content.buildings.forEach((building) =>
		{
			this.enqueueBuilding(enqueue, bodies, building);
		});
		this.enqueueBuildingBatch(chunk, root, enqueue, content.buildings);
		this.enqueueBuildingPlaques(chunk, root, enqueue, content.buildings);
		this.enqueueBuildingFacades(chunk, root, enqueue, content.buildings);
		this.enqueueMarylandGenerators(chunk, root, enqueue, content.buildings);
		this.enqueueProceduralBusinesses(chunk, root, enqueue, content.robberySites);
	}

	public setMarylandGeneratorOwnedCount(count: number): void
	{
		if (this.district !== 'maryland')
		{
			return;
		}
		this.marylandGeneratorOwnedCount = Math.max(0, Math.floor(count));
		this.world.graphicsWorld.traverse((object) =>
		{
			if (object.name === 'Maryland_Generator_Indicator')
			{
				object.visible = this.marylandGeneratorOwnedCount > 0;
			}
		});
	}

	public enqueueImportedAssetModels(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer
	): void
	{
		if (!this.world.assetLoader.isReady || root.userData.importedAssetModelsQueued === true)
		{
			return;
		}
		root.userData.importedAssetModelsQueued = true;
		enqueue(ChunkAssetPriority.StreetFurniture, () =>
		{
			if (root.getObjectByName('Imported_Lagos_Chunk_Models') !== undefined)
			{
				return;
			}

			const imported = new THREE.Group();
			imported.name = 'Imported_Lagos_Chunk_Models';
			const roads = this.getRoadsForAssetModels(chunk);
			const poleModel = this.world.assetLoader.getLoadedAssetIdByTag(
				'street_props',
				['pole']
			);
			if (poleModel !== undefined)
			{
				this.removeChunkVisual(root, 'Utility_Poles_Fallback');
				this.removeChunkVisual(root, 'Utility_Wires_Fallback');
				this.addUtilityAssetModels(imported, chunk, roads, poleModel);
			}
			const medianModel = this.world.assetLoader.getLoadedAssetIdByTag(
				'roads',
				['median']
			);
			if (medianModel !== undefined)
			{
				this.removeChunkVisual(root, 'Road_Median_Fallback');
				this.addRoadMedianAssetModels(imported, chunk, roads, medianModel);
			}
			this.queueManifestChunkAsset(
				imported,
				root,
				chunk,
				roads,
				'markets',
				['market', 'stall'],
				'Roadside_Market',
				5,
				0.65,
				'roadside'
			);
			this.addMarketAnchorAsset(imported, root, chunk);
			this.queueManifestChunkAsset(
				imported,
				root,
				chunk,
				roads,
				'incidents',
				['pothole', 'accident', 'breakdown'],
				'Road_Incident',
				7,
				0.85,
				'lane'
			);
			if (this.district === 'maryland' || this.district === 'oshodi' ||
				this.district === 'third_mainland_bridge')
			{
				this.queueManifestChunkAsset(
					imported,
					root,
					chunk,
					roads,
					'water',
					['flood', 'water', 'lagoon'],
					'Flood_Water_Patch',
					11,
					0.55,
					'roadside'
				);
			}
			this.queueManifestChunkAsset(
				imported,
				root,
				chunk,
				roads,
				'buildings',
				['bungalow', 'house', 'shop', 'building'],
				'Lagos_Building_Asset',
				19,
				0.55,
				'building'
			);
			this.queueManifestChunkAsset(
				imported,
				root,
				chunk,
				roads,
				'district_chunks',
				['chunk', 'district', 'terrain'],
				'District_Chunk_Asset',
				31,
				1,
				'chunk'
			);
			root.add(imported);
		});
	}

	public unloadChunk(chunk: ChunkCoordinates): void
	{
		const bodies = this.collisionBodies[chunk.key] || [];
		bodies.forEach((body) => this.world.physicsWorld.remove(body));
		delete this.collisionBodies[chunk.key];
		delete this.marketAnchorColliders[chunk.key];
		delete this.groundChunks[chunk.key];
		this.lagoonBoats = this.lagoonBoats.filter((boat) =>
			boat.chunkKey !== chunk.key
		);
	}

	private getRoadsForAssetModels(chunk: ChunkCoordinates): RoadSegment[]
	{
		const content = this.getChunkContent(chunk.key);
		if (content.roads.length === 0 && content.buildings.length === 0 &&
			content.busStops.length === 0 && content.namedPlaces.length === 0)
		{
			return this.getFallbackRoads(chunk);
		}

		const roads = content.roads.slice();
		if (chunk.x === 0 && chunk.z === 0 && !this.hasRoadNearSpawn(roads))
		{
			roads.push({
				start: { x: 32, z: 64 },
				end: { x: 96, z: 64 },
				width: 8,
				elevated: false,
				highway: 'primary'
			});
		}
		return roads;
	}

	private addUtilityAssetModels(
		parent: THREE.Group,
		chunk: ChunkCoordinates,
		roads: RoadSegment[],
		modelId: string
	): void
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const poles: AssetInstanceTransform[] = [];
		const wireVertices: number[] = [];
		const placedPositions: THREE.Vector3[] = [];
		roads.forEach((road) =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const length = Math.sqrt(dx * dx + dz * dz);
			if (road.elevated || road.width > 14 || length < 20)
			{
				return;
			}

			const normalX = -dz / length;
			const normalZ = dx / length;
			[-1, 1].forEach((side) =>
			{
				const offset = side * (road.width / 2 + 2.4);
				const wirePositions: THREE.Vector3[] = [];
				for (let distance = 17.5; distance < length - 4; distance += 35)
				{
					const along = distance / length;
					const position = new THREE.Vector3(
						road.start.x + dx * along + normalX * offset - chunk.x * size,
						0,
						road.start.z + dz * along + normalZ * offset - chunk.z * size
					);
					if (position.x < 1 || position.x > size - 1 ||
						position.z < 1 || position.z > size - 1 ||
						placedPositions.some((placed) => placed.distanceToSquared(position) < 16))
					{
						continue;
					}

					placedPositions.push(position);
					wirePositions.push(position);
					poles.push({
						position,
						rotationY: -Math.atan2(dz, dx)
					});
				}

				for (let index = 0; index < wirePositions.length - 1; index++)
				{
					const start = wirePositions[index].clone().setY(7.55);
					const end = wirePositions[index + 1].clone().setY(7.55);
					const middle = start.clone().lerp(end, 0.5);
					middle.y -= 0.9;
					const curve = new THREE.CatmullRomCurve3([start, middle, end]);
					const points = curve.getPoints(8);
					for (let point = 0; point < points.length - 1; point++)
					{
						wireVertices.push(
							points[point].x, points[point].y, points[point].z,
							points[point + 1].x, points[point + 1].y, points[point + 1].z
						);
					}
				}
			});
		});

		this.world.assetLoader.addInstancedModel(
			modelId,
			parent,
			poles,
			'NEPA_Pole_Instances'
		);
		if (wireVertices.length > 0)
		{
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute(
				'position',
				new THREE.Float32BufferAttribute(wireVertices, 3)
			);
			geometry.computeBoundingSphere();
			const wires = new THREE.LineSegments(
				geometry,
				new THREE.LineBasicMaterial({ color: 0x252b2d })
			);
			wires.name = 'Sagging_NEPA_Wires';
			parent.add(wires);
		}
	}

	private addRoadMedianAssetModels(
		parent: THREE.Group,
		chunk: ChunkCoordinates,
		roads: RoadSegment[],
		modelId: string
	): void
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const medians: AssetInstanceTransform[] = [];
		roads.forEach((road) =>
		{
			if (road.elevated || (road.highway !== 'motorway' && road.highway !== 'trunk'))
			{
				return;
			}
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const length = Math.sqrt(dx * dx + dz * dz);
			for (let distance = 2; distance <= length - 2; distance += 4)
			{
				const along = distance / length;
				medians.push({
					position: new THREE.Vector3(
						road.start.x + dx * along - chunk.x * size,
						0,
						road.start.z + dz * along - chunk.z * size
					),
					rotationY: -Math.atan2(dz, dx)
				});
			}
		});
		this.world.assetLoader.addInstancedModel(
			modelId,
			parent,
			medians,
			'Road_Median_Instances'
		);
	}

	private queueManifestChunkAsset(
		parent: THREE.Group,
		root: THREE.Group,
		chunk: ChunkCoordinates,
		roads: RoadSegment[],
		category: string,
		tags: string[],
		groupName: string,
		interval: number,
		scale: number,
		placement: 'roadside' | 'lane' | 'building' | 'chunk'
	): void
	{
		const chunkSeed = Math.abs((chunk.x * 73856093) ^ (chunk.z * 19349663));
		if (chunkSeed % interval !== 0)
		{
			return;
		}
		const records = this.world.assetLoader.getAssetRecords(
			category,
			'NG_LAGOS',
			this.district
		).filter((record) =>
			(record.chunk === undefined || record.chunk === chunk.key) &&
			tags.some((tag) => (record.tags || []).some((recordTag) =>
				recordTag.toLowerCase().indexOf(tag) >= 0
			))
		).sort((first, second) => first.id.localeCompare(second.id));
		if (records.length === 0)
		{
			return;
		}
		const record = records[chunkSeed % records.length];
		if (placement === 'chunk')
		{
			const position = new THREE.Vector3(0, 0, 0);
			const instanceName = groupName + '_' + chunk.key;
			this.loadManifestChunkAsset(
				record.id,
				parent,
				root,
				position,
				0,
				scale,
				instanceName
			);
			return;
		}
		const usableRoads = roads.filter((road) =>
		{
			const roadDx = road.end.x - road.start.x;
			const roadDz = road.end.z - road.start.z;
			return !road.elevated && road.width < 15 &&
				Math.sqrt(roadDx * roadDx + roadDz * roadDz) > 18;
		});
		if (usableRoads.length === 0)
		{
			return;
		}

		const road = usableRoads[chunkSeed % usableRoads.length];
		const dx = road.end.x - road.start.x;
		const dz = road.end.z - road.start.z;
		const length = Math.sqrt(dx * dx + dz * dz);
		const along = 0.35 + ((chunkSeed % 31) / 100);
		const side = (chunkSeed % 2 === 0) ? 1 : -1;
		const offset = placement === 'lane' ? 0 :
			side * (road.width / 2 + (placement === 'building' ? 8 : 2.6));
		const position = new THREE.Vector3(
			road.start.x + dx * along - dz / length * offset - chunk.x * RealLagosChunkBuilder.chunkSize,
			0,
			road.start.z + dz * along + dx / length * offset - chunk.z * RealLagosChunkBuilder.chunkSize
		);
		const instanceName = groupName + '_' + chunk.key;
		if (root.getObjectByName(instanceName) !== undefined)
		{
			return;
		}

		this.loadManifestChunkAsset(
			record.id,
			parent,
			root,
			position,
			-Math.atan2(dz, dx),
			scale,
			instanceName
		);
	}

	private addMarketAnchorAsset(
		parent: THREE.Group,
		root: THREE.Group,
		chunk: ChunkCoordinates
	): void
	{
		const anchor = this.marketAnchor;
		if (anchor === undefined || anchor.chunkKey !== chunk.key)
		{
			return;
		}
		const records = this.world.assetLoader.getAssetRecords('markets');
		let recordId: string | undefined;
		let collision: WorldAssetCollision | undefined;
		for (let index = 0; index < records.length; index++)
		{
			if (records[index].id === 'lagos_suya_cart')
			{
				recordId = records[index].id;
				collision = records[index].collision;
				break;
			}
		}
		if (recordId === undefined)
		{
			for (let index = 0; index < records.length; index++)
			{
				const tags = records[index].tags || [];
				for (let tagIndex = 0; tagIndex < tags.length; tagIndex++)
				{
					if (tags[tagIndex].toLowerCase().indexOf('suya') >= 0)
					{
						recordId = records[index].id;
						collision = records[index].collision;
						break;
					}
				}
				if (recordId !== undefined)
				{
					break;
				}
			}
		}
		if (recordId === undefined)
		{
			return;
		}
		const instanceName = 'Market_Anchor_Suya_Cart_' + chunk.key;
		if (root.getObjectByName(instanceName) !== undefined)
		{
			return;
		}
		const size = RealLagosChunkBuilder.chunkSize;
		this.loadManifestChunkAsset(
			recordId,
			parent,
			root,
			new THREE.Vector3(
				anchor.position.x - chunk.x * size,
				0,
				anchor.position.z - chunk.z * size
			),
			anchor.rotationY,
			anchor.scale,
			instanceName,
			collision,
			{
				x: anchor.position.x,
				z: anchor.position.z,
				chunkKey: chunk.key
			}
		);
	}

	private loadManifestChunkAsset(
		modelId: string,
		parent: THREE.Group,
		root: THREE.Group,
		position: THREE.Vector3,
		rotationY: number,
		scale: number,
		instanceName: string,
		collision?: WorldAssetCollision,
		collisionTarget?: ManifestCollisionTarget
	): void
	{
		this.world.assetLoader.loadAsset(modelId).then(() =>
		{
			if (root.parent === null || parent.parent !== root ||
				root.getObjectByName(instanceName) !== undefined)
			{
				return;
			}
			this.world.assetLoader.addInstancedModel(
				modelId,
				parent,
				[{
					position,
					rotationY,
					scale
				}],
				instanceName
			);
			if (collision !== undefined && collisionTarget !== undefined)
			{
				this.addManifestAssetCollider(
					collision,
					collisionTarget,
					rotationY,
					scale
				);
			}
		}).catch((error) =>
		{
			console.error('Unable to stream manifest asset ' + modelId + '.', error);
		});
	}

	private addManifestAssetCollider(
		collision: WorldAssetCollision,
		target: ManifestCollisionTarget,
		rotationY: number,
		scale: number
	): void
	{
		if (collision.shape !== undefined && collision.shape !== 'box')
		{
			return;
		}
		const halfExtents = collision.halfExtents;
		if (halfExtents === undefined || halfExtents.length !== 3)
		{
			return;
		}
		const existing = this.marketAnchorColliders[target.chunkKey];
		if (existing !== undefined)
		{
			this.world.physicsWorld.remove(existing);
			const bodies = this.collisionBodies[target.chunkKey];
			if (bodies !== undefined)
			{
				const existingIndex = bodies.indexOf(existing);
				if (existingIndex >= 0)
				{
					bodies.splice(existingIndex, 1);
				}
			}
			delete this.marketAnchorColliders[target.chunkKey];
		}
		const halfX = Math.max(0.05, Number(halfExtents[0]) || 0) * scale;
		const halfY = Math.max(0.05, Number(halfExtents[1]) || 0) * scale;
		const halfZ = Math.max(0.05, Number(halfExtents[2]) || 0) * scale;
		const offset = collision.offset !== undefined && collision.offset.length === 3 ?
			collision.offset : [0, halfY, 0];
		const offsetX = (Number(offset[0]) || 0) * scale;
		const offsetY = (Number(offset[1]) || 0) * scale;
		const offsetZ = (Number(offset[2]) || 0) * scale;
		const cosine = Math.cos(rotationY);
		const sine = Math.sin(rotationY);
		const body = new CANNON.Body({ mass: 0 });
		body.addShape(new CANNON.Box(new CANNON.Vec3(halfX, halfY, halfZ)));
		body.position.set(
			target.x + offsetX * cosine + offsetZ * sine,
			offsetY,
			target.z - offsetX * sine + offsetZ * cosine
		);
		body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rotationY);
		this.world.physicsWorld.addBody(body);
		this.marketAnchorColliders[target.chunkKey] = body;
		const bodies = this.collisionBodies[target.chunkKey];
		if (bodies !== undefined)
		{
			bodies.push(body);
		}
	}

	private removeChunkVisual(root: THREE.Group, name: string): void
	{
		const oldVisual = root.getObjectByName(name);
		if (oldVisual === undefined || oldVisual.parent === null)
		{
			return;
		}
		this.world.graphicsTierManager.unregisterTierMaterials(oldVisual);
		oldVisual.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh === true)
			{
				mesh.geometry.dispose();
				return;
			}
			const line = object as THREE.Line;
			if (line.isLine === true)
			{
				line.geometry.dispose();
				const materials = Array.isArray(line.material) ? line.material : [line.material];
				materials.forEach((material) => material.dispose());
			}
		});
		oldVisual.parent.remove(oldVisual);
	}

	private indexOSMData(data: LagosOSMData): void
	{
		if (!Array.isArray(data.elements))
		{
			throw new Error('Lagos OSM data must contain an elements array.');
		}

		data.elements.forEach((element) =>
		{
			if (element.type === 'node' && element.tags?.highway === 'bus_stop' &&
				typeof element.lat === 'number' && typeof element.lon === 'number')
			{
				const position = this.project({ lat: element.lat, lon: element.lon });
				const chunk = this.chunkForPoint(position);
				const content = this.getChunkContent(chunk.key);
				if (content.busStops.length < 4)
				{
					content.busStops.push({ position, name: element.tags.name });
				}
				return;
			}

			const tags = element.tags;
			const geometry = this.getElementGeometry(element);
			const name = tags === undefined ? undefined : tags.name;
			const category = tags === undefined ? undefined :
				tags.amenity || tags.shop || tags.tourism || tags.historic || tags.office;
			const projectedGeometry = geometry === undefined ? [] :
				geometry.map((point) => this.project(point));
			let placePosition: ProjectedPoint | undefined;
			if (element.type === 'node' &&
				typeof element.lat === 'number' && typeof element.lon === 'number')
			{
				placePosition = this.project({ lat: element.lat, lon: element.lon });
			}
			else if (projectedGeometry.length > 0)
			{
				placePosition = projectedGeometry.reduce((center, point) =>
				({
					x: center.x + point.x / projectedGeometry.length,
					z: center.z + point.z / projectedGeometry.length
				}), { x: 0, z: 0 });
			}
			else if (element.center !== undefined)
			{
				placePosition = this.project(element.center);
			}
			if (typeof name === 'string' && name.trim().length > 0 &&
				typeof category === 'string' &&
				tags?.highway !== 'bus_stop')
			{
				if (placePosition !== undefined)
				{
					const chunk = this.chunkForPoint(placePosition);
					const content = this.getChunkContent(chunk.key);
					if (content.namedPlaces.length < 8 &&
						!content.namedPlaces.some((place) => place.name === name))
					{
						content.namedPlaces.push({ position: placePosition, name, category });
					}
				}
			}
			const commercialBuilding = tags?.building === 'commercial' ||
				tags?.building === 'retail';
			const namedBank = typeof name === 'string' && /bank|gtbank/i.test(name);
			const robberyKind = tags?.amenity === 'bank' || tags?.building === 'bank' ||
				tags?.office === 'financial' || (commercialBuilding && namedBank) ? 'bank' :
				tags?.amenity === 'atm' ? 'atm' :
				tags?.shop === 'kiosk' ? 'pos' :
				typeof tags?.shop === 'string' || commercialBuilding ? 'shop' : undefined;
			if (robberyKind !== undefined && placePosition !== undefined)
			{
				const xs = projectedGeometry.map((point) => point.x);
				const zs = projectedGeometry.map((point) => point.z);
				const width = xs.length === 0 ? 0 :
					Math.max(0, Math.max.apply(null, xs) - Math.min.apply(null, xs));
				const depth = zs.length === 0 ? 0 :
					Math.max(0, Math.max.apply(null, zs) - Math.min.apply(null, zs));
				const chunk = this.chunkForPoint(placePosition);
				const content = this.getChunkContent(chunk.key);
				const siteId = element.type + ':' + element.id;
				if (content.robberySites.length < 24 &&
					!content.robberySites.some((site) => site.id === siteId))
				{
					content.robberySites.push({
						id: siteId,
						name: typeof name === 'string' && name.trim().length > 0 ?
							name : robberyKind === 'bank' ? 'Mapped bank' :
								robberyKind === 'atm' ? 'Mapped ATM' :
									robberyKind === 'pos' ? 'Mapped POS kiosk' : 'Mapped shop',
						kind: robberyKind,
						source: 'osm',
						position: placePosition,
						width: Math.min(width, 42),
						depth: Math.min(depth, 42),
						rotation: 0,
						elevation: 0
					});
				}
			}
			if ((element.type !== 'way' && element.type !== 'relation') ||
				!Array.isArray(geometry) || !tags)
			{
				return;
			}

			if (typeof tags.highway === 'string')
			{
				for (let i = 1; i < geometry.length; i++)
				{
					const start = this.project(geometry[i - 1]);
					const end = this.project(geometry[i]);
					const midpoint = {
						x: (start.x + end.x) * 0.5,
						z: (start.z + end.z) * 0.5
					};
					const chunk = this.chunkForPoint(midpoint);
					const content = this.getChunkContent(chunk.key);
					if (content.roads.length < 48)
					{
						content.roads.push({
							start,
							end,
							width: this.getRoadWidth(tags.highway),
							elevated: tags.bridge === 'yes' ||
								(Number(tags.layer) || 0) > 0,
							name: tags.name || tags.ref,
							highway: tags.highway,
							lanes: Number(tags.lanes) || undefined,
							oneway: tags.oneway === '-1' ? -1 :
								tags.oneway === 'yes' || tags.oneway === '1' ? 1 : undefined
						});
					}
				}
			}

			if (typeof tags.building === 'string' && geometry.length >= 3)
			{
				const points = geometry.map((point) => this.project(point));
				const footprint = this.getFootprint(points, element);
				if (footprint !== undefined)
				{
					const chunk = this.chunkForPoint(footprint.center);
					const content = this.getChunkContent(chunk.key);
					if (content.buildings.length < 20)
					{
						content.buildings.push(footprint);
					}
				}
			}
		});
		this.resolveMarketAnchor();
	}

	private resolveMarketAnchor(): void
	{
		if (this.marketAnchor !== undefined)
		{
			return;
		}

		let marketName: string | undefined;
		let marketPosition: ProjectedPoint | undefined;
		let marketBounds: MarketAnchorBounds | undefined;
		let marketElement: OfflineMapElement | undefined;
		let nearestSpawnDistance = Number.POSITIVE_INFINITY;
		this.mapData.elements.forEach((element) =>
		{
			const tags = element.tags;
			if (tags === undefined || typeof tags.highway === 'string')
			{
				return;
			}
			const name = typeof tags.name === 'string' ? tags.name :
				typeof tags['name:en'] === 'string' ? tags['name:en'] : undefined;
			const isMarket = tags.amenity === 'marketplace' ||
				(name !== undefined && /market/i.test(name));
			if (!isMarket)
			{
				return;
			}
			const position = this.getElementCenter(element);
			if (position === undefined)
			{
				return;
			}
			const deltaX = position.x - 64;
			const deltaZ = position.z - 64;
			const distance = deltaX * deltaX + deltaZ * deltaZ;
			if (distance < nearestSpawnDistance)
			{
				nearestSpawnDistance = distance;
				marketName = name || tags.amenity || 'Lagos market';
				marketPosition = position;
				marketBounds = this.getElementBounds(element, position);
				marketElement = element;
			}
		});
		if (marketPosition === undefined || marketBounds === undefined ||
			marketElement === undefined)
		{
			return;
		}

		const boundsMargin = 1.5;
		const anchorChunk = this.chunkForPoint(marketPosition);
		let bestPosition: ProjectedPoint | undefined;
		let bestRotationY = 0;
		let bestDistance = Number.POSITIVE_INFINITY;
		for (let offsetX = -2; offsetX <= 2; offsetX++)
		{
			for (let offsetZ = -2; offsetZ <= 2; offsetZ++)
			{
				const content = this.chunkContents[
					(anchorChunk.x + offsetX) + ',' + (anchorChunk.z + offsetZ)
				];
				if (content === undefined)
				{
					continue;
				}
				content.roads.forEach((road) =>
				{
					if (road.elevated || road.width > 10 ||
						road.highway === 'motorway' || road.highway === 'trunk')
					{
						return;
					}
					const deltaX = road.end.x - road.start.x;
					const deltaZ = road.end.z - road.start.z;
					const length = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);
					if (length < 18)
					{
						return;
					}
					const unitX = deltaX / length;
					const unitZ = deltaZ / length;
					const normalX = -unitZ;
					const normalZ = unitX;
					const samples = Math.max(1, Math.floor(length / 4));
					for (let index = 0; index <= samples; index++)
					{
						const along = length * index / samples;
						const roadX = road.start.x + unitX * along;
						const roadZ = road.start.z + unitZ * along;
						const side = (marketPosition.x - roadX) * normalX +
							(marketPosition.z - roadZ) * normalZ >= 0 ? 1 : -1;
						const shoulder = road.width / 2 + 2.1;
						const candidateX = roadX + normalX * side * shoulder;
						const candidateZ = roadZ + normalZ * side * shoulder;
						if (candidateX >= marketBounds.minX - boundsMargin &&
							candidateX <= marketBounds.maxX + boundsMargin &&
							candidateZ >= marketBounds.minZ - boundsMargin &&
							candidateZ <= marketBounds.maxZ + boundsMargin)
						{
							continue;
						}
						if (this.isPointInsideBuilding(candidateX, candidateZ, 1.5))
						{
							continue;
						}
						const candidateDeltaX = candidateX - marketPosition.x;
						const candidateDeltaZ = candidateZ - marketPosition.z;
						const distance = Math.sqrt(
							candidateDeltaX * candidateDeltaX +
							candidateDeltaZ * candidateDeltaZ
						);
						if (distance > 40 || distance >= bestDistance)
						{
							continue;
						}
						bestDistance = distance;
						bestPosition = { x: candidateX, z: candidateZ };
						bestRotationY = -Math.atan2(deltaZ, deltaX);
					}
				});
			}
		}
		if (bestPosition === undefined)
		{
			return;
		}
		const chunk = this.chunkForPoint(bestPosition);
		this.marketAnchor = {
			position: bestPosition,
			rotationY: bestRotationY,
			scale: 0.8,
			chunkKey: chunk.key,
			name: marketName || 'Lagos market'
		};
	}

	private getElementCenter(element: OfflineMapElement): ProjectedPoint | undefined
	{
		if (element.type === 'node' && typeof element.lat === 'number' &&
			typeof element.lon === 'number')
		{
			return this.project({ lat: element.lat, lon: element.lon });
		}
		const geometry = this.getElementGeometry(element);
		if (geometry !== undefined && geometry.length > 0)
		{
			let x = 0;
			let z = 0;
			geometry.forEach((point) =>
			{
				const projected = this.project(point);
				x += projected.x;
				z += projected.z;
			});
			return { x: x / geometry.length, z: z / geometry.length };
		}
		if (element.center !== undefined)
		{
			return this.project(element.center);
		}
		return undefined;
	}

	private getElementBounds(
		element: OfflineMapElement,
		fallback: ProjectedPoint
	): MarketAnchorBounds
	{
		const geometry = this.getElementGeometry(element);
		if (geometry === undefined || geometry.length === 0)
		{
			return {
				minX: fallback.x - 2,
				maxX: fallback.x + 2,
				minZ: fallback.z - 2,
				maxZ: fallback.z + 2
			};
		}
		let minX = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let minZ = Number.POSITIVE_INFINITY;
		let maxZ = Number.NEGATIVE_INFINITY;
		geometry.forEach((point) =>
		{
			const projected = this.project(point);
			minX = Math.min(minX, projected.x);
			maxX = Math.max(maxX, projected.x);
			minZ = Math.min(minZ, projected.z);
			maxZ = Math.max(maxZ, projected.z);
		});
		return { minX, maxX, minZ, maxZ };
	}

	private isPointInsideBuilding(x: number, z: number, margin: number): boolean
	{
		const chunk = this.chunkForPoint({ x, z });
		for (let offsetX = -1; offsetX <= 1; offsetX++)
		{
			for (let offsetZ = -1; offsetZ <= 1; offsetZ++)
			{
				const content = this.chunkContents[
					(chunk.x + offsetX) + ',' + (chunk.z + offsetZ)
				];
				if (content === undefined)
				{
					continue;
				}
				for (let index = 0; index < content.buildings.length; index++)
				{
					const building = content.buildings[index];
					if (Math.abs(x - building.center.x) <=
						building.width / 2 + margin &&
						Math.abs(z - building.center.z) <=
						building.depth / 2 + margin)
					{
						return true;
					}
				}
			}
		}
		return false;
	}

	private getElementGeometry(element: OSMWay): OSMPoint[] | undefined
	{
		if (Array.isArray(element.geometry))
		{
			return element.geometry;
		}
		if (element.members === undefined)
		{
			return undefined;
		}
		const outer = element.members.filter((member) =>
			member.role === 'outer' && Array.isArray(member.geometry)
		)[0];
		return outer === undefined ? undefined : outer.geometry;
	}

	private project(point: OSMPoint): ProjectedPoint
	{
		const center = districtCenters[this.district];
		const metersPerDegree = 111320;
		return {
			x: 64 + (point.lon - center.longitude) * metersPerDegree *
				Math.cos(center.latitude * Math.PI / 180),
			z: 64 + (center.latitude - point.lat) * metersPerDegree
		};
	}

	private hasRoadNearSpawn(roads: RoadSegment[]): boolean
	{
		return roads.some((road) =>
		{
			const centerX = (road.start.x + road.end.x) * 0.5;
			const centerZ = (road.start.z + road.end.z) * 0.5;
			const deltaX = centerX - 64;
			const deltaZ = centerZ - 64;
			return deltaX * deltaX + deltaZ * deltaZ < 18 * 18;
		});
	}

	private getFootprint(points: ProjectedPoint[], way: OSMWay): BuildingFootprint
	{
		let minX = Number.POSITIVE_INFINITY;
		let maxX = Number.NEGATIVE_INFINITY;
		let minZ = Number.POSITIVE_INFINITY;
		let maxZ = Number.NEGATIVE_INFINITY;
		points.forEach((point) =>
		{
			minX = Math.min(minX, point.x);
			maxX = Math.max(maxX, point.x);
			minZ = Math.min(minZ, point.z);
			maxZ = Math.max(maxZ, point.z);
		});

		const width = Math.max(4, Math.min(42, maxX - minX));
		const depth = Math.max(4, Math.min(42, maxZ - minZ));
		const levels = Number(way.tags['building:levels']) || 2;
		const height = Math.max(4, Math.min(24, levels * 3.1));
		return {
			center: { x: (minX + maxX) * 0.5, z: (minZ + maxZ) * 0.5 },
			width,
			depth,
			height,
			variant: Math.abs(way.id || 0) % this.buildingMaterials.length,
			points,
			name: way.tags.name,
			amenity: way.tags.amenity,
			buildingType: way.tags.building,
			shop: way.tags.shop,
			address: [way.tags['addr:street'], way.tags['addr:housenumber']]
				.filter((value) => typeof value === 'string' && value.length > 0)
				.join(' ')
		};
	}

	private getRoadWidth(highway: string): number
	{
		if (highway === 'motorway' || highway === 'trunk' || highway === 'primary')
		{
			return 8;
		}
		if (highway === 'secondary' || highway === 'tertiary')
		{
			return 6;
		}
		return 4;
	}

	private getChunkContent(key: string): ChunkContent
	{
		if (this.chunkContents[key] === undefined)
		{
			this.chunkContents[key] = {
				roads: [],
				buildings: [],
				busStops: [],
				namedPlaces: [],
				robberySites: []
			};
		}
		return this.chunkContents[key];
	}

	private ensureProceduralBusinesses(
		chunk: ChunkCoordinates,
		content: ChunkContent
	): void
	{
		const kinds: LagosBusinessKind[] = ['pos', 'atm', 'bank', 'shop'];
		const chunkCenter = new THREE.Vector3(
			(chunk.x + 0.5) * RealLagosChunkBuilder.chunkSize,
			0,
			(chunk.z + 0.5) * RealLagosChunkBuilder.chunkSize
		);
		const missingKinds = kinds.filter((kind) =>
		{
			const radius = kind === 'bank' ? 384 : kind === 'atm' ? 256 : 144;
			const chunkRadius = Math.ceil(radius / RealLagosChunkBuilder.chunkSize);
			for (let offsetX = -chunkRadius; offsetX <= chunkRadius; offsetX++)
			{
				for (let offsetZ = -chunkRadius; offsetZ <= chunkRadius; offsetZ++)
				{
					const nearby = this.chunkContents[
						(chunk.x + offsetX) + ',' + (chunk.z + offsetZ)
					];
					if (nearby !== undefined && nearby.robberySites.some((site) =>
						site.kind === kind &&
						Math.pow(site.position.x - chunkCenter.x, 2) +
							Math.pow(site.position.z - chunkCenter.z, 2) <= radius * radius
					))
					{
						return false;
					}
				}
			}
			return true;
		});
		if (missingKinds.length === 0)
		{
			return;
		}

		const minX = chunk.x * RealLagosChunkBuilder.chunkSize;
		const minZ = chunk.z * RealLagosChunkBuilder.chunkSize;
		const maxX = minX + RealLagosChunkBuilder.chunkSize;
		const maxZ = minZ + RealLagosChunkBuilder.chunkSize;
		const locations: RoadsideBusinessLocation[] =
			this.world.lagosTrafficManager === undefined ? [] :
				this.world.lagosTrafficManager.getRoadsideBusinessLocations(
				minX,
				minZ,
				maxX,
				maxZ,
				missingKinds.length
			).map((location) => ({
				position: { x: location.position.x, z: location.position.z },
				rotation: location.rotation,
				elevation: location.elevation
			}));
		if (locations.length < missingKinds.length)
		{
			this.getRoadsideLocationsFromMap(content.roads, chunk, missingKinds.length)
				.forEach((location) =>
				{
					if (!locations.some((existing) =>
						existing.position.x === location.position.x &&
						existing.position.z === location.position.z))
					{
						locations.push(location);
					}
				});
		}

		missingKinds.forEach((kind, index) =>
		{
			const location = locations[index];
			if (location === undefined)
			{
				return;
			}
			const dimensions = this.getBusinessDimensions(kind);
			content.robberySites.push({
				id: 'procedural:' + this.district + ':' + chunk.key + ':' + kind,
				name: kind === 'pos' ? 'Roadside POS Kiosk' :
					kind === 'atm' ? 'ATM Booth' :
						kind === 'bank' ? 'Commercial Bank' : 'Corner Shop',
				kind,
				source: 'procedural',
				position: location.position,
				width: dimensions.width,
				depth: dimensions.depth,
				rotation: location.rotation,
				elevation: location.elevation
			});
		});
	}

	private getRoadsideLocationsFromMap(
		roads: RoadSegment[],
		chunk: ChunkCoordinates,
		limit: number
	): RoadsideBusinessLocation[]
	{
		const majorRoads = roads.filter((road) =>
			!road.elevated &&
			['motorway', 'trunk', 'primary', 'secondary', 'tertiary']
				.indexOf(road.highway) !== -1
		);
		const candidates = (majorRoads.length > 0 ? majorRoads :
			roads.filter((road) => !road.elevated)).map((road, index) =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const length = Math.sqrt(dx * dx + dz * dz);
			if (length < 8)
			{
				return undefined;
			}
			const directionX = dx / length;
			const directionZ = dz / length;
			const side = (index % 2 === 0) ? 1 : -1;
			return {
				position: {
					x: (road.start.x + road.end.x) * 0.5 - directionZ * side * 8,
					z: (road.start.z + road.end.z) * 0.5 + directionX * side * 8
				},
				rotation: Math.atan2(directionX, directionZ),
				elevation: 0
			};
		}).filter((location): location is RoadsideBusinessLocation =>
			location !== undefined
		);
		candidates.sort((first, second) =>
			Math.abs(first.position.x - (chunk.x + 0.5) * RealLagosChunkBuilder.chunkSize) +
				Math.abs(first.position.z - (chunk.z + 0.5) * RealLagosChunkBuilder.chunkSize) -
			(Math.abs(second.position.x - (chunk.x + 0.5) * RealLagosChunkBuilder.chunkSize) +
				Math.abs(second.position.z - (chunk.z + 0.5) * RealLagosChunkBuilder.chunkSize))
		);

		const selected: RoadsideBusinessLocation[] = [];
		candidates.forEach((candidate) =>
		{
			if (selected.length >= limit ||
				candidate.position.x < chunk.x * RealLagosChunkBuilder.chunkSize + 6 ||
				candidate.position.x > (chunk.x + 1) * RealLagosChunkBuilder.chunkSize - 6 ||
				candidate.position.z < chunk.z * RealLagosChunkBuilder.chunkSize + 6 ||
				candidate.position.z > (chunk.z + 1) * RealLagosChunkBuilder.chunkSize - 6 ||
				selected.some((existing) =>
					Math.pow(existing.position.x - candidate.position.x, 2) +
					Math.pow(existing.position.z - candidate.position.z, 2) < 30 * 30
				))
			{
				return;
			}
			selected.push(candidate);
		});
		return selected;
	}

	private getBusinessDimensions(kind: LagosBusinessKind): {
		width: number;
		height: number;
		depth: number;
	}
	{
		switch (kind)
		{
			case 'bank':
				return { width: 8, height: 5.2, depth: 6 };
			case 'atm':
				return { width: 2.6, height: 2.9, depth: 2.3 };
			case 'pos':
				return { width: 2.5, height: 2.2, depth: 2.4 };
			default:
				return { width: 4.2, height: 3.2, depth: 3.8 };
		}
	}

	private enqueueProceduralBusinesses(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		sites: LagosRobberySite[]
	): void
	{
		const proceduralSites = sites.filter((site) => site.source === 'procedural');
		if (proceduralSites.length === 0)
		{
			return;
		}
		enqueue(ChunkAssetPriority.StreetFurniture, () =>
		{
			const businessKinds: LagosBusinessKind[] = ['pos', 'atm', 'bank', 'shop'];
			businessKinds.forEach((kind) =>
			{
				const businesses = proceduralSites.filter((site) => site.kind === kind);
				if (businesses.length === 0)
				{
					return;
				}
				const bodyInstances = new THREE.InstancedMesh(
					this.businessGeometry,
					this.businessBodyMaterials[kind],
					businesses.length
				);
				const roofInstances = new THREE.InstancedMesh(
					this.businessGeometry,
					this.businessRoofMaterials[kind],
					businesses.length
				);
				const signInstances = new THREE.InstancedMesh(
					this.businessSignGeometry,
					this.businessSignMaterials[kind],
					businesses.length
				);
				const matrix = new THREE.Matrix4();
				const position = new THREE.Vector3();
				const scale = new THREE.Vector3();
				const rotation = new THREE.Quaternion();
				businesses.forEach((site, index) =>
				{
					const dimensions = this.getBusinessDimensions(kind);
					const localX = site.position.x - chunk.x * RealLagosChunkBuilder.chunkSize;
					const localZ = site.position.z - chunk.z * RealLagosChunkBuilder.chunkSize;
					rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), site.rotation);
					position.set(localX, site.elevation + dimensions.height * 0.5, localZ);
					scale.set(dimensions.width, dimensions.height, dimensions.depth);
					matrix.compose(position, rotation, scale);
					bodyInstances.setMatrixAt(index, matrix);
					position.y = site.elevation + dimensions.height + 0.15;
					scale.set(dimensions.width * 1.08, 0.24, dimensions.depth * 1.08);
					matrix.compose(position, rotation, scale);
					roofInstances.setMatrixAt(index, matrix);
					position.set(
						localX + Math.sin(site.rotation) * (dimensions.depth * 0.5 + 0.06),
						site.elevation + dimensions.height - 0.42,
						localZ + Math.cos(site.rotation) * (dimensions.depth * 0.5 + 0.06)
					);
					scale.set(Math.min(3.2, dimensions.width * 0.82), 0.72, 1);
					matrix.compose(position, rotation, scale);
					signInstances.setMatrixAt(index, matrix);
				});
				bodyInstances.instanceMatrix.needsUpdate = true;
				roofInstances.instanceMatrix.needsUpdate = true;
				signInstances.instanceMatrix.needsUpdate = true;
				bodyInstances.name = 'Procedural_' + kind + '_Building';
				roofInstances.name = 'Procedural_' + kind + '_Roof';
				signInstances.name = 'Procedural_' + kind + '_Sign';
				root.add(bodyInstances, roofInstances, signInstances);
			});
		});
	}

	private chunkForPoint(point: ProjectedPoint): ChunkCoordinates
	{
		const x = Math.floor(point.x / RealLagosChunkBuilder.chunkSize);
		const z = Math.floor(point.z / RealLagosChunkBuilder.chunkSize);
		return { x, z, key: x + ',' + z };
	}

	private enqueueRoad(
		chunk: ChunkCoordinates,
		enqueue: ChunkAssetEnqueuer,
		bodies: CANNON.Body[],
		road: RoadSegment
	): void
	{
		const deltaX = road.end.x - road.start.x;
		const deltaZ = road.end.z - road.start.z;
		const length = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);
		if (length < 0.5)
		{
			return;
		}

		const centerX = (road.start.x + road.end.x) * 0.5;
		const centerZ = (road.start.z + road.end.z) * 0.5;
		const localPosition = new THREE.Vector3(
			centerX - chunk.x * RealLagosChunkBuilder.chunkSize,
			road.elevated ? 8 : -0.06,
			centerZ - chunk.z * RealLagosChunkBuilder.chunkSize
		);
		const rotation = -Math.atan2(deltaZ, deltaX);
		const height = road.elevated ? 0.5 : 0.12;
		const priority = road.elevated ?
			ChunkAssetPriority.StructureCollider :
			ChunkAssetPriority.GroundCollider;
		const seamOverlap = this.world.district === 'maryland' ? 0.2 : 0;

		enqueue(priority, () =>
		{
			const body = new CANNON.Body({ mass: 0 });
			body.addShape(new CANNON.Box(new CANNON.Vec3(
				(length + seamOverlap) / 2,
				height / 2,
				road.width / 2
			)));
			body.position.set(centerX, localPosition.y, centerZ);
			body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rotation);
			this.world.physicsWorld.addBody(body);
			bodies.push(body);
		});
	}

	private enqueueRoadVisuals(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[]
	): void
	{
		enqueue(ChunkAssetPriority.RoadSurface, () =>
		{
			const asphaltBatch = new THREE.Geometry();
			const bridgeBatch = new THREE.Geometry();
			const barrierBatch = new THREE.Geometry();
			const medianBatch = new THREE.Geometry();
			const whiteDashes: Array<{ position: THREE.Vector3; rotation: number }> = [];
			const yellowEdges: Array<{ position: THREE.Vector3; rotation: number; length: number }> = [];
			const blackStripes: Array<{ position: THREE.Vector3; rotation: number }> = [];
			const whiteStripes: Array<{ position: THREE.Vector3; rotation: number }> = [];
			const curbBlackBlocks: Array<{ position: THREE.Vector3; rotation: number; length: number }> = [];
			const curbWhiteBlocks: Array<{ position: THREE.Vector3; rotation: number; length: number }> = [];
			const medianBlackStripes: Array<{ position: THREE.Vector3; rotation: number }> = [];
			const medianWhiteStripes: Array<{ position: THREE.Vector3; rotation: number }> = [];
			const bridgePiers: THREE.Vector3[] = [];
			const majorRoads: RoadSegment[] = [];
			let waterMinX = Number.POSITIVE_INFINITY;
			let waterMaxX = Number.NEGATIVE_INFINITY;
			let waterMinZ = Number.POSITIVE_INFINITY;
			let waterMaxZ = Number.NEGATIVE_INFINITY;

			roads.forEach((road) =>
			{
				const deltaX = road.end.x - road.start.x;
				const deltaZ = road.end.z - road.start.z;
				const length = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);
				if (length < 0.5)
				{
					return;
				}
				const rotation = -Math.atan2(deltaZ, deltaX);
				const centerX = (road.start.x + road.end.x) * 0.5 -
					chunk.x * RealLagosChunkBuilder.chunkSize;
				const centerZ = (road.start.z + road.end.z) * 0.5 -
					chunk.z * RealLagosChunkBuilder.chunkSize;
				const deckY = road.elevated ? 8 : -0.06;
				const roadGeometry = new THREE.BoxGeometry(length, road.elevated ? 0.5 : 0.12, road.width);
				this.world.surfaceTextures.applyWorldScaledUVs(
					roadGeometry,
					road.elevated ? 4 : 8,
					chunk.x * 31 + chunk.z * 17
				);
				roadGeometry.applyMatrix4(new THREE.Matrix4()
					.makeRotationY(rotation)
					.setPosition(new THREE.Vector3(centerX, deckY, centerZ)));
				(road.elevated ? bridgeBatch : asphaltBatch).merge(roadGeometry);
				roadGeometry.dispose();

				if (road.width >= 5.5)
				{
					const markingY = deckY + (road.elevated ? 0.28 : 0.09);
					const laneCount = Math.max(2, Math.min(5, road.lanes || 2));
					const laneSpacing = road.width / laneCount;
					for (let lane = 1; lane < laneCount; lane++)
					{
						const offset = -road.width / 2 + laneSpacing * lane;
						const dashCount = Math.min(40, Math.max(1, Math.floor(length / 8)));
						for (let dash = 0; dash < dashCount; dash++)
						{
							if (dash % 11 === 7)
							{
								continue;
							}
							const along = -length / 2 + (dash + 0.5) * length / dashCount;
							whiteDashes.push({
								position: new THREE.Vector3(
									centerX + Math.cos(rotation) * along + Math.sin(rotation) * offset,
									markingY,
									centerZ - Math.sin(rotation) * along + Math.cos(rotation) * offset
								),
								rotation
							});
						}
					}
					[-1, 1].forEach((side) =>
					{
						yellowEdges.push({
							position: new THREE.Vector3(
								centerX + Math.sin(rotation) * side * (road.width / 2 - 0.12),
								markingY,
								centerZ + Math.cos(rotation) * side * (road.width / 2 - 0.12)
							),
							rotation,
							length
						});
					});
					if (this.district === 'maryland' && !road.elevated && road.width >= 5.5)
					{
						const blockCount = Math.max(1, Math.ceil(length / 3.2));
						const blockLength = length / blockCount;
						[-1, 1].forEach((side) =>
						{
							for (let block = 0; block < blockCount; block++)
							{
								const along = -length / 2 + (block + 0.5) * blockLength;
								const instance = {
									position: new THREE.Vector3(
										centerX + Math.cos(rotation) * along +
											Math.sin(rotation) * side * (road.width / 2 + 0.07),
										0.075,
										centerZ - Math.sin(rotation) * along +
											Math.cos(rotation) * side * (road.width / 2 + 0.07)
									),
									rotation,
									length: blockLength
								};
								(block % 2 === 0 ? curbBlackBlocks : curbWhiteBlocks).push(instance);
							}
						});
					}
				}

				if (road.elevated)
				{
					const pierCount = Math.min(3, Math.max(1, Math.floor(length / 36)));
					for (let pier = 0; pier < pierCount; pier++)
					{
						const along = (pier - (pierCount - 1) / 2) * Math.min(36, length / pierCount);
						bridgePiers.push(new THREE.Vector3(
							centerX + Math.cos(rotation) * along,
							4,
							centerZ - Math.sin(rotation) * along
						));
					}
					[-1, 1].forEach((side) =>
					{
						const sideOffset = side * road.width / 2;
						const railGeometry = new THREE.BoxGeometry(length, 1, 0.22);
						railGeometry.applyMatrix4(new THREE.Matrix4()
							.makeRotationY(rotation)
							.setPosition(new THREE.Vector3(
								centerX + Math.sin(rotation) * sideOffset,
								deckY + 0.75,
								centerZ + Math.cos(rotation) * sideOffset
							)));
						barrierBatch.merge(railGeometry);
						railGeometry.dispose();

						for (let stripe = 0; stripe < Math.min(20, Math.floor(length / 4)); stripe++)
						{
							const along = -length / 2 + stripe * 4 + 2;
							const position = new THREE.Vector3(
								centerX + Math.cos(rotation) * along + Math.sin(rotation) * sideOffset,
								deckY + 0.75,
								centerZ - Math.sin(rotation) * along + Math.cos(rotation) * sideOffset
							);
							(stripe % 2 === 0 ? blackStripes : whiteStripes).push({
								position,
								rotation
							});
						}
					});
					if (this.district === 'third_mainland_bridge')
					{
						[road.start, road.end].forEach((point) =>
						{
							const x = point.x - chunk.x * RealLagosChunkBuilder.chunkSize;
							const z = point.z - chunk.z * RealLagosChunkBuilder.chunkSize;
							waterMinX = Math.min(waterMinX, x);
							waterMaxX = Math.max(waterMaxX, x);
							waterMinZ = Math.min(waterMinZ, z);
							waterMaxZ = Math.max(waterMaxZ, z);
						});
					}
				}

				if ((road.highway === 'motorway' || road.highway === 'trunk' ||
					road.highway === 'primary') && length >= 18)
				{
					majorRoads.push(road);
				}
				if (!road.elevated &&
					(road.highway === 'motorway' || road.highway === 'trunk'))
				{
					const median = new THREE.BoxGeometry(length, 0.8, 0.72);
					median.applyMatrix4(new THREE.Matrix4()
						.makeRotationY(rotation)
						.setPosition(new THREE.Vector3(centerX, deckY + 0.4, centerZ)));
					medianBatch.merge(median);
					median.dispose();
					for (let stripe = 0; stripe < Math.min(20, Math.floor(length / 4)); stripe++)
					{
						const along = -length / 2 + stripe * 4 + 2;
						(stripe % 2 === 0 ? medianBlackStripes : medianWhiteStripes).push({
							position: new THREE.Vector3(
								centerX + Math.cos(rotation) * along,
								deckY + 0.4,
								centerZ - Math.sin(rotation) * along
							),
							rotation
						});
					}
				}
			});

			this.addRoadBatch(root, asphaltBatch, this.asphalt, this.devAsphalt);
			this.addRoadBatch(root, bridgeBatch, this.concrete, this.devConcrete);
			this.addRoadBatch(root, barrierBatch, this.concrete, this.devConcrete);
			const medianFallback = new THREE.Group();
			medianFallback.name = 'Road_Median_Fallback';
			this.addRoadBatch(medianFallback, medianBatch, this.concrete, this.devConcrete);
			this.addInstanceBatch(root, new THREE.BoxGeometry(3, 0.025, 0.14),
				this.whiteMarking, whiteDashes, 1);
			this.addInstanceBatch(root, new THREE.BoxGeometry(1, 0.025, 0.13),
				this.yellowMarking, yellowEdges, 1, true);
			this.addInstanceBatch(root, new THREE.BoxGeometry(1, 0.15, 0.22),
				this.barrierBlack, curbBlackBlocks, 1, true);
			this.addInstanceBatch(root, new THREE.BoxGeometry(1, 0.15, 0.22),
				this.barrierWhite, curbWhiteBlocks, 1, true);
			this.addInstanceBatch(root, new THREE.BoxGeometry(2, 0.7, 0.24),
				this.barrierBlack, blackStripes, 0);
			this.addInstanceBatch(root, new THREE.BoxGeometry(2, 0.7, 0.24),
				this.barrierWhite, whiteStripes, 0);
			this.addInstanceBatch(root, new THREE.BoxGeometry(3.2, 0.65, 0.74),
				this.barrierBlack, medianBlackStripes, 0);
			this.addInstanceBatch(root, new THREE.BoxGeometry(3.2, 0.65, 0.74),
				this.barrierWhite, medianWhiteStripes, 0);
			root.add(medianFallback);
			this.addBridgePiers(root, bridgePiers);
			this.addStreetlightInstances(root, chunk, majorRoads);
			this.addUtilityInstances(root, chunk, roads);
			this.addMarketUmbrellas(root, chunk, roads);
			this.addHighVoltagePylons(root, chunk, majorRoads);
			this.addBridgeWater(root, waterMinX, waterMaxX, waterMinZ, waterMaxZ);
			this.addHighwayOverpass(root, chunk, majorRoads);
		});
	}

	private addRoadBatch(
		root: THREE.Group,
		geometry: THREE.Geometry,
		ultraMaterial: THREE.Material,
		devMaterial: THREE.Material
	): void
	{
		if (geometry.faces.length === 0)
		{
			geometry.dispose();
			return;
		}
		geometry.computeBoundingSphere();
		const mesh = new THREE.Mesh(geometry, ultraMaterial);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		root.add(mesh);
		this.world.graphicsTierManager.registerTierMaterial(mesh, devMaterial, ultraMaterial);
		if (ultraMaterial === this.asphalt)
		{
			this.world.graphicsTierManager.registerWetSurfaceMaterial(this.asphalt);
		}
		else if (ultraMaterial === this.concrete)
		{
			this.world.sky.csm.setupMaterial(this.concrete);
		}
	}

	private addBridgePiers(root: THREE.Group, positions: THREE.Vector3[]): void
	{
		if (positions.length === 0)
		{
			return;
		}
		const piers = new THREE.InstancedMesh(
			new THREE.BoxGeometry(2.2, 8, 2.2),
			this.concrete,
			positions.length
		);
		const matrix = new THREE.Matrix4();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3(1, 1, 1);
		positions.forEach((position, index) =>
			piers.setMatrixAt(index, matrix.compose(position, quaternion, scale))
		);
		piers.instanceMatrix.needsUpdate = true;
		piers.castShadow = false;
		piers.receiveShadow = false;
		root.add(piers);
		this.world.graphicsTierManager.registerTierMaterial(piers, this.devConcrete, this.concrete);
	}

	private addInstanceBatch(
		root: THREE.Group,
		geometry: THREE.Geometry,
		material: THREE.Material,
		instances: Array<{ position: THREE.Vector3; rotation: number; length?: number }>,
		scaleY: number,
		scaleLength: boolean = false
	): void
	{
		if (instances.length === 0)
		{
			geometry.dispose();
			return;
		}
		const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3();
		instances.forEach((instance, index) =>
		{
			position.copy(instance.position);
			quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), instance.rotation);
			scale.set(scaleLength ? instance.length || 1 : 1, scaleY || 1, 1);
			matrix.compose(position, quaternion, scale);
			mesh.setMatrixAt(index, matrix);
		});
		mesh.instanceMatrix.needsUpdate = true;
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		root.add(mesh);
	}

	private static createLampPoolTexture(): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		canvas.width = 64;
		canvas.height = 64;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the street-lamp pool texture.');
		}
		const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
		gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
		gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
		gradient.addColorStop(0.7, 'rgba(255,255,255,0.12)');
		gradient.addColorStop(1, 'rgba(255,255,255,0)');
		context.fillStyle = gradient;
		context.fillRect(0, 0, 64, 64);
		const texture = new THREE.CanvasTexture(canvas);
		texture.needsUpdate = true;
		return texture;
	}

	private addStreetlightInstances(
		root: THREE.Group,
		chunk: ChunkCoordinates,
		roads: RoadSegment[]
	): void
	{
		const candidates = roads.filter((road) => road.width >= 7).slice(0, 4);
		if (candidates.length === 0)
		{
			return;
		}
		const poles = new THREE.InstancedMesh(
			new THREE.CylinderGeometry(0.12, 0.18, 8.8, 6),
			this.concrete,
			candidates.length
		);
		const arms = new THREE.InstancedMesh(
			new THREE.BoxGeometry(8, 0.12, 0.14),
			this.concrete,
			candidates.length
		);
		const bulbs = new THREE.InstancedMesh(
			new THREE.SphereGeometry(0.16, 5, 4),
			this.lampMaterial,
			candidates.length * 2
		);
		// Warm additive light pool on the road under every bulb: the same cheap glow in Dev Mode
		// and Ultra PBR, one draw call per chunk.
		const poolGeometry = new THREE.PlaneGeometry(1, 1);
		poolGeometry.rotateX(-Math.PI / 2);
		const pools = new THREE.InstancedMesh(poolGeometry, this.lampPoolMaterial, candidates.length * 2);
		let poolIndex = 0;
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3(1, 1, 1);
		let bulbIndex = 0;
		candidates.forEach((road, index) =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const rotation = -Math.atan2(dz, dx);
			const centerX = (road.start.x + road.end.x) / 2 -
				chunk.x * RealLagosChunkBuilder.chunkSize;
			const centerZ = (road.start.z + road.end.z) / 2 -
				chunk.z * RealLagosChunkBuilder.chunkSize;
			const roadHeight = road.elevated ? 8.25 : 0;
			position.set(centerX, roadHeight + 4.4, centerZ);
			quaternion.set(0, 0, 0, 1);
			matrix.compose(position, quaternion, scale);
			poles.setMatrixAt(index, matrix);
			position.y = roadHeight + 8.8;
			quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation + Math.PI / 2);
			matrix.compose(position, quaternion, scale);
			arms.setMatrixAt(index, matrix);
			[-1, 1].forEach((side) =>
			{
				position.set(
					centerX + Math.sin(rotation) * side * 3.8,
					roadHeight + 8.7,
					centerZ + Math.cos(rotation) * side * 3.8
				);
				quaternion.set(0, 0, 0, 1);
				matrix.compose(position, quaternion, scale);
				bulbs.setMatrixAt(bulbIndex++, matrix);

				const poolScale = new THREE.Vector3(13, 1, 13);
				const poolPosition = new THREE.Vector3(position.x, roadHeight + 0.09, position.z);
				matrix.compose(poolPosition, quaternion, poolScale);
				pools.setMatrixAt(poolIndex++, matrix);
			});
		});
		poles.instanceMatrix.needsUpdate = true;
		arms.instanceMatrix.needsUpdate = true;
		bulbs.instanceMatrix.needsUpdate = true;
		pools.instanceMatrix.needsUpdate = true;
		pools.frustumCulled = false;
		pools.castShadow = false;
		pools.receiveShadow = false;
		pools.renderOrder = 2;
		pools.onBeforeRender = () =>
		{
			this.lampPoolMaterial.opacity = this.world.graphicsTierManager.getLampGlow();
		};
		root.add(pools);
		[poles, arms].forEach((mesh) =>
		{
			mesh.castShadow = false;
			mesh.receiveShadow = false;
			root.add(mesh);
			this.world.graphicsTierManager.registerTierMaterial(mesh, this.devConcrete, this.concrete);
		});
		bulbs.castShadow = false;
		bulbs.receiveShadow = false;
		root.add(bulbs);
		this.world.graphicsTierManager.registerTierMaterial(bulbs, this.devLampMaterial, this.lampMaterial);
	}

	private addUtilityInstances(root: THREE.Group, chunk: ChunkCoordinates, roads: RoadSegment[]): void
	{
		const candidates = roads.filter((road) =>
			!road.elevated && road.width <= 6 &&
			Math.sqrt(Math.pow(road.end.x - road.start.x, 2) +
				Math.pow(road.end.z - road.start.z, 2)) >= 14
		).slice(0, 4);
		if (candidates.length === 0)
		{
			return;
		}
		const poles = new THREE.InstancedMesh(
			this.utilityPoleGeometry,
			this.concrete,
			candidates.length * 2
		);
		const wirePositions: number[] = [];
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3(1, 1, 1);
		let poleIndex = 0;
		candidates.forEach((road) =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const length = Math.sqrt(dx * dx + dz * dz);
			const normalX = -dz / length;
			const normalZ = dx / length;
			[-1, 1].forEach((side) =>
			{
				const offset = side * (road.width / 2 + 2.4);
				const startX = road.start.x - chunk.x * RealLagosChunkBuilder.chunkSize + normalX * offset;
				const startZ = road.start.z - chunk.z * RealLagosChunkBuilder.chunkSize + normalZ * offset;
				const endX = road.end.x - chunk.x * RealLagosChunkBuilder.chunkSize + normalX * offset;
				const endZ = road.end.z - chunk.z * RealLagosChunkBuilder.chunkSize + normalZ * offset;
				[[startX, startZ], [endX, endZ]].forEach((point) =>
				{
					position.set(point[0], 3.2, point[1]);
					quaternion.set(0, 0, 0, 1);
					matrix.compose(position, quaternion, scale);
					poles.setMatrixAt(poleIndex++, matrix);
				});
				const steps = 10;
				for (let step = 0; step < steps; step++)
				{
					const t0 = step / steps;
					const t1 = (step + 1) / steps;
					wirePositions.push(
						startX + (endX - startX) * t0,
						6.2 - Math.sin(Math.PI * t0) * 0.8,
						startZ + (endZ - startZ) * t0,
						startX + (endX - startX) * t1,
						6.2 - Math.sin(Math.PI * t1) * 0.8,
						startZ + (endZ - startZ) * t1
					);
				}
			});
		});
		poles.instanceMatrix.needsUpdate = true;
		poles.castShadow = false;
		poles.receiveShadow = false;
		poles.name = 'Utility_Poles_Fallback';
		root.add(poles);
		this.world.graphicsTierManager.registerTierMaterial(poles, this.devConcrete, this.concrete);
		const wireGeometry = this.createLineGeometry(wirePositions);
		const wires = new THREE.LineSegments(
			wireGeometry,
			new THREE.LineBasicMaterial({ color: 0x262b2c })
		);
		wires.name = 'Utility_Wires_Fallback';
		root.add(wires);
	}

	private addMarketUmbrellas(root: THREE.Group, chunk: ChunkCoordinates, roads: RoadSegment[]): void
	{
		const candidates = roads.filter((road) =>
			!road.elevated &&
			road.width <= 8 &&
			road.highway !== 'motorway' &&
			road.highway !== 'trunk' &&
			Math.sqrt(Math.pow(road.end.x - road.start.x, 2) +
				Math.pow(road.end.z - road.start.z, 2)) >= 18
		).slice(0, 3);
		if (candidates.length === 0)
		{
			return;
		}

		const canopies = new THREE.InstancedMesh(
			this.marketUmbrellaGeometry,
			this.marketUmbrellaMaterial,
			candidates.length
		);
		const poles = new THREE.InstancedMesh(
			this.marketUmbrellaPoleGeometry,
			this.marketUmbrellaPoleMaterial,
			candidates.length
		);
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3(1, 1, 1);
		candidates.forEach((road, index) =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const length = Math.sqrt(dx * dx + dz * dz);
			const t = 0.3 + index * 0.2;
			const side = (chunk.x + chunk.z + index) % 2 === 0 ? -1 : 1;
			const offset = side * (road.width / 2 + 3.2);
			const localX = road.start.x + dx * t -
				chunk.x * RealLagosChunkBuilder.chunkSize - dz / length * offset;
			const localZ = road.start.z + dz * t -
				chunk.z * RealLagosChunkBuilder.chunkSize + dx / length * offset;

			position.set(localX, 2.85, localZ);
			matrix.compose(position, quaternion, scale);
			canopies.setMatrixAt(index, matrix);
			position.set(localX, 1.33, localZ);
			matrix.compose(position, quaternion, scale);
			poles.setMatrixAt(index, matrix);
		});
		canopies.instanceMatrix.needsUpdate = true;
		poles.instanceMatrix.needsUpdate = true;
		canopies.name = 'Lagos_Market_Umbrellas';
		poles.name = 'Lagos_Market_Umbrella_Poles';
		canopies.frustumCulled = false;
		poles.frustumCulled = false;
		canopies.castShadow = false;
		canopies.receiveShadow = false;
		poles.castShadow = false;
		poles.receiveShadow = false;
		root.add(canopies, poles);
	}

	private addHighVoltagePylons(
		root: THREE.Group,
		chunk: ChunkCoordinates,
		roads: RoadSegment[]
	): void
	{
		const road = roads.filter((candidate) =>
			candidate.highway === 'motorway' || candidate.highway === 'trunk' ||
			candidate.highway === 'primary'
		).filter((candidate) =>
			Math.sqrt(Math.pow(candidate.end.x - candidate.start.x, 2) +
				Math.pow(candidate.end.z - candidate.start.z, 2)) >= 40
		)[0];
		if (road === undefined)
		{
			return;
		}

		const dx = road.end.x - road.start.x;
		const dz = road.end.z - road.start.z;
		const length = Math.sqrt(dx * dx + dz * dz) || 1;
		const alongX = dx / length;
		const alongZ = dz / length;
		const acrossX = -alongZ;
		const acrossZ = alongX;
		const centerX = (road.start.x + road.end.x) / 2 -
			chunk.x * RealLagosChunkBuilder.chunkSize;
		const centerZ = (road.start.z + road.end.z) / 2 -
			chunk.z * RealLagosChunkBuilder.chunkSize;
		const vertices: number[] = [];
		const addLine = (a: number[], b: number[]): void =>
		{
			vertices.push(
				centerX + acrossX * a[0] + alongX * a[1], a[2],
				centerZ + acrossZ * a[0] + alongZ * a[1],
				centerX + acrossX * b[0] + alongX * b[1], b[2],
				centerZ + acrossZ * b[0] + alongZ * b[1]
			);
		};
		const levels = [
			{ y: 0, width: 3.2 },
			{ y: 5, width: 2.45 },
			{ y: 10, width: 1.65 },
			{ y: 15, width: 0.7 }
		];
		for (let index = 0; index < levels.length - 1; index++)
		{
			const lower = levels[index];
			const upper = levels[index + 1];
			[-1, 1].forEach((side) =>
			{
				addLine(
					[side * lower.width, 0, lower.y],
					[side * upper.width, 0, upper.y]
				);
			});
			addLine([-lower.width, 0, lower.y], [lower.width, 0, lower.y]);
			addLine([-upper.width, 0, upper.y], [upper.width, 0, upper.y]);
			addLine(
				[-lower.width, 0, lower.y],
				[upper.width, 0, upper.y]
			);
			addLine(
				[lower.width, 0, lower.y],
				[-upper.width, 0, upper.y]
			);
		}
		[-1, 0, 1].forEach((side) =>
		{
			addLine([side * 3.8, 0, 12.2], [side * 3.8, 0, 13]);
			for (let step = -3; step < 3; step++)
			{
				const t0 = step / 6;
				const t1 = (step + 1) / 6;
				const startAlong = t0 * 24;
				const endAlong = t1 * 24;
				const sag = (value: number): number => 16 - 2.2 * (1 - Math.pow(value, 2));
				const start = [
					centerX + alongX * startAlong + acrossX * side * 4.5,
					sag(t0),
					centerZ + alongZ * startAlong + acrossZ * side * 4.5
				];
				const end = [
					centerX + alongX * endAlong + acrossX * side * 4.5,
					sag(t1),
					centerZ + alongZ * endAlong + acrossZ * side * 4.5
				];
				vertices.push(start[0], start[1], start[2], end[0], end[1], end[2]);
			}
		});
		const geometry = this.createLineGeometry(vertices);
		const pylon = new THREE.LineSegments(
			geometry,
			new THREE.LineBasicMaterial({ color: 0x4c5556 })
		);
		root.add(pylon);
	}

	private createLineGeometry(positions: number[]): THREE.BufferGeometry
	{
		const geometry = new THREE.BufferGeometry();
		const vertexCount = positions.length / 3;
		const normals: number[] = [];
		const uvs: number[] = [];
		for (let index = 0; index < vertexCount; index++)
		{
			normals.push(0, 1, 0);
			uvs.push(0, 0);
		}
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		return geometry;
	}

	private addBridgeWater(
		root: THREE.Group,
		minX: number,
		maxX: number,
		minZ: number,
		maxZ: number
	): void
	{
		if (!Number.isFinite(minX) || this.district !== 'third_mainland_bridge')
		{
			return;
		}
		const width = Math.max(64, maxX - minX + 72);
		const depth = Math.max(64, maxZ - minZ + 72);
		const material = new THREE.MeshStandardMaterial({
			color: 0x4b8390,
			map: this.waterTexture,
			roughness: 0.28,
			metalness: 0.12,
			transparent: true,
			opacity: 0.9
		});
		this.world.graphicsTierManager.registerWetSurfaceMaterial(material);
		this.world.sky.csm.setupMaterial(material);
		const water = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
		water.name = 'Third_Mainland_Lagoon_Water';
		water.position.set((minX + maxX) / 2, -0.12, (minZ + maxZ) / 2);
		water.rotation.x = -Math.PI / 2;
		water.castShadow = false;
		water.receiveShadow = false;
		root.add(water);
		this.world.graphicsTierManager.registerTierMaterial(
			water,
			new THREE.MeshBasicMaterial({ color: 0x3e7482, map: this.waterTexture }),
			material
		);
		this.addLagoonBoat(
			root,
			width,
			depth,
			(minX + maxX) * 0.5,
			(minZ + maxZ) * 0.5
		);
	}

	private addLagoonBoat(
		root: THREE.Group,
		width: number,
		depth: number,
		centerX: number,
		centerZ: number
	): void
	{
		const travelsAlongZ = depth >= width;
		const crossSection = travelsAlongZ ? width : depth;
		const boat = new THREE.Group();
		boat.name = 'Lagoon_Passing_Boat';
		const hull = new THREE.Mesh(this.lagoonBoatHullGeometry, this.lagoonBoatHullMaterial);
		hull.position.y = 0.14;
		const bow = new THREE.Mesh(this.lagoonBoatBowGeometry, this.lagoonBoatHullMaterial);
		bow.rotation.z = -Math.PI / 2;
		bow.position.set(1.95, 0.18, 0);
		const cabin = new THREE.Mesh(
			this.lagoonBoatCabinGeometry,
			this.lagoonBoatCabinMaterial
		);
		cabin.position.set(-0.2, 0.58, 0);
		boat.add(hull, bow, cabin);
		if (travelsAlongZ)
		{
			boat.rotation.y = -Math.PI / 2;
		}
		root.add(boat);

		const chunkX = Number(root.userData.chunkX) || 0;
		const chunkZ = Number(root.userData.chunkZ) || 0;
		const lateralOffset = ((chunkX + chunkZ) % 2 === 0 ? 1 : -1) *
			Math.min(18, crossSection * 0.27);
		this.lagoonBoats.push({
			chunkKey: chunkX + ',' + chunkZ,
			mesh: boat,
			centerX,
			centerZ,
			travelLength: Math.max(24, (travelsAlongZ ? depth : width) - 18),
			lateralOffset,
			progress: Math.abs(chunkX * 13 + chunkZ * 7) % 100 / 100,
			travelsAlongZ
		});
	}

	private addHighwayOverpass(root: THREE.Group, chunk: ChunkCoordinates, roads: RoadSegment[]): void
	{
		if ((chunk.x + chunk.z) % 3 !== 0)
		{
			return;
		}
		const road = roads.filter((candidate) =>
			!candidate.elevated &&
			(candidate.highway === 'motorway' || candidate.highway === 'trunk' ||
				candidate.highway === 'primary')
		)[0];
		if (road === undefined)
		{
			return;
		}
		const dx = road.end.x - road.start.x;
		const dz = road.end.z - road.start.z;
		const rotation = -Math.atan2(dz, dx);
		const centerX = (road.start.x + road.end.x) / 2 -
			chunk.x * RealLagosChunkBuilder.chunkSize;
		const centerZ = (road.start.z + road.end.z) / 2 -
			chunk.z * RealLagosChunkBuilder.chunkSize;
		const bridgeWidth = road.width + 10;
		const supports = new THREE.InstancedMesh(
			new THREE.BoxGeometry(0.6, 4.6, 1),
			this.concrete,
			2
		);
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion().setFromAxisAngle(
			new THREE.Vector3(0, 1, 0),
			rotation
		);
		const scale = new THREE.Vector3(1, 1, 1);
		[-1, 1].forEach((side, index) =>
		{
			position.set(
				centerX + Math.sin(rotation) * side * bridgeWidth / 2,
				2.3,
				centerZ + Math.cos(rotation) * side * bridgeWidth / 2
			);
			matrix.compose(position, quaternion, scale);
			supports.setMatrixAt(index, matrix);
		});
		supports.instanceMatrix.needsUpdate = true;
		supports.castShadow = false;
		root.add(supports);
		this.world.graphicsTierManager.registerTierMaterial(supports, this.devConcrete, this.concrete);

		const overpass = new THREE.Mesh(
			new THREE.BoxGeometry(bridgeWidth, 0.35, 3.2),
			this.concrete
		);
		overpass.position.set(centerX, 4.8, centerZ);
		overpass.rotation.y = rotation;
		overpass.castShadow = false;
		root.add(overpass);
		this.world.graphicsTierManager.registerTierMaterial(overpass, this.devConcrete, this.concrete);

		const signCanvas = document.createElement('canvas');
		signCanvas.width = 512;
		signCanvas.height = 128;
		const context = signCanvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the Lagos expressway sign texture.');
		}
		context.fillStyle = '#08743d';
		context.fillRect(0, 0, signCanvas.width, signCanvas.height);
		context.strokeStyle = '#e6e1ca';
		context.lineWidth = 6;
		context.strokeRect(3, 3, signCanvas.width - 6, signCanvas.height - 6);
		context.fillStyle = '#ffffff';
		context.font = 'bold 34px Arial';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.fillText('IBADAN / OJOTA     LAGOS', signCanvas.width / 2, signCanvas.height / 2);
		const signTexture = new THREE.CanvasTexture(signCanvas);
		signTexture.encoding = THREE.sRGBEncoding;
		const sign = new THREE.Mesh(
			new THREE.PlaneGeometry(Math.min(bridgeWidth - 2, 12), 2.1),
			new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.DoubleSide })
		);
		sign.position.set(centerX, 6.25, centerZ);
		sign.rotation.y = rotation;
		sign.userData.route = 'IBADAN / OJOTA - LAGOS';
		root.add(sign);
	}

	private enqueueBusShelters(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[],
		busStops: BusStop[]
	): void
	{
		if (busStops.length === 0)
		{
			return;
		}
		enqueue(ChunkAssetPriority.StreetFurniture, () =>
		{
			const canopyGeometry = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI, 0, Math.PI / 2);
			const canopies = new THREE.InstancedMesh(
				canopyGeometry,
				new THREE.MeshStandardMaterial({ color: 0x123c5a, roughness: 0.65 }),
				busStops.length
			);
			const posts = new THREE.InstancedMesh(
				new THREE.CylinderGeometry(0.07, 0.09, 2.2, 5),
				this.concrete,
				busStops.length * 4
			);
			const boards = new THREE.InstancedMesh(
				new THREE.BoxGeometry(2.5, 1.2, 0.08),
				new THREE.MeshStandardMaterial({ color: 0x243b41, roughness: 0.42 }),
				busStops.length
			);
			const matrix = new THREE.Matrix4();
			const position = new THREE.Vector3();
			const quaternion = new THREE.Quaternion();
			const scale = new THREE.Vector3();
			let postIndex = 0;
			busStops.forEach((stop, index) =>
			{
				const nearest = roads.reduce((best, road) =>
				{
					const roadCenter = new THREE.Vector3(
						(road.start.x + road.end.x) / 2,
						0,
						(road.start.z + road.end.z) / 2
					);
					const distance = roadCenter.distanceTo(new THREE.Vector3(
						stop.position.x, 0, stop.position.z
					));
					return best === undefined || distance < best.distance ?
						{ road, distance } : best;
				}, undefined as { road: RoadSegment; distance: number });
				const road = nearest === undefined ? undefined : nearest.road;
				const rotation = road === undefined ? 0 :
					-Math.atan2(road.end.z - road.start.z, road.end.x - road.start.x);
				const side = stop.position.x < (road === undefined ? stop.position.x :
					(road.start.x + road.end.x) / 2) ? -1 : 1;
				const localX = stop.position.x - chunk.x * RealLagosChunkBuilder.chunkSize +
					Math.sin(rotation) * side * 5.4;
				const localZ = stop.position.z - chunk.z * RealLagosChunkBuilder.chunkSize +
					Math.cos(rotation) * side * 5.4;
				position.set(localX, 2.25, localZ);
				quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation);
				scale.set(2.1, 1, 1.25);
				matrix.compose(position, quaternion, scale);
				canopies.setMatrixAt(index, matrix);
				[-1, 1].forEach((along) =>
				{
					[-1, 1].forEach((sideOffset) =>
					{
						position.set(
							localX + Math.cos(rotation) * along * 2.6 +
								Math.sin(rotation) * sideOffset * 1.1,
							1.1,
							localZ - Math.sin(rotation) * along * 2.6 +
								Math.cos(rotation) * sideOffset * 1.1
						);
						quaternion.set(0, 0, 0, 1);
						scale.set(1, 1, 1);
						matrix.compose(position, quaternion, scale);
						posts.setMatrixAt(postIndex++, matrix);
					});
				});
				position.set(
					localX - Math.sin(rotation) * 1.15,
					1.35,
					localZ - Math.cos(rotation) * 1.15
				);
				quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation);
				scale.set(1, 1, 1);
				matrix.compose(position, quaternion, scale);
				boards.setMatrixAt(index, matrix);
				const boardX = localX - Math.sin(rotation) * 1.15;
				const boardZ = localZ - Math.cos(rotation) * 1.15;
				const header = new THREE.Mesh(
					new THREE.PlaneGeometry(2.2, 0.44),
					new THREE.MeshBasicMaterial({
						map: this.createMapLabel(stop.name || 'LAGOS BRT', '#123c5a'),
						side: THREE.DoubleSide
					})
				);
				header.position.set(
					boardX - Math.sin(rotation) * 0.08,
					1.58,
					boardZ - Math.cos(rotation) * 0.08
				);
				header.rotation.y = rotation;
				root.add(header);
			});
			[canopies, posts, boards].forEach((mesh) =>
			{
				mesh.instanceMatrix.needsUpdate = true;
				mesh.castShadow = false;
				mesh.receiveShadow = false;
				root.add(mesh);
			});
			this.world.graphicsTierManager.registerTierMaterial(
				canopies,
				new THREE.MeshBasicMaterial({ color: 0x123c5a }),
				canopies.material
			);
			this.world.graphicsTierManager.registerTierMaterial(posts, this.devConcrete, this.concrete);
		});
	}

	private enqueueBuilding(
		enqueue: ChunkAssetEnqueuer,
		bodies: CANNON.Body[],
		building: BuildingFootprint
	): void
	{
		enqueue(ChunkAssetPriority.StructureCollider, () =>
		{
			const body = new CANNON.Body({ mass: 0 });
			body.addShape(new CANNON.Box(new CANNON.Vec3(
				building.width / 2,
				building.height / 2,
				building.depth / 2
			)));
			body.position.set(building.center.x, building.height / 2, building.center.z);
			this.world.physicsWorld.addBody(body);
			bodies.push(body);
		});
	}

	private enqueueBuildingBatch(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		buildings: BuildingFootprint[]
	): void
	{
		this.buildingMaterials.forEach((ultraMaterial, variant) =>
		{
			const variantBuildings = buildings.filter((building) => building.variant === variant);
			if (variantBuildings.length === 0)
			{
				return;
			}
			enqueue(ChunkAssetPriority.BackgroundProp, () =>
			{
				const batch = new THREE.Geometry();
				variantBuildings.forEach((building) =>
				{
					const shape = new THREE.Shape();
					building.points.forEach((point, index) =>
					{
						const x = point.x - building.center.x;
						const y = building.center.z - point.z;
						if (index === 0)
						{
							shape.moveTo(x, y);
						}
						else
						{
							shape.lineTo(x, y);
						}
					});
					shape.closePath();
					const geometry = new THREE.ExtrudeGeometry(shape, {
						depth: building.height,
						bevelEnabled: false
					});
					geometry.rotateX(-Math.PI / 2);
					geometry.faces.forEach((face) =>
					{
						face.materialIndex = Math.abs(face.normal.y) > 0.7 ? 1 : 0;
					});
					this.world.surfaceTextures.applyWorldScaledUVs(
						geometry,
						8,
						chunk.x * 31 + chunk.z * 17 + building.variant
					);
					geometry.applyMatrix4(new THREE.Matrix4().setPosition(new THREE.Vector3(
						building.center.x - chunk.x * RealLagosChunkBuilder.chunkSize,
						0,
						building.center.z - chunk.z * RealLagosChunkBuilder.chunkSize
					)));
					batch.merge(geometry);
					geometry.dispose();
				});
				batch.computeBoundingSphere();
				const mesh = new THREE.Mesh(batch, [ultraMaterial, this.buildingBatchConcrete]);
				mesh.castShadow = false;
				mesh.receiveShadow = false;
				root.add(mesh);
				this.world.sky.csm.setupMaterial(ultraMaterial);
				this.world.graphicsTierManager.registerTierMaterial(
					mesh,
					[this.devBuildingMaterials[variant], this.devBuildingBatchConcrete],
					[ultraMaterial, this.buildingBatchConcrete]
				);
			});
		});
	}

	private enqueueStreetSigns(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[]
	): void
	{
		const seenNames: string[] = [];
		roads.forEach((road) =>
		{
			if (road.name === undefined || road.name.trim().length === 0 ||
				seenNames.indexOf(road.name) !== -1 || seenNames.length >= 3)
			{
				return;
			}
			seenNames.push(road.name);
			enqueue(ChunkAssetPriority.BackgroundProp, () =>
			{
				const dx = road.end.x - road.start.x;
				const dz = road.end.z - road.start.z;
				const length = Math.sqrt(dx * dx + dz * dz) || 1;
				const centerX = (road.start.x + road.end.x) * 0.5;
				const centerZ = (road.start.z + road.end.z) * 0.5;
				const sideOffset = road.width / 2 + 1.4;
				const localX = centerX - (dz / length) * sideOffset -
					chunk.x * RealLagosChunkBuilder.chunkSize;
				const localZ = centerZ + (dx / length) * sideOffset -
					chunk.z * RealLagosChunkBuilder.chunkSize;
				const post = new THREE.Mesh(
					new THREE.CylinderGeometry(0.055, 0.075, 2.3, 5),
					new THREE.MeshBasicMaterial({ color: 0xe7e2d4 })
				);
				post.position.set(localX, 1.15, localZ);
				root.add(post);

				const label = this.createMapLabel(road.name, '#087542');
				const sign = new THREE.Mesh(
					this.streetSignGeometry,
					new THREE.MeshBasicMaterial({ map: label, side: THREE.DoubleSide })
				);
				sign.position.set(localX, 2.05, localZ);
				sign.rotation.y = -Math.atan2(dz, dx);
				root.add(sign);
			});
		});
	}

	private enqueueNamedPlaceSigns(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		places: NamedPlace[]
	): void
	{
		places.slice(0, 4).forEach((place) =>
		{
			enqueue(ChunkAssetPriority.BackgroundProp, () =>
			{
				const localX = place.position.x - chunk.x * RealLagosChunkBuilder.chunkSize;
				const localZ = place.position.z - chunk.z * RealLagosChunkBuilder.chunkSize;
				const isLandmark = place.category === 'historic' ||
					place.category === 'museum' || place.category === 'monument';
				if (isLandmark)
				{
					const pedestal = new THREE.Mesh(
						new THREE.CylinderGeometry(0.55, 0.72, 0.45, 8),
						this.concrete
					);
					pedestal.position.set(localX, 0.23, localZ);
					root.add(pedestal);
				}
				const post = new THREE.Mesh(
					new THREE.CylinderGeometry(0.06, 0.08, 1.8, 5),
					new THREE.MeshBasicMaterial({ color: 0xe7e2d4 })
				);
				post.position.set(localX, 0.9, localZ);
				root.add(post);
				const plaque = new THREE.Mesh(
					new THREE.PlaneGeometry(2.4, 0.62),
					new THREE.MeshBasicMaterial({
						map: this.createMapLabel(
							place.name + '\n' + place.category.toUpperCase(),
							'#263b3b'
						),
						side: THREE.DoubleSide
					})
				);
				plaque.position.set(localX, 1.85, localZ);
				root.add(plaque);
			});
		});
	}

	private enqueueMarylandGenerators(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		buildings: BuildingFootprint[]
	): void
	{
		if (this.district !== 'maryland' || buildings.length === 0 ||
			root.getObjectByName('Maryland_Generator_Models') !== undefined)
		{
			return;
		}

		enqueue(ChunkAssetPriority.StreetFurniture, () =>
		{
			if (root.getObjectByName('Maryland_Generator_Models') !== undefined)
			{
				return;
			}
			const addGenerators = (): void =>
			{
				const generators = new THREE.Group();
				generators.name = 'Maryland_Generator_Models';
				buildings.slice(0, 2).forEach((building, index) =>
				{
					const clone = this.marylandGeneratorModel.clone(true);
					const bounds = new THREE.Box3().setFromObject(clone);
					const size = bounds.getSize(new THREE.Vector3());
					if (size.y > 0)
					{
						const scale = 2.1 / size.y;
						clone.scale.setScalar(scale);
						clone.updateMatrixWorld(true);
						const scaledBounds = new THREE.Box3().setFromObject(clone);
						clone.position.y -= scaledBounds.min.y;
						const indicator = new THREE.Mesh(
							new THREE.SphereGeometry(0.06 / scale, 8, 6),
							new THREE.MeshBasicMaterial({ color: 0xffb347 })
						);
						indicator.name = 'Maryland_Generator_Indicator';
						indicator.position.set(
							(bounds.min.x + bounds.max.x) / 2,
							bounds.max.y + 0.08 / scale,
							(bounds.min.z + bounds.max.z) / 2
						);
						indicator.visible = this.marylandGeneratorOwnedCount > 0;
						clone.add(indicator);
					}
					else
					{
						clone.position.y = 0;
					}

					const localX = building.center.x - chunk.x * RealLagosChunkBuilder.chunkSize;
					const localZ = building.center.z - chunk.z * RealLagosChunkBuilder.chunkSize;
					const side = index === 0 ? -1 : 1;
					clone.position.x = localX + side * (building.width / 2 + 1.35);
					clone.position.z = localZ + (index === 0 ? building.depth * 0.15 :
						-building.depth * 0.15);
					clone.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
					generators.add(clone);
				});
				root.add(generators);
			};

			if (this.marylandGeneratorModel !== undefined)
			{
				addGenerators();
				return;
			}
			if (this.marylandGeneratorLoadStarted)
			{
				this.marylandGeneratorLoadCallbacks.push(addGenerators);
				return;
			}
			this.marylandGeneratorLoadStarted = true;
			this.marylandGeneratorLoader.load(
				'/models/generator.glb',
				(gltf) =>
				{
					this.marylandGeneratorModel = gltf.scene as unknown as THREE.Group;
					addGenerators();
					this.marylandGeneratorLoadCallbacks.forEach((callback) => callback());
					this.marylandGeneratorLoadCallbacks = [];
				},
				undefined,
				(error) => console.error('Unable to load Maryland generator model.', error)
			);
		});
	}

	private enqueueDirectionalSigns(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[]
	): void
	{
		if (this.district === 'maryland')
		{
			const signLocation = this.findMarylandSignPosition();
			if (signLocation === undefined || signLocation.chunkKey !== chunk.key)
			{
				return;
			}
			enqueue(ChunkAssetPriority.BackgroundProp, () =>
			{
				const dx = signLocation.road.end.x - signLocation.road.start.x;
				const dz = signLocation.road.end.z - signLocation.road.start.z;
				const span = Math.max(12.2, Math.min(signLocation.road.width + 3.6, 20));
				const group = new THREE.Group();
				group.position.set(
					signLocation.position.x - chunk.x * RealLagosChunkBuilder.chunkSize,
					0,
					signLocation.position.z - chunk.z * RealLagosChunkBuilder.chunkSize
				);
				group.rotation.y = -Math.atan2(dz, dx) - Math.PI / 2 +
					(signLocation.road.oneway === -1 ? Math.PI : 0);
				[-1, 1].forEach((side) =>
				{
					const post = new THREE.Mesh(
						this.gantryPostGeometry,
						this.gantrySteelMaterial
					);
					post.position.set(side * span / 2, 3.6, 0);
					group.add(post);
				});
				const beam = new THREE.Mesh(
					this.gantryBeamGeometry,
					this.gantrySteelMaterial
				);
				beam.position.y = 7.32;
				beam.scale.x = span;
				group.add(beam);
				const lowerChord = new THREE.Mesh(
					this.gantryBeamGeometry,
					this.gantrySteelMaterial
				);
				lowerChord.position.y = 6.93;
				lowerChord.scale.x = span;
				group.add(lowerChord);
				[-1, 1].forEach((side) =>
				{
					const outerX = side * (span / 2 - 0.16);
					const innerX = side * (span / 2 - 1.65);
					const lowerY = 6.93;
					const upperY = 7.32;
					const brace = new THREE.Mesh(
						this.gantryBraceGeometry,
						this.gantrySteelMaterial
					);
					brace.position.set(
						(outerX + innerX) / 2,
						(lowerY + upperY) / 2,
						0
					);
					brace.rotation.z = Math.atan2(upperY - lowerY, innerX - outerX);
					brace.scale.x = Math.sqrt(
						(innerX - outerX) * (innerX - outerX) +
							(upperY - lowerY) * (upperY - lowerY)
					);
					group.add(brace);
				});

				const board = new THREE.Mesh(
					this.gantryBoardGeometry,
					this.gantryBoardMaterial
				);
				board.position.y = 6.2;
				group.add(board);
				const labels = new THREE.Mesh(
					this.gantryLabelGeometry,
					this.gantryLabelMaterial
				);
				labels.position.set(0, 6.2, 0.1);
				group.add(labels);
				root.add(group);
			});
			return;
		}
		if (Math.abs(chunk.x * 13 + chunk.z * 7) % 3 !== 0)
		{
			return;
		}
		const road = roads.filter((candidate) =>
			!candidate.elevated &&
			(candidate.highway === 'motorway' || candidate.highway === 'trunk' ||
				candidate.highway === 'primary')
		)[0];
		if (road === undefined)
		{
			return;
		}
		enqueue(ChunkAssetPriority.BackgroundProp, () =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const rotation = -Math.atan2(dz, dx);
			const centerX = (road.start.x + road.end.x) / 2 -
				chunk.x * RealLagosChunkBuilder.chunkSize +
				Math.sin(rotation) * (road.width / 2 + 3.2);
			const centerZ = (road.start.z + road.end.z) / 2 -
				chunk.z * RealLagosChunkBuilder.chunkSize +
				Math.cos(rotation) * (road.width / 2 + 3.2);
			const group = new THREE.Group();
			group.position.set(centerX, 0, centerZ);
			group.rotation.y = rotation;
			const postMaterial = new THREE.MeshBasicMaterial({ color: 0xe4e5d8 });
			[-2.2, 2.2].forEach((x) =>
			{
				const post = new THREE.Mesh(
					new THREE.CylinderGeometry(0.08, 0.11, 3.3, 5),
					postMaterial
				);
				post.position.set(x, 1.65, 0);
				group.add(post);
			});
			const board = new THREE.Mesh(
				new THREE.BoxGeometry(5.2, 1.45, 0.16),
				new THREE.MeshBasicMaterial({ color: 0x08633e })
			);
			board.position.set(0, 2.6, 0);
			group.add(board);
			const label = new THREE.Mesh(
				new THREE.PlaneGeometry(4.95, 1.15),
				new THREE.MeshBasicMaterial({
					map: this.createMapLabel(
						'AIRPORT IKEJA â†–  IKORODU â†—\nLAGOS',
						'#087542',
						512,
						128
					),
					side: THREE.DoubleSide
				})
			);
			label.position.set(0, 2.6, 0.09);
			group.add(label);
			root.add(group);
		});
	}

	private findMarylandSignPosition(): {
		chunkKey: string;
		road: RoadSegment;
		position: ProjectedPoint;
	} | undefined
	{
		let nearest: {
			chunkKey: string;
			road: RoadSegment;
			position: ProjectedPoint;
		} | undefined;
		let nearestStopDistance = Number.POSITIVE_INFINITY;
		Object.keys(this.chunkContents).forEach((chunkKey) =>
		{
			const content = this.chunkContents[chunkKey];
			if (content.busStops.length === 0)
			{
				return;
			}
			const majorRoads = content.roads.filter((road) =>
				!road.elevated &&
				(road.highway === 'motorway' || road.highway === 'trunk' ||
					road.highway === 'primary')
			);
			const directedMajorRoads = majorRoads.filter((road) =>
				road.oneway !== undefined
			);
			const signRoads = directedMajorRoads.length === 0 ?
				majorRoads : directedMajorRoads;
			signRoads.forEach((road) =>
			{
				const roadX = road.end.x - road.start.x;
				const roadZ = road.end.z - road.start.z;
				const roadLengthSquared = roadX * roadX + roadZ * roadZ;
				if (roadLengthSquared < 64)
				{
					return;
				}
				content.busStops.forEach((stop) =>
				{
					const offsetX = stop.position.x - road.start.x;
					const offsetZ = stop.position.z - road.start.z;
					const along = Math.max(0, Math.min(1,
						(offsetX * roadX + offsetZ * roadZ) / roadLengthSquared
					));
					const position = {
						x: road.start.x + along * roadX,
						z: road.start.z + along * roadZ
					};
					const stopDistance = Math.sqrt(
						(position.x - stop.position.x) * (position.x - stop.position.x) +
							(position.z - stop.position.z) * (position.z - stop.position.z)
					);
					if (stopDistance <= 140 && stopDistance < nearestStopDistance)
					{
						nearestStopDistance = stopDistance;
						nearest = { chunkKey, road, position };
					}
				});
			});
		});
		return nearest;
	}

	private enqueuePoliceBooth(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[]
	): void
	{
		if (Math.abs(chunk.x * 5 + chunk.z * 11) % 4 !== 0)
		{
			return;
		}
		const road = roads.filter((candidate) =>
			!candidate.elevated &&
			(candidate.highway === 'primary' || candidate.highway === 'trunk' ||
				candidate.highway === 'motorway')
		)[0];
		if (road === undefined)
		{
			return;
		}
		enqueue(ChunkAssetPriority.BackgroundProp, () =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const rotation = -Math.atan2(dz, dx);
			const side = Math.abs(chunk.x + chunk.z) % 2 === 0 ? 1 : -1;
			const localX = (road.start.x + road.end.x) / 2 -
				chunk.x * RealLagosChunkBuilder.chunkSize +
				Math.sin(rotation) * side * (road.width / 2 + 5);
			const localZ = (road.start.z + road.end.z) / 2 -
				chunk.z * RealLagosChunkBuilder.chunkSize +
				Math.cos(rotation) * side * (road.width / 2 + 5);
			const booth = new THREE.Group();
			booth.position.set(localX, 0, localZ);
			booth.rotation.y = rotation;
			const shell = new THREE.Mesh(
				new THREE.BoxGeometry(3.2, 2.2, 2.6),
				new THREE.MeshBasicMaterial({ color: 0xe1dfd3 })
			);
			shell.position.y = 1.1;
			booth.add(shell);
			const roof = new THREE.Mesh(
				new THREE.BoxGeometry(3.4, 0.18, 2.8),
				new THREE.MeshBasicMaterial({ color: 0x244a59 })
			);
			roof.position.y = 2.28;
			booth.add(roof);
			const window = new THREE.Mesh(
				new THREE.BoxGeometry(1.7, 0.72, 0.05),
				new THREE.MeshBasicMaterial({ color: 0x29414a })
			);
			window.position.set(0, 1.48, 1.33);
			booth.add(window);
			const plaque = new THREE.Mesh(
				new THREE.PlaneGeometry(2.55, 0.5),
				new THREE.MeshBasicMaterial({
					map: this.createMapLabel('POLICE  /  LASTMA', '#f4f2e8'),
					side: THREE.DoubleSide
				})
			);
			plaque.position.set(0, 0.56, 1.34);
			booth.add(plaque);
			root.add(booth);
		});
	}

	private enqueueBlackStallionBillboard(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		roads: RoadSegment[]
	): void
	{
		if (Math.abs(chunk.x * 17 + chunk.z * 5) % 5 !== 0)
		{
			return;
		}
		const road = roads.filter((candidate) =>
			!candidate.elevated &&
			(candidate.highway === 'primary' || candidate.highway === 'trunk' ||
				candidate.highway === 'motorway')
		)[0];
		if (road === undefined)
		{
			return;
		}
		enqueue(ChunkAssetPriority.BackgroundProp, () =>
		{
			const dx = road.end.x - road.start.x;
			const dz = road.end.z - road.start.z;
			const rotation = -Math.atan2(dz, dx);
			const localX = (road.start.x + road.end.x) / 2 -
				chunk.x * RealLagosChunkBuilder.chunkSize -
				Math.sin(rotation) * (road.width / 2 + 6);
			const localZ = (road.start.z + road.end.z) / 2 -
				chunk.z * RealLagosChunkBuilder.chunkSize -
				Math.cos(rotation) * (road.width / 2 + 6);
			const billboard = new THREE.Group();
			billboard.position.set(localX, 0, localZ);
			billboard.rotation.y = rotation;
			const posts = new THREE.InstancedMesh(
				this.billboardPostGeometry,
				this.billboardPostMaterial,
				2
			);
			const postMatrix = new THREE.Matrix4();
			const postPosition = new THREE.Vector3();
			const postQuaternion = new THREE.Quaternion();
			const postScale = new THREE.Vector3(1, 1, 1);
			[-2.7, 2.7].forEach((x) =>
			{
				postPosition.set(x, 2.05, 0);
				postMatrix.compose(postPosition, postQuaternion, postScale);
				posts.setMatrixAt(x < 0 ? 0 : 1, postMatrix);
			});
			posts.name = 'Lagos_Billboard_Posts';
			posts.instanceMatrix.needsUpdate = true;
			posts.castShadow = false;
			posts.receiveShadow = false;
			billboard.add(posts);
			const board = new THREE.Mesh(
				this.billboardBoardGeometry,
				this.billboardBoardMaterial
			);
			board.name = 'Lagos_Billboard_Frame';
			board.position.y = 4;
			billboard.add(board);
			const poster = new THREE.Mesh(
				this.billboardPosterGeometry,
				this.billboardPosterMaterials[
					Math.abs(chunk.x * 17 + chunk.z * 5) %
						this.billboardPosterMaterials.length
				]
			);
			poster.position.set(0, 4, 0.1);
			billboard.add(poster);
			root.add(billboard);
			if (this.world.billboardAdManager !== undefined)
			{
				this.world.billboardAdManager.registerScreen(
					poster,
					'BLACK_STALLION_BB_' + this.district + '_' + chunk.x + '_' + chunk.z,
					chunk.key,
					'medium',
					1500
				);
			}
		});
	}

	private createRoadsideBillboardTexture(variant: number): THREE.CanvasTexture
	{
		const campaigns = [
			{
				title: 'BLACK STALLION',
				subtitle: 'ENERGY DRINK',
				footer: 'COLD / REFRESHING / LAGOS',
				colors: ['#11171a', '#173b35', '#c68c2f']
			},
			{
				title: 'MAINLAND MOBILE',
				subtitle: 'DATA / VOICE / AIRTIME',
				footer: 'STAY CONNECTED',
				colors: ['#113444', '#087f8c', '#d2bd67']
			},
			{
				title: 'MAINLAND CEMENT',
				subtitle: 'CEMENT / BLOCKS / DELIVERY',
				footer: 'BUILDING LAGOS',
				colors: ['#343638', '#6c503e', '#d3a45d']
			},
			{
				title: 'MAMA TITI STORES',
				subtitle: 'PROVISIONS / POS / COLD DRINKS',
				footer: 'YOUR NEIGHBOURHOOD SHOP',
				colors: ['#23483d', '#527b55', '#dfa64d']
			},
			{
				title: 'LAGOS TAILORING',
				subtitle: 'SCHOOL / OFFICE / PARTY WEAR',
				footer: 'MADE TO FIT',
				colors: ['#382c3b', '#704553', '#c88d5a']
			}
		];
		const campaign = campaigns[variant % campaigns.length];
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 256;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create a Lagos roadside billboard texture.');
		}
		const background = context.createLinearGradient(0, 0, canvas.width, canvas.height);
		background.addColorStop(0, campaign.colors[0]);
		background.addColorStop(0.58, campaign.colors[1]);
		background.addColorStop(1, campaign.colors[2]);
		context.fillStyle = background;
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = 'rgba(14, 17, 18, 0.34)';
		context.fillRect(0, 190, canvas.width, 66);
		context.strokeStyle = campaign.colors[2];
		context.lineWidth = 7;
		context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
		context.fillStyle = '#fff0c5';
		context.font = 'bold 36px Arial';
		context.textAlign = 'center';
		context.fillText(campaign.title, canvas.width / 2, 82, canvas.width - 44);
		context.fillStyle = '#ffffff';
		context.font = 'bold 23px Arial';
		context.fillText(campaign.subtitle, canvas.width / 2, 139, canvas.width - 44);
		context.fillStyle = '#fff0c5';
		context.font = 'bold 19px Arial';
		context.fillText(campaign.footer, canvas.width / 2, 226, canvas.width - 36);
		const texture = new THREE.CanvasTexture(canvas);
		texture.encoding = THREE.sRGBEncoding;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = true;
		texture.needsUpdate = true;
		texture.name = 'Lagos_Roadside_Billboard_' + variant;
		return texture;
	}

	private enqueueBuildingPlaques(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		buildings: BuildingFootprint[]
	): void
	{
		let added = 0;
		buildings.forEach((building) =>
		{
			const title = building.name || building.amenity;
			if (title === undefined || title.length === 0 || added >= 4)
			{
				return;
			}
			added++;
			enqueue(ChunkAssetPriority.BackgroundProp, () =>
			{
				const canvasTexture = this.createMapLabel(
					building.address ? title + ' Â· ' + building.address : title,
					'#263b3b'
				);
				const plaque = new THREE.Mesh(
					new THREE.PlaneGeometry(2.2, 0.48),
					new THREE.MeshBasicMaterial({
						map: canvasTexture,
						side: THREE.DoubleSide
					})
				);
				plaque.position.set(
					building.center.x - chunk.x * RealLagosChunkBuilder.chunkSize,
					Math.min(building.height - 0.7, 2.4),
					building.center.z - chunk.z * RealLagosChunkBuilder.chunkSize +
						building.depth / 2 + 0.08
				);
				root.add(plaque);
			});
		});
	}

	private createDirectionalSignAtlas(): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		canvas.width = 768;
		canvas.height = 128;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the Maryland direction-sign atlas.');
		}
		const destinations = ['MARYLAND', 'IKEJA', 'IKORODU RD'];
		destinations.forEach((destination, index) =>
		{
			const left = index * 256;
			context.fillStyle = '#087542';
			context.fillRect(left, 0, 256, 128);
			context.strokeStyle = '#e2dfd3';
			context.lineWidth = 4;
			context.strokeRect(left + 3, 3, 250, 122);
			context.strokeStyle = '#ffffff';
			context.lineWidth = 7;
			context.lineCap = 'square';
			context.beginPath();
			if (index === 0)
			{
				context.moveTo(left + 47, 64);
				context.lineTo(left + 20, 64);
				context.lineTo(left + 32, 52);
				context.moveTo(left + 20, 64);
				context.lineTo(left + 32, 76);
			}
			else if (index === 1)
			{
				context.moveTo(left + 33, 78);
				context.lineTo(left + 33, 50);
				context.lineTo(left + 21, 62);
				context.moveTo(left + 33, 50);
				context.lineTo(left + 45, 62);
			}
			else
			{
				context.moveTo(left + 19, 64);
				context.lineTo(left + 46, 64);
				context.lineTo(left + 34, 52);
				context.moveTo(left + 46, 64);
				context.lineTo(left + 34, 76);
			}
			context.stroke();
			context.fillStyle = '#ffffff';
			context.font = 'bold ' + (index === 2 ? 21 : 23) + 'px Arial';
			context.textAlign = 'center';
			context.textBaseline = 'middle';
			context.fillText(destination, left + 150, 64, 190);
		});
		const texture = new THREE.CanvasTexture(canvas);
		texture.encoding = THREE.sRGBEncoding;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = true;
		texture.needsUpdate = true;
		texture.name = 'Maryland_Direction_Sign_Atlas';
		return texture;
	}

	private createDirectionalSignLabelGeometry(): THREE.BufferGeometry
	{
		const panelWidth = 3.82;
		const positions: number[] = [];
		const uvs: number[] = [];
		const indices: number[] = [];
		for (let panel = 0; panel < 3; panel++)
		{
			const left = -panelWidth * 1.5 + panel * panelWidth;
			const right = left + panelWidth;
			const bottom = -0.5;
			const top = 0.5;
			const firstVertex = panel * 4;
			positions.push(
				left, bottom, 0,
				right, bottom, 0,
				right, top, 0,
				left, top, 0
			);
			uvs.push(
				panel / 3, 1,
				(panel + 1) / 3, 1,
				(panel + 1) / 3, 0,
				panel / 3, 0
			);
			indices.push(
				firstVertex, firstVertex + 1, firstVertex + 2,
				firstVertex, firstVertex + 2, firstVertex + 3
			);
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setIndex(indices);
		geometry.computeVertexNormals();
		geometry.name = 'Maryland_Direction_Sign_Labels';
		return geometry;
	}

	private createMapLabel(
		text: string,
		background: string,
		width: number = 256,
		height: number = 64
	): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create an offline map label texture.');
		}
		context.fillStyle = background;
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.strokeStyle = '#f0f1df';
		context.lineWidth = Math.max(2, height * 0.023);
		context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
		context.fillStyle = '#ffffff';
		context.font = 'bold ' + Math.floor(height * 0.34) + 'px Arial';
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		const lines = text.split('\n');
		const lineHeight = Math.floor(height * 0.38);
		while (lines.some((line) => context.measureText(line).width > width - 28) &&
			parseInt(context.font, 10) > Math.floor(height * 0.2))
		{
			const fontSize = Math.max(
				Math.floor(height * 0.2),
				parseInt(context.font, 10) - 1
			);
			context.font = 'bold ' + fontSize + 'px Arial';
		}
		lines.forEach((line, index) =>
		{
			const y = lines.length === 1 ? canvas.height / 2 :
				canvas.height / 2 + (index - (lines.length - 1) / 2) * lineHeight;
			context.fillText(line, canvas.width / 2, y, width - 28);
		});
		const texture = new THREE.CanvasTexture(canvas);
		texture.encoding = THREE.sRGBEncoding;
		texture.needsUpdate = true;
		return texture;
	}

	private enqueueGround(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		bodies: CANNON.Body[],
		content?: ChunkContent
	): void
	{
		enqueue(ChunkAssetPriority.GroundCollider, () =>
		{
			const size = RealLagosChunkBuilder.chunkSize;
			const fallbackTexture = this.world.surfaceTextures.groundFallback;
			const geometry = this.createGroundGeometry(
				RealLagosChunkBuilder.terrainSegments
			);
			const ultraMaterial = new THREE.MeshStandardMaterial({
				color: 0xffffff,
				map: fallbackTexture,
				roughness: 0.98
			});
			const devMaterial = new THREE.MeshBasicMaterial({
				color: 0xffffff,
				map: fallbackTexture
			});
			const ground = new THREE.Mesh(geometry, ultraMaterial);
			ground.receiveShadow = false;
			root.add(ground);
			this.world.graphicsTierManager.registerTierMaterial(
				ground,
				devMaterial,
				ultraMaterial
			);

			const collider = new CANNON.Body({ mass: 0 });
			collider.addShape(new CANNON.Box(new CANNON.Vec3(size / 2, 0.1, size / 2)));
			collider.position.set(
				(chunk.x + 0.5) * size,
				-0.1,
				(chunk.z + 0.5) * size
			);
			this.world.physicsWorld.addBody(collider);
			bodies.push(collider);

			const resource: GroundChunkResource = {
				mesh: ground,
				geometry,
				devMaterial,
				ultraMaterial,
				collider,
				texture: fallbackTexture,
				texturePriority: 0
			};
			this.groundChunks[chunk.key] = resource;
			this.loadOfflineGroundTile(chunk, resource);
			if (!this.offlineProcedural)
			{
				this.loadSatelliteGround(chunk, resource);
				this.loadTerrainElevation(chunk, content, resource, bodies);
			}
		});
	}

	private createGroundGeometry(segments: number): THREE.BufferGeometry
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const columns = segments + 1;
		const vertices: number[] = [];
		const uvs: number[] = [];
		const indices: number[] = [];
		for (let row = 0; row < columns; row++)
		{
			for (let column = 0; column < columns; column++)
			{
				vertices.push(column / segments * size, 0, row / segments * size);
				uvs.push(column / segments, 1 - row / segments);
			}
		}
		for (let row = 0; row < segments; row++)
		{
			for (let column = 0; column < segments; column++)
			{
				const a = row * columns + column;
				const b = a + columns;
				indices.push(a, b, a + 1, b, b + 1, a + 1);
			}
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setIndex(indices);
		geometry.computeVertexNormals();
		return geometry;
	}

	private loadOfflineGroundTile(
		chunk: ChunkCoordinates,
		resource: GroundChunkResource
	): void
	{
		const path = this.groundTilePaths[chunk.key];
		if (path === undefined)
		{
			return;
		}
		new THREE.TextureLoader().load(path, (texture) =>
		{
			if (this.groundChunks[chunk.key] !== resource)
			{
				texture.dispose();
				return;
			}
			texture.encoding = THREE.sRGBEncoding;
			this.setGroundTexture(resource, texture, 1);
		}, undefined, (error) =>
		{
			if (!RealLagosChunkBuilder.offlineGroundWarningShown)
			{
				RealLagosChunkBuilder.offlineGroundWarningShown = true;
				console.warn('Offline ground imagery could not be loaded; retaining the procedural ground texture.', error);
			}
		});
	}

	private loadSatelliteGround(
		chunk: ChunkCoordinates,
		resource: GroundChunkResource
	): void
	{
		const bounds = this.getChunkBounds(chunk);
		LagosMapTiles.loadSatelliteMosaic(bounds, 256, 256, 4).then((mosaic) =>
		{
			if (this.groundChunks[chunk.key] !== resource ||
				mosaic.loadedTiles === 0 || mosaic.loadedTiles !== mosaic.totalTiles)
			{
				return;
			}
			const texture = new THREE.CanvasTexture(mosaic.canvas);
			texture.encoding = THREE.sRGBEncoding;
			texture.anisotropy = 2;
			texture.needsUpdate = true;
			this.setGroundTexture(resource, texture, 2);
		}).catch((error: Error) =>
		{
			if (!RealLagosChunkBuilder.satelliteWarningShown)
			{
				RealLagosChunkBuilder.satelliteWarningShown = true;
				console.warn('Satellite imagery is unavailable; using offline or procedural ground textures.', error);
			}
		});
	}

	private loadTerrainElevation(
		chunk: ChunkCoordinates,
		content: ChunkContent | undefined,
		resource: GroundChunkResource,
		bodies: CANNON.Body[]
	): void
	{
		const reference = districtCenters[this.district];
		const segments = RealLagosChunkBuilder.terrainSegments;
		LagosMapTiles.loadElevationGrid(this.getChunkBounds(chunk), segments, reference)
			.then((samples) =>
			{
				if (this.groundChunks[chunk.key] !== resource)
				{
					return;
				}
				this.flattenTerrainForRoadsAndBuildings(samples, chunk, content, segments);
				this.updateGroundGeometry(resource.geometry, samples, segments);
				this.replaceGroundCollider(chunk, resource, bodies, samples, segments);
			}).catch((error: Error) =>
			{
				if (!RealLagosChunkBuilder.elevationWarningShown)
				{
					RealLagosChunkBuilder.elevationWarningShown = true;
					console.warn('Elevation tiles are unavailable; retaining flat, drivable terrain.', error);
				}
			});
	}

	private setGroundTexture(
		resource: GroundChunkResource,
		texture: THREE.Texture,
		priority: number
	): void
	{
		if (priority < resource.texturePriority)
		{
			texture.dispose();
			return;
		}
		const previousTexture = resource.texture;
		resource.texture = texture;
		resource.texturePriority = priority;
		resource.devMaterial.map = texture;
		resource.ultraMaterial.map = texture;
		resource.devMaterial.needsUpdate = true;
		resource.ultraMaterial.needsUpdate = true;
		if (previousTexture !== this.world.surfaceTextures.groundFallback &&
			previousTexture !== texture)
		{
			previousTexture.dispose();
		}
	}

	private getChunkBounds(chunk: ChunkCoordinates): GeographicBounds
	{
		const center = districtCenters[this.district];
		const size = RealLagosChunkBuilder.chunkSize;
		const latitudeAt = (worldZ: number): number =>
			center.latitude - (worldZ - 64) / 111320;
		const longitudeAt = (worldX: number): number =>
			center.longitude + (worldX - 64) /
				(111320 * Math.cos(center.latitude * Math.PI / 180));
		return {
			minLatitude: latitudeAt((chunk.z + 1) * size),
			maxLatitude: latitudeAt(chunk.z * size),
			minLongitude: longitudeAt(chunk.x * size),
			maxLongitude: longitudeAt((chunk.x + 1) * size)
		};
	}

	private flattenTerrainForRoadsAndBuildings(
		samples: Float32Array,
		chunk: ChunkCoordinates,
		content: ChunkContent | undefined,
		segments: number
	): void
	{
		const columns = segments + 1;
		const size = RealLagosChunkBuilder.chunkSize;
		const isProceduralFallback = content === undefined ||
			(content.roads.length === 0 && content.buildings.length === 0 &&
				content.busStops.length === 0 && content.namedPlaces.length === 0);
		const roads = content === undefined || isProceduralFallback ?
			this.getFallbackRoads(chunk) : content.roads;
		const buildings = content === undefined || isProceduralFallback ?
			this.getFallbackBuildings(chunk) : content.buildings;
		const buildingBounds = buildings.map((building) =>
		{
			const xValues = building.points.map((point) => point.x);
			const zValues = building.points.map((point) => point.z);
			return {
				minX: Math.min.apply(null, xValues),
				maxX: Math.max.apply(null, xValues),
				minZ: Math.min.apply(null, zValues),
				maxZ: Math.max.apply(null, zValues)
			};
		});
		for (let row = 0; row < columns; row++)
		{
			const worldZ = chunk.z * size + row / segments * size;
			for (let column = 0; column < columns; column++)
			{
				const worldX = chunk.x * size + column / segments * size;
				let blend = 1;
				roads.forEach((road) =>
				{
					if (road.elevated)
					{
						return;
					}
					const distance = this.distanceToSegment(
						worldX,
						worldZ,
						road.start,
						road.end
					);
					const roadEdge = road.width / 2;
					if (distance < roadEdge + 8)
					{
						blend = Math.min(blend, Math.max(0, (distance - roadEdge) / 8));
					}
				});
				buildingBounds.forEach((building) =>
				{
					const dx = Math.max(building.minX - worldX, 0, worldX - building.maxX);
					const dz = Math.max(building.minZ - worldZ, 0, worldZ - building.maxZ);
					const distance = Math.sqrt(dx * dx + dz * dz);
					if (distance < 8)
					{
						blend = Math.min(blend, Math.max(0, (distance - 2) / 6));
					}
				});
				samples[row * columns + column] *= blend;
			}
		}
	}

	private getFallbackBuildings(chunk: ChunkCoordinates): BuildingFootprint[]
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const originX = chunk.x * size;
		const originZ = chunk.z * size;
		return [
			{ x: 22, z: 22, width: 17, depth: 16 },
			{ x: 106, z: 22, width: 18, depth: 17 },
			{ x: 22, z: 106, width: 18, depth: 16 },
			{ x: 106, z: 106, width: 17, depth: 18 }
		].map((building) =>
		{
			const minX = originX + building.x - building.width / 2;
			const maxX = originX + building.x + building.width / 2;
			const minZ = originZ + building.z - building.depth / 2;
			const maxZ = originZ + building.z + building.depth / 2;
			return {
				center: { x: originX + building.x, z: originZ + building.z },
				width: building.width,
				depth: building.depth,
				height: 1,
				variant: 0,
				points: [
					{ x: minX, z: minZ },
					{ x: maxX, z: minZ },
					{ x: maxX, z: maxZ },
					{ x: minX, z: maxZ }
				]
			};
		});
	}

	private getFallbackRoads(chunk: ChunkCoordinates): RoadSegment[]
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const originX = chunk.x * size;
		const originZ = chunk.z * size;
		return [
			{
				start: { x: originX, z: originZ + size / 2 },
				end: { x: originX + size, z: originZ + size / 2 },
				width: 8,
				elevated: false,
				highway: 'primary'
			},
			{
				start: { x: originX + size / 2, z: originZ },
				end: { x: originX + size / 2, z: originZ + size },
				width: 6,
				elevated: false,
				highway: 'residential'
			}
		];
	}

	private distanceToSegment(
		x: number,
		z: number,
		start: ProjectedPoint,
		end: ProjectedPoint
	): number
	{
		const dx = end.x - start.x;
		const dz = end.z - start.z;
		const lengthSquared = dx * dx + dz * dz;
		if (lengthSquared === 0)
		{
			return Math.sqrt((x - start.x) * (x - start.x) +
				(z - start.z) * (z - start.z));
		}
		const ratio = Math.max(0, Math.min(1,
			((x - start.x) * dx + (z - start.z) * dz) / lengthSquared
		));
		const nearestX = start.x + ratio * dx;
		const nearestZ = start.z + ratio * dz;
		return Math.sqrt((x - nearestX) * (x - nearestX) +
			(z - nearestZ) * (z - nearestZ));
	}

	private updateGroundGeometry(
		geometry: THREE.BufferGeometry,
		samples: Float32Array,
		segments: number
	): void
	{
		const position = geometry.attributes.position as THREE.BufferAttribute;
		const positionArray = position.array as Float32Array;
		for (let index = 0; index < samples.length; index++)
		{
			positionArray[index * 3 + 1] = samples[index];
		}
		position.needsUpdate = true;
		geometry.computeVertexNormals();
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
	}

	private replaceGroundCollider(
		chunk: ChunkCoordinates,
		resource: GroundChunkResource,
		bodies: CANNON.Body[],
		samples: Float32Array,
		segments: number
	): void
	{
		const columns = segments + 1;
		const heightfieldData: number[][] = [];
		let minimumElevation = Number.POSITIVE_INFINITY;
		for (let index = 0; index < samples.length; index++)
		{
			minimumElevation = Math.min(minimumElevation, samples[index]);
		}
		const heightOffset = 2 - minimumElevation;
		for (let column = 0; column < columns; column++)
		{
			const heights: number[] = [];
			for (let rowFromSouth = 0; rowFromSouth < columns; rowFromSouth++)
			{
				const rowFromNorth = segments - rowFromSouth;
				heights.push(samples[rowFromNorth * columns + column] + heightOffset);
			}
			heightfieldData.push(heights);
		}

		const HeightfieldConstructor = CANNON.Heightfield as unknown as {
			new(data: number[][], options: { elementSize: number }): CANNON.Heightfield;
		};
		const heightfield = new HeightfieldConstructor(heightfieldData, {
			elementSize: RealLagosChunkBuilder.chunkSize / segments
		});
		const collider = new CANNON.Body({ mass: 0 });
		collider.addShape(heightfield);
		collider.position.set(
			chunk.x * RealLagosChunkBuilder.chunkSize,
			-heightOffset,
			(chunk.z + 1) * RealLagosChunkBuilder.chunkSize
		);
		collider.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
		const previousCollider = resource.collider;
		this.world.physicsWorld.remove(previousCollider);
		this.world.physicsWorld.addBody(collider);
		const bodyIndex = bodies.indexOf(previousCollider);
		if (bodyIndex >= 0)
		{
			bodies[bodyIndex] = collider;
		}
		resource.collider = collider;
	}

	private createWaterTexture(): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		canvas.width = 256;
		canvas.height = 256;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the Lagos Lagoon water texture.');
		}
		const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
		gradient.addColorStop(0, '#265d70');
		gradient.addColorStop(0.5, '#377c8d');
		gradient.addColorStop(1, '#204d60');
		context.fillStyle = gradient;
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.globalAlpha = 0.26;
		context.strokeStyle = '#9bc4bf';
		context.lineWidth = 2;
		for (let line = 0; line < 18; line++)
		{
			const y = line * 16;
			context.beginPath();
			context.moveTo(0, y + (line % 3) * 2);
			context.bezierCurveTo(64, y - 5, 192, y + 7, canvas.width, y - 2);
			context.stroke();
		}
		context.globalAlpha = 1;
		const texture = new THREE.CanvasTexture(canvas);
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
		texture.repeat.set(5, 5);
		texture.anisotropy = 1;
		texture.name = 'Third_Mainland_Lagoon';
		return texture;
	}

	private enqueueBuildingFacades(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		buildings: BuildingFootprint[]
	): void
	{
		if (buildings.length === 0)
		{
			return;
		}
		const windowCount = buildings.reduce((count, building) =>
			count + Math.max(1, Math.min(5, Math.floor(building.height / 3))) * 4,
			0
		);
		const balconyCount = buildings.reduce((count, building) =>
			count + Math.max(1, Math.min(5, Math.floor(building.height / 3))) * 2,
			0
		);
		if (windowCount === 0 || balconyCount === 0)
		{
			return;
		}

		enqueue(ChunkAssetPriority.BackgroundProp, () =>
		{
			const windows = new THREE.InstancedMesh(
				this.windowGeometry,
				this.windowMaterial,
				windowCount
			);
			const balconies = new THREE.InstancedMesh(
				this.balconyGeometry,
				this.concrete,
				balconyCount
			);
			const balconyGrilles = new THREE.InstancedMesh(
				this.balconyGrilleGeometry,
				this.balconyGrilleMaterial,
				balconyCount * 7
			);
			const terracottaCount = buildings.filter((building) =>
				building.height <= 10 && building.variant % 2 === 0
			).length;
			const metalRoofCount = buildings.filter((building) =>
				building.height <= 10 && building.variant % 2 !== 0
			).length;
			const flatRoofCount = buildings.filter((building) => building.height > 10).length;
			const compoundCount = buildings.filter((building) =>
				building.height <= 10 &&
				building.shop === undefined &&
				building.amenity === undefined &&
				building.buildingType !== 'commercial' &&
				building.buildingType !== 'retail' &&
				building.buildingType !== 'office'
			).length * 4;
			const shopfrontCount = buildings.filter((building) =>
				building.shop !== undefined ||
				building.amenity !== undefined ||
				building.buildingType === 'commercial' ||
				building.buildingType === 'retail' ||
				building.buildingType === 'office'
			).length;
			const tankBuildings = buildings.filter((building) =>
				building.height <= 12 &&
				building.shop === undefined &&
				building.amenity === undefined &&
				building.buildingType !== 'commercial' &&
				building.buildingType !== 'retail' &&
				building.buildingType !== 'office'
			);
			const terracottaRoofs = terracottaCount > 0 ? new THREE.InstancedMesh(
				new THREE.ConeGeometry(1, 1, 4),
				this.roofTerracotta,
				terracottaCount
			) : undefined;
			const metalRoofs = metalRoofCount > 0 ? new THREE.InstancedMesh(
				new THREE.ConeGeometry(1, 1, 4),
				this.roofMetal,
				metalRoofCount
			) : undefined;
			const flatRoofs = flatRoofCount > 0 ? new THREE.InstancedMesh(
				new THREE.BoxGeometry(1, 0.25, 1),
				this.concrete,
				flatRoofCount
			) : undefined;
			const compounds = compoundCount > 0 ? new THREE.InstancedMesh(
				new THREE.BoxGeometry(1, 1, 1),
				this.concrete,
				compoundCount
			) : undefined;
			const shopfronts = shopfrontCount > 0 ? new THREE.InstancedMesh(
				new THREE.BoxGeometry(1, 1, 0.12),
				this.shopfrontMaterial,
				shopfrontCount
			) : undefined;
			const shopSigns = shopfrontCount > 0 ? new THREE.InstancedMesh(
				this.shopSignGeometry,
				this.shopSignMaterial,
				shopfrontCount
			) : undefined;
			const rooftopTanks = tankBuildings.length > 0 ? new THREE.InstancedMesh(
				this.rooftopTankGeometry,
				this.rooftopTankMaterial,
				tankBuildings.length
			) : undefined;
			const rooftopTankLids = tankBuildings.length > 0 ? new THREE.InstancedMesh(
				this.rooftopTankLidGeometry,
				this.rooftopTankMaterial,
				tankBuildings.length
			) : undefined;
			windows.castShadow = false;
			balconies.castShadow = false;
			windows.receiveShadow = false;
			balconies.receiveShadow = false;
			const matrix = new THREE.Matrix4();
			const position = new THREE.Vector3();
			const quaternion = new THREE.Quaternion();
			const scale = new THREE.Vector3();
			let instanceIndex = 0;
			let balconyIndex = 0;
			let balconyGrilleIndex = 0;
			let terracottaIndex = 0;
			let metalRoofIndex = 0;
			let flatRoofIndex = 0;
			let compoundIndex = 0;
			let shopfrontIndex = 0;
			let shopSignIndex = 0;

			buildings.forEach((building) =>
			{
				const centerX = building.center.x - chunk.x * RealLagosChunkBuilder.chunkSize;
				const centerZ = building.center.z - chunk.z * RealLagosChunkBuilder.chunkSize;
				if (building.height <= 10)
				{
					const roof = building.variant % 2 === 0 ? terracottaRoofs : metalRoofs;
					if (roof !== undefined)
					{
						position.set(centerX, building.height + 0.75, centerZ);
						quaternion.set(0, 0, 0, 1);
						scale.set(building.width * 0.52, 1.5, building.depth * 0.52);
						matrix.compose(position, quaternion, scale);
						roof.setMatrixAt(
							building.variant % 2 === 0 ? terracottaIndex++ : metalRoofIndex++,
							matrix
						);
					}
					if (compounds !== undefined &&
						building.shop === undefined &&
						building.amenity === undefined &&
						building.buildingType !== 'commercial' &&
						building.buildingType !== 'retail' &&
						building.buildingType !== 'office')
					{
						const wallHeight = 1;
						[
							{ x: 0, z: -building.depth / 2, width: building.width, depth: 0.28 },
							{ x: 0, z: building.depth / 2, width: building.width, depth: 0.28 },
							{ x: -building.width / 2, z: 0, width: 0.28, depth: building.depth },
							{ x: building.width / 2, z: 0, width: 0.28, depth: building.depth }
						].forEach((wall) =>
						{
							position.set(centerX + wall.x, wallHeight / 2, centerZ + wall.z);
							quaternion.set(0, 0, 0, 1);
							scale.set(wall.width, wallHeight, wall.depth);
							matrix.compose(position, quaternion, scale);
							compounds.setMatrixAt(compoundIndex++, matrix);
						});
					}
				}
				else if (flatRoofs !== undefined)
				{
					position.set(centerX, building.height + 0.12, centerZ);
					quaternion.set(0, 0, 0, 1);
					scale.set(building.width, 1, building.depth);
					matrix.compose(position, quaternion, scale);
					flatRoofs.setMatrixAt(flatRoofIndex++, matrix);
				}
				if (shopfronts !== undefined &&
					(building.shop !== undefined || building.amenity !== undefined ||
						building.buildingType === 'commercial' || building.buildingType === 'retail' ||
						building.buildingType === 'office'))
				{
					position.set(centerX, 1.4, centerZ + building.depth / 2 + 0.06);
					quaternion.set(0, 0, 0, 1);
					scale.set(building.width * 0.72, 1.25, 1);
					matrix.compose(position, quaternion, scale);
					shopfronts.setMatrixAt(shopfrontIndex++, matrix);
					if (shopSigns !== undefined)
					{
						position.set(
							centerX,
							2.18,
							centerZ + building.depth / 2 + 0.13
						);
						scale.set(Math.max(1.2, building.width * 0.68), 0.34, 1);
						matrix.compose(position, quaternion, scale);
						shopSigns.setMatrixAt(shopSignIndex++, matrix);
					}
				}
				const rows = Math.max(1, Math.min(5, Math.floor(building.height / 3)));
				for (let row = 0; row < rows; row++)
				{
					const y = Math.min(building.height - 0.8, 1.65 + row * 2.7);
					for (let side = -1; side <= 1; side += 2)
					{
						position.set(
							centerX,
							y - 0.45,
							centerZ + side * (building.depth / 2 + 0.32)
						);
						quaternion.set(0, 0, 0, 1);
						scale.set(Math.min(3.2, building.width * 0.55), 1, 1);
						matrix.compose(position, quaternion, scale);
						balconies.setMatrixAt(balconyIndex++, matrix);

						for (let column = -1; column <= 1; column += 2)
						{
							position.set(
								centerX + column * building.width * 0.24,
								y,
								centerZ + side * (building.depth / 2 + 0.045)
							);
							quaternion.set(0, 0, 0, 1);
							scale.set(Math.min(2, building.width * 0.18), 0.82, 1);
							matrix.compose(position, quaternion, scale);
							windows.setMatrixAt(instanceIndex++, matrix);
						}

						const railWidth = Math.min(3.2, building.width * 0.55);
						const railZ = centerZ + side * (building.depth / 2 + 0.51);
						position.set(centerX, y + 0.25, railZ);
						scale.set(railWidth, 0.07, 0.06);
						matrix.compose(position, quaternion, scale);
						balconyGrilles.setMatrixAt(balconyGrilleIndex++, matrix);

						position.set(centerX, y - 0.3, railZ);
						matrix.compose(position, quaternion, scale);
						balconyGrilles.setMatrixAt(balconyGrilleIndex++, matrix);

						for (let bar = 0; bar < 5; bar++)
						{
							position.set(
								centerX + (bar - 2) * railWidth * 0.24,
								y - 0.025,
								railZ
							);
							scale.set(0.045, 0.55, 0.06);
							matrix.compose(position, quaternion, scale);
							balconyGrilles.setMatrixAt(balconyGrilleIndex++, matrix);
						}
					}
				}
			});

			if (rooftopTanks !== undefined && rooftopTankLids !== undefined)
			{
				tankBuildings.forEach((building, index) =>
				{
					const centerX = building.center.x - chunk.x * RealLagosChunkBuilder.chunkSize;
					const centerZ = building.center.z - chunk.z * RealLagosChunkBuilder.chunkSize;
					const tankX = centerX + ((building.variant % 3) - 1) * building.width * 0.16;
					const tankZ = centerZ + (((building.variant + 1) % 3) - 1) * building.depth * 0.14;
					position.set(tankX, building.height + 0.66, tankZ);
					quaternion.set(0, 0, 0, 1);
					scale.set(1, 1, 1);
					matrix.compose(position, quaternion, scale);
					rooftopTanks.setMatrixAt(index, matrix);

					position.set(tankX, building.height + 1.32, tankZ);
					matrix.compose(position, quaternion, scale);
					rooftopTankLids.setMatrixAt(index, matrix);
				});
			}

			windows.instanceMatrix.needsUpdate = true;
			windows.castShadow = false;
			windows.receiveShadow = false;
			root.add(windows);
			balconies.instanceMatrix.needsUpdate = true;
			balconies.castShadow = false;
			balconies.receiveShadow = false;
			root.add(balconies);
			this.world.graphicsTierManager.registerTierMaterial(
				balconies,
				this.devConcrete,
				this.concrete
			);
			balconyGrilles.instanceMatrix.needsUpdate = true;
			balconyGrilles.castShadow = false;
			balconyGrilles.receiveShadow = false;
			root.add(balconyGrilles);
			this.world.graphicsTierManager.registerTierMaterial(
				balconyGrilles,
				this.devBalconyGrilleMaterial,
				this.balconyGrilleMaterial
			);
			this.world.graphicsTierManager.registerTierMaterial(
				windows,
				this.devWindowMaterial,
				this.windowMaterial
			);
			[
				{ mesh: terracottaRoofs, dev: new THREE.MeshBasicMaterial({ color: 0x8e4d32 }), ultra: this.roofTerracotta },
				{ mesh: metalRoofs, dev: new THREE.MeshBasicMaterial({ color: 0x4c5960 }), ultra: this.roofMetal },
				{ mesh: flatRoofs, dev: this.devConcrete, ultra: this.concrete },
				{ mesh: compounds, dev: this.devConcrete, ultra: this.concrete },
				{ mesh: shopfronts, dev: new THREE.MeshBasicMaterial({ color: 0x263e42 }), ultra: this.shopfrontMaterial },
				{ mesh: rooftopTanks, dev: this.devRooftopTankMaterial, ultra: this.rooftopTankMaterial },
				{ mesh: rooftopTankLids, dev: this.devRooftopTankMaterial, ultra: this.rooftopTankMaterial }
			].forEach((entry) =>
			{
				if (entry.mesh !== undefined)
				{
					entry.mesh.instanceMatrix.needsUpdate = true;
					entry.mesh.castShadow = false;
					entry.mesh.receiveShadow = false;
					root.add(entry.mesh);
					this.world.graphicsTierManager.registerTierMaterial(
						entry.mesh,
						entry.dev,
						entry.ultra
					);
				}
			});
			if (shopSigns !== undefined)
			{
				shopSigns.instanceMatrix.needsUpdate = true;
				shopSigns.castShadow = false;
				shopSigns.receiveShadow = false;
				root.add(shopSigns);
				this.world.graphicsTierManager.registerTierMaterial(
					shopSigns,
					this.shopSignMaterial,
					this.shopSignMaterial
				);
			}
		});
	}

	private buildProceduralFallback(
		chunk: ChunkCoordinates,
		root: THREE.Group,
		enqueue: ChunkAssetEnqueuer,
		bodies: CANNON.Body[]
	): void
	{
		const size = RealLagosChunkBuilder.chunkSize;
		const x0 = chunk.x * size;
		const z0 = chunk.z * size;
		const center = size / 2;
		const roads: RoadSegment[] = [
			{
				start: { x: x0, z: z0 + center },
				end: { x: x0 + size, z: z0 + center },
				width: 8,
				elevated: false,
				highway: 'primary',
				name: 'Lagos Road'
			},
			{
				start: { x: x0 + center, z: z0 },
				end: { x: x0 + center, z: z0 + size },
				width: 6,
				elevated: false,
				highway: 'secondary',
				name: 'Market Street'
			}
		];
		roads.forEach((road) => this.enqueueRoad(chunk, enqueue, bodies, road));
		this.enqueueRoadVisuals(chunk, root, enqueue, roads);

		const fallbackBuildings = [
			{ x: 22, z: 22, width: 17, depth: 16, variant: 0, height: 8 },
			{ x: 106, z: 22, width: 18, depth: 17, variant: 2, height: 11 },
			{ x: 22, z: 106, width: 18, depth: 16, variant: 1, height: 7 },
			{ x: 106, z: 106, width: 17, depth: 18, variant: 4, height: 10 }
		].map((building): BuildingFootprint => ({
			center: { x: x0 + building.x, z: z0 + building.z },
			width: building.width,
			depth: building.depth,
			height: building.height,
			variant: building.variant,
			points: [
				{ x: x0 + building.x - building.width / 2, z: z0 + building.z - building.depth / 2 },
				{ x: x0 + building.x + building.width / 2, z: z0 + building.z - building.depth / 2 },
				{ x: x0 + building.x + building.width / 2, z: z0 + building.z + building.depth / 2 },
				{ x: x0 + building.x - building.width / 2, z: z0 + building.z + building.depth / 2 }
			]
		}));
		fallbackBuildings.forEach((building) =>
		{
			this.enqueueBuilding(enqueue, bodies, building);
		});
		this.enqueueBuildingBatch(chunk, root, enqueue, fallbackBuildings);
		this.enqueueBuildingFacades(chunk, root, enqueue, fallbackBuildings);
	}
}
