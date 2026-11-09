import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-auth-service/qr.js';

const spec = defineScenario('PT.UAS.QR.LOAD.002', {
  prepare: work.preparePoll,
  iteration: work.poll,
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
