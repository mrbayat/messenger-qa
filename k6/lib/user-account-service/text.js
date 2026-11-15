const VISIBILITY = ['everyone', 'contacts', 'nobody'];

function bounded(value, min, max, label) {
  const runes = Array.from(value).length;
  if (runes < min || runes > max) {
    throw new Error(`${label} خارج از بازهٔ مجاز است`);
  }
  return value;
}

export function displayName(index, step) {
  return bounded(`n${index}s${step}`, 2, 64, 'نام نمایشی');
}

export function bioText(index, step) {
  return bounded(`b${index}s${step}`, 1, 300, 'بیو');
}

export const fixedPrivacy = {
  lastSeenVisibility: 'contacts',
  profilePhotoVisibility: 'everyone',
  statusVisibility: 'nobody',
  readReceiptsEnabled: true,
  callsVisibility: 'everyone',
  groupsVisibility: 'contacts',
  twoStepVerificationPinEnabled: false,
};

export function privacyBody(step) {
  return {
    lastSeenVisibility: VISIBILITY[step % VISIBILITY.length],
    profilePhotoVisibility: 'everyone',
    statusVisibility: 'contacts',
    readReceiptsEnabled: true,
    callsVisibility: 'nobody',
    groupsVisibility: 'everyone',
    twoStepVerificationPinEnabled: false,
  };
}

export function notificationEnabled(step) {
  return step % 2 === 0;
}
