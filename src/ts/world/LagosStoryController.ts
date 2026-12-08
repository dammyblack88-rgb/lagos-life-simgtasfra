import * as THREE from 'three';
import { Character } from '../characters/Character';
import { IUpdatable } from '../interfaces/IUpdatable';
import { CutsceneDirector, CutsceneSequence } from './CutsceneDirector';
import { World } from './World';
import { resolveStoryResumePosition } from './StorySaveMigration';

type StoryTrigger =
	'danfo_fare_paid' |
	'rear_bumper_hitch' |
	'body_swap' |
	'barber_fade' |
	'breakdown_helped' |
	'street_conflict' |
	'site_cleared' |
	'construction_stage' |
	'corporate_shift' |
	'nightclub_visit' |
	'travel_board_opened' |
	'opening_complete' |
	'bag_recovered' |
	'food_purchased' |
	'vip_pickup' |
	'estate_deed_reviewed' |
	'income_earned' |
	'flight_booked' |
	'election_campaign' |
	'evidence_planted' |
	'evidence_tip_off';

const lifePathIds = [
	'street_hustler',
	'working_class',
	'rich_parents',
	'ancestral_inheritance'
];

interface StoryDialogue
{
	speaker: string;
	language: string;
	line: string;
	subtitle_en: string;
}

interface StoryObjective
{
	id: string;
	text: string;
	trigger: StoryTrigger;
	fare_amount?: number;
	duration_seconds?: number;
	min_wanted?: number;
	max_wanted?: number;
	life_paths?: string[];
}

interface StoryMission
{
	mission_id: string;
	title: string;
	wanted_level_max: number;
	objectives: StoryObjective[];
	dialogue: StoryDialogue[];
}

interface StoryChapter
{
	chapter_number: number;
	title: string;
	missions: StoryMission[];
	unlocks: string[];
	unlock_fast_car: boolean;
}

interface StoryOpening extends CutsceneSequence
{
	life_path_id: string;
}

interface StoryConfig
{
	chapters: StoryChapter[];
	openings: StoryOpening[];
}

interface SavedStoryProgress
{
	version: 1 | 2;
	lifePathId: string;
	territory: string;
	missionId: string;
	objectiveIndex: number;
	openingComplete: boolean;
}

interface PendingStoryEvent
{
	trigger: StoryTrigger;
	value?: number;
}

interface StoryMissionEntry
{
	chapter: StoryChapter;
	mission: StoryMission;
}

export interface LagosJournalState
{
	territory: string;
	origin: string;
	chapter: string;
	mission: string;
	objective: string;
	openingBrief: string;
	sideMissions: string[];
}

const storyStorageKey = 'lagos-open-world-story-v1';

export class LagosStoryController implements IUpdatable
{
	public updateOrder: number = 9;
	public wantedLevelCap: number = 3;

	private world: World;
	private chapters: StoryChapter[] = [];
	private openings: StoryOpening[] = [];
	private chapter: StoryChapter;
	private mission: StoryMission;
	private missionSequence: StoryMissionEntry[] = [];
	private missionSequenceIndex: number = 0;
	private player: Character;
	private objectiveIndex: number = 0;
	private dialogueIndex: number = 0;
	private pendingBodySwapSeconds: number = 0;
	private lastDisplayedSeconds: number = -1;
	private pendingEvents: PendingStoryEvent[] = [];
	private loaded: boolean = false;
	private openingComplete: boolean = false;
	private openingStarted: boolean = false;
	private openingHomeStarted: boolean = false;
	private currentOpening: StoryOpening;
	private cutsceneDirector?: CutsceneDirector;

	constructor(world: World)
	{
		this.world = world;
		if (world.globalLifeSystem !== undefined && world.lagosSystemsEnabled)
		{
			this.cutsceneDirector = new CutsceneDirector(world);
		}
		this.world.registerUpdatable(this);
		this.loadStory();
	}

	public setPlayer(player: Character): void
	{
		this.player = player;
		this.tryStartOpeningSequence();
		this.resumeOpeningEvent();
		this.updateHud();
	}

	public onGameplayEvent(trigger: StoryTrigger, value?: number): void
	{
		if (!this.loaded)
		{
			this.pendingEvents.push({ trigger, value });
			return;
		}
		this.processGameplayEvent(trigger, value);
	}

	public getActiveTrigger(): StoryTrigger | undefined
	{
		const objective = this.getCurrentObjective();
		return objective === undefined ? undefined : objective.trigger;
	}

	public getCurrentChapterNumber(): number
	{
		return this.chapter === undefined ?
			Math.max(1, this.chapters.length) : this.chapter.chapter_number;
	}

	public isCutsceneActive(): boolean
	{
		return this.cutsceneDirector !== undefined && this.cutsceneDirector.isActive();
	}

	public playSafehouseMealCutscene(player: Character, table: THREE.Object3D): boolean
	{
		if (this.cutsceneDirector === undefined || this.cutsceneDirector.isActive())
		{
			return false;
		}
		this.cutsceneDirector.playInteraction(player, table, {
			id: 'safehouse_meal',
			title: 'A quiet moment at home',
			duration_seconds: 5.4,
			dialogue: [
				{
					speaker: 'Dare',
					language: 'Pidgin',
					line: 'Make I chop small and drink water first.',
					subtitle_en: 'Let me eat a little and drink some water first.'
				},
				{
					speaker: 'Dare',
					language: 'English',
					line: 'This one don help. I fit face the day again.',
					subtitle_en: 'That helped. I can face the day again.'
				}
			]
		}, () => undefined);
		return true;
	}

	public getJournalState(): LagosJournalState
	{
		const life = this.world.globalLifeSystem;
		const islandStart = life !== undefined && life.territory === 'island';
		const territory = islandStart ? 'Lagos Island' : 'Lagos Mainland';
		const origin = life === undefined ? 'Street Hustler' : life.lifePath.name;
		const objective = this.getCurrentObjective();
		const objectiveText = objective === undefined ?
			(this.loaded ? 'All story missions completed.' : 'Story data is loading.') :
			objective.text;
		let openingBrief = islandStart ?
			'Island start · your story begins near the Third Mainland Bridge waterfront.' :
			'Mainland start · Maryland, Oshodi and Surulere are close by.';
		if (this.currentOpening !== undefined)
		{
			openingBrief = this.currentOpening.title + ' · Opening sequence';
		}
		return {
			territory,
			origin,
			chapter: this.chapter !== undefined ?
				'Chapter ' + this.chapter.chapter_number + ' · ' + this.chapter.title :
				this.loaded ? 'Story complete' : 'Chapter 1 · Loading',
			mission: this.mission === undefined ? 'No active mission' : this.mission.title,
			objective: objectiveText,
			openingBrief,
			sideMissions: life === undefined ? [] : life.unlockedSideMissions.slice()
		};
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.tryStartOpeningSequence();
		this.resumeOpeningEvent();
		const objective = this.getCurrentObjective();
		if (objective === undefined || objective.trigger !== 'body_swap' ||
			this.pendingBodySwapSeconds <= 0)
		{
			return;
		}

		const receiver = this.world.inputManager.inputReceiver;
		const isBodySwapped = receiver instanceof Character && receiver !== this.player;
		const wanted = this.world.lagosGameplayManager.wantedStars;
		const minimumWanted = objective.min_wanted === undefined ? 0 : objective.min_wanted;
		const maximumWanted = objective.max_wanted === undefined ?
			this.wantedLevelCap : objective.max_wanted;

		if (isBodySwapped && wanted >= minimumWanted && wanted <= maximumWanted)
		{
			this.pendingBodySwapSeconds = Math.max(0, this.pendingBodySwapSeconds - timeStep);
			if (this.pendingBodySwapSeconds === 0)
			{
				this.completeObjective();
			}
			else if (Math.ceil(this.pendingBodySwapSeconds) !== this.lastDisplayedSeconds)
			{
				this.updateHud();
			}
		}
		else
		{
			this.pendingBodySwapSeconds = objective.duration_seconds;
			if (Math.ceil(this.pendingBodySwapSeconds) !== this.lastDisplayedSeconds)
			{
				this.updateHud();
			}
		}
	}

	private loadStory(): void
	{
		fetch('/lagos-story.json')
			.then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' while loading lagos-story.json.');
				}
				return response.json();
			})
			.then((data: unknown) =>
			{
				const config = this.parseConfig(data);
				this.chapters = config.chapters;
				this.openings = config.openings;
				this.buildMissionSequence();
				this.loaded = true;
				if (!this.restoreStoryProgress())
				{
					this.missionSequenceIndex = 0;
					this.openingComplete = this.cutsceneDirector === undefined;
					this.activateCurrentMission(false);
					this.saveStoryProgress();
				}

				const queuedEvents = this.pendingEvents;
				this.pendingEvents = [];
				queuedEvents.forEach((event) => this.processGameplayEvent(event.trigger, event.value));
				this.tryStartOpeningSequence();
				this.resumeOpeningEvent();
				this.updateHud();
			})
			.catch((error: Error) =>
			{
				console.error('Unable to load Lagos story data from lagos-story.json.', error);
				this.world.lagosGameplayManager.notify('Story data failed to load; check the browser console.');
			});
	}

	private parseConfig(data: unknown): StoryConfig
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('lagos-story.json must contain a JSON object.');
		}
		const record = data as { [key: string]: unknown };
		if (!Array.isArray(record.chapters) || record.chapters.length !== 6 ||
			!Array.isArray(record.openings) || record.openings.length !== 4)
		{
			throw new Error('lagos-story.json requires six chapters and four opening sequences.');
		}
		const chapters = record.chapters.map((chapterData: unknown) =>
			this.parseChapter(chapterData)
		);
		const openings = record.openings.map((openingData: unknown) =>
			this.parseOpening(openingData)
		);
		const chapterNumbers = chapters.map((chapter) => chapter.chapter_number);
		if (chapterNumbers.some((number, index) => chapterNumbers.indexOf(number) !== index) ||
			!lifePathIds.every((lifePathId) =>
				openings.some((opening) => opening.life_path_id === lifePathId)
			))
		{
			throw new Error('Story chapters and life-origin openings must have unique identifiers.');
		}
		return { chapters, openings };
	}

	private parseChapter(data: unknown): StoryChapter
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each story chapter must be an object.');
		}
		const record = data as { [key: string]: unknown };
		if (typeof record.chapter_number !== 'number' ||
			typeof record.title !== 'string' || !Array.isArray(record.missions))
		{
			throw new Error('Story chapter fields are missing or invalid.');
		}
		const unlocks = record.unlocks === undefined ? [] : record.unlocks;
		if (!Array.isArray(unlocks) || unlocks.some((unlock) => typeof unlock !== 'string') ||
			(record.unlock_fast_car !== undefined && typeof record.unlock_fast_car !== 'boolean'))
		{
			throw new Error('Chapter unlocks must be strings and unlock_fast_car must be boolean.');
		}
		return {
			chapter_number: record.chapter_number,
			title: record.title,
			missions: record.missions.map((missionData: unknown) => this.parseMission(missionData)),
			unlocks: unlocks as string[],
			unlock_fast_car: record.unlock_fast_car === true
		};
	}

	private parseMission(data: unknown): StoryMission
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each story mission must be an object.');
		}
		const record = data as { [key: string]: unknown };
		const wantedLevelMax = record.wanted_level_max;
		if (typeof record.mission_id !== 'string' || typeof record.title !== 'string' ||
			typeof wantedLevelMax !== 'number' || wantedLevelMax < 0 ||
			wantedLevelMax > 3 || !Array.isArray(record.objectives) ||
			!Array.isArray(record.dialogue) || record.objectives.length === 0)
		{
			throw new Error('Story mission fields are missing or invalid.');
		}
		return {
			mission_id: record.mission_id,
			title: record.title,
			wanted_level_max: wantedLevelMax,
			objectives: record.objectives.map((objectiveData: unknown) =>
				this.parseObjective(objectiveData, wantedLevelMax)
			),
			dialogue: record.dialogue.map((dialogueData: unknown) => this.parseDialogue(dialogueData))
		};
	}

	private parseObjective(data: unknown, wantedLevelMax: number): StoryObjective
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each story objective must be an object.');
		}
		const record = data as { [key: string]: unknown };
		const trigger = record.trigger;
		const validTriggers: StoryTrigger[] = [
			'danfo_fare_paid',
			'rear_bumper_hitch',
			'body_swap',
			'barber_fade',
			'breakdown_helped',
			'street_conflict',
			'site_cleared',
			'construction_stage',
			'corporate_shift',
			'nightclub_visit',
			'travel_board_opened',
			'opening_complete',
			'bag_recovered',
			'food_purchased',
			'vip_pickup',
			'estate_deed_reviewed',
			'income_earned',
			'flight_booked',
			'election_campaign',
			'evidence_planted',
			'evidence_tip_off'
		];
		if (typeof record.id !== 'string' || typeof record.text !== 'string' ||
			typeof trigger !== 'string' || validTriggers.indexOf(trigger as StoryTrigger) === -1)
		{
			throw new Error('Story objective fields are missing or invalid.');
		}
		const lifePaths = record.life_paths;
		if (lifePaths !== undefined &&
			(!Array.isArray(lifePaths) || lifePaths.some((id) =>
				typeof id !== 'string' || lifePathIds.indexOf(id) === -1
			)))
		{
			throw new Error('Objective life_paths must contain known life-origin ids.');
		}
		const storyTrigger = trigger as StoryTrigger;
		const objective: StoryObjective = {
			id: record.id,
			text: record.text,
			trigger: storyTrigger
		};
		if (Array.isArray(lifePaths))
		{
			objective.life_paths = lifePaths as string[];
		}
		if (storyTrigger === 'danfo_fare_paid')
		{
			if (typeof record.fare_amount !== 'number' || record.fare_amount <= 0)
			{
				throw new Error('Danfo fare objectives require a positive fare_amount.');
			}
			objective.fare_amount = record.fare_amount;
		}
		if (storyTrigger === 'body_swap')
		{
			const duration = record.duration_seconds;
			const minimumWanted = record.min_wanted;
			const maximumWanted = record.max_wanted;
			if (typeof duration !== 'number' || duration <= 0 ||
				typeof minimumWanted !== 'number' || minimumWanted < 0 ||
				typeof maximumWanted !== 'number' || maximumWanted < minimumWanted ||
				maximumWanted > wantedLevelMax)
			{
				throw new Error('Body-swap objectives require a duration and valid wanted range.');
			}
			objective.duration_seconds = duration;
			objective.min_wanted = minimumWanted;
			objective.max_wanted = maximumWanted;
		}
		return objective;
	}

	private parseDialogue(data: unknown): StoryDialogue
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each story dialogue line must be an object.');
		}
		const record = data as { [key: string]: unknown };
		if (typeof record.speaker !== 'string' || typeof record.language !== 'string' ||
			typeof record.line !== 'string' || typeof record.subtitle_en !== 'string')
		{
			throw new Error('Dialogue lines require speaker, language, line, and subtitle_en.');
		}
		return {
			speaker: record.speaker,
			language: record.language,
			line: record.line,
			subtitle_en: record.subtitle_en
		};
	}

	private parseOpening(data: unknown): StoryOpening
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each opening sequence must be an object.');
		}
		const record = data as { [key: string]: unknown };
		if (typeof record.id !== 'string' || typeof record.title !== 'string' ||
			typeof record.life_path_id !== 'string' ||
			lifePathIds.indexOf(record.life_path_id) === -1 ||
			typeof record.duration_seconds !== 'number' || record.duration_seconds <= 0 ||
			!Array.isArray(record.dialogue) || record.dialogue.length === 0)
		{
			throw new Error('Opening sequence fields are missing or invalid.');
		}
		return {
			id: record.id,
			title: record.title,
			life_path_id: record.life_path_id,
			duration_seconds: record.duration_seconds,
			dialogue: record.dialogue.map((line) => this.parseDialogue(line))
		};
	}

	private buildMissionSequence(): void
	{
		this.missionSequence = [];
		this.chapters.sort((first, second) =>
			first.chapter_number - second.chapter_number
		).forEach((chapter) =>
		{
			chapter.missions.forEach((mission) =>
			{
				this.missionSequence.push({ chapter, mission });
			});
		});
		if (this.missionSequence.length === 0)
		{
			throw new Error('Story data must include at least one mission.');
		}
	}

	private tryStartOpeningSequence(): void
	{
		if (!this.loaded || this.player === undefined || this.openingComplete ||
			this.openingStarted || this.cutsceneDirector === undefined)
		{
			return;
		}
		const life = this.world.globalLifeSystem;
		if (life === undefined)
		{
			return;
		}
		const opening = this.openings.filter((entry) =>
			entry.life_path_id === life.lifePath.id
		)[0];
		if (opening === undefined)
		{
			console.error('No Lagos opening sequence is configured for life origin ' + life.lifePath.id + '.');
			return;
		}
		this.currentOpening = opening;
		if (opening.id === 'mainland_morning_grind' &&
			this.world.constructionManager !== undefined)
		{
			this.world.constructionManager.beginOpeningSequence(this.player);
			this.openingHomeStarted = true;
		}
		this.openingStarted = true;
		this.cutsceneDirector.play(this.player, opening, () => this.finishOpeningSequence(opening));
		this.updateHud();
	}

	private finishOpeningSequence(opening: StoryOpening): void
	{
		if (this.openingHomeStarted && this.world.constructionManager !== undefined)
		{
			this.world.constructionManager.finishOpeningSequence(this.player);
			this.openingHomeStarted = false;
		}
		this.currentOpening = undefined;
		this.openingComplete = true;
		this.saveStoryProgress();
		this.onGameplayEvent('opening_complete');
		if (this.world.dynamicEventDirector !== undefined)
		{
			this.world.dynamicEventDirector.startOpeningEvent(opening.id);
		}
		this.updateHud();
	}

	private resumeOpeningEvent(): void
	{
		if (!this.loaded || !this.openingComplete || this.player === undefined ||
			this.world.dynamicEventDirector === undefined)
		{
			return;
		}
		const trigger = this.getActiveTrigger();
		if (trigger === 'bag_recovered')
		{
			this.world.dynamicEventDirector.startOpeningEvent('abuja_night_bus_ambush');
		}
		else if (trigger === 'vip_pickup')
		{
			this.world.dynamicEventDirector.startOpeningEvent('ikeja_airport_vip_arrival');
		}
		else if (trigger === 'estate_deed_reviewed')
		{
			this.world.dynamicEventDirector.startOpeningEvent('ancestral_estate_deed');
		}
	}

	private restoreStoryProgress(): boolean
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem(storyStorageKey);
		}
		catch (error)
		{
			console.error('Unable to read Lagos story progress from local storage.', error);
			return false;
		}
		if (serialized === null)
		{
			return false;
		}

		let saved: SavedStoryProgress;
		try
		{
			saved = JSON.parse(serialized) as SavedStoryProgress;
		}
		catch (error)
		{
			console.error('Saved Lagos story progress is not valid JSON.', error);
			return false;
		}
		if (typeof saved !== 'object' || saved === null)
		{
			console.error('Saved Lagos story progress must be a JSON object.');
			return false;
		}
		const life = this.world.globalLifeSystem;
		if (life === undefined || (saved.version !== 1 && saved.version !== 2) ||
			saved.lifePathId !== life.lifePath.id || saved.territory !== life.territory ||
			typeof saved.missionId !== 'string' ||
			typeof saved.objectiveIndex !== 'number' || saved.objectiveIndex < 0 ||
			typeof saved.openingComplete !== 'boolean')
		{
			return false;
		}
		this.openingComplete = saved.openingComplete;
		this.openingStarted = saved.openingComplete;
		const resumePosition = resolveStoryResumePosition(
			saved,
			this.missionSequence.map((entry) => ({
				missionId: entry.mission.mission_id,
				objectiveCount: entry.mission.objectives.length
			})),
			'chapter_06_neighbourhood_casework'
		);
		if (resumePosition === undefined)
		{
			console.error('Saved Lagos story progress references an unknown mission or objective.');
			return false;
		}
		if (resumePosition.missionIndex >= this.missionSequence.length)
		{
			this.missionSequenceIndex = this.missionSequence.length;
			this.chapter = undefined;
			this.mission = undefined;
			return true;
		}
		this.missionSequenceIndex = resumePosition.missionIndex;
		if (resumePosition.migratedCompletedSave)
		{
			this.activateCurrentMission(false);
			return true;
		}
		this.chapter = this.missionSequence[resumePosition.missionIndex].chapter;
		this.mission = this.missionSequence[resumePosition.missionIndex].mission;
		this.objectiveIndex = resumePosition.objectiveIndex;
		this.dialogueIndex = Math.min(this.objectiveIndex, this.mission.dialogue.length - 1);
		this.wantedLevelCap = this.mission.wanted_level_max;
		this.skipUnavailableObjectives();
		return true;
	}

	private saveStoryProgress(): void
	{
		const life = this.world.globalLifeSystem;
		if (life === undefined)
		{
			return;
		}
		const progress: SavedStoryProgress = {
			version: 2,
			lifePathId: life.lifePath.id,
			territory: life.territory,
			missionId: this.mission === undefined ? '' : this.mission.mission_id,
			objectiveIndex: this.objectiveIndex,
			openingComplete: this.openingComplete
		};
		try
		{
			window.localStorage.setItem(storyStorageKey, JSON.stringify(progress));
		}
		catch (error)
		{
			console.error('Unable to save Lagos story progress to local storage.', error);
		}
	}

	private processGameplayEvent(trigger: StoryTrigger, value?: number): void
	{
		const objective = this.getCurrentObjective();
		if (objective === undefined || objective.trigger !== trigger ||
			!this.isObjectiveAvailable(objective))
		{
			return;
		}
		if (trigger === 'danfo_fare_paid')
		{
			if (value !== objective.fare_amount)
			{
				return;
			}
			this.completeObjective();
			return;
		}
		if (trigger === 'body_swap')
		{
			this.pendingBodySwapSeconds = objective.duration_seconds;
			this.lastDisplayedSeconds = -1;
			this.updateHud();
			this.world.lagosGameplayManager.notify(
				'Stay body-swapped for ' + objective.duration_seconds +
				' seconds to evade the police.'
			);
			return;
		}
		this.completeObjective();
	}

	private completeObjective(): void
	{
		this.objectiveIndex++;
		this.dialogueIndex = Math.min(
			this.dialogueIndex + 1,
			this.mission.dialogue.length - 1
		);
		this.pendingBodySwapSeconds = 0;
		this.lastDisplayedSeconds = -1;
		this.skipUnavailableObjectives();
		if (this.getCurrentObjective() === undefined)
		{
			this.advanceMission();
			return;
		}
		this.saveStoryProgress();
		this.updateHud();
	}

	private advanceMission(): void
	{
		const previousChapter = this.chapter;
		if (this.missionSequenceIndex + 1 < this.missionSequence.length)
		{
			this.missionSequenceIndex++;
			this.activateCurrentMission(false);
			if (previousChapter !== undefined && this.chapter !== undefined &&
				previousChapter.chapter_number !== this.chapter.chapter_number)
			{
				this.awardChapterLoyalty(previousChapter);
				this.announceChapterUnlocks(this.chapter);
			}
		}
		else
		{
			const completedMission = this.mission === undefined ? '' : this.mission.title;
			if (previousChapter !== undefined)
			{
				this.awardChapterLoyalty(previousChapter);
			}
			this.chapter = undefined;
			this.mission = undefined;
			this.missionSequenceIndex = this.missionSequence.length;
			this.saveStoryProgress();
			this.world.lagosGameplayManager.notify('Story complete: ' + completedMission);
			this.updateHud();
		}
	}

	private awardChapterLoyalty(chapter: StoryChapter): void
	{
		const life = this.world.globalLifeSystem;
		if (life !== undefined &&
			life.awardLoyaltyMilestone(
				'story-chapter-complete:' + chapter.chapter_number,
				100 + chapter.chapter_number * 20
			))
		{
			this.world.lagosGameplayManager.notify(
				'Chapter ' + chapter.chapter_number + ' complete · Loyalty +' +
				(100 + chapter.chapter_number * 20) + ' LP.'
			);
		}
	}

	private activateCurrentMission(announceUnlocks: boolean): void
	{
		const entry = this.missionSequence[this.missionSequenceIndex];
		if (entry === undefined)
		{
			throw new Error('Lagos story mission sequence is empty.');
		}
		this.chapter = entry.chapter;
		this.mission = entry.mission;
		this.objectiveIndex = 0;
		this.dialogueIndex = 0;
		this.pendingBodySwapSeconds = 0;
		this.wantedLevelCap = this.mission.wanted_level_max;
		this.skipUnavailableObjectives();
		if (announceUnlocks)
		{
			this.announceChapterUnlocks(this.chapter);
		}
		this.saveStoryProgress();
		this.updateHud();
	}

	private announceChapterUnlocks(chapter: StoryChapter): void
	{
		if (chapter.unlock_fast_car && this.world.globalLifeSystem !== undefined &&
			!this.world.globalLifeSystem.ownsFastCar)
		{
			this.world.globalLifeSystem.ownsFastCar = true;
			this.world.globalLifeSystem.saveProgress();
			if (this.world.lagosTrafficManager !== undefined)
			{
				this.world.lagosTrafficManager.createOwnedCar(new THREE.Vector3(53, 1, 55));
			}
			this.world.lagosGameplayManager.notify('Performance sedan unlocked in your home district.');
		}
		if (chapter.unlocks.length > 0)
		{
			this.world.lagosGameplayManager.notify(
				'Chapter ' + chapter.chapter_number + ' unlocked: ' + chapter.unlocks.join(' · ')
			);
		}
	}

	private getCurrentObjective(): StoryObjective | undefined
	{
		if (this.mission === undefined || this.objectiveIndex >= this.mission.objectives.length)
		{
			return undefined;
		}
		return this.mission.objectives[this.objectiveIndex];
	}

	private isObjectiveAvailable(objective: StoryObjective): boolean
	{
		if (objective.life_paths === undefined)
		{
			return true;
		}
		const life = this.world.globalLifeSystem;
		return life !== undefined && objective.life_paths.indexOf(life.lifePath.id) !== -1;
	}

	private skipUnavailableObjectives(): void
	{
		while (this.mission !== undefined &&
			this.objectiveIndex < this.mission.objectives.length &&
			!this.isObjectiveAvailable(this.mission.objectives[this.objectiveIndex]))
		{
			this.objectiveIndex++;
		}
	}

	private updateHud(): void
	{
		if (this.chapter === undefined || this.mission === undefined)
		{
			this.world.lagosGameplayManager.setStoryDisplay('', '', '', '', '', '');
			return;
		}
		const objective = this.getCurrentObjective();
		const dialogue = this.mission.dialogue[this.dialogueIndex];
		const objectiveText = objective === undefined ?
			'Mission complete' :
			objective.text + (this.pendingBodySwapSeconds > 0 ?
				' (' + Math.ceil(this.pendingBodySwapSeconds) + 's)' : '');
		this.lastDisplayedSeconds = this.pendingBodySwapSeconds > 0 ?
			Math.ceil(this.pendingBodySwapSeconds) : -1;
		this.world.lagosGameplayManager.setStoryDisplay(
			this.chapter.title,
			this.mission.title,
			objectiveText,
			dialogue === undefined ? '' : dialogue.speaker,
			dialogue === undefined ? '' : dialogue.language,
			dialogue === undefined ? '' : dialogue.line + '\n' + dialogue.subtitle_en
		);
	}
}
