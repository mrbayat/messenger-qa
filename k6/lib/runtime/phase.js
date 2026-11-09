import exec from 'k6/execution';
import { scenarioInteger, scenarioString } from './env.js';

export function iterationStartedInSteady(id) {
  if (scenarioString(id, 'MODEL') === 'wave') {
    return true;
  }
  const rampMs = scenarioInteger(id, 'RAMP_SECONDS') * 1000;
  return Date.now() - exec.scenario.startTime >= rampMs;
}

export function vuIndex() {
  return exec.vu.idInTest - 1;
}

export function arrivalIndex() {
  return exec.scenario.iterationInTest;
}

export function vuIteration() {
  return exec.vu.iterationInScenario;
}
