import * as THREE from 'three';
import { createLocomotionClips, withRequiredCharacterAnimations } from './ProceduralHuman';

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

function findTrack(clip: THREE.AnimationClip, name: string): THREE.KeyframeTrack | undefined
{
	return clip.tracks.filter((track) => track.name === name)[0];
}

const generatedWalk = THREE.AnimationClip.findByName(createLocomotionClips(), 'walk')!;
const pelvisYaw = findTrack(generatedWalk, 'Human_Pelvis.rotation[y]');
const torsoYaw = findTrack(generatedWalk, 'Human_Torso.rotation[y]');
const leftShoulder = findTrack(generatedWalk, 'Human_Shoulder_-1.rotation[z]');
const rightShoulder = findTrack(generatedWalk, 'Human_Shoulder_1.rotation[z]');

assertEqual(pelvisYaw !== undefined, true, 'Generated gait includes pelvis counter-rotation');
assertEqual(torsoYaw !== undefined, true, 'Generated gait includes torso counter-rotation');
assertEqual(leftShoulder !== undefined, true, 'Generated gait animates the left shoulder');
assertEqual(rightShoulder !== undefined, true, 'Generated gait animates the right shoulder');

[pelvisYaw, torsoYaw, leftShoulder, rightShoulder].forEach((track, index) =>
{
	if (track !== undefined)
	{
		const values = track.values as ArrayLike<number>;
		assertEqual(
			Math.abs(values[0] - values[values.length - 1]) < 0.00001,
			true,
			'Generated gait track ' + index + ' loops without a value discontinuity'
		);
	}
});

console.log('Character animation alias checks passed.');
