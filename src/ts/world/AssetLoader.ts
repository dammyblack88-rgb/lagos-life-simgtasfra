import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils';
import { SmartChunkQueue } from './SmartChunkQueue';

export type LagosModelName = string;

export interface WorldAssetCollision
{
	shape?: string;
	halfExtents?: number[];
	offset?: number[];
}

export interface WorldAssetRecord
{
	id: string;
	category: string;
	region: string;
	url: string;
	sha256?: string;
	size_bytes?: number;
	districts?: string[];
	tags?: string[];
	preload?: boolean;
	chunk?: string;
	collision?: WorldAssetCollision;
	collision_url?: string;
	collision_sha256?: string;
	collision_size_bytes?: number;
}

export interface AssetInstanceTransform
{
	position: THREE.Vector3;
	rotationY: number;
	scale?: number;
}

interface MaterialTextureMaps
{
	alphaMap?: THREE.Texture;
	aoMap?: THREE.Texture;
	bumpMap?: THREE.Texture;
	displacementMap?: THREE.Texture;
	emissiveMap?: THREE.Texture;
	envMap?: THREE.Texture;
	lightMap?: THREE.Texture;
	map?: THREE.Texture;
	metalnessMap?: THREE.Texture;
	normalMap?: THREE.Texture;
	roughnessMap?: THREE.Texture;
	specularMap?: THREE.Texture;
}

const manifestUrl = '/public/MANIFEST/world_manifest.json';
const localManifestUrl = '/public/MANIFEST/local_model_manifest.json';

export class AssetLoader
{
	private queue: SmartChunkQueue;
	private gltfLoader: GLTFLoader;
	private dracoLoader: DRACOLoader;
	private models: { [name: string]: THREE.Object3D } = Object.create(null);
	private modelAnimations: { [name: string]: THREE.AnimationClip[] } = Object.create(null);
	private modelHashes: { [name: string]: string } = Object.create(null);
	private assetRecords: { [name: string]: WorldAssetRecord } = Object.create(null);
	private pendingLoads: { [name: string]: Promise<void> } = Object.create(null);
	private preloadPromise: Promise<void>;
	private manifestRefreshPromise: Promise<boolean>;
	private pollTimer: number;
	private activeRegion: string = 'NG_LAGOS';
	private activeDistrict: string;
	private onAssetsChanged: () => void;
	private loaded: boolean = false;

	constructor(queue: SmartChunkQueue)
	{
		this.queue = queue;
		this.dracoLoader = new DRACOLoader();
		this.dracoLoader.setDecoderPath('/public/vendor/draco/');
		this.dracoLoader.setWorkerLimit(1);
		this.dracoLoader.preload();
		this.gltfLoader = new GLTFLoader();
		this.gltfLoader.setDRACOLoader(this.dracoLoader);
	}

	public get isReady(): boolean
	{
		return this.loaded;
	}

	public setAssetsChangedHandler(handler: () => void): void
	{
		this.onAssetsChanged = handler;
	}

	public preloadAll(region: string = 'NG_LAGOS', district?: string): Promise<void>
	{
		this.activeRegion = region;
		this.activeDistrict = district;
		if (this.preloadPromise === undefined)
		{
			this.preloadPromise = this.initialize();
		}
		return this.preloadPromise;
	}

	public cloneModel(name: LagosModelName): THREE.Object3D | undefined
	{
		const model = this.models[name];
		return model === undefined ? undefined :
			SkeletonUtils.clone(model) as THREE.Object3D;
	}

	public cloneAnimatedModel(
		name: LagosModelName
	): { scene: THREE.Object3D; animations: THREE.AnimationClip[] } | undefined
	{
		const scene = this.cloneModel(name);
		if (scene === undefined)
		{
			return undefined;
		}
		return {
			scene,
			animations: (this.modelAnimations[name] || []).slice()
		};
	}

	public hasModel(name: LagosModelName): boolean
	{
		return this.models[name] !== undefined;
	}

	public getAssetRecords(
		category?: string,
		region: string = this.activeRegion,
		district: string = this.activeDistrict
	): WorldAssetRecord[]
	{
		return Object.keys(this.assetRecords)
			.map((id) => this.assetRecords[id])
			.filter((record) =>
			{
				const regionMatches = record.region === 'GLOBAL' || record.region === region;
				const categoryMatches = category === undefined ||
					record.category.toLowerCase() === category.toLowerCase();
				const districtMatches = district === undefined ||
					record.districts === undefined ||
					record.districts.length === 0 ||
					record.districts.indexOf(district) >= 0;
				return regionMatches && categoryMatches && districtMatches;
			});
	}

	public getAssetIdsByCategory(
		category: string,
		region: string = this.activeRegion,
		district: string = this.activeDistrict
	): string[]
	{
		return this.getAssetRecords(category, region, district)
			.map((record) => record.id)
			.sort();
	}

	public getLoadedAssetIdByTag(
		category: string,
		tags: string[],
		region: string = this.activeRegion,
		district: string = this.activeDistrict
	): string | undefined
	{
		const requiredTags = tags.map((tag) => tag.toLowerCase());
		return this.getAssetRecords(category, region, district)
			.filter((record) => this.models[record.id] !== undefined)
			.filter((record) =>
			{
				const recordTags = (record.tags || []).map((tag) => tag.toLowerCase());
				recordTags.push(record.id.toLowerCase());
				return requiredTags.length === 0 || requiredTags.some((tag) =>
					recordTags.some((recordTag) => recordTag.indexOf(tag) >= 0)
				);
			})
			.map((record) => record.id)
			.sort()[0];
	}

	public loadAsset(id: string): Promise<void>
	{
		const record = this.assetRecords[id];
		if (record === undefined)
		{
			return Promise.reject(new Error('Asset is not present in the world manifest: ' + id));
		}
		if (this.models[id] !== undefined && this.modelHashes[id] === (record.sha256 || ''))
		{
			return Promise.resolve();
		}
		if (this.pendingLoads[id] !== undefined)
		{
			return this.pendingLoads[id];
		}

		const loading = new Promise<GLTF>((resolve, reject) =>
		{
			this.gltfLoader.load(record.url, resolve, undefined, reject);
		}).then((gltf) =>
		{
			this.cacheModel(id, gltf);
			this.modelHashes[id] = record.sha256 || '';
		}).then(() =>
		{
			delete this.pendingLoads[id];
		}, (error) =>
		{
			delete this.pendingLoads[id];
			throw error;
		});
		this.pendingLoads[id] = loading;
		return loading;
	}

	public loadAssetsByCategory(
		category: string,
		region: string = this.activeRegion,
		district: string = this.activeDistrict,
		limit?: number
	): Promise<string[]>
	{
		return this.preloadAll(region, district).then(() =>
		{
			let records = this.getAssetRecords(category, region, district).sort(
				(first, second) => first.id.localeCompare(second.id)
			);
			if (limit !== undefined)
			{
				records = records.slice(0, Math.max(0, limit));
			}
			return this.loadAssetBatch(records.map((record) => record.id)).then(
				() => records.map((record) => record.id)
			);
		});
	}

	public loadAssetsForDistrict(district: string, region: string = 'NG_LAGOS'): Promise<void>
	{
		this.activeRegion = region;
		this.activeDistrict = district;
		return this.preloadAll(region, district).then(() =>
		{
			const ids = this.getAssetRecords(undefined, region, district)
				.filter((record) => record.preload === true)
				.map((record) => record.id);
			return this.loadAssetBatch(ids);
		});
	}

	public addInstancedModel(
		name: string,
		parent: THREE.Object3D,
		transforms: AssetInstanceTransform[],
		groupName: string
	): THREE.Group | undefined
	{
		const template = this.models[name];
		if (template === undefined || transforms.length === 0)
		{
			return undefined;
		}

		template.updateMatrixWorld(true);
		const inverseRoot = new THREE.Matrix4().getInverse(template.matrixWorld);
		const group = new THREE.Group();
		group.name = groupName;
		const templates: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; matrix: THREE.Matrix4 }> = [];
		template.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh === true)
			{
				templates.push({
					geometry: mesh.geometry as THREE.BufferGeometry,
					material: mesh.material,
					matrix: inverseRoot.clone().multiply(mesh.matrixWorld)
				});
			}
		});

		templates.forEach((part) =>
		{
			const instances = new THREE.InstancedMesh(
				part.geometry,
				part.material,
				transforms.length
			);
			instances.name = name + '_Instances';
			instances.castShadow = false;
			instances.receiveShadow = true;
			transforms.forEach((transform, index) =>
			{
				const placement = new THREE.Matrix4().compose(
					transform.position,
					new THREE.Quaternion().setFromAxisAngle(
						new THREE.Vector3(0, 1, 0),
						transform.rotationY
					),
					new THREE.Vector3(
						transform.scale === undefined ? 1 : transform.scale,
						transform.scale === undefined ? 1 : transform.scale,
						transform.scale === undefined ? 1 : transform.scale
					)
				);
				instances.setMatrixAt(index, placement.multiply(part.matrix));
			});
			instances.instanceMatrix.needsUpdate = true;
			group.add(instances);
		});

		parent.add(group);
		return group;
	}

	private initialize(): Promise<void>
	{
		return this.refreshManifest(false).then(() =>
		{
			const initialAssets = this.getAssetRecords()
				.filter((record) => record.preload === true)
				.map((record) => record.id);
			return this.loadAssetBatch(initialAssets);
		}).then(() =>
		{
			this.loaded = true;
			this.startManifestPolling();
		}, (error) =>
		{
			this.loaded = true;
			this.startManifestPolling();
			throw error;
		});
	}

	private refreshManifest(notify: boolean): Promise<boolean>
	{
		if (this.manifestRefreshPromise !== undefined)
		{
			return this.manifestRefreshPromise;
		}
		this.manifestRefreshPromise = Promise.all([
			this.fetchManifest(manifestUrl, 'World asset manifest'),
			this.fetchManifest(localManifestUrl, 'Local model manifest')
		]).then((manifests) =>
		{
			const nextRecords: { [name: string]: WorldAssetRecord } = Object.create(null);
			const manifestAssets = this.readManifestAssets(
				manifests[0],
				'World asset manifest'
			).concat(this.readManifestAssets(manifests[1], 'Local model manifest'));
			manifestAssets.forEach((value) =>
			{
				if (typeof value !== 'object' || value === null)
				{
					throw new Error('An asset manifest contains a non-object asset record.');
				}
				const candidate = value as WorldAssetRecord;
				if (typeof candidate.id !== 'string' ||
					typeof candidate.category !== 'string' ||
					typeof candidate.region !== 'string' ||
					typeof candidate.url !== 'string')
				{
					throw new Error('World asset manifest contains an incomplete asset record.');
				}
				if (candidate.url.indexOf('/public/') !== 0 ||
					candidate.url.indexOf('..') >= 0 ||
					candidate.url.indexOf('//') === 0)
				{
					throw new Error('Asset URL must resolve within /public/: ' + candidate.url);
				}
				if (nextRecords[candidate.id] !== undefined)
				{
					throw new Error('World asset manifest contains duplicate id: ' + candidate.id);
				}
				nextRecords[candidate.id] = candidate;
			});

			const changedIds: string[] = [];
			Object.keys(nextRecords).forEach((id) =>
			{
				const oldRecord = this.assetRecords[id];
				const newRecord = nextRecords[id];
				if (oldRecord === undefined ||
					oldRecord.sha256 !== newRecord.sha256 ||
					oldRecord.url !== newRecord.url)
				{
					changedIds.push(id);
				}
			});
			const registryChanged = changedIds.length > 0 ||
				Object.keys(this.assetRecords).some((id) => nextRecords[id] === undefined);
			this.assetRecords = nextRecords;
			const loadedVehicleCount = this.getAssetRecords('vehicles')
				.filter((record) => this.models[record.id] !== undefined)
				.length;
			const vehicleLoadSlots = Math.max(0, 8 - loadedVehicleCount);
			const newVehicleIds = changedIds.filter((id) =>
			{
				const record = nextRecords[id];
				return record.category.toLowerCase() === 'vehicles' &&
					(record.size_bytes === undefined || record.size_bytes <= 5 * 1024 * 1024);
			}).sort().slice(0, vehicleLoadSlots);
			const reloadIds = changedIds.filter((id) =>
			{
				const record = this.assetRecords[id];
				return record.preload === true || this.models[id] !== undefined ||
					newVehicleIds.indexOf(id) >= 0;
			});
			return this.loadAssetBatch(reloadIds).then(() =>
			{
				if (notify && registryChanged && this.onAssetsChanged !== undefined)
				{
					this.onAssetsChanged();
				}
				return registryChanged;
			});
		}).then((changed) =>
		{
			this.manifestRefreshPromise = undefined;
			return changed;
		}, (error) =>
		{
			this.manifestRefreshPromise = undefined;
			throw error;
		});
		return this.manifestRefreshPromise;
	}

	private fetchManifest(url: string, label: string): Promise<unknown>
	{
		return fetch(url, { cache: 'no-store' }).then((response) =>
		{
			if (!response.ok)
			{
				throw new Error(label + ' request failed: HTTP ' + response.status);
			}
			return response.json();
		});
	}

	private readManifestAssets(manifest: unknown, label: string): unknown[]
	{
		if (typeof manifest !== 'object' || manifest === null ||
			!Array.isArray((manifest as { assets?: unknown }).assets))
		{
			throw new Error(label + ' has an invalid shape.');
		}
		return (manifest as { assets: unknown[] }).assets;
	}

	private loadAssetBatch(ids: string[]): Promise<void>
	{
		let nextIndex = 0;
		const worker = (): Promise<void> =>
		{
			if (nextIndex >= ids.length)
			{
				return Promise.resolve();
			}
			const id = ids[nextIndex];
			nextIndex++;
			return this.loadAsset(id).then(() => worker());
		};
		const workerCount = Math.min(2, ids.length);
		const workers: Promise<void>[] = [];
		for (let index = 0; index < workerCount; index++)
		{
			workers.push(worker());
		}
		return Promise.all(workers).then(() => undefined);
	}

	private startManifestPolling(): void
	{
		if (this.pollTimer !== undefined)
		{
			return;
		}
		this.pollTimer = window.setInterval(() =>
		{
			this.refreshManifest(true).catch((error) =>
			{
				console.error('Unable to refresh the world asset manifest.', error);
			});
		}, 30000);
	}

	private cacheModel(name: LagosModelName, gltf: GLTF): void
	{
		const scene = gltf.scene;
		let hasMesh = false;
		scene.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true)
			{
				return;
			}
			hasMesh = true;
			this.queue.registerPersistentResource(mesh.geometry as THREE.BufferGeometry);
			const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			materials.forEach((material) =>
			{
				this.queue.registerPersistentResource(material);
				this.registerMaterialTextures(material);
			});
		});
		if (!hasMesh)
		{
			throw new Error('GLB contains no mesh geometry.');
		}
		scene.name = name;
		this.models[name] = scene;
		this.modelAnimations[name] = gltf.animations.slice();
	}

	private registerMaterialTextures(material: THREE.Material): void
	{
		const maps = material as THREE.Material & MaterialTextureMaps;
		[
			maps.alphaMap,
			maps.aoMap,
			maps.bumpMap,
			maps.displacementMap,
			maps.emissiveMap,
			maps.envMap,
			maps.lightMap,
			maps.map,
			maps.metalnessMap,
			maps.normalMap,
			maps.roughnessMap,
			maps.specularMap
		].forEach((texture) =>
		{
			if (texture !== undefined)
			{
				this.queue.registerPersistentResource(texture);
			}
		});
	}
}
