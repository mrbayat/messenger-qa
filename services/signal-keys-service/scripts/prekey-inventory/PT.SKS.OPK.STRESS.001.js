import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/signal-keys-service/prekey.js';

const spec = defineScenario('PT.SKS.OPK.STRESS.001', {
  prepare: work.prepareStress,
  iteration: work.stress,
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
