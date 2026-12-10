export interface ProgrammingChallenge
{
	id: string;
	title: string;
	instructions: string;
}

export const PROGRAMMING_CHALLENGES: ProgrammingChallenge[] = [
	{
		id: 'welcome-button',
		title: 'Build a Welcome Button',
		instructions: 'Add a button labelled ONE WORLD and style .builder-button with a background.'
	},
	{
		id: 'project-card',
		title: 'Design a Project Card',
		instructions: 'Add an article with class project-card and style its border radius.'
	},
	{
		id: 'interactive-card',
		title: 'Make a Counter Button',
		instructions: 'Add a button with id counter and use addEventListener and textContent in JavaScript.'
	}
];

export function validateProgrammingChallenge(
	challengeId: string,
	html: string,
	css: string,
	javascript: string
): boolean
{
	switch (challengeId)
	{
		case 'welcome-button':
			return /<button\b/i.test(html) &&
				/one world/i.test(html) &&
				/\.builder-button\b/i.test(css) &&
				/background\s*:/i.test(css);
		case 'project-card':
			return /<article\b/i.test(html) &&
				/class\s*=\s*["'][^"']*\bproject-card\b/i.test(html) &&
				/\.project-card\b/i.test(css) &&
				/border-radius\s*:/i.test(css);
		case 'interactive-card':
			return /<button\b/i.test(html) &&
				/id\s*=\s*["']counter["']/i.test(html) &&
				/addEventListener\s*\(/i.test(javascript) &&
				/textContent/i.test(javascript);
		default:
			return false;
	}
}
