import * as THREE from 'three';
import * as CANNON from 'cannon';
import * as Utils from './FunctionLibrary';
import { World } from '../world/World';
import { IInputReceiver } from '../interfaces/IInputReceiver';
import { KeyBinding } from './KeyBinding';
import { Character } from '../characters/Character';
import { CollisionGroups } from '../enums/CollisionGroups';
import _ = require('lodash');
import { IUpdatable } from '../interfaces/IUpdatable';
import { IControllable } from '../interfaces/IControllable';

interface CameraVehicleTarget
{
	collision: { velocity: { length(): number } };
	thirdPersonCameraRadius: number;
}

function isCameraVehicleTarget(value: IControllable): value is IControllable & CameraVehicleTarget
{
	return 'collision' in value && 'thirdPersonCameraRadius' in value;
}

export class CameraOperator implements IInputReceiver, IUpdatable
{
	public updateOrder: number = 4;

	public world: World;
	public camera: THREE.Camera;
	public target: THREE.Vector3;
	public sensitivity: THREE.Vector2;
	public radius: number = 1;
	public theta: number;
	public phi: number;
	public onMouseDownPosition: THREE.Vector2;
	public onMouseDownTheta: any;
	public onMouseDownPhi: any;
	public targetRadius: number = 1;

	public movementSpeed: number;
	public actions: { [action: string]: KeyBinding };

	public upVelocity: number = 0;
	public forwardVelocity: number = 0;
	public rightVelocity: number = 0;

	public followMode: boolean = false;

	public characterCaller: Character;

	private cameraDirection: THREE.Vector3 = new THREE.Vector3();
	private cameraRayStart: CANNON.Vec3 = new CANNON.Vec3();
	private cameraRayEnd: CANNON.Vec3 = new CANNON.Vec3();
	private cameraRayResult: CANNON.RaycastResult = new CANNON.RaycastResult();
	private renderBasePosition: THREE.Vector3 = new THREE.Vector3();
	private renderBaseTarget: THREE.Vector3 = new THREE.Vector3();
	private cameraRight: THREE.Vector3 = new THREE.Vector3();
	private cameraForward: THREE.Vector3 = new THREE.Vector3();
	private cameraUp: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
	private renderOffsetApplied: boolean = false;
	private shoulderWidth: number = 0;
	private shoulderSide: number = 1;
	private shoulderSideLockedUntil: number = 0;
	private collisionDistance: number = Number.POSITIVE_INFINITY;
	private frameDeltaSeconds: number = 1 / 60;
	private lateralRayStart: CANNON.Vec3 = new CANNON.Vec3();
	private lateralRayEnd: CANNON.Vec3 = new CANNON.Vec3();
	private clockSeconds: number = 0;
	private cameraRayOptions: any = {
		collisionFilterMask: CollisionGroups.Default,
		skipBackfaces: true
	};

	constructor(world: World, camera: THREE.Camera, sensitivityX: number = 1, sensitivityY: number = sensitivityX * 0.7)
	{
		this.world = world;
		this.camera = camera;
		this.target = new THREE.Vector3();
		this.sensitivity = new THREE.Vector2(sensitivityX, sensitivityY);

		this.movementSpeed = 0.06;
		this.radius = 3;
		this.theta = 0;
		this.phi = 0;

		this.onMouseDownPosition = new THREE.Vector2();
		this.onMouseDownTheta = this.theta;
		this.onMouseDownPhi = this.phi;

		this.actions = {
			'forward': new KeyBinding('KeyW'),
			'back': new KeyBinding('KeyS'),
			'left': new KeyBinding('KeyA'),
			'right': new KeyBinding('KeyD'),
			'up': new KeyBinding('KeyE'),
			'down': new KeyBinding('KeyQ'),
			'fast': new KeyBinding('ShiftLeft'),
		};

		world.registerUpdatable(this);
	}

	public setSensitivity(sensitivityX: number, sensitivityY: number = sensitivityX): void
	{
		this.sensitivity = new THREE.Vector2(sensitivityX, sensitivityY);
	}

	public setRadius(value: number, instantly: boolean = false): void
	{
		this.targetRadius = Math.max(0.001, value);
		if (instantly === true)
		{
			this.radius = value;
		}
	}

	public move(deltaX: number, deltaY: number): void
	{
		this.theta -= deltaX * (this.sensitivity.x / 2);
		this.theta %= 360;
		this.phi += deltaY * (this.sensitivity.y / 2);
		// Third person stays at street level: look up freely but never swing under the road.
		const thirdPerson = this.targetRadius > 0.1 && this.followMode === false;
		this.phi = Math.min(thirdPerson ? 70 : 85, Math.max(thirdPerson ? -14 : -85, this.phi));
	}

	public update(timeScale: number): void
	{
		this.frameDeltaSeconds = Math.max(0, Math.min(timeScale, 0.05));
		this.clockSeconds += timeScale;
		this.updateVehicleZoom();
		if (this.followMode === true)
		{
			this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, this.target.y, Number.POSITIVE_INFINITY);
			this.camera.lookAt(this.target);
			let newPos = this.target.clone().add(new THREE.Vector3().subVectors(this.camera.position, this.target).normalize().multiplyScalar(this.targetRadius));
			this.camera.position.x = newPos.x;
			this.camera.position.y = newPos.y;
			this.camera.position.z = newPos.z;
		}
		else 
		{
			// Frame-rate independent zoom damping (was a fixed 0.1 lerp per frame).
			this.radius = THREE.MathUtils.lerp(this.radius, this.targetRadius, 1 - Math.exp(-9 * Math.min(timeScale, 0.05)));
	
			this.camera.position.x = this.target.x + this.radius * Math.sin(this.theta * Math.PI / 180) * Math.cos(this.phi * Math.PI / 180);
			this.camera.position.y = this.target.y + this.radius * Math.sin(this.phi * Math.PI / 180);
			this.camera.position.z = this.target.z + this.radius * Math.cos(this.theta * Math.PI / 180) * Math.cos(this.phi * Math.PI / 180);
			this.camera.updateMatrix();
			this.camera.lookAt(this.target);
		}

		this.resolveCameraCollision(true, timeScale);
	}

	public beginRenderOffset(): void
	{
		if (this.followMode || this.targetRadius <= 0.1 ||
			!(this.world.inputManager.inputReceiver instanceof Character))
		{
			return;
		}

		const character = this.world.inputManager.inputReceiver;
		this.camera.getWorldDirection(this.cameraForward);
		this.cameraRight.crossVectors(this.cameraForward, this.cameraUp).normalize();
		const vehicle = character.controlledObject !== undefined &&
			isCameraVehicleTarget(character.controlledObject) ?
			character.controlledObject :
			undefined;
		const desiredWidth = vehicle === undefined ? 0.48 : 0.72;
		this.renderBasePosition.copy(this.camera.position);
		this.renderBaseTarget.copy(this.target);
		const shoulder = this.getClearShoulder(desiredWidth);
		this.camera.position.addScaledVector(this.cameraRight, shoulder);
		this.target.addScaledVector(this.cameraRight, shoulder);
		this.resolveCameraCollision(false, 0);
		this.camera.lookAt(this.target);
		this.camera.updateMatrix();
		this.renderOffsetApplied = true;
	}

	public endRenderOffset(): void
	{
		if (!this.renderOffsetApplied)
		{
			return;
		}
		this.camera.position.copy(this.renderBasePosition);
		this.target.copy(this.renderBaseTarget);
		this.camera.lookAt(this.target);
		this.camera.updateMatrix();
		this.renderOffsetApplied = false;
	}

	private updateVehicleZoom(): void
	{
		const receiver = this.world.inputManager.inputReceiver;
		if (!(receiver instanceof Character) || receiver.controlledObject === undefined ||
			!isCameraVehicleTarget(receiver.controlledObject) ||
			this.targetRadius <= 0.1)
		{
			return;
		}
		const vehicle = receiver.controlledObject;
		const speed = vehicle.collision.velocity.length();
		const desiredRadius = vehicle.thirdPersonCameraRadius +
			Math.min(1.6, speed * 0.045);
		this.targetRadius = THREE.MathUtils.lerp(this.targetRadius, desiredRadius, 0.16);
	}

	/**
	 * Casts a short ray to each side of the character and returns how far the camera may slide
	 * (signed, along camera-right). Swaps shoulders when a wall is hugging one side and eases
	 * across the centerline rather than snapping to the opposite side.
	 */
	private getClearShoulder(desiredWidth: number): number
	{
		const reach = desiredWidth + 0.35;
		const rightClear = this.measureLateralClearance(1, reach);
		const leftClear = this.measureLateralClearance(-1, reach);

		if (this.clockSeconds >= this.shoulderSideLockedUntil)
		{
			const current = this.shoulderSide > 0 ? rightClear : leftClear;
			const other = this.shoulderSide > 0 ? leftClear : rightClear;
			if (current < desiredWidth * 0.55 && other > current + 0.3)
			{
				this.shoulderSide = -this.shoulderSide;
				this.shoulderSideLockedUntil = this.clockSeconds + 1.2;
			}
		}

		const clear = this.shoulderSide > 0 ? rightClear : leftClear;
		const allowed = Math.max(0, Math.min(desiredWidth, clear - 0.3)) * this.shoulderSide;
		const shoulderBlend = 1 - Math.exp(-14 * this.frameDeltaSeconds);
		this.shoulderWidth += (allowed - this.shoulderWidth) * shoulderBlend;
		return this.shoulderWidth;
	}

	private measureLateralClearance(direction: number, reach: number): number
	{
		this.lateralRayStart.set(this.target.x, this.target.y, this.target.z);
		this.lateralRayEnd.set(
			this.target.x + this.cameraRight.x * direction * reach,
			this.target.y,
			this.target.z + this.cameraRight.z * direction * reach
		);
		if (this.world.physicsWorld.raycastClosest(
			this.lateralRayStart,
			this.lateralRayEnd,
			this.cameraRayOptions,
			this.cameraRayResult
		))
		{
			return this.cameraRayResult.distance;
		}
		return reach;
	}

	private resolveCameraCollision(smooth: boolean = false, timeScale: number = 0): void
	{
		this.cameraDirection.subVectors(this.camera.position, this.target);
		const desiredDistance = this.cameraDirection.length();
		if (desiredDistance <= 0.3)
		{
			return;
		}

		this.cameraDirection.multiplyScalar(1 / desiredDistance);
		this.cameraRayStart.set(this.target.x, this.target.y, this.target.z);
		this.cameraRayEnd.set(
			this.target.x + this.cameraDirection.x * desiredDistance,
			this.target.y + this.cameraDirection.y * desiredDistance,
			this.target.z + this.cameraDirection.z * desiredDistance
		);
		if (this.world.physicsWorld.raycastClosest(
			this.cameraRayStart,
			this.cameraRayEnd,
			this.cameraRayOptions,
			this.cameraRayResult
		))
		{
			// 0.3 m of padding keeps the near plane out of the wall at wide FOV.
			const hitDistance = Math.max(0.3, this.cameraRayResult.distance - 0.3);
			if (smooth)
			{
				// Snap in at once when something blocks the view; ease back out afterwards.
				this.collisionDistance = hitDistance;
			}
			if (hitDistance < desiredDistance)
			{
				this.camera.position.copy(this.target)
					.addScaledVector(this.cameraDirection, hitDistance);
			}
		}
		else if (smooth)
		{
			const recovery = 1 - Math.exp(-6 * Math.min(timeScale, 0.05));
			if (!Number.isFinite(this.collisionDistance))
			{
				this.collisionDistance = desiredDistance;
			}
			this.collisionDistance = Math.min(
				desiredDistance,
				this.collisionDistance + Math.max(0.02, (desiredDistance - this.collisionDistance) * recovery)
			);
			if (this.collisionDistance < desiredDistance)
			{
				this.camera.position.copy(this.target)
					.addScaledVector(this.cameraDirection, this.collisionDistance);
			}
		}

		this.camera.lookAt(this.target);
		this.camera.updateMatrix();
	}

	public handleKeyboardEvent(event: KeyboardEvent, code: string, pressed: boolean): void
	{
		// Free camera
		if (code === 'KeyC' && pressed === true && event.shiftKey === true)
		{
			if (this.characterCaller !== undefined)
			{
				this.world.inputManager.setInputReceiver(this.characterCaller);
				this.characterCaller = undefined;
			}
		}
		else
		{
			for (const action in this.actions) {
				if (this.actions.hasOwnProperty(action)) {
					const binding = this.actions[action];
	
					if (_.includes(binding.eventCodes, code))
					{
						binding.isPressed = pressed;
					}
				}
			}
		}
	}

	public handleMouseWheel(event: WheelEvent, value: number): void
	{
		this.world.scrollTheTimeScale(value);
	}

	public handleMouseButton(event: MouseEvent, code: string, pressed: boolean): void
	{
		for (const action in this.actions) {
			if (this.actions.hasOwnProperty(action)) {
				const binding = this.actions[action];

				if (_.includes(binding.eventCodes, code))
				{
					binding.isPressed = pressed;
				}
			}
		}
	}

	public handleMouseMove(event: MouseEvent, deltaX: number, deltaY: number): void
	{
		this.move(deltaX, deltaY);
	}

	public inputReceiverInit(): void
	{
		this.target.copy(this.camera.position);
		this.setRadius(0, true);
		// this.world.dirLight.target = this.world.camera;

		this.world.updateControls([
			{
				keys: ['W', 'S', 'A', 'D'],
				desc: 'Move around'
			},
			{
				keys: ['E', 'Q'],
				desc: 'Move up / down'
			},
			{
				keys: ['Shift'],
				desc: 'Speed up'
			},
			{
				keys: ['Shift', '+', 'C'],
				desc: 'Exit free camera mode'
			},
		]);
	}

	public inputReceiverUpdate(timeStep: number): void
	{
		// Set fly speed
		let speed = this.movementSpeed * (this.actions.fast.isPressed ? timeStep * 600 : timeStep * 60);

		const up = Utils.getUp(this.camera);
		const right = Utils.getRight(this.camera);
		const forward = Utils.getBack(this.camera);

		this.upVelocity = THREE.MathUtils.lerp(this.upVelocity, +this.actions.up.isPressed - +this.actions.down.isPressed, 0.3);
		this.forwardVelocity = THREE.MathUtils.lerp(this.forwardVelocity, +this.actions.forward.isPressed - +this.actions.back.isPressed, 0.3);
		this.rightVelocity = THREE.MathUtils.lerp(this.rightVelocity, +this.actions.right.isPressed - +this.actions.left.isPressed, 0.3);

		this.target.add(up.multiplyScalar(speed * this.upVelocity));
		this.target.add(forward.multiplyScalar(speed * this.forwardVelocity));
		this.target.add(right.multiplyScalar(speed * this.rightVelocity));
	}
}