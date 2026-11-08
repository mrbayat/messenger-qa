import { defineScenario } from '../../../../k6/lib/scenario.js';
import * as work from '../../../../k6/lib/work/account.js';

const spec = defineScenario('PT.UAS.CHK.LOAD.001', {
  prepare: work.prepare,
  iteration: work.lookup,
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
