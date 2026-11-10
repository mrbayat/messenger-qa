import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-blocked-service/block.js';

const spec = defineScenario('PT.UBS.BLK.LOAD.002', {
  prepare: work.prepareSame,
  iteration: work.loadSame,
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
