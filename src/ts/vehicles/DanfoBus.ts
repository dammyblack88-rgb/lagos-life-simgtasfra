import * as THREE from 'three';
import { Character } from '../characters/Character';
import { SeatType } from '../enums/SeatType';
import { Car } from './Car';
import { VehicleSeat } from './VehicleSeat';

export interface IDanfoBusServices
{
	getWalletBalance(): number;
	collectFare(
		character: Character,
		amount: number,
		serviceName?: 'Danfo bench fare' | 'Keke NAPEP fare'
	): boolean;
	notify(message: string): void;
}

export class DanfoBus extends Car
{
	public static readonly fare: number = 400;
	public static readonly conductorStepName: string = 'Danfo_Conductor_Step';
	public static readonly rearHitchName: string = 'Danfo_Rear_Hitch';
	private static adCreativeIndex: number = 0;
	private static weatheredPaintTexture: THREE.CanvasTexture;
	private static weatheredPaintNormalTexture: THREE.CanvasTexture;
	private static weatheredPaintRoughnessTexture: THREE.CanvasTexture;

	private services: IDanfoBusServices;
	private paidBench: VehicleSeat;
	private chargedPassengers: Character[] = [];

	constructor(gltf: any, services: IDanfoBusServices)
	{
		super(gltf, 'commercial');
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

		const yellow = new THREE.MeshStandardMaterial({
			color: 0xffffff,
			map: DanfoBus.getWeatheredPaintTexture(),
			normalMap: DanfoBus.getWeatheredPaintNormalTexture(),
			normalScale: new THREE.Vector2(0.08, 0.08),
			roughnessMap: DanfoBus.getWeatheredPaintRoughnessTexture(),
			roughness: 0.9,
			metalness: 0.025
		});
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
		const rust = new THREE.MeshStandardMaterial({ color: 0x70432e, roughness: 0.98 });
		const primer = new THREE.MeshStandardMaterial({ color: 0x8b8980, roughness: 0.96 });
		const dust = new THREE.MeshStandardMaterial({ color: 0x65594a, roughness: 1 });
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
		const adCanvas = document.createElement('canvas');
		adCanvas.width = 512;
		adCanvas.height = 128;
		const adContext = adCanvas.getContext('2d');
		if (adContext === null)
		{
			throw new Error('Unable to create the Danfo advertising wrap texture.');
		}
		const adCreatives = [
			{ headline: 'EKO STRONG CEMENT', subline: 'BUILD YOUR EKO HOME', background: '#173b2b' },
			{ headline: 'EKO PULSE DATA', subline: 'STAY CONNECTED ON THE MOVE', background: '#17344b' },
			{ headline: 'ISLAND LAUGH NIGHT', subline: 'ORIGINAL COMEDY · LAGOS', background: '#482a40' }
		];
		const adCreative = adCreatives[DanfoBus.adCreativeIndex % adCreatives.length];
		DanfoBus.adCreativeIndex++;
		adContext.fillStyle = adCreative.background;
		adContext.fillRect(0, 0, adCanvas.width, adCanvas.height);
		adContext.fillStyle = '#f2c400';
		adContext.fillRect(0, 0, adCanvas.width, 13);
		adContext.fillStyle = '#fff6dc';
		adContext.font = 'bold 43px Arial';
		adContext.textAlign = 'center';
		adContext.textBaseline = 'middle';
		adContext.fillText(adCreative.headline, adCanvas.width / 2, 73);
		adContext.fillStyle = '#e8b94e';
		adContext.font = 'bold 17px Arial';
		adContext.fillText(adCreative.subline, adCanvas.width / 2, 105);
		const adTexture = new THREE.CanvasTexture(adCanvas);
		adTexture.minFilter = THREE.LinearFilter;
		adTexture.magFilter = THREE.LinearFilter;
		adTexture.generateMipmaps = false;
		const adMaterial = new THREE.MeshBasicMaterial({
			map: adTexture,
			side: THREE.DoubleSide,
			toneMapped: false
		});
		const adWraps = new THREE.Group();
		adWraps.name = 'Danfo_Fictional_Advertising_Wraps';
		const sideAd = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 0.48), adMaterial);
		sideAd.name = 'Danfo_Side_Ad';
		sideAd.position.set(-0.84, 1.38, -0.02);
		sideAd.rotation.y = -Math.PI / 2;
		adWraps.add(sideAd);
		const oppositeSideAd = sideAd.clone();
		oppositeSideAd.name = 'Danfo_Opposite_Side_Ad';
		oppositeSideAd.position.x = 0.84;
		oppositeSideAd.rotation.y = Math.PI / 2;
		adWraps.add(oppositeSideAd);
		const rearAd = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.34), adMaterial);
		rearAd.name = 'Danfo_Rear_Window_Ad';
		rearAd.position.set(0, 1.72, -2.09);
		rearAd.rotation.y = Math.PI;
		adWraps.add(rearAd);
		scene.add(adWraps);

		const addBox = (
			name: string,
			size: THREE.Vector3,
			position: THREE.Vector3,
			material: THREE.Material,
			parent: THREE.Group = fallbackVisuals
		): THREE.Mesh =>
		{
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
			mesh.name = name;
			mesh.position.copy(position);
			parent.add(mesh);
			return mesh;
		};

		addBox('Danfo_Chassis', new THREE.Vector3(1.65, 0.58, 4.3), new THREE.Vector3(0, 0.62, 0), yellow);
		addBox('Danfo_Roof', new THREE.Vector3(1.65, 0.18, 4.25), new THREE.Vector3(0, 1.84, 0), yellow);
		addBox('Danfo_Front_Cab', new THREE.Vector3(1.62, 0.38, 0.12), new THREE.Vector3(0, 1.0, 2.15), yellow);
		addBox('Danfo_Rear_Panel', new THREE.Vector3(1.62, 0.95, 0.12), new THREE.Vector3(0, 1.45, -2.15), yellow);
		addBox('Danfo_Left_Front_Panel', new THREE.Vector3(0.12, 0.98, 1.12), new THREE.Vector3(-0.77, 1.43, 1.48), yellow);
		addBox('Danfo_Left_Rear_Panel', new THREE.Vector3(0.12, 0.98, 1.35), new THREE.Vector3(-0.77, 1.43, -1.42), yellow);
		addBox('Danfo_Right_Panel', new THREE.Vector3(0.12, 0.98, 3.05), new THREE.Vector3(0.77, 1.43, 0), yellow);
		[-1, 1].forEach((side) =>
		{
			const lowerSill = addBox(
				'Danfo_Dusty_Lower_Sill_' + side,
				new THREE.Vector3(0.035, 0.13, 3.7),
				new THREE.Vector3(side * 0.84, 0.43, -0.02),
				dust,
				scene
			);
			lowerSill.rotation.z = side * 0.025;
			[-1, 1].forEach((axle) =>
			{
				const wheelArch = new THREE.Mesh(
					new THREE.TorusGeometry(0.31, 0.035, 6, 12, Math.PI),
					rust
				);
				wheelArch.name = 'Danfo_Rusted_Wheel_Arch_' + side + '_' + axle;
				wheelArch.position.set(side * 0.85, 0.46, axle * 1.45);
				wheelArch.rotation.y = side * Math.PI / 2;
				scene.add(wheelArch);
			});
			[-1, 1].forEach((axle) =>
			{
				const rustPatch = addBox(
					'Danfo_Lower_Panel_Rust_' + side + '_' + axle,
					new THREE.Vector3(0.026, 0.09, 0.24),
					new THREE.Vector3(side * 0.85, 0.78, axle * 0.98),
					rust,
					scene
				);
				rustPatch.rotation.z = axle * 0.08;
			});
			const repairPatch = addBox(
				'Danfo_Primer_Repair_Spot_' + side,
				new THREE.Vector3(0.027, 0.08, 0.16),
				new THREE.Vector3(side * 0.85, 0.82, side * 0.34),
				primer,
				scene
			);
			repairPatch.rotation.z = -side * 0.09;
		});
		const crookedMirrorArm = addBox(
			'Danfo_Crooked_Mirror_Arm',
			new THREE.Vector3(0.055, 0.045, 0.38),
			new THREE.Vector3(-0.91, 1.88, 1.79),
			metal,
			scene
		);
		crookedMirrorArm.rotation.y = -0.18;
		const crookedMirror = addBox(
			'Danfo_Crooked_Side_Mirror',
			new THREE.Vector3(0.12, 0.19, 0.24),
			new THREE.Vector3(-0.97, 1.92, 1.95),
			black,
			scene
		);
		crookedMirror.rotation.z = -0.12;
		[-0.58, 0.58].forEach((x) =>
		{
			addBox(
				'Danfo_Roof_Rack_Rail',
				new THREE.Vector3(0.06, 0.08, 3.35),
				new THREE.Vector3(x, 1.98, 0),
				metal,
				scene
			);
		});
		[-1.45, -0.72, 0, 0.72, 1.45].forEach((z) =>
			addBox(
				'Danfo_Roof_Rack_Crossbar',
				new THREE.Vector3(1.2, 0.055, 0.06),
				new THREE.Vector3(0, 1.98, z),
				black,
				scene
			)
		);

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
		[-0.62, 0.62].forEach((x) =>
			addBox(
				'Danfo_Red_Taillight',
				new THREE.Vector3(0.18, 0.22, 0.06),
				new THREE.Vector3(x, 1.13, -2.22),
				new THREE.MeshStandardMaterial({
					color: 0x9b251f,
					emissive: 0x4b0907,
					emissiveIntensity: 0.28,
					roughness: 0.55
				}),
				scene
			)
		);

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

		const driverCamera = DanfoBus.addMarker(
			scene,
			'Danfo_Driver_Camera',
			0,
			1.58,
			1.38
		);
		driverCamera.userData.data = 'camera';
		driverCamera.userData.camera_view = 'driver';
		const passengerCamera = DanfoBus.addMarker(
			scene,
			'Danfo_Passenger_Camera',
			0.12,
			1.48,
			-0.42
		);
		passengerCamera.userData.data = 'camera';
		passengerCamera.userData.camera_view = 'passenger';

		step.userData.boardingZone = 'conductor';
		hitch.userData.boardingZone = 'rear-hitch';
		frontBumper.userData.liveryDetail = true;
		grille.userData.liveryDetail = true;

		if (visualScene !== undefined)
		{
			DanfoBus.reskinImportedPaint(visualScene);
		}
		scene.add(visualScene === undefined ? fallbackVisuals : visualScene);
		return { scene, animations: [] };
	}

	private static getWeatheredPaintTexture(): THREE.CanvasTexture
	{
		if (DanfoBus.weatheredPaintTexture !== undefined)
		{
			return DanfoBus.weatheredPaintTexture;
		}

		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 512;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the weathered Danfo paint texture.');
		}
		context.fillStyle = '#d6a900';
		context.fillRect(0, 0, canvas.width, canvas.height);

		let seed = 0x5eed123;
		const random = (): number =>
		{
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 0x100000000;
		};
		for (let index = 0; index < 460; index++)
		{
			const radius = 0.5 + random() * 5;
			context.fillStyle = index % 4 === 0 ?
				'rgba(100, 55, 27, ' + (0.08 + random() * 0.2) + ')' :
				'rgba(255, 222, 91, ' + (0.04 + random() * 0.12) + ')';
			context.beginPath();
			context.ellipse(
				random() * canvas.width,
				random() * canvas.height,
				radius * 1.8,
				radius,
				random() * Math.PI,
				0,
				Math.PI * 2
			);
			context.fill();
		}
		for (let index = 0; index < 34; index++)
		{
			const x = random() * canvas.width;
			const y = random() * canvas.height;
			context.strokeStyle = index % 3 === 0 ? 'rgba(77, 48, 34, 0.65)' : 'rgba(255, 230, 154, 0.58)';
			context.lineWidth = 0.8 + random() * 1.4;
			context.beginPath();
			context.moveTo(x, y);
			context.lineTo(x + (random() - 0.5) * 32, y + (random() - 0.5) * 8);
			context.stroke();
		}

		DanfoBus.weatheredPaintTexture = new THREE.CanvasTexture(canvas);
		DanfoBus.weatheredPaintTexture.encoding = THREE.sRGBEncoding;
		DanfoBus.weatheredPaintTexture.minFilter = THREE.LinearMipmapLinearFilter;
		DanfoBus.weatheredPaintTexture.magFilter = THREE.LinearFilter;
		DanfoBus.weatheredPaintTexture.generateMipmaps = true;
		DanfoBus.weatheredPaintTexture.name = 'Weathered_Danfo_Yellow_Paint';
		return DanfoBus.weatheredPaintTexture;
	}

	private static getWeatheredPaintNormalTexture(): THREE.CanvasTexture
	{
		if (DanfoBus.weatheredPaintNormalTexture === undefined)
		{
			DanfoBus.weatheredPaintNormalTexture = DanfoBus.createPaintDetailTexture(true);
			DanfoBus.weatheredPaintNormalTexture.name = 'Weathered_Danfo_Paint_Normal';
		}
		return DanfoBus.weatheredPaintNormalTexture;
	}

	private static getWeatheredPaintRoughnessTexture(): THREE.CanvasTexture
	{
		if (DanfoBus.weatheredPaintRoughnessTexture === undefined)
		{
			DanfoBus.weatheredPaintRoughnessTexture = DanfoBus.createPaintDetailTexture(false);
			DanfoBus.weatheredPaintRoughnessTexture.name = 'Weathered_Danfo_Paint_Roughness';
		}
		return DanfoBus.weatheredPaintRoughnessTexture;
	}

	private static createPaintDetailTexture(normalMap: boolean): THREE.CanvasTexture
	{
		const size = 256;
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create a Danfo PBR detail texture.');
		}
		const image = context.createImageData(size, size);
		for (let y = 0; y < size; y++)
		{
			for (let x = 0; x < size; x++)
			{
				const value = (x * 73 + y * 151 + ((x * y) % 97)) % 31 - 15;
				const scratch = (x * 17 + y * 11) % 227 === 0;
				const index = (y * size + x) * 4;
				if (normalMap)
				{
					const scratchDepth = scratch ? 10 : 0;
					image.data[index] = 128 + value * 0.22 - scratchDepth;
					image.data[index + 1] = 128 + value * 0.18;
					image.data[index + 2] = 255;
				}
				else
				{
					const roughness = Math.max(0, Math.min(255, 222 + value + (scratch ? 22 : 0)));
					image.data[index] = roughness;
					image.data[index + 1] = roughness;
					image.data[index + 2] = roughness;
				}
				image.data[index + 3] = 255;
			}
		}
		context.putImageData(image, 0, 0);

		const texture = new THREE.CanvasTexture(canvas);
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = true;
		texture.anisotropy = 2;
		return texture;
	}

	private static reskinImportedPaint(scene: THREE.Object3D): void
	{
		const reskinnedMaterials = new Map<
			THREE.Material,
			THREE.MeshStandardMaterial
		>();
		scene.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (!mesh.isMesh || !(mesh.geometry instanceof THREE.BufferGeometry) ||
				mesh.geometry.attributes.uv === undefined)
			{
				return;
			}
			const applyPaintMaterial = (material: THREE.Material): THREE.Material =>
			{
				if (!(material instanceof THREE.MeshStandardMaterial) ||
					!DanfoBus.isYellowPaintMaterial(material))
				{
					return material;
				}
				let reskinned = reskinnedMaterials.get(material);
				if (reskinned === undefined)
				{
					reskinned = material.clone();
					if (reskinned.map === null)
					{
						reskinned.map = DanfoBus.getWeatheredPaintTexture();
						reskinned.color.set(0xffffff);
					}
					if (reskinned.normalMap === null)
					{
						reskinned.normalMap = DanfoBus.getWeatheredPaintNormalTexture();
						reskinned.normalScale.set(0.08, 0.08);
					}
					if (reskinned.roughnessMap === null)
					{
						reskinned.roughnessMap = DanfoBus.getWeatheredPaintRoughnessTexture();
					}
					reskinned.roughness = Math.max(reskinned.roughness, 0.82);
					reskinned.metalness = Math.min(reskinned.metalness, 0.05);
					reskinned.needsUpdate = true;
					reskinnedMaterials.set(material, reskinned);
				}
				return reskinned;
			};
			mesh.material = Array.isArray(mesh.material) ?
				mesh.material.map(applyPaintMaterial) :
				applyPaintMaterial(mesh.material);
		});
	}

	private static isYellowPaintMaterial(material: THREE.MeshStandardMaterial): boolean
	{
		if (/(yellow|danfo.*paint|paint.*danfo|body.*paint|paint.*body)/i.test(material.name))
		{
			return true;
		}
		const color = material.color.getHSL({ h: 0, s: 0, l: 0 });
		return color.h >= 0.09 && color.h <= 0.17 &&
			color.s >= 0.5 && color.l >= 0.2 && color.l <= 0.68;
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

		this.setCameraView(passenger === undefined ? 'driver' : 'passenger');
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
					keys: ['V'],
					desc: 'Toggle interior / chase view'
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
		this.setCameraView('driver');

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
