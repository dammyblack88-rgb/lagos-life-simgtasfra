import * as THREE from 'three';
import { Character } from './Character';

export class LagosCharacter extends Character
{
	public static readonly standingHeight: number = 1.78;
	private static readonly colliderRadius: number = 0.25;
	private static readonly cameraModelOffset: number = -0.57;

	constructor(gltf: any)
	{
		super(LagosCharacter.normalizeModel(gltf));

		this.height = LagosCharacter.standingHeight;
		this.characterCapsule.options.height =
			LagosCharacter.standingHeight - LagosCharacter.colliderRadius * 2;
		const offsets = this.characterCapsule.body.shapeOffsets;
		offsets[1].y = this.characterCapsule.options.height / 2;
		offsets[2].y = -this.characterCapsule.options.height / 2;
		this.characterCapsule.body.updateBoundingRadius();
		this.characterCapsule.body.updateMassProperties();
		this.characterCapsule.body.computeAABB();
		this.rayCastLength = LagosCharacter.standingHeight / 2;
	}

	public inputReceiverInit(): void
	{
		super.inputReceiverInit();

		if (this.controlledObject === undefined)
		{
			this.world.cameraOperator.setRadius(3.2, true);
			this.world.cameraOperator.phi = 15.5;
		}
	}

	private static normalizeModel(gltf: any): any
	{
		if (gltf.scene === undefined || gltf.animations === undefined)
		{
			throw new Error('Lagos characters require a GLTF scene and animation list.');
		}

		gltf.scene.updateMatrixWorld(true);
		const bounds = new THREE.Box3().setFromObject(gltf.scene);
		const size = bounds.getSize(new THREE.Vector3());
		if (!Number.isFinite(size.y) || size.y <= 0)
		{
			throw new Error('Unable to determine the standing height of a Lagos character model.');
		}

		const originalY = gltf.scene.position.y;
		const scale = LagosCharacter.standingHeight / size.y;
		gltf.scene.scale.multiplyScalar(scale);
		gltf.scene.position.y = -LagosCharacter.standingHeight / 2 -
			LagosCharacter.cameraModelOffset -
			(bounds.min.y - originalY) * scale;
		gltf.scene.updateMatrixWorld(true);
		return gltf;
	}
}
