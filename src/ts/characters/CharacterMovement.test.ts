import * as CANNON from 'cannon';
import * as THREE from 'three';
import { Character } from './Character';
import { GroundImpactData } from './GroundImpactData';
import { setupMeshProperties } from '../core/FunctionLibrary';
import { VectorSpringSimulator } from '../physics/spring_simulation/VectorSpringSimulator';

function assertEqual(actual: number | boolean, expected: number | boolean, label: string): void
{
	if (actual !== expected)
	{
		throw new Error(label + ': expected ' + expected + ', received ' + actual + '.');
	}
}

function makeCharacter(): Character
{
	const character = Object.create(Character.prototype) as Character;
	character.acceleration = new THREE.Vector3();
	character.velocity = new THREE.Vector3();
	character.velocityTarget = new THREE.Vector3();
	character.arcadeVelocityInfluence = new THREE.Vector3(1, 0, 1);
	character.orientation = new THREE.Vector3(0, 0, 1);
	character.arcadeVelocityIsAdditive = false;
	character.moveSpeed = 4;
	character.rayResult = new CANNON.RaycastResult();
	character.groundImpactData = new GroundImpactData();
	character.raySafeOffset = 0.03;
	character.rayCastLength = 0.89;
	character.wantsToJump = true;
	character.initJumpSpeed = -1;
	character.rayHasHit = false;
	character.feetRaycast = () => { character.rayHasHit = false; };
	return character;
}

const airborneCharacter = makeCharacter();
const airborneBody = new CANNON.Body({ mass: 1 });
airborneBody.velocity.y = -1;
airborneCharacter.physicsPostStep(airborneBody, airborneCharacter);

assertEqual(airborneBody.velocity.y, -1, 'Airborne jump request does not add lift');
assertEqual(airborneCharacter.wantsToJump, false, 'Airborne jump request is cleared');

const groundedCharacter = makeCharacter();
const platform = new CANNON.Body({ mass: 0 });
groundedCharacter.rayHasHit = true;
groundedCharacter.rayResult.body = platform;
groundedCharacter.rayResult.hitPointWorld.set(0, 0, 0);
groundedCharacter.rayResult.hitNormalWorld.set(0, 1, 0);
groundedCharacter.feetRaycast = () => { groundedCharacter.rayHasHit = true; };

const groundedBody = new CANNON.Body({ mass: 1 });
groundedCharacter.physicsPostStep(groundedBody, groundedCharacter);

assertEqual(groundedBody.velocity.y, 4, 'Grounded jump still receives lift');
assertEqual(groundedCharacter.wantsToJump, false, 'Grounded jump request is cleared');

const movingCharacter = makeCharacter();
movingCharacter.velocitySimulator = new VectorSpringSimulator(60, 50, 0.8);
movingCharacter.groundAccelerationRate = 16;
movingCharacter.groundDecelerationRate = 20;
movingCharacter.rayHasHit = true;
movingCharacter.velocityTarget.set(0, 0, 0.8);
movingCharacter.springMovement(1 / 60);
assertEqual(movingCharacter.velocity.z > 0 && movingCharacter.velocity.z < 0.8, true,
	'Ground acceleration approaches the movement target smoothly');
const speedBeforeStopping = movingCharacter.velocity.z;
movingCharacter.velocityTarget.set(0, 0, 0);
movingCharacter.springMovement(1 / 60);
assertEqual(movingCharacter.velocity.z < speedBeforeStopping, true,
	'Ground deceleration releases movement smoothly');

const visualCharacter = makeCharacter();
Object.defineProperty(visualCharacter, 'position', {
	value: new THREE.Vector3(),
	writable: true
});
visualCharacter.tiltContainer = new THREE.Group();
visualCharacter.angularVelocity = 4;
visualCharacter.velocity.set(0, 0, 8);
visualCharacter.lookAt = () => undefined;
visualCharacter.rotateModel();
assertEqual(Math.abs(visualCharacter.tiltContainer.rotation.z) <= 0.12, true,
	'Turning lean stays bounded and cannot flip the visual rig');

const skinnedMaterial = new THREE.MeshPhongMaterial();
const skinnedMesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), skinnedMaterial);
setupMeshProperties(skinnedMesh);
assertEqual(skinnedMaterial.skinning, true, 'Skinned character material enables bone animation');

console.log('Character movement grounding checks passed.');
