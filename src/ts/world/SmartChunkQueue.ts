import * as THREE from 'three';

export interface ChunkCoordinates
{
	x: number;
	z: number;
	key: string;
	sectorId?: string;
}

export enum ChunkAssetPriority
{
	GroundCollider = 0,
	RoadSurface = 10,
	StructureCollider = 20,
	Structure = 30,
	StreetFurniture = 50,
	BackgroundProp = 80
}

export type ChunkAssetFactory = () => void;
export type ChunkAssetEnqueuer = (priority: ChunkAssetPriority, factory: ChunkAssetFactory) => void;
export type ChunkAssetLoader = (
	chunk: ChunkCoordinates,
	root: THREE.Group,
	enqueue: ChunkAssetEnqueuer
) => void;
export type ChunkAssetUnloader = (chunk: ChunkCoordinates, root: THREE.Group) => void;
export type ChunkDisposableResource =
	THREE.Geometry | THREE.BufferGeometry | THREE.Material | THREE.Texture;

interface ActiveChunk extends ChunkCoordinates
{
	root: THREE.Group;
}

interface PendingAsset
{
	chunkKey: string;
	root: THREE.Group;
	priority: ChunkAssetPriority;
	order: number;
	factory: ChunkAssetFactory;
}

interface ChunkResources
{
	geometries: Array<THREE.Geometry | THREE.BufferGeometry>;
	materials: THREE.Material[];
	textures: THREE.Texture[];
}

interface MaterialTextureSlots
{
	alphaMap?: THREE.Texture;
	aoMap?: THREE.Texture;
	bumpMap?: THREE.Texture;
	displacementMap?: THREE.Texture;
	emissiveMap?: THREE.Texture;
	envMap?: THREE.Texture;
	gradientMap?: THREE.Texture;
	lightMap?: THREE.Texture;
	map?: THREE.Texture;
	metalnessMap?: THREE.Texture;
	normalMap?: THREE.Texture;
	roughnessMap?: THREE.Texture;
	specularMap?: THREE.Texture;
}

interface MaterialUniforms
{
	uniforms?: {
		[name: string]: { value: unknown };
	};
}

export class SmartChunkQueue
{
	public readonly chunkSize: number;
	public onChunkAssetLoad: ChunkAssetLoader;
	public onChunkAssetUnload: ChunkAssetUnloader;

	private readonly assetFrameBudgetMs: number = 3;
	private scene: THREE.Scene;
	private activeChunks: ActiveChunk[] = [];
	private pendingChunks: ChunkCoordinates[] = [];
	private pendingAssets: PendingAsset[] = [];
	private persistentResources: ChunkDisposableResource[] = [];
	private nextAssetOrder: number = 0;
	private playerPosition: THREE.Vector3 = new THREE.Vector3();

	constructor(scene: THREE.Scene, chunkSize: number = 128)
	{
		this.scene = scene;
		this.chunkSize = chunkSize;
	}

	public get activeCount(): number
	{
		return this.activeChunks.length;
	}

	public get queuedCount(): number
	{
		let buildingChunkCount = 0;
		this.activeChunks.forEach((chunk) =>
		{
			if (this.pendingAssets.some((asset) => asset.root === chunk.root))
			{
				buildingChunkCount++;
			}
		});
		return this.pendingChunks.length + buildingChunkCount;
	}

	public registerPersistentResource(resource: ChunkDisposableResource): void
	{
		if (this.persistentResources.indexOf(resource) === -1)
		{
			this.persistentResources.push(resource);
		}
	}

	public update(
		playerPosition: THREE.Vector3,
		getSectorAt?: (x: number, z: number) => string
	): void
	{
		this.playerPosition.copy(playerPosition);
		const centerX = Math.floor(playerPosition.x / this.chunkSize);
		const centerZ = Math.floor(playerPosition.z / this.chunkSize);
		const desiredChunks: ChunkCoordinates[] = [];

		for (let x = centerX - 1; x <= centerX + 1; x++)
		{
			for (let z = centerZ - 1; z <= centerZ + 1; z++)
			{
				desiredChunks.push({
					x,
					z,
					key: this.getKey(x, z),
					sectorId: getSectorAt === undefined ?
						undefined :
						getSectorAt((x + 0.5) * this.chunkSize, (z + 0.5) * this.chunkSize)
				});
			}
		}

		const desiredKeys = desiredChunks.map((chunk) => chunk.key);
		for (let i = this.activeChunks.length - 1; i >= 0; i--)
		{
			const chunk = this.activeChunks[i];
			if (desiredKeys.indexOf(chunk.key) === -1)
			{
				this.unloadChunk(chunk);
				this.activeChunks.splice(i, 1);
			}
		}

		this.pendingChunks = this.pendingChunks.filter((chunk) => desiredKeys.indexOf(chunk.key) !== -1);
		desiredChunks.forEach((chunk) =>
		{
			if (!this.hasActiveChunk(chunk.key) && !this.hasPendingChunk(chunk.key))
			{
				this.pendingChunks.push(chunk);
			}
		});

		this.pendingChunks.sort((first, second) =>
			this.distanceToChunk(first, playerPosition) - this.distanceToChunk(second, playerPosition)
		);

		this.prepareNextChunk();
		this.processAssetQueue();
	}

	private prepareNextChunk(): void
	{
		const chunk = this.pendingChunks.shift();
		if (chunk === undefined) return;

		const root = new THREE.Group();
		root.name = 'Chunk_' + chunk.x + '_' + chunk.z;
		root.position.set(chunk.x * this.chunkSize, 0, chunk.z * this.chunkSize);
		root.userData.chunkX = chunk.x;
		root.userData.chunkZ = chunk.z;
		root.userData.lagosSectorId = chunk.sectorId;

		const activeChunk: ActiveChunk = {
			x: chunk.x,
			z: chunk.z,
			key: chunk.key,
			root
		};
		this.scene.add(root);
		this.activeChunks.push(activeChunk);

		if (this.onChunkAssetLoad !== undefined)
		{
			this.onChunkAssetLoad(chunk, root, (priority, factory) =>
			{
				this.pendingAssets.push({
					chunkKey: chunk.key,
					root,
					priority,
					order: this.nextAssetOrder++,
					factory
				});
			});
		}
	}

	private processAssetQueue(): void
	{
		if (this.pendingAssets.length === 0) return;

		this.pendingAssets.sort((first, second) =>
		{
			if (first.priority !== second.priority) return first.priority - second.priority;
			const firstChunk = this.getChunkCoordinates(first.chunkKey);
			const secondChunk = this.getChunkCoordinates(second.chunkKey);
			const distanceDifference =
				this.distanceToChunk(firstChunk, this.playerPosition) -
				this.distanceToChunk(secondChunk, this.playerPosition);
			return distanceDifference === 0 ? first.order - second.order : distanceDifference;
		});

		const frameStart = performance.now();
		while (this.pendingAssets.length > 0 && performance.now() - frameStart < this.assetFrameBudgetMs)
		{
			const asset = this.pendingAssets.shift();
			if (asset === undefined || !this.isActiveChunk(asset.chunkKey, asset.root)) continue;
			asset.factory();
		}
	}

	private unloadChunk(chunk: ActiveChunk): void
	{
		if (this.onChunkAssetUnload !== undefined)
		{
			this.onChunkAssetUnload(chunk, chunk.root);
		}

		this.pendingAssets = this.pendingAssets.filter((asset) => asset.root !== chunk.root);
		this.disposeChunkResources(chunk.root);
		this.scene.remove(chunk.root);
	}

	private disposeChunkResources(root: THREE.Group): void
	{
		const resources = this.collectResources(root);
		const retainedResources: ChunkResources = {
			geometries: [],
			materials: [],
			textures: []
		};

		this.activeChunks.forEach((chunk) =>
		{
			if (chunk.root !== root)
			{
				this.addResources(retainedResources, this.collectResources(chunk.root));
			}
		});

		resources.textures.forEach((texture) =>
		{
			if (!this.isPersistent(texture) && retainedResources.textures.indexOf(texture) === -1)
			{
				texture.dispose();
			}
		});
		resources.materials.forEach((material) =>
		{
			if (!this.isPersistent(material) && retainedResources.materials.indexOf(material) === -1)
			{
				material.dispose();
			}
		});
		resources.geometries.forEach((geometry) =>
		{
			if (!this.isPersistent(geometry) && retainedResources.geometries.indexOf(geometry) === -1)
			{
				geometry.dispose();
			}
		});
	}

	private collectResources(root: THREE.Object3D): ChunkResources
	{
		const resources: ChunkResources = {
			geometries: [],
			materials: [],
			textures: []
		};

		root.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true) return;

			if (resources.geometries.indexOf(mesh.geometry) === -1)
			{
				resources.geometries.push(mesh.geometry);
			}

			const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			materials.forEach((material) =>
			{
				if (resources.materials.indexOf(material) === -1)
				{
					resources.materials.push(material);
				}
				this.collectMaterialTextures(material, resources.textures);
			});
		});

		return resources;
	}

	private collectMaterialTextures(material: THREE.Material, textures: THREE.Texture[]): void
	{
		const slots = material as THREE.Material & MaterialTextureSlots;
		const materialTextures = [
			slots.alphaMap,
			slots.aoMap,
			slots.bumpMap,
			slots.displacementMap,
			slots.emissiveMap,
			slots.envMap,
			slots.gradientMap,
			slots.lightMap,
			slots.map,
			slots.metalnessMap,
			slots.normalMap,
			slots.roughnessMap,
			slots.specularMap
		];

		materialTextures.forEach((texture) =>
		{
			if (texture !== undefined) this.addTexture(textures, texture);
		});

		const uniforms = (material as THREE.Material & MaterialUniforms).uniforms;
		if (uniforms !== undefined)
		{
			Object.keys(uniforms).forEach((name) =>
			{
				const value = uniforms[name].value;
				if (value instanceof THREE.Texture)
				{
					this.addTexture(textures, value);
				}
				else if (Array.isArray(value))
				{
					value.forEach((entry) =>
					{
						if (entry instanceof THREE.Texture) this.addTexture(textures, entry);
					});
				}
			});
		}
	}

	private addTexture(textures: THREE.Texture[], texture: THREE.Texture): void
	{
		if (textures.indexOf(texture) === -1)
		{
			textures.push(texture);
		}
	}

	private addResources(target: ChunkResources, source: ChunkResources): void
	{
		source.geometries.forEach((geometry) =>
		{
			if (target.geometries.indexOf(geometry) === -1) target.geometries.push(geometry);
		});
		source.materials.forEach((material) =>
		{
			if (target.materials.indexOf(material) === -1) target.materials.push(material);
		});
		source.textures.forEach((texture) =>
		{
			if (target.textures.indexOf(texture) === -1) target.textures.push(texture);
		});
	}

	private isPersistent(resource: ChunkDisposableResource): boolean
	{
		return this.persistentResources.indexOf(resource) !== -1;
	}

	private isActiveChunk(key: string, root: THREE.Group): boolean
	{
		return this.activeChunks.some((chunk) => chunk.key === key && chunk.root === root);
	}

	private hasActiveChunk(key: string): boolean
	{
		return this.activeChunks.some((chunk) => chunk.key === key);
	}

	private hasPendingChunk(key: string): boolean
	{
		return this.pendingChunks.some((chunk) => chunk.key === key);
	}

	private distanceToChunk(chunk: ChunkCoordinates, position: THREE.Vector3): number
	{
		const centerX = (chunk.x + 0.5) * this.chunkSize;
		const centerZ = (chunk.z + 0.5) * this.chunkSize;
		const deltaX = centerX - position.x;
		const deltaZ = centerZ - position.z;
		return deltaX * deltaX + deltaZ * deltaZ;
	}

	private getChunkCoordinates(key: string): ChunkCoordinates
	{
		const coordinates = key.split(',');
		const x = Number(coordinates[0]);
		const z = Number(coordinates[1]);
		return { x, z, key };
	}

	private getKey(x: number, z: number): string
	{
		return x + ',' + z;
	}
}
