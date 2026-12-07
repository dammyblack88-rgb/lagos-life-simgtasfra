import * as THREE from 'three';
import { IUpdatable } from '../interfaces/IUpdatable';
import { World } from './World';

type ShadowKind = 'character' | 'vehicle';

interface ShadowEntry
{
	mesh: THREE.Mesh;
	object: THREE.Object3D;
	position: THREE.Vector3;
	groundY: number;
	height: number;
	hasGround: boolean;
	kind: ShadowKind;
	halfWidth: number;
	halfLength: number;
}

export class LagosContactShadows implements IUpdatable
{
	public updateOrder: number = 13;

	private world: World;
	private geometry: THREE.PlaneGeometry;
	private material: THREE.MeshBasicMaterial;
	private entries: { [uuid: string]: ShadowEntry } = {};
	private freeMeshes: THREE.Mesh[] = [];
	private activeIds: { [uuid: string]: boolean } = {};
	private refreshAccumulator: number = 0;
	private euler: THREE.Euler = new THREE.Euler();
	private upVector: THREE.Vector3 = new THREE.Vector3();

	constructor(world: World)
	{
		this.world = world;
		this.geometry = new THREE.PlaneGeometry(2, 2);
		this.geometry.rotateX(-Math.PI / 2);
		this.material = new THREE.MeshBasicMaterial({
			map: this.createRadialTexture(),
			color: 0x17130f,
			transparent: true,
			opacity: 0.44,
			depthWrite: false,
			side: THREE.DoubleSide
		});
		this.world.smartChunkQueue.registerPersistentResource(this.geometry);
		this.world.smartChunkQueue.registerPersistentResource(this.material);
		if (this.material.map !== null)
		{
			this.world.smartChunkQueue.registerPersistentResource(this.material.map);
		}
		this.world.registerUpdatable(this);
	}

	public update(_timeStep: number, unscaledTimeStep: number): void
	{
		// Ground height is re-sampled at 15 Hz (a raycast per target), but every blob follows its
		// object on every frame so shadows never lag behind a sprinting character or a Danfo.
		Object.keys(this.entries).forEach((uuid) => this.applyEntry(this.entries[uuid]));

		this.refreshAccumulator += Math.min(unscaledTimeStep, 0.25);
		if (this.refreshAccumulator < 1 / 15)
		{
			return;
		}
		this.refreshAccumulator = 0;

		this.activeIds = {};
		this.world.characters.forEach((character) =>
		{
			if (character.userData.busPassenger !== true)
			{
				this.updateTarget(character, 'character');
			}
		});
		this.world.vehicles.forEach((vehicle) => this.updateTarget(vehicle, 'vehicle'));

		Object.keys(this.entries).forEach((uuid) =>
		{
			if (this.activeIds[uuid] !== true)
			{
				const entry = this.entries[uuid];
				entry.mesh.visible = false;
				this.freeMeshes.push(entry.mesh);
				delete this.entries[uuid];
			}
		});
	}

	private updateTarget(object: THREE.Object3D, kind: ShadowKind): void
	{
		this.activeIds[object.uuid] = true;
		let entry = this.entries[object.uuid];
		if (entry === undefined)
		{
			const mesh = this.freeMeshes.pop() || this.createShadowMesh();
			mesh.visible = true;
			entry = {
				mesh,
				object,
				position: new THREE.Vector3(),
				groundY: 0,
				height: 0,
				hasGround: false,
				kind,
				halfWidth: kind === 'vehicle' ? 1.15 : 0.62,
				halfLength: kind === 'vehicle' ? this.getVehicleHalfLength(object) : 0.62
			};
			this.entries[object.uuid] = entry;
		}

		object.getWorldPosition(entry.position);
		const groundY = this.world.getGroundY(
			entry.position.x,
			entry.position.z,
			entry.position.y + 2,
			18
		);
		entry.hasGround = groundY !== undefined;
		if (groundY !== undefined)
		{
			entry.groundY = groundY;
		}
		this.applyEntry(entry, object);
	}

	private getVehicleHalfLength(object: THREE.Object3D): number
	{
		const shapes = (object as any).collision !== undefined ? (object as any).collision.shapes : undefined;
		if (shapes === undefined)
		{
			return 2.4;
		}
		let minZ = Number.POSITIVE_INFINITY;
		let maxZ = Number.NEGATIVE_INFINITY;
		for (let i = 0; i < shapes.length; i++)
		{
			const half = shapes[i].halfExtents;
			if (half === undefined)
			{
				continue;
			}
			const offset = (object as any).collision.shapeOffsets[i];
			minZ = Math.min(minZ, offset.z - half.z);
			maxZ = Math.max(maxZ, offset.z + half.z);
		}
		const length = maxZ - minZ;
		return Number.isFinite(length) && length > 1.5 ? length * 0.5 * 1.1 : 2.4;
	}

	private applyEntry(entry: ShadowEntry, source?: THREE.Object3D): void
	{
		const object = source !== undefined ? source : entry.object;
		if (!entry.hasGround)
		{
			entry.mesh.visible = false;
			return;
		}

		object.getWorldPosition(entry.position);
		const height = entry.position.y - entry.groundY;
		const maximumHeight = entry.kind === 'vehicle' ? 3.4 : 2.25;
		if (height < -0.25 || height > maximumHeight)
		{
			entry.mesh.visible = false;
			return;
		}

		if (entry.kind === 'vehicle')
		{
			this.upVector.set(0, 1, 0).applyQuaternion(object.quaternion);
			if (this.upVector.y < 0.5)
			{
				entry.mesh.visible = false; // flipped: a flat blob would look wrong
				return;
			}
			this.euler.setFromQuaternion(object.quaternion, 'YXZ');
			entry.mesh.rotation.y = this.euler.y;
		}
		else
		{
			entry.mesh.rotation.y = 0;
		}

		entry.mesh.visible = true;
		entry.mesh.position.set(entry.position.x, entry.groundY + 0.06, entry.position.z);
		const normalizedHeight = Math.max(0, Math.min(1, height / maximumHeight));
		const spread = 1 + normalizedHeight * 0.8;
		// The mesh is a 2 x 2 plane: scale = half-extent. Width on X, length on Z (vehicle forward).
		entry.mesh.scale.set(entry.halfWidth * spread, 1, entry.halfLength * spread);
	}


	private createShadowMesh(): THREE.Mesh
	{
		const mesh = new THREE.Mesh(this.geometry, this.material);
		mesh.name = 'Lagos_Pooled_Contact_Shadow';
		mesh.renderOrder = 1;
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		this.world.graphicsWorld.add(mesh);
		return mesh;
	}

	private createRadialTexture(): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		canvas.width = 128;
		canvas.height = 128;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the Lagos contact-shadow texture.');
		}
		const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 62);
		gradient.addColorStop(0, 'rgba(0,0,0,0.7)');
		gradient.addColorStop(0.5, 'rgba(0,0,0,0.32)');
		gradient.addColorStop(1, 'rgba(0,0,0,0)');
		context.fillStyle = gradient;
		context.fillRect(0, 0, canvas.width, canvas.height);

		const texture = new THREE.CanvasTexture(canvas);
		texture.minFilter = THREE.LinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = false;
		texture.name = 'Lagos_Contact_Shadow';
		return texture;
	}
}
