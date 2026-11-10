import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-blocked-service/report.js';

const spec = defineScenario('PT.UBS.RPT.STRESS.001', {
  prepare: work.prepareStress,
  iteration: work.stress,
});

export const options = spec.options;

export function setup() {
  return spec.prepare();
}

export default async function (data) {
  await spec.iteration(data);
}

export function handleSummary(data) {
  return spec.summary(data);
}
