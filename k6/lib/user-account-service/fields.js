export function text(message, name) {
  if (!message || message[name] === undefined || message[name] === null) {
    return '';
  }
  return String(message[name]);
}

export function flag(message, name) {
  return Boolean(message) && message[name] === true;
}

export function sameProfile(message, expected) {
  return text(message, 'displayName') === expected.displayName
    && text(message, 'bio') === expected.bio
    && text(message, 'username') === '';
}

export function hiddenBio(message, displayName) {
  return text(message, 'displayName') === displayName
    && text(message, 'bio') === ''
    && text(message, 'username') === '';
}

export function sameName(message, displayName) {
  return text(message, 'displayName') === displayName;
}

export function samePrivacy(message, expected) {
  return text(message, 'lastSeenVisibility') === expected.lastSeenVisibility
    && text(message, 'profilePhotoVisibility') === expected.profilePhotoVisibility
    && text(message, 'statusVisibility') === expected.statusVisibility
    && flag(message, 'readReceiptsEnabled') === expected.readReceiptsEnabled
    && text(message, 'callsVisibility') === expected.callsVisibility
    && text(message, 'groupsVisibility') === expected.groupsVisibility
    && flag(message, 'twoStepVerificationPinEnabled') === expected.twoStepVerificationPinEnabled;
}

export function sameNotification(message, enabled) {
  return flag(message, 'pushNotificationsEnabled') === enabled;
}
