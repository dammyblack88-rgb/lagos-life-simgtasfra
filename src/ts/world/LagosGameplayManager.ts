import * as THREE from 'three';
import { GLTF } from 'three/examples/jsm/loaders/GLTFLoader';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils';
import { Character } from '../characters/Character';
import { LagosCharacter } from '../characters/LagosCharacter';
import { RandomBehaviour } from '../characters/character_ai/RandomBehaviour';
import { LagosPolicePursuit } from '../characters/character_ai/LagosPolicePursuit';
import { SeatType } from '../enums/SeatType';
import { IUpdatable } from '../interfaces/IUpdatable';
import { DanfoBus, IDanfoBusServices } from '../vehicles/DanfoBus';
import { KekeNapep } from '../vehicles/KekeNapep';
import { Vehicle } from '../vehicles/Vehicle';
import { LagosHUD, LagosHUDAction, LagosRadarContact } from './LagosHUD';
import { LagosClipRecorder } from './LagosClipRecorder';
import { PossessableController } from './PossessableController';
import {
	CharacterModel,
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from '../lagos/ProceduralHuman';
import { LagosRobberySite } from '../lagos/RealLagosChunkBuilder';
import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { World } from './World';
import { LagosWaypoint } from './LagosMapFrame';
import { hasExistingWalletSave, loadSave, SliceSave, writeSave } from '../../slice/save';
import { buyCatalogItem, CatalogPurchaseResult } from '../../slice/marketLoop';
import { createMarketPanel, MarketPanelItem } from '../../slice/marketPanel';
import {
	getMarylandRepairPayout,
	MARYLAND_TURF_PASS_COST_NGN
} from '../../slice/marylandTurfPass';
import { createMarylandHeatBadge } from '../../slice/marylandHeatBadge';
import {
	createMarylandSafehouseRoom,
	MarylandSafehouseRoom
} from '../../slice/marylandSafehouseRoom';

interface HitchState
{
	character: Character;
	bus: DanfoBus;
	grip: number;
}

interface NPCDefinition
{
	archetype: string;
	offsetRight: number;
	offsetForward: number;
	color: number;
}

interface ActiveRobbery
{
	site: LagosRobberySite;
	duration: number;
	elapsed: number;
}

interface ActiveVehicleRepair
{
	vehicle: Vehicle;
	elapsed: number;
}

interface VehicleCollisionEvent
{
	contact?: {
		getImpactVelocityAlongNormal(): number;
	};
}

interface MarketItem
{
	id: 'generator' | 'laptop' | 'clothes' | 'back_camera';
	name: string;
	price: number;
	minPrice: number;
	maxPrice: number;
	marketTags: ('ikeja' | 'oshodi' | 'maryland')[];
}

interface MarketQuote
{
	price: number;
	reason: string;
}

const MAX_WANTED_STARS = 5;

export class LagosGameplayManager implements IUpdatable, IDanfoBusServices
{
	public updateOrder: number = 10;

	public bodySwapController: PossessableController;
	public wantedStars: number = 0;

	private world: World;
	private hud: LagosHUD;
	private enabled: boolean;
	private life: GlobalLifeSystem;
	private clipRecorder: LagosClipRecorder;
	private fallbackWallet: number = 2000;
	private player: Character;
	private pendingDanfoPlayer: Character;
	private initialized: boolean = false;
	private danfoSpawnExpected: boolean = false;
	private hitch: HitchState;
	private npcAssetPaths: string[] = [];
	private interactionPrompts: { [source: string]: string } = {};
	private activeRobbery?: ActiveRobbery;
	private activeVehicleRepair?: ActiveVehicleRepair;
	private repairKeyHeld: boolean = false;
	private combatMode: boolean = false;
	private combatDefenseStartedAt: number = 0;
	private combatAnimationSeconds: number = 0;
	private combatAttackCooldown: number = 0;
	private combatComboIndex: number = 0;
	private combatReactionTimers: Map<Character, number> = new Map();
	private plantedEvidenceTarget?: Character;
	private robberyCooldowns: { [siteId: string]: number } = {};
	private robberyPromptSeconds: number = 0;
	private pursuitResponseStars: number = -1;
	private wantedHideSeconds: number = 0;
	private wantedUnseenSeconds: number = 0;
	private wantedLastSeenPosition: THREE.Vector3 = new THREE.Vector3();
	private wantedResponseSuppressed: boolean = false;
	private flooded: boolean = false;
	private floodCenter?: THREE.Vector3;
	private trackedCrashVehicle?: Vehicle;
	private crashCooldownSeconds: number = 0;
	private justicePanel?: HTMLDivElement;
	private justiceDetail?: HTMLDivElement;
	private inCourt: boolean = false;
	private inPrison: boolean = false;
	private prisonSeconds: number = 0;
	private arrestedWantedStars: number = 0;
	private justicePreviousTimeScale: number = 1;
	private radarContacts: LagosRadarContact[] = [];
	private radarRefreshSeconds: number = 0;
	private progressSaveSeconds: number = 0;
	private locationRefreshSeconds: number = 1;
	private playerBaseMoveSpeed: number = 4;
	private streetName: string = 'Unnamed street';
	private landmarkName: string = 'No named landmark nearby';
	private radarPosition: THREE.Vector3 = new THREE.Vector3();
	private radarTargetPosition: THREE.Vector3 = new THREE.Vector3();
	private marketPanel: ReturnType<typeof createMarketPanel>;
	private updateMarylandHeatBadge?: (wantedLevel: number) => void;
	private safehouseRoom?: MarylandSafehouseRoom;
	private safehouseInside: boolean = false;
	private safehouseReturnPosition?: THREE.Vector3;
	private marketPreviousTimeScale: number = 1;
	private marketQuotes: { [id: string]: MarketQuote } = {};
	private sliceSave: SliceSave = {
		version: 1,
		naira: 0,
		inventory: {},
		activeEffects: {}
	};
	public readonly marketCatalog: MarketItem[] = [
		{ id: 'generator', name: 'Generator', price: 45000, minPrice: 45000, maxPrice: 65000, marketTags: ['ikeja', 'oshodi', 'maryland'] },
		{ id: 'laptop', name: 'Laptop', price: 180000, minPrice: 180000, maxPrice: 250000, marketTags: ['ikeja', 'oshodi'] },
		{ id: 'clothes', name: 'Clothes', price: 1500, minPrice: 500, maxPrice: 2500, marketTags: ['oshodi', 'maryland'] },
		{ id: 'back_camera', name: 'Back camera', price: 68000, minPrice: 68000, maxPrice: 95000, marketTags: ['ikeja', 'maryland'] }
	];
	public readonly ownedMarketItems: Set<MarketItem['id']> = new Set();
	private readonly onPlayerVehicleCollision = (event: VehicleCollisionEvent): void =>
	{
		if (this.crashCooldownSeconds > 0 || event.contact === undefined)
		{
			return;
		}
		const impactSpeed = Math.abs(event.contact.getImpactVelocityAlongNormal());
		if (impactSpeed < 9)
		{
			return;
		}
		this.crashCooldownSeconds = 2.5;
		this.applyInjury(
			Math.min(45, Math.round((impactSpeed - 7) * 3)),
			'Vehicle crash'
		);
	};
	private readonly onCombatMouseDown = (event: MouseEvent): void =>
	{
		if (!this.combatMode || event.button !== 0 || !this.canPlayerFight())
		{
			return;
		}
		event.preventDefault();
		this.performMeleeAttack();
	};
	private npcDefinitions: NPCDefinition[] = [
		{ archetype: 'Hawker', offsetRight: -6, offsetForward: 4, color: 0xe87528 },
		{ archetype: 'Conductor', offsetRight: -3, offsetForward: 8, color: 0xf2c400 },
		{ archetype: 'LASTMA', offsetRight: 7, offsetForward: 5, color: 0x28a85c },
		{ archetype: 'Police', offsetRight: 9, offsetForward: -2, color: 0x31588d },
		{ archetype: 'Corporate Worker', offsetRight: -8, offsetForward: -3, color: 0x65707b }
	];

	constructor(world: World, enabled: boolean = true, life?: GlobalLifeSystem)
	{
		this.world = world;
		this.enabled = enabled;
		this.life = life;
		if (world.district === 'maryland')
		{
			const savedWallet = life === undefined ? this.fallbackWallet : life.walletNgn;
			const freshStartNaira = hasExistingWalletSave() ? savedWallet : 0;
			this.sliceSave = loadSave(freshStartNaira);
			if (life !== undefined)
			{
				life.walletNgn = this.sliceSave.naira;
				const savedGeneratorFuel = this.sliceSave.activeEffects.generatorFuel;
				if (savedGeneratorFuel !== undefined)
				{
					life.generatorFuelSeconds = Math.max(life.generatorFuelSeconds, savedGeneratorFuel);
				}
			}
			else
			{
				this.fallbackWallet = this.sliceSave.naira;
			}
			Object.keys(this.sliceSave.inventory).forEach((id) =>
			{
				if ((this.sliceSave.inventory[id] || 0) > 0)
				{
					this.ownedMarketItems.add(id as MarketItem['id']);
				}
			});
		}
		this.hud = new LagosHUD(enabled);
		this.hud.setActionHandler((action) => this.onHudAction(action));
		this.hud.setCombatAttackHandler(() => this.performMeleeAttack());
		this.hud.setCombatDefenseHandler((pressed) => this.onCombatDefenseInput(pressed));
		world.renderer.domElement.addEventListener('mousedown', this.onCombatMouseDown);
		this.clipRecorder = new LagosClipRecorder(
			world.renderer.domElement,
			(recording) => this.hud.setClipRecording(recording),
			(message) => this.hud.notify(message)
		);
		this.hud.setClipRecordHandler(() => this.clipRecorder.toggle());
		this.bodySwapController = new PossessableController(
			world,
			(message) => this.notify(message),
			(character) =>
			{
				this.releaseBusPassenger(character);
				if (character !== this.player)
				{
					this.world.lagosStoryController.onGameplayEvent('body_swap');
				}
			}
		);
		if (enabled && world.district === 'maryland')
		{
			this.updateMarylandHeatBadge = createMarylandHeatBadge();
			this.safehouseRoom = createMarylandSafehouseRoom(
				world.graphicsWorld,
				world.physicsWorld
			);
			this.marketPanel = createMarketPanel({
				getItems: () => this.getMarylandMarketQuotes(),
				getSave: () => this.getSliceSave(),
				onBuy: (itemId) => ({
					ok: itemId === 'generator' && this.buyMarketItem('generator'),
					reason: 'Insufficient Naira or unavailable item'
				}),
				onOpenChange: (open, restorePointerLock) =>
				{
					if (open)
					{
						this.marketPreviousTimeScale = world.timeScaleTarget;
						world.setTimeScale(0);
					}
					else
					{
						world.setTimeScale(this.marketPreviousTimeScale);
						if (restorePointerLock)
						{
							world.renderer.domElement.requestPointerLock();
						}
					}
				}
			});
		}
		if (enabled)
		{
			document.addEventListener('keydown', this.onRepairKeyDown, true);
			document.addEventListener('keyup', this.onRepairKeyUp, true);
			document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
			world.registerUpdatable(this);
		}
	}

	public hasPlantedEvidence(): boolean
	{
		return this.plantedEvidenceTarget !== undefined &&
			this.plantedEvidenceTarget.userData.plantedEvidence === true &&
			this.world.characters.indexOf(this.plantedEvidenceTarget) !== -1;
	}

	public tipOffPlantedEvidence(): boolean
	{
		const target = this.plantedEvidenceTarget;
		if (target === undefined || !this.hasPlantedEvidence())
		{
			this.plantedEvidenceTarget = undefined;
			this.notify('No planted evidence is ready to report.');
			return false;
		}
		delete target.userData.plantedEvidence;
		this.plantedEvidenceTarget = undefined;
		this.reportWantedAction();
		this.pursuitResponseStars = this.wantedStars;
		this.world.lagosTrafficManager.setPoliceResponse(this.wantedStars, target);
		this.world.lagosPedestrianManager.panicNearby(
			target.getWorldPosition(new THREE.Vector3()),
			20
		);
		this.notify(
			'Phone tip-off sent. Response units are pursuing ' +
			(target.userData.archetype || 'the reported resident') + '.'
		);
		this.world.lagosStoryController.onGameplayEvent('evidence_tip_off');
		return true;
	}

	public get wallet(): number
	{
		return this.life === undefined ? this.fallbackWallet : this.life.walletNgn;
	}

	public syncMarylandGeneratorVisual(): void
	{
		if (this.world.district === 'maryland' &&
			this.world.realLagosChunkBuilder !== undefined)
		{
			this.world.realLagosChunkBuilder.setMarylandGeneratorOwnedCount(
				this.sliceSave.inventory.generator || 0
			);
		}
	}

	private getSliceSave(): SliceSave
	{
		const inventory = { ...this.sliceSave.inventory };
		this.ownedMarketItems.forEach((id) =>
		{
			inventory[id] = inventory[id] || 1;
		});
		this.sliceSave = {
			...this.sliceSave,
			naira: this.wallet,
			inventory,
			activeEffects: { ...this.sliceSave.activeEffects }
		};
		return this.sliceSave;
	}

	private getMarylandMarketQuotes(): MarketPanelItem[]
	{
		const reasons = ['Steady demand', 'Fresh stock', 'Market rush', 'Good bargain'];
		return (['generator', 'clothes'] as MarketItem['id'][]).map((id) =>
		{
			const item = this.marketCatalog.filter((candidate) => candidate.id === id)[0];
			const quote = {
				price: item.minPrice + Math.floor(
					Math.random() * (item.maxPrice - item.minPrice + 1)
				),
				reason: reasons[Math.floor(Math.random() * reasons.length)]
			};
			this.marketQuotes[id] = quote;
			return { id, name: item.name, cost: quote.price, reason: quote.reason };
		});
	}

	private saveMarylandWallet(): void
	{
		if (this.world.district !== 'maryland')
		{
			return;
		}
		this.sliceSave = { ...this.getSliceSave(), naira: this.wallet };
		writeSave(this.sliceSave);
	}

	private syncMarylandWallet(): number
	{
		if (this.world.district !== 'maryland')
		{
			return this.wallet;
		}
		if (this.sliceSave.naira !== this.wallet)
		{
			this.saveMarylandWallet();
		}
		return this.sliceSave.naira;
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		if (!this.enabled)
		{
			return;
		}
		if (this.plantedEvidenceTarget !== undefined && !this.hasPlantedEvidence())
		{
			delete this.plantedEvidenceTarget.userData.plantedEvidence;
			this.plantedEvidenceTarget = undefined;
		}

		if (!this.initialized)
		{
			const receiver = this.world.inputManager.inputReceiver;
			if (receiver instanceof Character && this.world.characters.indexOf(receiver) !== -1)
			{
				this.initializeAtPlayer(receiver);
			}
		}

		if (this.pendingDanfoPlayer !== undefined)
		{
			if (this.world.characters.indexOf(this.pendingDanfoPlayer) === -1)
			{
				this.pendingDanfoPlayer = undefined;
			}
			else if (!this.world.vehicles.some((vehicle) => vehicle instanceof DanfoBus))
			{
				const bus = this.spawnDanfo(this.pendingDanfoPlayer);
				if (bus !== undefined)
				{
					this.pendingDanfoPlayer = undefined;
				}
			}
		}

		if (this.hitch !== undefined)
		{
			this.updateGrip(timeStep);
		}
		this.updatePlayerCrashTracking(unscaledTimeStep);
		this.updateCombatAnimations(unscaledTimeStep);
		this.updateWantedPursuit(timeStep);
		this.updateJustice(unscaledTimeStep);
		if (this.life !== undefined)
		{
			this.life.updateNeeds(timeStep);
			this.progressSaveSeconds += unscaledTimeStep;
			if (this.progressSaveSeconds >= 30)
			{
				this.progressSaveSeconds = 0;
				this.life.saveProgress();
			}
			if (this.player !== undefined)
			{
				// Walk and sprint stay fully responsive on a new game and through normal hunger
				// and energy. Only a truly empty bar (critical zero) gently drains speed.
				const hungerPenalty = this.life.hunger <= 2 ? 0.88 : 1;
				const energyPenalty = this.life.energy <= 2 ? 0.9 : 1;
				const weatherPenalty = this.isInFloodZone(
					this.player.getWorldPosition(new THREE.Vector3())
				) ? 0.72 : 1;
				const targetSpeed = this.playerBaseMoveSpeed *
					Math.min(hungerPenalty, energyPenalty) * weatherPenalty;
				this.player.moveSpeed += (targetSpeed - this.player.moveSpeed) *
					Math.min(1, timeStep * 2);
			}
		}

		const receiver = this.world.inputManager.inputReceiver;
		if (this.combatMode &&
			(receiver !== this.player || this.player.controlledObject !== undefined))
		{
			this.setCombatMode(false);
		}
		if (receiver instanceof Vehicle && this.isInFloodZone(receiver.position))
		{
			const drag = Math.max(0, 1 - timeStep * 0.48);
			receiver.collision.velocity.x *= drag;
			receiver.collision.velocity.z *= drag;
		}
		if (receiver instanceof THREE.Object3D && this.world.billboardAdManager !== undefined)
		{
			this.world.billboardAdManager.setActiveObject(receiver);
		}
		const archetype = receiver instanceof Character ?
			(receiver.userData.archetype || 'Player') : 'Vehicle';
		const activeCharacter = receiver instanceof Character ? receiver : this.player;
		const position = activeCharacter === undefined ?
			this.radarPosition.set(0, 0, 0) :
			activeCharacter.getWorldPosition(this.radarPosition);
		this.radarRefreshSeconds += unscaledTimeStep;
		if (this.radarRefreshSeconds >= 0.18)
		{
			this.radarRefreshSeconds = 0;
			this.refreshRadarContacts(position);
		}
		this.locationRefreshSeconds += unscaledTimeStep;
		if (this.locationRefreshSeconds >= 0.75 && activeCharacter !== undefined)
		{
			this.locationRefreshSeconds = 0;
			const location = this.world.realLagosChunkBuilder.inspectLocationAtWorld(
				position.x,
				position.z
			);
			this.streetName = location.streetName;
			this.landmarkName = location.landmarkName;
		}
		let waypoint = this.world.mapFrame === undefined ?
			undefined : this.world.mapFrame.getWaypointWorldPosition();
		if (waypoint === undefined && this.world.dynamicEventDirector !== undefined)
		{
			waypoint = this.world.dynamicEventDirector.getRadarWaypoint();
		}
		const journal = this.world.lagosStoryController.getJournalState();
		const hudWallet = this.syncMarylandWallet();
		const wantedLevel = this.world.district === 'maryland' && this.life !== undefined ?
			this.life.wantedStars : this.wantedStars;
		if (this.world.district === 'maryland' && this.updateMarylandHeatBadge !== undefined)
		{
			this.updateMarylandHeatBadge(wantedLevel);
		}
		this.hud.update({
			wallet: hudWallet,
			streetCred: this.life === undefined ? 0 : this.life.streetCred,
			wanted: wantedLevel,
			wantedLimit: MAX_WANTED_STARS,
			grip: this.hitch === undefined ? -1 : this.hitch.grip,
			archetype,
			identity: this.life === undefined ? '' : this.life.identityBadge,
			countryFlag: this.life === undefined ? '🇳🇬' : this.life.country.flag,
			countryCode: this.life === undefined ? 'NG' : this.life.country.id,
			district: this.world.district,
			lifePath: this.life === undefined ? 'STREET HUSTLER' : this.life.lifePath.name,
			streetName: this.streetName,
			landmarkName: this.landmarkName,
			mission: journal.objective.length > 0 ? journal.objective : journal.mission,
			needs: this.life === undefined ?
				{ health: 100, hunger: 100, energy: 100, mood: 100, hygiene: 100 } :
				{
					health: this.life.health,
					hunger: this.life.hunger,
					energy: this.life.energy,
					mood: this.life.fun,
					hygiene: this.life.hygiene
				},
			position: { x: position.x, z: position.z },
			waypoint,
			waypointDistance: waypoint === undefined ? undefined :
				Math.sqrt(
					Math.pow(waypoint.x - position.x, 2) +
					Math.pow(waypoint.z - position.z, 2)
				),
			heading: activeCharacter === undefined ? 0 : activeCharacter.rotation.y,
			radarContacts: this.radarContacts
		});
		this.setInteractionPrompt(this.getNearbyVehiclePrompt(activeCharacter), 'vehicle');
		this.setInteractionPrompt(
			receiver instanceof Character ?
				this.bodySwapController.getInteractionPrompt(receiver) : '',
			'body_swap'
		);
		this.setInteractionPrompt(
			this.getSafehouseRoomPrompt(position),
			'safehouse'
		);
		const evidenceTarget = this.getPlantableEvidenceTarget();
		this.setInteractionPrompt(
			evidenceTarget === undefined ?
				'' :
				'[C] Plant Evidence on ' +
					(evidenceTarget.userData.archetype || 'resident'),
			'evidence'
		);
		this.updateRobbery(timeStep);
		this.updateVehicleRepair(timeStep);
	}

	public setNPCAssetPaths(paths: string[]): void
	{
		if (this.initialized)
		{
			throw new Error('NPC GLB paths must be configured before the player initializes.');
		}
		if (paths.length === 0)
		{
			throw new Error('At least one NPC GLB path must be provided.');
		}
		this.npcAssetPaths = paths.slice();
	}

	public expectDanfoSpawn(): void
	{
		this.danfoSpawnExpected = true;
	}

	public resetScenario(): void
	{
		if (this.hitch !== undefined)
		{
			this.detachFromBus(false);
		}

		this.activeRobbery = undefined;
		this.activeVehicleRepair = undefined;
		this.repairKeyHeld = false;
		this.combatMode = false;
		this.combatDefenseStartedAt = 0;
		this.combatAnimationSeconds = 0;
		this.combatReactionTimers.clear();
		this.hud.setCombatMode(false);
		if (this.plantedEvidenceTarget !== undefined)
		{
			delete this.plantedEvidenceTarget.userData.plantedEvidence;
			this.plantedEvidenceTarget = undefined;
		}
		this.setInteractionPrompt('', 'robbery');
		this.pursuitResponseStars = -1;
		this.wantedResponseSuppressed = false;
		this.world.lagosTrafficManager.setPoliceResponse(0);
		this.bodySwapController.reset();
		this.player = undefined;
		this.pendingDanfoPlayer = undefined;
		this.initialized = false;
		this.danfoSpawnExpected = false;
	}

	public getWalletBalance(): number
	{
		return this.wallet;
	}

	public collectFare(
		character: Character,
		amount: number,
		serviceName: 'Danfo bench fare' | 'Keke NAPEP fare' = 'Danfo bench fare'
	): boolean
	{
		if (this.life !== undefined)
		{
			if (!this.life.spend(amount))
			{
				return false;
			}
		}
		else
		{
			if (this.fallbackWallet < amount)
			{
				return false;
			}
			this.fallbackWallet -= amount;
		}
		this.notify('Paid ₦' + amount + ' for the ' + serviceName + '.');
		if (serviceName === 'Danfo bench fare')
		{
			this.world.lagosStoryController.onGameplayEvent('danfo_fare_paid', amount);
		}
		return true;
	}

	public setInteractionPrompt(prompt: string, source: string = 'other'): void
	{
		if (prompt.length === 0)
		{
			delete this.interactionPrompts[source];
		}
		else
		{
			this.interactionPrompts[source] = prompt;
		}
		const priority: { [key: string]: number } = {
			other: 0,
			construction: 1,
			street: 2,
			billboard: 2.5,
			vehicle: 3,
			safehouse: 3.25,
			body_swap: 3.5,
			robbery: 4,
			repair: 4.2,
			evidence: 4.5
		};
		let selected = '';
		let selectedPriority = -1;
		Object.keys(this.interactionPrompts).forEach((key) =>
		{
			const currentPriority = priority[key] === undefined ? priority.other : priority[key];
			if (currentPriority > selectedPriority)
			{
				selected = this.interactionPrompts[key];
				selectedPriority = currentPriority;
			}
		});
		this.hud.setInteractionPrompt(selected);
	}

	public setCutsceneMode(active: boolean): void
	{
		this.hud.setCutsceneMode(active);
	}

	private onHudAction(action: LagosHUDAction): void
	{
		switch (action)
		{
			case 'phone':
				if (this.world.smartphone === undefined)
				{
					this.notify('The Lagos phone is not available in this mode.');
					return;
				}
				this.world.smartphone.toggle();
				return;
			case 'vehicles':
				this.notify('Press F to drive, G to board a Danfo, or E to try a risky rear hitch.');
				return;
			case 'home':
				this.notify('Find your owned starter apartment and press E at its entrance.');
				return;
			case 'food':
				this.notify('Press E at the safehouse meal table or visit a roadside food stall.');
				return;
			case 'style':
				this.notify('Change outfits at the wardrobe in your safehouse.');
				return;
			case 'inventory':
				this.notify('Pocket inventory is a visual reference only; item storage is not implemented.');
				return;
			case 'weapons':
				this.notify('Weapon loadouts are not implemented in this build.');
				return;
			case 'combat':
				this.setCombatMode(!this.combatMode);
				return;
		}
	}

	private setCombatMode(active: boolean): void
	{
		if (active && !this.canPlayerFight())
		{
			this.notify('Step out of the vehicle before fighting.');
			return;
		}
		this.combatMode = active;
		this.hud.setCombatMode(active);
		this.notify(active ?
			'Fight mode ready: left-click or tap PUNCH for a combo; hold Q or DEFEND to block, tap to dodge.' :
			'Fight mode off.');
	}

	private canPlayerFight(): boolean
	{
		return this.player !== undefined &&
			this.world.inputManager.inputReceiver === this.player &&
			this.player.controlledObject === undefined &&
			this.player.occupyingSeat === null &&
			!this.inCourt && !this.inPrison &&
			(this.world.smartphone === undefined || !this.world.smartphone.isOpen()) &&
			(this.world.pauseMenu === undefined || !this.world.pauseMenu.isOpen());
	}

	private performMeleeAttack(): void
	{
		if (!this.combatMode || !this.canPlayerFight() || this.combatAttackCooldown > 0)
		{
			return;
		}
		const attacks = ['punch_left', 'punch_right', 'kick_left', 'kick_right'];
		const attack = attacks[this.combatComboIndex % attacks.length];
		this.combatComboIndex += 1;
		this.combatAttackCooldown = attack.indexOf('kick_') === 0 ? 0.58 : 0.38;
		this.playCombatAnimation(this.player, attack);

		const position = this.player.getWorldPosition(new THREE.Vector3());
		let nearest: Character | undefined;
		let nearestDistance = 1.75;
		this.world.characters.forEach((character) =>
		{
			if (character === this.player || character.userData.busPassenger === true ||
				character.occupyingSeat !== null)
			{
				return;
			}
			const targetPosition = character.getWorldPosition(new THREE.Vector3());
			if (Math.abs(targetPosition.y - position.y) > 1)
			{
				return;
			}
			const distance = targetPosition.distanceTo(position);
			if (distance < nearestDistance)
			{
				nearest = character;
				nearestDistance = distance;
			}
		});

		if (nearest === undefined)
		{
			return;
		}
		this.playCombatAnimation(nearest, 'hit_react');
		const lastReport = Number(nearest.userData.lastMeleeWantedAt || 0);
		if (Date.now() - lastReport >= 12000)
		{
			nearest.userData.lastMeleeWantedAt = Date.now();
			this.reportWantedAction();
			this.world.lagosPedestrianManager.panicNearby(position, 18);
			this.notify('Street fight hit landed. Wanted: ' + this.wantedStars + '/5.');
		}
		const reaction = THREE.AnimationClip.findByName(nearest.animations, 'hit_react');
		if (reaction !== null && reaction.tracks.length > 0)
		{
			this.combatReactionTimers.set(nearest, reaction.duration);
		}
	}

	private onCombatDefenseInput(pressed: boolean): void
	{
		if (!pressed)
		{
			if (this.combatDefenseStartedAt === 0)
			{
				return;
			}
			const heldSeconds = (performance.now() - this.combatDefenseStartedAt) / 1000;
			this.combatDefenseStartedAt = 0;
			if (!this.combatMode || !this.canPlayerFight())
			{
				this.resetCombatAnimation();
				return;
			}
			if (heldSeconds < 0.22)
			{
				this.playCombatAnimation(this.player, 'dodge');
				const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.quaternion);
				const direction = this.combatComboIndex % 2 === 0 ? 1 : -1;
				const velocity = this.player.characterCapsule.body.velocity;
				velocity.x += right.x * direction * 2.4;
				velocity.z += right.z * direction * 2.4;
			}
			else
			{
				this.resetCombatAnimation();
			}
			return;
		}
		if (!this.combatMode || !this.canPlayerFight() || this.combatDefenseStartedAt !== 0)
		{
			return;
		}
		this.combatDefenseStartedAt = performance.now();
		this.combatAnimationSeconds = 0;
		this.playCombatAnimation(this.player, 'block');
	}

	private playCombatAnimation(character: Character, name: string): void
	{
		const clip = THREE.AnimationClip.findByName(character.animations, name);
		if (clip === null || clip.tracks.length === 0)
		{
			return;
		}
		const duration = character.setAnimation(name, 0.06);
		if (character === this.player)
		{
			this.combatAnimationSeconds = duration;
		}
	}

	private updateCombatAnimations(timeStep: number): void
	{
		this.combatAttackCooldown = Math.max(0, this.combatAttackCooldown - timeStep);
		this.combatReactionTimers.forEach((remaining, character) =>
		{
			const next = remaining - timeStep;
			if (next <= 0 || this.world.characters.indexOf(character) === -1)
			{
				this.combatReactionTimers.delete(character);
				if (this.world.characters.indexOf(character) !== -1)
				{
					character.charState.onInputChange();
				}
			}
			else
			{
				this.combatReactionTimers.set(character, next);
			}
		});
		if (this.combatAnimationSeconds <= 0 || this.combatDefenseStartedAt !== 0)
		{
			return;
		}
		this.combatAnimationSeconds = Math.max(0, this.combatAnimationSeconds - timeStep);
		if (this.combatAnimationSeconds === 0 && this.player !== undefined)
		{
			this.resetCombatAnimation();
		}
	}

	private resetCombatAnimation(): void
	{
		this.combatAnimationSeconds = 0;
		if (this.player !== undefined && this.canPlayerFight())
		{
			this.player.charState.onInputChange();
		}
	}

	public refreshIdentity(): void
	{
		this.update(0, 0);
	}

	public getMapPosition(): { x: number; z: number }
	{
		const receiver = this.world.inputManager.inputReceiver;
		const character = receiver instanceof Character ? receiver : this.player;
		if (character === undefined)
		{
			return { x: 64, z: 64 };
		}
		const position = character.getWorldPosition(new THREE.Vector3());
		return { x: position.x, z: position.z };
	}

	public setWaypoint(waypoint: LagosWaypoint | undefined): void
	{
		this.notify(waypoint === undefined ? 'GPS waypoint cleared.' :
			'GPS waypoint set in ' + waypoint.district.replace(/_/g, ' ') + '.');
	}

	public setOpeningSubtitle(speaker: string, line: string, translation: string = ''): void
	{
		this.hud.setSubtitle(speaker, line, translation);
	}

	public openNearbyBillboard(): boolean
	{
		const active = this.world.inputManager.inputReceiver;
		return active instanceof THREE.Object3D &&
			this.world.billboardAdManager !== undefined &&
			this.world.billboardAdManager.tryInteractNearby(active);
	}

	public reportWantedAction(): void
	{
		this.wantedStars = Math.min(MAX_WANTED_STARS, this.wantedStars + 1);
		this.wantedHideSeconds = 0;
		this.wantedUnseenSeconds = 0;
		this.wantedResponseSuppressed = false;
		if (this.player !== undefined)
		{
			this.wantedLastSeenPosition.copy(
				this.player.getWorldPosition(new THREE.Vector3())
			);
		}
		if (this.life !== undefined)
		{
			this.life.setWantedStars(this.wantedStars);
		}
	}

	public reportVehicleTheft(): void
	{
		this.reportWantedAction();
		const receiver = this.world.inputManager.inputReceiver;
		const thief = receiver instanceof Character ? receiver : this.player;
		if (thief !== undefined)
		{
			this.world.lagosPedestrianManager.panicNearby(
				thief.getWorldPosition(new THREE.Vector3()),
				24
			);
		}
		this.notify('Vehicle theft reported — Pepper wanted level increased.');
	}

	public setFlooded(flooded: boolean, position?: THREE.Vector3): void
	{
		this.flooded = flooded;
		this.floodCenter = flooded && position !== undefined ? position.clone() : undefined;
	}

	public notify(message: string, durationMs?: number): void
	{
		this.hud.notify(message, durationMs);
	}

	public setCampaignPrompt(prompt: string): void
	{
		this.hud.setCampaignPrompt(prompt);
	}

	public setStoryDisplay(
		chapter: string,
		mission: string,
		objective: string,
		speaker: string,
		language: string,
		dialogue: string
	): void
	{
		this.hud.setStoryDisplay(chapter, mission, objective, speaker, language, dialogue);
	}

	private initializeAtPlayer(player: Character): void
	{
		this.initialized = true;
		this.player = player;
		this.playerBaseMoveSpeed = player.moveSpeed;
		if (this.life !== undefined)
		{
			this.life.awardLoyaltyMilestone('district-arrival:' + this.world.district, 30);
		}
		this.bodySwapController.register(player, 'Player', true);
		this.world.adCampaignManager.setPlayer(player);
		this.world.lagosStoryController.setPlayer(player);
		if (this.world.dynamicEventDirector !== undefined)
		{
			this.world.dynamicEventDirector.setPlayer(player);
		}
		const playerPosition = player.getWorldPosition(new THREE.Vector3());
		this.world.lagosRegion01.setOrigin(playerPosition);

		if (!this.danfoSpawnExpected)
		{
			this.pendingDanfoPlayer = player;
		}

		this.loadNPCs(player);
	}

	private spawnDanfo(player: Character): DanfoBus | undefined
	{
		if (!this.world.assetLoader.isReady)
		{
			return undefined;
		}
		const playerPosition = player.getWorldPosition(new THREE.Vector3());
		const onThirdMainlandBridge = this.world.district === 'third_mainland_bridge';
		const position = onThirdMainlandBridge ?
			new THREE.Vector3(playerPosition.x, playerPosition.y, playerPosition.z + 16) :
			new THREE.Vector3(playerPosition.x + 16, playerPosition.y, playerPosition.z);

		const groundY = this.world.getGroundY(position.x, position.z, position.y + 3, 8);
		if (groundY === undefined || groundY < -0.05)
		{
			return undefined;
		}

		const danfoModelId = this.world.assetLoader.getLoadedAssetIdByTag(
			'vehicles',
			['danfo', 'bus']
		);
		const bus = new DanfoBus(DanfoBus.createModel(
			danfoModelId === undefined ?
				undefined : this.world.assetLoader.cloneModel(danfoModelId)
		), this);
		bus.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh)
			{
				this.world.smartChunkQueue.registerPersistentResource(mesh.geometry);
				const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
				materials.forEach((material) =>
				{
					this.world.smartChunkQueue.registerPersistentResource(material);
					if ((material instanceof THREE.MeshStandardMaterial ||
						material instanceof THREE.MeshBasicMaterial) && material.map !== null)
					{
						this.world.smartChunkQueue.registerPersistentResource(material.map);
					}
				});
			}
		});
		this.world.graphicsTierManager.registerAdaptiveMaterials(bus);
		position.y = groundY + bus.groundedOriginOffset;
		bus.setPosition(position.x, position.y, position.z);
		bus.thirdPersonCameraRadius = 5.5;
		bus.cameraTargetHeight = 2.2;
		bus.setQuaternion(new THREE.Quaternion().setFromAxisAngle(
			new THREE.Vector3(0, 1, 0),
			onThirdMainlandBridge ? 0 : Math.PI / 2
		));

		bus.spawnPoint = new THREE.Object3D();
		bus.spawnPoint.position.copy(position);
		this.world.add(bus);
		return bus;
	}

	private loadNPCs(player: Character): void
	{
		if (this.npcAssetPaths.length === 0)
		{
			window.setTimeout(() => this.spawnNPCs(undefined, player), 0);
			return;
		}

		this.world.lagosGLBLoader.loadCharacterPool(
			this.npcAssetPaths,
			(gltfs) =>
			{
				this.spawnNPCs(gltfs, player);
			},
			(error) =>
			{
				console.error('Unable to load the Lagos NPC GLB pool.', error);
				this.notify('Custom NPC assets failed to load; using procedural humans.');
				this.spawnNPCs(undefined, player);
			}
		);
	}

	private spawnNPCs(gltfs: GLTF[], player: Character): void
	{
		if (this.world.characters.indexOf(player) === -1)
		{
			console.warn('Lagos NPC initialization was skipped because the player left the world.');
			return;
		}

		this.npcDefinitions.forEach((definition, index) =>
		{
			const model = gltfs === undefined ?
				this.createProceduralCharacter(definition.archetype, index) :
				gltfs[index % gltfs.length];
			const character = this.createNPC(model, definition, player, index);
			this.world.add(character);
			character.setBehaviour(new RandomBehaviour(450));
			this.bodySwapController.register(character, definition.archetype);
		});

		const passengerModel = gltfs === undefined ?
			this.createProceduralCharacter('Danfo Passenger', this.npcDefinitions.length) :
			gltfs[0];
		this.createBusPassenger(passengerModel);
	}

	private createProceduralCharacter(archetype: string, variant: number): CharacterModel
	{
		return {
			scene: createProceduralHuman(archetype, variant),
			animations: createLocomotionClips()
		};
	}

	private createNPC(
		gltf: CharacterModel,
		definition: NPCDefinition,
		player: Character,
		index: number
	): Character
	{
		const scene = SkeletonUtils.clone(gltf.scene);
		const character = new LagosCharacter({
			scene,
			animations: withRequiredCharacterAnimations(gltf.animations)
		});
		this.world.graphicsTierManager.registerAdaptiveMaterials(character);
		const forward = player.getWorldDirection(new THREE.Vector3());
		forward.y = 0;
		forward.normalize();
		const right = new THREE.Vector3(forward.z, 0, -forward.x);
		const position = player.getWorldPosition(new THREE.Vector3())
			.add(right.multiplyScalar(definition.offsetRight))
			.add(forward.multiplyScalar(definition.offsetForward));

		character.name = 'Lagos_' + definition.archetype.replace(/\s+/g, '_');
		character.userData.archetype = definition.archetype;
		character.setPosition(position.x, position.y, position.z);
		character.setOrientation(forward.clone().multiplyScalar(index % 2 === 0 ? 1 : -1), true);
		this.addArchetypeMarker(character, definition.color);
		return character;
	}

	private createBusPassenger(gltf: CharacterModel): void
	{
		const bus = this.world.vehicles.filter((vehicle) => vehicle instanceof DanfoBus)[0] as DanfoBus;
		if (bus === undefined)
		{
			return;
		}

		const scene = SkeletonUtils.clone(gltf.scene);
		const passenger = new LagosCharacter({
			scene,
			animations: withRequiredCharacterAnimations(gltf.animations)
		});
		this.world.graphicsTierManager.registerAdaptiveMaterials(passenger);
		passenger.name = 'Lagos_Danfo_Passenger';
		passenger.userData.archetype = 'Danfo Passenger';
		passenger.userData.busPassenger = true;
		this.world.add(passenger);
		passenger.setPhysicsEnabled(false);

		bus.updateMatrixWorld(true);
		const bench = bus.getObjectByName('Danfo_Paid_Bench_Seat');
		if (bench !== undefined)
		{
			const worldPosition = bench.getWorldPosition(new THREE.Vector3());
			passenger.position.copy(worldPosition);
			bus.attach(passenger);
			passenger.position.set(0.35, 1.15, -0.3);
		}

		this.addArchetypeMarker(passenger, 0xe1b68a);
		this.bodySwapController.register(passenger, 'Danfo Passenger');
	}

	private releaseBusPassenger(character: Character): void
	{
		if (character.userData.busPassenger !== true)
		{
			return;
		}

		const bus = this.world.vehicles.filter((vehicle) => vehicle instanceof DanfoBus)[0] as DanfoBus;
		const step = bus === undefined ? undefined : bus.getObjectByName(DanfoBus.conductorStepName);
		const worldPosition = step === undefined ?
			character.getWorldPosition(new THREE.Vector3()) :
			step.getWorldPosition(new THREE.Vector3());
		worldPosition.y += 0.35;

		this.world.graphicsWorld.attach(character);
		character.position.copy(worldPosition);
		const body = character.characterCapsule.body;
		body.position.set(worldPosition.x, worldPosition.y, worldPosition.z);
		body.interpolatedPosition.copy(body.position);
		if (bus !== undefined)
		{
			body.velocity.copy(bus.collision.velocity);
		}
		character.setPhysicsEnabled(true);
		character.userData.busPassenger = false;
	}

	private addArchetypeMarker(character: Character, color: number): void
	{
		const marker = new THREE.Mesh(
			new THREE.SphereGeometry(0.13, 6, 4),
			new THREE.MeshBasicMaterial({ color })
		);
		marker.position.set(0, 2.15, 0);
		marker.userData.possessableMarker = true;
		character.add(marker);
	}

	private updateWantedPursuit(timeStep: number): void
	{
		if (this.player === undefined)
		{
			return;
		}
		const hidingAtHome = this.wantedStars > 0 &&
			(this.safehouseInside ||
				this.world.constructionManager.isCharacterInsideHome(this.player));
		if (hidingAtHome)
		{
			this.wantedHideSeconds += timeStep;
			if (!this.wantedResponseSuppressed)
			{
				this.world.lagosTrafficManager.setPoliceResponse(0);
				this.pursuitResponseStars = this.wantedStars;
				this.wantedResponseSuppressed = true;
				this.world.characters.filter((character) =>
					character.userData.archetype === 'Police' &&
					character.behaviour instanceof LagosPolicePursuit
				).forEach((character) =>
				{
					character.setBehaviour(new RandomBehaviour(450));
				});
			}
			if (this.wantedHideSeconds >= 20)
			{
				this.wantedHideSeconds = 0;
				this.wantedStars = Math.max(0, this.wantedStars - 1);
				if (this.life !== undefined)
				{
					this.life.setWantedStars(this.wantedStars);
				}
				this.notify(this.wantedStars === 0 ?
					'You laid low at home. Pepper wanted level cleared.' :
					'You laid low at home. Pepper wanted level: ' + this.wantedStars + '/5.');
				if (this.wantedStars === 0)
				{
					this.wantedResponseSuppressed = false;
					this.pursuitResponseStars = -1;
				}
			}
			return;
		}
		this.wantedHideSeconds = 0;
		if (this.wantedResponseSuppressed)
		{
			this.wantedResponseSuppressed = false;
			this.pursuitResponseStars = -1;
		}
		if (this.wantedStars > 0)
		{
			const playerPosition = this.player.getWorldPosition(new THREE.Vector3());
			const walkingOfficerSight = this.world.characters.some((character) =>
				character.userData.archetype === 'Police' &&
				character.userData.archetype !== undefined &&
				character.getWorldPosition(new THREE.Vector3())
					.distanceToSquared(playerPosition) <= 38 * 38
			);
			const pursuingVehicleSight = this.world.vehicles.some((vehicle) =>
				vehicle.userData.policePursuit === true &&
				vehicle.getWorldPosition(new THREE.Vector3())
					.distanceToSquared(playerPosition) <= 55 * 55
			);
			const hasPoliceSight = walkingOfficerSight || pursuingVehicleSight;
			this.world.characters.filter((character) =>
				character.userData.archetype === 'Police' &&
				character.behaviour instanceof LagosPolicePursuit
			).forEach((character) =>
			{
				const pursuit = character.behaviour as LagosPolicePursuit;
				if (hasPoliceSight)
				{
					pursuit.clearSearchPosition();
				}
				else
				{
					pursuit.setSearchPosition(this.wantedLastSeenPosition);
				}
			});
			if (hasPoliceSight)
			{
				this.wantedUnseenSeconds = 0;
				this.wantedLastSeenPosition.copy(playerPosition);
			}
			else
			{
				this.wantedUnseenSeconds += timeStep;
				const cooldownSeconds = Math.max(24, 42 - this.wantedStars * 4);
				if (this.wantedUnseenSeconds >= cooldownSeconds)
				{
					this.wantedUnseenSeconds = 0;
					this.wantedStars = Math.max(0, this.wantedStars - 1);
					if (this.life !== undefined)
					{
						this.life.setWantedStars(this.wantedStars);
					}
					this.notify(this.wantedStars === 0 ?
						'You broke contact with Lagos Police. Heat cleared.' :
						'You broke contact with Lagos Police. Heat: ' +
							this.wantedStars + '/5.');
					if (this.wantedStars === 0)
					{
						this.wantedResponseSuppressed = false;
						this.pursuitResponseStars = -1;
						this.world.lagosTrafficManager.setPoliceResponse(0);
					}
				}
			}
		}
		if (this.pursuitResponseStars !== this.wantedStars)
		{
			this.pursuitResponseStars = this.wantedStars;
			this.world.lagosTrafficManager.setPoliceResponse(this.wantedStars, this.player);
		}
		if (this.wantedStars === 0)
		{
			this.world.characters.filter((character) =>
				character.userData.archetype === 'Police' &&
				character.behaviour instanceof LagosPolicePursuit
			).forEach((character) =>
			{
				character.setBehaviour(new RandomBehaviour(450));
			});
			return;
		}

		const police = this.world.characters.filter((character) =>
			character.userData.archetype === 'Police'
		)[0];
		if (police === undefined || this.world.inputManager.inputReceiver === police)
		{
			return;
		}

		if (!(police.behaviour instanceof LagosPolicePursuit))
		{
			police.setBehaviour(new LagosPolicePursuit(
				this.player,
				this.world.lagosTrafficManager
			));
		}
		const nearbyPursuingOfficer = this.world.characters.filter((character) =>
			character.userData.archetype === 'Police' &&
			character.behaviour instanceof LagosPolicePursuit
		).some((officer) =>
			officer.getWorldPosition(new THREE.Vector3())
				.distanceTo(this.player.getWorldPosition(new THREE.Vector3())) <= 2.6
		);
		if (!this.inCourt && !this.inPrison && nearbyPursuingOfficer &&
			this.world.inputManager.inputReceiver === this.player &&
			this.player.controlledObject === undefined)
		{
			this.beginCourtTrial();
		}
	}

	private refreshRadarContacts(playerPosition: THREE.Vector3): void
	{
		const contacts: LagosRadarContact[] = [];
		this.world.vehicles.forEach((vehicle) =>
		{
			if (vehicle instanceof DanfoBus)
			{
				const position = vehicle.getWorldPosition(this.radarTargetPosition);
				contacts.push({ x: position.x, z: position.z, type: 'danfo' });
				if (this.world.lagosStoryController.getActiveTrigger() === 'danfo_fare_paid' ||
					this.world.lagosStoryController.getActiveTrigger() === 'rear_bumper_hitch')
				{
					contacts.push({ x: position.x, z: position.z, type: 'mission' });
				}
			}
		});
		if (this.world.constructionManager !== undefined)
		{
			this.world.constructionManager.getRadarPositions().forEach((position) =>
			{
				if (position.distanceToSquared(playerPosition) <= 3600)
				{
					contacts.push({ x: position.x, z: position.z, type: 'plot' });
				}
			});
		}
		if (this.world.streetLifeAndStory !== undefined)
		{
			this.world.streetLifeAndStory.getRadarContacts().forEach((contact) =>
			{
				const dx = contact.x - playerPosition.x;
				const dz = contact.z - playerPosition.z;
				if (dx * dx + dz * dz <= 3600)
				{
					contacts.push(contact);
				}
			});
		}
		if (this.world.dynamicEventDirector !== undefined)
		{
			this.world.dynamicEventDirector.getRadarContacts().forEach((contact) =>
			{
				const dx = contact.x - playerPosition.x;
				const dz = contact.z - playerPosition.z;
				if (dx * dx + dz * dz <= 3600)
				{
					contacts.push(contact);
				}
			});
		}
		this.radarContacts = contacts;
	}

	private getNearbyVehiclePrompt(character: Character): string
	{
		if (character === undefined || this.world.inputManager.inputReceiver !== character ||
			character.controlledObject !== undefined)
		{
			return '';
		}
		const playerPosition = character.getWorldPosition(this.radarPosition);
		let prompt = '';
		let nearestDistance = 4;
		this.world.vehicles.forEach((vehicle) =>
		{
			if (vehicle instanceof KekeNapep)
			{
				const driverSeat = vehicle.seats.filter(
					(seat) => seat.type === SeatType.Driver
				)[0];
				const points: Array<{ name: string; label: string }> = [];
				if (driverSeat !== undefined && driverSeat.occupiedBy === null)
				{
					points.push({ name: 'Keke_Driver_Entry', label: '[F] Drive Keke' });
				}
				vehicle.getPassengerSeats().forEach((seat) =>
				{
					if (seat.type !== SeatType.Passenger || seat.occupiedBy !== null)
					{
						return;
					}
					const side = seat.seatPointObject.name.indexOf('Left') >= 0 ?
						'Left' : 'Right';
					points.push({
						name: 'Keke_Passenger_' + side + '_Entry',
						label: '[G] Ride Keke ₦' + KekeNapep.fare
					});
				});
				points.forEach((point) =>
				{
					const marker = vehicle.getObjectByName(point.name);
					if (marker === undefined)
					{
						return;
					}
					const position = marker.getWorldPosition(this.radarTargetPosition);
					const distance = position.distanceTo(playerPosition);
					if (distance <= nearestDistance)
					{
						prompt = point.label;
						nearestDistance = distance;
					}
				});
				return;
			}
			if (!(vehicle instanceof DanfoBus))
			{
				return;
			}
			const points = [
				{ name: 'Danfo_Driver_Entry', label: '[F] Drive' },
				{ name: 'Danfo_Bench_Entry', label: '[G] Board Danfo ₦400' },
				{ name: DanfoBus.conductorStepName, label: '[E] Conductor step' },
				{ name: DanfoBus.rearHitchName, label: '[E] Hitch' }
			];
			points.forEach((point) =>
			{
				const marker = vehicle.getObjectByName(point.name);
				if (marker === undefined)
				{
					return;
				}
				const position = marker.getWorldPosition(this.radarTargetPosition);
				const distance = position.distanceTo(playerPosition);
				if (distance <= nearestDistance)
				{
					prompt = point.label;
					nearestDistance = distance;
				}
			});
		});
		return prompt;
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}
		if (this.inCourt || this.inPrison)
		{
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		if (event.code === 'KeyN' && this.tryToggleSafehouseRoom(event))
		{
			return;
		}
		if (event.code === 'KeyC' && this.tryPlantEvidence(event))
		{
			return;
		}
		if (event.code === 'KeyG' && this.tryOpenNearbyFoodShop(event))
		{
			return;
		}
		if (event.code !== 'KeyE')
		{
			return;
		}
		const activeCharacter = this.world.inputManager.inputReceiver;
		if (activeCharacter instanceof Character &&
			this.world.dynamicEventDirector !== undefined &&
			this.world.dynamicEventDirector.tryInteract(event))
		{
			return;
		}
		if (activeCharacter instanceof THREE.Object3D &&
			this.world.billboardAdManager !== undefined &&
			this.world.billboardAdManager.tryInteractNearby(activeCharacter))
		{
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		if (activeCharacter !== this.player)
		{
			return;
		}
		if (this.world.adCampaignManager.tryInteractNearby(this.player))
		{
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}

		if (this.hitch !== undefined)
		{
			event.preventDefault();
			this.detachFromBus(false);
			return;
		}

		if (this.player === undefined || this.player.controlledObject !== undefined)
		{
			return;
		}

		if (this.tryStartRobbery(event))
		{
			return;
		}

		const zone = this.findNearbyBoardingZone();
		if (zone !== undefined)
		{
			event.preventDefault();
			this.attachToBus(zone.bus, zone.marker, zone.type);
			return;
		}
		this.tryPickpocket(event);
	}

	private tryToggleSafehouseRoom(event: KeyboardEvent): boolean
	{
		if (this.world.district !== 'maryland' || this.safehouseRoom === undefined ||
			this.player === undefined ||
			this.world.inputManager.inputReceiver !== this.player ||
			this.player.controlledObject !== undefined)
		{
			return false;
		}

		if (this.safehouseInside)
		{
			if (this.safehouseReturnPosition === undefined)
			{
				throw new Error('The Maryland safehouse exit position is unavailable.');
			}
			this.player.setPosition(
				this.safehouseReturnPosition.x,
				this.safehouseReturnPosition.y,
				this.safehouseReturnPosition.z
			);
			this.player.resetVelocity();
			this.safehouseInside = false;
			this.safehouseReturnPosition = undefined;
			this.notify('You stepped outside the Maryland safehouse.');
		}
		else
		{
			const position = this.player.getWorldPosition(new THREE.Vector3());
			if (!this.safehouseRoom.isNearEntrance(position))
			{
				return false;
			}
			this.safehouseReturnPosition = position.clone();
			this.player.setPosition(
				this.safehouseRoom.interiorPosition.x,
				this.safehouseRoom.interiorPosition.y,
				this.safehouseRoom.interiorPosition.z
			);
			this.player.resetVelocity();
			this.safehouseInside = true;
			this.notify('You entered the Maryland safehouse. Press N to leave.');
		}

		event.preventDefault();
		event.stopImmediatePropagation();
		return true;
	}

	private getSafehouseRoomPrompt(position: THREE.Vector3): string
	{
		if (this.safehouseRoom === undefined)
		{
			return '';
		}
		if (this.safehouseInside)
		{
			return '[N] Leave Maryland safehouse room';
		}
		return this.safehouseRoom.isNearEntrance(position) ?
			'[N] Enter Maryland safehouse room' : '';
	}

	private readonly onRepairKeyDown = (event: KeyboardEvent): void =>
	{
		if (event.code === 'KeyT' && !event.repeat &&
			!this.isTypingTarget(event.target) &&
			this.world.district === 'maryland' &&
			this.sliceSave.marylandTurfPassPaid !== true &&
			!this.inCourt && !this.inPrison && this.player !== undefined &&
			this.world.inputManager.inputReceiver === this.player &&
			this.player.controlledObject === undefined &&
			(this.world.smartphone === undefined || !this.world.smartphone.isOpen()) &&
			(this.world.pauseMenu === undefined || !this.world.pauseMenu.isOpen()))
		{
			const position = this.player.getWorldPosition(new THREE.Vector3());
			if (this.world.lagosTrafficManager.getRepairableVehicle(position, 4.5) !== undefined)
			{
				event.preventDefault();
				event.stopImmediatePropagation();
				this.payMarylandTurfPass();
				return;
			}
		}

		if (event.code !== 'KeyJ' || event.repeat || this.isTypingTarget(event.target) ||
			this.inCourt || this.inPrison || this.player === undefined ||
			this.world.inputManager.inputReceiver !== this.player ||
			this.player.controlledObject !== undefined ||
			(this.world.smartphone !== undefined && this.world.smartphone.isOpen()) ||
			(this.world.pauseMenu !== undefined && this.world.pauseMenu.isOpen()))
		{
			return;
		}

		const position = this.player.getWorldPosition(new THREE.Vector3());
		const vehicle = this.world.lagosTrafficManager.getRepairableVehicle(position, 4.5);
		if (vehicle === undefined)
		{
			return;
		}

		event.preventDefault();
		event.stopImmediatePropagation();
		this.repairKeyHeld = true;
		this.activeVehicleRepair = { vehicle, elapsed: 0 };
		this.notify('Repair started. Stay beside the stalled Danfo or Keke and hold J.');
	};

	private readonly onRepairKeyUp = (event: KeyboardEvent): void =>
	{
		if (event.code !== 'KeyJ' || !this.repairKeyHeld)
		{
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		this.repairKeyHeld = false;
	};

	private updateVehicleRepair(timeStep: number): void
	{
		const canRepair = this.player !== undefined &&
			this.world.inputManager.inputReceiver === this.player &&
			this.player.controlledObject === undefined &&
			!this.inCourt && !this.inPrison &&
			(this.world.smartphone === undefined || !this.world.smartphone.isOpen()) &&
			(this.world.pauseMenu === undefined || !this.world.pauseMenu.isOpen());
		const position = canRepair ?
			this.player.getWorldPosition(new THREE.Vector3()) : undefined;
		const nearbyVehicle = position === undefined ? undefined :
			this.world.lagosTrafficManager.getRepairableVehicle(position, 4.5);
		const repair = this.activeVehicleRepair;

		if (repair !== undefined)
		{
			if (!this.repairKeyHeld || nearbyVehicle !== repair.vehicle)
			{
				this.activeVehicleRepair = undefined;
				if (this.repairKeyHeld)
				{
					this.repairKeyHeld = false;
					this.notify('Repair interrupted. Stay beside the stalled vehicle.');
				}
			}
			else
			{
				repair.elapsed += timeStep;
				const progress = Math.min(100, Math.floor(repair.elapsed / 4 * 100));
				this.setInteractionPrompt(
					'Roadside repair · ' + progress + '% · keep holding J',
					'repair'
				);
				if (repair.elapsed >= 4)
				{
					const repaired = this.world.lagosTrafficManager.repairTrafficVehicle(
						repair.vehicle
					);
					this.activeVehicleRepair = undefined;
					this.repairKeyHeld = false;
					if (repaired)
					{
						const reward = this.world.district === 'maryland' ?
							getMarylandRepairPayout(this.sliceSave.marylandTurfPassPaid === true) :
							850;
						if (this.life !== undefined)
						{
							this.life.earn(reward);
							this.life.saveProgress();
						}
						else
						{
							this.fallbackWallet += reward;
						}
						this.saveMarylandWallet();
						const turfCut = this.world.district === 'maryland' &&
							this.sliceSave.marylandTurfPassPaid !== true ?
							' · ₦200 corner-boss cut' : '';
						this.notify(
							'Danfo don start! Roadside repair earned ₦' + reward + turfCut + '.'
						);
					}
				}
				return;
			}
		}

		this.setInteractionPrompt(
			nearbyVehicle === undefined ? '' :
				'[J] Hold to sell-fix stalled ' +
					(nearbyVehicle instanceof KekeNapep ? 'Keke' : 'Danfo') +
					(this.world.district === 'maryland' &&
						this.sliceSave.marylandTurfPassPaid !== true ?
						' · [T] Pay ₦' + MARYLAND_TURF_PASS_COST_NGN.toLocaleString() +
							' corner-boss pass' : ''),
			'repair'
		);
	}

	private payMarylandTurfPass(): void
	{
		if (this.wallet < MARYLAND_TURF_PASS_COST_NGN)
		{
			this.notify(
				'The corner-boss pass costs ₦' +
				MARYLAND_TURF_PASS_COST_NGN.toLocaleString() + '.'
			);
			return;
		}
		if (this.life !== undefined)
		{
			if (!this.life.spend(MARYLAND_TURF_PASS_COST_NGN))
			{
				this.notify(
					'You need ₦' + MARYLAND_TURF_PASS_COST_NGN.toLocaleString() +
					' for the corner-boss pass.'
				);
				return;
			}
		}
		else
		{
			this.fallbackWallet -= MARYLAND_TURF_PASS_COST_NGN;
		}
		this.sliceSave = { ...this.sliceSave, marylandTurfPassPaid: true };
		this.saveMarylandWallet();
		this.notify('Corner-boss pass paid. Future Danfo/Keke repairs pay ₦850.');
	}

	private tryPlantEvidence(event: KeyboardEvent): boolean
	{
		const target = this.getPlantableEvidenceTarget();
		if (target === undefined)
		{
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		target.userData.plantedEvidence = true;
		this.plantedEvidenceTarget = target;
		this.setInteractionPrompt('', 'evidence');
		this.notify(
			'An evidence marker was planted on ' +
			(target.userData.archetype || 'a resident') +
			'. Open P > Phone Tip-Off to report it.'
		);
		this.world.lagosStoryController.onGameplayEvent('evidence_planted');
		return true;
	}

	private getPlantableEvidenceTarget(): Character | undefined
	{
		if (this.player === undefined ||
			this.world.inputManager.inputReceiver !== this.player ||
			this.player.controlledObject !== undefined ||
			(this.world.smartphone !== undefined && this.world.smartphone.isOpen()) ||
			(this.world.pauseMenu !== undefined && this.world.pauseMenu.isOpen()) ||
			this.plantedEvidenceTarget !== undefined)
		{
			return undefined;
		}
		const target = this.bodySwapController.getTarget(this.player, 3.2);
		if (target === undefined)
		{
			return undefined;
		}
		const archetype = String(target.userData.archetype || '');
		return archetype.indexOf('Police') !== -1 ||
			archetype.indexOf('LASTMA') !== -1 ?
			undefined :
			target;
	}

	private findNearbyBoardingZone(): { bus: DanfoBus; marker: THREE.Object3D; type: string }
	{
		let nearest: { bus: DanfoBus; marker: THREE.Object3D; type: string };
		let nearestDistance = 3.5;
		const playerPosition = this.player.getWorldPosition(new THREE.Vector3());

		this.world.vehicles.forEach((vehicle) =>
		{
			if (!(vehicle instanceof DanfoBus))
			{
				return;
			}

			const zones = [
				{ name: DanfoBus.conductorStepName, type: 'conductor step' },
				{ name: DanfoBus.rearHitchName, type: 'rear bumper' }
			];
			zones.forEach((zone) =>
			{
				const marker = vehicle.getObjectByName(zone.name);
				if (marker === undefined)
				{
					return;
				}

				const position = marker.getWorldPosition(new THREE.Vector3());
				const distance = position.distanceTo(playerPosition);
				if (distance < nearestDistance)
				{
					nearest = { bus: vehicle, marker, type: zone.type };
					nearestDistance = distance;
				}
			});
		});

		return nearest;
	}

	private attachToBus(bus: DanfoBus, marker: THREE.Object3D, type: string): void
	{
		const localPosition = bus.worldToLocal(marker.getWorldPosition(new THREE.Vector3()));
		const character = this.player;
		character.setPhysicsEnabled(false);
		bus.attach(character);
		character.position.copy(localPosition);
		character.position.y += 0.45;
		character.rotation.set(0, 0, 0);
		this.hitch = { character, bus, grip: 100 };

		if (type === 'rear bumper')
		{
			this.reportWantedAction();
			this.world.lagosStoryController.onGameplayEvent('rear_bumper_hitch');
			this.notify('Rear-bumper hitching spotted: Wanted +1.');
		}
		else
		{
			this.notify('Holding the Danfo conductor step. Press E to let go.');
		}
	}

	private tryStartRobbery(event: KeyboardEvent): boolean
	{
		if (this.activeRobbery !== undefined || this.player === undefined)
		{
			return false;
		}
		const position = this.player.getWorldPosition(new THREE.Vector3());
		const site = this.world.realLagosChunkBuilder.getNearbyRobberySite(
			position.x,
			position.z,
			3.5
		);
		if (site === undefined)
		{
			return false;
		}

		if ((this.robberyCooldowns[site.id] || 0) > Date.now())
		{
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();

		this.activeRobbery = {
			site,
			duration: site.kind === 'bank' ? 7 : site.kind === 'atm' ? 5 : 4,
			elapsed: 0
		};
		this.reportWantedAction();
		this.world.lagosPedestrianManager.panicNearby(position, 24);
		this.notify('Threat raised at ' + site.name + ' — stay close to finish the cash grab.');
		return true;
	}

	private updateRobbery(timeStep: number): void
	{
		this.robberyPromptSeconds -= timeStep;
		Object.keys(this.robberyCooldowns).forEach((siteId) =>
		{
			if (this.robberyCooldowns[siteId] <= Date.now())
			{
				delete this.robberyCooldowns[siteId];
			}
		});

		if (this.activeRobbery !== undefined)
		{
			const position = this.player.getWorldPosition(new THREE.Vector3());
			if (this.getRobberySiteDistance(this.activeRobbery.site, position) > 12 ||
				this.player.controlledObject !== undefined ||
				this.world.inputManager.inputReceiver !== this.player)
			{
				this.activeRobbery = undefined;
				this.setInteractionPrompt('', 'robbery');
				this.notify('Cash grab interrupted — you left the business.');
				return;
			}

			this.activeRobbery.elapsed += timeStep;
			const percent = Math.min(100, Math.floor(
				this.activeRobbery.elapsed / this.activeRobbery.duration * 100
			));
			this.setInteractionPrompt('Cash grab [' + percent + '%] — stay nearby', 'robbery');
			if (this.activeRobbery.elapsed >= this.activeRobbery.duration)
			{
				const robbery = this.activeRobbery;
				const reward = robbery.site.kind === 'bank' ? 1200 :
					robbery.site.kind === 'atm' ? 700 :
						robbery.site.kind === 'pos' ? 350 : 600;
				if (this.life !== undefined)
				{
					this.life.earn(reward);
				}
				else
				{
					this.fallbackWallet += reward;
				}
				this.saveMarylandWallet();
				this.robberyCooldowns[robbery.site.id] = Date.now() + 120000;
				this.activeRobbery = undefined;
				this.setInteractionPrompt('', 'robbery');
				this.notify('Cash grab complete: ₦' + reward + '. Pepper wanted stars: ' +
					this.wantedStars + '/5.');
			}
			return;
		}

		if (this.robberyPromptSeconds > 0 || this.player === undefined ||
			this.world.inputManager.inputReceiver !== this.player ||
			this.player.controlledObject !== undefined)
		{
			if (this.player === undefined || this.world.inputManager.inputReceiver !== this.player)
			{
				this.setInteractionPrompt('', 'robbery');
			}
			return;
		}

		this.robberyPromptSeconds = 0.25;
		const position = this.player.getWorldPosition(new THREE.Vector3());
		const site = this.world.realLagosChunkBuilder.getNearbyRobberySite(
			position.x,
			position.z,
			3.5
		);
		if (site === undefined || (this.robberyCooldowns[site.id] || 0) > Date.now())
		{
			const target = this.getNearbyPickpocketTarget(position, 2.5);
			this.setInteractionPrompt(target === undefined ? '' :
				'[E] Pickpocket / snatch from ' + target.userData.archetype, 'robbery');
			return;
		}
		const typeName = site.kind === 'bank' ? 'Bank' :
			site.kind === 'atm' ? 'ATM booth' :
				site.kind === 'pos' ? 'POS kiosk' : 'Shop';
		const foodPrompt = site.kind === 'shop' && this.world.streetLifeAndStory !== undefined ?
			'  ·  [G] Buy food / drinks' : '';
		this.setInteractionPrompt('[E] Threaten ' + typeName + ': ' + site.name + foodPrompt, 'robbery');
	}

	private tryOpenNearbyFoodShop(event: KeyboardEvent): boolean
	{
		if (this.player === undefined || this.player.controlledObject !== undefined ||
			this.world.inputManager.inputReceiver !== this.player ||
			this.world.streetLifeAndStory === undefined)
		{
			return false;
		}
		const position = this.player.getWorldPosition(new THREE.Vector3());
		const site = this.world.realLagosChunkBuilder.getNearbyRobberySite(
			position.x,
			position.z,
			3.5
		);
		if (site === undefined || site.kind !== 'shop')
		{
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		this.world.streetLifeAndStory.openNearbyFoodMenu();
		return true;
	}

	private tryPickpocket(event: KeyboardEvent): boolean
	{
		const position = this.player.getWorldPosition(new THREE.Vector3());
		const target = this.getNearbyPickpocketTarget(position, 2.5);
		if (target === undefined)
		{
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		target.userData.pickpocketCooldownUntil = Date.now() + 90000;
		this.reportWantedAction();
		if (this.life !== undefined)
		{
			this.life.earn(150);
		}
		else
		{
			this.fallbackWallet += 150;
		}
		this.saveMarylandWallet();
		this.world.lagosPedestrianManager.panicNearby(position, 24);
		this.notify('Street theft complete: ₦150. Pepper wanted stars: ' +
			this.wantedStars + '/5.');
		return true;
	}

	private getNearbyPickpocketTarget(
		position: THREE.Vector3,
		maxDistance: number
	): Character | undefined
	{
		let nearest: Character | undefined;
		let nearestDistance = maxDistance;
		this.world.characters.forEach((character) =>
		{
			const archetype = character.userData.archetype;
			if (character === this.player || typeof archetype !== 'string' ||
				archetype === 'Player' || archetype.indexOf('Police') !== -1 ||
				archetype.indexOf('Driver') !== -1 || character.userData.busPassenger === true ||
				character.occupyingSeat !== null ||
				Number(character.userData.pickpocketCooldownUntil) > Date.now())
			{
				return;
			}
			const distance = character.getWorldPosition(new THREE.Vector3()).distanceTo(position);
			if (distance < nearestDistance)
			{
				nearest = character;
				nearestDistance = distance;
			}
		});
		return nearest;
	}

	private getRobberySiteDistance(
		site: LagosRobberySite,
		position: THREE.Vector3
	): number
	{
		const dx = Math.max(0, Math.abs(position.x - site.position.x) - site.width * 0.5);
		const dz = Math.max(0, Math.abs(position.z - site.position.z) - site.depth * 0.5);
		return Math.sqrt(dx * dx + dz * dz);
	}

	private updateGrip(timeStep: number): void
	{
		const speed = this.hitch.bus.collision.velocity.length();
		this.hitch.grip = Math.max(0, this.hitch.grip - timeStep * (4 + speed * 0.35));
		if (this.hitch.grip === 0)
		{
			this.detachFromBus(true);
		}
	}

	private updatePlayerCrashTracking(timeStep: number): void
	{
		this.crashCooldownSeconds = Math.max(0, this.crashCooldownSeconds - timeStep);
		const receiver = this.world.inputManager.inputReceiver;
		let vehicle: Vehicle | undefined;
		if (receiver instanceof Vehicle)
		{
			vehicle = receiver;
		}
		else if (receiver instanceof Character)
		{
			const seatVehicle = receiver.occupyingSeat?.vehicle;
			if (seatVehicle instanceof Vehicle)
			{
				vehicle = seatVehicle;
			}
			else if (receiver.controlledObject instanceof Vehicle)
			{
				vehicle = receiver.controlledObject;
			}
		}
		if (vehicle === undefined && this.hitch !== undefined)
		{
			vehicle = this.hitch.bus;
		}
		if (vehicle === this.trackedCrashVehicle)
		{
			return;
		}
		if (this.trackedCrashVehicle !== undefined)
		{
			this.trackedCrashVehicle.collision.removeEventListener(
				'collide',
				this.onPlayerVehicleCollision
			);
		}
		this.trackedCrashVehicle = vehicle;
		if (vehicle !== undefined)
		{
			vehicle.collision.addEventListener('collide', this.onPlayerVehicleCollision);
		}
	}

	private isInFloodZone(position: THREE.Vector3): boolean
	{
		if (!this.flooded)
		{
			return false;
		}
		if (this.floodCenter === undefined)
		{
			return true;
		}
		const dx = position.x - this.floodCenter.x;
		const dz = position.z - this.floodCenter.z;
		return dx * dx + dz * dz <= 13 * 13;
	}

	private detachFromBus(fell: boolean): void
	{
		const hitch = this.hitch;
		if (hitch === undefined)
		{
			return;
		}

		const character = hitch.character;
		const body = character.characterCapsule.body;
		const worldPosition = character.getWorldPosition(new THREE.Vector3());
		this.world.graphicsWorld.attach(character);
		character.position.copy(worldPosition);
		body.position.set(worldPosition.x, worldPosition.y, worldPosition.z);
		body.interpolatedPosition.copy(body.position);
		body.velocity.set(
			hitch.bus.collision.velocity.x,
			hitch.bus.collision.velocity.y + (fell ? -3 : 0),
			hitch.bus.collision.velocity.z
		);
		character.setPhysicsEnabled(true);
		this.hitch = undefined;
		this.notify(fell ? 'Grip lost — you fell from the Danfo.' : 'You let go of the Danfo.');
		if (fell)
		{
			this.applyInjury(35, 'Danfo fall');
		}
	}

	public applyInjury(amount: number, source: string): void
	{
		if (this.life === undefined)
		{
			return;
		}
		this.life.applyInjury(amount);
		if (this.life.health <= 0)
		{
			this.life.addMedicalDebt(2500);
			this.life.restoreHealth(65);
			this.notify(
				'You wake at a Public Clinic after ' + source +
				' · treatment billed ₦2,500. Chemists and clinics can treat injuries.'
			);
			return;
		}
		this.notify(source + ' caused an injury · health ' +
			Math.round(this.life.health) + '/100.');
	}

	private beginCourtTrial(): void
	{
		this.inCourt = true;
		this.arrestedWantedStars = this.wantedStars;
		this.justicePreviousTimeScale = this.world.timeScaleTarget > 0.05 ?
			this.world.timeScaleTarget : 1;
		this.wantedStars = 0;
		this.pursuitResponseStars = -1;
		this.wantedResponseSuppressed = false;
		this.world.lagosTrafficManager.setPoliceResponse(0);
		if (this.life !== undefined)
		{
			this.life.setWantedStars(0);
		}
		this.world.inputManager.setInputReceiver(this.world.cameraOperator);
		this.world.setTimeScale(0);
		this.showCourtPanel();
	}

	private showCourtPanel(): void
	{
		this.createJusticePanel(
			'LOCAL COURT · CASE HEARING',
			'You were arrested with ' + this.arrestedWantedStars +
				' wanted star(s). Choose how to answer the charge.'
		);
		if (this.plantedEvidenceTarget !== undefined)
		{
			this.addJusticeButton('Present planted evidence · contest the charge', () =>
			{
				delete this.plantedEvidenceTarget.userData.plantedEvidence;
				this.plantedEvidenceTarget = undefined;
				this.resolveCourt('Evidence was accepted. The charge is dismissed.');
			});
		}
		this.addJusticeButton('Contest charge · reputation and wanted level affect the ruling', () =>
		{
			const standing = this.life === undefined ? 0 :
				this.life.charisma + this.life.respect;
			if (this.arrestedWantedStars <= 2 || standing >= this.arrestedWantedStars * 3)
			{
				this.resolveCourt('The court dismissed the charge after your defence.');
			}
			else
			{
				this.startPrisonSentence();
			}
		});
		this.addJusticeButton('Attempt jury tampering · ₦25,000', () =>
		{
			if (!this.spendWallet(25000))
			{
				this.notify('You need ₦25,000 to attempt jury tampering.');
				return;
			}
			this.resolveCourt('The jury was compromised. The case is dismissed.');
		});
		this.addJusticeButton('Bribe the arresting officer · ₦15,000', () =>
		{
			if (!this.spendWallet(15000))
			{
				this.notify('You need ₦15,000 to attempt an officer bribe.');
				return;
			}
			this.resolveCourt('The officer accepted a bribe. You were released.');
		});
		this.addJusticeButton('Plead guilty · serve sentence', () =>
			this.startPrisonSentence()
		);
	}

	private startPrisonSentence(): void
	{
		this.inCourt = false;
		this.inPrison = true;
		this.prisonSeconds = 25 + this.arrestedWantedStars * 12;
		this.world.setTimeScale(1);
		this.createJusticePanel(
			'DETENTION · KIRIKIRI HOLDING PERIOD',
			'Sentence remaining: ' + Math.ceil(this.prisonSeconds) +
				' seconds. Bail and an escape attempt are available.'
		);
		this.addJusticeButton('Pay bail · ₦25,000', () =>
		{
			if (!this.spendWallet(25000))
			{
				this.notify('You need ₦25,000 to post bail.');
				return;
			}
			this.releaseFromJustice('Bail posted. You are out, but the case stays on your record.');
		});
		this.addJusticeButton('Attempt the escape route', () =>
		{
			const standing = this.life === undefined ? 0 :
				this.life.charisma + this.life.respect;
			if (standing >= 3)
			{
				this.wantedStars = Math.min(MAX_WANTED_STARS, 2);
				if (this.life !== undefined)
				{
					this.life.setWantedStars(this.wantedStars);
				}
				this.releaseFromJustice('Escape route worked. Police are searching again.');
			}
			else
			{
				this.prisonSeconds += 20;
				this.createJusticePanel(
					'ESCAPE ATTEMPT FAILED',
					'The route was blocked. 20 seconds were added to your sentence.'
				);
				this.addPrisonActions();
			}
		});
	}

	private addPrisonActions(): void
	{
		this.addJusticeButton('Pay bail · ₦25,000', () =>
		{
			if (!this.spendWallet(25000))
			{
				this.notify('You need ₦25,000 to post bail.');
				return;
			}
			this.releaseFromJustice('Bail posted. You are out, but the case stays on your record.');
		});
		this.addJusticeButton('Attempt the escape route', () =>
		{
			const standing = this.life === undefined ? 0 :
				this.life.charisma + this.life.respect;
			if (standing >= 3)
			{
				this.wantedStars = Math.min(MAX_WANTED_STARS, 2);
				if (this.life !== undefined)
				{
					this.life.setWantedStars(this.wantedStars);
				}
				this.releaseFromJustice('Escape route worked. Police are searching again.');
			}
			else
			{
				this.prisonSeconds += 20;
				this.notify('Escape failed. 20 seconds were added to the sentence.');
			}
		});
	}

	private updateJustice(unscaledTimeStep: number): void
	{
		if (!this.inPrison)
		{
			return;
		}
		this.prisonSeconds = Math.max(0, this.prisonSeconds - unscaledTimeStep);
		if (this.prisonSeconds <= 0)
		{
			this.releaseFromJustice('Time served. You have been released from detention.');
			return;
		}
		if (this.justiceDetail !== undefined)
		{
			this.justiceDetail.textContent =
				'Sentence remaining: ' + Math.ceil(this.prisonSeconds) +
				' seconds. Bail and an escape attempt are available.';
		}
	}

	private resolveCourt(message: string): void
	{
		this.inCourt = false;
		this.releaseFromJustice(message);
	}

	private releaseFromJustice(message: string): void
	{
		this.inCourt = false;
		this.inPrison = false;
		this.prisonSeconds = 0;
		if (this.justicePanel !== undefined)
		{
			this.justicePanel.style.display = 'none';
		}
		this.world.setTimeScale(this.justicePreviousTimeScale);
		if (this.player !== undefined)
		{
			this.world.inputManager.setInputReceiver(this.player);
		}
		this.notify(message);
	}

	private createJusticePanel(title: string, detail: string): void
	{
		if (this.justicePanel === undefined)
		{
			this.justicePanel = document.createElement('div');
			this.justicePanel.style.cssText =
				'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20000;' +
				'width:min(440px,calc(100vw - 28px));padding:20px;box-sizing:border-box;' +
				'color:#f5f0e8;background:rgba(15,20,24,.97);border:1px solid rgba(220,185,112,.8);' +
				'border-radius:8px;box-shadow:0 20px 70px rgba(0,0,0,.7);font:13px/1.5 Arial,sans-serif';
			document.body.appendChild(this.justicePanel);
		}
		while (this.justicePanel.firstChild !== null)
		{
			this.justicePanel.removeChild(this.justicePanel.firstChild);
		}
		const heading = document.createElement('strong');
		heading.textContent = title;
		heading.style.cssText = 'display:block;color:#f0d48c;margin-bottom:8px;letter-spacing:.5px';
		this.justicePanel.appendChild(heading);
		this.justiceDetail = document.createElement('div');
		this.justiceDetail.textContent = detail;
		this.justicePanel.appendChild(this.justiceDetail);
		this.justicePanel.style.display = 'block';
	}

	private addJusticeButton(label: string, action: () => void): void
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText =
			'display:block;width:100%;margin-top:8px;padding:9px;color:#f5f0e8;' +
			'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);' +
			'border-radius:6px;cursor:pointer;text-align:left';
		button.addEventListener('click', action);
		this.justicePanel.appendChild(button);
	}

	public buyMarketItem(id: MarketItem['id']): boolean
	{
		if (this.world.district !== 'maryland')
		{
			return false;
		}
		const item = this.marketCatalog.find((candidate) => candidate.id === id);
		if (item === undefined)
		{
			this.notify('That market item is unavailable.');
			return false;
		}
		const quote = this.marketQuotes[id];
		const quotedPrice = quote === undefined ? item.price : quote.price;
		const currentSave = this.getSliceSave();
		const purchase = buyCatalogItem(
		item.id,
		(itemId): CatalogPurchaseResult =>
		{
			if (itemId !== item.id) return { ok: false, cost: quotedPrice, apply: () => {} };
			return {
				ok: true,
				cost: quotedPrice,
				apply: (nextSave) =>
				{
					if (this.life !== undefined)
					{
						this.life.walletNgn = nextSave.naira;
						if (item.id === 'generator')
						{
							this.life.generatorFuelSeconds = Math.min(
								10800,
								this.life.generatorFuelSeconds + 180
							);
							nextSave.activeEffects.generatorFuel =
								this.life.generatorFuelSeconds;
						}
						else
						{
							nextSave.activeEffects.staminaBoostUntil =
								Date.now() + (item.id === 'laptop' ? 20 : 10) * 60 * 1000;
						}
					}
					else
					{
						this.fallbackWallet = nextSave.naira;
						if (item.id === 'generator')
						{
							nextSave.activeEffects.generatorFuel =
								(nextSave.activeEffects.generatorFuel || 0) + 180;
						}
					}
					this.ownedMarketItems.add(item.id);
				}
			};
		},
		currentSave
		);
		if (!purchase.ok)
		{
		this.notify(purchase.reason === 'insufficient_naira'
			? 'You need ₦' + quotedPrice.toLocaleString() + ' to buy ' + item.name + '.'
			: 'That item is unavailable.');
			return false;
		}
		this.sliceSave = purchase.save;
		this.notify('Bought ' + item.name + ' for ₦' + quotedPrice.toLocaleString() + '.');
		this.syncMarylandGeneratorVisual();
		this.marketPanel?.refresh();
		if (this.life !== undefined)
		{
			this.life.saveProgress();
		}
		return true;
	}

	private spendWallet(amount: number): boolean
	{
		if (this.life !== undefined)
		{
			return this.life.spend(amount);
		}
		if (this.fallbackWallet < amount)
		{
			return false;
		}
		this.fallbackWallet -= amount;
		return true;
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA');
	}
}
