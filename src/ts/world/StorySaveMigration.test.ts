import { resolveStoryResumePosition } from './StorySaveMigration';

function assertEqual(actual: number | boolean, expected: number | boolean, label: string): void
{
	if (actual !== expected)
	{
		throw new Error(label + ': expected ' + expected + ', received ' + actual + '.');
	}
}

function assertInvalidObjectiveIndex(objectiveIndex: number): void
{
	const result = resolveStoryResumePosition(
		{
			version: 2,
			missionId: 'chapter_06_neighbourhood_casework',
			objectiveIndex
		},
		[
			{ missionId: 'chapter_06_neighbourhood_casework', objectiveCount: 2 }
		],
		'chapter_06_neighbourhood_casework'
	);
	if (result !== undefined)
	{
		throw new Error('Invalid objective index was accepted: ' + objectiveIndex + '.');
	}
}

assertInvalidObjectiveIndex(-1);
assertInvalidObjectiveIndex(0.5);
assertInvalidObjectiveIndex(Number.POSITIVE_INFINITY);
assertInvalidObjectiveIndex(Number.NaN);

const missions = [
	{ missionId: 'chapter_05_public_service', objectiveCount: 2 },
	{ missionId: 'chapter_06_neighbourhood_casework', objectiveCount: 2 }
];
const migrationMissionId = 'chapter_06_neighbourhood_casework';
const legacyCompletedSave = {
	version: 1,
	missionId: '',
	objectiveIndex: 0
};

const firstLoad = resolveStoryResumePosition(
	legacyCompletedSave,
	missions,
	migrationMissionId
);
if (firstLoad === undefined)
{
	throw new Error('Legacy completed save did not produce a resume position.');
}
assertEqual(firstLoad.missionIndex, 1, 'Legacy save migration mission');
assertEqual(firstLoad.objectiveIndex, 0, 'Legacy save initial objective');
assertEqual(firstLoad.migratedCompletedSave, true, 'Legacy save migration marker');

const savedAfterMigration = {
	version: 2,
	missionId: missions[firstLoad.missionIndex].missionId,
	objectiveIndex: firstLoad.objectiveIndex
};
const secondLoad = resolveStoryResumePosition(
	savedAfterMigration,
	missions,
	migrationMissionId
);
if (secondLoad === undefined)
{
	throw new Error('Migrated save did not load a second time.');
}
assertEqual(secondLoad.missionIndex, firstLoad.missionIndex, 'Repeated-load mission');
assertEqual(secondLoad.objectiveIndex, 0, 'Repeated-load objective');
assertEqual(secondLoad.migratedCompletedSave, false, 'Repeated-load migration marker');

const inProgressSave = {
	version: 2,
	missionId: savedAfterMigration.missionId,
	objectiveIndex: 1
};
const inProgressLoad = resolveStoryResumePosition(
	inProgressSave,
	missions,
	migrationMissionId
);
if (inProgressLoad === undefined)
{
	throw new Error('In-progress objective save did not load.');
}
assertEqual(inProgressLoad.missionIndex, 1, 'In-progress mission');
assertEqual(inProgressLoad.objectiveIndex, 1, 'In-progress objective is preserved');
assertEqual(inProgressLoad.migratedCompletedSave, false, 'In-progress save is not migrated again');

const completedV2Save = {
	version: 2,
	missionId: '',
	objectiveIndex: 0
};
const completedLoad = resolveStoryResumePosition(
	completedV2Save,
	missions,
	migrationMissionId
);
if (completedLoad === undefined)
{
	throw new Error('Completed version-2 save did not load.');
}
assertEqual(completedLoad.missionIndex, missions.length, 'Completed version-2 mission index');
assertEqual(completedLoad.migratedCompletedSave, false, 'Completed version-2 is not migrated');

console.log('Story save migration repeat-load checks passed.');
