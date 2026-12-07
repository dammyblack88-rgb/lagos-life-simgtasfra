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
import { LagosRoadGraph, LagosRoadGraphEdge } from './LagosTrafficManager';
import { World } from './World';

const PEDESTRIAN_COUNT = 4;
const WALKWAY_OFFSET = 4.5;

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

	private route: THREE.Vector3[];
	private targetIndex: number = 1;
	private direction: number = 1;
	private panicSeconds: number = 0;
	private panicDirection: THREE.Vector3 = new THREE.Vector3();

	constructor(route: THREE.Vector3[])
	{
		this.route = route;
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

		const target = this.route[this.targetIndex];
		if (target === undefined)
		{
			return;
		}
		const offset = target.clone().sub(this.character.position).setY(0);
		if (offset.length() < 1.2)
		{
			this.targetIndex += this.direction;
			if (this.targetIndex >= this.route.length - 1 || this.targetIndex <= 0)
			{
				this.direction *= -1;
			}
			return;
		}

		this.character.setViewVector(offset);
		this.character.triggerAction('run', false);
		this.character.triggerAction('up', true);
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
			const walker = new SidewalkWalker(route);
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
