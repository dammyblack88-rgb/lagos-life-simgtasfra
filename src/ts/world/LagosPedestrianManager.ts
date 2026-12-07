import * as THREE from 'three';

import { Character } from '../characters/Character';
import { LagosCharacter } from '../characters/LagosCharacter';
import { ICharacterAI } from '../interfaces/ICharacterAI';
import { RandomBehaviour } from '../characters/character_ai/RandomBehaviour';
import {
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from '../lagos/ProceduralHuman';
import {
	FollowPathBehavior,
	Path as YukaPath,
	SeparationBehavior,
	Vector3 as YukaVector3,
	Vehicle as YukaVehicle
} from 'yuka';
import { LagosRoadGraph, LagosRoadGraphEdge } from './LagosTrafficManager';
import { World } from './World';

const PEDESTRIAN_COUNT = 4;
const WALKWAY_OFFSET = 4.5;
const PEDESTRIAN_SEPARATION_RADIUS = 3;

class StreetPanicReaction implements ICharacterAI
{
	public character: Character;

	private direction: THREE.Vector3;
	private remainingSeconds: number = 4;

	constructor(character: Character, source: THREE.Vector3)
	{
		this.character = character;
		this.direction = character.getWorldPosition(new THREE.Vector3())
			.sub(source)
			.setY(0);
		if (this.direction.lengthSq() < 0.001)
		{
			this.direction.set(1, 0, 0);
		}
		this.direction.normalize();
	}

	public update(timeStep: number): void
	{
		if (this.character.world.inputManager.inputReceiver === this.character)
		{
			this.character.triggerAction('run', false);
			this.character.triggerAction('up', false);
			return;
		}
		this.remainingSeconds -= timeStep;
		if (this.remainingSeconds > 0)
		{
			this.character.setViewVector(this.direction);
			this.character.triggerAction('run', true);
			this.character.triggerAction('up', true);
			return;
		}
		this.character.triggerAction('run', false);
		this.character.triggerAction('up', false);
		this.character.setBehaviour(new RandomBehaviour(450));
	}
}

class SidewalkWalker implements ICharacterAI
{
	public character: LagosCharacter;

	private steeringAgent: YukaVehicle;
	private nearbyWalkers: SidewalkWalker[];
	private direction: THREE.Vector3 = new THREE.Vector3();
	private panicSeconds: number = 0;
	private panicDirection: THREE.Vector3 = new THREE.Vector3();

	constructor(route: THREE.Vector3[], nearbyWalkers: SidewalkWalker[])
	{
		this.nearbyWalkers = nearbyWalkers;
		const path = new YukaPath();
		route.forEach((point) =>
		{
			path.add(new YukaVector3(point.x, point.y + 1, point.z));
		});
		for (let index = route.length - 2; index > 0; index--)
		{
			const point = route[index];
			path.add(new YukaVector3(point.x, point.y + 1, point.z));
		}
		path.loop = true;

		this.steeringAgent = new YukaVehicle();
		this.steeringAgent.position.set(route[0].x, route[0].y + 1, route[0].z);
		this.steeringAgent.maxSpeed = 1.6;
		this.steeringAgent.maxForce = 6;
		this.steeringAgent.updateOrientation = false;
		const separation = new SeparationBehavior();
		separation.weight = 2;
		this.steeringAgent.steering.add(separation);
		this.steeringAgent.steering.add(new FollowPathBehavior(path, 1.2));
	}

	public update(timeStep: number): void
	{
		if (this.character.world.inputManager.inputReceiver === this.character)
		{
			this.character.triggerAction('up', false);
			this.character.triggerAction('run', false);
			return;
		}

		if (this.panicSeconds > 0)
		{
			this.panicSeconds = Math.max(0, this.panicSeconds - timeStep);
			this.character.setViewVector(this.panicDirection);
			this.character.triggerAction('run', true);
			this.character.triggerAction('up', true);
			return;
		}

		this.steeringAgent.position.set(
			this.character.position.x,
			this.character.position.y,
			this.character.position.z
		);
		this.steeringAgent.neighbors.length = 0;
		const separationRadiusSquared =
			PEDESTRIAN_SEPARATION_RADIUS * PEDESTRIAN_SEPARATION_RADIUS;
		this.nearbyWalkers.forEach((walker) =>
		{
			if (walker === this)
			{
				return;
			}
			const otherPosition = walker.steeringAgent.position;
			const x = this.steeringAgent.position.x - otherPosition.x;
			const z = this.steeringAgent.position.z - otherPosition.z;
			if (x * x + z * z <= separationRadiusSquared)
			{
				this.steeringAgent.neighbors.push(walker.steeringAgent);
			}
		});
		this.steeringAgent.update(timeStep);
		this.direction.set(
			this.steeringAgent.velocity.x,
			0,
			this.steeringAgent.velocity.z
		);
		if (this.direction.lengthSq() > 0.001)
		{
			this.character.setViewVector(this.direction);
		}
		this.character.triggerAction('run', false);
		this.character.triggerAction('up', true);
	}

	public setFlooded(flooded: boolean): void
	{
		this.steeringAgent.maxSpeed = flooded ? 0.9 : 1.6;
	}

	public panicFrom(position: THREE.Vector3): void
	{
		this.panicDirection.copy(this.character.getWorldPosition(new THREE.Vector3()))
			.sub(position)
			.setY(0);
		if (this.panicDirection.lengthSq() < 0.001)
		{
			this.panicDirection.set(1, 0, 0);
		}
		this.panicDirection.normalize();
		this.panicSeconds = 5;
	}
}

export class LagosPedestrianManager
{
	private world: World;
	private graph: LagosRoadGraph;
	private routes: THREE.Vector3[][] = [];
	private walkers: SidewalkWalker[] = [];

	constructor(world: World, graph?: LagosRoadGraph)
	{
		this.world = world;
		this.graph = graph;
		if (graph === undefined)
		{
			return;
		}

		this.buildRoutes();
		this.spawnPedestrians();
	}

	private buildRoutes(): void
	{
		const center = this.graph.center;
		const longitudeScale = 111320 * Math.cos(center.latitude * Math.PI / 180);
		const edges = this.graph.edges.filter((edge) =>
			!this.isElevated(edge) && edge.geometry.coordinates.length >= 2
		).slice().sort((first, second) =>
			this.distanceFromCenter(first, center.latitude, center.longitude, longitudeScale) -
			this.distanceFromCenter(second, center.latitude, center.longitude, longitudeScale)
		);

		edges.some((edge) =>
		{
			if (this.routes.length >= PEDESTRIAN_COUNT)
			{
				return true;
			}
			const centerline = edge.geometry.coordinates.map((coordinate) =>
				new THREE.Vector3(
					64 + (coordinate[0] - center.longitude) * longitudeScale,
					0,
					64 + (center.latitude - coordinate[1]) * 111320
				)
			);
			if (centerline.some((point) =>
				point.x < -200 || point.x > 330 || point.z < -160 || point.z > 300
			))
			{
				return false;
			}

			[-1, 1].forEach((side) =>
			{
				if (this.routes.length >= PEDESTRIAN_COUNT)
				{
					return;
				}
				const route = centerline.map((point, index) =>
				{
					const previous = centerline[Math.max(0, index - 1)];
					const next = centerline[Math.min(centerline.length - 1, index + 1)];
					const tangent = next.clone().sub(previous).setY(0);
					if (tangent.lengthSq() === 0)
					{
						return point.clone();
					}
					tangent.normalize();
					return point.clone().add(new THREE.Vector3(
						-tangent.z * side * WALKWAY_OFFSET,
						0,
						tangent.x * side * WALKWAY_OFFSET
					));
				});
				if (route.length >= 2 && route[0].distanceTo(route[route.length - 1]) >= 18)
				{
					this.routes.push(route);
				}
			});
			return false;
		});
	}

	private spawnPedestrians(): void
	{
		const archetypes = [
			'Office Commuter',
			'Street Hawker',
			'Bus Commuter',
			'Market Pedestrian'
		];
		this.routes.forEach((route, index) =>
		{
			const character = new LagosCharacter({
				scene: createProceduralHuman('Lagos Pedestrian', index + 20),
				animations: withRequiredCharacterAnimations(createLocomotionClips())
			});
			const archetype = archetypes[index % archetypes.length];
			character.userData.archetype = archetype;
			character.setPosition(route[0].x, 1, route[0].z);
			const walker = new SidewalkWalker(route, this.walkers);
			character.setBehaviour(walker);
			this.walkers.push(walker);
			this.world.graphicsTierManager.registerAdaptiveMaterials(character);
			this.world.add(character);
			this.world.lagosGameplayManager.bodySwapController.register(
				character,
				archetype
			);
		});
	}

	public panicNearby(position: THREE.Vector3, radius: number): void
	{
		const radiusSquared = radius * radius;
		const walkerCharacters: Character[] = [];
		this.walkers.forEach((walker) =>
		{
			const walkerPosition = walker.character.getWorldPosition(new THREE.Vector3());
			if (walkerPosition.distanceToSquared(position) <= radiusSquared)
			{
				walker.panicFrom(position);
				walkerCharacters.push(walker.character);
			}
		});
		this.world.characters.forEach((character) =>
		{
			if (walkerCharacters.indexOf(character) !== -1 ||
				this.world.inputManager.inputReceiver === character ||
				character.userData.busPassenger === true ||
				character.occupyingSeat !== null)
			{
				return;
			}
			const archetype = character.userData.archetype;
			if (typeof archetype !== 'string' || archetype === 'Player' ||
				archetype.indexOf('Police') !== -1 || archetype.indexOf('Driver') !== -1)
			{
				return;
			}
			const characterPosition = character.getWorldPosition(new THREE.Vector3());
			if (characterPosition.distanceToSquared(position) <= radiusSquared)
			{
				character.setBehaviour(new StreetPanicReaction(character, position));
			}
		});
	}

	public setFlooded(flooded: boolean): void
	{
		this.walkers.forEach((walker) => walker.setFlooded(flooded));
	}

	private distanceFromCenter(
		edge: LagosRoadGraphEdge,
		latitude: number,
		longitude: number,
		longitudeScale: number
	): number
	{
		const coordinate = edge.geometry.coordinates[0];
		const x = 64 + (coordinate[0] - longitude) * longitudeScale;
		const z = 64 + (latitude - coordinate[1]) * 111320;
		return (x - 64) * (x - 64) + (z - 64) * (z - 64);
	}

	private isElevated(edge: LagosRoadGraphEdge): boolean
	{
		const properties = edge.properties;
		return properties.bridge === true ||
			(typeof properties.bridge === 'string' &&
				properties.bridge.toLowerCase() === 'yes') ||
			Number(properties.layer) > 0;
	}
}
