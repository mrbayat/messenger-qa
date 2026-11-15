import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-account-service/profile-write.js';

const spec = defineScenario('PT.UAC.PRF.STRESS.001', {
  prepare: work.prepareStress,
  iteration: work.stressName,
});

export const options = spec.options;

export function setup() {
  return spec.prepare();
}

export default async function (data) {
  await spec.iteration(data);
}

export function handleSummary(data) {
  return spec.summary(data);
}
