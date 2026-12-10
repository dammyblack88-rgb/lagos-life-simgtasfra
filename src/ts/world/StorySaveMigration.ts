export interface StorySaveCursor
{
	version: number;
	missionId: string;
	objectiveIndex: number;
}

export interface StoryMissionCursor
{
	missionId: string;
	objectiveCount: number;
}

export interface StoryResumePosition
{
	missionIndex: number;
	objectiveIndex: number;
	migratedCompletedSave: boolean;
}

export function resolveStoryResumePosition(
	saved: StorySaveCursor,
	missions: StoryMissionCursor[],
	migrationMissionId: string
): StoryResumePosition | undefined
{
	if (!Number.isInteger(saved.objectiveIndex) || saved.objectiveIndex < 0)
	{
		return undefined;
	}

	if (saved.missionId.length === 0)
	{
		if (saved.version === 1)
		{
			const migrationIndex = missions.findIndex((mission) =>
				mission.missionId === migrationMissionId
			);
			if (migrationIndex !== -1)
			{
				return {
					missionIndex: migrationIndex,
					objectiveIndex: 0,
					migratedCompletedSave: true
				};
			}
		}
		return {
			missionIndex: missions.length,
			objectiveIndex: 0,
			migratedCompletedSave: false
		};
	}

	const missionIndex = missions.findIndex((mission) =>
		mission.missionId === saved.missionId
	);
	if (missionIndex === -1 ||
		saved.objectiveIndex > missions[missionIndex].objectiveCount)
	{
		return undefined;
	}
	return {
		missionIndex,
		objectiveIndex: saved.objectiveIndex,
		migratedCompletedSave: false
	};
}
