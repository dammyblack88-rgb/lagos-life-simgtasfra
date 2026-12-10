import {
	getStructuralPartsForStage,
	parseConstructionSave
} from './ConstructionSave';

function assertEqual(actual: unknown, expected: unknown, label: string): void
{
	if (JSON.stringify(actual) !== JSON.stringify(expected))
	{
		throw new Error(label + ': expected ' + JSON.stringify(expected) +
			', received ' + JSON.stringify(actual) + '.');
	}
}

const stageThreeParts = getStructuralPartsForStage(3);
assertEqual(getStructuralPartsForStage(0), [], 'empty plot parts');
assertEqual(
	getStructuralPartsForStage(2).indexOf('roof'),
	-1,
	'roof is not present before roofing stage'
);
assertEqual(
	getStructuralPartsForStage(4),
	stageThreeParts,
	'finishing changes presentation, not structural parts'
);
assertEqual(stageThreeParts, [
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
], 'stage three structural parts');

const save = {
	version: 1,
	plots: {
		maryland_plot_1: {
			owned: true,
			cleared: true,
			stage: 3,
			cementBags: 2,
			sandLoads: 0,
			concreteBlocks: 0,
			structuralParts: stageThreeParts
		}
	}
};
assertEqual(
	parseConstructionSave(JSON.stringify(save)),
	save,
	'construction save round trip'
);
assertEqual(parseConstructionSave(null), { version: 1, plots: {} }, 'empty save');
assertEqual(parseConstructionSave('{broken'), undefined, 'invalid JSON rejection');
assertEqual(
	parseConstructionSave(JSON.stringify({
		version: 1,
		plots: {
			bad_stage: {
				owned: true,
				cleared: true,
				stage: 7,
				cementBags: 0,
				sandLoads: 0,
				concreteBlocks: 0,
				structuralParts: []
			}
		}
	})),
	{ version: 1, plots: {} },
	'invalid plot rejection'
);
