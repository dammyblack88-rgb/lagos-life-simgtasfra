import * as THREE from 'three';
import { Character } from '../characters/Character';
import { SeatType } from '../enums/SeatType';
import { Car } from './Car';
import { VehicleSeat } from './VehicleSeat';

export interface IDanfoBusServices
{
	getWalletBalance(): number;
	collectFare(character: Character, amount: number): boolean;
	notify(message: string): void;
}

export class DanfoBus extends Car
{
	public static readonly fare: number = 400;
	public static readonly conductorStepName: string = 'Danfo_Conductor_Step';
	public static readonly rearHitchName: string = 'Danfo_Rear_Hitch';

	private services: IDanfoBusServices;
	private paidBench: VehicleSeat;
	private chargedPassengers: Character[] = [];

	constructor(gltf: any, services: IDanfoBusServices)
	{
		super(gltf);
		this.services = services;
		this.groundedOriginOffset = 0.12;
		this.thirdPersonCameraRadius = 5.5;
		this.cameraTargetHeight = 2.2;
		this.paidBench = this.seats.filter((seat) => seat.type === SeatType.Passenger)[0];
	}

	public static createModel(visualScene?: THREE.Object3D): any
	{
		const scene = new THREE.Group();
		scene.name = 'Procedural_Lagos_Danfo';
		const fallbackVisuals = new THREE.Group();
		fallbackVisuals.name = 'Danfo_Procedural_Fallback';

		const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c400, roughness: 0.72 });
		const black = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.78 });
		const glass = new THREE.MeshStandardMaterial({
			color: 0x345563,
			metalness: 0.12,
			roughness: 0.28,
			transparent: true,
			opacity: 0.78
		});
		const wood = new THREE.MeshStandardMaterial({ color: 0x8b542b, roughness: 0.92 });
		const rubber = new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.95 });
		const metal = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.55, roughness: 0.42 });
		const routeCanvas = document.createElement('canvas');
		routeCanvas.width = 256;
		routeCanvas.height = 64;
		const routeContext = routeCanvas.getContext('2d');
		if (routeContext === null)
		{
			throw new Error('Unable to create the Danfo route sign texture.');
		}
		routeContext.fillStyle = '#171717';
		routeContext.fillRect(0, 0, routeCanvas.width, routeCanvas.height);
		routeContext.fillStyle = '#f2c400';
		routeContext.fillRect(0, 0, routeCanvas.width, 6);
		routeContext.fillRect(0, routeCanvas.height - 6, routeCanvas.width, 6);
		routeContext.fillStyle = '#fff7d1';
		routeContext.font = 'bold 25px Arial';
		routeContext.textAlign = 'center';
		routeContext.fillText('OSHODI - MARYLAND', 128, 40);
		const routeTexture = new THREE.CanvasTexture(routeCanvas);
		routeTexture.minFilter = THREE.LinearFilter;
		routeTexture.magFilter = THREE.LinearFilter;
		routeTexture.generateMipmaps = false;
		const routeSignMaterial = new THREE.MeshBasicMaterial({
			map: routeTexture,
			side: THREE.DoubleSide,
			toneMapped: false
		});

		const addBox = (
			name: string,
			size: THREE.Vector3,
			position: THREE.Vector3,
			material: THREE.Material
		): THREE.Mesh =>
		{
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
			mesh.name = name;
			mesh.position.copy(position);
			fallbackVisuals.add(mesh);
			return mesh;
		};

		addBox('Danfo_Chassis', new THREE.Vector3(1.65, 0.58, 4.3), new THREE.Vector3(0, 0.62, 0), yellow);
		addBox('Danfo_Roof', new THREE.Vector3(1.65, 0.18, 4.25), new THREE.Vector3(0, 1.84, 0), yellow);
		addBox('Danfo_Front_Cab', new THREE.Vector3(1.62, 0.38, 0.12), new THREE.Vector3(0, 1.0, 2.15), yellow);
		addBox('Danfo_Rear_Panel', new THREE.Vector3(1.62, 0.95, 0.12), new THREE.Vector3(0, 1.45, -2.15), yellow);
		addBox('Danfo_Left_Front_Panel', new THREE.Vector3(0.12, 0.98, 1.12), new THREE.Vector3(-0.77, 1.43, 1.48), yellow);
		addBox('Danfo_Left_Rear_Panel', new THREE.Vector3(0.12, 0.98, 1.35), new THREE.Vector3(-0.77, 1.43, -1.42), yellow);
		addBox('Danfo_Right_Panel', new THREE.Vector3(0.12, 0.98, 3.05), new THREE.Vector3(0.77, 1.43, 0), yellow);

		addBox('Danfo_Black_Belt', new THREE.Vector3(1.68, 0.15, 4.35), new THREE.Vector3(0, 1.03, 0), black);
		addBox('Danfo_Left_Window', new THREE.Vector3(0.05, 0.58, 1.05), new THREE.Vector3(-0.83, 1.64, 1.48), glass);
		addBox('Danfo_Right_Window', new THREE.Vector3(0.05, 0.58, 2.42), new THREE.Vector3(0.83, 1.64, -0.1), glass);
		addBox('Danfo_Windscreen', new THREE.Vector3(1.43, 0.62, 0.05), new THREE.Vector3(0, 1.62, 2.13), glass);
		addBox('Danfo_Rear_Window', new THREE.Vector3(1.43, 0.6, 0.05), new THREE.Vector3(0, 1.63, -2.08), glass);
		const routeSign = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.36), routeSignMaterial);
		routeSign.name = 'Danfo_Route_Sign';
		routeSign.position.set(0, 1.98, 2.2);
		fallbackVisuals.add(routeSign);
		const frontBumper = addBox(
			'Danfo_Front_Bumper',
			new THREE.Vector3(1.72, 0.13, 0.15),
			new THREE.Vector3(0, 0.72, 2.24),
			black
		);
		const grille = addBox(
			'Danfo_Front_Grille',
			new THREE.Vector3(0.52, 0.2, 0.035),
			new THREE.Vector3(0, 0.98, 2.23),
			black
		);
		[-1, 1].forEach((side) =>
		{
			const headlight = new THREE.Mesh(
				new THREE.SphereGeometry(0.13, 8, 6),
				new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffc658, emissiveIntensity: 0.35 })
			);
			headlight.name = 'Danfo_Headlight_' + side;
			headlight.position.set(side * 0.58, 1.05, 2.22);
			fallbackVisuals.add(headlight);
		});

		const slidingDoor = addBox(
			'Danfo_SlidingDoor_Open',
			new THREE.Vector3(0.08, 0.94, 0.7),
			new THREE.Vector3(-0.52, 1.42, 0.22),
			yellow
		);
		slidingDoor.rotation.y = -0.72;
		const doorStripe = addBox(
			'Danfo_SlidingDoor_Stripe',
			new THREE.Vector3(0.09, 0.14, 0.68),
			new THREE.Vector3(-0.54, 1.03, 0.22),
			black
		);
		doorStripe.rotation.y = -0.72;

		addBox('Danfo_Bench_Front', new THREE.Vector3(1.24, 0.24, 0.48), new THREE.Vector3(0.08, 0.92, 0.28), wood);
		addBox('Danfo_Bench_Front_Back', new THREE.Vector3(1.24, 0.68, 0.14), new THREE.Vector3(0.08, 1.34, 0.45), wood);
		addBox('Danfo_Bench_Rear', new THREE.Vector3(1.24, 0.24, 0.48), new THREE.Vector3(0.08, 0.92, -1.24), wood);
		addBox('Danfo_Bench_Rear_Back', new THREE.Vector3(1.24, 0.68, 0.14), new THREE.Vector3(0.08, 1.34, -1.45), wood);
		addBox('Danfo_Rear_Bumper', new THREE.Vector3(1.82, 0.16, 0.16), new THREE.Vector3(0, 0.5, -2.24), black);
		addBox('Danfo_Rear_Bumper_Step', new THREE.Vector3(0.72, 0.12, 0.28), new THREE.Vector3(0, 0.38, -2.24), metal);
		addBox('Danfo_Conductor_Footstep', new THREE.Vector3(0.24, 0.12, 0.64), new THREE.Vector3(-0.78, 0.38, 0.22), metal);

		for (let side = -1; side <= 1; side += 2)
		{
			for (let axle = -1; axle <= 1; axle += 2)
			{
				const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.16, 12), rubber);
				wheel.name = 'Danfo_Wheel_' + side + '_' + axle;
				wheel.position.set(side * 0.84, 0.18, axle * 1.45);
				wheel.rotation.z = Math.PI / 2;
				wheel.userData.data = 'wheel';
				wheel.userData.steering = axle > 0 ? 'true' : 'false';
				wheel.userData.drive = axle > 0 ? 'fwd' : 'rwd';
				wheel.visible = visualScene === undefined;
				scene.add(wheel);
			}
		}

		const collision = new THREE.Object3D();
		collision.name = 'Danfo_Collision';
		collision.position.y = 0.965;
		collision.scale.set(0.925, 0.965, 2.3);
		collision.userData.data = 'collision';
		collision.userData.shape = 'box';
		scene.add(collision);

		const driverEntry = DanfoBus.addMarker(scene, 'Danfo_Driver_Entry', -0.98, 0.2, 1.15);
		const benchEntry = DanfoBus.addMarker(scene, 'Danfo_Bench_Entry', -0.98, 0.2, 0.2);
		const step = DanfoBus.addMarker(scene, DanfoBus.conductorStepName, -0.9, 0.73, 0.22);
		const hitch = DanfoBus.addMarker(scene, DanfoBus.rearHitchName, 0, 0.73, -2.36);

		const driverSeat = DanfoBus.addMarker(scene, 'Danfo_Driver_Seat', 0, 0.85, 1.3);
		driverSeat.userData.data = 'seat';
		driverSeat.userData.seat_type = SeatType.Driver;
		driverSeat.userData.entry_points = driverEntry.name;

		const paidBench = DanfoBus.addMarker(scene, 'Danfo_Paid_Bench_Seat', 0, 1.05, -0.34);
		paidBench.userData.data = 'seat';
		paidBench.userData.seat_type = SeatType.Passenger;
		paidBench.userData.entry_points = benchEntry.name;

		step.userData.boardingZone = 'conductor';
		hitch.userData.boardingZone = 'rear-hitch';
		frontBumper.userData.liveryDetail = true;
		grille.userData.liveryDetail = true;

		scene.add(visualScene === undefined ? fallbackVisuals : visualScene);
		return { scene, animations: [] };
	}

	public inputReceiverInit(): void
	{
		super.inputReceiverInit();

		if (this.paidBench === undefined)
		{
			return;
		}

		const passenger = this.world.characters.filter((character) =>
			character.controlledObject === this && character.occupyingSeat === this.paidBench
		)[0];

		if (passenger !== undefined && this.chargedPassengers.indexOf(passenger) === -1)
		{
			if (this.services.collectFare(passenger, DanfoBus.fare))
			{
				this.chargedPassengers.push(passenger);
			}
			else
			{
				this.services.notify('You need ₦400 for the Danfo bench fare.');
			}
		}

		if (passenger !== undefined)
		{
			if (this.chargedPassengers.indexOf(passenger) !== -1)
			{
				this.setFirstPersonView(true);
			}
			this.resetControls();
			this.world.updateControls([
				{
					keys: ['F'],
					desc: 'Exit Danfo'
				},
				{
					keys: ['Shift', '+', 'R'],
					desc: 'Respawn'
				},
				{
					keys: ['Shift', '+', 'C'],
					desc: 'Free camera'
				}
			]);
		}
	}

	public handleKeyboardEvent(event: KeyboardEvent, code: string, pressed: boolean): void
	{
		const passenger = this.getPaidBenchOccupant();
		if (passenger !== undefined &&
			['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].indexOf(code) !== -1 &&
			!(event.shiftKey && (code === 'KeyC' || code === 'KeyR')))
		{
			return;
		}

		super.handleKeyboardEvent(event, code, pressed);
	}

	public update(timeStep: number): void
	{
		super.update(timeStep);

		if (this.paidBench !== undefined)
		{
			this.paidBench.type = this.services.getWalletBalance() >= DanfoBus.fare ?
				SeatType.Passenger : undefined;
		}
	}

	public forceCharacterOut(): void
	{
		const exitingCharacter = this.controllingCharacter;
		super.forceCharacterOut();
		this.setFirstPersonView(false);

		if (exitingCharacter !== undefined)
		{
			this.chargedPassengers = this.chargedPassengers.filter((character) => character !== exitingCharacter);
		}
	}

	private getPaidBenchOccupant(): Character
	{
		if (this.world === undefined || this.paidBench === undefined)
		{
			return undefined;
		}

		return this.world.characters.filter((character) =>
			character.controlledObject === this && character.occupyingSeat === this.paidBench
		)[0];
	}

	private static addMarker(
		parent: THREE.Group,
		name: string,
		x: number,
		y: number,
		z: number
	): THREE.Object3D
	{
		const marker = new THREE.Object3D();
		marker.name = name;
		marker.position.set(x, y, z);
		parent.add(marker);
		return marker;
	}
}
