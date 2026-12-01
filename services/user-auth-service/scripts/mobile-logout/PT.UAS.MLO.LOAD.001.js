import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-auth-service/logout.js';

const spec = defineScenario('PT.UAS.MLO.LOAD.001', {
  prepare: work.prepareMobile,
  iteration: work.mobile,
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
