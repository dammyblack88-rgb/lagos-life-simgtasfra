import * as THREE from 'three';

import { Character } from '../characters/Character';
import { SeatType } from '../enums/SeatType';
import { Car } from './Car';
import { IDanfoBusServices } from './DanfoBus';
import { VehicleSeat } from './VehicleSeat';

export class KekeNapep extends Car
{
	public static readonly fare: number = 300;

	private services: IDanfoBusServices;
	private passengerSeats: VehicleSeat[];
	private chargedPassengers: Character[] = [];

	constructor(gltf: any, services: IDanfoBusServices)
	{
		super(gltf, 'commercial');
		this.services = services;
		this.groundedOriginOffset = 0.3;
		this.thirdPersonCameraRadius = 3.8;
		this.cameraTargetHeight = 1.35;
		this.performanceMultiplier = 0.62;
		this.passengerSeats = this.seats.filter((seat) => seat.type === SeatType.Passenger);
		const canPayFare = this.services.getWalletBalance() >= KekeNapep.fare;
		this.passengerSeats.forEach((seat) =>
		{
			if (seat.occupiedBy === null)
			{
				seat.type = canPayFare ? SeatType.Passenger : undefined;
			}
		});
	}

	public static createModel(visualScene?: THREE.Object3D): any
	{
		const scene = new THREE.Group();
		scene.name = 'Lagos_Keke_NAPEP';

		if (visualScene === undefined)
		{
			scene.add(KekeNapep.createProceduralBody());
		}
		else
		{
			KekeNapep.bindImportedWheels(visualScene);
			scene.add(visualScene);
			scene.add(KekeNapep.createCockpitDetails(visualScene));
		}

		KekeNapep.addVehicleMarkers(scene);
		return { scene, animations: [] };
	}

	public getPassengerSeats(): VehicleSeat[]
	{
		return this.passengerSeats.slice();
	}

	public inputReceiverInit(): void
	{
		super.inputReceiverInit();
		const passenger = this.getControlledPassenger();
		this.setCameraView(passenger === undefined ? 'driver' : 'passenger');

		if (passenger !== undefined)
		{
			if (this.chargedPassengers.indexOf(passenger) === -1)
			{
				if (this.services.collectFare(passenger, KekeNapep.fare, 'Keke NAPEP fare'))
				{
					this.chargedPassengers.push(passenger);
				}
				else
				{
					this.services.notify('Keke fare could not be collected; press F to exit.');
				}
			}
			this.setFirstPersonView(true);
			this.world.updateControls([
				{ keys: ['F'], desc: 'Exit Keke' },
				{ keys: ['V'], desc: 'Toggle passenger / chase view' },
				{ keys: ['Shift', '+', 'C'], desc: 'Free camera' }
			]);
		}
	}

	public handleKeyboardEvent(event: KeyboardEvent, code: string, pressed: boolean): void
	{
		if (this.getControlledPassenger() !== undefined &&
			['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].indexOf(code) !== -1)
		{
			return;
		}
		super.handleKeyboardEvent(event, code, pressed);
	}

	public update(timeStep: number): void
	{
		super.update(timeStep);
		const canPayFare = this.services.getWalletBalance() >= KekeNapep.fare;
		this.passengerSeats.forEach((seat) =>
		{
			if (seat.occupiedBy === null)
			{
				seat.type = canPayFare ? SeatType.Passenger : undefined;
			}
		});
	}

	public forceCharacterOut(): void
	{
		const exitingCharacter = this.controllingCharacter;
		super.forceCharacterOut();
		this.setFirstPersonView(false);
		this.setCameraView('driver');
		if (exitingCharacter !== undefined)
		{
			this.chargedPassengers = this.chargedPassengers.filter(
				(character) => character !== exitingCharacter
			);
		}
	}

	private getControlledPassenger(): Character | undefined
	{
		if (this.world === undefined)
		{
			return undefined;
		}
		return this.world.characters.filter((character) =>
			character.controlledObject === this &&
			this.passengerSeats.indexOf(character.occupyingSeat) !== -1
		)[0];
	}

	private static createProceduralBody(): THREE.Group
	{
		const body = new THREE.Group();
		body.name = 'Keke_Procedural_Fallback';
		const yellow = new THREE.MeshStandardMaterial({ color: 0xe7bd22, roughness: 0.8 });
		const black = new THREE.MeshStandardMaterial({ color: 0x171a1b, roughness: 0.85 });
		const seat = new THREE.MeshStandardMaterial({ color: 0x513b2b, roughness: 0.94 });
		const glass = new THREE.MeshStandardMaterial({
			color: 0x78949a,
			metalness: 0.05,
			roughness: 0.26,
			transparent: true,
			opacity: 0.38,
			side: THREE.DoubleSide
		});
		const metal = new THREE.MeshStandardMaterial({
			color: 0x484c4c,
			metalness: 0.62,
			roughness: 0.42
		});

		const addBox = (
			name: string,
			size: THREE.Vector3,
			position: THREE.Vector3,
			material: THREE.Material
		): THREE.Mesh =>
		{
			const mesh = new THREE.Mesh(
				new THREE.BoxGeometry(size.x, size.y, size.z),
				material
			);
			mesh.name = name;
			mesh.position.copy(position);
			body.add(mesh);
			return mesh;
		};

		addBox(
			'Keke_Lower_Body',
			new THREE.Vector3(1.42, 0.4, 1.82),
			new THREE.Vector3(0, 0.58, -0.02),
			yellow
		);
		addBox(
			'Keke_Canopy_Roof',
			new THREE.Vector3(1.56, 0.1, 1.52),
			new THREE.Vector3(0, 1.86, -0.02),
			yellow
		);
		[-1, 1].forEach((side) =>
		{
			const pillar = new THREE.Mesh(
				new THREE.CylinderGeometry(0.035, 0.045, 1.3, 6),
				black
			);
			pillar.name = 'Keke_Open_Canopy_Support_' + side;
			pillar.position.set(side * 0.66, 1.22, -0.04);
			body.add(pillar);
		});

		const windshield = new THREE.Mesh(
			new THREE.CylinderGeometry(
				0.9,
				0.9,
				0.65,
				12,
				1,
				true,
				-Math.PI / 4,
				Math.PI / 2
			),
			glass
		);
		windshield.name = 'Keke_Curved_Windscreen';
		windshield.position.set(0, 1.37, 0);
		body.add(windshield);
		const wiper = new THREE.Mesh(
			new THREE.CylinderGeometry(0.018, 0.018, 0.72, 5),
			black
		);
		wiper.name = 'Keke_Windscreen_Wiper';
		wiper.position.set(0, 1.12, 0.8);
		wiper.rotation.z = Math.PI / 2;
		body.add(wiper);

		addBox(
			'Keke_Driver_Seat_Cushion',
			new THREE.Vector3(0.5, 0.16, 0.48),
			new THREE.Vector3(0, 0.78, 0.34),
			seat
		);
		addBox(
			'Keke_Passenger_Bench',
			new THREE.Vector3(1.04, 0.16, 0.42),
			new THREE.Vector3(0, 0.72, -0.42),
			seat
		);
		addBox(
			'Keke_Dashboard',
			new THREE.Vector3(0.72, 0.16, 0.2),
			new THREE.Vector3(0, 1.02, 0.58),
			black
		);
		const handlebarColumn = new THREE.Mesh(
			new THREE.CylinderGeometry(0.035, 0.05, 0.48, 8),
			metal
		);
		handlebarColumn.name = 'Keke_Handlebar_Column';
		handlebarColumn.position.set(0, 1.04, 0.46);
		handlebarColumn.userData.data = 'steering_wheel';
		body.add(handlebarColumn);
		const handlebar = new THREE.Mesh(
			new THREE.CylinderGeometry(0.025, 0.025, 0.58, 8),
			metal
		);
		handlebar.name = 'Keke_Handlebar';
		handlebar.position.set(0, 1.24, 0.46);
		handlebar.rotation.z = Math.PI / 2;
		body.add(handlebar);
		const speedometer = new THREE.Mesh(
			new THREE.CylinderGeometry(0.12, 0.12, 0.045, 10),
			black
		);
		speedometer.name = 'Keke_Speedometer';
		speedometer.position.set(0, 1.2, 0.62);
		speedometer.rotation.x = Math.PI / 2;
		body.add(speedometer);

		const headlamp = new THREE.Mesh(
			new THREE.SphereGeometry(0.12, 8, 6),
			new THREE.MeshStandardMaterial({
				color: 0xffe6a3,
				emissive: 0xc8923a,
				emissiveIntensity: 0.3
			})
		);
		headlamp.name = 'Keke_Headlamp';
		headlamp.position.set(0, 1.0, 0.95);
		body.add(headlamp);

		[
			{ x: 0, z: 0.86, front: true },
			{ x: -0.57, z: -0.68, front: false },
			{ x: 0.57, z: -0.68, front: false }
		].forEach((position, index) =>
		{
			const wheel = new THREE.Mesh(
				new THREE.CylinderGeometry(0.29, 0.29, 0.15, 12),
				black
			);
			wheel.name = 'Keke_Wheel_' + index;
			wheel.position.set(position.x, 0.29, position.z);
			wheel.rotation.z = Math.PI / 2;
			wheel.userData.data = 'wheel';
			wheel.userData.steering = position.front ? 'true' : 'false';
			wheel.userData.drive = position.front ? 'fwd' : 'rwd';
			body.add(wheel);
		});
		return body;
	}

	private static createCockpitDetails(visualScene: THREE.Object3D): THREE.Group
	{
		const details = new THREE.Group();
		details.name = 'Keke_Cockpit_Details';
		const dark = new THREE.MeshStandardMaterial({
			color: 0x202323,
			metalness: 0.45,
			roughness: 0.6
		});
		const glass = new THREE.MeshStandardMaterial({
			color: 0x78949a,
			roughness: 0.3,
			transparent: true,
			opacity: 0.28,
			side: THREE.DoubleSide
		});
		const hasPart = (keywords: string[]): boolean =>
		{
			let found = false;
			visualScene.traverse((object) =>
			{
				const name = object.name.toLowerCase();
				if (keywords.some((keyword) => name.indexOf(keyword) >= 0))
				{
					found = true;
				}
			});
			return found;
		};
		if (!hasPart(['windscreen', 'windshield']))
		{
			const windscreen = new THREE.Mesh(
				new THREE.CylinderGeometry(
					0.9,
					0.9,
					0.62,
					12,
					1,
					true,
					-Math.PI / 4,
					Math.PI / 2
				),
				glass
			);
			windscreen.name = 'Keke_Interior_Curved_Windscreen';
			windscreen.position.set(0, 1.35, 0);
			details.add(windscreen);
		}
		if (!hasPart(['wiper']))
		{
			const wiper = new THREE.Mesh(
				new THREE.CylinderGeometry(0.014, 0.014, 0.68, 5),
				dark
			);
			wiper.name = 'Keke_Interior_Wiper';
			wiper.position.set(0, 1.12, 0.8);
			wiper.rotation.z = Math.PI / 2;
			details.add(wiper);
		}
		if (!hasPart(['dashboard']))
		{
			const dashboard = new THREE.Mesh(
				new THREE.BoxGeometry(0.66, 0.14, 0.18),
				dark
			);
			dashboard.name = 'Keke_Interior_Dashboard';
			dashboard.position.set(0, 1.0, 0.6);
			details.add(dashboard);
		}
		if (!hasPart(['handlebar', 'steering']))
		{
			const handlebar = new THREE.Mesh(
				new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8),
				dark
			);
			handlebar.name = 'Keke_Interior_Handlebar';
			handlebar.position.set(0, 1.22, 0.47);
			handlebar.rotation.z = Math.PI / 2;
			details.add(handlebar);
		}
		if (!hasPart(['speedometer', 'speedo']))
		{
			const speedometer = new THREE.Mesh(
				new THREE.CylinderGeometry(0.105, 0.105, 0.04, 10),
				dark
			);
			speedometer.name = 'Keke_Interior_Speedometer';
			speedometer.position.set(0, 1.19, 0.61);
			speedometer.rotation.x = Math.PI / 2;
			details.add(speedometer);
		}
		return details;
	}

	private static addVehicleMarkers(scene: THREE.Group): void
	{
		const addMarker = (
			name: string,
			position: THREE.Vector3,
			data?: string
		): THREE.Object3D =>
		{
			const marker = new THREE.Object3D();
			marker.name = name;
			marker.position.copy(position);
			if (data !== undefined)
			{
				marker.userData.data = data;
			}
			scene.add(marker);
			return marker;
		};

		const collision = addMarker(
			'Keke_Collision',
			new THREE.Vector3(0, 0.67, -0.02),
			'collision'
		);
		collision.scale.set(0.72, 0.66, 0.98);
		collision.userData.shape = 'box';

		let wheelCount = 0;
		scene.traverse((object) =>
		{
			if (object.userData.data === 'wheel')
			{
				wheelCount++;
			}
		});
		const fallbackWheels = [
			{ name: 'Keke_Front_Wheel', x: 0, z: 0.86, front: true },
			{ name: 'Keke_Rear_Wheel_Left', x: -0.57, z: -0.68, front: false },
			{ name: 'Keke_Rear_Wheel_Right', x: 0.57, z: -0.68, front: false }
		];
		fallbackWheels.slice(0, Math.max(0, 3 - wheelCount)).forEach((wheel) =>
		{
			KekeNapep.addWheelMarker(
				scene,
				wheel.name,
				wheel.x,
				0.29,
				wheel.z,
				wheel.front
			);
		});

		const driverEntry = addMarker(
			'Keke_Driver_Entry',
			new THREE.Vector3(-0.88, 0.12, 0.43)
		);
		const passengerLeftEntry = addMarker(
			'Keke_Passenger_Left_Entry',
			new THREE.Vector3(-0.88, 0.12, -0.35)
		);
		const passengerRightEntry = addMarker(
			'Keke_Passenger_Right_Entry',
			new THREE.Vector3(0.88, 0.12, -0.35)
		);

		const driverSeat = addMarker(
			'Keke_Driver_Seat',
			new THREE.Vector3(0, 0.68, 0.34),
			'seat'
		);
		driverSeat.userData.seat_type = SeatType.Driver;
		driverSeat.userData.entry_points = driverEntry.name;
		const passengerLeftSeat = addMarker(
			'Keke_Passenger_Seat_Left',
			new THREE.Vector3(-0.25, 0.68, -0.42),
			'seat'
		);
		passengerLeftSeat.userData.seat_type = SeatType.Passenger;
		passengerLeftSeat.userData.entry_points = passengerLeftEntry.name;
		const passengerRightSeat = addMarker(
			'Keke_Passenger_Seat_Right',
			new THREE.Vector3(0.25, 0.68, -0.42),
			'seat'
		);
		passengerRightSeat.userData.seat_type = SeatType.Passenger;
		passengerRightSeat.userData.entry_points = passengerRightEntry.name;

		const driverCamera = addMarker(
			'Keke_Driver_Camera',
			new THREE.Vector3(0, 1.58, 0.42),
			'camera'
		);
		driverCamera.userData.camera_view = 'driver';
		const passengerCamera = addMarker(
			'Keke_Passenger_Camera',
			new THREE.Vector3(0, 1.48, -0.28),
			'camera'
		);
		passengerCamera.userData.camera_view = 'passenger';
	}

	private static addWheelMarker(
		scene: THREE.Group,
		name: string,
		x: number,
		y: number,
		z: number,
		front: boolean
	): void
	{
		const wheel = new THREE.Object3D();
		wheel.name = name;
		wheel.position.set(x, y, z);
		wheel.userData.data = 'wheel';
		wheel.userData.steering = front ? 'true' : 'false';
		wheel.userData.drive = front ? 'fwd' : 'rwd';
		scene.add(wheel);
	}

	private static bindImportedWheels(visualScene: THREE.Object3D): void
	{
		const wheels: THREE.Object3D[] = [];
		visualScene.traverse((object) =>
		{
			if (/wheel|tyre|tire/i.test(object.name))
			{
				wheels.push(object);
			}
		});
		const frontWheel = wheels.filter((wheel) => /front|steer/i.test(wheel.name))[0] ||
			wheels[0];
		wheels.forEach((wheel) =>
		{
			wheel.userData.data = 'wheel';
			const front = wheel === frontWheel;
			wheel.userData.steering = front ? 'true' : 'false';
			wheel.userData.drive = front ? 'fwd' : 'rwd';
		});
	}

}
