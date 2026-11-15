import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-account-service/privacy.js';

const spec = defineScenario('PT.UAC.PRV.LOAD.002', {
  prepare: work.prepareWrite,
  iteration: work.loadWrite,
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
