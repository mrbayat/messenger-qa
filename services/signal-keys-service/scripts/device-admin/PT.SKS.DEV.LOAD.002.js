import { defineScenario } from '../../../../k6/lib/scenario.js';
import * as work from '../../../../k6/lib/work/devices.js';

const spec = defineScenario('PT.SKS.DEV.LOAD.002', {
  prepare: work.prepareCache,
  iteration: work.cache,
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
