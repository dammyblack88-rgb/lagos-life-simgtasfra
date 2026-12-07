import * as THREE from 'three';
import { LagosCharacter } from '../characters/LagosCharacter';
import { Character } from '../characters/Character';
import { RandomBehaviour } from '../characters/character_ai/RandomBehaviour';
import { ICharacterAI } from '../interfaces/ICharacterAI';
import { IUpdatable } from '../interfaces/IUpdatable';
import {
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from '../lagos/ProceduralHuman';
import { LagosRadarContact } from './LagosHUD';
import { World } from './World';

type LagosEventType =
	'bag_snatch' |
	'vip_pickup' |
	'estate_deed' |
	'investment' |
	'police_checkpoint' |
	'airport_gate' |
	'election_cycle' |
	'life_crossroads' |
	'daily_briefcase' |
	'market_raid';

interface LagosWorldEvent
{
	type: LagosEventType;
	label: string;
	position: THREE.Vector3;
	marker: THREE.Group;
	target?: Character;
	actors?: Character[];
	raidObserved?: boolean;
	phase: 'pickup' | 'chase' | 'investment' | 'decision';
	remainingSeconds: number;
}

class StreetToutFleeBehaviour implements ICharacterAI
{
	public character: Character;

	private direction: THREE.Vector3;
	private elapsed: number = 0;

	constructor(direction: THREE.Vector3)
	{
		this.direction = direction.clone().setY(0).normalize();
	}

	public update(timeStep: number): void
	{
		this.elapsed += timeStep;
		if (this.elapsed > 45)
		{
			this.character.triggerAction('up', false);
			this.character.triggerAction('run', false);
			return;
		}
		this.character.setViewVector(this.direction);
		this.character.triggerAction('run', true);
		this.character.triggerAction('up', true);
	}
}

export class DynamicEventDirector implements IUpdatable
{
	public updateOrder: number = 11;

	private world: World;
	private player: Character;
	private activeEvent?: LagosWorldEvent;
	private nextEventSeconds: number = 24;
	private eventCount: number = 0;
	private time: number = 0;
	private crossroadsPanel?: HTMLDivElement;
	private previousTimeScale: number = 1;
	private nextStormSeconds: number = 90;
	private stormRemainingSeconds: number = 0;
	private rainRoot?: THREE.Group;
	private rainLines?: THREE.LineSegments;
	private rainPositions?: Float32Array;
	private floodPatch?: THREE.Mesh;

	constructor(world: World)
	{
		this.world = world;
		this.world.registerUpdatable(this);
	}

	public setPlayer(player: Character): void
	{
		this.player = player;
	}

	public startOpeningEvent(openingId: string): void
	{
		if (this.player === undefined || this.activeEvent !== undefined)
		{
			return;
		}
		if (openingId === 'abuja_night_bus_ambush')
		{
			this.beginBagSnatch(true);
		}
		else if (openingId === 'ikeja_airport_vip_arrival')
		{
			this.spawnEvent('vip_pickup', 'Family driver · departure curb');
		}
		else if (openingId === 'ancestral_estate_deed')
		{
			this.spawnEvent('estate_deed', 'Review the family estate deed');
		}
		else
		{
			this.nextEventSeconds = 32;
		}
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		if (this.player === undefined)
		{
			return;
		}
		this.time += unscaledTimeStep;
		this.updateWeather(unscaledTimeStep);
		if (this.world.timeScaleTarget <= 0.05 || this.world.lagosStoryController.isCutsceneActive())
		{
			return;
		}
		if (this.activeEvent !== undefined)
		{
			this.updateActiveEvent(timeStep, unscaledTimeStep);
			return;
		}
		this.nextEventSeconds -= unscaledTimeStep;
		if (this.nextEventSeconds <= 0)
		{
			this.spawnNextEvent();
		}
	}

	public tryInteract(event: KeyboardEvent): boolean
	{
		if (event.code !== 'KeyE' || event.repeat || this.activeEvent === undefined)
		{
			return false;
		}
		const active = this.activeEvent;
		const playerPosition = this.getActiveCharacter().getWorldPosition(new THREE.Vector3());
		const targetPosition = active.target === undefined ?
			active.position : active.target.getWorldPosition(new THREE.Vector3());
		const distance = Math.sqrt(
			Math.pow(playerPosition.x - targetPosition.x, 2) +
			Math.pow(playerPosition.z - targetPosition.z, 2)
		);
		const range = active.phase === 'chase' ? 2.8 : 4.5;
		if (distance > range || active.phase === 'investment' || active.phase === 'decision')
		{
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();

		if (active.type === 'daily_briefcase')
		{
			const life = this.world.globalLifeSystem;
			if (life !== undefined && life.claimDailyLandmarkBriefcase())
			{
				this.world.lagosGameplayManager.notify(
					'Daily landmark briefcase found · Loyalty +75 LP.'
				);
				this.completeActiveEvent();
			}
			else
			{
				this.world.lagosGameplayManager.notify('Today’s landmark briefcase has already been claimed.');
			}
			return true;
		}
		if (active.type === 'bag_snatch')
		{
			if (active.phase === 'pickup')
			{
				this.beginBagSnatch(false);
			}
			else
			{
				this.recoverBag();
			}
			return true;
		}
		if (active.type === 'investment')
		{
			this.startInvestment();
			return true;
		}
		if (active.type === 'vip_pickup')
		{
			this.rewardPrestige(2);
			this.world.lagosStoryController.onGameplayEvent('vip_pickup');
			this.completeActiveEvent('Family pickup arranged.');
			return true;
		}
		if (active.type === 'estate_deed')
		{
			this.rewardPrestige(5);
			this.world.lagosStoryController.onGameplayEvent('estate_deed_reviewed');
			this.completeActiveEvent('The family deed is recorded in your journal.');
			return true;
		}
		if (active.type === 'police_checkpoint')
		{
			this.world.lagosGameplayManager.reportWantedAction();
			this.world.lagosStoryController.onGameplayEvent('street_conflict');
			this.world.lagosGameplayManager.notify(
				'Checkpoint spotted. Break line of sight or body-swap to shake the pursuit.'
			);
			this.completeActiveEvent();
			return true;
		}
		if (active.type === 'market_raid')
		{
			if (!active.raidObserved)
			{
				active.raidObserved = true;
				this.world.lagosPedestrianManager.panicNearby(active.position, 22);
				this.world.lagosGameplayManager.notify(
					'Task Force market raid underway · officers are searching the stalls as vendors scatter.'
				);
			}
			return true;
		}
		if (active.type === 'airport_gate')
		{
			this.world.lagosStoryController.onGameplayEvent('travel_board_opened');
			this.world.smartphone.showFlights();
			this.completeActiveEvent('Departure board opened on your phone.');
			return true;
		}
		if (active.type === 'election_cycle')
		{
			this.rewardPrestige(1);
			this.world.lagosStoryController.onGameplayEvent('election_campaign');
			this.completeActiveEvent('Campaign meeting added to your journal.');
			return true;
		}
		if (active.type === 'life_crossroads')
		{
			this.openCrossroadsDecision(active);
			return true;
		}
		return false;
	}

	public getRadarContacts(): LagosRadarContact[]
	{
		if (this.activeEvent === undefined)
		{
			return [];
		}
		const position = this.getEventPosition(this.activeEvent);
		return [{ x: position.x, z: position.z, type: 'mission' }];
	}

	public getRadarWaypoint(): { x: number; z: number } | undefined
	{
		if (this.activeEvent === undefined)
		{
			return undefined;
		}
		const position = this.getEventPosition(this.activeEvent);
		return { x: position.x, z: position.z };
	}

	private updateActiveEvent(timeStep: number, unscaledTimeStep: number): void
	{
		const active = this.activeEvent;
		if (active === undefined)
		{
			return;
		}
		if (active.phase === 'decision')
		{
			return;
		}
		active.remainingSeconds -= unscaledTimeStep;
		if (active.phase === 'investment')
		{
			if (active.remainingSeconds <= 0)
			{
				this.finishInvestment();
			}
			return;
		}
		if (active.remainingSeconds <= 0)
		{
			this.completeActiveEvent('Street opportunity expired.');
			return;
		}
		if (active.target !== undefined)
		{
			active.position.copy(active.target.getWorldPosition(new THREE.Vector3()));
			active.marker.position.set(active.position.x, active.position.y + 0.08, active.position.z);
		}
		const character = this.getActiveCharacter();
		const playerPosition = character.getWorldPosition(new THREE.Vector3());
		const targetPosition = this.getEventPosition(active);
		const distance = Math.sqrt(
			Math.pow(playerPosition.x - targetPosition.x, 2) +
			Math.pow(playerPosition.z - targetPosition.z, 2)
		);
		const prompt = distance <= (active.phase === 'chase' ? 2.8 : 4.5) ?
			this.getPrompt(active) : '';
		this.world.lagosGameplayManager.setInteractionPrompt(prompt, 'dynamic-event');
		this.updateMarker(active.marker, unscaledTimeStep);
	}

	private getPrompt(event: LagosWorldEvent): string
	{
		if (event.type === 'bag_snatch')
		{
			return event.phase === 'pickup' ?
				'[E] Pursue the street tout' : '[E] Recover the travel bag';
		}
		if (event.type === 'investment')
		{
			return '[E] Invest ₦5,000 in the pop-up shop';
		}
		if (event.type === 'vip_pickup')
		{
			return '[E] Meet the family driver';
		}
		if (event.type === 'estate_deed')
		{
			return '[E] Review the estate deed';
		}
		if (event.type === 'police_checkpoint')
		{
			return '[E] Approach the checkpoint';
		}
		if (event.type === 'airport_gate')
		{
			return '[E] Check departure board';
		}
		if (event.type === 'life_crossroads')
		{
			return '[E] Consider a Life Crossroads choice';
		}
		if (event.type === 'daily_briefcase')
		{
			return '[E] Collect today’s landmark briefcase · +75 LP';
		}
		if (event.type === 'market_raid')
		{
			return '[E] Observe the Task Force market raid';
		}
		return '[E] Join the campaign meeting';
	}

	private spawnNextEvent(): void
	{
		const chapter = this.world.lagosStoryController.getCurrentChapterNumber();
		const choices: LagosEventType[] = ['bag_snatch', 'vip_pickup', 'life_crossroads'];
		if (this.isMainlandDistrict())
		{
			choices.push('market_raid');
		}
		const life = this.world.globalLifeSystem;
		if (life !== undefined && life.lastBriefcaseDate !== new Date().toISOString().slice(0, 10))
		{
			choices.push('daily_briefcase');
		}
		if (chapter >= 2)
		{
			choices.push('investment');
		}
		if (chapter >= 3)
		{
			choices.push('police_checkpoint');
		}
		if (chapter >= 4)
		{
			choices.push('airport_gate');
		}
		if (chapter >= 5)
		{
			choices.push('election_cycle');
		}
		const eventType = choices[Math.floor(Math.random() * choices.length)];
		if (eventType === 'bag_snatch')
		{
			this.spawnEvent('bag_snatch', 'A tout is sizing up a passenger');
		}
		else if (eventType === 'investment')
		{
			this.spawnEvent('investment', 'Pop-up shop · limited investment');
		}
		else if (eventType === 'police_checkpoint')
		{
			this.spawnEvent('police_checkpoint', 'LASTMA / Police checkpoint');
		}
		else if (eventType === 'airport_gate')
		{
			this.spawnEvent('airport_gate', 'LOS departure board');
		}
		else if (eventType === 'election_cycle')
		{
			this.spawnEvent('election_cycle', 'Community campaign meeting');
		}
		else if (eventType === 'life_crossroads')
		{
			this.spawnEvent('life_crossroads', 'A major life decision is waiting');
		}
		else if (eventType === 'daily_briefcase')
		{
			this.spawnEvent('daily_briefcase', 'Daily landmark briefcase · follow the beacon');
		}
		else if (eventType === 'market_raid')
		{
			this.spawnEvent('market_raid', 'Market Task Force raid reported nearby');
		}
		else
		{
			this.spawnEvent('vip_pickup', 'VIP pickup request');
		}
	}

	private updateWeather(unscaledTimeStep: number): void
	{
		if (!this.isMainlandDistrict())
		{
			return;
		}
		if (this.stormRemainingSeconds <= 0)
		{
			this.nextStormSeconds -= unscaledTimeStep;
			if (this.nextStormSeconds <= 0)
			{
				this.startRainstorm();
			}
			return;
		}
		this.stormRemainingSeconds = Math.max(0, this.stormRemainingSeconds - unscaledTimeStep);
		this.updateRainPosition(unscaledTimeStep);
		if (this.stormRemainingSeconds <= 0)
		{
			this.stopRainstorm();
		}
	}

	private startRainstorm(): void
	{
		this.stormRemainingSeconds = 42;
		this.nextStormSeconds = 150 + Math.random() * 90;
		this.rainRoot = new THREE.Group();
		this.rainRoot.name = 'Lagos_Flash_Rain';
		this.rainPositions = new Float32Array(180 * 6);
		for (let index = 0; index < 180; index++)
		{
			const offset = index * 6;
			const x = (Math.random() - 0.5) * 28;
			const y = Math.random() * 14;
			const z = (Math.random() - 0.5) * 28;
			this.rainPositions[offset] = x;
			this.rainPositions[offset + 1] = y;
			this.rainPositions[offset + 2] = z;
			this.rainPositions[offset + 3] = x + 0.035;
			this.rainPositions[offset + 4] = y - 0.9;
			this.rainPositions[offset + 5] = z;
		}
		const rainGeometry = new THREE.BufferGeometry();
		rainGeometry.setAttribute(
			'position',
			new THREE.BufferAttribute(this.rainPositions, 3)
		);
		this.rainLines = new THREE.LineSegments(
			rainGeometry,
			new THREE.LineBasicMaterial({
				color: 0xc3e0e8,
				transparent: true,
				opacity: 0.5,
				depthWrite: false
			})
		);
		this.rainRoot.add(this.rainLines);
		this.world.graphicsWorld.add(this.rainRoot);

		const playerPosition = this.getPlayerPosition();
		const floodPosition = playerPosition.clone().addScaledVector(this.getPlayerForward(), 9);
		const groundY = this.world.getGroundY(floodPosition.x, floodPosition.z, playerPosition.y + 3, 8);
		const floodMaterial = new THREE.MeshBasicMaterial({
			color: 0x587f89,
			transparent: true,
			opacity: 0.48,
			depthWrite: false,
			side: THREE.DoubleSide
		});
		this.floodPatch = new THREE.Mesh(new THREE.PlaneGeometry(13, 6), floodMaterial);
		this.floodPatch.name = 'Lowland_Street_Flood_Patch';
		this.floodPatch.rotation.x = -Math.PI / 2;
		this.floodPatch.position.set(
			floodPosition.x,
			(groundY === undefined ? playerPosition.y : groundY) + 0.045,
			floodPosition.z
		);
		this.world.graphicsWorld.add(this.floodPatch);
		this.world.lagosTrafficManager.setFlooded(true, floodPosition);
		this.world.lagosPedestrianManager.setFlooded(true);
		this.world.lagosGameplayManager.setFlooded(true, floodPosition);
		this.world.lagosGameplayManager.notify(
			'Heavy wet-season rain · low-lying Mainland roads are flooding. Traffic is moving slowly.'
		);
	}

	private updateRainPosition(unscaledTimeStep: number): void
	{
		if (this.rainRoot === undefined || this.rainPositions === undefined)
		{
			return;
		}
		const position = this.getPlayerPosition();
		this.rainRoot.position.set(position.x, position.y, position.z);
		for (let index = 0; index < this.rainPositions.length / 6; index++)
		{
			const offset = index * 6;
			const yIndex = offset + 1;
			this.rainPositions[yIndex] -= unscaledTimeStep * 18;
			this.rainPositions[offset + 4] -= unscaledTimeStep * 18;
			if (this.rainPositions[yIndex] < -1)
			{
				const x = (Math.random() - 0.5) * 28;
				const y = 9 + Math.random() * 5;
				const z = (Math.random() - 0.5) * 28;
				this.rainPositions[offset] = x;
				this.rainPositions[yIndex] = y;
				this.rainPositions[offset + 2] = z;
				this.rainPositions[offset + 3] = x + 0.035;
				this.rainPositions[offset + 4] = y - 0.9;
				this.rainPositions[offset + 5] = z;
			}
		}
		const positionAttribute = (this.rainLines.geometry as THREE.BufferGeometry)
			.getAttribute('position') as THREE.BufferAttribute;
		positionAttribute.needsUpdate = true;
	}

	private stopRainstorm(): void
	{
		if (this.rainRoot !== undefined)
		{
			this.world.graphicsWorld.remove(this.rainRoot);
			this.rainRoot.traverse((object) =>
			{
				if (object instanceof THREE.LineSegments)
				{
					object.geometry.dispose();
					const materials = Array.isArray(object.material) ?
						object.material : [object.material];
					materials.forEach((material) => material.dispose());
				}
			});
		}
		if (this.floodPatch !== undefined)
		{
			this.world.graphicsWorld.remove(this.floodPatch);
			this.floodPatch.geometry.dispose();
			if (Array.isArray(this.floodPatch.material))
			{
				this.floodPatch.material.forEach((material) => material.dispose());
			}
			else
			{
				(this.floodPatch.material as THREE.MeshBasicMaterial).dispose();
			}
		}
		this.rainRoot = undefined;
		this.rainLines = undefined;
		this.rainPositions = undefined;
		this.floodPatch = undefined;
		this.world.lagosTrafficManager.setFlooded(false);
		this.world.lagosPedestrianManager.setFlooded(false);
		this.world.lagosGameplayManager.setFlooded(false);
		this.world.lagosGameplayManager.notify('The flash flood has drained from the road.');
	}

	private isMainlandDistrict(): boolean
	{
		return this.world.district === 'oshodi' ||
			this.world.district === 'maryland' ||
			this.world.district === 'surulere';
	}

	private spawnEvent(type: LagosEventType, label: string): void
	{
		if (this.player === undefined || this.activeEvent !== undefined)
		{
			return;
		}
		this.eventCount++;
		const position = this.getPlayerPosition().add(
			this.getPlayerForward().multiplyScalar(15 + (this.eventCount % 3) * 3)
		);
		const groundY = this.world.getGroundY(position.x, position.z, position.y + 3, 8);
		if (groundY !== undefined)
		{
			position.y = groundY;
		}
		const marker = this.createMarker(type === 'daily_briefcase');
		const event: LagosWorldEvent = {
			type,
			label,
			position,
			marker,
			phase: type === 'bag_snatch' ? 'pickup' : 'pickup',
			remainingSeconds: 100
		};
		this.activeEvent = event;
		marker.position.copy(position);
		this.world.graphicsWorld.add(marker);
		if (type === 'market_raid')
		{
			event.actors = this.spawnMarketRaidOfficers(position);
			this.world.lagosPedestrianManager.panicNearby(position, 22);
		}
		this.world.lagosGameplayManager.notify(label + ' · follow the radar beacon.');
	}

	private spawnMarketRaidOfficers(position: THREE.Vector3): Character[]
	{
		return [-1, 1].map((side, index) =>
		{
			const officer = new LagosCharacter({
				scene: createProceduralHuman('Police', this.eventCount * 2 + index),
				animations: withRequiredCharacterAnimations(createLocomotionClips())
			});
			officer.name = 'Lagos_Market_Task_Force_' + this.eventCount + '_' + index;
			officer.userData.archetype = 'Police Task Force';
			officer.setPosition(position.x + side * 2.2, position.y, position.z + 1.5);
			officer.setOrientation(
				position.clone().sub(officer.position).setY(0),
				true
			);
			officer.setBehaviour(new RandomBehaviour(450));
			this.world.graphicsTierManager.registerAdaptiveMaterials(officer);
			this.world.add(officer);
			this.world.lagosGameplayManager.bodySwapController.register(
				officer,
				'Police Task Force'
			);
			return officer;
		});
	}

	private beginBagSnatch(openingAmbush: boolean): void
	{
		if (this.player === undefined)
		{
			return;
		}
		if (this.activeEvent !== undefined)
		{
			this.removeActiveEvent();
		}
		this.eventCount++;
		const forward = this.getPlayerForward();
		const direction = forward.clone();
		const playerPosition = this.getPlayerPosition();
		const position = playerPosition.clone().addScaledVector(forward, openingAmbush ? 10 : 4);
		const groundY = this.world.getGroundY(position.x, position.z, position.y + 3, 8);
		if (groundY !== undefined)
		{
			position.y = groundY;
		}

		const tout = new LagosCharacter({
			scene: createProceduralHuman('Street Tout', this.eventCount),
			animations: withRequiredCharacterAnimations(createLocomotionClips())
		});
		tout.name = 'Lagos_Street_Tout_' + this.eventCount;
		tout.userData.archetype = 'Street Tout';
		tout.setPosition(position.x, position.y, position.z);
		tout.setOrientation(direction, true);
		this.world.graphicsTierManager.registerAdaptiveMaterials(tout);
		tout.setBehaviour(new StreetToutFleeBehaviour(direction));
		const bag = new THREE.Mesh(
			new THREE.BoxGeometry(0.42, 0.36, 0.2),
			new THREE.MeshStandardMaterial({ color: 0x755332, roughness: 0.84 })
		);
		bag.name = 'Snatched_Travel_Bag';
		bag.position.set(0.35, 0.82, 0.18);
		tout.add(bag);
		this.world.add(tout);
		this.world.lagosGameplayManager.bodySwapController.register(tout, 'Street Tout');

		const marker = this.createMarker();
		marker.position.copy(position);
		this.world.graphicsWorld.add(marker);
		this.activeEvent = {
			type: 'bag_snatch',
			label: 'Recover the snatched travel bag',
			position,
			marker,
			target: tout,
			phase: 'chase',
			remainingSeconds: 100
		};
		this.world.lagosGameplayManager.notify(
			openingAmbush ?
				'The tout has your bag! Chase him through the traffic and press E to recover it.' :
				'A street tout just snatched a bag. Catch up and press E to recover it.'
		);
	}

	private recoverBag(): void
	{
		if (this.activeEvent === undefined || this.activeEvent.target === undefined)
		{
			return;
		}
		const thief = this.activeEvent.target;
		this.world.lagosGameplayManager.bodySwapController.unregister(thief);
		this.removeCharacter(thief);
		this.world.lagosStoryController.onGameplayEvent('bag_recovered');
		this.world.lagosGameplayManager.notify('Bag recovered. The opening chase is complete.');
		this.finishEvent();
	}

	private startInvestment(): void
	{
		const life = this.world.globalLifeSystem;
		if (life === undefined || this.activeEvent === undefined)
		{
			return;
		}
		if (!life.spend(5000))
		{
			this.world.lagosGameplayManager.notify('You need ₦5,000 to invest in this pop-up shop.');
			return;
		}
		this.activeEvent.phase = 'investment';
		this.activeEvent.remainingSeconds = 24;
		this.world.lagosGameplayManager.setInteractionPrompt('', 'dynamic-event');
		this.world.lagosGameplayManager.notify('Investment secured. The shop will settle in 24 seconds.');
	}

	private openCrossroadsDecision(event: LagosWorldEvent): void
		{
			const life = this.world.globalLifeSystem;
			if (life === undefined || this.crossroadsPanel !== undefined)
			{
				return;
			}
			event.phase = 'decision';
			event.remainingSeconds = Number.POSITIVE_INFINITY;
			this.previousTimeScale = this.world.timeScaleTarget;
			this.world.setTimeScale(0);

			const options = this.eventCount % 2 === 1 ? [
				{
					title: 'Back a Yaba / Ikeja tech startup',
					detail: 'Invest ₦50,000 · gain 10 Street Cred · boost future Tech Hub income.',
					id: 'tech-startup',
					mission: 'Pitch three contracts to the Mainland Tech Hub.',
					cred: 10,
					choose: (): boolean =>
					{
						if (!life.spend(50000))
						{
							return false;
						}
						this.world.empireManager.applyCrossroadsPerk('tech-startup-network');
						return true;
					}
				},
				{
					title: 'Buy a commercial Danfo bus',
					detail: 'Invest ₦250,000 · gain 8 Street Cred · add a bus to the OSM road fleet.',
					id: 'commercial-danfo',
					mission: 'Ride the new Danfo route and grow the fleet.',
					cred: 8,
					choose: (): boolean =>
						this.world.empireManager.buyDanfoAssetFromCrossroads(250000)
				}
			] : [
				{
					title: 'Fund a community project',
					detail: 'Invest ₦20,000 · gain 16 Street Cred · strengthen your property network.',
					id: 'community-project',
					mission: 'Build ties with a Mainland community.',
					cred: 16,
					choose: (): boolean =>
					{
						if (!life.spend(20000))
						{
							return false;
						}
						this.world.empireManager.applyCrossroadsPerk('community-network');
						return true;
					}
				},
				{
					title: 'Expand nightlife operations',
					detail: 'Invest ₦50,000 · gain 10 Street Cred · boost record-label income.',
					id: 'nightlife-expansion',
					mission: 'Release a label track and organize a Detty December concert.',
					cred: 10,
					choose: (): boolean =>
					{
						if (!life.spend(50000))
						{
							return false;
						}
						this.world.empireManager.applyCrossroadsPerk('nightlife-expansion');
						return true;
					}
				}
			];

			this.crossroadsPanel = document.createElement('div');
			this.crossroadsPanel.style.cssText =
				'position:fixed;inset:0;z-index:18000;display:flex;align-items:center;' +
				'justify-content:center;padding:18px;box-sizing:border-box;color:#f5f0e8;' +
				'font:14px/1.45 Arial,sans-serif;background:rgba(3,8,11,.78);backdrop-filter:blur(8px)';
			const card = document.createElement('section');
			card.style.cssText =
				'width:min(640px,100%);padding:24px;box-sizing:border-box;border:1px solid rgba(231,202,122,.45);' +
				'border-radius:18px;background:linear-gradient(145deg,rgba(18,34,37,.98),rgba(7,13,16,.98));' +
				'box-shadow:0 25px 80px rgba(0,0,0,.6)';
			const eyebrow = document.createElement('div');
			eyebrow.textContent = 'LIFE CROSSROADS  /  CHOOSE YOUR NEXT MOVE';
			eyebrow.style.cssText = 'color:#edcf7f;font-size:10px;font-weight:700;letter-spacing:1.5px';
			const heading = document.createElement('h2');
			heading.textContent = 'What will you build next?';
			heading.style.cssText = 'margin:8px 0 4px;font-size:23px';
			const description = document.createElement('p');
			description.textContent = 'Your choice is saved, adds Street Cred and unlocks a side opportunity.';
			description.style.cssText = 'margin:0 0 18px;color:#c4d0cb;font-size:12px';
			card.appendChild(eyebrow);
			card.appendChild(heading);
			card.appendChild(description);
			options.forEach((option) =>
			{
				const button = document.createElement('button');
				button.type = 'button';
				button.style.cssText =
					'display:block;width:100%;margin-top:10px;padding:14px;text-align:left;color:#f5f0e8;' +
					'border:1px solid rgba(255,255,255,.15);border-radius:12px;background:rgba(255,255,255,.06);' +
					'font:700 13px/1.4 Arial,sans-serif;cursor:pointer';
				const title = document.createElement('strong');
				title.textContent = option.title;
				const detail = document.createElement('span');
				detail.textContent = option.detail;
				detail.style.cssText = 'display:block;margin-top:4px;color:#c7d1cc;font-size:11px;font-weight:400';
				button.appendChild(title);
				button.appendChild(detail);
				button.addEventListener('click', () =>
				{
					if (!option.choose())
					{
						this.world.lagosGameplayManager.notify('You do not have enough Naira for that decision.');
						return;
					}
					life.recordCrossroadsChoice(
						'crossroads-' + (life.crossroadsChoices.length + 1) + '-' + option.id,
						option.mission,
						option.cred
					);
					this.world.lagosGameplayManager.refreshIdentity();
					this.world.lagosGameplayManager.notify(
						'Side opportunity unlocked: ' + option.mission + ' +' + option.cred + ' Street Cred.'
					);
					this.closeCrossroadsDecision();
					this.completeActiveEvent('Your crossroads decision has been recorded.');
				});
				card.appendChild(button);
			});
			const closeButton = document.createElement('button');
			closeButton.type = 'button';
			closeButton.textContent = 'DECIDE LATER';
			closeButton.style.cssText =
				'margin-top:16px;padding:10px 12px;color:#d9e1dd;background:rgba(255,255,255,.04);' +
				'border:1px solid rgba(255,255,255,.14);border-radius:9px;font:700 10px Arial,sans-serif;cursor:pointer';
			closeButton.addEventListener('click', () => this.closeCrossroadsDecision());
			card.appendChild(closeButton);
			this.crossroadsPanel.appendChild(card);
			document.body.appendChild(this.crossroadsPanel);
		}

	private closeCrossroadsDecision(): void
	{
		if (this.crossroadsPanel === undefined)
		{
			return;
		}
		this.crossroadsPanel.remove();
		this.crossroadsPanel = undefined;
		if (this.activeEvent !== undefined && this.activeEvent.phase === 'decision')
		{
			this.activeEvent.phase = 'pickup';
			this.activeEvent.remainingSeconds = 100;
		}
		this.world.setTimeScale(this.previousTimeScale);
	}

	private finishInvestment(): void
	{
		const life = this.world.globalLifeSystem;
		if (life !== undefined)
		{
			life.earn(7500);
			this.world.lagosStoryController.onGameplayEvent('income_earned');
			life.saveProgress();
		}
		this.world.lagosGameplayManager.notify('Pop-up shop paid out ₦7,500.');
		this.finishEvent();
	}

	private rewardPrestige(amount: number): void
	{
		const life = this.world.globalLifeSystem;
		if (life !== undefined)
		{
			life.socialPrestige += amount;
			life.respect += amount;
			life.saveProgress();
		}
	}

	private completeActiveEvent(message?: string): void
	{
		if (message !== undefined)
		{
			this.world.lagosGameplayManager.notify(message);
		}
		this.finishEvent();
	}

	private finishEvent(): void
	{
		this.removeActiveEvent();
		this.nextEventSeconds = 38 + Math.random() * 35;
	}

	private removeActiveEvent(): void
	{
		const active = this.activeEvent;
		if (active === undefined)
		{
			return;
		}
		this.world.graphicsWorld.remove(active.marker);
		if (active.target !== undefined && this.world.characters.indexOf(active.target) !== -1)
		{
			this.world.lagosGameplayManager.bodySwapController.unregister(active.target);
			this.removeCharacter(active.target);
		}
		active.actors?.forEach((actor) =>
		{
			this.world.lagosGameplayManager.bodySwapController.unregister(actor);
			this.removeCharacter(actor);
		});
		active.marker.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh)
			{
				mesh.geometry.dispose();
				const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
				materials.forEach((material) => material.dispose());
			}
		});
		this.activeEvent = undefined;
		this.world.lagosGameplayManager.setInteractionPrompt('', 'dynamic-event');
	}

	private removeCharacter(character: Character): void
	{
		if (this.world.characters.indexOf(character) !== -1)
		{
			this.world.remove(character);
		}
		character.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (!mesh.isMesh)
			{
				return;
			}
			mesh.geometry.dispose();
			const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			materials.forEach((material) => material.dispose());
		});
	}

	private createMarker(addBriefcase: boolean = false): THREE.Group
	{
		const marker = new THREE.Group();
		const ring = new THREE.Mesh(
			new THREE.TorusGeometry(0.8, 0.07, 6, 20),
			new THREE.MeshBasicMaterial({
				color: 0xffc64b,
				transparent: true,
				opacity: 0.88,
				depthWrite: false
			})
		);
		ring.rotation.x = Math.PI / 2;
		ring.position.y = 0.16;
		marker.add(ring);
		const beam = new THREE.Mesh(
			new THREE.CylinderGeometry(0.035, 0.14, 2.6, 8, 1, true),
			new THREE.MeshBasicMaterial({
				color: 0xffc64b,
				transparent: true,
				opacity: 0.23,
				depthWrite: false
			})
		);
		beam.position.y = 1.45;
		marker.add(beam);
		if (addBriefcase)
		{
			const briefcase = new THREE.Mesh(
				new THREE.BoxGeometry(0.82, 0.48, 0.55),
				new THREE.MeshStandardMaterial({
					color: 0xc28b2c,
					metalness: 0.34,
					roughness: 0.42
				})
			);
			briefcase.position.set(0, 0.62, 0);
			marker.add(briefcase);
			const handle = new THREE.Mesh(
				new THREE.TorusGeometry(0.13, 0.035, 5, 10, Math.PI),
				new THREE.MeshStandardMaterial({ color: 0xe7c56e, metalness: 0.55 })
			);
			handle.position.set(0, 0.92, 0);
			marker.add(handle);
		}
		return marker;
	}

	private updateMarker(marker: THREE.Group, unscaledTimeStep: number): void
	{
		const scale = 1 + Math.sin(this.time * 2.4) * 0.08;
		marker.scale.set(scale, scale, scale);
		marker.rotation.y += unscaledTimeStep * 0.45;
	}

	private getEventPosition(event: LagosWorldEvent): THREE.Vector3
	{
		return event.target === undefined ?
			event.position :
			event.target.getWorldPosition(new THREE.Vector3());
	}

	private getActiveCharacter(): Character
	{
		const receiver = this.world.inputManager.inputReceiver;
		return receiver instanceof Character ? receiver : this.player;
	}

	private getPlayerPosition(): THREE.Vector3
	{
		return this.player.getWorldPosition(new THREE.Vector3());
	}

	private getPlayerForward(): THREE.Vector3
	{
		const forward = this.player.getWorldDirection(new THREE.Vector3()).setY(0);
		if (forward.lengthSq() === 0)
		{
			forward.set(0, 0, 1);
		}
		return forward.normalize();
	}
}
