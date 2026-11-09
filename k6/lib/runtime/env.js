function present(name) {
  const value = __ENV[name];
  if (value === undefined || value === '') {
    throw new Error(`متغیر محیطی ${name} خالی است`);
  }
  return value;
}

export function required(name) {
  return present(name);
}

export function optional(name) {
  const value = __ENV[name];
  if (value === undefined) {
    return '';
  }
  return value;
}

export function integer(name) {
  const raw = present(name);
  if (!/^-?\d+$/.test(raw)) {
    throw new Error(`متغیر محیطی ${name} باید عدد صحیح باشد`);
  }
  return Number(raw);
}

export function number(name) {
  const raw = present(name);
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`متغیر محیطی ${name} باید عدد باشد`);
  }
  return value;
}

export function flag(name) {
  const raw = present(name);
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`متغیر محیطی ${name} باید true یا false باشد`);
  }
  return raw === 'true';
}

export function prefix(id) {
  return id.replaceAll('.', '_');
}

export function scenarioInteger(id, suffix) {
  return integer(`${prefix(id)}_${suffix}`);
}

export function scenarioNumber(id, suffix) {
  return number(`${prefix(id)}_${suffix}`);
}

export function scenarioString(id, suffix) {
  return required(`${prefix(id)}_${suffix}`);
}
