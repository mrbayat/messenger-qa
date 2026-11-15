import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-account-service/profile-peer.js';

const spec = defineScenario('PT.UAC.PRF.LOAD.002', {
  prepare: work.prepareOther,
  iteration: work.loadOther,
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
