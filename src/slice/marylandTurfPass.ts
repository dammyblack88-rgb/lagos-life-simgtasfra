export const MARYLAND_TURF_PASS_COST_NGN = 5000;
export const MARYLAND_TURF_CUT_NGN = 200;
export const MARYLAND_REPAIR_PAYOUT_NGN = 850;

export function getMarylandRepairPayout(passPaid: boolean): number
{
	return MARYLAND_REPAIR_PAYOUT_NGN -
		(passPaid ? 0 : MARYLAND_TURF_CUT_NGN);
}
