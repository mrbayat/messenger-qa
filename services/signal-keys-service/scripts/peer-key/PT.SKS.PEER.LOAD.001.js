import { defineScenario } from '../../../../k6/lib/scenario.js';
import * as work from '../../../../k6/lib/work/peer.js';

const spec = defineScenario('PT.SKS.PEER.LOAD.001', {
  prepare: work.prepare,
  iteration: work.read,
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
