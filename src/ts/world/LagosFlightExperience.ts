import * as THREE from 'three';
import { GlobalFlight } from '../lagos/GlobalLifeSystem';

export type FlightCabinClass = 'Economy' | 'Business' | 'First Class';
export type FlightSeatType = 'Window' | 'Middle' | 'Aisle';

export interface FlightSeatSelection
{
	cabinClass: FlightCabinClass;
	seatType: FlightSeatType;
	seatCode: string;
	fareNgn: number;
}

export class LagosFlightExperience
{
	public readonly scene: THREE.Scene;
	public readonly camera: THREE.PerspectiveCamera;
	private overlay: HTMLDivElement;
	private heading: HTMLDivElement;
	private detail: HTMLDivElement;
	private progressFill: HTMLDivElement;
	private selectedSeatLabel: HTMLDivElement;
	private globeMarker: THREE.Object3D;
	private movingClouds: THREE.Object3D[] = [];
	private flight: GlobalFlight;
	private selection: FlightSeatSelection;
	private active: boolean = false;
	private previewOnly: boolean = true;
	private elapsed: number = 0;
	private durationSeconds: number = 12;
	private previousTimeScale: number = 1;
	private onFinish: (flight: GlobalFlight, previewOnly: boolean) => void = () => undefined;
	private notify: (message: string) => void;

	constructor(
		notify: (message: string) => void,
		onFinish: (flight: GlobalFlight, previewOnly: boolean) => void
	)
	{
		this.notify = notify;
		this.onFinish = onFinish;
		this.scene = new THREE.Scene();
		this.scene.background = new THREE.Color(0x9bbdca);
		this.camera = new THREE.PerspectiveCamera(54, 1, 0.1, 100);
		this.camera.position.set(0, 1.65, 5.4);
		this.camera.lookAt(0, 1.45, -1.5);
		this.createCabin();
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:15500;display:none;pointer-events:auto;' +
			'color:#f5f0e8;font:13px/1.45 Arial,sans-serif';
		const panel = document.createElement('div');
		panel.style.cssText =
			'position:absolute;left:clamp(12px,4vw,48px);top:clamp(18px,7vh,60px);' +
			'width:min(310px,calc(100vw - 24px));padding:16px;box-sizing:border-box;' +
			'border:1px solid rgba(238,207,129,.45);border-radius:16px;' +
			'background:rgba(9,17,21,.78);backdrop-filter:blur(9px);box-shadow:0 12px 40px rgba(0,0,0,.32)';
		this.heading = document.createElement('div');
		this.heading.style.cssText = 'color:#f1d78f;font-size:10px;font-weight:700;letter-spacing:1.6px';
		this.detail = document.createElement('div');
		this.detail.style.cssText = 'margin-top:8px;font-size:18px;font-weight:700';
		this.selectedSeatLabel = document.createElement('div');
		this.selectedSeatLabel.style.cssText = 'margin-top:5px;color:#cad3d0;font-size:11px';
		const track = document.createElement('div');
		track.style.cssText = 'height:4px;margin-top:16px;overflow:hidden;border-radius:4px;background:rgba(255,255,255,.2)';
		this.progressFill = document.createElement('div');
		this.progressFill.style.cssText = 'width:0;height:100%;background:#e8c86d;transition:width .12s linear';
		track.appendChild(this.progressFill);
		panel.appendChild(this.heading);
		panel.appendChild(this.detail);
		panel.appendChild(this.selectedSeatLabel);
		panel.appendChild(track);
		const note = document.createElement('div');
		note.textContent = 'LOS · MURTALA MUHAMMED  /  CABIN VIEW';
		note.style.cssText =
			'position:absolute;left:50%;bottom:22px;transform:translateX(-50%);' +
			'padding:8px 13px;border:1px solid rgba(255,255,255,.18);border-radius:20px;' +
			'background:rgba(9,17,21,.62);font-size:9px;letter-spacing:1.2px;white-space:nowrap';
		const skip = document.createElement('button');
		skip.type = 'button';
		skip.textContent = 'ARRIVE  /  SKIP';
		skip.style.cssText =
			'position:absolute;right:18px;bottom:18px;pointer-events:auto;padding:10px 13px;' +
			'color:#f5f0e8;background:rgba(9,17,21,.76);border:1px solid rgba(238,207,129,.45);' +
			'border-radius:9px;cursor:pointer;font:700 10px Arial,sans-serif;letter-spacing:.7px';
		skip.addEventListener('click', () => this.finish());
		this.overlay.appendChild(panel);
		this.overlay.appendChild(note);
		this.overlay.appendChild(skip);
		document.body.appendChild(this.overlay);
		window.addEventListener('resize', () => this.resize(), false);
		this.resize();
	}

	public start(
		flight: GlobalFlight,
		selection: FlightSeatSelection,
		previewOnly: boolean,
		previousTimeScale: number
	): void
	{
		this.flight = flight;
		this.selection = selection;
		this.previewOnly = previewOnly;
		this.previousTimeScale = previousTimeScale > 0 ? previousTimeScale : 1;
		this.elapsed = 0;
		this.active = true;
		this.buildRouteGlobe(flight);
		this.heading.textContent = previewOnly ? 'CABIN PREVIEW  /  MAP PACK PENDING' : 'IN FLIGHT  /  LOS';
		this.detail.textContent = 'LOS  →  ' + flight.destination.toUpperCase();
		this.selectedSeatLabel.textContent =
			selection.cabinClass + ' · seat ' + selection.seatCode +
			' · ' + selection.seatType.toLowerCase();
		this.progressFill.style.width = '0%';
		this.overlay.style.display = 'block';
	}

	public isActive(): boolean
	{
		return this.active;
	}

	public update(elapsedSeconds: number): void
	{
		if (!this.active)
		{
			return;
		}
		this.elapsed += Math.max(0, elapsedSeconds);
		const progress = Math.min(1, this.elapsed / this.durationSeconds);
		this.progressFill.style.width = (progress * 100) + '%';
		this.movingClouds.forEach((cloud, index) =>
		{
			cloud.position.x = ((this.elapsed * (0.18 + index * 0.02) + index * 2.4) % 8) - 4;
		});
		if (this.globeMarker !== undefined)
		{
			const angle = Math.PI * progress;
			this.globeMarker.position.set(
				0.53 * Math.cos(angle),
				0.18 + 0.22 * Math.sin(angle),
				0.53 * Math.sin(angle)
			);
		}
		if (progress >= 1)
		{
			this.finish();
		}
	}

	public render(renderer: THREE.WebGLRenderer): void
	{
		if (!this.active)
		{
			return;
		}
		renderer.render(this.scene, this.camera);
	}

	private finish(): void
	{
		if (!this.active)
		{
			return;
		}
		this.active = false;
		this.overlay.style.display = 'none';
		if (this.previewOnly)
		{
			this.notify(
				this.flight.destination + ' route preview complete. Its offline map pack is not installed; no fare was charged.'
			);
		}
		this.onFinish(this.flight, this.previewOnly);
	}

	private createCabin(): void
	{
		const ambient = new THREE.HemisphereLight(0xd7e9ef, 0x443b32, 1.2);
		this.scene.add(ambient);
		const ceilingLight = new THREE.PointLight(0xffe6b2, 0.7, 18);
		ceilingLight.position.set(0, 2.7, 0);
		this.scene.add(ceilingLight);
		const cabin = new THREE.Group();
		this.scene.add(cabin);
		const wallMaterial = new THREE.MeshStandardMaterial({ color: 0xe0ded4, roughness: 0.82 });
		const trimMaterial = new THREE.MeshStandardMaterial({ color: 0x565e60, roughness: 0.5 });
		const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x4c5050, roughness: 0.94 });
		this.addBox(cabin, new THREE.Vector3(8, 0.12, 12), new THREE.Vector3(0, 0, -1), floorMaterial);
		this.addBox(cabin, new THREE.Vector3(8, 0.12, 12), new THREE.Vector3(0, 3.2, -1), wallMaterial);
		this.addBox(cabin, new THREE.Vector3(0.12, 3.2, 12), new THREE.Vector3(-4, 1.6, -1), wallMaterial);
		this.addBox(cabin, new THREE.Vector3(0.12, 3.2, 12), new THREE.Vector3(4, 1.6, -1), wallMaterial);
		this.addBox(cabin, new THREE.Vector3(8, 3.2, 0.12), new THREE.Vector3(0, 1.6, -7), wallMaterial);
		this.addBox(cabin, new THREE.Vector3(0.12, 2.3, 0.12), new THREE.Vector3(0, 2.95, -2), trimMaterial);
		const windowMaterial = new THREE.MeshBasicMaterial({ color: 0x8dbdd1 });
		[-1, 1].forEach((side) =>
		{
			[-3.4, -0.5, 2.4].forEach((z) =>
			{
				const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.72), windowMaterial);
				windowMesh.position.set(side * 3.91, 2.05, z);
				windowMesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
				cabin.add(windowMesh);
				const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 1.62), trimMaterial);
				frame.position.set(side * 3.86, 2.05, z);
				cabin.add(frame);
				const clouds = new THREE.Group();
				clouds.position.set(side * 3.75, 2.05, z);
				[-0.35, 0, 0.32].forEach((offset, index) =>
				{
					const puff = new THREE.Mesh(
						new THREE.SphereGeometry(0.19 + index * 0.04, 7, 5),
						new THREE.MeshBasicMaterial({ color: 0xf2f5ef, transparent: true, opacity: 0.72 })
					);
					puff.position.set(offset, index % 2 === 0 ? 0.08 : -0.06, 0);
					clouds.add(puff);
				});
				cabin.add(clouds);
				this.movingClouds.push(clouds);
			});
		});
		for (let row = 0; row < 3; row++)
		{
			const z = 1.1 - row * 2.1;
			[-1.45, 1.45].forEach((x) =>
			{
				const seat = new THREE.Group();
				seat.position.set(x, 0, z);
				const seatMaterial = new THREE.MeshStandardMaterial({
					color: row === 0 && Math.abs(x) > 1 ? 0x9b7138 : 0x314d59,
					roughness: 0.78
				});
				this.addBox(seat, new THREE.Vector3(1.0, 0.28, 0.88), new THREE.Vector3(0, 0.58, 0), seatMaterial);
				this.addBox(seat, new THREE.Vector3(1.0, 1.1, 0.18), new THREE.Vector3(0, 1.14, -0.38), seatMaterial);
				this.addBox(seat, new THREE.Vector3(0.1, 0.38, 0.55), new THREE.Vector3(-0.54, 0.82, -0.04), trimMaterial);
				this.addBox(seat, new THREE.Vector3(0.1, 0.38, 0.55), new THREE.Vector3(0.54, 0.82, -0.04), trimMaterial);
				cabin.add(seat);
			});
		}
		const globe = new THREE.Group();
		globe.position.set(2.35, 1.6, -1.5);
		const sphere = new THREE.Mesh(
			new THREE.SphereGeometry(0.55, 18, 12),
			new THREE.MeshStandardMaterial({ color: 0x32718a, roughness: 0.6, metalness: 0.08 })
		);
		globe.add(sphere);
		const routePoints = [
			new THREE.Vector3(-0.38, 0.04, 0.25),
			new THREE.Vector3(-0.08, 0.34, 0.36),
			new THREE.Vector3(0.2, 0.22, 0.43),
			new THREE.Vector3(0.42, 0.05, 0.22)
		];
		const route = new THREE.Mesh(
			new THREE.TubeGeometry(new THREE.CatmullRomCurve3(routePoints), 18, 0.018, 5, false),
			new THREE.MeshBasicMaterial({ color: 0xf2d276 })
		);
		globe.add(route);
		const marker = new THREE.Mesh(
			new THREE.SphereGeometry(0.055, 8, 6),
			new THREE.MeshBasicMaterial({ color: 0xfff0a3 })
		);
		globe.add(marker);
		this.globeMarker = marker;
		this.scene.add(globe);
		const monitor = new THREE.Mesh(
			new THREE.BoxGeometry(1.35, 1.05, 0.12),
			new THREE.MeshStandardMaterial({ color: 0x1b2529, roughness: 0.36 })
		);
		monitor.position.set(2.35, 1.6, -1.58);
		this.scene.add(monitor);
		this.camera.lookAt(0, 1.55, -1.3);
	}

	private buildRouteGlobe(flight: GlobalFlight): void
	{
		const offset = flight.destination.length % 4;
		if (this.globeMarker !== undefined)
		{
			this.globeMarker.position.set(-0.53, 0.18 + offset * 0.025, 0.15);
		}
	}

	private addBox(
		parent: THREE.Object3D,
		size: THREE.Vector3,
		position: THREE.Vector3,
		material: THREE.Material
	): void
	{
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
		mesh.position.copy(position);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		parent.add(mesh);
	}

	private resize(): void
	{
		this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
		this.camera.updateProjectionMatrix();
	}
}
