import { defineScenario } from '../../../../k6/lib/scenario.js';
import * as work from '../../../../k6/lib/work/register.js';

const spec = defineScenario('PT.SKS.REG.LOAD.001', {
  prepare: work.prepareLoad,
  iteration: work.load,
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
