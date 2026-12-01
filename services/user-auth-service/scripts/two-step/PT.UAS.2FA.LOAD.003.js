import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-auth-service/two-step.js';

const spec = defineScenario('PT.UAS.2FA.LOAD.003', {
  prepare: work.prepareVerify,
  iteration: work.verify,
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
