import * as THREE from 'three';
import * as CANNON from 'cannon';
import Swal from 'sweetalert2';
import * as $ from 'jquery';

import { CameraOperator } from '../core/CameraOperator';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { FXAAShader  } from 'three/examples/jsm/shaders/FXAAShader';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader';

import { Detector } from '../../lib/utils/Detector';
import { Stats } from '../../lib/utils/Stats';
import * as GUI from '../../lib/utils/dat.gui';
import { CannonDebugRenderer } from '../../lib/cannon/CannonDebugRenderer';
import * as _ from 'lodash';

import { InputManager } from '../core/InputManager';
import * as Utils from '../core/FunctionLibrary';
import { LoadingManager } from '../core/LoadingManager';
import { InfoStack } from '../core/InfoStack';
import { UIManager } from '../core/UIManager';
import { IWorldEntity } from '../interfaces/IWorldEntity';
import { IUpdatable } from '../interfaces/IUpdatable';
import { Character } from '../characters/Character';
import { Path } from './Path';
import { CollisionGroups } from '../enums/CollisionGroups';
import { BoxCollider } from '../physics/colliders/BoxCollider';
import { TrimeshCollider } from '../physics/colliders/TrimeshCollider';
import { Vehicle } from '../vehicles/Vehicle';
import { Scenario } from './Scenario';
import { Sky } from './Sky';
import { Ocean } from './Ocean';
import { GraphicsTier, GraphicsTierManager } from './GraphicsTierManager';
import { SmartChunkQueue } from './SmartChunkQueue';
import { AssetLoader } from './AssetLoader';
import { LagosRegion01 } from './LagosRegion01';
import { LagosGameplayManager } from './LagosGameplayManager';
import { AdCampaignManager } from './AdCampaignManager';
import { LagosStoryController } from './LagosStoryController';
import { LagosGLBLoader } from './LagosGLBLoader';
import { LagosDistrict, LagosOSMData, RealLagosChunkBuilder } from '../lagos/RealLagosChunkBuilder';
import { LagosSectorId, LagosSectorStreamingManager } from '../lagos/LagosSectorStreamingManager';
import { CityRegionManifest, GlobalIdentityOptions, GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { ConstructionManager } from './ConstructionManager';
import { LagosSmartphone } from './LagosSmartphone';
import { LagosStreetLifeAndStory } from './LagosStreetLifeAndStory';
import { LagosSurfaceTextures } from '../lagos/LagosSurfaceTextures';
import { LagosContactShadows } from './LagosContactShadows';
import { LagosRoadGraph, LagosTrafficManager } from './LagosTrafficManager';
import { LagosPedestrianManager } from './LagosPedestrianManager';
import { NaijaDesk } from './NaijaDesk';
import { LagosPauseMenu } from './LagosPauseMenu';
import { MobileTouchControls } from './MobileTouchControls';
import { FlightSeatSelection, LagosFlightExperience } from './LagosFlightExperience';
import { LagosMapFrame } from './LagosMapFrame';
import { LagosControlsGuide } from './LagosControlsGuide';
import { DynamicEventDirector } from './DynamicEventDirector';
import { LagosRadio } from './LagosRadio';
import { LagosElectionSystem } from './LagosElectionSystem';
import { EmpireManager } from './EmpireManager';
import { BillboardAdManager } from './BillboardAdManager';
import { BuilderProgressManager } from './BuilderProgressManager';
import {
	CreatorStudioManager,
	CreatorStudioThreeSceneAdapter
} from './CreatorStudioManager';

export interface WorldOptions
{
	district?: LagosDistrict;
	mapData?: LagosOSMData;
	roadGraph?: LagosRoadGraph;
	graphicsTier?: GraphicsTier;
	cityRegionManifest?: CityRegionManifest;
	globalIdentity?: GlobalIdentityOptions;
	enableLagosSystems?: boolean;
	suppressEmptyWorldWelcome?: boolean;
	offlineProcedural?: boolean;
}

export class World
{
	public renderer: THREE.WebGLRenderer;
	public camera: THREE.PerspectiveCamera;
	public composer: any;
	public stats: Stats;
	public graphicsWorld: THREE.Scene;
	public sky: Sky;
	public graphicsTierManager: GraphicsTierManager;
	public smartChunkQueue: SmartChunkQueue;
	public assetLoader: AssetLoader;
	public surfaceTextures: LagosSurfaceTextures;
	public contactShadows: LagosContactShadows;
	public lagosRegion01: LagosRegion01;
	public realLagosChunkBuilder: RealLagosChunkBuilder;
	public lagosGameplayManager: LagosGameplayManager;
	public adCampaignManager: AdCampaignManager;
	public billboardAdManager?: BillboardAdManager;
	public lagosStoryController: LagosStoryController;
	public lagosGLBLoader: LagosGLBLoader;
	public globalLifeSystem: GlobalLifeSystem;
	public constructionManager: ConstructionManager;
	public smartphone: LagosSmartphone;
	public naijaDesk: NaijaDesk;
	public pauseMenu: LagosPauseMenu;
	public touchControls: MobileTouchControls;
	public mapFrame: LagosMapFrame;
	public controlsGuide: LagosControlsGuide;
	public dynamicEventDirector: DynamicEventDirector;
	public lagosRadio: LagosRadio;
	public lagosElectionSystem: LagosElectionSystem;
	public empireManager: EmpireManager;
	public builderProgressManager?: BuilderProgressManager;
	public creatorStudioManager?: CreatorStudioManager;
	public flightExperience: LagosFlightExperience;
	public streetLifeAndStory: LagosStreetLifeAndStory;
	public lagosTrafficManager: LagosTrafficManager;
	public lagosPedestrianManager: LagosPedestrianManager;
	public district: LagosDistrict;
	public activeLagosSector?: LagosSectorId;
	public lagosSystemsEnabled: boolean = true;
	public physicsWorld: CANNON.World;
	public parallelPairs: any[];
	public physicsFrameRate: number;
	public physicsFrameTime: number;
	public physicsMaxPrediction: number;
	public clock: THREE.Clock;
	public renderDelta: number;
	public logicDelta: number;
	public requestDelta: number;
	public sinceLastFrame: number;
	public justRendered: boolean;
	public params: any;
	public inputManager: InputManager;
	public cameraOperator: CameraOperator;
	public timeScaleTarget: number = 1;
	public console: InfoStack;
	public cannonDebugRenderer: CannonDebugRenderer;
	public scenarios: Scenario[] = [];
	public characters: Character[] = [];
	public vehicles: Vehicle[] = [];
	public paths: Path[] = [];
	public scenarioGUIFolder: any;
	public updatables: IUpdatable[] = [];

	private lastScenarioID: string;
	private lagosSectorStreamingManager: LagosSectorStreamingManager;
	private groundRayStart: CANNON.Vec3 = new CANNON.Vec3();
	private groundRayEnd: CANNON.Vec3 = new CANNON.Vec3();
	private groundRayOptions: any = {
		collisionFilterMask: CollisionGroups.Default,
		skipBackfaces: true
	};

	constructor(worldScenePath?: any, options: WorldOptions = {})
	{
		const scope = this;
		this.district = options.district || 'maryland';

		// WebGL not supported
		if (!Detector.webgl)
		{
			Swal.fire({
				icon: 'warning',
				title: 'WebGL compatibility',
				text: 'This browser doesn\'t seem to have the required WebGL capabilities. The application may not work correctly.',
				footer: '<a href="https://get.webgl.org/" target="_blank">Click here for more information</a>',
				showConfirmButton: false,
				buttonsStyling: false
			});
		}

		// Renderer
		this.renderer = new THREE.WebGLRenderer();
		let pixelRatio = Math.min(window.devicePixelRatio, 1.25);
		this.renderer.setPixelRatio(pixelRatio);
		this.renderer.setSize(window.innerWidth, window.innerHeight);
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.15;
		this.renderer.outputEncoding = THREE.sRGBEncoding;
		this.renderer.shadowMap.enabled = false;
		this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

		this.generateHTML();

		// Auto window resize
		function onWindowResize(): void
		{
			scope.camera.aspect = window.innerWidth / window.innerHeight;
			scope.camera.updateProjectionMatrix();
			scope.renderer.setSize(window.innerWidth, window.innerHeight);
			fxaaPass.uniforms['resolution'].value.set(1 / (window.innerWidth * pixelRatio), 1 / (window.innerHeight * pixelRatio));
			scope.composer.setSize(window.innerWidth, window.innerHeight);
		}
		window.addEventListener('resize', onWindowResize, false);

		// Three.js scene
		this.graphicsWorld = new THREE.Scene();
		this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.1, 1010);

		// Passes
		let renderPass = new RenderPass( this.graphicsWorld, this.camera );
		let bloomPass = new UnrealBloomPass(
			new THREE.Vector2(window.innerWidth, window.innerHeight),
			0.22,
			0.3,
			0.88
		);
		let fxaaPass = new ShaderPass( FXAAShader );
		let outputPass = new ShaderPass( GammaCorrectionShader );
		bloomPass.enabled = false;

		// FXAA
		fxaaPass.material['uniforms'].resolution.value.x = 1 / ( window.innerWidth * pixelRatio );
		fxaaPass.material['uniforms'].resolution.value.y = 1 / ( window.innerHeight * pixelRatio );

		// Composer
		this.composer = new EffectComposer( this.renderer );
		this.composer.setPixelRatio(pixelRatio);
		this.composer.addPass( renderPass );
		this.composer.addPass( bloomPass );
		this.composer.addPass( fxaaPass );
		this.composer.addPass( outputPass );
		this.composer.setSize(window.innerWidth, window.innerHeight);

		// Physics
		this.physicsWorld = new CANNON.World();
		this.physicsWorld.gravity.set(0, -9.81, 0);
		this.physicsWorld.broadphase = new CANNON.SAPBroadphase(this.physicsWorld);
		this.physicsWorld.solver.iterations = 10;
		this.physicsWorld.allowSleep = true;

		this.parallelPairs = [];
		this.physicsFrameRate = 60;
		this.physicsFrameTime = 1 / this.physicsFrameRate;
		this.physicsMaxPrediction = this.physicsFrameRate;

		// RenderLoop
		this.clock = new THREE.Clock();
		this.renderDelta = 0;
		this.logicDelta = 0;
		this.sinceLastFrame = 0;
		this.justRendered = false;

		// Stats (FPS, Frame time, Memory)
		this.stats = Stats();
		// Create right panel GUI
		this.createParamsGUI(scope);
		this.lagosSystemsEnabled = options.enableLagosSystems !== false;

		// Initialization
		this.inputManager = new InputManager(this, this.renderer.domElement);
		this.cameraOperator = new CameraOperator(this, this.camera, this.params.Mouse_Sensitivity);
		this.sky = new Sky(this);
		this.graphicsTierManager = new GraphicsTierManager(
			this.renderer,
			this.graphicsWorld,
			this.sky,
			(ratio, tier) =>
			{
				pixelRatio = Math.min(ratio, 1.25);
				this.renderer.setPixelRatio(pixelRatio);
				this.renderer.setSize(window.innerWidth, window.innerHeight);
				this.composer.setPixelRatio(pixelRatio);
				this.composer.setSize(window.innerWidth, window.innerHeight);
				fxaaPass.material['uniforms'].resolution.value.set(
					1 / (window.innerWidth * pixelRatio),
					1 / (window.innerHeight * pixelRatio)
				);
				bloomPass.enabled = tier === 'Ultra PBR Mode';
				this.params.Graphics_Tier = tier;
				this.params.FXAA = tier === 'Ultra PBR Mode';
				this.params.Shadows = tier !== 'Dev Mode';
			}
		);
		this.registerUpdatable(this.graphicsTierManager);
		this.graphicsTierManager.setTier(options.graphicsTier || 'Balanced Mode');
		this.graphicsTierManager.setAutoQualityEnabled(true);
		this.smartChunkQueue = new SmartChunkQueue(this.graphicsWorld);
		this.assetLoader = new AssetLoader(this.smartChunkQueue);
		this.surfaceTextures = new LagosSurfaceTextures(this.graphicsTierManager);
		[
			this.surfaceTextures.asphalt,
			this.surfaceTextures.concrete,
			this.surfaceTextures.facade,
			this.surfaceTextures.groundFallback,
			this.surfaceTextures.roofTerracotta,
			this.surfaceTextures.roofMetal,
			this.surfaceTextures.asphaltNormal,
			this.surfaceTextures.concreteNormal,
			this.surfaceTextures.facadeNormal,
			this.surfaceTextures.asphaltRoughness,
			this.surfaceTextures.concreteRoughness,
			this.surfaceTextures.facadeRoughness
		].forEach((texture) => this.smartChunkQueue.registerPersistentResource(texture));
		this.graphicsTierManager.setDistrict(this.district);
		this.params.Sun_Elevation = this.sky.phi;
		this.params.Sun_Rotation = this.sky.theta;
		this.lagosGLBLoader = new LagosGLBLoader(this.smartChunkQueue);
		this.lagosSectorStreamingManager = new LagosSectorStreamingManager(this.district);
		this.globalLifeSystem = options.cityRegionManifest === undefined ?
			undefined :
			new GlobalLifeSystem(options.cityRegionManifest, options.globalIdentity);
		this.lagosGameplayManager = new LagosGameplayManager(
			this,
			this.lagosSystemsEnabled,
			this.globalLifeSystem
		);
		this.adCampaignManager = new AdCampaignManager(
			this,
			(message, durationMs) => this.lagosGameplayManager.notify(message, durationMs),
			(prompt) => this.lagosGameplayManager.setCampaignPrompt(prompt)
		);
		if (this.globalLifeSystem !== undefined && this.lagosSystemsEnabled)
		{
			this.billboardAdManager = new BillboardAdManager(
				this.globalLifeSystem,
				(message) => this.lagosGameplayManager.notify(message),
				(paused) => this.setTimeScale(paused ? 0 : 1),
				(prompt) => this.lagosGameplayManager.setInteractionPrompt(prompt, 'billboard')
			);
			this.registerUpdatable(this.billboardAdManager);
		}
		this.lagosStoryController = new LagosStoryController(this);
		this.realLagosChunkBuilder = new RealLagosChunkBuilder(
			this,
			options.district || 'maryland',
			options.mapData,
			options.offlineProcedural === true
		);
		if (this.district === 'maryland')
		{
			this.lagosGameplayManager.syncMarylandGeneratorVisual();
		}
		this.lagosRegion01 = new LagosRegion01(this, this.realLagosChunkBuilder);
		this.contactShadows = new LagosContactShadows(this);
		this.lagosTrafficManager = new LagosTrafficManager(this, options.roadGraph);
		this.lagosPedestrianManager = new LagosPedestrianManager(this, options.roadGraph);
		if (this.globalLifeSystem !== undefined && this.lagosSystemsEnabled)
		{
			this.lagosRadio = new LagosRadio(
				(message) => this.lagosGameplayManager.notify(message),
				() => this.inputManager.inputReceiver instanceof Vehicle &&
					(this.pauseMenu === undefined || !this.pauseMenu.isOpen()) &&
					(this.smartphone === undefined || !this.smartphone.isOpen())
			);
			this.lagosElectionSystem = new LagosElectionSystem(
				this.globalLifeSystem,
				(message) => this.lagosGameplayManager.notify(message)
			);
			this.empireManager = new EmpireManager(
				this,
				this.globalLifeSystem,
				this.lagosRadio,
				(message) => this.lagosGameplayManager.notify(message)
			);
			this.builderProgressManager = new BuilderProgressManager();
			this.creatorStudioManager = new CreatorStudioManager(
				new CreatorStudioThreeSceneAdapter(this.graphicsWorld),
				() => this.realLagosChunkBuilder.getCreatorStudioSites(),
				this.builderProgressManager,
				(message) => this.lagosGameplayManager.notify(message)
			);
			this.registerUpdatable(this.creatorStudioManager);
			this.constructionManager = new ConstructionManager(
				this,
				this.globalLifeSystem,
				(message) => this.lagosGameplayManager.notify(message),
				true,
				this.builderProgressManager
			);
			this.smartphone = new LagosSmartphone(
				this.globalLifeSystem,
				this.constructionManager,
				(message) => this.lagosGameplayManager.notify(message),
				() => this.lagosGameplayManager.refreshIdentity(),
				this.empireManager,
				this.lagosRadio,
				this.lagosElectionSystem,
				this.builderProgressManager,
				this.creatorStudioManager,
				() => this.lagosGameplayManager.tipOffPlantedEvidence(),
				() => this.lagosGameplayManager.hasPlantedEvidence(),
				() => this.lagosGameplayManager.openNearbyBillboard()
			);
			this.constructionManager.setAirportAction(() =>
			{
				this.lagosStoryController.onGameplayEvent('travel_board_opened');
				this.smartphone.showFlights();
			});
			this.smartphone.setFlightsOpenedAction(() =>
				this.lagosStoryController.onGameplayEvent('travel_board_opened')
			);
			this.streetLifeAndStory = new LagosStreetLifeAndStory(
				this,
				this.globalLifeSystem,
				(message) => this.lagosGameplayManager.notify(message)
			);
			this.dynamicEventDirector = new DynamicEventDirector(this);
			this.naijaDesk = new NaijaDesk(
				this.globalLifeSystem,
				this.constructionManager,
				(message) => this.lagosGameplayManager.notify(message),
				() => this.lagosStoryController.onGameplayEvent('income_earned'),
				this.empireManager
			);
			this.constructionManager.setNaijaDeskAction(() => this.naijaDesk.open());
			this.flightExperience = new LagosFlightExperience(
				(message) => this.lagosGameplayManager.notify(message),
				(flight, previewOnly) =>
				{
					if (!previewOnly)
					{
						if (this.constructionManager.arriveFlight(flight.id))
						{
							this.lagosGameplayManager.refreshIdentity();
							this.smartphone.refresh();
							this.lagosStoryController.onGameplayEvent('flight_booked');
						}
						else
						{
							this.lagosGameplayManager.notify(
								'Arrival stopped: the destination map pack is unavailable.'
							);
						}
					}
					this.setTimeScale(1);
				}
			);
			this.smartphone.setFlightSequenceAction(
				(flight, selection: FlightSeatSelection, previewOnly) =>
				{
					const previousTimeScale = this.timeScaleTarget;
					this.setTimeScale(0);
					this.flightExperience.start(
						flight,
						selection,
						previewOnly,
						previousTimeScale
					);
				}
			);
			this.touchControls = new MobileTouchControls();
			this.mapFrame = new LagosMapFrame(this.district, {
				canOpen: () => !this.smartphone.isOpen() &&
					!this.naijaDesk.isOpen() &&
					!this.streetLifeAndStory.isModalOpen() &&
					!this.streetLifeAndStory.isOpeningSequenceActive() &&
					!this.lagosStoryController.isCutsceneActive() &&
					!this.flightExperience.isActive() &&
					(this.pauseMenu === undefined || !this.pauseMenu.isOpen()) &&
					(this.controlsGuide === undefined || !this.controlsGuide.isOpen()),
				setPaused: (paused) => this.setTimeScale(paused ? 0 : 1),
				getPlayerPosition: () => this.lagosGameplayManager.getMapPosition(),
				setWaypoint: (waypoint) => this.lagosGameplayManager.setWaypoint(waypoint),
				getPollingUnits: () => this.lagosElectionSystem.getPollingUnits(),
				travelToDistrict: (district, fareNgn) =>
				{
					if (!this.globalLifeSystem.spend(fareNgn))
					{
						return false;
					}
					const url = new URL(window.location.href);
					url.searchParams.set('district', district);
					window.location.href = url.toString();
					return true;
				}
			});
			this.controlsGuide = new LagosControlsGuide({
				canOpen: () => !this.smartphone.isOpen() &&
					!this.naijaDesk.isOpen() &&
					!this.streetLifeAndStory.isModalOpen() &&
					!this.streetLifeAndStory.isOpeningSequenceActive() &&
					!this.lagosStoryController.isCutsceneActive() &&
					!this.flightExperience.isActive() &&
					!this.mapFrame.isOpen() &&
					(this.pauseMenu === undefined || !this.pauseMenu.isOpen()),
				setPaused: (paused) => this.setTimeScale(paused ? 0 : 1)
			});
			this.pauseMenu = new LagosPauseMenu(
				this.globalLifeSystem,
				{
					getGraphicsTier: () => this.graphicsTierManager.tier,
					setGraphicsTier: (tier) => this.graphicsTierManager.setTier(tier),
					isAutoQualityEnabled: () =>
						this.graphicsTierManager.isAutoQualityEnabled(),
					setAutoQualityEnabled: (enabled) =>
						this.graphicsTierManager.setAutoQualityEnabled(enabled),
					getAtmosphereMood: () => this.graphicsTierManager.getAtmosphereMood(),
					setAtmosphereMood: (mood) =>
						this.graphicsTierManager.setAtmosphereMood(mood),
					setMusicEnabled: (enabled) => this.streetLifeAndStory.setMusicEnabled(enabled),
					isMusicEnabled: () => this.streetLifeAndStory.isMusicEnabled(),
					getRadioVolume: () => this.lagosRadio.getVolume(),
					setRadioVolume: (volume) => this.lagosRadio.setVolume(volume),
					getAmbienceVolume: () => this.lagosRadio.getAmbienceVolume(),
					setAmbienceVolume: (volume) => this.lagosRadio.setAmbienceVolume(volume),
					setPaused: (paused) => this.setTimeScale(paused ? 0 : 1),
					isBusy: () => this.smartphone.isOpen() ||
						this.naijaDesk.isOpen() ||
						this.streetLifeAndStory.isModalOpen() ||
						this.streetLifeAndStory.isOpeningSequenceActive() ||
						this.lagosStoryController.isCutsceneActive() ||
						this.mapFrame.isOpen() ||
						this.controlsGuide.isOpen() ||
						this.flightExperience.isActive(),
					getDistrict: () => this.district,
					getJournalState: () => this.lagosStoryController.getJournalState(),
					openMap: () => this.mapFrame.show()
				},
				this.touchControls
			);
		}
		
		this.assetLoader.setAssetsChangedHandler(() => this.refreshImportedAssetModels());
		this.assetLoader.preloadAll('NG_LAGOS', this.district).then(
			() => this.assetLoader.loadAssetsByCategory(
				'vehicles',
				'NG_LAGOS',
				this.district,
				4
			)
		).then(
			() => this.refreshImportedAssetModels(),
			(error) =>
			{
				console.error('Unable to preload every Lagos asset model.', error);
				this.refreshImportedAssetModels();
			}
		);

		// Load scene if path is supplied
		if (worldScenePath !== undefined)
		{
			let loadingManager = new LoadingManager(this);
			loadingManager.onFinishedCallback = () =>
			{
				this.update(1, 1);
				this.setTimeScale(1);
	
				Swal.fire({
					title: 'Welcome to Sketchbook!',
					text: 'Feel free to explore the world and interact with available vehicles. There are also various scenarios ready to launch from the right panel.',
					footer: '<a href="https://github.com/swift502/Sketchbook" target="_blank">GitHub page</a><a href="https://discord.gg/fGuEqCe" target="_blank">Discord server</a>',
					confirmButtonText: 'Okay',
					buttonsStyling: false,
					onClose: () => {
						UIManager.setUserInterfaceVisible(true);
					}
				});
			};
			loadingManager.loadGLTF(worldScenePath, (gltf) =>
				{
					this.loadScene(loadingManager, gltf);
				}
			);
		}
		else
		{
			UIManager.setUserInterfaceVisible(true);
			UIManager.setLoadingScreenVisible(false);
			if (!options.suppressEmptyWorldWelcome)
			{
				Swal.fire({
					icon: 'success',
					title: 'Hello world!',
					text: 'Empty Sketchbook world was succesfully initialized. Enjoy the blueness of the sky.',
					buttonsStyling: false
				});
			}
		}

		this.render(this);
	}

	// Update
	// Handles all logic updates.
	public update(timeStep: number, unscaledTimeStep: number): void
	{
		if (this.flightExperience !== undefined)
		{
			this.flightExperience.update(unscaledTimeStep);
		}
		this.updatePhysics(timeStep);

		// Update registred objects
		this.updatables.slice().forEach((entity) => {
			entity.update(timeStep, unscaledTimeStep);
		});

		const controlledEntity = this.inputManager.inputReceiver;
		if ((controlledEntity instanceof Character || controlledEntity instanceof Vehicle) &&
			this.lagosSystemsEnabled)
		{
			const playerPosition = controlledEntity.getWorldPosition(new THREE.Vector3());
			const sectorId = this.lagosSectorStreamingManager.getSectorAt(
				playerPosition.x,
				playerPosition.z
			);
			if (sectorId !== this.activeLagosSector)
			{
				const previousSector = this.activeLagosSector;
				this.activeLagosSector = sectorId;
				if (previousSector !== undefined &&
					this.district === 'third_mainland_bridge')
				{
					this.lagosGameplayManager.notify(
						'Crossed from ' +
						(previousSector === 'lagos-mainland' ? 'Lagos Mainland' : 'Lagos Island') +
						' to ' +
						(sectorId === 'lagos-mainland' ? 'Lagos Mainland' : 'Lagos Island') +
						' via Third Mainland Bridge.'
					);
				}
			}
			this.smartChunkQueue.update(
				playerPosition,
				this.lagosSectorStreamingManager.getSectorAt
			);
		}
		this.params.Active_Chunks = this.smartChunkQueue.activeCount;
		this.params.Queued_Chunks = this.smartChunkQueue.queuedCount;

		// Lerp time scale
		this.params.Time_Scale = THREE.MathUtils.lerp(this.params.Time_Scale, this.timeScaleTarget, 0.2);

		// Physics debug
		if (this.params.Debug_Physics) this.cannonDebugRenderer.update();
	}

	private refreshImportedAssetModels(): void
	{
		this.lagosRegion01.refreshImportedAssetModels();
		if (this.constructionManager !== undefined)
		{
			this.constructionManager.refreshImportedAssetModels();
		}
	}

	public updatePhysics(timeStep: number): void
	{
		// Step the physics world
		this.physicsWorld.step(
			this.physicsFrameTime,
			Math.max(0, Math.min(timeStep, 0.05)),
			3
		);

		this.characters.forEach((char) => {
			if (this.isOutOfBounds(char.characterCapsule.body.position))
			{
				this.outOfBoundsRespawn(char.characterCapsule.body);
			}
		});

		this.vehicles.forEach((vehicle) => {
			if (this.isOutOfBounds(vehicle.rayCastVehicle.chassisBody.position, -1))
			{
				let worldPos = new THREE.Vector3();
				vehicle.spawnPoint.getWorldPosition(worldPos);
				worldPos.y += 1;
				this.outOfBoundsRespawn(vehicle.rayCastVehicle.chassisBody, Utils.cannonVector(worldPos));
			}
		});
	}

	public getGroundY(x: number, z: number, startY: number, maxDrop: number = 8): number | undefined
	{
		if (!Number.isFinite(x) || !Number.isFinite(z) ||
			!Number.isFinite(startY) || !Number.isFinite(maxDrop) || maxDrop <= 0)
		{
			throw new Error('Ground raycast requires finite coordinates and a positive drop distance.');
		}

		this.groundRayStart.set(x, startY, z);
		this.groundRayEnd.set(x, startY - maxDrop, z);
		let groundY: number;
		this.physicsWorld.raycastAll(
			this.groundRayStart,
			this.groundRayEnd,
			this.groundRayOptions,
			(result: CANNON.RaycastResult) =>
			{
				if (result.body.mass === 0 &&
					(groundY === undefined || result.hitPointWorld.y > groundY))
				{
					groundY = result.hitPointWorld.y;
				}
			}
		);
		return groundY;
	}

	public isOutOfBounds(position: CANNON.Vec3, minimumY: number = 0.107): boolean
	{
		let inside = position.x > -211.882 && position.x < 211.882 &&
					position.z > -169.098 && position.z < 153.232 &&
					position.y > minimumY;
		let belowSeaLevel = position.y < 14.989;

		return !inside && belowSeaLevel;
	}

	public outOfBoundsRespawn(body: CANNON.Body, position?: CANNON.Vec3): void
	{
		let newPos = position || new CANNON.Vec3(0, 16, 0);
		let newQuat = new CANNON.Quaternion(0, 0, 0, 1);

		body.position.copy(newPos);
		body.interpolatedPosition.copy(newPos);
		body.quaternion.copy(newQuat);
		body.interpolatedQuaternion.copy(newQuat);
		body.velocity.setZero();
		body.angularVelocity.setZero();
	}

	/**
	 * Rendering loop.
	 * Implements fps limiter and frame-skipping
	 * Calls world's "update" function before rendering.
	 * @param {World} world 
	 */
	public render(world: World): void
	{
		this.requestDelta = this.clock.getDelta();

		requestAnimationFrame(() =>
		{
			world.render(world);
		});

		// Getting timeStep
		// Clamp the raw frame delta so a chunk-streaming hitch never makes movement drag or
		// teleport: at most 50 ms (20 fps equivalent) is simulated per frame.
		const rawDelta = this.requestDelta + this.renderDelta + this.logicDelta;
		let unscaledTimeStep = Math.min(rawDelta, 0.05);
		let timeStep = unscaledTimeStep * this.params.Time_Scale;
		timeStep = Math.min(timeStep, 0.05);

		// Logic
		world.update(timeStep, unscaledTimeStep);

		// Measuring logic time
		this.logicDelta = this.clock.getDelta();

		// Frame limiting
		let interval = 1 / 60;
		this.sinceLastFrame += this.requestDelta + this.renderDelta + this.logicDelta;
		this.sinceLastFrame %= interval;

		// Stats end
		this.stats.end();
		this.stats.begin();

		// Actual rendering with a FXAA ON/OFF switch
		this.cameraOperator.beginRenderOffset();
		try
		{
			if (this.flightExperience !== undefined && this.flightExperience.isActive())
			{
				this.flightExperience.render(this.renderer);
			}
			else if (this.params.FXAA) this.composer.render();
			else this.renderer.render(this.graphicsWorld, this.camera);
		}
		finally
		{
			this.cameraOperator.endRenderOffset();
		}

		// Measuring render time
		this.renderDelta = this.clock.getDelta();
	}

	public setTimeScale(value: number): void
	{
		this.params.Time_Scale = value;
		this.timeScaleTarget = value;
	}

	public add(worldEntity: IWorldEntity): void
	{
		worldEntity.addToWorld(this);
		if (worldEntity instanceof Character || worldEntity instanceof Vehicle)
		{
			this.graphicsTierManager.registerDynamicShadowCaster(worldEntity);
		}
		this.registerUpdatable(worldEntity);
	}

	public registerUpdatable(registree: IUpdatable): void
	{
		this.updatables.push(registree);
		this.updatables.sort((a, b) => (a.updateOrder > b.updateOrder) ? 1 : -1);
	}

	public remove(worldEntity: IWorldEntity): void
	{
		worldEntity.removeFromWorld(this);
		if (worldEntity instanceof Character || worldEntity instanceof Vehicle)
		{
			this.graphicsTierManager.unregisterDynamicShadowCaster(worldEntity);
		}
		this.unregisterUpdatable(worldEntity);
	}

	public unregisterUpdatable(registree: IUpdatable): void
	{
		_.pull(this.updatables, registree);
	}

	public loadScene(loadingManager: LoadingManager, gltf: any): void
	{
		gltf.scene.traverse((child) => {
			if (child.hasOwnProperty('userData'))
			{
				if (child.isMesh)
				{
					Utils.setupMeshProperties(child);
					this.sky.csm.setupMaterial(child.material);

					if (child.material.name === 'ocean')
					{
						this.registerUpdatable(new Ocean(child, this));
					}
					if (child.userData.graphicsRole === 'wet-asphalt' &&
						child.material instanceof THREE.MeshStandardMaterial)
					{
						this.graphicsTierManager.registerWetSurfaceMaterial(child.material);
					}
				}

				if (child.userData.hasOwnProperty('data'))
				{
					if (child.userData.data === 'physics')
					{
						if (child.userData.hasOwnProperty('type')) 
						{
							// Convex doesn't work! Stick to boxes!
							if (child.userData.type === 'box')
							{
								let phys = new BoxCollider({size: new THREE.Vector3(child.scale.x, child.scale.y, child.scale.z)});
								phys.body.position.copy(Utils.cannonVector(child.position));
								phys.body.quaternion.copy(Utils.cannonQuat(child.quaternion));
								phys.body.computeAABB();

								phys.body.shapes.forEach((shape) => {
									shape.collisionFilterMask = ~CollisionGroups.TrimeshColliders;
								});

								this.physicsWorld.addBody(phys.body);
							}
							else if (child.userData.type === 'trimesh')
							{
								let phys = new TrimeshCollider(child, {});
								this.physicsWorld.addBody(phys.body);
							}

							child.visible = false;
						}
					}

					if (child.userData.data === 'path')
					{
						this.paths.push(new Path(child));
					}

					if (child.userData.data === 'scenario')
					{
						this.scenarios.push(new Scenario(child, this));
					}
				}
			}
		});

		this.graphicsWorld.add(gltf.scene);

		// Launch default scenario
		let defaultScenarioID: string;
		for (const scenario of this.scenarios) {
			if (scenario.default) {
				defaultScenarioID = scenario.id;
				break;
			}
		}
		if (defaultScenarioID !== undefined) this.launchScenario(defaultScenarioID, loadingManager);
	}
	
	public launchScenario(scenarioID: string, loadingManager?: LoadingManager): void
	{
		this.lastScenarioID = scenarioID;

		this.clearEntities();

		// Launch default scenario
		if (!loadingManager) loadingManager = new LoadingManager(this);
		for (const scenario of this.scenarios) {
			if (scenario.id === scenarioID || scenario.spawnAlways) {
				scenario.launch(loadingManager, this);
			}
		}
	}

	public restartScenario(): void
	{
		if (this.lastScenarioID !== undefined)
		{
			document.exitPointerLock();
			this.launchScenario(this.lastScenarioID);
		}
		else
		{
			console.warn('Can\'t restart scenario. Last scenarioID is undefined.');
		}
	}

	public clearEntities(): void
	{
		this.lagosGameplayManager.resetScenario();

		for (let i = 0; i < this.characters.length; i++) {
			this.remove(this.characters[i]);
			i--;
		}

		for (let i = 0; i < this.vehicles.length; i++) {
			this.remove(this.vehicles[i]);
			i--;
		}
	}

	public scrollTheTimeScale(scrollAmount: number): void
	{
		// Changing time scale with scroll wheel
		const timeScaleBottomLimit = 0.003;
		const timeScaleChangeSpeed = 1.3;
	
		if (scrollAmount > 0)
		{
			this.timeScaleTarget /= timeScaleChangeSpeed;
			if (this.timeScaleTarget < timeScaleBottomLimit) this.timeScaleTarget = 0;
		}
		else
		{
			this.timeScaleTarget *= timeScaleChangeSpeed;
			if (this.timeScaleTarget < timeScaleBottomLimit) this.timeScaleTarget = timeScaleBottomLimit;
			this.timeScaleTarget = Math.min(this.timeScaleTarget, 1);
		}
	}

	public updateControls(controls: any): void
	{
		let html = '';
		html += '<h2 class="controls-title">Controls:</h2>';

		controls.forEach((row) =>
		{
			html += '<div class="ctrl-row">';
			row.keys.forEach((key) => {
				if (key === '+' || key === 'and' || key === 'or' || key === '&') html += '&nbsp;' + key + '&nbsp;';
				else html += '<span class="ctrl-key">' + key + '</span>';
			});

			html += '<span class="ctrl-desc">' + row.desc + '</span></div>';
		});

		document.getElementById('controls').innerHTML = html;
	}

	private generateHTML(): void
	{
		// Loader
		$(`	<div id="loading-screen">
				<div id="loading-screen-background"></div>
				<h1 id="main-title" class="sb-font">Sketchbook 0.4</h1>
				<div class="cubeWrap">
					<div class="cube">
						<div class="faces1"></div>
						<div class="faces2"></div>     
					</div> 
				</div> 
				<div id="loading-text">Loading...</div>
			</div>
		`).appendTo('body');

		// UI
		$(`	<div id="ui-container" style="display: none;">
				<div class="github-corner">
					<a href="https://github.com/swift502/Sketchbook" target="_blank" title="Fork me on GitHub">
						<svg viewbox="0 0 100 100" fill="currentColor">
							<title>Fork me on GitHub</title>
							<path d="M0 0v100h100V0H0zm60 70.2h.2c1 2.7.3 4.7 0 5.2 1.4 1.4 2 3 2 5.2 0 7.4-4.4 9-8.7 9.5.7.7 1.3 2
							1.3 3.7V99c0 .5 1.4 1 1.4 1H44s1.2-.5 1.2-1v-3.8c-3.5 1.4-5.2-.8-5.2-.8-1.5-2-3-2-3-2-2-.5-.2-1-.2-1
							2-.7 3.5.8 3.5.8 2 1.7 4 1 5 .3.2-1.2.7-2 1.2-2.4-4.3-.4-8.8-2-8.8-9.4 0-2 .7-4 2-5.2-.2-.5-1-2.5.2-5
							0 0 1.5-.6 5.2 1.8 1.5-.4 3.2-.6 4.8-.6 1.6 0 3.3.2 4.8.7 2.8-2 4.4-2 5-2z"></path>
						</svg>
					</a>
				</div>
				<div class="left-panel">
					<div id="controls" class="panel-segment flex-bottom"></div>
				</div>
			</div>
		`).appendTo('body');
		const controls = document.getElementById('controls');
		if (controls !== null)
		{
			controls.style.display = 'none';
		}

		// Canvas
		document.body.appendChild(this.renderer.domElement);
		this.renderer.domElement.id = 'canvas';
	}

	private createParamsGUI(scope: World): void
	{
		this.params = {
			Pointer_Lock: true,
			Mouse_Sensitivity: 0.3,
			Time_Scale: 1,
			Shadows: true,
			FXAA: true,
			Debug_Physics: false,
			Debug_FPS: false,
			Sun_Elevation: 32,
			Sun_Rotation: 145,
			Graphics_Tier: 'Dev Mode',
			Active_Chunks: 0,
			Queued_Chunks: 0,
		};

		const gui = new GUI.GUI();

		// Scenario
		this.scenarioGUIFolder = gui.addFolder('Scenarios');
		this.scenarioGUIFolder.close();

		// World
		let worldFolder = gui.addFolder('World');
		worldFolder.add(this.params, 'Time_Scale', 0, 1).listen()
			.onChange((value) =>
			{
				scope.timeScaleTarget = value;
			});
		worldFolder.add(this.params, 'Sun_Elevation', 0, 180).listen()
			.onChange((value) =>
			{
				scope.sky.phi = value;
			});
		worldFolder.add(this.params, 'Sun_Rotation', 0, 360).listen()
			.onChange((value) =>
			{
				scope.sky.theta = value;
			});

		// Input
		let settingsFolder = gui.addFolder('Settings');
		settingsFolder.add(this.params, 'Graphics_Tier', [
			'Dev Mode',
			'Balanced Mode',
			'Ultra PBR Mode'
		])
			.listen()
			.onChange((tier: GraphicsTier) =>
			{
				scope.graphicsTierManager.setTier(tier);
			});
		settingsFolder.add(this.params, 'Active_Chunks').listen();
		settingsFolder.add(this.params, 'Queued_Chunks').listen();
		settingsFolder.add(this.params, 'FXAA').listen();
		settingsFolder.add(this.params, 'Shadows')
			.listen()
			.onChange((enabled) =>
			{
				this.renderer.shadowMap.enabled = enabled;
				if (enabled)
				{
					this.sky.csm.lights.forEach((light) => {
						light.castShadow = true;
					});
				}
				else
				{
					this.sky.csm.lights.forEach((light) => {
						light.castShadow = false;
					});
				}
			});
		settingsFolder.add(this.params, 'Pointer_Lock')
			.onChange((enabled) =>
			{
				scope.inputManager.setPointerLock(enabled);
			});
		settingsFolder.add(this.params, 'Mouse_Sensitivity', 0, 1)
			.onChange((value) =>
			{
				scope.cameraOperator.setSensitivity(value, value * 0.7);
			});
		settingsFolder.add(this.params, 'Debug_Physics')
			.onChange((enabled) =>
			{
				if (enabled)
				{
					this.cannonDebugRenderer = new CannonDebugRenderer( this.graphicsWorld, this.physicsWorld );
				}
				else
				{
					this.cannonDebugRenderer.clearMeshes();
					this.cannonDebugRenderer = undefined;
				}

				scope.characters.forEach((char) =>
				{
					char.raycastBox.visible = enabled;
				});
			});
		settingsFolder.add(this.params, 'Debug_FPS')
			.onChange((enabled) =>
			{
				UIManager.setFPSVisible(enabled);
			});

		gui.open();
		worldFolder.close();
		settingsFolder.close();
		gui.domElement.style.display = 'none';
		gui.domElement.style.zIndex = '17001';
		document.addEventListener('keydown', (event) =>
		{
			const target = event.target as HTMLElement;
			const typing = target !== null &&
				(target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
					target.tagName === 'SELECT' || target.isContentEditable);
			if (event.code === 'F10' && !event.repeat && !typing)
			{
				event.preventDefault();
				gui.domElement.style.display = gui.domElement.style.display === 'none' ?
					'block' : 'none';
			}
		}, false);
	}
}