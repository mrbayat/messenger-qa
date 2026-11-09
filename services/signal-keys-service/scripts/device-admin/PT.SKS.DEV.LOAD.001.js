import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/signal-keys-service/devices.js';

const spec = defineScenario('PT.SKS.DEV.LOAD.001', {
  prepare: work.prepareCount,
  iteration: work.count,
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
