import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-account-service/profile-peer.js';

const spec = defineScenario('PT.UAC.PRF.LOAD.003', {
  prepare: work.prepareBlocked,
  iteration: work.loadBlocked,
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
