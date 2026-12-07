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
	private plantedEvidenceTarget?: Character;
	private robberyCooldowns: { [siteId: string]: number } = {};
	private robberyPromptSeconds: number = 0;
	private pursuitResponseStars: number = -1;
	private wantedHideSeconds: number = 0;
	private wantedResponseSuppressed: boolean = false;
	private radarContacts: LagosRadarContact[] = [];
	private radarRefreshSeconds: number = 0;
	private progressSaveSeconds: number = 0;
	private locationRefreshSeconds: number = 1;
	private playerBaseMoveSpeed: number = 4;
	private streetName: string = 'Unnamed street';
	private landmarkName: string = 'No named landmark nearby';
	private radarPosition: THREE.Vector3 = new THREE.Vector3();
	private radarTargetPosition: THREE.Vector3 = new THREE.Vector3();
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
		this.hud = new LagosHUD(enabled);
		this.hud.setActionHandler((action) => this.onHudAction(action));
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
		if (enabled)
		{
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
		return true;
	}

	public get wallet(): number
	{
		return this.life === undefined ? this.fallbackWallet : this.life.walletNgn;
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
		this.updateWantedPursuit(timeStep);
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
				const targetSpeed = this.playerBaseMoveSpeed * Math.min(hungerPenalty, energyPenalty);
				this.player.moveSpeed += (targetSpeed - this.player.moveSpeed) *
					Math.min(1, timeStep * 2);
			}
		}

		const receiver = this.world.inputManager.inputReceiver;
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
		this.hud.update({
			wallet: this.wallet,
			streetCred: this.life === undefined ? 0 : this.life.streetCred,
			wanted: this.wantedStars,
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
		const evidenceTarget = this.getPlantableEvidenceTarget();
		this.setInteractionPrompt(
			evidenceTarget === undefined ?
				'' :
				'[C] Plant Evidence on ' +
					(evidenceTarget.userData.archetype || 'resident'),
			'evidence'
		);
		this.updateRobbery(timeStep);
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
			body_swap: 3.5,
			robbery: 4,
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
			case 'combat':
				this.notify('Combat and weapon loadouts are not implemented in this build.');
				return;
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
		this.wantedResponseSuppressed = false;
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
			this.world.constructionManager.isCharacterInsideHome(this.player);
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
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA');
	}
}
