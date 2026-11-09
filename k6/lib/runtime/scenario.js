import exec from 'k6/execution';
import { required } from './env.js';
import { correctnessFailed } from './metrics.js';
import { buildOptions } from './options.js';

export function defineScenario(id, hooks) {
  return {
    options: buildOptions(id),
    prepare() {
      correctnessFailed.add(0);
      return hooks.prepare(id);
    },
    iteration(data) {
      hooks.iteration(id, data);
    },
    summary(data) {
      const lines = [id];
      const metrics = data.metrics || {};
      for (const name of ['work_ok', 'work_failed', 'work_latency', 'work_timeout', 'wire_calls', 'correctness_failed']) {
        const metric = metrics[name];
        if (!metric) {
          continue;
        }
        const thresholds = metric.thresholds || {};
        const names = Object.keys(thresholds);
        if (names.length === 0) {
          lines.push(`${name} بدون آستانه`);
          continue;
        }
        for (const label of names) {
          lines.push(`${thresholds[label].ok ? 'قبول' : 'رد'} ${name} ${label}`);
        }
      }
      lines.push('اشباع را نمونه‌گیر جداگانه کنار همین اجرا می‌نویسد.');
      const text = `${lines.join('\n')}\n`;
      const file = `${required('SUMMARY_DIR')}/${id}.json`;
      return {
        stdout: text,
        [file]: JSON.stringify(data, null, 2),
      };
    },
  };
}

export function abortWave(reason) {
  exec.test.abort(reason);
}
