import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { SmartChunkQueue } from './SmartChunkQueue';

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

export class LagosGLBLoader
{
	private queue: SmartChunkQueue;
	private gltfLoader: GLTFLoader;
	private dracoLoader: DRACOLoader;

	constructor(
		queue: SmartChunkQueue,
		decoderPath: string = '/public/vendor/draco/'
	)
	{
		this.queue = queue;
		this.dracoLoader = new DRACOLoader();
		this.dracoLoader.setDecoderPath(decoderPath);
		this.dracoLoader.setWorkerLimit(1);
		this.gltfLoader = new GLTFLoader();
		this.gltfLoader.setDRACOLoader(this.dracoLoader);
	}

	public load(
		path: string,
		onLoaded: (gltf: GLTF) => void,
		onError: (error: Error) => void,
		maxTriangles?: number
	): void
	{
		this.gltfLoader.load(
			path,
			(gltf) =>
			{
				if (maxTriangles !== undefined)
				{
					const triangleCount = this.countTriangles(gltf.scene);
					if (triangleCount > maxTriangles)
					{
						onError(new Error(
							'GLB "' + path + '" has ' + triangleCount +
							' triangles; limit is ' + maxTriangles + '.'
						));
						return;
					}
				}

				this.registerPersistentAssets(gltf.scene);
				onLoaded(gltf);
			},
			undefined,
			(error) =>
			{
				onError(new Error('Unable to load GLB "' + path + '": ' + error.message));
			}
		);
	}

	public loadCharacterPool(
		paths: string[],
		onLoaded: (gltfs: GLTF[]) => void,
		onError: (error: Error) => void
	): void
	{
		if (paths.length === 0)
		{
			throw new Error('At least one character GLB path is required.');
		}

		const gltfs: GLTF[] = [];
		let nextPathIndex = 0;
		const loadNext = (): void =>
		{
			const path = paths[nextPathIndex];
			this.load(
				path,
				(gltf) =>
				{
					gltfs.push(gltf);
					nextPathIndex++;
					if (nextPathIndex === paths.length)
					{
						onLoaded(gltfs);
					}
					else
					{
						loadNext();
					}
				},
				onError,
				8000
			);
		};
		loadNext();
	}

	public dispose(): void
	{
		this.dracoLoader.dispose();
	}

	private registerPersistentAssets(root: THREE.Object3D): void
	{
		root.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true)
			{
				return;
			}

			this.queue.registerPersistentResource(mesh.geometry);
			mesh.userData.persistentGLBAsset = true;
			const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
			materials.forEach((material) =>
			{
				this.queue.registerPersistentResource(material);
				this.registerMaterialTextures(material);
			});
		});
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

	private countTriangles(root: THREE.Object3D): number
	{
		let triangleCount = 0;
		root.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true)
			{
				return;
			}

			const geometry = mesh.geometry as THREE.BufferGeometry;
			const position = geometry.getAttribute('position');
			if (position !== undefined)
			{
				triangleCount += geometry.index === null ?
					position.count / 3 :
					geometry.index.count / 3;
			}
		});
		return Math.floor(triangleCount);
	}
}
