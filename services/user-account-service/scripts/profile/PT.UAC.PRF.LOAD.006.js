import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-account-service/profile-write.js';

const spec = defineScenario('PT.UAC.PRF.LOAD.006', {
  prepare: work.prepare,
  iteration: work.loadBio,
});

export const options = spec.options;

export function setup() {
  return spec.prepare();
}

export default function (data) {
  spec.iteration(data);
}

export function handleSummary(data) {
  return spec.summary(data);
}
