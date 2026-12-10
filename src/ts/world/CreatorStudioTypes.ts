export interface CreatorStudioPosition
{
	x: number;
	z: number;
}

export interface CreatorStudioSite
{
	id: string;
	name: string;
	kind: 'shop';
	position: CreatorStudioPosition;
	width: number;
	depth: number;
	rotation: number;
	elevation: number;
}
