import * as THREE from 'three';
import * as CANNON from 'cannon';
import {
	ChunkAssetEnqueuer,
	ChunkAssetPriority,
	ChunkCoordinates
} from './SmartChunkQueue';
import { RealLagosChunkBuilder } from '../lagos/RealLagosChunkBuilder';
import { World } from './World';

type ChunkGroupReference = () => THREE.Group;

interface LoadedRegionChunk
{
	chunk: ChunkCoordinates;
	root: THREE.Group;
	enqueue: ChunkAssetEnqueuer;
	campaignScreensQueued: boolean;
}

export class LagosRegion01
{
	private world: World;
	private originChunkX: number = 0;
	private originChunkZ: number = 0;
	private originRoadZ: number = 64;
	private originBridgeX: number = 64;
	private collisionBodies: { [key: string]: CANNON.Body[] } = {};
	private asphalt: THREE.MeshStandardMaterial;
	private concrete: THREE.MeshStandardMaterial;
	private curb: THREE.MeshStandardMaterial;
	private umbrella: THREE.MeshStandardMaterial;
	private pole: THREE.MeshStandardMaterial;
	private devAsphalt: THREE.MeshBasicMaterial;
	private devConcrete: THREE.MeshBasicMaterial;
	private devCurb: THREE.MeshBasicMaterial;
	private facade: THREE.MeshStandardMaterial;
	private devFacade: THREE.MeshBasicMaterial;
	private devUmbrella: THREE.MeshBasicMaterial;
	private devPole: THREE.MeshBasicMaterial;
	private instancedPole: THREE.MeshStandardMaterial;
	private devInstancedPole: THREE.MeshBasicMaterial;
	private roadGeometry: THREE.BoxGeometry;
	private roadSurfaceGeometry: THREE.PlaneGeometry;
	private sidewalkGeometry: THREE.BoxGeometry;
	private curbGeometry: THREE.BoxGeometry;
	private flyoverGeometry: THREE.BoxGeometry;
	private pillarGeometry: THREE.BoxGeometry;
	private poleGeometry: THREE.CylinderGeometry;
	private umbrellaGeometry: THREE.CylinderGeometry;
	private wireGeometry: THREE.BoxGeometry;
	private lampArmGeometry: THREE.BoxGeometry;
	private stallGeometry: THREE.BoxGeometry;
	private lampBulbGeometry: THREE.SphereGeometry;
	private palmTrunkGeometry: THREE.CylinderGeometry;
	private palmCrownGeometry: THREE.SphereGeometry;
	private shelterRoofGeometry: THREE.BoxGeometry;
	private shelterPostGeometry: THREE.BoxGeometry;
	private shelterBenchGeometry: THREE.BoxGeometry;
	private bridgeRailGeometry: THREE.BoxGeometry;
	private footbridgeGeometry: THREE.BoxGeometry;
	private footbridgeSupportGeometry: THREE.BoxGeometry;
	private buildingGeometry: THREE.BoxGeometry;
	private billboardGeometry: THREE.PlaneGeometry;
	private digitalScreenGeometry: THREE.PlaneGeometry;
	private lampBulbMaterial: THREE.MeshStandardMaterial;
	private devLampBulbMaterial: THREE.MeshBasicMaterial;
	private palmMaterial: THREE.MeshStandardMaterial;
	private devPalmMaterial: THREE.MeshBasicMaterial;
	private shelterMaterial: THREE.MeshStandardMaterial;
	private devShelterMaterial: THREE.MeshBasicMaterial;
	private loadedChunks: LoadedRegionChunk[] = [];
	private chunkBuilder: RealLagosChunkBuilder;

	constructor(world: World, chunkBuilder: RealLagosChunkBuilder)
	{
		this.world = world;
		this.chunkBuilder = chunkBuilder;

		const size = world.smartChunkQueue.chunkSize;
		this.asphalt = new THREE.MeshStandardMaterial({
			color: 0x777777,
			map: world.surfaceTextures.asphalt,
			roughness: 0.85,
			metalness: 0
		});
		this.devAsphalt = new THREE.MeshBasicMaterial({ map: world.surfaceTextures.asphalt });
		this.concrete = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete,
			roughness: 0.94
		});
		this.devConcrete = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete
		});
		this.curb = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete,
			roughness: 0.85
		});
		this.devCurb = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.concrete
		});
		this.facade = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.facade,
			roughness: 0.9
		});
		this.devFacade = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			map: world.surfaceTextures.facade
		});
		this.umbrella = new THREE.MeshStandardMaterial({ color: 0xe87528, roughness: 0.8 });
		this.devUmbrella = new THREE.MeshBasicMaterial({ color: 0xe87528 });
		this.pole = new THREE.MeshStandardMaterial({ color: 0x4d4a43, roughness: 0.92 });
		this.devPole = new THREE.MeshBasicMaterial({ color: 0x4d4a43 });
		this.instancedPole = this.pole.clone();
		this.devInstancedPole = this.devPole.clone();
		this.roadGeometry = new THREE.BoxGeometry(size, 0.12, 12);
		this.roadSurfaceGeometry = new THREE.PlaneGeometry(size, 12);
		this.sidewalkGeometry = new THREE.BoxGeometry(size, 0.18, 2.4);
		this.curbGeometry = new THREE.BoxGeometry(size, 0.3, 0.55);
		this.flyoverGeometry = new THREE.BoxGeometry(14, 0.5, size);
		this.pillarGeometry = new THREE.BoxGeometry(1.6, 8, 1.8);
		this.poleGeometry = new THREE.CylinderGeometry(0.09, 0.16, 8, 6);
		this.umbrellaGeometry = new THREE.CylinderGeometry(0.35, 1.8, 0.65, 8, 1, true);
		this.wireGeometry = new THREE.BoxGeometry(92, 0.035, 0.035);
		this.lampArmGeometry = new THREE.BoxGeometry(2.4, 0.12, 0.12);
		this.stallGeometry = new THREE.BoxGeometry(1.5, 1.1, 1.5);
		this.lampBulbGeometry = new THREE.SphereGeometry(0.16, 6, 4);
		this.palmTrunkGeometry = new THREE.CylinderGeometry(0.2, 0.34, 6, 6);
		this.palmCrownGeometry = new THREE.SphereGeometry(1, 6, 4);
		this.shelterRoofGeometry = new THREE.BoxGeometry(6, 0.22, 2.8);
		this.shelterPostGeometry = new THREE.BoxGeometry(0.14, 2.2, 0.14);
		this.shelterBenchGeometry = new THREE.BoxGeometry(3.2, 0.18, 0.55);
		this.bridgeRailGeometry = new THREE.BoxGeometry(0.28, 1.2, size);
		this.footbridgeGeometry = new THREE.BoxGeometry(3, 0.3, 20);
		this.footbridgeSupportGeometry = new THREE.BoxGeometry(0.35, 4.5, 0.35);
		this.buildingGeometry = new THREE.BoxGeometry(18, 5, 18);
		this.billboardGeometry = new THREE.PlaneGeometry(6, 3);
		this.digitalScreenGeometry = new THREE.PlaneGeometry(3, 3);
		this.lampBulbMaterial = new THREE.MeshStandardMaterial({
			color: 0xffc270,
			emissive: 0xff8a32,
			emissiveIntensity: 0.8
		});
		this.devLampBulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffc270 });
		this.palmMaterial = new THREE.MeshStandardMaterial({ color: 0x42633f, roughness: 0.9 });
		this.devPalmMaterial = new THREE.MeshBasicMaterial({ color: 0x42633f });
		this.shelterMaterial = new THREE.MeshStandardMaterial({ color: 0x48565c, roughness: 0.82 });
		this.devShelterMaterial = new THREE.MeshBasicMaterial({ color: 0x48565c });

		this.registerSharedResources();
		world.graphicsTierManager.registerWetSurfaceMaterial(this.asphalt);
		world.sky.csm.setupMaterial(this.asphalt);
		world.smartChunkQueue.onChunkAssetLoad = (chunk, root, enqueue) =>
			this.loadChunk(chunk, root, enqueue);
		world.smartChunkQueue.onChunkAssetUnload = (chunk, root) => this.unloadChunk(chunk, root);
		world.adCampaignManager.onCampaignsLoaded(() =>
			this.loadedChunks.forEach((loadedChunk) => this.enqueueCampaignScreens(loadedChunk))
		);
	}

	public setOrigin(position: THREE.Vector3): void
	{
		const size = this.world.smartChunkQueue.chunkSize;
		this.originChunkX = Math.floor(position.x / size);
		this.originChunkZ = Math.floor(position.z / size);
		this.originRoadZ = position.z - this.originChunkZ * size;
		this.originBridgeX = position.x - this.originChunkX * size;
	}

	public loadMapGLB(path: string = 'build/assets/map_dev.glb'): void
	{
		this.world.lagosGLBLoader.load(
			path,
			(gltf) =>
			{
				gltf.scene.name = 'Lagos_Map_Dev';
				gltf.scene.traverse((object) =>
				{
					const mesh = object as THREE.Mesh;
					if (mesh.isMesh !== true)
					{
						return;
					}

					mesh.castShadow = false;
					mesh.receiveShadow = true;
					const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
					materials.forEach((material) =>
					{
						this.world.smartChunkQueue.registerPersistentResource(material);
						this.world.sky.csm.setupMaterial(material);
						if (mesh.userData.graphicsRole === 'wet-asphalt' &&
							material instanceof THREE.MeshStandardMaterial)
						{
							this.world.graphicsTierManager.registerWetSurfaceMaterial(material);
						}
					});
				});
				this.world.graphicsWorld.add(gltf.scene);
			},
			(error) =>
			{
				console.error('Unable to load the Lagos map GLB.', error);
			}
		);
	}

	private loadChunk(chunk: ChunkCoordinates, root: THREE.Group, enqueue: ChunkAssetEnqueuer): void
	{
		const loadedChunk: LoadedRegionChunk = {
			chunk,
			root,
			enqueue,
			campaignScreensQueued: false
		};
		this.loadedChunks.push(loadedChunk);
		const size = this.world.smartChunkQueue.chunkSize;
		this.collisionBodies[chunk.key] = [];
		this.chunkBuilder.loadChunk(chunk, root, enqueue);
		if (chunk.x === this.originChunkX && chunk.z === this.originChunkZ)
		{
			this.addRoad(root, chunk, size, this.collisionBodies[chunk.key], enqueue);
		}
		if (chunk.z === this.originChunkZ)
		{
			this.addRoadsideProps(root, size, this.originRoadZ, enqueue);
		}
		if (chunk.x === this.originChunkX && chunk.z === this.originChunkZ &&
			this.world.district === 'oshodi')
		{
			this.addFlyover(
				root,
				chunk,
				size,
				this.collisionBodies[chunk.key],
				this.originBridgeX,
				enqueue
			);
			this.addOshodiFootbridge(root, enqueue);
		}
		if (chunk.x === this.originChunkX && chunk.z === this.originChunkZ &&
			this.world.district === 'surulere')
		{
			this.addSurulereStadium(root, enqueue);
		}

		if (chunk.z === this.originChunkZ && this.world.adCampaignManager.isReady)
		{
			this.enqueueCampaignScreens(loadedChunk);
		}
		if (this.world.assetLoader.isReady)
		{
			this.chunkBuilder.enqueueImportedAssetModels(chunk, root, enqueue);
		}
	}

	public refreshImportedAssetModels(): void
	{
		this.loadedChunks.forEach((loadedChunk) =>
		{
			const oldModels = loadedChunk.root.getObjectByName(
				'Imported_Lagos_Chunk_Models'
			);
			if (oldModels !== undefined)
			{
				const oldWires = oldModels.getObjectByName(
					'Sagging_NEPA_Wires'
				) as THREE.LineSegments;
				if (oldWires !== undefined)
				{
					oldWires.geometry.dispose();
					const materials = Array.isArray(oldWires.material) ?
						oldWires.material : [oldWires.material];
					materials.forEach((material) => material.dispose());
				}
				loadedChunk.root.remove(oldModels);
			}
			loadedChunk.root.userData.importedAssetModelsQueued = false;
			this.chunkBuilder.enqueueImportedAssetModels(
				loadedChunk.chunk,
				loadedChunk.root,
				loadedChunk.enqueue
			);
		});
	}

	private enqueueCampaignScreens(loadedChunk: LoadedRegionChunk): void
	{
		if (loadedChunk.campaignScreensQueued || loadedChunk.chunk.z !== this.originChunkZ)
		{
			return;
		}

		loadedChunk.campaignScreensQueued = true;
		this.world.adCampaignManager.getCampaigns().forEach((campaign, index) =>
		{
			const side = index % 2 === 0 ? 1 : -1;
			const x = 10 + index * 22;
			const position = new THREE.Vector3(x, 5, this.originRoadZ + side * 18);
			loadedChunk.enqueue(ChunkAssetPriority.StreetFurniture, () =>
			{
				const geometry = campaign.screen_type === 'billboard' ?
					this.billboardGeometry :
					this.digitalScreenGeometry;
				const screen = new THREE.Mesh(
					geometry,
					this.world.adCampaignManager.getDisplayMaterial(campaign.asset_tag)
				);
				screen.name = 'Lagos_Ad_' + campaign.asset_tag;
				screen.position.copy(position);
				screen.rotation.y = side > 0 ? Math.PI : 0;
				screen.userData.asset_tag = campaign.asset_tag;
				screen.userData.screen_type = campaign.screen_type;
				loadedChunk.root.add(screen);
				this.world.adCampaignManager.registerScreen(
					campaign.asset_tag,
					screen,
					loadedChunk.chunk.key
				);
				if (campaign.screen_type === 'billboard' &&
					this.world.billboardAdManager !== undefined &&
					campaign.traffic_tier !== undefined &&
					campaign.daily_rent_ngn !== undefined)
				{
					this.world.billboardAdManager.registerScreen(
						screen,
						campaign.asset_tag,
						loadedChunk.chunk.key,
						campaign.traffic_tier,
						campaign.daily_rent_ngn,
						() => this.world.adCampaignManager.claimCampaignBonus(campaign.asset_tag)
					);
				}
			});
		});
	}

	private addRoad(
		root: THREE.Group,
		chunk: ChunkCoordinates,
		size: number,
		bodies: CANNON.Body[],
		enqueue: ChunkAssetEnqueuer
	): void
	{
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.roadGeometry,
			this.asphalt,
			new THREE.Vector3(size / 2, 0, this.originRoadZ)
		);
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.roadSurfaceGeometry,
			this.asphalt,
			new THREE.Vector3(size / 2, 0.065, this.originRoadZ),
			(mesh) => mesh.rotation.x = -Math.PI / 2
		);

		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.curbGeometry,
			this.curb,
			new THREE.Vector3(size / 2, 0.19, this.originRoadZ - 6.25)
		);
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.curbGeometry,
			this.curb,
			new THREE.Vector3(size / 2, 0.19, this.originRoadZ + 6.25)
		);
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.sidewalkGeometry,
			this.concrete,
			new THREE.Vector3(size / 2, 0.09, this.originRoadZ - 7.8)
		);
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.RoadSurface,
			root,
			this.sidewalkGeometry,
			this.concrete,
			new THREE.Vector3(size / 2, 0.09, this.originRoadZ + 7.8)
		);

		enqueue(ChunkAssetPriority.GroundCollider, () =>
		{
			const roadBody = new CANNON.Body({ mass: 0 });
			roadBody.addShape(new CANNON.Box(new CANNON.Vec3(size / 2, 0.06, 6)));
			roadBody.position.set(
				chunk.x * size + size / 2,
				-0.06,
				chunk.z * size + this.originRoadZ
			);
			this.world.physicsWorld.addBody(roadBody);
			bodies.push(roadBody);
		});
	}

	private addLagosBlock(
		root: THREE.Group,
		chunk: ChunkCoordinates,
		size: number,
		bodies: CANNON.Body[],
		enqueue: ChunkAssetEnqueuer
	): void
	{
		[
			new THREE.Vector3(26, 2.5, 30),
			new THREE.Vector3(size - 28, 2.5, size - 30)
		].forEach((position) =>
		{
			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.BackgroundProp,
				root,
				this.buildingGeometry,
				this.facade,
				position
			);

			enqueue(ChunkAssetPriority.StructureCollider, () =>
			{
				const body = new CANNON.Body({ mass: 0 });
				body.addShape(new CANNON.Box(new CANNON.Vec3(9, 2.5, 9)));
				body.position.set(
					chunk.x * size + position.x,
					position.y,
					chunk.z * size + position.z
				);
				this.world.physicsWorld.addBody(body);
				bodies.push(body);
			});
		});
	}

	private addRoadsideProps(
		root: THREE.Group,
		size: number,
		roadZ: number,
		enqueue: ChunkAssetEnqueuer
	): void
	{
		for (let side = -1; side <= 1; side += 2)
		{
			const sideZ = roadZ + side * 10;

			[18, 110].forEach((x) =>
			{
				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.StreetFurniture,
					root,
					this.poleGeometry,
					this.pole,
					new THREE.Vector3(x, 4, sideZ)
				);
				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.StreetFurniture,
					root,
					this.lampArmGeometry,
					this.pole,
					new THREE.Vector3(x + (side < 0 ? 1 : -1), 7.7, sideZ)
				);
			});

			[28, 94].forEach((x) =>
			{
				enqueue(ChunkAssetPriority.BackgroundProp, () =>
				{
					const trunk = new THREE.Mesh(this.palmTrunkGeometry, this.pole);
					trunk.position.set(x, 3, roadZ + side * 19);
					trunk.castShadow = false;
					root.add(trunk);
					this.world.graphicsTierManager.registerTierMaterial(
						trunk,
						this.devPole,
						this.pole
					);
					const crown = new THREE.Mesh(this.palmCrownGeometry, this.palmMaterial);
					crown.position.set(x, 6.3, roadZ + side * 19);
					crown.scale.set(1.7, 0.36, 1.7);
					crown.castShadow = false;
					root.add(crown);
					this.world.graphicsTierManager.registerTierMaterial(
						crown,
						this.devPalmMaterial,
						this.palmMaterial
					);
				});
			});

			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.BackgroundProp,
				root,
				this.wireGeometry,
				this.pole,
				new THREE.Vector3(size / 2, 7.5, sideZ),
				(wire) => wire.userData.detail = 'NEPA overhead line'
			);

			[38, 78].forEach((x) =>
			{
				const stall = this.enqueueGroup(
					enqueue,
					ChunkAssetPriority.StreetFurniture,
					root,
					new THREE.Vector3(x, 0, roadZ + side * 13)
				);

				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.StreetFurniture,
					stall,
					this.stallGeometry,
					this.concrete,
					new THREE.Vector3(0, 0.55, 0)
				);
				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.BackgroundProp,
					stall,
					this.umbrellaGeometry,
					this.umbrella,
					new THREE.Vector3(0, 1.55, 0),
					(canopy) => canopy.rotation.x = Math.PI
				);
			});

			const shelter = this.enqueueGroup(
				enqueue,
				ChunkAssetPriority.StreetFurniture,
				root,
				new THREE.Vector3(size / 2, 0, roadZ + side * 15)
			);
			[
				new THREE.Vector3(-2.8, 1.1, -1.2),
				new THREE.Vector3(2.8, 1.1, -1.2),
				new THREE.Vector3(-2.8, 1.1, 1.2),
				new THREE.Vector3(2.8, 1.1, 1.2)
			].forEach((position) =>
			{
				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.StreetFurniture,
					shelter,
					this.shelterPostGeometry,
					this.shelterMaterial,
					position,
					(post) => this.world.graphicsTierManager.registerTierMaterial(
						post,
						this.devShelterMaterial,
						this.shelterMaterial
					)
				);
			});
			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.StreetFurniture,
				shelter,
				this.shelterRoofGeometry,
				this.shelterMaterial,
				new THREE.Vector3(0, 2.25, 0),
				(roof) => this.world.graphicsTierManager.registerTierMaterial(
					roof,
					this.devShelterMaterial,
					this.shelterMaterial
				)
			);
			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.StreetFurniture,
				shelter,
				this.shelterBenchGeometry,
				this.shelterMaterial,
				new THREE.Vector3(0, 0.65, 0.75),
				(bench) => this.world.graphicsTierManager.registerTierMaterial(
					bench,
					this.devShelterMaterial,
					this.shelterMaterial
				)
			);

		}
		enqueue(ChunkAssetPriority.StreetFurniture, () => this.addLampInstances(root, size, roadZ));
	}

	private addLampInstances(root: THREE.Group, size: number, roadZ: number): void
	{
		const count = 6;
		const poles = new THREE.InstancedMesh(this.poleGeometry, this.instancedPole, count);
		const arms = new THREE.InstancedMesh(this.lampArmGeometry, this.instancedPole, count);
		const bulbs = new THREE.InstancedMesh(
			this.lampBulbGeometry,
			this.world.graphicsTierManager.tier === 'Ultra PBR Mode' ?
				this.lampBulbMaterial :
				this.devLampBulbMaterial,
			count
		);
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const rotation = new THREE.Quaternion();
		const scale = new THREE.Vector3(1, 1, 1);
		let index = 0;
		[-1, 1].forEach((side) =>
		{
			[16, size / 2, size - 16].forEach((x) =>
			{
				position.set(x, 4, roadZ + side * 11);
				rotation.set(0, 0, 0, 1);
				matrix.compose(position, rotation, scale);
				poles.setMatrixAt(index, matrix);

				position.set(x, 7.35, roadZ + side * 10.1);
				rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side * Math.PI / 2);
				matrix.compose(position, rotation, scale);
				arms.setMatrixAt(index, matrix);

				position.set(x, 7.2, roadZ + side * 9.5);
				rotation.set(0, 0, 0, 1);
				scale.setScalar(1.35);
				matrix.compose(position, rotation, scale);
				bulbs.setMatrixAt(index, matrix);
				scale.set(1, 1, 1);
				index++;
			});
		});
		poles.instanceMatrix.needsUpdate = true;
		arms.instanceMatrix.needsUpdate = true;
		bulbs.instanceMatrix.needsUpdate = true;
		poles.castShadow = false;
		arms.castShadow = false;
		bulbs.castShadow = false;
		root.add(poles, arms, bulbs);
		this.world.graphicsTierManager.registerTierMaterial(
			poles,
			this.devInstancedPole,
			this.instancedPole
		);
		this.world.graphicsTierManager.registerTierMaterial(
			arms,
			this.devInstancedPole,
			this.instancedPole
		);
		this.world.graphicsTierManager.registerTierMaterial(
			bulbs,
			this.devLampBulbMaterial,
			this.lampBulbMaterial
		);

		const light = new THREE.PointLight(0xffad5a, 0.85, 38, 2);
		light.position.set(size / 2, 6.7, roadZ - 8);
		light.castShadow = false;
		light.userData.graphicsTierOnly = true;
		light.visible = this.world.graphicsTierManager.tier === 'Ultra PBR Mode';
		root.add(light);
	}

	private addFlyover(
		root: THREE.Group,
		chunk: ChunkCoordinates,
		size: number,
		bodies: CANNON.Body[],
		bridgeX: number,
		enqueue: ChunkAssetEnqueuer
	): void
	{
		const bridgeZ = size / 2;
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.Structure,
			root,
			this.flyoverGeometry,
			this.concrete,
			new THREE.Vector3(bridgeX, 8, bridgeZ)
		);

		for (let side = -1; side <= 1; side += 2)
		{
			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.Structure,
				root,
				this.bridgeRailGeometry,
				this.concrete,
				new THREE.Vector3(bridgeX + side * 6.9, 8.8, bridgeZ),
				(rail) => rail.userData.structure = 'Oshodi-Ikeja Flyover barrier'
			);

			[10, size - 10].forEach((z) =>
			{
				this.enqueueMesh(
					enqueue,
					ChunkAssetPriority.Structure,
					root,
					this.pillarGeometry,
					this.concrete,
					new THREE.Vector3(bridgeX + side * 7.6, 4, z)
				);
			});
		}

		enqueue(ChunkAssetPriority.GroundCollider, () =>
		{
			const flyoverBody = new CANNON.Body({ mass: 0 });
			flyoverBody.addShape(new CANNON.Box(new CANNON.Vec3(7, 0.25, size / 2)));
			flyoverBody.position.set(
				chunk.x * size + bridgeX,
				7.75,
				chunk.z * size + bridgeZ
			);
			this.world.physicsWorld.addBody(flyoverBody);
			bodies.push(flyoverBody);
		});
	}

	private addSurulereStadium(root: THREE.Group, enqueue: ChunkAssetEnqueuer): void
	{
		enqueue(ChunkAssetPriority.BackgroundProp, () =>
		{
			const stadium = new THREE.Group();
			stadium.name = 'Surulere_Stadium_District_Landmark';
			stadium.position.set(94, 0, 94);
			root.add(stadium);

			const arena = new THREE.Mesh(
				new THREE.CylinderGeometry(15, 17, 4, 12, 1, true),
				this.concrete
			);
			arena.position.y = 2;
			arena.castShadow = false;
			stadium.add(arena);
			const canopy = new THREE.Mesh(
				new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.52),
				this.umbrella
			);
			canopy.position.y = 5;
			canopy.scale.set(16, 8, 16);
			canopy.castShadow = false;
			stadium.add(canopy);
			this.world.graphicsTierManager.registerTierMaterial(
				arena,
				this.devConcrete,
				this.concrete
			);
			this.world.graphicsTierManager.registerTierMaterial(
				canopy,
				this.devUmbrella,
				this.umbrella
			);
		});
	}

	private addOshodiFootbridge(root: THREE.Group, enqueue: ChunkAssetEnqueuer): void
	{
		this.enqueueMesh(
			enqueue,
			ChunkAssetPriority.Structure,
			root,
			this.footbridgeGeometry,
			this.concrete,
			new THREE.Vector3(30, 5, this.originRoadZ)
		);
		[-1, 1].forEach((side) =>
		{
			this.enqueueMesh(
				enqueue,
				ChunkAssetPriority.Structure,
				root,
				this.footbridgeSupportGeometry,
				this.concrete,
				new THREE.Vector3(30 + side * 2.7, 2.5, this.originRoadZ)
			);
		});
	}

	private enqueueMesh(
		enqueue: ChunkAssetEnqueuer,
		priority: ChunkAssetPriority,
		parent: THREE.Object3D | ChunkGroupReference,
		geometry: THREE.Geometry,
		material: THREE.Material,
		position: THREE.Vector3,
		configure?: (mesh: THREE.Mesh) => void
	): void
	{
		enqueue(priority, () =>
		{
			const resolvedParent = typeof parent === 'function' ? parent() : parent;
			const mesh = this.addMesh(resolvedParent, geometry, material, position);
			if (configure !== undefined) configure(mesh);
		});
	}

	private enqueueGroup(
		enqueue: ChunkAssetEnqueuer,
		priority: ChunkAssetPriority,
		parent: THREE.Object3D,
		position: THREE.Vector3
	): ChunkGroupReference
	{
		const reference: { group?: THREE.Group } = {};
		enqueue(priority, () =>
		{
			reference.group = new THREE.Group();
			reference.group.position.copy(position);
			parent.add(reference.group);
		});

		return () =>
		{
			if (reference.group === undefined)
			{
				throw new Error('Chunk group was used before it was created.');
			}
			return reference.group;
		};
	}

	private addMesh(
		parent: THREE.Object3D,
		geometry: THREE.Geometry,
		material: THREE.Material,
		position: THREE.Vector3
	): THREE.Mesh
	{
		let meshGeometry = geometry;
		if (material === this.asphalt || material === this.concrete ||
			material === this.curb || material === this.facade)
		{
			meshGeometry = geometry.clone();
			if (material === this.facade)
			{
				meshGeometry.faces.forEach((face) =>
				{
					face.materialIndex = Math.abs(face.normal.y) > 0.7 ? 1 : 0;
				});
			}
			this.world.surfaceTextures.applyWorldScaledUVs(
				meshGeometry,
				material === this.asphalt ? 8 : material === this.facade ? 4 : 3.5,
				Math.floor(position.x * 17 + position.z * 31)
			);
		}
		const meshMaterial: THREE.Material | THREE.Material[] = material === this.facade ?
			[this.facade, this.concrete] :
			material;
		const mesh = new THREE.Mesh(meshGeometry, meshMaterial);
		mesh.position.copy(position);
		mesh.castShadow = false;
		mesh.receiveShadow = material === this.asphalt || material === this.concrete;
		parent.add(mesh);

		const devMaterial = this.getDevMaterial(material);
		if (devMaterial !== undefined)
		{
			const devMaterials: THREE.Material | THREE.Material[] = material === this.facade ?
				[this.devFacade, this.devConcrete] :
				devMaterial;
			this.world.graphicsTierManager.registerTierMaterial(mesh, devMaterials, meshMaterial);
		}

		return mesh;
	}

	private getDevMaterial(material: THREE.Material): THREE.Material
	{
		if (material === this.asphalt) return this.devAsphalt;
		if (material === this.concrete) return this.devConcrete;
		if (material === this.curb) return this.devCurb;
		if (material === this.facade) return this.devFacade;
		if (material === this.umbrella) return this.devUmbrella;
		if (material === this.pole) return this.devPole;
		return undefined;
	}

	private unloadChunk(chunk: ChunkCoordinates, root: THREE.Group): void
	{
		this.chunkBuilder.unloadChunk(chunk);
		const bodies = this.collisionBodies[chunk.key] || [];
		bodies.forEach((body) => this.world.physicsWorld.remove(body));
		delete this.collisionBodies[chunk.key];
		this.loadedChunks = this.loadedChunks.filter((loadedChunk) => loadedChunk.root !== root);
		this.world.adCampaignManager.unregisterChunk(chunk.key);
		this.world.graphicsTierManager.unregisterTierMaterials(root);
	}

	private registerSharedResources(): void
	{
		const queue = this.world.smartChunkQueue;
		[
			this.roadGeometry,
			this.roadSurfaceGeometry,
			this.sidewalkGeometry,
			this.curbGeometry,
			this.flyoverGeometry,
			this.pillarGeometry,
			this.poleGeometry,
			this.umbrellaGeometry,
			this.wireGeometry,
			this.lampArmGeometry,
			this.stallGeometry,
			this.lampBulbGeometry,
			this.palmTrunkGeometry,
			this.palmCrownGeometry,
			this.shelterRoofGeometry,
			this.shelterPostGeometry,
			this.shelterBenchGeometry,
			this.bridgeRailGeometry,
			this.footbridgeGeometry,
			this.footbridgeSupportGeometry,
			this.buildingGeometry,
			this.billboardGeometry,
			this.digitalScreenGeometry
		].forEach((geometry) => queue.registerPersistentResource(geometry));
		[
			this.asphalt,
			this.concrete,
			this.curb,
			this.facade,
			this.umbrella,
			this.pole,
			this.instancedPole,
			this.devAsphalt,
			this.devConcrete,
			this.devCurb,
			this.devFacade,
			this.devUmbrella,
			this.devPole,
			this.devInstancedPole,
			this.lampBulbMaterial,
			this.devLampBulbMaterial,
			this.palmMaterial,
			this.devPalmMaterial,
			this.shelterMaterial,
			this.devShelterMaterial
		].forEach((material) => queue.registerPersistentResource(material));
	}
}
