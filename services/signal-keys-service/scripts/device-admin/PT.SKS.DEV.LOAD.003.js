import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/signal-keys-service/devices.js';

const spec = defineScenario('PT.SKS.DEV.LOAD.003', {
  prepare: work.prepareLogout,
  iteration: work.logout,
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
