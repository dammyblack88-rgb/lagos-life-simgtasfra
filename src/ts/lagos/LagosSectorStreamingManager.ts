import { LagosDistrict } from './RealLagosChunkBuilder';

export type LagosSectorId = 'lagos-mainland' | 'lagos-island';

const THIRD_MAINLAND_SECTOR_BOUNDARY_Z = -840;

export class LagosSectorStreamingManager
{
	constructor(private readonly district: LagosDistrict)
	{
	}

	public getSectorAt = (x: number, z: number): LagosSectorId =>
	{
		if (this.district === 'third_mainland_bridge' &&
			z >= THIRD_MAINLAND_SECTOR_BOUNDARY_Z)
		{
			return 'lagos-island';
		}
		return 'lagos-mainland';
	};
}
