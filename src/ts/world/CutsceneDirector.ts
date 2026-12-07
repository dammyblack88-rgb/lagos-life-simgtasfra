import * as THREE from 'three';
import { Character } from '../characters/Character';
import { IUpdatable } from '../interfaces/IUpdatable';
import { World } from './World';

export interface CutsceneDialogue
{
	speaker: string;
	language: string;
	line: string;
	subtitle_en: string;
}

export interface CutsceneSequence
{
	id: string;
	title: string;
	duration_seconds: number;
	dialogue: CutsceneDialogue[];
}

interface CameraShot
{
	side: number;
	back: number;
	height: number;
}

const cameraShots: CameraShot[] = [
	{ side: 8, back: -12, height: 5.5 },
	{ side: 2.5, back: -6.5, height: 2.6 },
	{ side: -7, back: -9, height: 4.2 },
	{ side: 0, back: -14, height: 7 }
];

export class CutsceneDirector implements IUpdatable
{
	public updateOrder: number = 8;

	private world: World;
	private overlay: HTMLDivElement;
	private topBar: HTMLDivElement;
	private bottomBar: HTMLDivElement;
	private title: HTMLDivElement;
	private subtitle: HTMLDivElement;
	private activeSequence?: CutsceneSequence;
	private player?: Character;
	private onComplete?: () => void;
	private elapsed: number = 0;
	private releaseElapsed: number = 0;
	private releasing: boolean = false;
	private previousTimeScale: number = 1;
	private previousCameraPosition: THREE.Vector3 = new THREE.Vector3();
	private previousCameraTarget: THREE.Vector3 = new THREE.Vector3();
	private releaseStartPosition: THREE.Vector3 = new THREE.Vector3();
	private releaseStartTarget: THREE.Vector3 = new THREE.Vector3();
	private previousCameraRadius: number = 1;
	private previousCameraTheta: number = 0;
	private previousCameraPhi: number = 0;
	private previousFollowMode: boolean = false;
	private displayedLine: number = -1;
	private setPiece?: THREE.Group;
	private setPieceStart: THREE.Vector3 = new THREE.Vector3();
	private setPieceDirection: THREE.Vector3 = new THREE.Vector3();
	private setPieceMoves: boolean = false;
	private focusTarget?: THREE.Object3D;

	constructor(world: World)
	{
		this.world = world;
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:17000;display:none;flex-direction:column;' +
			'justify-content:space-between;pointer-events:none;color:#f5f0e8;' +
			'font:13px/1.45 Arial,sans-serif';

		this.topBar = document.createElement('div');
		this.topBar.style.cssText =
			'height:0;min-height:0;overflow:hidden;padding:0 24px;box-sizing:border-box;' +
			'background:#050607;display:flex;align-items:flex-end;color:#e8cf8c;' +
			'font-size:10px;font-weight:700;letter-spacing:1.6px;transition:height .65s ease';
		this.title = document.createElement('div');
		this.title.style.cssText = 'padding-bottom:10px';
		this.topBar.appendChild(this.title);

		this.bottomBar = document.createElement('div');
		this.bottomBar.style.cssText =
			'height:0;min-height:0;overflow:hidden;padding:0 18px;box-sizing:border-box;' +
			'background:#050607;display:flex;align-items:flex-start;justify-content:center;' +
			'transition:height .65s ease';
		this.subtitle = document.createElement('div');
		this.subtitle.style.cssText =
			'width:min(760px,100%);padding-top:12px;text-align:center;text-shadow:0 2px 6px #000';
		this.bottomBar.appendChild(this.subtitle);
		this.overlay.appendChild(this.topBar);
		this.overlay.appendChild(this.bottomBar);
		document.body.appendChild(this.overlay);
		document.addEventListener('keydown', (event) => this.onKeyDown(event), true);
		this.world.registerUpdatable(this);
	}

	public isActive(): boolean
	{
		return this.activeSequence !== undefined;
	}

	public play(
		player: Character,
		sequence: CutsceneSequence,
		onComplete: () => void
	): void
	{
		this.playSequence(player, sequence, onComplete);
	}

	public playInteraction(
		player: Character,
		focusTarget: THREE.Object3D,
		sequence: CutsceneSequence,
		onComplete: () => void
	): void
	{
		this.playSequence(player, sequence, onComplete, focusTarget);
	}

	private playSequence(
		player: Character,
		sequence: CutsceneSequence,
		onComplete: () => void,
		focusTarget?: THREE.Object3D
	): void
	{
		if (this.isActive())
		{
			throw new Error('A Lagos opening cutscene is already playing.');
		}
		if (sequence.dialogue.length === 0 || sequence.duration_seconds <= 0)
		{
			throw new Error('Cutscenes require dialogue and a positive duration.');
		}

		this.player = player;
		this.activeSequence = sequence;
		this.onComplete = onComplete;
		this.elapsed = 0;
		this.releaseElapsed = 0;
		this.releasing = false;
		this.displayedLine = -1;
		this.previousTimeScale = this.world.timeScaleTarget;
		this.focusTarget = focusTarget;
		this.previousCameraPosition.copy(this.world.camera.position);
		this.previousCameraTarget.copy(this.world.cameraOperator.target);
		this.previousCameraRadius = this.world.cameraOperator.targetRadius;
		this.previousCameraTheta = this.world.cameraOperator.theta;
		this.previousCameraPhi = this.world.cameraOperator.phi;
		this.previousFollowMode = this.world.cameraOperator.followMode;

		if (focusTarget === undefined)
		{
			this.createOpeningSet(sequence.id, player);
		}
		else
		{
			this.disposeOpeningSet();
		}
		this.player.triggerAction('up', false);
		this.player.triggerAction('run', false);
		this.player.triggerAction('jump', false);
		this.world.setTimeScale(0);
		this.world.lagosGameplayManager.setCutsceneMode(true);
		this.title.textContent = sequence.title.toUpperCase() + '  ·  ' + sequence.id.replace(/_/g, ' ');
		this.overlay.style.display = 'flex';
		this.topBar.style.height = '10vh';
		this.bottomBar.style.height = '17vh';
		this.updateSubtitle(0);
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		const sequence = this.activeSequence;
		if (sequence === undefined)
		{
			return;
		}
		if (this.releasing)
		{
			this.updateRelease(unscaledTimeStep);
			return;
		}

		this.elapsed += unscaledTimeStep;
		this.updateOpeningSet();
		const dialogue = sequence.dialogue;
		const lineDuration = sequence.duration_seconds / dialogue.length;
		const lineIndex = Math.min(dialogue.length - 1, Math.floor(this.elapsed / lineDuration));
		if (lineIndex !== this.displayedLine)
		{
			this.updateSubtitle(lineIndex);
		}
		if (this.focusTarget === undefined)
		{
			this.updateCamera(lineIndex, unscaledTimeStep);
		}
		else
		{
			this.updateFocusCamera(unscaledTimeStep);
		}
		if (this.elapsed >= sequence.duration_seconds)
		{
			this.beginRelease();
		}
	}

	private updateSubtitle(lineIndex: number): void
	{
		const sequence = this.activeSequence;
		if (sequence === undefined)
		{
			return;
		}
		this.displayedLine = lineIndex;
		const line = sequence.dialogue[lineIndex];
		this.subtitle.textContent = line.speaker + '  ·  ' + line.line +
			(line.subtitle_en.length > 0 && line.subtitle_en !== line.line ?
				'  /  ' + line.subtitle_en : '');
	}

	private updateCamera(lineIndex: number, unscaledTimeStep: number): void
	{
		if (this.player === undefined)
		{
			return;
		}
		const position = this.player.getWorldPosition(new THREE.Vector3());
		const forward = this.player.getWorldDirection(new THREE.Vector3()).setY(0);
		if (forward.lengthSq() === 0)
		{
			forward.set(0, 0, 1);
		}
		forward.normalize();
		const right = new THREE.Vector3(forward.z, 0, -forward.x);
		const shot = cameraShots[lineIndex % cameraShots.length];
		const desiredPosition = position.clone()
			.addScaledVector(right, shot.side)
			.addScaledVector(forward, shot.back)
			.add(new THREE.Vector3(0, shot.height, 0));
		const target = position.clone().add(new THREE.Vector3(0, 1.35, 0));
		const blend = 1 - Math.exp(-Math.max(0, unscaledTimeStep) * 2.8);
		this.world.camera.position.lerp(desiredPosition, blend);
		this.world.camera.lookAt(target);
		this.world.camera.updateMatrix();
	}

	private updateFocusCamera(unscaledTimeStep: number): void
	{
		if (this.focusTarget === undefined)
		{
			return;
		}
		const target = this.focusTarget.getWorldPosition(new THREE.Vector3());
		target.y += 0.85;
		const desiredPosition = target.clone().add(new THREE.Vector3(2.7, 1.8, 3.4));
		const blend = 1 - Math.exp(-Math.max(0, unscaledTimeStep) * 2.8);
		this.world.camera.position.lerp(desiredPosition, blend);
		this.world.camera.lookAt(target);
		this.world.camera.updateMatrix();
	}

	private createOpeningSet(openingId: string, player: Character): void
	{
		this.disposeOpeningSet();
		const playerPosition = player.getWorldPosition(new THREE.Vector3());
		const groundY = this.world.getGroundY(
			playerPosition.x,
			playerPosition.z,
			playerPosition.y + 3,
			8
		);
		if (groundY !== undefined)
		{
			playerPosition.y = groundY;
		}
		const forward = player.getWorldDirection(new THREE.Vector3()).setY(0);
		if (forward.lengthSq() === 0)
		{
			forward.set(0, 0, 1);
		}
		forward.normalize();
		const right = new THREE.Vector3(forward.z, 0, -forward.x);
		const group = new THREE.Group();
		if (openingId === 'abuja_night_bus_ambush')
		{
			this.addCoach(group);
			this.setPieceMoves = true;
		}
		else if (openingId === 'ikeja_airport_vip_arrival')
		{
			this.addSedan(group);
			this.setPieceMoves = true;
		}
		else if (openingId === 'ancestral_estate_deed')
		{
			this.addDeedTable(group);
			this.setPieceMoves = false;
		}
		else
		{
			return;
		}
		group.position.copy(playerPosition)
			.addScaledVector(right, 4)
			.addScaledVector(forward, 10);
		group.rotation.y = Math.atan2(forward.x, forward.z);
		this.setPieceStart.copy(group.position);
		this.setPieceDirection.copy(forward);
		this.setPiece = group;
		this.world.graphicsWorld.add(group);
	}

	private addCoach(group: THREE.Group): void
	{
		this.addPropBox(group, new THREE.Vector3(1.45, 1.15, 3.2),
			new THREE.Vector3(0, 1.1, 0), 0xd8d7ce);
		this.addPropBox(group, new THREE.Vector3(1.35, 0.62, 2.45),
			new THREE.Vector3(0, 1.95, 0), 0x20343b);
		this.addPropBox(group, new THREE.Vector3(0.7, 0.38, 0.25),
			new THREE.Vector3(0, 0.52, 1.6), 0xf1cb47);
		for (let side = -1; side <= 1; side += 2)
		{
			for (let axle = -1; axle <= 1; axle += 2)
			{
				const wheel = new THREE.Mesh(
					new THREE.CylinderGeometry(0.31, 0.31, 0.18, 10),
					new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.9 })
				);
				wheel.rotation.z = Math.PI / 2;
				wheel.position.set(side * 0.72, 0.36, axle * 1.1);
				wheel.castShadow = false;
				group.add(wheel);
			}
		}
	}

	private addSedan(group: THREE.Group): void
	{
		this.addPropBox(group, new THREE.Vector3(1.42, 0.64, 2.8),
			new THREE.Vector3(0, 0.82, 0), 0x17242a);
		this.addPropBox(group, new THREE.Vector3(1.2, 0.62, 1.48),
			new THREE.Vector3(0, 1.36, 0), 0x29414a);
		for (let side = -1; side <= 1; side += 2)
		{
			for (let axle = -1; axle <= 1; axle += 2)
			{
				const wheel = new THREE.Mesh(
					new THREE.CylinderGeometry(0.28, 0.28, 0.16, 10),
					new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.9 })
				);
				wheel.rotation.z = Math.PI / 2;
				wheel.position.set(side * 0.68, 0.32, axle * 0.94);
				wheel.castShadow = false;
				group.add(wheel);
			}
		}
	}

	private addDeedTable(group: THREE.Group): void
	{
		this.addPropBox(group, new THREE.Vector3(1.7, 0.12, 0.9),
			new THREE.Vector3(0, 0.92, 0), 0x68472d);
		this.addPropBox(group, new THREE.Vector3(0.62, 0.08, 0.42),
			new THREE.Vector3(0, 1.03, 0), 0xe7d8b8);
		this.addPropBox(group, new THREE.Vector3(0.08, 0.48, 0.08),
			new THREE.Vector3(-0.68, 0.42, -0.3), 0x513a2b);
		this.addPropBox(group, new THREE.Vector3(0.08, 0.48, 0.08),
			new THREE.Vector3(0.68, 0.42, -0.3), 0x513a2b);
		this.addPropBox(group, new THREE.Vector3(0.08, 0.48, 0.08),
			new THREE.Vector3(-0.68, 0.42, 0.3), 0x513a2b);
		this.addPropBox(group, new THREE.Vector3(0.08, 0.48, 0.08),
			new THREE.Vector3(0.68, 0.42, 0.3), 0x513a2b);
	}

	private addPropBox(
		group: THREE.Group,
		size: THREE.Vector3,
		position: THREE.Vector3,
		color: number
	): void
	{
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(size.x, size.y, size.z),
			new THREE.MeshStandardMaterial({ color, roughness: 0.78 })
		);
		mesh.position.copy(position);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		group.add(mesh);
	}

	private updateOpeningSet(): void
	{
		if (!this.setPieceMoves || this.setPiece === undefined)
		{
			return;
		}
		const arrival = Math.min(this.elapsed, 4) * 0.72;
		this.setPiece.position.copy(this.setPieceStart)
			.addScaledVector(this.setPieceDirection, -arrival);
	}

	private disposeOpeningSet(): void
	{
		if (this.setPiece === undefined)
		{
			return;
		}
		this.world.graphicsWorld.remove(this.setPiece);
		this.setPiece.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh)
			{
				mesh.geometry.dispose();
				const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
				materials.forEach((material) => material.dispose());
			}
		});
		this.setPiece = undefined;
		this.setPieceMoves = false;
	}

	private beginRelease(): void
	{
		if (!this.isActive() || this.releasing)
		{
			return;
		}
		this.releasing = true;
		this.releaseElapsed = 0;
		this.releaseStartPosition.copy(this.world.camera.position);
		this.releaseStartTarget.copy(this.world.cameraOperator.target);
	}

	private updateRelease(unscaledTimeStep: number): void
	{
		this.releaseElapsed += unscaledTimeStep;
		const progress = Math.min(1, this.releaseElapsed / 0.8);
		const eased = progress * progress * (3 - 2 * progress);
		this.world.camera.position.lerpVectors(
			this.releaseStartPosition,
			this.previousCameraPosition,
			eased
		);
		this.world.cameraOperator.target.lerpVectors(
			this.releaseStartTarget,
			this.previousCameraTarget,
			eased
		);
		this.world.camera.lookAt(this.world.cameraOperator.target);
		this.world.camera.updateMatrix();
		this.topBar.style.height = (10 * (1 - eased)) + 'vh';
		this.bottomBar.style.height = (17 * (1 - eased)) + 'vh';
		if (progress >= 1)
		{
			this.finish();
		}
	}

	private finish(): void
	{
		const onComplete = this.onComplete;
		this.activeSequence = undefined;
		this.onComplete = undefined;
		this.player = undefined;
		this.focusTarget = undefined;
		this.overlay.style.display = 'none';
		this.topBar.style.height = '0';
		this.bottomBar.style.height = '0';
		this.disposeOpeningSet();
		this.world.camera.position.copy(this.previousCameraPosition);
		this.world.cameraOperator.target.copy(this.previousCameraTarget);
		this.world.cameraOperator.targetRadius = this.previousCameraRadius;
		this.world.cameraOperator.radius = this.previousCameraRadius;
		this.world.cameraOperator.theta = this.previousCameraTheta;
		this.world.cameraOperator.phi = this.previousCameraPhi;
		this.world.cameraOperator.followMode = this.previousFollowMode;
		this.world.camera.lookAt(this.world.cameraOperator.target);
		this.world.camera.updateMatrix();
		this.world.lagosGameplayManager.setCutsceneMode(false);
		this.world.setTimeScale(this.previousTimeScale);
		if (onComplete !== undefined)
		{
			onComplete();
		}
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (!this.isActive())
		{
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.code === 'Escape' || event.code === 'Space')
		{
			this.beginRelease();
		}
	}
}
