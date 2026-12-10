import * as THREE from 'three';
import * as CANNON from 'cannon';
import { Character } from '../characters/Character';
import { IUpdatable } from '../interfaces/IUpdatable';
import { GlobalFlight, GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { NigerianNeedsSystem } from '../lagos/simulation/NigerianNeedsSystem';
import { SmartObject } from '../lagos/simulation/SmartObject';
import { Car } from '../vehicles/Car';
import { SmartphoneActions, SmartphonePlot } from './LagosSmartphone';
import { BuilderProgressManager } from './BuilderProgressManager';
import {
	ConstructionPartId,
	ConstructionSave,
	createEmptyConstructionSave,
	getStructuralPartsForStage,
	parseConstructionSave,
	SavedPlotConstruction
} from './ConstructionSave';
import { World } from './World';

type MaterialType = 'cement' | 'sand' | 'blocks';

interface PlotState
{
	id: string;
	name: string;
	priceNgn: number;
	position: THREE.Vector3;
	root: THREE.Group;
	owned: boolean;
	cleared: boolean;
	stage: number;
	structuralParts: ConstructionPartId[];
	cementBags: number;
	sandLoads: number;
	concreteBlocks: number;
	lastRentDay: number;
	colliders: CANNON.Body[];
	inside: boolean;
	interiorLevel: number;
	storedFurniture: string[];
	statusCanvas: HTMLCanvasElement;
	statusContext: CanvasRenderingContext2D;
	statusTexture: THREE.CanvasTexture;
	furniture: THREE.Object3D[];
}

interface ActiveShift
{
	jobId: string;
	remainingSeconds: number;
}

interface FurnitureDefinition
{
	id: string;
	label: string;
	cost: number;
	material: string;
}

interface FurniturePlacement
{
	id: string;
	x: number;
	y: number;
	z: number;
	rotation: number;
}

interface SavedHomeLayouts
{
	[plotId: string]: FurniturePlacement[];
}

interface SavedHomeUpgradeLevels
{
	[plotId: string]: number;
}

interface SavedHomeStorage
{
	[plotId: string]: string[];
}

const stageNames = [
	'Vacant plot',
	'Foundation',
	'Block walls',
	'Roofing',
	'Painted, enterable home'
];

export class ConstructionManager implements IUpdatable, SmartphoneActions
{
	private static readonly generatorFuelCanCostNgn: number = 500;
	private static readonly generatorFuelCanSeconds: number = 180;
	private static readonly gridPowerCycleSeconds: number = 240;
	private static readonly gridPowerOutageSeconds: number = 120;

	public updateOrder: number = 11;

	private world: World;
	private life: GlobalLifeSystem;
	private builderProgress?: BuilderProgressManager;
	private needsSystem: NigerianNeedsSystem;
	private safehouseMealSmartObject?: SmartObject;
	private notify: (message: string) => void;
	private enabled: boolean;
	private plots: PlotState[] = [];
	private bulldozer: Car;
	private activeShift: ActiveShift;
	private elapsedSeconds: number = 0;
	private prompt: string = '';
	private lastPrompt: string = '';
	private lastGridPowerAvailable?: boolean;
	private buildingMaterials: { [key: string]: THREE.Material } = {};
	private devBuildingMaterials: { [key: string]: THREE.Material } = {};
	private yardRoot: THREE.Group;
	private yardCollider: CANNON.Body;
	private airportMarker: THREE.Object3D;
	private interstateMarker: THREE.Object3D;
	private onAirportAction: () => void = () => undefined;
	private arrangeMode: boolean = false;
	private arrangePlot: PlotState;
	private selectedFurniture: string = '';
	private selectedFurnitureMesh: THREE.Group;
	private generatorPlotId: string;
	private onNaijaDeskAction: () => void = () => undefined;
	private arrangePanel: HTMLDivElement;
	private arrangeStatus: HTMLDivElement;
	private arrangeCatalog: HTMLDivElement;
	private arrangePlaced: HTMLDivElement;
	private furnitureRotation: number = 0;
	private maintenanceCycle: number = 0;
	private constructionSave: ConstructionSave = createEmptyConstructionSave();
	private generatorFuelSaveElapsed: number = 0;
	private homeUpgradeLevels: SavedHomeUpgradeLevels = {};
	private storedFurnitureByPlot: SavedHomeStorage = {};
	private selectedFurnitureFromStorage: boolean = false;
	private furnitureDefinitions: FurnitureDefinition[] = [
		{ id: 'bed', label: 'Bed', cost: 1500, material: 'bed' },
		{ id: 'wardrobe', label: 'Wardrobe', cost: 800, material: 'wood' },
		{ id: 'nightstand', label: 'Nightstand', cost: 350, material: 'wood' },
		{ id: 'cooker', label: 'Gas cooker', cost: 1000, material: 'metal' },
		{ id: 'fridge', label: 'Fridge', cost: 1500, material: 'appliance' },
		{ id: 'dining', label: 'Dining table', cost: 900, material: 'wood' },
		{ id: 'sink', label: 'Sink', cost: 500, material: 'metal' },
		{ id: 'sofa', label: 'Sofa', cost: 2000, material: 'fabric' },
		{ id: 'tv', label: 'Smart TV', cost: 1200, material: 'trim' },
		{ id: 'fan', label: 'Standing fan', cost: 800, material: 'metal' },
		{ id: 'generator', label: 'NEPA generator', cost: 3000, material: 'generator' },
		{ id: 'desk', label: 'Work desk', cost: 5000, material: 'wood' },
		{ id: 'laptop', label: 'Used laptop', cost: 45000, material: 'metal' },
		{ id: 'desktop', label: 'Desktop computer', cost: 120000, material: 'metal' },
		{ id: 'bathroom_set', label: 'Bathroom set', cost: 8500, material: 'appliance' },
		{ id: 'pool_table', label: 'Pool table', cost: 24000, material: 'wood' }
	];
	private generatorOn: boolean = false;

	constructor(
		world: World,
		life: GlobalLifeSystem,
		notify: (message: string) => void,
		enabled: boolean = true,
		builderProgress?: BuilderProgressManager
	)
	{
		this.world = world;
		this.life = life;
		this.builderProgress = builderProgress;
		this.needsSystem = new NigerianNeedsSystem(life);
		this.notify = notify;
		this.enabled = enabled;
		this.constructionSave = this.loadConstructionSave();
		this.homeUpgradeLevels = this.loadHomeUpgrades();
		this.storedFurnitureByPlot = this.loadHomeStorage();
		this.createMaterials();

		if (!enabled)
		{
			return;
		}

		this.createPlots();
		this.createStarterApartment();
		this.loadSafehouseJerrycan();
		if (this.life.ownsFastCar)
		{
			this.world.lagosTrafficManager.createOwnedCar(new THREE.Vector3(53, 1, 55));
		}
		this.createConstructionYard();
		this.createAirport();
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		world.registerUpdatable(this);
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.elapsedSeconds += timeStep;
		this.updateGridPowerState();
		this.updateGeneratorFuel(timeStep);
		this.needsSystem.update(timeStep, {
			generatorRunning: this.generatorOn,
			gridPowerAvailable: this.isGridPowerAvailable(),
			inTrafficJam: false
		});
		const currentMaintenanceCycle = Math.floor(this.elapsedSeconds / 1200);
		if (currentMaintenanceCycle > this.maintenanceCycle)
		{
			this.maintenanceCycle = currentMaintenanceCycle;
			const recurringCost = this.life.housingBillNgn + this.life.propertyTaxNgn;
			if (recurringCost > 0)
			{
				this.life.addBill(recurringCost);
				this.notify(
					'Monthly rent / estate maintenance due: ₦' +
					this.life.pendingBillsNgn.toLocaleString() + '. Pay at NaijaDesk.'
				);
			}
			if (this.life.periodicAllowanceNgn > 0)
			{
				if (this.life.wantedStars >= 3)
				{
					this.notify('Family allowance suspended while Pepper is at maximum.');
				}
				else
				{
					this.life.earn(this.life.periodicAllowanceNgn);
					this.world.lagosStoryController.onGameplayEvent('income_earned');
					this.notify(
						'Family allowance received: ₦' +
						this.life.periodicAllowanceNgn.toLocaleString() + '.'
					);
				}
			}
		}
		if (this.activeShift !== undefined)
		{
			this.activeShift.remainingSeconds = Math.max(
				0,
				this.activeShift.remainingSeconds - 				timeStep
			);
			if (this.activeShift.remainingSeconds === 0)
			{
				const job = this.life.getJob(this.activeShift.jobId);
				if (job !== undefined)
				{
					this.life.completedShift(job.shift_pay_ngn);
					this.notify('Shift complete: ₦' + job.shift_pay_ngn.toLocaleString() + ' earned.');
					this.world.lagosStoryController.onGameplayEvent('income_earned');
					this.world.lagosStoryController.onGameplayEvent('corporate_shift');
				}
				this.activeShift = undefined;
			}
		}

		const player = this.getPlayer();
		const airportDistance = player === undefined || this.airportMarker === undefined ?
			Number.POSITIVE_INFINITY :
			player.getWorldPosition(new THREE.Vector3()).distanceTo(
				this.airportMarker.getWorldPosition(new THREE.Vector3())
			);
		const interstateDistance = player === undefined || this.interstateMarker === undefined ?
			Number.POSITIVE_INFINITY :
			player.getWorldPosition(new THREE.Vector3()).distanceTo(
				this.interstateMarker.getWorldPosition(new THREE.Vector3())
			);
		const travelDistance = Math.min(airportDistance, interstateDistance);
		const nearestAction = player === undefined ? undefined : this.findNearestHomeAction(player);
		const nearest = this.findNearestPlot();
		this.prompt = this.arrangeMode ?
			'[B] Finish decorating · arrows move · [R] rotate · [E] place/save' :
			nearestAction !== undefined ?
			nearestAction.prompt :
			travelDistance <= 5 ?
			'Press E for airport flights / interstate bus routes · P phone' :
			nearest === undefined ? '' : this.getPlotPrompt(nearest.plot);
		if (this.prompt !== this.lastPrompt)
		{
			this.lastPrompt = this.prompt;
			this.world.lagosGameplayManager.setInteractionPrompt(this.prompt, 'construction');
		}
	}

	public getPlots(): SmartphonePlot[]
	{
		return this.plots.filter((plot) => plot.id !== 'starter_apartment').map((plot) => ({
			id: plot.id,
			name: plot.name,
			priceNgn: plot.priceNgn,
			stage: plot.stage,
			stageName: stageNames[plot.stage],
			owned: plot.owned,
			cleared: plot.cleared,
			cementBags: plot.cementBags,
			sandLoads: plot.sandLoads,
			concreteBlocks: plot.concreteBlocks,
			structuralParts: plot.structuralParts.slice(),
			rentNgn: 1500
		}));
	}

	public buyPlot(plotId: string): boolean
	{
		const plot = this.getPlot(plotId);
		if (plot === undefined || plot.owned || !plot.cleared || !this.life.constructionPermit)
		{
			return false;
		}
		if (!this.life.spend(plot.priceNgn))
		{
			return false;
		}
		plot.owned = true;
		this.life.purchaseProperty(plot.priceNgn);
		this.savePlotConstruction(plot);
		this.updatePlotSign(plot);
		return true;
	}

	public orderMaterial(plotId: string, material: MaterialType): boolean
	{
		const plot = this.getPlot(plotId);
		if (plot === undefined || !plot.owned)
		{
			return false;
		}
		const orders: { [key: string]: { cost: number; count: number } } = {
			cement: { cost: 8000, count: 8 },
			sand: { cost: 2500, count: 1 },
			blocks: { cost: 6000, count: 30 }
		};
		const order = orders[material];
		if (order === undefined || !this.life.spend(order.cost))
		{
			return false;
		}
		if (material === 'cement')
		{
			plot.cementBags += order.count;
		}
		else if (material === 'sand')
		{
			plot.sandLoads += order.count;
		}
		else
		{
			plot.concreteBlocks += order.count;
		}
		this.refreshMaterialModels(plot);
		this.savePlotConstruction(plot);
		return true;
	}

	public buildNextStage(plotId: string): boolean
	{
		const plot = this.getPlot(plotId);
		if (plot === undefined || !plot.owned || !this.life.constructionPermit || plot.stage >= 4)
		{
			return false;
		}

		const requirements = [
			{ cement: 4, sand: 1, blocks: 0 },
			{ cement: 4, sand: 0, blocks: 30 },
			{ cement: 2, sand: 1, blocks: 0 },
			{ cement: 2, sand: 0, blocks: 0 }
		][plot.stage];
		if (plot.cementBags < requirements.cement ||
			plot.sandLoads < requirements.sand ||
			plot.concreteBlocks < requirements.blocks)
		{
			return false;
		}

		plot.cementBags -= requirements.cement;
		plot.sandLoads -= requirements.sand;
		plot.concreteBlocks -= requirements.blocks;
		plot.stage++;
		plot.structuralParts = getStructuralPartsForStage(plot.stage);
		this.life.purchaseProperty(8000);
		this.rebuildHouse(plot);
		this.refreshMaterialModels(plot);
		this.savePlotConstruction(plot);
		this.updatePlotSign(plot);
		this.world.lagosStoryController.onGameplayEvent('construction_stage', plot.stage);
		if (this.builderProgress !== undefined)
		{
			this.builderProgress.recordConstructionProgress({
				plotId: plot.id,
				owned: plot.owned,
				stage: plot.stage,
				structuralParts: plot.structuralParts.slice()
			});
		}
		return true;
	}

	public refreshImportedAssetModels(): void
	{
		this.plots.forEach((plot) => this.refreshMaterialModels(plot));
	}

	public collectRent(plotId: string): boolean
	{
		const plot = this.getPlot(plotId);
		const currentDay = Math.floor(this.elapsedSeconds / 120);
		if (plot === undefined || !plot.owned || plot.stage !== 4 ||
			currentDay <= plot.lastRentDay)
		{
			return false;
		}
		plot.lastRentDay = currentDay;
		this.life.earn(1500);
		this.world.lagosStoryController.onGameplayEvent('income_earned');
		return true;
	}

	public buyPermit(): boolean
	{
		return this.life.buyConstructionPermit();
	}

	public buyGeneratorFuelFromStation(costNgn: number): boolean
	{
		if (!Number.isFinite(costNgn) || costNgn <= 0 ||
			this.life.generatorFuelSeconds >= ConstructionManager.generatorFuelCanSeconds ||
			!this.life.spend(costNgn))
		{
			return false;
		}
		this.life.generatorFuelSeconds = ConstructionManager.generatorFuelCanSeconds;
		this.life.saveProgress();
		return true;
	}

	public getJobs(): Array<{ id: string; title: string; company: string; shift_pay_ngn: number; duration_seconds: number }>
	{
		return this.life.manifest.jobs.slice();
	}

	public startShift(jobId: string): boolean
	{
		if (this.activeShift !== undefined)
		{
			return false;
		}
		const job = this.life.getJob(jobId);
		if (job === undefined)
		{
			return false;
		}
		if (job.id === 'vi_corporate' && !this.life.hasSubmittedCV(job.id))
		{
			return false;
		}
		this.activeShift = { jobId, remainingSeconds: job.duration_seconds };
		this.life.activeJobId = jobId;
		return true;
	}

	public getFlights(): GlobalFlight[]
	{
		return this.life.manifest.flights.slice();
	}

	public bookFlight(flightId: string, fareNgn: number): boolean
	{
		const flight = this.life.manifest.flights.filter((entry) => entry.id === flightId)[0];
		if (flight === undefined || !flight.available ||
			!Number.isFinite(fareNgn) || fareNgn < flight.fare_ngn ||
			!this.life.spend(fareNgn))
		{
			return false;
		}
		return true;
	}

	public arriveFlight(flightId: string): boolean
	{
		const flight = this.life.manifest.flights.filter((entry) => entry.id === flightId)[0];
		if (flight === undefined || !flight.available)
		{
			return false;
		}
		return this.life.changeIdentity(flight.country_id, flight.region_id);
	}

	public getInteractionPrompt(): string
	{
		return this.prompt;
	}

	public getRadarPositions(): THREE.Vector3[]
	{
		return this.plots.map((plot) => plot.position.clone());
	}

	public isCharacterInsideHome(character: Character): boolean
	{
		const position = character.getWorldPosition(new THREE.Vector3());
		return this.plots.some((plot) =>
			plot.inside && position.distanceToSquared(plot.position) <= 36
		);
	}

	public setAirportAction(action: () => void): void
	{
		this.onAirportAction = action;
	}

	public setNaijaDeskAction(action: () => void): void
	{
		this.onNaijaDeskAction = action;
	}

	public beginOpeningSequence(character: Character): void
	{
		const home = this.getPlot('starter_apartment');
		if (home !== undefined)
		{
			home.inside = true;
			character.setPosition(home.position.x, 1, home.position.z);
		}
	}

	public finishOpeningSequence(character: Character): void
	{
		const home = this.getPlot('starter_apartment');
		if (home !== undefined && home.inside)
		{
			home.inside = false;
			character.setPosition(home.position.x, 1, home.position.z + 7);
		}
	}

	private createMaterials(): void
	{
		const definitions: Array<{ key: string; color: number }> = [
			{ key: 'foundation', color: 0x8c8173 },
			{ key: 'wall', color: 0x9c795d },
			{ key: 'paint', color: 0xd8c6a5 },
			{ key: 'roof', color: 0x913f2e },
			{ key: 'glass', color: 0x52798b },
			{ key: 'trim', color: 0x282522 },
			{ key: 'bed', color: 0x76513d },
			{ key: 'generator', color: 0x343638 },
			{ key: 'wood', color: 0x795335 },
			{ key: 'metal', color: 0x55595a },
			{ key: 'appliance', color: 0xb9c0bd },
			{ key: 'fabric', color: 0x3f6576 },
			{ key: 'water', color: 0x287a91 }
		];
		definitions.forEach((definition) =>
		{
			this.buildingMaterials[definition.key] = new THREE.MeshStandardMaterial({
				color: definition.color,
				roughness: 0.82
			});
			this.devBuildingMaterials[definition.key] = new THREE.MeshBasicMaterial({
				color: definition.color
			});
			this.world.smartChunkQueue.registerPersistentResource(
				this.buildingMaterials[definition.key] as THREE.Material
			);
			this.world.smartChunkQueue.registerPersistentResource(
				this.devBuildingMaterials[definition.key] as THREE.Material
			);
			this.world.sky.csm.setupMaterial(
				this.buildingMaterials[definition.key] as THREE.Material
			);
		});

	}

	private createPlots(): void
	{
		const district = this.world.district;
		const districtLabel = district.charAt(0).toUpperCase() + district.slice(1);
		const prices = district === 'surulere' ?
			[18000, 22000, 26000] :
			district === 'maryland' ? [12000, 16000, 20000] : [7000, 10000, 14000];
		const positions = [
			new THREE.Vector3(24, 0, 92),
			new THREE.Vector3(112, 0, 28),
			new THREE.Vector3(112, 0, 132)
		];
		positions.forEach((position, index) =>
		{
			const plot: PlotState = {
				id: district + '_plot_' + (index + 1),
				name: districtLabel + ' Land Plot ' + (index + 1),
				priceNgn: prices[index],
				position: position.clone(),
				root: new THREE.Group(),
				owned: false,
				cleared: false,
				stage: 0,
				structuralParts: getStructuralPartsForStage(0),
				cementBags: 0,
				sandLoads: 0,
				concreteBlocks: 0,
				lastRentDay: -1,
				colliders: [],
				inside: false,
				interiorLevel: 0,
				storedFurniture: [],
				statusCanvas: document.createElement('canvas'),
				statusContext: undefined,
				statusTexture: undefined,
				furniture: []
			};
			plot.statusCanvas.width = 256;
			plot.statusCanvas.height = 128;
			plot.statusContext = plot.statusCanvas.getContext('2d');
			if (plot.statusContext === null)
			{
				throw new Error('Unable to create a land plot sign.');
			}
			plot.statusTexture = new THREE.CanvasTexture(plot.statusCanvas);
			plot.statusTexture.needsUpdate = true;
			this.world.smartChunkQueue.registerPersistentResource(plot.statusTexture);
			this.restorePlotProgress(plot);
			plot.root.name = 'LandPlot_' + plot.id;
			plot.root.position.copy(position);
			this.world.graphicsWorld.add(plot.root);
			this.plots.push(plot);
			this.createPlotVisual(plot);
			this.rebuildHouse(plot);
			this.refreshMaterialModels(plot);
		});
	}

	private createStarterApartment(): void
	{
		const root = new THREE.Group();
		root.name = 'Dare_Starter_Apartment';
		const canvas = document.createElement('canvas');
		canvas.width = 256;
		canvas.height = 128;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the starter apartment sign texture.');
		}
		context.fillStyle = '#171a1c';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = '#e2c36b';
		context.font = 'bold 24px Arial';
		context.textAlign = 'center';
		context.fillText(this.life.homeLabel.toUpperCase(), 128, 72);
		const texture = new THREE.CanvasTexture(canvas);
		texture.generateMipmaps = false;
		texture.minFilter = THREE.LinearFilter;
		texture.magFilter = THREE.LinearFilter;
		this.world.smartChunkQueue.registerPersistentResource(texture);
		const sign = new THREE.Mesh(
			new THREE.PlaneGeometry(3.2, 1.2),
			new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
		);
		sign.name = 'Starter_Apartment_Sign';
		sign.position.set(0, 3.2, 4.7);
		root.add(sign);
		this.world.smartChunkQueue.registerPersistentResource(sign.geometry);
		this.world.smartChunkQueue.registerPersistentResource(sign.material as THREE.Material);
		const plot: PlotState = {
			id: 'starter_apartment',
			name: this.life.homeLabel,
			priceNgn: 0,
			position: new THREE.Vector3(44, 0, 54),
			root,
			owned: true,
			cleared: true,
			stage: 4,
			structuralParts: getStructuralPartsForStage(4),
			cementBags: 0,
			sandLoads: 0,
			concreteBlocks: 0,
			lastRentDay: -1,
			colliders: [],
			inside: false,
			interiorLevel: 0,
			storedFurniture: [],
			statusCanvas: canvas,
			statusContext: context,
			statusTexture: texture,
			furniture: []
		};
		root.position.copy(plot.position);
		this.restorePlotProgress(plot);
		this.world.graphicsWorld.add(root);
		const marker = new THREE.Object3D();
		marker.name = 'PlotInteraction_' + plot.id;
		marker.position.set(0, 0.5, 4.5);
		marker.userData.plotId = plot.id;
		root.add(marker);
		this.plots.push(plot);
		this.rebuildHouse(plot);
	}

	private createPlotVisual(plot: PlotState): void
	{
		const land = new THREE.Mesh(
			new THREE.BoxGeometry(12, 0.12, 10),
			this.devBuildingMaterials.foundation
		);
		land.position.set(0, -0.05, 0);
		land.name = 'Construction_Land_Plot';
		plot.root.add(land);

		const postMaterial = this.devBuildingMaterials.trim;
		const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), postMaterial);
		post.position.set(-5.4, 1.2, -4.2);
		plot.root.add(post);
		const sign = new THREE.Mesh(
			new THREE.PlaneGeometry(3.2, 1.2),
			new THREE.MeshBasicMaterial({ map: plot.statusTexture, side: THREE.DoubleSide })
		);
		sign.name = 'Construction_Plot_Status';
		sign.position.set(-3.8, 2.15, -4.2);
		plot.root.add(sign);
		const marker = new THREE.Object3D();
		marker.name = 'PlotInteraction_' + plot.id;
		marker.position.set(0, 0.5, -4.5);
		marker.userData.plotId = plot.id;
		plot.root.add(marker);
		this.updatePlotSign(plot);
	}

	private updatePlotSign(plot: PlotState): void
	{
		const context = plot.statusContext;
		context.fillStyle = '#171a1c';
		context.fillRect(0, 0, plot.statusCanvas.width, plot.statusCanvas.height);
		context.fillStyle = '#d5aa18';
		context.fillRect(0, 0, plot.statusCanvas.width, 8);
		context.fillStyle = plot.owned ? '#7dd18c' : '#f2c400';
		context.font = 'bold 22px Arial';
		context.textAlign = 'center';
		context.fillText(
			plot.owned ? stageNames[plot.stage] : 'FOR SALE ₦' + plot.priceNgn.toLocaleString(),
			128,
			66
		);
		context.font = '17px Arial';
		context.fillText(plot.name, 128, 103);
		plot.statusTexture.needsUpdate = true;
	}

	private refreshMaterialModels(plot: PlotState): void
	{
		const previous = plot.root.getObjectByName('Construction_Material_Models');
		if (previous !== undefined)
		{
			this.world.graphicsTierManager.unregisterTierMaterials(previous);
			plot.root.remove(previous);
		}

		const supplies = new THREE.Group();
		supplies.name = 'Construction_Material_Models';
		const addSupply = (
			tags: string[],
			label: string,
			position: THREE.Vector3,
			scale: number
		): void =>
		{
			const modelId =
				this.world.assetLoader.getLoadedAssetIdByTag('props', tags) ||
				this.world.assetLoader.getLoadedAssetIdByTag('street_props', tags);
			const model = modelId === undefined ? undefined :
				this.world.assetLoader.cloneModel(modelId);
			if (model === undefined)
			{
				return;
			}
			model.name = label;
			model.position.copy(position);
			model.scale.setScalar(scale);
			model.traverse((object) =>
			{
				const mesh = object as THREE.Mesh;
				if (mesh.isMesh === true)
				{
					mesh.castShadow = false;
					mesh.receiveShadow = false;
				}
			});
			this.world.graphicsTierManager.registerAdaptiveMaterials(model);
			supplies.add(model);
		};

		if (plot.cementBags > 0)
		{
			addSupply(['cement', 'bag'], 'Delivered_Cement_Bags',
				new THREE.Vector3(-5.15, 0, -1.7), 0.34);
		}
		if (plot.sandLoads > 0)
		{
			addSupply(['sand'], 'Delivered_Sharp_Sand',
				new THREE.Vector3(5.05, 0, -1.7), 0.34);
		}
		if (plot.concreteBlocks > 0)
		{
			addSupply(['block', 'masonry'], 'Delivered_Hollow_Blocks',
				new THREE.Vector3(5.05, 0, 1.5), 0.3);
		}
		if (supplies.children.length > 0)
		{
			plot.root.add(supplies);
		}
	}

	private createConstructionYard(): void
	{
		this.yardRoot = new THREE.Group();
		this.yardRoot.name = 'Oshodi_Construction_Yard';
		this.yardRoot.position.set(64, 0, 116);
		this.world.graphicsWorld.add(this.yardRoot);
		const concrete = new THREE.Mesh(
			new THREE.BoxGeometry(20, 0.16, 16),
			this.devBuildingMaterials.foundation
		);
		concrete.position.y = -0.08;
		this.yardRoot.add(concrete);
		this.yardCollider = new CANNON.Body({ mass: 0 });
		this.yardCollider.addShape(new CANNON.Box(new CANNON.Vec3(10, 0.08, 8)));
		this.yardCollider.position.set(64, -0.08, 116);
		this.world.physicsWorld.addBody(this.yardCollider);
		const sign = new THREE.Mesh(
			new THREE.BoxGeometry(8, 1.2, 0.3),
			this.devBuildingMaterials.roof
		);
		sign.position.set(0, 3.2, -7);
		this.yardRoot.add(sign);
		this.bulldozer = new Car(this.createBulldozerModel());
		this.bulldozer.groundedOriginOffset = 0.12;
		this.bulldozer.thirdPersonCameraRadius = 5.5;
		this.bulldozer.cameraTargetHeight = 2.2;
		const groundY = this.world.getGroundY(65, 113, 1.5, 5);
		const bulldozerY = groundY === undefined ? 0.05 : groundY + this.bulldozer.groundedOriginOffset;
		if (groundY === undefined)
		{
			console.warn('Bulldozer spawn ground ray missed; using the construction-yard slab height.');
		}
		this.bulldozer.setPosition(65, bulldozerY, 113);
		this.bulldozer.position.set(65, bulldozerY, 113);
		this.bulldozer.spawnPoint = new THREE.Object3D();
		this.bulldozer.spawnPoint.position.set(65, bulldozerY, 113);
		this.world.graphicsTierManager.registerAdaptiveMaterials(this.bulldozer);
		this.world.add(this.bulldozer);
	}

	private createBulldozerModel(): { scene: THREE.Group; animations: THREE.AnimationClip[] }
	{
		const scene = new THREE.Group();
		scene.name = 'Lagos_Construction_Caterpillar';
		const yellow = new THREE.MeshStandardMaterial({ color: 0xe9b51b, roughness: 0.75 });
		const black = new THREE.MeshStandardMaterial({ color: 0x252525, roughness: 0.9 });
		const glass = new THREE.MeshStandardMaterial({
			color: 0x51707c,
			metalness: 0.15,
			roughness: 0.3,
			transparent: true,
			opacity: 0.75
		});
		const addBox = (name: string, size: THREE.Vector3, position: THREE.Vector3, material: THREE.Material): THREE.Mesh =>
		{
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
			mesh.name = name;
			mesh.position.copy(position);
			scene.add(mesh);
			return mesh;
		};
		addBox('Bulldozer_Chassis', new THREE.Vector3(1.7, 0.85, 2.5), new THREE.Vector3(0, 0.8, 0), yellow);
		addBox('Bulldozer_Cab', new THREE.Vector3(1.25, 1.05, 1.2), new THREE.Vector3(0, 1.65, -0.2), yellow);
		addBox('Bulldozer_Windscreen', new THREE.Vector3(1.05, 0.64, 0.04), new THREE.Vector3(0, 1.73, 0.42), glass);
		addBox('Bulldozer_Blade', new THREE.Vector3(2.6, 0.8, 0.24), new THREE.Vector3(0, 0.52, 1.68), yellow);
		[-1, 1].forEach((side) =>
		{
			addBox(
				'Bulldozer_Track_' + side,
				new THREE.Vector3(0.34, 0.7, 2.8),
				new THREE.Vector3(side * 0.92, 0.25, 0),
				black
			);
			for (let wheelIndex = 0; wheelIndex < 4; wheelIndex++)
			{
				const wheel = new THREE.Mesh(
					new THREE.CylinderGeometry(0.25, 0.25, 0.18, 8),
					black
				);
				wheel.name = 'Bulldozer_Wheel_' + side + '_' + wheelIndex;
				wheel.position.set(side * 1.08, 0.25, -1.02 + wheelIndex * 0.68);
				wheel.rotation.z = Math.PI / 2;
				wheel.userData.data = 'wheel';
				wheel.userData.steering = wheelIndex < 2 ? 'true' : 'false';
				wheel.userData.drive = 'rwd';
				scene.add(wheel);
			}
		});
		const collision = new THREE.Object3D();
		collision.name = 'Bulldozer_Collision';
		collision.position.set(0, 1.08, 0);
		collision.scale.set(0.95, 1.08, 1.45);
		collision.userData.data = 'collision';
		collision.userData.shape = 'box';
		scene.add(collision);
		const entry = new THREE.Object3D();
		entry.name = 'Bulldozer_Entry';
		entry.position.set(-1.3, 0.2, -0.2);
		scene.add(entry);
		const seat = new THREE.Object3D();
		seat.name = 'Bulldozer_Driver_Seat';
		seat.position.set(0, 1.05, -0.15);
		seat.userData.data = 'seat';
		seat.userData.seat_type = 0;
		seat.userData.entry_points = entry.name;
		scene.add(seat);
		return { scene, animations: [] };
	}

	private createAirport(): void
	{
		const airport = new THREE.Group();
		airport.name = 'Murtala_Muhammed_Global_Travel_Hub';
		airport.position.set(-95, 0, -78);
		this.world.graphicsWorld.add(airport);
		const terminal = new THREE.Mesh(
			new THREE.BoxGeometry(30, 8, 14),
			this.devBuildingMaterials.paint
		);
		terminal.position.y = 4;
		airport.add(terminal);
		const glassWall = new THREE.Mesh(
			new THREE.BoxGeometry(22, 3.5, 0.12),
			this.devBuildingMaterials.glass
		);
		glassWall.position.set(0, 3.5, 7.08);
		airport.add(glassWall);
		const runway = new THREE.Mesh(
			new THREE.BoxGeometry(70, 0.12, 8),
			this.devBuildingMaterials.trim
		);
		runway.position.set(0, -0.04, -18);
		airport.add(runway);
		const airportSign = this.createTextSign('MURTALA MUHAMMED INTERNATIONAL AIRPORT');
		airportSign.position.set(0, 9.5, 7.2);
		airport.add(airportSign);
		this.airportMarker = new THREE.Object3D();
		this.airportMarker.name = 'Airport_Flight_Desk';
		this.airportMarker.position.set(0, 0, 10);
		airport.add(this.airportMarker);

		const busTerminal = new THREE.Group();
		busTerminal.name = 'Lagos_Interstate_Bus_Terminal';
		busTerminal.position.set(-54, 0, -78);
		this.world.graphicsWorld.add(busTerminal);
		const terminalBuilding = new THREE.Mesh(
			new THREE.BoxGeometry(28, 6, 12),
			this.devBuildingMaterials.paint
		);
		terminalBuilding.position.y = 3;
		busTerminal.add(terminalBuilding);
		const busBay = new THREE.Mesh(
			new THREE.BoxGeometry(36, 0.12, 8),
			this.devBuildingMaterials.trim
		);
		busBay.position.set(0, -0.02, 11);
		busTerminal.add(busBay);
		const busSign = this.createTextSign('INTERSTATE BUS TERMINAL · ALL 36 STATES');
		busSign.position.set(0, 7.2, 6.2);
		busTerminal.add(busSign);
		this.interstateMarker = new THREE.Object3D();
		this.interstateMarker.name = 'Interstate_Route_Desk';
		this.interstateMarker.position.set(0, 0, 8);
		busTerminal.add(this.interstateMarker);
	}

	private createTextSign(text: string): THREE.Mesh
	{
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 128;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create an airport sign.');
		}
		context.fillStyle = '#10191c';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = '#d5aa18';
		context.fillRect(0, 0, canvas.width, 10);
		context.fillRect(0, canvas.height - 10, canvas.width, 10);
		context.fillStyle = '#f0d48b';
		context.font = 'bold 24px Arial';
		context.textAlign = 'center';
		context.fillText(text, 256, 78);
		const texture = new THREE.CanvasTexture(canvas);
		this.world.smartChunkQueue.registerPersistentResource(texture);
		return new THREE.Mesh(
			new THREE.PlaneGeometry(20, 3),
			new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
		);
	}

	private rebuildHouse(plot: PlotState): void
	{
		plot.colliders.forEach((body) => this.world.physicsWorld.remove(body));
		plot.colliders = [];
		plot.furniture = [];
		const old = plot.root.getObjectByName('Construction_House');
		if (old !== undefined)
		{
			plot.root.remove(old);
			old.traverse((object) =>
			{
				const mesh = object as THREE.Mesh;
				if (mesh.isMesh)
				{
					mesh.geometry.dispose();
				}
			});
			this.world.graphicsTierManager.unregisterTierMaterials(old);
		}
		if (plot.stage === 0)
		{
			return;
		}
		if (plot.structuralParts.indexOf('foundation') === -1)
		{
			return;
		}

		const house = new THREE.Group();
		house.name = 'Construction_House';
		plot.root.add(house);
		const addBox = (
			name: string,
			size: THREE.Vector3,
			position: THREE.Vector3,
			materialKey: string
		): void =>
		{
			const mesh = new THREE.Mesh(
				new THREE.BoxGeometry(size.x, size.y, size.z),
				this.buildingMaterials[materialKey]
			);
			mesh.name = name;
			mesh.position.copy(position);
			mesh.castShadow = false;
			mesh.receiveShadow = false;
			house.add(mesh);
			this.world.graphicsTierManager.registerTierMaterial(
				mesh,
				this.devBuildingMaterials[materialKey],
				this.buildingMaterials[materialKey]
			);
		};

		addBox('House_Foundation', new THREE.Vector3(9, 0.28, 7), new THREE.Vector3(0, 0.14, 0), 'foundation');
		this.addBoxCollider(plot, new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(4.5, 0.14, 3.5));

		if (plot.structuralParts.indexOf('wall_left') !== -1)
		{
			const wallMaterial = plot.stage >= 4 ? 'paint' : 'wall';
			addBox('House_Wall_Left', new THREE.Vector3(0.25, 3, 7), new THREE.Vector3(-4.4, 1.78, 0), wallMaterial);
			addBox('House_Wall_Right', new THREE.Vector3(0.25, 3, 7), new THREE.Vector3(4.4, 1.78, 0), wallMaterial);
			addBox('House_Wall_Back', new THREE.Vector3(9, 3, 0.25), new THREE.Vector3(0, 1.78, -3.4), wallMaterial);
			addBox('House_Front_Left', new THREE.Vector3(3.3, 3, 0.25), new THREE.Vector3(-2.85, 1.78, 3.4), wallMaterial);
			addBox('House_Front_Right', new THREE.Vector3(3.3, 3, 0.25), new THREE.Vector3(2.85, 1.78, 3.4), wallMaterial);
			addBox('House_Door_Header', new THREE.Vector3(2.4, 0.55, 0.25), new THREE.Vector3(0, 2.98, 3.4), wallMaterial);
			this.addBoxCollider(plot, new THREE.Vector3(-4.4, 1.78, 0), new THREE.Vector3(0.125, 1.5, 3.5));
			this.addBoxCollider(plot, new THREE.Vector3(4.4, 1.78, 0), new THREE.Vector3(0.125, 1.5, 3.5));
			this.addBoxCollider(plot, new THREE.Vector3(0, 1.78, -3.4), new THREE.Vector3(4.5, 1.5, 0.125));
			this.addBoxCollider(plot, new THREE.Vector3(-2.85, 1.78, 3.4), new THREE.Vector3(1.65, 1.5, 0.125));
			this.addBoxCollider(plot, new THREE.Vector3(2.85, 1.78, 3.4), new THREE.Vector3(1.65, 1.5, 0.125));

			[-2.2, 2.2].forEach((x) =>
			{
				addBox(
					'House_Window_' + x,
					new THREE.Vector3(1.2, 0.9, 0.08),
					new THREE.Vector3(x, 2.15, 3.55),
					'glass'
				);
				addBox(
					'House_Balcony_' + x,
					new THREE.Vector3(1.65, 0.12, 0.7),
					new THREE.Vector3(x, 1.35, 3.85),
					'trim'
				);
			});
		}

		if (plot.structuralParts.indexOf('roof') !== -1)
		{
			addBox('House_Roof', new THREE.Vector3(9.8, 0.42, 7.8), new THREE.Vector3(0, 3.48, 0), 'roof');
		}

		if (plot.stage >= 4)
		{
			const gridLight = new THREE.PointLight(0xffdfaa, 0.3, 7);
			gridLight.name = 'House_Grid_Window_Light';
			gridLight.position.set(0, 2.2, 0);
			gridLight.visible = this.isGridPowerAvailable() ||
				(this.generatorOn && this.generatorPlotId === plot.id);
			house.add(gridLight);
			const generatorLight = new THREE.PointLight(0xffbf76, 0.65, 9);
			generatorLight.name = 'House_Generator_Light';
			generatorLight.position.set(-2.8, 2.5, 1.4);
			generatorLight.visible = this.generatorOn;
			house.add(generatorLight);
			const door = new THREE.Object3D();
			door.name = 'House_Entry';
			door.position.set(0, 0, 4.8);
			house.add(door);
			if (plot.interiorLevel >= 1)
			{
				[-2.65, 2.65].forEach((x) =>
				{
					addBox(
						'Interior_Living_Bedroom_Partition',
						new THREE.Vector3(3.7, 2.6, 0.15),
						new THREE.Vector3(x, 1.35, 0),
						'paint'
					);
					this.addBoxCollider(
						plot,
						new THREE.Vector3(x, 1.35, 0),
						new THREE.Vector3(1.85, 1.3, 0.075)
					);
				});
			}
			if (plot.interiorLevel >= 2)
			{
				addBox(
					'Bathroom_Interior_Side',
					new THREE.Vector3(0.14, 2.2, 1.5),
					new THREE.Vector3(2.15, 1.15, -2.55),
					'paint'
				);
				this.addBoxCollider(
					plot,
					new THREE.Vector3(2.15, 1.15, -2.55),
					new THREE.Vector3(0.07, 1.1, 0.75)
				);
				addBox(
					'Bathroom_Interior_Back',
					new THREE.Vector3(2.2, 2.2, 0.14),
					new THREE.Vector3(3.3, 1.15, -3.25),
					'paint'
				);
				this.addBoxCollider(
					plot,
					new THREE.Vector3(3.3, 1.15, -3.25),
					new THREE.Vector3(1.1, 1.1, 0.07)
				);
				[2.52, 4.08].forEach((x) =>
				{
					addBox(
						'Bathroom_Interior_Entry',
						new THREE.Vector3(0.64, 2.2, 0.14),
						new THREE.Vector3(x, 1.15, -1.85),
						'paint'
					);
					this.addBoxCollider(
						plot,
						new THREE.Vector3(x, 1.15, -1.85),
						new THREE.Vector3(0.32, 1.1, 0.07)
					);
				});
				addBox(
					'Compound_Pool_Deck',
					new THREE.Vector3(4.8, 0.2, 3.8),
					new THREE.Vector3(8.2, 0.1, 0),
					'foundation'
				);
				addBox(
					'Compound_Pool_Water',
					new THREE.Vector3(3.5, 0.08, 2.5),
					new THREE.Vector3(8.2, 0.29, 0),
					'water'
				);
				addBox('Compound_Pool_Edge_Front', new THREE.Vector3(4, 0.28, 0.16),
					new THREE.Vector3(8.2, 0.28, 1.42), 'paint');
				addBox('Compound_Pool_Edge_Back', new THREE.Vector3(4, 0.28, 0.16),
					new THREE.Vector3(8.2, 0.28, -1.42), 'paint');
				addBox('Compound_Pool_Edge_Left', new THREE.Vector3(0.16, 0.28, 2.68),
					new THREE.Vector3(6.28, 0.28, 0), 'paint');
				addBox('Compound_Pool_Edge_Right', new THREE.Vector3(0.16, 0.28, 2.68),
					new THREE.Vector3(10.12, 0.28, 0), 'paint');
			}
			this.restoreFurniture(plot, house);
			if (plot.id === 'starter_apartment')
			{
				this.addSafehouseMealTable(plot, house);
			}
		}
	}

	private addSafehouseMealTable(plot: PlotState, house: THREE.Group): void
	{
		let table = plot.furniture.filter((item) =>
			item.userData.furnitureKey === 'dining'
		)[0] as THREE.Group;
		if (table === undefined)
		{
			const definition = this.furnitureDefinitions.filter((item) => item.id === 'dining')[0];
			table = this.createFurnitureItem(definition);
			table.position.set(-2.1, 0.3, -1.65);
			house.add(table);
		}
		table.name = 'Safehouse_Meal_Table';
		const plate = new THREE.Mesh(
			new THREE.CylinderGeometry(0.22, 0.22, 0.025, 16),
			this.buildingMaterials.appliance
		);
		plate.name = 'Meal_Plate';
		plate.position.set(-0.25, 0.99, 0);
		table.add(plate);
		const bowl = new THREE.Mesh(
			new THREE.CylinderGeometry(0.17, 0.13, 0.08, 12),
			this.buildingMaterials.appliance
		);
		bowl.name = 'Garri_Ijebu_Bowl';
		bowl.position.set(-0.25, 1.04, 0);
		table.add(bowl);
		const sachetMaterial = this.buildingMaterials.water;
		[-0.48, 0.42].forEach((x) =>
		{
			const sachet = new THREE.Mesh(
				new THREE.BoxGeometry(0.14, 0.22, 0.06),
				sachetMaterial
			);
			sachet.name = 'Pure_Water_Sachet';
			sachet.position.set(x, 1.12, -0.08);
			table.add(sachet);
		});
		const bottle = new THREE.Group();
		bottle.name = 'Bottled_Water';
		const bottleBody = new THREE.Mesh(
			new THREE.CylinderGeometry(0.07, 0.085, 0.27, 8),
			sachetMaterial
		);
		bottleBody.position.y = 1.12;
		const bottleNeck = new THREE.Mesh(
			new THREE.CylinderGeometry(0.035, 0.045, 0.08, 8),
			sachetMaterial
		);
		bottleNeck.position.y = 1.3;
		bottle.add(bottleBody, bottleNeck);
		bottle.position.set(0.05, 0, -0.08);
		table.add(bottle);
		const cup = new THREE.Mesh(
			new THREE.CylinderGeometry(0.07, 0.055, 0.1, 10),
			this.buildingMaterials.appliance
		);
		cup.name = 'Drinking_Cup';
		cup.position.set(0.38, 1.05, 0.05);
		table.add(cup);
		const fallbackCan = new THREE.Group();
		fallbackCan.name = 'Safehouse_Jerrycan_Fallback';
		const canBody = new THREE.Mesh(
			new THREE.BoxGeometry(0.25, 0.36, 0.18),
			this.buildingMaterials.water
		);
		canBody.position.y = 1.2;
		const canHandle = new THREE.Mesh(
			new THREE.TorusGeometry(0.065, 0.018, 6, 10, Math.PI),
			this.buildingMaterials.trim
		);
		canHandle.position.set(0, 1.42, 0);
		fallbackCan.add(canBody, canHandle);
		fallbackCan.position.set(0.65, 0, 0.03);
		table.add(fallbackCan);
		this.addHomeAction(
			house,
			'safehouse_meal',
			table.position.x,
			1.15,
			table.position.z,
			'[E] Eat & drink · restore Hunger, Energy, Mood'
		);
		this.safehouseMealSmartObject = new SmartObject(
			'safehouse_meal_table',
			3,
			[{
				id: 'eat_and_drink',
				prompt: '[E] Eat & drink · restore Hunger, Energy, Mood',
				animationKey: 'safehouse_meal',
				durationSeconds: 5.4,
				cooldownSeconds: 0,
				effects: {
					health: 8,
					hunger: 42,
					energy: 18,
					mood: 15
				}
			}]
		);
	}

	private loadSafehouseJerrycan(): void
	{
		this.world.assetLoader.preloadAll('NG_LAGOS', this.world.district).then(() =>
		{
			const assetId = this.world.assetLoader.getAssetIdsByCategory('props')
				.filter((id) => id.indexOf('jerrycan') !== -1)[0];
			if (assetId === undefined)
			{
				return;
			}
			return this.world.assetLoader.loadAsset(assetId).then(() =>
			{
				const model = this.world.assetLoader.cloneModel(assetId);
				const table = this.getSafehouseMealTable();
				if (model === undefined || table === undefined)
				{
					throw new Error('The imported safehouse jerrycan could not be attached.');
				}
				const fallback = table.getObjectByName('Safehouse_Jerrycan_Fallback');
				if (fallback !== undefined)
				{
					table.remove(fallback);
					fallback.traverse((object) =>
					{
						const mesh = object as THREE.Mesh;
						if (mesh.isMesh)
						{
							mesh.geometry.dispose();
						}
					});
				}
				model.name = 'Safehouse_Jerrycan';
				model.traverse((object) =>
				{
					const mesh = object as THREE.Mesh;
					if (mesh.isMesh)
					{
						mesh.userData.sharedAsset = true;
					}
				});
				const bounds = new THREE.Box3().setFromObject(model);
				const size = bounds.getSize(new THREE.Vector3());
				const largestSide = Math.max(size.x, size.y, size.z);
				if (!Number.isFinite(largestSide) || largestSide <= 0)
				{
					throw new Error('The imported safehouse jerrycan has empty geometry.');
				}
				model.scale.setScalar(0.38 / largestSide);
				model.updateMatrixWorld(true);
				const scaledBounds = new THREE.Box3().setFromObject(model);
				const center = scaledBounds.getCenter(new THREE.Vector3());
				model.position.set(
					0.65 - center.x,
					1.03 - scaledBounds.min.y,
					0.03 - center.z
				);
				table.add(model);
			});
		}).catch((error) =>
		{
			console.error('Unable to load the imported safehouse jerrycan.', error);
			this.notify('Safehouse jerrycan model failed to load; the local fallback remains available.');
		});
	}

	private getSafehouseMealTable(): THREE.Group | undefined
	{
		const plot = this.getPlot('starter_apartment');
		if (plot === undefined)
		{
			return undefined;
		}
		const house = plot.root.getObjectByName('Construction_House');
		const table = house === undefined ? undefined :
			house.getObjectByName('Safehouse_Meal_Table');
		return table === undefined ? undefined : table as THREE.Group;
	}

	private addHomeAction(
		house: THREE.Object3D,
		action: string,
		x: number,
		y: number,
		z: number,
		prompt: string
	): void
	{
		const marker = new THREE.Object3D();
		marker.name = 'House_Action_' + action;
		marker.position.set(x, y, z);
		marker.userData.homeAction = action;
		marker.userData.prompt = prompt;
		house.add(marker);
	}

	private restoreFurniture(plot: PlotState, house: THREE.Group): void
	{
		const layouts = this.loadHomeLayouts();
		let placements = layouts[this.getHomeLayoutId(plot)];
		if (placements === undefined && plot.id === 'starter_apartment')
		{
			placements = this.life.homeFurniture.map((id, index) =>
			{
				const slot = this.getFurnitureSlot(index);
				return {
					id,
					x: slot[0],
					y: 0.3,
					z: slot[1],
					rotation: 0
				};
			});
		}
		(placements || []).forEach((placement) =>
		{
			const definition = this.furnitureDefinitions.filter((entry) =>
				entry.id === placement.id
			)[0];
			if (definition === undefined)
			{
				return;
			}
			const item = this.createFurnitureItem(definition);
			item.position.set(placement.x, placement.y, placement.z);
			item.rotation.y = placement.rotation;
			house.add(item);
			plot.furniture.push(item);
		});
	}

	private loadHomeLayouts(): SavedHomeLayouts
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem('lagos-open-world-homes-v1');
		}
		catch (error)
		{
			console.error('Unable to read home layouts from local storage.', error);
			return {};
		}
		if (serialized === null)
		{
			return {};
		}
		let parsed: unknown;
		try
		{
			parsed = JSON.parse(serialized);
		}
		catch (error)
		{
			console.error('Saved home layouts are not valid JSON.', error);
			return {};
		}
		if (typeof parsed !== 'object' || parsed === null)
		{
			console.warn('Saved home layouts have an invalid root value.');
			return {};
		}
		const layouts: SavedHomeLayouts = {};
		Object.keys(parsed).forEach((plotId) =>
		{
			const entries = (parsed as { [key: string]: unknown })[plotId];
			if (!Array.isArray(entries))
			{
				console.warn('Saved furniture layout for "' + plotId + '" is not an array.');
				return;
			}
			const placements: FurniturePlacement[] = [];
			entries.forEach((entry: unknown) =>
			{
				if (typeof entry !== 'object' || entry === null)
				{
					return;
				}
				const item = entry as { [key: string]: unknown };
				if (typeof item.id !== 'string' ||
					!this.furnitureDefinitions.some((definition) => definition.id === item.id) ||
					typeof item.x !== 'number' || !Number.isFinite(item.x) ||
					typeof item.y !== 'number' || !Number.isFinite(item.y) ||
					typeof item.z !== 'number' || !Number.isFinite(item.z) ||
					typeof item.rotation !== 'number' || !Number.isFinite(item.rotation))
				{
					console.warn('Ignoring an invalid saved furniture placement in "' + plotId + '".');
					return;
				}
				placements.push({
					id: item.id,
					x: THREE.MathUtils.clamp(item.x, -3.5, 3.5),
					y: THREE.MathUtils.clamp(item.y, 0, 2.5),
					z: THREE.MathUtils.clamp(item.z, -2.5, 2.5),
					rotation: item.rotation
				});
			});
			layouts[plotId] = placements;
		});
		return layouts;
	}

	private saveHomeLayout(plot: PlotState): boolean
	{
		const layouts = this.loadHomeLayouts();
		layouts[this.getHomeLayoutId(plot)] = plot.furniture.map((item) =>
		{
			item.position.x = Math.round(item.position.x * 4) / 4;
			item.position.z = Math.round(item.position.z * 4) / 4;
			return {
				id: item.userData.furnitureKey as string,
				x: item.position.x,
				y: item.position.y,
				z: item.position.z,
				rotation: item.rotation.y
			};
		});
		try
		{
			window.localStorage.setItem('lagos-open-world-homes-v1', JSON.stringify(layouts));
		}
		catch (error)
		{
			console.error('Unable to save home furniture layout to local storage.', error);
			this.notify('Home furniture layout could not be saved on this device.');
			this.life.saveProgress();
			return false;
		}
		if (plot.id === 'starter_apartment')
		{
			this.life.homeFurniture = plot.furniture.map((item) =>
				item.userData.furnitureKey as string
			);
		}
		this.life.saveProgress();
		return true;
	}

	private getHomeLayoutId(plot: PlotState): string
	{
		return plot.id + '::' + this.life.lifePath.id + '::' + this.world.district;
	}

	private restorePlotProgress(plot: PlotState): void
	{
		const id = this.getHomeLayoutId(plot);
		const saved = this.constructionSave.plots[this.getConstructionSavePlotId(plot)];
		if (saved !== undefined)
		{
			plot.owned = saved.owned;
			plot.cleared = saved.cleared;
			plot.stage = saved.stage;
			plot.structuralParts = saved.structuralParts.slice();
			plot.cementBags = saved.cementBags;
			plot.sandLoads = saved.sandLoads;
			plot.concreteBlocks = saved.concreteBlocks;
		}
		plot.interiorLevel = this.homeUpgradeLevels[id] || 0;
		plot.storedFurniture = this.storedFurnitureByPlot[id] === undefined ?
			[] : this.storedFurnitureByPlot[id].slice();
	}

	private loadConstructionSave(): ConstructionSave
	{
		let serialized: string | null;
		try
		{
			serialized = window.localStorage.getItem('oneworld-construction-v1');
		}
		catch (error)
		{
			console.error('Unable to read construction progress from local storage.', error);
			return createEmptyConstructionSave();
		}
		const save = parseConstructionSave(serialized);
		if (save === undefined)
		{
			console.warn('Saved construction progress is invalid; ignoring the corrupted save.');
			return createEmptyConstructionSave();
		}
		return save;
	}

	private savePlotConstruction(plot: PlotState): boolean
	{
		const record: SavedPlotConstruction = {
			owned: plot.owned,
			cleared: plot.cleared,
			stage: plot.stage,
			cementBags: plot.cementBags,
			sandLoads: plot.sandLoads,
			concreteBlocks: plot.concreteBlocks,
			structuralParts: getStructuralPartsForStage(plot.stage)
		};
		this.constructionSave.plots[this.getConstructionSavePlotId(plot)] = record;
		try
		{
			window.localStorage.setItem(
				'oneworld-construction-v1',
				JSON.stringify(this.constructionSave)
			);
		}
		catch (error)
		{
			console.error('Unable to save construction progress to local storage.', error);
			this.notify('Construction progress could not be saved on this device.');
			return false;
		}
		return true;
	}

	private getConstructionSavePlotId(plot: PlotState): string
	{
		return plot.id + '::' + this.life.lifePath.id + '::' + this.world.district;
	}

	private loadHomeUpgrades(): SavedHomeUpgradeLevels
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem('oneworld-home-upgrades-v1');
		}
		catch (error)
		{
			console.error('Unable to read home upgrade progress from local storage.', error);
			return {};
		}
		if (serialized === null)
		{
			return {};
		}
		let parsed: unknown;
		try
		{
			parsed = JSON.parse(serialized);
		}
		catch (error)
		{
			console.error('Saved home upgrade progress is not valid JSON.', error);
			return {};
		}
		if (typeof parsed !== 'object' || parsed === null)
		{
			console.warn('Saved home upgrade progress has an invalid root value.');
			return {};
		}
		const levels: SavedHomeUpgradeLevels = {};
		Object.keys(parsed).forEach((id) =>
		{
			const level = (parsed as { [key: string]: unknown })[id];
			if (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 2)
			{
				levels[id] = level;
			}
		});
		return levels;
	}

	private loadHomeStorage(): SavedHomeStorage
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem('oneworld-home-storage-v1');
		}
		catch (error)
		{
			console.error('Unable to read stored furniture from local storage.', error);
			return {};
		}
		if (serialized === null)
		{
			return {};
		}
		let parsed: unknown;
		try
		{
			parsed = JSON.parse(serialized);
		}
		catch (error)
		{
			console.error('Saved furniture storage is not valid JSON.', error);
			return {};
		}
		if (typeof parsed !== 'object' || parsed === null)
		{
			console.warn('Saved furniture storage has an invalid root value.');
			return {};
		}
		const storage: SavedHomeStorage = {};
		Object.keys(parsed).forEach((id) =>
		{
			const items = (parsed as { [key: string]: unknown })[id];
			if (Array.isArray(items) && items.every((item) =>
				typeof item === 'string' &&
				this.furnitureDefinitions.some((definition) => definition.id === item)
			))
			{
				storage[id] = (items as string[]).slice();
			}
			else
			{
				console.warn('Ignoring invalid stored furniture for "' + id + '".');
			}
		});
		return storage;
	}

	private saveHomeUpgrades(): boolean
	{
		try
		{
			window.localStorage.setItem(
				'oneworld-home-upgrades-v1',
				JSON.stringify(this.homeUpgradeLevels)
			);
			return true;
		}
		catch (error)
		{
			console.error('Unable to save home upgrade progress.', error);
			this.notify('Home expansion could not be saved on this device.');
			return false;
		}
	}

	private saveHomeStorage(plot: PlotState): boolean
	{
		const key = this.getHomeLayoutId(plot);
		const previous = this.storedFurnitureByPlot[key];
		this.storedFurnitureByPlot[key] = plot.storedFurniture.slice();
		try
		{
			window.localStorage.setItem(
				'oneworld-home-storage-v1',
				JSON.stringify(this.storedFurnitureByPlot)
			);
			return true;
		}
		catch (error)
		{
			if (previous === undefined)
			{
				delete this.storedFurnitureByPlot[key];
			}
			else
			{
				this.storedFurnitureByPlot[key] = previous;
			}
			console.error('Unable to save stored furniture.', error);
			this.notify('Furniture storage could not be saved on this device.');
			return false;
		}
	}

	private upgradeHome(plot: PlotState): boolean
	{
		const currentLevel = plot.interiorLevel;
		if (plot.stage !== 4 || !plot.owned || currentLevel >= 2)
		{
			return false;
		}
		const cost = currentLevel === 0 ? 150000 : 850000;
		if (!this.life.spend(cost))
		{
			return false;
		}
		plot.interiorLevel++;
		const upgradeKey = this.getHomeLayoutId(plot);
		this.homeUpgradeLevels[upgradeKey] = plot.interiorLevel;
		if (!this.saveHomeUpgrades())
		{
			plot.interiorLevel = currentLevel;
			if (currentLevel === 0)
			{
				delete this.homeUpgradeLevels[upgradeKey];
			}
			else
			{
				this.homeUpgradeLevels[upgradeKey] = currentLevel;
			}
			this.life.earn(cost);
			return false;
		}
		this.rebuildHouse(plot);
		this.life.saveProgress();
		this.notify(plot.interiorLevel === 1 ?
			'Home expanded into separate living and bedroom spaces.' :
			'Luxury compound unlocked with a bathroom annex and outdoor pool.');
		return true;
	}

	private storeSelectedFurniture(): void
	{
		const plot = this.arrangePlot;
		const item = this.selectedFurnitureMesh;
		if (plot === undefined || item === undefined)
		{
			this.notify('Select a placed furniture item to store it.');
			return;
		}
		const id = item.userData.furnitureKey as string;
		const parent = item.parent;
		if (parent !== null)
		{
			parent.remove(item);
		}
		plot.furniture = plot.furniture.filter((placed) => placed !== item);
		plot.storedFurniture.push(id);
		if (!this.saveHomeStorage(plot))
		{
			plot.storedFurniture.pop();
			plot.furniture.push(item);
			if (parent !== null)
			{
				parent.add(item);
			}
			return;
		}
		if (!this.saveHomeLayout(plot))
		{
			plot.storedFurniture.pop();
			plot.furniture.push(item);
			if (parent !== null)
			{
				parent.add(item);
			}
			this.saveHomeStorage(plot);
			if (plot.id === 'starter_apartment')
			{
				this.life.homeFurniture = plot.furniture.map((furniture) =>
					furniture.userData.furnitureKey as string
				);
				this.life.saveProgress();
			}
			return;
		}
		item.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh && mesh.userData.sharedAsset !== true)
			{
				mesh.geometry.dispose();
			}
		});
		this.world.graphicsTierManager.unregisterTierMaterials(item);
		this.selectedFurniture = '';
		this.selectedFurnitureMesh = undefined;
		this.selectedFurnitureFromStorage = false;
		this.renderArrangePanel();
		this.notify(this.getFurnitureLabel(id) + ' moved to +Stored.');
	}

	private getFurnitureSlot(index: number): number[]
	{
		const slots = [
			[-2.8, 1.25], [-2.7, -0.2], [2.8, 1.25], [0.2, 0.7],
			[1.6, -1.6], [-0.3, -1.9], [0, 1.9], [2.4, -0.1],
			[-1.2, -1.4], [1.1, 1.7]
		];
		return slots[index % slots.length];
	}

	private addBoxCollider(plot: PlotState, localPosition: THREE.Vector3, halfExtents: THREE.Vector3): void
	{
		const body = new CANNON.Body({ mass: 0 });
		body.addShape(new CANNON.Box(new CANNON.Vec3(
			halfExtents.x,
			halfExtents.y,
			halfExtents.z
		)));
		body.position.set(
			plot.position.x + localPosition.x,
			localPosition.y,
			plot.position.z + localPosition.z
		);
		this.world.physicsWorld.addBody(body);
		plot.colliders.push(body);
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}

		if (event.code === 'KeyB' || event.code === 'KeyH')
		{
			const receiver = this.world.inputManager.inputReceiver;
			if (receiver instanceof Character)
			{
				const occupied = this.plots.filter((plot) => plot.inside &&
					receiver.getWorldPosition(new THREE.Vector3()).distanceTo(plot.position) <= 6
				)[0];
				if (occupied !== undefined)
				{
					this.toggleArrangeMode(occupied);
					event.preventDefault();
				}
			}
			return;
		}

		if (this.arrangeMode)
		{
			this.handleArrangeKey(event);
			return;
		}

		if (event.code !== 'KeyE')
		{
			return;
		}

		const receiver = this.world.inputManager.inputReceiver;
		if (receiver === this.bulldozer)
		{
			const nearby = this.findNearestPlotFrom(
				this.bulldozer.getWorldPosition(new THREE.Vector3()),
				12
			);
			if (nearby !== undefined && !nearby.plot.cleared)
			{
				nearby.plot.cleared = true;
				this.savePlotConstruction(nearby.plot);
				this.life.earn(2500);
				this.notify('Site cleared with the Caterpillar. Payout: ₦2,500.');
				this.updatePlotSign(nearby.plot);
				this.world.lagosStoryController.onGameplayEvent('site_cleared');
				event.preventDefault();
			}
			return;
		}

		if (!(receiver instanceof Character))
		{
			return;
		}
		const playerPosition = receiver.getWorldPosition(new THREE.Vector3());
		const airportDistance = this.airportMarker === undefined ? Number.POSITIVE_INFINITY :
			playerPosition.distanceTo(this.airportMarker.getWorldPosition(new THREE.Vector3()));
		const busTerminalDistance = this.interstateMarker === undefined ?
			Number.POSITIVE_INFINITY :
			playerPosition.distanceTo(this.interstateMarker.getWorldPosition(new THREE.Vector3()));
		if (Math.min(airportDistance, busTerminalDistance) <= 5)
		{
			event.preventDefault();
			this.onAirportAction();
			return;
		}
		const occupiedPlot = this.plots.filter((plot) => plot.inside).filter((plot) =>
			receiver.getWorldPosition(new THREE.Vector3()).distanceTo(plot.position) <= 6
		)[0];
		if (occupiedPlot !== undefined)
		{
			const homeAction = this.findNearestHomeAction(receiver);
			if (homeAction !== undefined)
			{
				if (homeAction.action === 'leave')
				{
					this.toggleHouseEntry(occupiedPlot, receiver);
					event.preventDefault();
					return;
				}
				this.performHomeAction(occupiedPlot, homeAction.action, receiver);
				event.preventDefault();
				return;
			}
			return;
		}
		const nearby = this.findNearestPlot(3);
		if (nearby === undefined)
		{
			return;
		}
		const plot = nearby.plot;
		if (plot.stage === 4 && plot.owned)
		{
			this.toggleHouseEntry(plot, receiver);
		}
		else if (!plot.owned)
		{
			if (this.buyPlot(plot.id))
			{
				this.notify('Land purchased. Order materials in your phone and press E to build.');
			}
			else
			{
				this.notify(
					plot.cleared ?
						'Buy a construction permit and check the land price in your phone.' :
						'Land for sale. Clear the site with the Caterpillar before buying.'
				);
			}
		}
		else if (this.buildNextStage(plot.id))
		{
			this.notify('House stage complete: ' + stageNames[plot.stage] + '.');
		}
		else
		{
			this.notify('Order the required cement, sand and blocks in your phone first.');
		}
		event.preventDefault();
	}

	private toggleHouseEntry(plot: PlotState, character: Character): void
	{
		if (!plot.inside)
		{
			character.setPosition(plot.position.x, 1, plot.position.z);
			plot.inside = true;
			this.notify('Welcome home. [B] decorate · use the door to Step Outside.');
		}
		else
		{
			if (this.arrangeMode)
			{
				this.toggleArrangeMode(plot);
			}
			character.setPosition(plot.position.x, 1, plot.position.z + 7);
			plot.inside = false;
		}
	}

	private findNearestHomeAction(character: Character): { action: string; prompt: string }
	{
		const playerPosition = character.getWorldPosition(new THREE.Vector3());
		let nearest: { action: string; prompt: string };
		let nearestDistance = 2.8;
		this.plots.filter((plot) => plot.inside).forEach((plot) =>
		{
			const house = plot.root.getObjectByName('Construction_House');
			if (house === undefined)
			{
				return;
			}
			const door = house.getObjectByName('House_Entry');
			if (door !== undefined)
			{
				const distance = door.getWorldPosition(new THREE.Vector3()).distanceTo(playerPosition);
				if (distance < nearestDistance)
				{
					nearest = { action: 'leave', prompt: '[E] Step Outside' };
					nearestDistance = distance;
				}
			}
			house.children.forEach((child) =>
			{
				if (typeof child.userData.homeAction !== 'string')
				{
					return;
				}
				const distance = child.getWorldPosition(new THREE.Vector3()).distanceTo(playerPosition);
				if (distance < nearestDistance)
				{
					nearest = {
						action: child.userData.homeAction,
						prompt: child.userData.homeAction === 'generator' ?
							this.getGeneratorPrompt(plot) :
							child.userData.prompt
					};
					nearestDistance = distance;
				}
			});
		});
		return nearest;
	}

	private performHomeAction(plot: PlotState, action: string, character: Character): void
	{
		if (action === 'naijadesk')
		{
			this.onNaijaDeskAction();
			return;
		}
		if (action === 'bed')
		{
			this.life.sleep();
			this.notify('You slept until the morning · Energy restored.');
		}
		else if (action === 'wardrobe')
		{
			const outfit = this.life.changeOutfit();
			this.applyOutfit(character, outfit);
			this.notify('Outfit changed: ' + outfit + '.');
		}
		else if (action === 'cooker')
		{
			this.notify(this.life.eatMeal() ?
				'Meal cooked · Hunger restored.' :
				'You need ₦250 to cook a meal.');
		}
		else if (action === 'sofa')
		{
			this.life.boostFun(15);
			this.notify('You watched TV for a while · Fun +15.');
		}
		else if (action === 'fan')
		{
			this.life.energy = Math.min(100, this.life.energy + 10);
			this.notify('You rested by the fan · Energy +10.');
		}
		else if (action === 'bathroom')
		{
			this.life.energy = Math.min(100, this.life.energy + 12);
			this.life.freshenUp();
			this.notify('You freshened up at home · Energy +12, Hygiene restored.');
		}
		else if (action === 'safehouse_meal')
		{
			const table = this.getSafehouseMealTable();
			if (table === undefined || this.safehouseMealSmartObject === undefined)
			{
				throw new Error('The safehouse meal Smart Object is not available.');
			}
			const tablePosition = table.getWorldPosition(new THREE.Vector3());
			const playerPosition = character.getWorldPosition(new THREE.Vector3());
			const distance = playerPosition.distanceTo(tablePosition);
			const offers = this.safehouseMealSmartObject.getOffers(
				'player',
				distance,
				this.elapsedSeconds
			);
			if (offers.length === 0)
			{
				this.notify('Move closer to the table to eat and drink.');
				return;
			}
			if (!this.world.lagosStoryController.playSafehouseMealCutscene(character, table))
			{
				this.notify('Finish the current activity before eating at home.');
				return;
			}
			const result = this.safehouseMealSmartObject.interact(
				'player',
				offers[0].id,
				distance,
				this.elapsedSeconds,
				this.needsSystem
			);
			if (result.ok === false)
			{
				this.notify('The safehouse meal interaction could not be completed: ' +
					result.reason.replace(/_/g, ' ') + '.');
				return;
			}
			this.world.lagosGameplayManager.refreshIdentity();
		}
		else if (action === 'pool-table')
		{
			this.life.boostFun(12);
			this.notify('You played a round at home · Fun +12.');
		}
		else if (action === 'generator')
		{
			this.toggleGenerator(plot);
		}
		this.world.lagosGameplayManager.refreshIdentity();
	}

	private toggleGenerator(plot: PlotState): void
	{
		if (this.generatorOn)
		{
			if (this.generatorPlotId !== plot.id)
			{
				this.notify('Turn off the generator at its current home first.');
				return;
			}
			this.setGeneratorRunning(false, plot);
			this.life.saveProgress();
			this.notify('Backup generator off.');
			return;
		}

		if (this.life.generatorFuelSeconds <= 0)
		{
			if (!this.life.spend(ConstructionManager.generatorFuelCanCostNgn))
			{
				this.notify('Generator is empty. A 3-minute fuel refill costs ₦500.');
				return;
			}
			this.life.generatorFuelSeconds = ConstructionManager.generatorFuelCanSeconds;
		}

		this.setGeneratorRunning(true, plot);
		this.life.saveProgress();
		this.notify(
			'Backup generator on · ' +
			Math.ceil(this.life.generatorFuelSeconds) + ' seconds of fuel.'
		);
	}

	private updateGeneratorFuel(timeStep: number): void
	{
		if (!this.generatorOn || timeStep <= 0)
		{
			return;
		}

		this.life.generatorFuelSeconds = Math.max(
			0,
			this.life.generatorFuelSeconds - timeStep
		);
		this.generatorFuelSaveElapsed += timeStep;
		if (this.generatorFuelSaveElapsed >= 10)
		{
			this.generatorFuelSaveElapsed %= 10;
			this.life.saveProgress();
		}

		if (this.life.generatorFuelSeconds === 0)
		{
			this.setGeneratorRunning(false);
			this.life.saveProgress();
			this.notify('Generator stopped: fuel finished. Refill for ₦500.');
		}
	}

	private setGeneratorRunning(running: boolean, plot?: PlotState): void
	{
		const activePlot = plot !== undefined ?
			plot :
			this.generatorPlotId === undefined ?
				undefined :
				this.getPlot(this.generatorPlotId);
		this.generatorOn = running;
		if (activePlot !== undefined)
		{
			const house = activePlot.root.getObjectByName('Construction_House');
			const light = house === undefined ?
				undefined :
				house.getObjectByName('House_Generator_Light');
			if (light !== undefined)
			{
				light.visible = running;
			}
			const gridLight = house === undefined ?
				undefined :
				house.getObjectByName('House_Grid_Window_Light');
			if (gridLight !== undefined)
			{
				gridLight.visible = this.isGridPowerAvailable() || running;
			}
		}
		this.generatorPlotId = running && activePlot !== undefined ? activePlot.id : undefined;
	}

	private updateGridPowerState(): void
	{
		const available = this.isGridPowerAvailable();
		if (this.lastGridPowerAvailable === available)
		{
			return;
		}
		const previous = this.lastGridPowerAvailable;
		this.lastGridPowerAvailable = available;
		this.plots.forEach((plot) =>
		{
			const house = plot.root.getObjectByName('Construction_House');
			const light = house === undefined ?
				undefined :
				house.getObjectByName('House_Grid_Window_Light');
			if (light !== undefined)
			{
				light.visible = available ||
					(this.generatorOn && this.generatorPlotId === plot.id);
			}
		});
		if (previous === undefined)
		{
			return;
		}
		this.notify(available ?
			'Up NEPA! Grid power is back; the home lights are on.' :
			'NEPA took light. Use the home generator during the outage.');
	}

	private isGridPowerAvailable(): boolean
	{
		return this.elapsedSeconds % ConstructionManager.gridPowerCycleSeconds <
			ConstructionManager.gridPowerCycleSeconds -
			ConstructionManager.gridPowerOutageSeconds;
	}

	private getGeneratorPrompt(plot: PlotState): string
	{
		const fuelSeconds = Math.ceil(this.life.generatorFuelSeconds / 10) * 10;
		const runningHere = this.generatorOn && this.generatorPlotId === plot.id;
		const runningElsewhere = this.generatorOn && !runningHere;
		const action = runningHere ?
			'[E] Switch generator off · ' + fuelSeconds + 's fuel' :
			runningElsewhere ?
				'Generator running at another home · ' + fuelSeconds + 's fuel' :
			fuelSeconds > 0 ?
				'[E] Start generator · ' + fuelSeconds + 's fuel' :
				'[E] Buy 3-minute fuel ₦500 & start';
		const gridStatus = this.isGridPowerAvailable() ? 'grid on' : 'NEPA outage';
		const stress = Math.round(this.needsSystem.getSnapshot().nepaStress / 10) * 10;
		return action + ' · ' + gridStatus + ' · NEPA stress ' + stress + '%';
	}

	private applyOutfit(character: Character, outfit: string): void
	{
		const palettes: { [key: string]: { shirt: number; trousers: number } } = {
			'Mainland Casual': { shirt: 0x276c92, trousers: 0x343338 },
			'Office Smart': { shirt: 0x394550, trousers: 0x222c36 },
			'Danfo Conductor': { shirt: 0xe0b91a, trousers: 0x222222 },
			Streetwear: { shirt: 0x6b426d, trousers: 0x303a49 }
		};
		const colors = palettes[outfit];
		character.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (!mesh.isMesh)
			{
				return;
			}
			const name = mesh.name;
			const color = name.indexOf('Torso') !== -1 ||
				name.indexOf('Shoulder') !== -1 ||
				name.indexOf('UpperArm') !== -1 ? colors.shirt :
				name.indexOf('Thigh') !== -1 ||
				name.indexOf('Pelvis') !== -1 ? colors.trousers : undefined;
			if (color === undefined)
			{
				return;
			}
			const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			materials.forEach((material) =>
			{
				if (material instanceof THREE.MeshStandardMaterial ||
					material instanceof THREE.MeshBasicMaterial)
				{
					material.color.setHex(color);
				}
			});
		});
	}

	private toggleArrangeMode(plot: PlotState): void
	{
		this.arrangeMode = !this.arrangeMode || this.arrangePlot !== plot;
		this.arrangePlot = this.arrangeMode ? plot : undefined;
		this.selectedFurniture = '';
		this.selectedFurnitureMesh = undefined;
		this.selectedFurnitureFromStorage = false;
		if (this.arrangePanel === undefined)
		{
			this.createArrangePanel();
		}
		this.arrangePanel.style.display = this.arrangeMode ? 'block' : 'none';
		if (this.arrangeMode)
		{
			this.renderArrangePanel();
			this.notify('Home Decorate Mode · choose furniture, then press E to place.');
		}
	}

	private createArrangePanel(): void
	{
		this.arrangePanel = document.createElement('div');
		this.arrangePanel.style.cssText =
			'position:fixed;right:16px;top:50%;transform:translateY(-50%);z-index:14001;' +
			'width:min(330px,calc(100vw - 32px));max-height:76vh;overflow-y:auto;' +
			'box-sizing:border-box;padding:13px;color:#f5f0e8;background:rgba(10,14,18,.96);' +
			'border:1px solid #d5aa18;border-radius:10px;font:12px/1.45 Arial,sans-serif;' +
			'box-shadow:0 12px 40px rgba(0,0,0,.55);pointer-events:auto';
		this.arrangeStatus = document.createElement('div');
		this.arrangeStatus.style.cssText = 'margin:8px 0;color:#e8d28d';
		this.arrangeCatalog = document.createElement('div');
		this.arrangeCatalog.style.cssText =
			'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:6px 0 10px';
		this.arrangePlaced = document.createElement('div');
		this.arrangePlaced.style.cssText = 'display:grid;gap:4px;margin:6px 0';
		document.body.appendChild(this.arrangePanel);
	}

	private renderArrangePanel(): void
	{
		while (this.arrangePanel.firstChild !== null)
		{
			this.arrangePanel.removeChild(this.arrangePanel.firstChild);
		}
		const heading = document.createElement('strong');
		heading.textContent = 'HOME DECORATE MODE  ·  B to close';
		this.arrangePanel.appendChild(heading);
		const controls = document.createElement('div');
		controls.style.cssText = 'margin-top:5px;color:#d4d0c8';
		controls.textContent = 'Arrows move · Page Up/Down raises · R rotates · E saves';
		this.arrangePanel.appendChild(controls);
		this.arrangePanel.appendChild(this.arrangeStatus);
		this.arrangeStatus.textContent = this.selectedFurniture.length === 0 ?
			'Select an item to buy and place.' :
			'Selected: ' + this.getFurnitureLabel(this.selectedFurniture) +
				(this.selectedFurnitureMesh === undefined ? '' : ' · ready to place/save');
		const nextUpgradeCost = this.arrangePlot.interiorLevel === 0 ? 150000 : 850000;
		const upgradeLabel = this.arrangePlot.interiorLevel === 0 ?
			'Expand to multi-room apartment · ₦150,000' :
			this.arrangePlot.interiorLevel === 1 ?
				'Upgrade to luxury compound · ₦850,000' :
				'Luxury compound complete';
		const upgradeButton = this.makeArrangeButton(upgradeLabel, () =>
		{
			if (this.upgradeHome(this.arrangePlot))
			{
				this.selectedFurniture = '';
				this.selectedFurnitureMesh = undefined;
				this.renderArrangePanel();
			}
			else
			{
				this.notify('Home expansion unavailable. Check your balance or current home tier.');
			}
		});
		upgradeButton.disabled = this.arrangePlot.interiorLevel >= 2 ||
			this.life.walletNgn < nextUpgradeCost;
		this.arrangePanel.appendChild(upgradeButton);

		this.arrangeCatalog.style.cssText =
			'display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:6px 0 10px';
		while (this.arrangeCatalog.firstChild !== null)
		{
			this.arrangeCatalog.removeChild(this.arrangeCatalog.firstChild);
		}
		this.furnitureDefinitions.forEach((definition) =>
		{
			const button = this.makeArrangeButton(
				definition.label + ' · ₦' + definition.cost.toLocaleString(),
				() =>
				{
					this.selectedFurniture = definition.id;
					this.selectedFurnitureMesh = undefined;
					this.selectedFurnitureFromStorage = false;
					this.furnitureRotation = 0;
					this.renderArrangePanel();
				}
			);
			this.arrangeCatalog.appendChild(button);
		});
		this.arrangePanel.appendChild(this.arrangeCatalog);
		const placedTitle = document.createElement('strong');
		placedTitle.textContent = 'Move placed furniture';
		this.arrangePanel.appendChild(placedTitle);
		while (this.arrangePlaced.firstChild !== null)
		{
			this.arrangePlaced.removeChild(this.arrangePlaced.firstChild);
		}
		this.arrangePlot.furniture.forEach((item, index) =>
		{
			const key = item.userData.furnitureKey as string;
			this.arrangePlaced.appendChild(this.makeArrangeButton(
				'Move ' + this.getFurnitureLabel(key) + ' ' + (index + 1),
				() =>
				{
					this.selectedFurniture = key;
					this.selectedFurnitureMesh = item as THREE.Group;
					this.selectedFurnitureFromStorage = false;
					this.furnitureRotation = item.rotation.y;
					this.renderArrangePanel();
				}
			));
		});
		this.arrangePanel.appendChild(this.arrangePlaced);
		const storageTitle = document.createElement('strong');
		storageTitle.textContent = 'Furniture Storage  ·  +' + this.arrangePlot.storedFurniture.length +
			' Stored';
		this.arrangePanel.appendChild(storageTitle);
		this.arrangePlot.storedFurniture.forEach((id, index) =>
		{
			this.arrangePanel.appendChild(this.makeArrangeButton(
				'Place stored: ' + this.getFurnitureLabel(id) + ' ' + (index + 1),
				() =>
				{
					this.selectedFurniture = id;
					this.selectedFurnitureMesh = undefined;
					this.selectedFurnitureFromStorage = true;
					this.furnitureRotation = 0;
					this.renderArrangePanel();
				}
			));
		});
		this.arrangePanel.appendChild(this.makeArrangeButton('Store selected furniture', () =>
			this.storeSelectedFurniture()
		));
		this.arrangePanel.appendChild(this.makeArrangeButton('Close [B]', () =>
		{
			this.toggleArrangeMode(this.arrangePlot);
		}));
	}

	private makeArrangeButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText =
			'padding:6px;color:#f5f0e8;background:#252a2e;border:1px solid #687077;' +
			'border-radius:4px;font:11px Arial,sans-serif;cursor:pointer';
		button.addEventListener('click', action);
		return button;
	}

	private handleArrangeKey(event: KeyboardEvent): void
	{
		if (event.code === 'ArrowUp' || event.code === 'ArrowDown' ||
			event.code === 'ArrowLeft' || event.code === 'ArrowRight')
		{
			const dx = event.code === 'ArrowLeft' ? -0.25 :
				event.code === 'ArrowRight' ? 0.25 : 0;
			const dz = event.code === 'ArrowUp' ? -0.25 :
				event.code === 'ArrowDown' ? 0.25 : 0;
			this.moveSelectedFurniture(dx, dz);
			event.preventDefault();
		}
		else if (event.code === 'KeyR')
		{
			this.furnitureRotation += Math.PI / 2;
			if (this.selectedFurnitureMesh !== undefined)
			{
				this.selectedFurnitureMesh.rotation.y = this.furnitureRotation;
			}
			event.preventDefault();
		}
		else if (event.code === 'PageUp' || event.code === 'PageDown')
		{
			if (this.selectedFurnitureMesh !== undefined)
			{
				const direction = event.code === 'PageUp' ? 0.25 : -0.25;
				this.selectedFurnitureMesh.position.y = THREE.MathUtils.clamp(
					this.selectedFurnitureMesh.position.y + direction,
					0,
					2.5
				);
			}
			event.preventDefault();
		}
		else if (event.code === 'KeyE')
		{
			this.placeOrSaveFurniture();
			event.preventDefault();
		}
		else if (event.code === 'KeyB' || event.code === 'KeyH')
		{
			this.toggleArrangeMode(this.arrangePlot);
			event.preventDefault();
			return;
		}
		else
		{
			return;
		}
		this.renderArrangePanel();
	}

	private moveSelectedFurniture(dx: number, dz: number): void
	{
		if (this.selectedFurnitureMesh === undefined)
		{
			return;
		}
		this.selectedFurnitureMesh.position.x = THREE.MathUtils.clamp(
			this.selectedFurnitureMesh.position.x + dx,
			-3.5,
			3.5
		);
		this.selectedFurnitureMesh.position.z = THREE.MathUtils.clamp(
			this.selectedFurnitureMesh.position.z + dz,
			-2.5,
			2.5
		);
	}

	private placeOrSaveFurniture(): void
	{
		if (this.arrangePlot === undefined || this.selectedFurniture.length === 0)
		{
			return;
		}
		if (this.selectedFurnitureMesh !== undefined)
		{
			if (!this.saveHomeLayout(this.arrangePlot))
			{
				return;
			}
			this.notify('Furniture placement saved.');
			this.selectedFurnitureMesh = undefined;
			this.selectedFurniture = '';
			this.selectedFurnitureFromStorage = false;
			this.renderArrangePanel();
			return;
		}
		const definition = this.furnitureDefinitions.filter((entry) =>
			entry.id === this.selectedFurniture
		)[0];
		const fromStorage = this.selectedFurnitureFromStorage;
		if (definition === undefined)
		{
			this.notify('That furniture item is no longer available.');
			return;
		}
		const house = this.arrangePlot.root.getObjectByName('Construction_House');
		if (house === undefined)
		{
			throw new Error('Cannot place furniture because the finished home is missing.');
		}
		if (fromStorage)
		{
			const storedIndex = this.arrangePlot.storedFurniture.indexOf(definition.id);
			if (storedIndex === -1)
			{
				this.notify('That item is no longer in storage.');
				return;
			}
			this.arrangePlot.storedFurniture.splice(storedIndex, 1);
			if (!this.saveHomeStorage(this.arrangePlot))
			{
				this.arrangePlot.storedFurniture.push(definition.id);
				return;
			}
		}
		else if (!this.life.spend(definition.cost))
		{
			this.notify('Not enough Naira for that furniture item.');
			return;
		}
		const group = this.createFurnitureItem(definition);
		const slot = this.getFurnitureSlot(this.arrangePlot.furniture.length);
		group.position.set(slot[0], 0.3, slot[1]);
		group.rotation.y = this.furnitureRotation;
		this.setFurnitureAction(group);
		house.add(group);
		this.arrangePlot.furniture.push(group);
		this.selectedFurnitureFromStorage = false;
		this.selectedFurnitureMesh = group;
		if (!this.saveHomeLayout(this.arrangePlot))
		{
			house.remove(group);
			this.arrangePlot.furniture.pop();
			group.traverse((object) =>
			{
				const mesh = object as THREE.Mesh;
				if (mesh.isMesh)
				{
					mesh.geometry.dispose();
				}
			});
			this.world.graphicsTierManager.unregisterTierMaterials(group);
			if (fromStorage)
			{
				this.arrangePlot.storedFurniture.push(definition.id);
				this.saveHomeStorage(this.arrangePlot);
				this.selectedFurnitureFromStorage = true;
			}
			else
			{
				this.life.earn(definition.cost);
			}
			this.selectedFurnitureMesh = undefined;
			if (this.arrangePlot.id === 'starter_apartment')
			{
				this.life.homeFurniture = this.arrangePlot.furniture.map((item) =>
					item.userData.furnitureKey as string
				);
				this.life.saveProgress();
			}
			this.renderArrangePanel();
			return;
		}
		this.notify(definition.label +
			(fromStorage ? ' retrieved from storage' : ' purchased') +
			' · use arrows and R, then E to save.');
		this.world.lagosGameplayManager.refreshIdentity();
	}

	private createFurnitureItem(definition: FurnitureDefinition): THREE.Group
	{
		const group = new THREE.Group();
		group.name = 'PlacedFurniture_' + definition.id;
		group.userData.furnitureKey = definition.id;
		const addBox = (
			name: string,
			width: number,
			height: number,
			depth: number,
			x: number,
			y: number,
			z: number,
			materialKey: string = definition.material
		): void =>
		{
			const mesh = new THREE.Mesh(
				new THREE.BoxGeometry(width, height, depth),
				this.buildingMaterials[materialKey]
			);
			mesh.name = name;
			mesh.position.set(x, y, z);
			mesh.castShadow = false;
			mesh.receiveShadow = false;
			group.add(mesh);
			this.world.graphicsTierManager.registerTierMaterial(
				mesh,
				this.devBuildingMaterials[materialKey],
				this.buildingMaterials[materialKey]
			);
		};
		switch (definition.id)
		{
			case 'bed':
				addBox('Bed_Frame', 1.8, 0.24, 0.9, 0, 0.18, 0, 'bed');
				addBox('Bed_Mattress', 1.75, 0.2, 0.86, 0, 0.39, 0, 'paint');
				break;
			case 'wardrobe':
				addBox('Wardrobe_Body', 0.85, 1.8, 0.52, 0, 0.9, 0);
				addBox('Wardrobe_Door', 0.38, 1.65, 0.04, -0.2, 0.9, 0.29);
				addBox('Wardrobe_Door', 0.38, 1.65, 0.04, 0.2, 0.9, 0.29);
				break;
			case 'nightstand':
				addBox('Nightstand_Body', 0.52, 0.56, 0.48, 0, 0.28, 0);
				addBox('Nightstand_Top', 0.62, 0.08, 0.58, 0, 0.6, 0);
				break;
			case 'cooker':
				addBox('Cooker_Oven', 0.72, 0.55, 0.62, 0, 0.3, 0);
				addBox('Cooker_Top', 0.78, 0.08, 0.68, 0, 0.62, 0);
				[-0.2, 0.2].forEach((x) =>
				{
					[-0.17, 0.17].forEach((z) =>
					{
						const burner = new THREE.Mesh(
							new THREE.CylinderGeometry(0.08, 0.08, 0.035, 8),
							this.buildingMaterials.trim
						);
						burner.position.set(x, 0.68, z);
						group.add(burner);
					});
				});
				break;
			case 'fridge':
				addBox('Fridge_Body', 0.68, 1.5, 0.62, 0, 0.75, 0, 'appliance');
				addBox('Fridge_Handle', 0.035, 0.42, 0.04, 0.23, 0.92, 0.34, 'trim');
				break;
			case 'dining':
				addBox('Dining_Top', 1.25, 0.12, 0.82, 0, 0.78, 0);
				[-0.5, 0.5].forEach((x) =>
				{
					[-0.3, 0.3].forEach((z) =>
						addBox('Dining_Leg', 0.08, 0.72, 0.08, x, 0.36, z)
					);
				});
				break;
			case 'sink':
				addBox('Sink_Cabinet', 0.72, 0.7, 0.55, 0, 0.35, 0, 'wood');
				addBox('Sink_Basin', 0.72, 0.12, 0.58, 0, 0.74, 0, 'metal');
				break;
			case 'sofa':
				addBox('Sofa_Seat', 1.55, 0.36, 0.68, 0, 0.35, 0, 'fabric');
				addBox('Sofa_Back', 1.55, 0.72, 0.18, 0, 0.72, -0.25, 'fabric');
				addBox('Sofa_Arm', 0.18, 0.58, 0.7, -0.68, 0.55, 0, 'fabric');
				addBox('Sofa_Arm', 0.18, 0.58, 0.7, 0.68, 0.55, 0, 'fabric');
				break;
			case 'tv':
				addBox('Television_Screen', 1.1, 0.68, 0.08, 0, 0.9, 0, 'trim');
				addBox('Television_Stand', 1.25, 0.5, 0.42, 0, 0.25, 0, 'wood');
				break;
			case 'fan':
				addBox('Fan_Base', 0.42, 0.08, 0.42, 0, 0.04, 0);
				addBox('Fan_Stem', 0.07, 1.0, 0.07, 0, 0.55, 0);
				addBox('Fan_Blade', 0.12, 0.62, 0.05, 0, 1.2, 0);
				addBox('Fan_Blade', 0.62, 0.12, 0.05, 0, 1.2, 0);
				break;
			case 'generator':
				addBox('Generator_Body', 0.78, 0.62, 0.55, 0, 0.31, 0, 'generator');
				addBox('Generator_Frame', 0.92, 0.06, 0.68, 0, 0.66, 0, 'metal');
				break;
			case 'desk':
				addBox('Work_Desk_Top', 1.35, 0.12, 0.72, 0, 0.86, 0, 'wood');
				addBox('Work_Desk_Leg', 0.08, 0.82, 0.08, -0.55, 0.41, -0.22, 'metal');
				addBox('Work_Desk_Leg', 0.08, 0.82, 0.08, 0.55, 0.41, -0.22, 'metal');
				addBox('Work_Desk_Leg', 0.08, 0.82, 0.08, -0.55, 0.41, 0.22, 'metal');
				addBox('Work_Desk_Leg', 0.08, 0.82, 0.08, 0.55, 0.41, 0.22, 'metal');
				break;
			case 'laptop':
				addBox('Laptop_Base', 0.62, 0.04, 0.42, 0, 0.08, 0, 'metal');
				addBox('Laptop_Screen', 0.62, 0.42, 0.035, 0, 0.3, -0.19, 'trim');
				addBox('Laptop_Display', 0.52, 0.32, 0.012, 0, 0.3, -0.167, 'glass');
				break;
			case 'desktop':
				addBox('Desktop_Monitor', 0.82, 0.58, 0.12, 0, 0.8, 0, 'trim');
				addBox('Desktop_Display', 0.7, 0.44, 0.02, 0, 0.81, 0.07, 'glass');
				addBox('Desktop_Tower', 0.3, 0.62, 0.38, 0.62, 0.35, -0.02, 'metal');
				addBox('Desktop_Keyboard', 0.62, 0.035, 0.2, 0, 0.12, 0.32, 'trim');
				break;
			case 'bathroom_set':
				addBox('Bathroom_Vanity', 0.75, 0.68, 0.5, 0, 0.34, 0, 'wood');
				addBox('Bathroom_Basin', 0.76, 0.12, 0.54, 0, 0.72, 0, 'appliance');
				addBox('Bathroom_Mirror', 0.72, 0.78, 0.06, 0, 1.28, -0.22, 'glass');
				break;
			case 'pool_table':
				addBox('Pool_Table_Frame', 2.2, 0.2, 1.25, 0, 0.78, 0, 'wood');
				addBox('Pool_Table_Felt', 2.02, 0.08, 1.08, 0, 0.91, 0, 'fabric');
				[-0.9, 0.9].forEach((x) =>
				{
					[-0.45, 0.45].forEach((z) =>
						addBox('Pool_Table_Leg', 0.1, 0.74, 0.1, x, 0.37, z, 'wood')
					);
				});
				break;
		}
		this.setFurnitureAction(group);
		return group;
	}

	private setFurnitureAction(item: THREE.Group): void
	{
		const id = item.userData.furnitureKey as string;
		const actions: { [key: string]: { action: string; prompt: string } } = {
			bed: { action: 'bed', prompt: '[E] Sleep · restore Energy' },
			wardrobe: { action: 'wardrobe', prompt: '[E] Change outfit' },
			cooker: { action: 'cooker', prompt: '[E] Cook a meal' },
			sofa: { action: 'sofa', prompt: '[E] Rest · Fun +15' },
			tv: { action: 'sofa', prompt: '[E] Watch TV · Fun +15' },
			fan: { action: 'fan', prompt: '[E] Rest by the fan · Energy +10' },
			bathroom_set: { action: 'bathroom', prompt: '[E] Freshen up · Energy +12' },
			pool_table: { action: 'pool-table', prompt: '[E] Play pool · Fun +12' },
			generator: { action: 'generator', prompt: '[E] Toggle NEPA generator' },
			laptop: { action: 'naijadesk', prompt: '[E] Use NaijaDesk · remote work / bank' },
			desktop: { action: 'naijadesk', prompt: '[E] Use NaijaDesk · remote work / bank' }
		};
		const action = actions[id];
		if (action !== undefined)
		{
			item.userData.homeAction = action.action;
			item.userData.prompt = action.prompt;
		}
	}

	private getFurnitureLabel(id: string): string
	{
		const definition = this.furnitureDefinitions.filter((entry) => entry.id === id)[0];
		return definition === undefined ? id : definition.label;
	}

	private findNearestPlot(maxDistance: number = 3): { plot: PlotState; distance: number }
	{
		const player = this.getPlayer();
		if (player === undefined)
		{
			return undefined;
		}
		const position = player.getWorldPosition(new THREE.Vector3());
		return this.findNearestPlotFrom(position, maxDistance);
	}

	private findNearestPlotFrom(
		position: THREE.Vector3,
		maxDistance: number
	): { plot: PlotState; distance: number }
	{
		let nearest: { plot: PlotState; distance: number };
		this.plots.forEach((plot) =>
		{
			const marker = plot.root.getObjectByName('PlotInteraction_' + plot.id);
			if (marker === undefined)
			{
				return;
			}
			const distance = marker.getWorldPosition(new THREE.Vector3()).distanceTo(position);
			if (distance <= maxDistance && (nearest === undefined || distance < nearest.distance))
			{
				nearest = { plot, distance };
			}
		});
		return nearest;
	}

	private getPlayer(): Character
	{
		const receiver = this.world.inputManager.inputReceiver;
		if (receiver instanceof Character)
		{
			return receiver;
		}
		return this.world.characters.filter((character) => character.name === 'Dare')[0];
	}

	private getPlotPrompt(plot: PlotState): string
	{
		if (plot.stage === 4 && plot.owned)
		{
			return 'Press E to enter ' + plot.name + ' · P phone for rent';
		}
		if (!plot.owned)
		{
			return 'Press E to inspect ' + plot.name + ' · Bulldozer clears site';
		}
		return 'Press E to build next stage at ' + plot.name + ' · P phone for supplies';
	}

	private getPlot(plotId: string): PlotState
	{
		return this.plots.filter((plot) => plot.id === plotId)[0];
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}
}
