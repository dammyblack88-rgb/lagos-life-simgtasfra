import * as THREE from 'three';
import { Character } from '../Character';
import { ICharacterAI } from '../../interfaces/ICharacterAI';

export interface PoliceRoadRouteProvider
{
	getRoadRoute(start: THREE.Vector3, target: THREE.Vector3): THREE.Vector3[];
}

export class LagosPolicePursuit implements ICharacterAI
{
	public character: Character;

	private target: Character;
	private stopDistance: number;
	private routeProvider?: PoliceRoadRouteProvider;
	private route: THREE.Vector3[] = [];
	private waypointIndex: number = 0;
	private routeRefreshSeconds: number = 0;
	private lastTargetPosition: THREE.Vector3 = new THREE.Vector3();
	private searchPosition?: THREE.Vector3;

	constructor(
		target: Character,
		routeProvider?: PoliceRoadRouteProvider,
		stopDistance: number = 6
	)
	{
		this.target = target;
		this.routeProvider = routeProvider;
		this.stopDistance = stopDistance;
	}

	public update(timeStep: number): void
	{
		const policePosition = this.character.getWorldPosition(new THREE.Vector3());
		const liveTargetPosition = this.target.getWorldPosition(new THREE.Vector3());
		const targetPosition = this.searchPosition === undefined ?
			liveTargetPosition : this.searchPosition;
		let destination = targetPosition;
		if (this.routeProvider !== undefined)
		{
			this.routeRefreshSeconds -= timeStep;
			if (this.routeRefreshSeconds <= 0 ||
				targetPosition.distanceToSquared(this.lastTargetPosition) > 100)
			{
				this.route = this.routeProvider.getRoadRoute(policePosition, targetPosition);
				this.waypointIndex = Math.min(1, this.route.length - 1);
				this.lastTargetPosition.copy(targetPosition);
				this.routeRefreshSeconds = 2;
			}
			while (this.waypointIndex < this.route.length - 1 &&
				policePosition.distanceTo(this.route[this.waypointIndex]) < 3)
			{
				this.waypointIndex++;
			}
			if (this.route.length > 0)
			{
				destination = this.route[this.waypointIndex];
			}
		}
		const direction = destination.clone().sub(policePosition).setY(0);

		if (targetPosition.distanceTo(policePosition) > this.stopDistance)
		{
			this.character.setViewVector(direction);
			this.character.triggerAction('run', targetPosition.distanceTo(policePosition) > 20);
			this.character.triggerAction('up', true);
		}
		else
		{
			this.character.triggerAction('run', false);
			this.character.triggerAction('up', false);
		}
	}

	public setSearchPosition(position: THREE.Vector3): void
	{
		if (this.searchPosition === undefined)
		{
			this.searchPosition = position.clone();
		}
		else
		{
			this.searchPosition.copy(position);
		}
		this.routeRefreshSeconds = 0;
	}

	public clearSearchPosition(): void
	{
		this.searchPosition = undefined;
		this.routeRefreshSeconds = 0;
	}
}
