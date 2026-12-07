import * as THREE from 'three';
import { Character } from '../characters/Character';
import { ICharacterAI } from '../interfaces/ICharacterAI';
import { World } from './World';

interface PossessableBody
{
	character: Character;
	archetype: string;
	behaviour: ICharacterAI;
}

export class PossessableController
{
	public primaryCharacter: Character;

	private world: World;
	private bodies: PossessableBody[] = [];
	private notify: (message: string) => void;
	private onPossess: (character: Character) => void;

	constructor(
		world: World,
		notify: (message: string) => void,
		onPossess?: (character: Character) => void
	)
	{
		this.world = world;
		this.notify = notify;
		this.onPossess = onPossess;
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
	}

	public register(character: Character, archetype: string, primary: boolean = false): void
	{
		character.userData.archetype = archetype;
		character.userData.possessable = !primary;

		if (!this.bodies.some((body) => body.character === character))
		{
			this.bodies.push({
				character,
				archetype,
				behaviour: undefined
			});
		}

		if (primary)
		{
			this.primaryCharacter = character;
		}
	}

	public reset(): void
	{
		this.bodies.forEach((body) =>
		{
			body.character.resetControls();
			if (body.character.controlledObject !== undefined)
			{
				body.character.controlledObject.resetControls();
			}
		});
		this.bodies = [];
		this.primaryCharacter = undefined;
	}

	public unregister(character: Character): void
	{
		if (this.world.inputManager.inputReceiver === character &&
			this.primaryCharacter !== undefined && character !== this.primaryCharacter)
		{
			this.resumeBehaviour(character);
			this.world.inputManager.setInputReceiver(this.primaryCharacter);
		}
		this.bodies = this.bodies.filter((body) => body.character !== character);
	}

	public getInteractionPrompt(active: Character): string
	{
		const activeBody = this.bodies.filter((body) => body.character === active)[0];
		if (activeBody === undefined || this.primaryCharacter === undefined)
		{
			return '';
		}
		if (active === this.primaryCharacter)
		{
			if (this.findTarget(active, 3.2) !== undefined)
			{
				return '[E/B] Body swap';
			}
			return this.findTarget(active) === undefined ? '' : '[E] Body swap';
		}
		return '[E] Return to Dare';
	}

	public getTarget(active: Character, maxDistance: number = 16): Character | undefined
	{
		return this.findTarget(active, maxDistance);
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if ((event.code !== 'KeyE' && event.code !== 'KeyB') ||
			event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}

		const active = this.world.inputManager.inputReceiver;
		if (!(active instanceof Character))
		{
			return;
		}

		const activeBody = this.bodies.filter((body) => body.character === active)[0];
		if (activeBody === undefined || this.primaryCharacter === undefined)
		{
			return;
		}
		if (event.code === 'KeyB' && active !== this.primaryCharacter)
		{
			return;
		}

		const target = active === this.primaryCharacter ?
			this.findTarget(active, event.code === 'KeyB' ? 3.2 : 16) :
				this.primaryCharacter;

		if (target === undefined)
		{
			return;
		}

		event.preventDefault();
		event.stopImmediatePropagation();
		this.switchTo(active, target);
	}

	private findTarget(active: Character, maxDistance: number = 16): Character | undefined
	{
		const direction = this.world.camera.getWorldDirection(new THREE.Vector3()).normalize();
		const cameraPosition = this.world.camera.getWorldPosition(new THREE.Vector3());
		let bestTarget: Character;
		let bestScore = Number.MAX_VALUE;

		this.bodies.forEach((body) =>
		{
			const target = body.character;
			if (target === active || this.world.characters.indexOf(target) === -1 ||
				target.userData.possessable !== true)
			{
				return;
			}

			const targetPosition = target.getWorldPosition(new THREE.Vector3());
			targetPosition.y += 0.8;
			const offset = targetPosition.sub(cameraPosition);
			const distance = offset.length();
			if (distance > maxDistance || distance === 0)
			{
				return;
			}

			const alignment = direction.dot(offset.normalize());
			if (alignment < 0.78)
			{
				return;
			}

			const score = distance + (1 - alignment) * 8;
			if (score < bestScore)
			{
				bestScore = score;
				bestTarget = target;
			}
		});

		return bestTarget;
	}

	private switchTo(previous: Character, target: Character): void
	{
		this.showSwapFlash();
		this.resumeBehaviour(previous);
		this.suspendBehaviour(target);
		previous.resetControls();
		if (previous.controlledObject !== undefined)
		{
			previous.controlledObject.resetControls();
		}

		if (this.onPossess !== undefined)
		{
			this.onPossess(target);
		}
		this.world.inputManager.setInputReceiver(target);
		this.notify('Body-swap: ' + (target.userData.archetype || 'resident') + '. Press E to return to Dare.');
	}

	private showSwapFlash(): void
	{
		const flash = document.createElement('div');
		flash.style.cssText =
			'position:fixed;inset:0;z-index:18000;pointer-events:none;opacity:0;' +
			'background:radial-gradient(ellipse at center,rgba(236,205,126,.36),rgba(8,15,17,.14) 58%,transparent 100%);' +
			'transition:opacity 180ms ease-out';
		document.body.appendChild(flash);
		window.requestAnimationFrame(() =>
		{
			flash.style.opacity = '1';
			window.setTimeout(() => flash.style.opacity = '0', 55);
			window.setTimeout(() => flash.remove(), 240);
		});
	}

	private suspendBehaviour(character: Character): void
	{
		const body = this.bodies.filter((entry) => entry.character === character)[0];
		if (body !== undefined && character.behaviour !== undefined)
		{
			body.behaviour = character.behaviour;
			character.behaviour = undefined;
		}
	}

	private resumeBehaviour(character: Character): void
	{
		const body = this.bodies.filter((entry) => entry.character === character)[0];
		if (body !== undefined && body.behaviour !== undefined)
		{
			character.setBehaviour(body.behaviour);
			body.behaviour = undefined;
		}
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA');
	}
}
