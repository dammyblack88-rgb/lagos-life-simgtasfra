export type ConstructionPartId =
	'foundation' |
	'wall_left' |
	'wall_right' |
	'wall_back' |
	'wall_front_left' |
	'wall_front_right' |
	'door_header' |
	'window_left' |
	'window_right' |
	'roof';

export interface SavedPlotConstruction
{
	owned: boolean;
	cleared: boolean;
	stage: number;
	cementBags: number;
	sandLoads: number;
	concreteBlocks: number;
	structuralParts: ConstructionPartId[];
}

export interface ConstructionSave
{
	version: 1;
	plots: { [id: string]: SavedPlotConstruction };
}

const validParts: ConstructionPartId[] = [
	'foundation',
	'wall_left',
	'wall_right',
	'wall_back',
	'wall_front_left',
	'wall_front_right',
	'door_header',
	'window_left',
	'window_right',
	'roof'
];

export function getStructuralPartsForStage(stage: number): ConstructionPartId[]
{
	if (!Number.isInteger(stage) || stage < 0 || stage > 4)
	{
		return [];
	}
	const parts: ConstructionPartId[] = [];
	if (stage >= 1)
	{
		parts.push('foundation');
	}
	if (stage >= 2)
	{
		parts.push(
			'wall_left',
			'wall_right',
			'wall_back',
			'wall_front_left',
			'wall_front_right',
			'door_header',
			'window_left',
			'window_right'
		);
	}
	if (stage >= 3)
	{
		parts.push('roof');
	}
	return parts;
}

export function createEmptyConstructionSave(): ConstructionSave
{
	return { version: 1, plots: {} };
}

export function parseConstructionSave(serialized: string | null): ConstructionSave | undefined
{
	if (serialized === null)
	{
		return createEmptyConstructionSave();
	}

	let parsed: unknown;
	try
	{
		parsed = JSON.parse(serialized);
	}
	catch (error)
	{
		return undefined;
	}
	if (typeof parsed !== 'object' || parsed === null)
	{
		return undefined;
	}
	const root = parsed as { [key: string]: unknown };
	if (root.version !== 1 || typeof root.plots !== 'object' || root.plots === null)
	{
		return undefined;
	}

	const savedPlots: { [id: string]: SavedPlotConstruction } = {};
	const plots = root.plots as { [id: string]: unknown };
	Object.keys(plots).forEach((plotId) =>
	{
		const value = plots[plotId];
		if (typeof value !== 'object' || value === null)
		{
			return;
		}
		const record = value as { [key: string]: unknown };
		const parts = record.structuralParts;
		if (typeof record.owned !== 'boolean' || typeof record.cleared !== 'boolean' ||
			typeof record.stage !== 'number' || !Number.isInteger(record.stage) ||
			record.stage < 0 || record.stage > 4 ||
			typeof record.cementBags !== 'number' || !Number.isInteger(record.cementBags) ||
			record.cementBags < 0 || typeof record.sandLoads !== 'number' ||
			!Number.isInteger(record.sandLoads) || record.sandLoads < 0 ||
			typeof record.concreteBlocks !== 'number' ||
			!Number.isInteger(record.concreteBlocks) || record.concreteBlocks < 0 ||
			!Array.isArray(parts) ||
			!parts.every((part) => typeof part === 'string' &&
				validParts.indexOf(part as ConstructionPartId) !== -1))
		{
			return;
		}
		const expectedParts = getStructuralPartsForStage(record.stage);
		if (parts.length !== expectedParts.length ||
			!expectedParts.every((part, index) => parts[index] === part))
		{
			return;
		}
		savedPlots[plotId] = {
			owned: record.owned,
			cleared: record.cleared,
			stage: record.stage,
			cementBags: record.cementBags,
			sandLoads: record.sandLoads,
			concreteBlocks: record.concreteBlocks,
			structuralParts: expectedParts
		};
	});

	return { version: 1, plots: savedPlots };
}
