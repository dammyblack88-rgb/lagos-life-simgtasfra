import * as THREE from 'three';
import * as CANNON from 'cannon';

import { Character } from '../characters/Character';
import { LagosCharacter } from '../characters/LagosCharacter';
import { RandomBehaviour } from '../characters/character_ai/RandomBehaviour';
import { Idle } from '../characters/character_states/Idle';
import { SeatType } from '../enums/SeatType';
import { ICharacterAI } from '../interfaces/ICharacterAI';
import { IUpdatable } from '../interfaces/IUpdatable';
import {
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from '../lagos/ProceduralHuman';
import { Car } from '../vehicles/Car';
import { DanfoBus } from '../vehicles/DanfoBus';
import { KekeNapep } from '../vehicles/KekeNapep';
import { Vehicle } from '../vehicles/Vehicle';
import { VehicleSeat } from '../vehicles/VehicleSeat';
import { World } from './World';

export interface LagosRoadGraphEdge
{
	geometry: {
		type: 'LineString';
		coordinates: [number, number][];
	};
	properties: {
		u: number | string;
		v: number | string;
		oneway?: boolean | string;
		bridge?: boolean | string;
		layer?: number | string;
		highway?: string;
	};
}

export interface LagosRoadGraphData
{
	data_source: 'osm_verified';
	network_type: 'drive';
	nodes: unknown[];
	edges: LagosRoadGraphEdge[];
}

export interface LagosRoadGraph extends LagosRoadGraphData
{
	source: string;
	center: {
		latitude: number;
		longitude: number;
	};
}

interface TrafficEdge
{
	from: string;
	to: string;
	coordinates: THREE.Vector3[];
	oneway: boolean;
	roadHeight: number;
	highway?: string;
}

type TrafficIncidentType = 'double_park' | 'breakdown' | 'highway_accident';

interface TrafficAgent
{
	vehicle: Car;
	driver: LagosCharacter;
	edge: TrafficEdge;
	targetIndex: number;
	hijackHandled: boolean;
	incidentType?: TrafficIncidentType;
	incidentRemainingSeconds: number;
	pursuitTarget?: Character;
	pursuitRoute: THREE.Vector3[];
	pursuitRouteIndex: number;
	pursuitRefreshSeconds: number;
}

interface UnknownRecord
{
	[key: string]: unknown;
}

const TRAFFIC_FLEET_SIZE = 4;
const TRAFFIC_SPAWN_INTERVAL = 0.8;
const TRAFFIC_WORLD_BOUNDS = {
	minX: -205,
	maxX: 205,
	minZ: -160,
	maxZ: 145
};

function isRecord(value: unknown): value is UnknownRecord
{
	return typeof value === 'object' && value !== null;
}

function isRoadGraphEdge(value: unknown): value is LagosRoadGraphEdge
{
	if (!isRecord(value) || !isRecord(value.geometry) || !isRecord(value.properties))
	{
		return false;
	}

	const coordinates = value.geometry.coordinates;
	if (value.geometry.type !== 'LineString' || !Array.isArray(coordinates) ||
		coordinates.length < 2)
	{
		return false;
	}

	const properties = value.properties;
	const hasNodeIds =
		(typeof properties.u === 'number' || typeof properties.u === 'string') &&
		(typeof properties.v === 'number' || typeof properties.v === 'string');
	return hasNodeIds && coordinates.every((coordinate) =>
		Array.isArray(coordinate) &&
		typeof coordinate[0] === 'number' && Number.isFinite(coordinate[0]) &&
		typeof coordinate[1] === 'number' && Number.isFinite(coordinate[1])
	);
}

export function isLagosRoadGraphData(value: unknown): value is LagosRoadGraphData
{
	if (!isRecord(value) || value.data_source !== 'osm_verified' ||
		value.network_type !== 'drive' || !Array.isArray(value.nodes) ||
		!Array.isArray(value.edges))
	{
		return false;
	}

	return value.edges.every(isRoadGraphEdge);
}

class EjectedDriverReaction implements ICharacterAI
{
	public character: Character;
	private direction: THREE.Vector3;
	private elapsed: number = 0;

	constructor(character: Character, vehiclePosition: THREE.Vector3)
	{
		this.character = character;
		this.direction = character.getWorldPosition(new THREE.Vector3())
			.sub(vehiclePosition)
			.setY(0);

		if (this.direction.lengthSq() === 0)
		{
			this.direction.set(1, 0, 0);
		}
		this.direction.normalize();
	}

	public update(timeStep: number): void
	{
		this.elapsed += timeStep;
		if (this.elapsed < 1.5)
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

export class LagosTrafficManager implements IUpdatable
{
	public updateOrder: number = 3;

	private world: World;
	private graph: LagosRoadGraph | undefined;
	private outgoingEdges: { [nodeId: string]: TrafficEdge[] } = {};
	private nodePositions: { [nodeId: string]: THREE.Vector3 } = {};
	private spawnCandidates: TrafficEdge[] = [];
	private agents: TrafficAgent[] = [];
	private ownedFleetAgents: TrafficAgent[] = [];
	private policeAgents: TrafficAgent[] = [];
	private requestedOwnedFleetSize: number = 0;
	private spawnTimer: number = 0;
	private spawnCandidateIndex: number = 0;
	private ownedSpawnCandidateIndex: number = 0;
	private policeResponseLevel: number = 0;
	private flooded: boolean = false;
	private floodCenter?: THREE.Vector3;
	private floodSplashTime: number = 0;
	private roadblockMesh?: THREE.Mesh;
	private roadblockBody?: CANNON.Body;

	constructor(world: World, graph?: LagosRoadGraph)
	{
		this.world = world;
		this.graph = graph;
		if (graph !== undefined)
		{
			this.buildDirectedGraph();
		}
		world.registerUpdatable(this);
	}

	public setFlooded(flooded: boolean, position?: THREE.Vector3): void
	{
		this.flooded = flooded;
		this.floodCenter = flooded && position !== undefined ? position.clone() : undefined;
	}

	public getRepairableVehicle(
		position: THREE.Vector3,
		maxDistance: number
	): Vehicle | undefined
	{
		let nearest: Vehicle | undefined;
		let nearestDistance = maxDistance;
		this.agents.forEach((agent) =>
		{
			if ((agent.incidentType !== 'breakdown' &&
				agent.incidentType !== 'highway_accident') ||
				agent.incidentRemainingSeconds <= 0 ||
				(!(agent.vehicle instanceof DanfoBus) &&
					!(agent.vehicle instanceof KekeNapep)))
			{
				return;
			}
			const distance = agent.vehicle.getWorldPosition(new THREE.Vector3())
				.distanceTo(position);
			if (distance < nearestDistance)
			{
				nearest = agent.vehicle;
				nearestDistance = distance;
			}
		});
		return nearest;
	}

	public repairTrafficVehicle(vehicle: Vehicle): boolean
	{
		const agent = this.agents.find((candidate) =>
			candidate.vehicle === vehicle &&
			candidate.incidentRemainingSeconds > 0 &&
			(candidate.incidentType === 'breakdown' ||
				candidate.incidentType === 'highway_accident')
		);
		if (agent === undefined ||
			(!(vehicle instanceof DanfoBus) && !(vehicle instanceof KekeNapep)))
		{
			return false;
		}

		agent.incidentRemainingSeconds = 0;
		agent.incidentType = undefined;
		this.removeTrafficIncidentVisual(vehicle);
		vehicle.triggerAction('throttle', false);
		vehicle.triggerAction('brake', false);
		return true;
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.floodSplashTime += unscaledTimeStep;
		this.world.vehicles.forEach((vehicle) => this.updateFloodSplash(vehicle));
		if (this.graph === undefined || !this.world.assetLoader.isReady)
		{
			return;
		}

		if (this.ownedFleetAgents.length < this.requestedOwnedFleetSize)
		{
			this.setOwnedDanfoFleetSize(this.requestedOwnedFleetSize);
		}
		this.agents.forEach((agent) => this.updateAgent(agent, timeStep));
		this.ownedFleetAgents.forEach((agent) => this.updateAgent(agent, timeStep));
		this.policeAgents.forEach((agent) => this.updateAgent(agent, timeStep));

		if (this.agents.length >= TRAFFIC_FLEET_SIZE ||
			this.spawnCandidateIndex >= this.spawnCandidates.length)
		{
			return;
		}

		if (!this.hasActivePlayer())
		{
			return;
		}

		this.spawnTimer += unscaledTimeStep;
		if (this.spawnTimer >= TRAFFIC_SPAWN_INTERVAL)
		{
			this.spawnTimer = 0;
			this.spawnNextVehicle();
		}
	}

	public getRoadsideBusinessLocations(
		minX: number,
		minZ: number,
		maxX: number,
		maxZ: number,
		limit: number
	): Array<{ position: THREE.Vector3; rotation: number; elevation: number }>
	{
		if (this.graph === undefined || limit <= 0)
		{
			return [];
		}

		const candidates: Array<{
			position: THREE.Vector3;
			rotation: number;
			elevation: number;
			priority: number;
		}> = [];
		const center = this.graph.center;
		const longitudeScale = 111320 * Math.cos(center.latitude * Math.PI / 180);
		this.graph.edges.forEach((edge, edgeIndex) =>
		{
			if (this.isElevated(edge.properties))
			{
				return;
			}
			const highway = edge.properties.highway;
			const priority = highway === 'motorway' || highway === 'trunk' ||
				highway === 'primary' || highway === 'secondary' ||
				highway === 'tertiary' ? 0 : 1;
			for (let index = 1; index < edge.geometry.coordinates.length; index++)
			{
				const startCoordinate = edge.geometry.coordinates[index - 1];
				const endCoordinate = edge.geometry.coordinates[index];
				const startX = 64 + (startCoordinate[0] - center.longitude) * longitudeScale;
				const startZ = 64 + (center.latitude - startCoordinate[1]) * 111320;
				const endX = 64 + (endCoordinate[0] - center.longitude) * longitudeScale;
				const endZ = 64 + (center.latitude - endCoordinate[1]) * 111320;
				const dx = endX - startX;
				const dz = endZ - startZ;
				const length = Math.sqrt(dx * dx + dz * dz);
				if (length < 12)
				{
					continue;
				}
				const side = (edgeIndex + index) % 2 === 0 ? 1 : -1;
				const position = new THREE.Vector3(
					(startX + endX) * 0.5 - dz / length * side * 8,
					0,
					(startZ + endZ) * 0.5 + dx / length * side * 8
				);
				if (position.x < minX + 6 || position.x > maxX - 6 ||
					position.z < minZ + 6 || position.z > maxZ - 6)
				{
					continue;
				}
				candidates.push({
					position,
					rotation: Math.atan2(dx, dz),
					elevation: 0,
					priority
				});
			}
		});

		const centerX = (minX + maxX) * 0.5;
		const centerZ = (minZ + maxZ) * 0.5;
		candidates.sort((first, second) =>
			first.priority - second.priority ||
			Math.pow(first.position.x - centerX, 2) +
				Math.pow(first.position.z - centerZ, 2) -
			(Math.pow(second.position.x - centerX, 2) +
				Math.pow(second.position.z - centerZ, 2))
		);
		const selected: Array<{
			position: THREE.Vector3;
			rotation: number;
			elevation: number;
		}> = [];
		candidates.forEach((candidate) =>
		{
			if (selected.length >= limit ||
				selected.some((location) =>
					location.position.distanceToSquared(candidate.position) < 34 * 34
				))
			{
				return;
			}
			selected.push({
				position: candidate.position,
				rotation: candidate.rotation,
				elevation: candidate.elevation
			});
		});
		return selected;
	}

	private buildDirectedGraph(): void
	{
		const center = this.graph.center;
		const longitudeScale = 111320 * Math.cos(center.latitude * Math.PI / 180);

		this.graph.edges.forEach((feature) =>
		{
			const edge: TrafficEdge = {
				from: String(feature.properties.u),
				to: String(feature.properties.v),
				coordinates: feature.geometry.coordinates.map((coordinate) =>
					new THREE.Vector3(
						64 + (coordinate[0] - center.longitude) * longitudeScale,
						0,
						64 + (center.latitude - coordinate[1]) * 111320
					)
				),
				oneway: this.isOneWay(feature.properties.oneway),
				roadHeight: this.isElevated(feature.properties) ? 8.25 : 0,
				highway: feature.properties.highway
			};

			if (edge.coordinates.length < 2 || !edge.coordinates.every(this.isWithinTrafficBounds))
			{
				return;
			}

			this.nodePositions[edge.from] = edge.coordinates[0];
			this.nodePositions[edge.to] = edge.coordinates[edge.coordinates.length - 1];
			if (this.outgoingEdges[edge.from] === undefined)
			{
				this.outgoingEdges[edge.from] = [];
			}
			this.outgoingEdges[edge.from].push(edge);
			this.spawnCandidates.push(edge);
		});

		this.spawnCandidates.sort((first, second) =>
			this.distanceFromWorldOrigin(first.coordinates[0]) -
			this.distanceFromWorldOrigin(second.coordinates[0])
		);
	}

	public getRoadRoute(start: THREE.Vector3, target: THREE.Vector3): THREE.Vector3[]
	{
		const nodeIds = Object.keys(this.nodePositions);
		if (nodeIds.length === 0)
		{
			return [start.clone(), target.clone()];
		}

		let startNode = nodeIds[0];
		let targetNode = nodeIds[0];
		let startDistance = Number.POSITIVE_INFINITY;
		let targetDistance = Number.POSITIVE_INFINITY;
		nodeIds.forEach((nodeId) =>
		{
			const position = this.nodePositions[nodeId];
			const fromStart = position.distanceToSquared(start);
			const fromTarget = position.distanceToSquared(target);
			if (fromStart < startDistance)
			{
				startDistance = fromStart;
				startNode = nodeId;
			}
			if (fromTarget < targetDistance)
			{
				targetDistance = fromTarget;
				targetNode = nodeId;
			}
		});

		const queue = [startNode];
		const visited: { [nodeId: string]: boolean } = {};
		const previous: { [nodeId: string]: string } = {};
		visited[startNode] = true;
		let cursor = 0;
		let routeFound = startNode === targetNode;
		while (cursor < queue.length && queue.length <= 4000 && !routeFound)
		{
			const current = queue[cursor++];
			(this.outgoingEdges[current] || []).some((edge) =>
			{
				if (visited[edge.to])
				{
					return false;
				}
				visited[edge.to] = true;
				previous[edge.to] = current;
				queue.push(edge.to);
				if (edge.to === targetNode)
				{
					routeFound = true;
					return true;
				}
				return false;
			});
		}

		if (!routeFound)
		{
			return [start.clone(), target.clone()];
		}

		const routeNodes = [targetNode];
		while (routeNodes[routeNodes.length - 1] !== startNode)
		{
			const parent = previous[routeNodes[routeNodes.length - 1]];
			if (parent === undefined)
			{
				return [start.clone(), target.clone()];
			}
			routeNodes.push(parent);
		}
		routeNodes.reverse();
		return [start.clone()].concat(
			routeNodes.map((nodeId) => this.nodePositions[nodeId].clone()),
			[target.clone()]
		);
	}

	public setPoliceResponse(level: number, target?: Character): void
	{
		const nextLevel = Math.max(0, Math.min(5, Math.floor(level)));
		const desiredCount = nextLevel === 0 ? 0 : nextLevel >= 5 ? 3 :
			nextLevel >= 3 ? 2 : 1;
		if (nextLevel === 0 || target === undefined || this.graph === undefined)
		{
			this.policeAgents.forEach((agent) =>
			{
				this.world.remove(agent.vehicle);
				this.world.remove(agent.driver);
			});
			this.policeAgents = [];
			this.removeRoadblock();
			this.policeResponseLevel = 0;
			return;
		}

		if (this.policeResponseLevel !== nextLevel)
		{
			this.policeAgents.forEach((agent) =>
			{
				this.world.remove(agent.vehicle);
				this.world.remove(agent.driver);
			});
			this.policeAgents = [];
		}
		this.policeResponseLevel = nextLevel;

		const targetPosition = target.getWorldPosition(new THREE.Vector3());
		while (this.policeAgents.length < desiredCount)
		{
			const occupiedPositions = this.policeAgents.map((agent) => agent.vehicle.position);
			const candidates = this.spawnCandidates.filter((edge) =>
			{
				const position = edge.coordinates[0];
				const distance = position.distanceTo(targetPosition);
				return edge.roadHeight < 1 && distance >= 22 && distance <= 145 &&
					occupiedPositions.every((occupied) => occupied.distanceTo(position) >= 24);
			}).sort((first, second) =>
				first.coordinates[0].distanceToSquared(targetPosition) -
				second.coordinates[0].distanceToSquared(targetPosition)
			);
			if (candidates.length === 0)
			{
				break;
			}

			const agent = this.createTrafficVehicle(candidates[0], false, nextLevel);
			agent.vehicle.name = nextLevel >= 5 ?
				'Pepper_Armored_Pursuit_Unit' : nextLevel >= 3 ?
					'Pepper_Police_Interceptor' : 'Pepper_Police_Cruiser';
			agent.pursuitTarget = target;
			agent.pursuitRoute = this.getRoadRoute(agent.vehicle.position, targetPosition);
			agent.pursuitRouteIndex = 1;
			agent.pursuitRefreshSeconds = 0;
			this.policeAgents.push(agent);
		}

		if (nextLevel >= 3)
		{
			this.createRoadblock(target);
		}
		else
		{
			this.removeRoadblock();
		}
	}

	private isOneWay(value: boolean | string | undefined): boolean
	{
		return value === true || value === '1' || value === '-1' ||
			(typeof value === 'string' && value.toLowerCase() === 'yes');
	}

	private isElevated(properties: LagosRoadGraphEdge['properties']): boolean
	{
		return properties.bridge === true ||
			(typeof properties.bridge === 'string' && properties.bridge.toLowerCase() === 'yes') ||
			Number(properties.layer) > 0;
	}

	private isWithinTrafficBounds(point: THREE.Vector3): boolean
	{
		return point.x > TRAFFIC_WORLD_BOUNDS.minX && point.x < TRAFFIC_WORLD_BOUNDS.maxX &&
			point.z > TRAFFIC_WORLD_BOUNDS.minZ && point.z < TRAFFIC_WORLD_BOUNDS.maxZ;
	}

	private distanceFromWorldOrigin(point: THREE.Vector3): number
	{
		return point.distanceTo(new THREE.Vector3(64, 0, 64));
	}

	private hasActivePlayer(): boolean
	{
		const receiver = this.world.inputManager.inputReceiver;
		return receiver instanceof Character && this.world.characters.indexOf(receiver) !== -1;
	}

	public setOwnedDanfoFleetSize(requestedSize: number): void
	{
		const targetSize = Math.max(0, Math.min(4, Math.floor(requestedSize)));
		this.requestedOwnedFleetSize = targetSize;
		if (this.graph === undefined || this.spawnCandidates.length === 0 ||
			!this.world.assetLoader.isReady)
		{
			return;
		}
		while (this.ownedFleetAgents.length < targetSize &&
			this.ownedSpawnCandidateIndex < this.spawnCandidates.length)
		{
			const edge = this.spawnCandidates[this.ownedSpawnCandidateIndex];
			const position = edge.coordinates[0];
			this.ownedSpawnCandidateIndex++;
			if (this.distanceFromWorldOrigin(position) > 230 ||
				this.agents.concat(this.ownedFleetAgents).some((agent) =>
					agent.vehicle.position.distanceTo(position) < 28
				))
			{
				continue;
			}
			this.createTrafficVehicle(edge, true);
		}
	}

	private spawnNextVehicle(): void
	{
		let candidatesChecked = 0;
		while (this.spawnCandidateIndex < this.spawnCandidates.length && candidatesChecked < 50)
		{
			const edge = this.spawnCandidates[this.spawnCandidateIndex];
			const position = edge.coordinates[0];
			candidatesChecked++;

			if (this.distanceFromWorldOrigin(position) > 230)
			{
				this.spawnCandidateIndex++;
				continue;
			}

			if (this.agents.concat(this.ownedFleetAgents).some((agent) =>
				agent.vehicle.position.distanceTo(position) < 28
			))
			{
				this.spawnCandidateIndex++;
				continue;
			}

			this.createTrafficVehicle(edge);
			this.spawnCandidateIndex++;
			return;
		}
	}

	private createTrafficVehicle(
		edge: TrafficEdge,
		ownedFleet: boolean = false,
		policeTier: number = 0
	): TrafficAgent
	{
		const agentCount = this.agents.length + this.ownedFleetAgents.length;
		const isKeke = policeTier === 0 && !ownedFleet && agentCount % 4 === 3;
		const isDanfo = policeTier === 0 &&
			(ownedFleet || (!isKeke && agentCount % 2 === 0));
		const incidentType = this.selectTrafficIncident(
			edge,
			agentCount,
			ownedFleet,
			policeTier
		);
		const danfoModelId = this.world.assetLoader.getLoadedAssetIdByTag(
			'vehicles',
			['danfo', 'bus']
		);
		const kekeModelId = isKeke ? this.world.assetLoader.getLoadedAssetIdByTag(
			'vehicles',
			['keke']
		) : undefined;
		const model = isDanfo ?
			DanfoBus.createModel(danfoModelId === undefined ?
				undefined : this.world.assetLoader.cloneModel(danfoModelId)) :
			isKeke ?
				KekeNapep.createModel(kekeModelId === undefined ?
					undefined : this.world.assetLoader.cloneModel(kekeModelId)) :
			this.createCarModel(policeTier >= 5 ? 0x182b43 :
				policeTier >= 3 ? 0x244d7a : 0x31588d, policeTier === 0);
		if (policeTier > 0)
		{
			this.addPoliceLightbar(model.scene, policeTier >= 5);
		}
		if (incidentType === 'breakdown' || incidentType === 'highway_accident')
		{
			this.addTrafficIncidentVisual(model.scene);
		}
		const vehicle = isDanfo ?
			new DanfoBus(model, this.world.lagosGameplayManager) :
			isKeke ?
				new KekeNapep(model, this.world.lagosGameplayManager) :
			new Car(model, policeTier > 0 ? 'commercial' : 'private');
		const start = edge.coordinates[0];
		const direction = edge.coordinates[1].clone().sub(start).setY(0).normalize();
		const yaw = Math.atan2(direction.x, direction.z);
		const spawnPosition = new THREE.Vector3(
			start.x,
			edge.roadHeight + vehicle.groundedOriginOffset,
			start.z
		);
		if (incidentType !== undefined)
		{
			const shoulderOffset = incidentType === 'double_park' ? 2.3 : 2.0;
			spawnPosition.add(new THREE.Vector3(
				-direction.z * shoulderOffset,
				0,
				direction.x * shoulderOffset
			));
		}

		vehicle.userData.trafficManaged = true;
		vehicle.setPosition(spawnPosition.x, spawnPosition.y, spawnPosition.z);
		vehicle.setQuaternion(new THREE.Quaternion().setFromAxisAngle(
			new THREE.Vector3(0, 1, 0),
			yaw
		));
		vehicle.spawnPoint = new THREE.Object3D();
		vehicle.spawnPoint.position.copy(spawnPosition);
		this.world.add(vehicle);

		const driverSeat = vehicle.seats.filter((seat) => seat.type === SeatType.Driver)[0];
		if (driverSeat === undefined)
		{
			throw new Error('Procedural Lagos traffic vehicles must provide a driver seat.');
		}

		const driver = new LagosCharacter({
			scene: createProceduralHuman(
				policeTier > 0 ? 'Lagos Police Officer' : 'Traffic Driver',
				agentCount
			),
			animations: withRequiredCharacterAnimations(createLocomotionClips())
		});
		driver.userData.archetype = policeTier > 0 ? 'Police Pursuit Driver' : ownedFleet ?
			'Fleet Danfo Driver' : isDanfo ? 'Danfo Driver' :
				isKeke ? 'Keke Driver' : 'Traffic Driver';
		this.world.graphicsTierManager.registerAdaptiveMaterials(driver);
		this.world.add(driver);
		driver.teleportToVehicle(vehicle, driverSeat);
		this.world.lagosGameplayManager.bodySwapController.register(driver, driver.userData.archetype);
		if (vehicle instanceof KekeNapep)
		{
			this.createKekePassenger(vehicle, agentCount);
		}

		const agent: TrafficAgent = {
			vehicle,
			driver,
			edge,
			targetIndex: 1,
			hijackHandled: false,
			incidentType,
			incidentRemainingSeconds: this.getIncidentDuration(incidentType),
			pursuitRoute: [],
			pursuitRouteIndex: 0,
			pursuitRefreshSeconds: 0
		};
		if (policeTier > 0)
		{
			vehicle.userData.policePursuit = true;
		}
		else if (ownedFleet)
		{
			vehicle.name = 'Owned_Danfo_Fleet_' + this.ownedFleetAgents.length;
			vehicle.userData.businessFleet = true;
			this.ownedFleetAgents.push(agent);
		}
		else
		{
			this.agents.push(agent);
		}
		return agent;
	}

	private createKekePassenger(vehicle: KekeNapep, index: number): void
	{
		const seat = vehicle.getPassengerSeats().filter(
			(passengerSeat) => passengerSeat.occupiedBy === null
		)[0];
		if (seat === undefined)
		{
			return;
		}

		const passenger = new LagosCharacter({
			scene: createProceduralHuman('Keke Passenger', index + 29),
			animations: withRequiredCharacterAnimations(createLocomotionClips())
		});
		passenger.name = 'Lagos_Keke_Passenger_' + index;
		passenger.userData.archetype = 'Keke Passenger';
		this.world.graphicsTierManager.registerAdaptiveMaterials(passenger);
		this.world.add(passenger);
		passenger.setPhysicsEnabled(false);

		vehicle.updateMatrixWorld(true);
		passenger.position.copy(seat.seatPointObject.getWorldPosition(new THREE.Vector3()));
		vehicle.attach(passenger);
		passenger.position.set(
			seat.seatPointObject.position.x,
			seat.seatPointObject.position.y + 0.6,
			seat.seatPointObject.position.z
		);
		passenger.occupySeat(seat);
		passenger.setState(new Idle(passenger));
		this.world.lagosGameplayManager.bodySwapController.register(passenger, 'Keke Passenger');
	}

	private selectTrafficIncident(
		edge: TrafficEdge,
		agentCount: number,
		ownedFleet: boolean,
		policeTier: number
	): TrafficIncidentType | undefined
	{
		if (ownedFleet || policeTier > 0)
		{
			return undefined;
		}
		const start = edge.coordinates[0];
		const seed = Math.abs(Math.round(
			start.x * 17 + start.z * 31 + agentCount * 53
		)) % 100;
		const isHighway = edge.highway === 'motorway' || edge.highway === 'trunk';
		if (isHighway && seed < 4)
		{
			return 'highway_accident';
		}
		if (seed < 9)
		{
			return 'breakdown';
		}
		if (!isHighway && seed < 24)
		{
			return 'double_park';
		}
		return undefined;
	}

	private getIncidentDuration(incidentType?: TrafficIncidentType): number
	{
		if (incidentType === 'highway_accident')
		{
			return 45;
		}
		if (incidentType === 'breakdown')
		{
			return 24;
		}
		return incidentType === 'double_park' ? 12 : 0;
	}

	private addTrafficIncidentVisual(scene: THREE.Object3D): void
	{
		const hood = new THREE.Mesh(
			new THREE.BoxGeometry(1.05, 0.12, 0.72),
			new THREE.MeshStandardMaterial({ color: 0x263e48, roughness: 0.7 })
		);
		hood.name = 'Open_Hood_Breakdown';
		hood.position.set(0, 1.06, 0.9);
		hood.rotation.x = -0.55;

		const warningTriangle = new THREE.Mesh(
			new THREE.ConeGeometry(0.28, 0.62, 3),
			new THREE.MeshBasicMaterial({ color: 0xff5b28 })
		);
		warningTriangle.name = 'Traffic_Incident_Warning_Triangle';
		warningTriangle.position.set(0, 0.38, -2.05);
		warningTriangle.rotation.y = Math.PI;
		scene.add(hood, warningTriangle);
	}

	private removeTrafficIncidentVisual(vehicle: Vehicle): void
	{
		[
			'Open_Hood_Breakdown',
			'Traffic_Incident_Warning_Triangle'
		].forEach((name) =>
		{
			const visual = vehicle.getObjectByName(name) as THREE.Mesh;
			if (visual === undefined)
			{
				return;
			}
			visual.geometry.dispose();
			const materials = Array.isArray(visual.material) ?
				visual.material : [visual.material];
			materials.forEach((material) => material.dispose());
			visual.parent.remove(visual);
		});
	}

	public createOwnedCar(position: THREE.Vector3): Car
	{
		const vehicle = new Car(this.createCarModel(0x293d53));
		vehicle.name = 'Family_Owned_Sedan';
		vehicle.userData.playerOwned = true;
		vehicle.performanceMultiplier = 1.4;
		const groundY = this.world.getGroundY(position.x, position.z, position.y + 3, 8);
		const spawnY = groundY === undefined ? position.y : groundY + vehicle.groundedOriginOffset;
		vehicle.setPosition(position.x, spawnY, position.z);
		vehicle.spawnPoint = new THREE.Object3D();
		vehicle.spawnPoint.position.set(position.x, spawnY, position.z);
		this.world.graphicsTierManager.registerAdaptiveMaterials(vehicle);
		this.world.add(vehicle);
		return vehicle;
	}

	private createCarModel(bodyColor: number = 0xb84524, useImportedSedan: boolean = false): any
	{
		const scene = new THREE.Group();
		scene.name = 'Lagos_Traffic_Sedan';
		const sedanModelId = useImportedSedan ?
			this.world.assetLoader.getLoadedAssetIdByTag(
				'vehicles',
				['sedan', 'taxi', 'car']
			) : undefined;
		const importedVisual = sedanModelId === undefined ? undefined :
			this.world.assetLoader.cloneModel(sedanModelId);
		const fallbackVisuals = new THREE.Group();
		fallbackVisuals.name = 'Traffic_Car_Fallback_Visuals';
		scene.add(fallbackVisuals);
		const addBox = (
			name: string,
			size: THREE.Vector3,
			position: THREE.Vector3,
			material: THREE.Material
		): THREE.Mesh =>
		{
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
			mesh.name = name;
			mesh.position.copy(position);
			fallbackVisuals.add(mesh);
			return mesh;
		};

		if (importedVisual === undefined)
		{
			const bodyMaterial = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.78 });
			const roofMaterial = new THREE.MeshStandardMaterial({ color: 0x263e48, roughness: 0.45 });
			const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.92 });
			const glassMaterial = new THREE.MeshStandardMaterial({
				color: 0x527280,
				metalness: 0.08,
				roughness: 0.3,
				transparent: true,
				opacity: 0.82
			});
			const tireGeometry = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10);

			addBox('Traffic_Car_Body', new THREE.Vector3(1.7, 0.62, 3.7), new THREE.Vector3(0, 0.63, 0), bodyMaterial);
			addBox('Traffic_Car_Roof', new THREE.Vector3(1.42, 0.72, 1.85), new THREE.Vector3(0, 1.28, -0.05), roofMaterial);
			addBox('Traffic_Car_Windshield', new THREE.Vector3(1.34, 0.52, 0.06), new THREE.Vector3(0, 1.29, 0.92), glassMaterial);
			addBox('Traffic_Car_Rear_Window', new THREE.Vector3(1.34, 0.52, 0.06), new THREE.Vector3(0, 1.29, -1.02), glassMaterial);

			[-1, 1].forEach((side) =>
			{
				[-1, 1].forEach((axle) =>
				{
					const wheel = new THREE.Mesh(tireGeometry, tireMaterial);
					this.addCarWheelMarker(wheel, side, axle);
					wheel.position.set(side * 0.86, 0.34, axle * 1.12);
					wheel.rotation.z = Math.PI / 2;
					scene.add(wheel);
				});
			});
		}
		else
		{
			const visualPlacement = new THREE.Group();
			visualPlacement.add(importedVisual);
			visualPlacement.updateMatrixWorld(true);
			const bounds = new THREE.Box3().setFromObject(visualPlacement);
			if (bounds.isEmpty())
			{
				throw new Error('The imported sedan asset contains no visible geometry.');
			}
			const size = bounds.getSize(new THREE.Vector3());
			const center = bounds.getCenter(new THREE.Vector3());
			const scale = 4.1 / Math.max(size.z, 0.01);
			visualPlacement.scale.setScalar(scale);
			visualPlacement.position.set(
				-center.x * scale,
				-bounds.min.y * scale,
				-center.z * scale
			);
			visualPlacement.name = 'Imported_Traffic_Sedan';
			scene.add(visualPlacement);

			[-1, 1].forEach((side) =>
			{
				[-1, 1].forEach((axle) =>
				{
					const wheel = new THREE.Object3D();
					this.addCarWheelMarker(wheel, side, axle);
					wheel.position.set(side * 0.86, 0.34, axle * 1.12);
					scene.add(wheel);
				});
			});
		}

		const collision = new THREE.Object3D();
		collision.name = 'Traffic_Car_Collision';
		collision.position.y = 0.9;
		collision.scale.set(0.88, 0.9, 1.92);
		collision.userData.data = 'collision';
		collision.userData.shape = 'box';
		scene.add(collision);

		const entry = new THREE.Object3D();
		entry.name = 'Traffic_Car_Driver_Entry';
		entry.position.set(1.05, 0.1, 0.72);
		scene.add(entry);

		const seat = new THREE.Object3D();
		seat.name = 'Traffic_Car_Driver_Seat';
		seat.position.set(0.35, 0.84, 0.55);
		seat.userData.data = 'seat';
		seat.userData.seat_type = SeatType.Driver;
		seat.userData.entry_points = entry.name;
		scene.add(seat);

		return { scene, animations: [] };
	}

	private addCarWheelMarker(wheel: THREE.Object3D, side: number, axle: number): void
	{
		wheel.name = 'Traffic_Car_Wheel_' + side + '_' + axle;
		wheel.userData.data = 'wheel';
		wheel.userData.steering = axle > 0 ? 'true' : 'false';
		wheel.userData.drive = axle > 0 ? 'fwd' : 'rwd';
	}

	private updateAgent(agent: TrafficAgent, timeStep: number): void
	{
		if (agent.vehicle.userData.trafficHijacked === true)
		{
			if (!agent.hijackHandled)
			{
				agent.driver.setBehaviour(new EjectedDriverReaction(
					agent.driver,
					agent.vehicle.getWorldPosition(new THREE.Vector3())
				));
				agent.hijackHandled = true;
			}
			return;
		}

		const driverSeat = agent.vehicle.seats.filter(
			(seat) => seat.type === SeatType.Driver
		)[0];
		if (driverSeat === undefined || driverSeat.occupiedBy !== agent.driver)
		{
			return;
		}
		const controller = agent.vehicle.controllingCharacter;
		if (controller !== undefined && controller !== agent.driver &&
			!agent.vehicle.seats.some((seat) =>
				seat !== driverSeat && seat === controller.occupyingSeat
			))
		{
			return;
		}

		if (agent.pursuitTarget !== undefined)
		{
			this.updatePursuitAgent(agent, timeStep);
			return;
		}

		if (agent.incidentRemainingSeconds > 0)
		{
			agent.incidentRemainingSeconds = Math.max(
				0,
				agent.incidentRemainingSeconds - timeStep
			);
			agent.vehicle.triggerAction('throttle', false);
			agent.vehicle.triggerAction('brake', true);
			agent.vehicle.rayCastVehicle.chassisBody.velocity.set(0, 0, 0);
			agent.vehicle.rayCastVehicle.chassisBody.angularVelocity.set(0, 0, 0);
			return;
		}
		if (agent.incidentType !== undefined)
		{
			this.removeTrafficIncidentVisual(agent.vehicle);
			agent.incidentType = undefined;
		}

		let target = agent.edge.coordinates[agent.targetIndex];
		if (target === undefined)
		{
			const nextEdge = this.chooseNextEdge(agent.edge);
			if (nextEdge === undefined)
			{
				this.stopAtRouteEnd(agent.vehicle);
				return;
			}

			agent.edge = nextEdge;
			agent.targetIndex = 1;
			target = nextEdge.coordinates[agent.targetIndex];
		}

		if (target === undefined)
		{
			this.stopAtRouteEnd(agent.vehicle);
			return;
		}

		const toTarget = target.clone().sub(agent.vehicle.position).setY(0);
		if (toTarget.length() < 5)
		{
			agent.targetIndex++;
			return;
		}

		const forward = new THREE.Vector3(0, 0, 1)
			.applyQuaternion(agent.vehicle.quaternion)
			.setY(0)
			.normalize();
		const desired = toTarget.normalize();
		const steeringAngle = Math.atan2(
			forward.z * desired.x - forward.x * desired.z,
			forward.dot(desired)
		);
		agent.vehicle.triggerAction('left', steeringAngle < -0.12);
		agent.vehicle.triggerAction('right', steeringAngle > 0.12);

		const speed = Math.abs(agent.vehicle.speed);
		const speedLimit = this.isInFloodZone(agent.vehicle.position) ? 7 : 12;
		agent.vehicle.triggerAction('throttle', speed < speedLimit);
		agent.vehicle.triggerAction('brake', speed > speedLimit + 3);
	}

	private updatePursuitAgent(agent: TrafficAgent, timeStep: number): void
	{
		const target = agent.pursuitTarget;
		if (target === undefined)
		{
			return;
		}
		const targetPosition = target.getWorldPosition(new THREE.Vector3());
		agent.pursuitRefreshSeconds -= timeStep;
		if (agent.pursuitRefreshSeconds <= 0 ||
			agent.pursuitRoute.length === 0 ||
			targetPosition.distanceToSquared(
				agent.pursuitRoute[agent.pursuitRoute.length - 1]
			) > 144)
		{
			agent.pursuitRoute = this.getRoadRoute(agent.vehicle.position, targetPosition);
			agent.pursuitRouteIndex = Math.min(1, agent.pursuitRoute.length - 1);
			agent.pursuitRefreshSeconds = 2;
		}

		while (agent.pursuitRouteIndex < agent.pursuitRoute.length - 1 &&
			agent.vehicle.position.distanceTo(agent.pursuitRoute[agent.pursuitRouteIndex]) < 7)
		{
			agent.pursuitRouteIndex++;
		}
		const destination = agent.pursuitRoute[agent.pursuitRouteIndex] || targetPosition;
		const toTarget = destination.clone().sub(agent.vehicle.position).setY(0);
		if (toTarget.length() < 3)
		{
			return;
		}

		const forward = new THREE.Vector3(0, 0, 1)
			.applyQuaternion(agent.vehicle.quaternion)
			.setY(0)
			.normalize();
		const desired = toTarget.normalize();
		const steeringAngle = Math.atan2(
			forward.z * desired.x - forward.x * desired.z,
			forward.dot(desired)
		);
		agent.vehicle.triggerAction('left', steeringAngle < -0.12);
		agent.vehicle.triggerAction('right', steeringAngle > 0.12);
		const speedLimit = (this.policeResponseLevel >= 5 ? 20 : 17) *
			(this.isInFloodZone(agent.vehicle.position) ? 0.68 : 1);
		const speed = Math.abs(agent.vehicle.speed);
		agent.vehicle.triggerAction('throttle', speed < speedLimit);
		agent.vehicle.triggerAction('brake', speed > speedLimit + 3);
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
		return dx * dx + dz * dz <= 18 * 18;
	}

	private updateFloodSplash(vehicle: Vehicle): void
	{
		let splash = vehicle.userData.floodSplash as THREE.Group | undefined;
		if (!this.flooded)
		{
			if (splash !== undefined)
			{
				splash.visible = false;
			}
			return;
		}
		if (splash === undefined)
		{
			splash = new THREE.Group();
			splash.name = 'Lagos_Flood_Splash';
			const material = new THREE.MeshBasicMaterial({
				color: 0xb5dce3,
				transparent: true,
				opacity: 0.48,
				depthWrite: false
			});
			const geometry = new THREE.SphereGeometry(0.08, 6, 4);
			[-1, 1].forEach((side) =>
			{
				[-1, 1].forEach((front) =>
				{
					const particle = new THREE.Mesh(geometry, material);
					particle.position.set(side * 0.72, 0.1, front * 1.15);
					particle.userData.splashPhase = (side + 1) * 0.8 + (front + 1) * 0.6;
					splash.add(particle);
				});
			});
			vehicle.add(splash);
			vehicle.userData.floodSplash = splash;
		}
		const speed = vehicle.collision.velocity.length();
		splash.visible = this.isInFloodZone(vehicle.position) && speed > 3.5;
		if (!splash.visible)
		{
			return;
		}
		splash.children.forEach((particle) =>
		{
			const phase = Number(particle.userData.splashPhase);
			const swell = (Math.sin(this.floodSplashTime * 10 + phase) + 1) * 0.5;
			particle.position.y = 0.08 + swell * 0.28;
			particle.scale.set(0.75 + swell * 0.6, 0.65 + swell, 0.75 + swell * 0.6);
		});
	}

	private addPoliceLightbar(scene: THREE.Object3D, armored: boolean): void
	{
		if (armored)
		{
			const armorMaterial = new THREE.MeshStandardMaterial({
				color: 0x263543,
				metalness: 0.18,
				roughness: 0.74
			});
			const armor = new THREE.Mesh(
				new THREE.BoxGeometry(1.86, 0.72, 3.9),
				armorMaterial
			);
			armor.position.set(0, 0.72, 0);
			scene.add(armor);
			const frontGuard = new THREE.Mesh(
				new THREE.BoxGeometry(1.95, 0.28, 0.32),
				armorMaterial
			);
			frontGuard.position.set(0, 0.48, 1.94);
			scene.add(frontGuard);
		}
		const red = new THREE.Mesh(
			new THREE.BoxGeometry(0.38, 0.12, 0.16),
			new THREE.MeshBasicMaterial({ color: 0xe63232 })
		);
		red.position.set(-0.2, 1.68, 0);
		const blue = new THREE.Mesh(
			new THREE.BoxGeometry(0.38, 0.12, 0.16),
			new THREE.MeshBasicMaterial({ color: 0x318cff })
		);
		blue.position.set(0.2, 1.68, 0);
		scene.add(red, blue);
	}

	private createRoadblock(target: Character): void
	{
		const playerPosition = target.getWorldPosition(new THREE.Vector3());
		const forward = target.getWorldDirection(new THREE.Vector3()).setY(0);
		if (forward.lengthSq() === 0)
		{
			forward.set(0, 0, 1);
		}
		const expectedPosition = playerPosition.add(forward.normalize().multiplyScalar(34));
		let closest: { position: THREE.Vector3; direction: THREE.Vector3; height: number };
		let closestDistance = 48 * 48;
		this.spawnCandidates.forEach((edge) =>
		{
			if (edge.coordinates.length < 2)
			{
				return;
			}
			const start = edge.coordinates[0];
			const end = edge.coordinates[edge.coordinates.length - 1];
			const distance = start.distanceToSquared(expectedPosition);
			if (distance < closestDistance)
			{
				closestDistance = distance;
				closest = {
					position: start,
					direction: end.clone().sub(start).setY(0).normalize(),
					height: edge.roadHeight
				};
			}
		});
		if (closest === undefined)
		{
			return;
		}

		this.removeRoadblock();
		const material = new THREE.MeshStandardMaterial({
			color: 0xe4c64e,
			roughness: 0.72,
			metalness: 0.08
		});
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, 1.1, 0.35), material);
		mesh.name = 'Pepper_Police_Roadblock';
		mesh.position.set(closest.position.x, closest.height + 0.65, closest.position.z);
		mesh.rotation.y = Math.atan2(closest.direction.x, closest.direction.z);
		this.world.graphicsWorld.add(mesh);

		const body = new CANNON.Body({ mass: 0 });
		body.addShape(new CANNON.Box(new CANNON.Vec3(2.5, 0.55, 0.2)));
		body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
		body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), mesh.rotation.y);
		this.world.physicsWorld.addBody(body);
		this.roadblockMesh = mesh;
		this.roadblockBody = body;
	}

	private removeRoadblock(): void
	{
		if (this.roadblockBody !== undefined)
		{
			this.world.physicsWorld.remove(this.roadblockBody);
			this.roadblockBody = undefined;
		}
		if (this.roadblockMesh !== undefined)
		{
			this.world.graphicsWorld.remove(this.roadblockMesh);
			this.roadblockMesh.geometry.dispose();
			if (this.roadblockMesh.material instanceof THREE.Material)
			{
				this.roadblockMesh.material.dispose();
			}
			this.roadblockMesh = undefined;
		}
	}

	private chooseNextEdge(current: TrafficEdge): TrafficEdge | undefined
	{
		const outgoing = this.outgoingEdges[current.to] || [];
		const withoutUTurns = outgoing.filter((edge) =>
			edge.to !== current.from || current.oneway
		);
		const candidates = withoutUTurns.length > 0 ? withoutUTurns : outgoing;
		if (candidates.length === 0)
		{
			return undefined;
		}

		return candidates[Math.floor(Math.random() * candidates.length)];
	}

	private stopAtRouteEnd(vehicle: Car): void
	{
		vehicle.triggerAction('throttle', false);
		vehicle.triggerAction('left', false);
		vehicle.triggerAction('right', false);
		vehicle.triggerAction('brake', true);
	}
}
