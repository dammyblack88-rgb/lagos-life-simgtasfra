declare module 'yuka'
{
	export class Vector3
	{
		public x: number;
		public y: number;
		public z: number;

		constructor(x?: number, y?: number, z?: number);
		public set(x: number, y: number, z: number): this;
	}

	export class Path
	{
		public loop: boolean;

		public add(waypoint: Vector3): this;
	}

	export class FollowPathBehavior
	{
		public weight: number;

		constructor(path?: Path, nextWaypointDistance?: number);
	}

	export class SeparationBehavior
	{
		public weight: number;
	}

	export class SteeringManager
	{
		public add(behavior: FollowPathBehavior | SeparationBehavior): this;
	}

	export class Vehicle
	{
		public position: Vector3;
		public velocity: Vector3;
		public neighbors: Vehicle[];
		public maxSpeed: number;
		public maxForce: number;
		public updateOrientation: boolean;
		public steering: SteeringManager;

		public update(delta: number): this;
	}
}
