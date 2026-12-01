import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/messenger-app-config-service/client-config.js';

const spec = defineScenario('PT.MAC.CFG.LOAD.001', {
  prepare: work.prepare,
  iteration: work.fetchFull,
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
