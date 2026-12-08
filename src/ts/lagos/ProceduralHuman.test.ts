import * as THREE from 'three';
import { withRequiredCharacterAnimations } from './ProceduralHuman';

function assertEqual(
	actual: number | boolean | string,
	expected: number | boolean | string,
	label: string
): void
{
	if (actual !== expected)
	{
		throw new Error(label + ': expected ' + expected + ', received ' + actual + '.');
	}
}

function makeClip(name: string, duration: number): THREE.AnimationClip
{
	return new THREE.AnimationClip(name, duration, [
		new THREE.NumberKeyframeTrack('Pelvis.position[y]', [0, duration], [0.7, 0.8])
	]);
}

const idle = makeClip('Armature|Standing Idle', 1.2);
const walk = makeClip('Mixamo.com|Walking', 0.9);
const run = makeClip('Dare|Jogging', 0.6);
const animations = withRequiredCharacterAnimations([idle, walk, run]);

assertEqual(
	THREE.AnimationClip.findByName(animations, 'idle')!.tracks.length,
	1,
	'MakeHuman idle alias retains its animation tracks'
);
assertEqual(
	THREE.AnimationClip.findByName(animations, 'walk')!.duration,
	walk.duration,
	'Namespaced walk alias retains its duration'
);
assertEqual(
	THREE.AnimationClip.findByName(animations, 'run')!.duration,
	run.duration,
	'Jog alias supplies the run animation'
);
assertEqual(
	THREE.AnimationClip.findByName(animations, 'sprint')!.duration,
	run.duration,
	'Run animation supplies a missing sprint clip'
);
assertEqual(
	THREE.AnimationClip.findByName(animations, 'start_forward')!.duration,
	walk.duration,
	'Walk cycle supplies a missing start-walk clip'
);
assertEqual(
	THREE.AnimationClip.findByName(animations, 'punch_left')!.tracks.length,
	0,
	'Missing authored combat clips remain empty'
);

console.log('Character animation alias checks passed.');
