import { defineScenario } from '../../../../k6/lib/runtime/scenario.js';
import * as work from '../../../../k6/lib/user-auth-service/otp.js';

const spec = defineScenario('PT.UAS.OTP.LOAD.002', {
  prepare: work.prepareRepeat,
  iteration: work.repeat,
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
