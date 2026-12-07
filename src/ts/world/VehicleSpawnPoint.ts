import * as THREE from 'three';
import { ISpawnPoint } from '../interfaces/ISpawnPoint';
import { World } from '../world/World';
import { Helicopter } from '../vehicles/Helicopter';
import { Airplane } from '../vehicles/Airplane';
import { Car } from '../vehicles/Car';
import { Vehicle } from '../vehicles/Vehicle';
import { Character } from '../characters/Character';
import { FollowPath } from '../characters/character_ai/FollowPath';
import { LoadingManager } from '../core/LoadingManager';
import { IWorldEntity } from '../interfaces/IWorldEntity';
import { DanfoBus } from '../vehicles/DanfoBus';

export class VehicleSpawnPoint implements ISpawnPoint
{
	public type: string;
	public driver: string;
	public firstAINode: string;

	private object: THREE.Object3D;

	constructor(object: THREE.Object3D)
	{
		this.object = object;
	}

	public spawn(loadingManager: LoadingManager, world: World): void
	{
		if (this.type === 'danfo')
		{
			world.lagosGameplayManager.expectDanfoSpawn();
			const spawnDanfo = (): void =>
			{
				const danfoModelId = world.assetLoader.getLoadedAssetIdByTag(
					'vehicles',
					['danfo', 'bus']
				);
				this.spawnVehicle(
					DanfoBus.createModel(danfoModelId === undefined ?
						undefined : world.assetLoader.cloneModel(danfoModelId)),
					loadingManager,
					world
				);
			};
			world.assetLoader.preloadAll().then(
				spawnDanfo,
				(error) =>
				{
					console.error('Unable to preload the Danfo model for this scenario.', error);
					spawnDanfo();
				}
			);
		}
		else
		{
			loadingManager.loadGLTF('public/models/legacy/' + this.type + '.glb', (model: any) =>
			{
				this.spawnVehicle(model, loadingManager, world);
			});
		}
	}

	private spawnVehicle(model: any, loadingManager: LoadingManager, world: World): void
	{
		const vehicle = this.getNewVehicleByType(model, this.type, world);
		vehicle.spawnPoint = this.object;

		let worldPos = new THREE.Vector3();
		let worldQuat = new THREE.Quaternion();
		this.object.getWorldPosition(worldPos);
		this.object.getWorldQuaternion(worldQuat);

		const groundY = world.getGroundY(worldPos.x, worldPos.z, worldPos.y + 1.5, 8);
		if (groundY === undefined)
		{
			console.warn('Vehicle spawn ground ray missed at ' + worldPos.x + ', ' + worldPos.z + '.');
			worldPos.y += vehicle.groundedOriginOffset;
		}
		else
		{
			worldPos.y = groundY + vehicle.groundedOriginOffset;
		}
		vehicle.setPosition(worldPos.x, worldPos.y, worldPos.z);
		vehicle.setQuaternion(worldQuat);
		world.add(vehicle);

		if (this.driver !== undefined)
		{
			loadingManager.loadGLTF('public/models/legacy/boxman.glb', (charModel) =>
			{
				let character = new Character(charModel);
				world.add(character);
				character.teleportToVehicle(vehicle, vehicle.seats[0]);

				if (this.driver === 'player')
				{
					character.takeControl();
				}
				else if (this.driver === 'ai' && this.firstAINode !== undefined)
				{
					let nodeFound = false;
					for (const pathName in world.paths) {
						if (world.paths.hasOwnProperty(pathName)) {
							const path = world.paths[pathName];

							for (const nodeName in path.nodes) {
								if (Object.prototype.hasOwnProperty.call(path.nodes, nodeName)) {
									const node = path.nodes[nodeName];
									if (node.object.name === this.firstAINode)
									{
										character.setBehaviour(new FollowPath(node, 10));
										nodeFound = true;
									}
								}
							}
						}
					}

					if (!nodeFound)
					{
						console.error('Path node ' + this.firstAINode + ' not found.');
					}
				}
			});
		}
	}

	private getNewVehicleByType(model: any, type: string, world: World): Vehicle
	{
		switch (type)
		{
			case 'car': return new Car(model);
			case 'danfo': return new DanfoBus(model, world.lagosGameplayManager);
			case 'heli': return new Helicopter(model);
			case 'airplane': return new Airplane(model);
		}
	}
}