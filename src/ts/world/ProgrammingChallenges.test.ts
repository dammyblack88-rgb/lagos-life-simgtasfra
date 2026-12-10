import { validateProgrammingChallenge } from './ProgrammingChallenges';

function assertEqual(actual: boolean, expected: boolean, label: string): void
{
	if (actual !== expected)
	{
		throw new Error(label + ': expected ' + expected + ', received ' + actual + '.');
	}
}

assertEqual(
	validateProgrammingChallenge(
		'welcome-button',
		'<button class="builder-button">ONE WORLD</button>',
		'.builder-button { background: green; }',
		''
	),
	true,
	'complete welcome-button challenge'
);
assertEqual(
	validateProgrammingChallenge(
		'welcome-button',
		'<button>ONE WORLD</button>',
		'button { background: green; }',
		''
	),
	false,
	'incomplete challenge rejected'
);
assertEqual(
	validateProgrammingChallenge(
		'project-card',
		'<article class="project-card">Build</article>',
		'.project-card { border-radius: 8px; }',
		''
	),
	true,
	'complete project-card challenge'
);
assertEqual(
	validateProgrammingChallenge(
		'interactive-card',
		'<button id="counter">Count</button>',
		'',
		'button.addEventListener("click", () => { button.textContent = "1"; });'
	),
	true,
	'complete interactive-card challenge'
);
assertEqual(
	validateProgrammingChallenge('unknown', '<button>ONE WORLD</button>', '', ''),
	false,
	'unknown challenge is rejected'
);
