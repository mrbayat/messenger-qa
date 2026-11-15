import { invoke, requireOk } from '../clients/grpc.js';
import { text, sameProfile } from './fields.js';
import { GET_USER_PROFILE, UPDATE_BIO, UPDATE_DISPLAY_NAME } from './methods.js';
import { bioText, displayName } from './text.js';
import { waitUntil } from './witness.js';

export function seedProfile(session, index) {
  const expected = {
    displayName: displayName(index, 0),
    bio: bioText(index, 0),
  };
  requireOk(invoke(UPDATE_BIO, { bio: expected.bio }, session, false), `بیو ${index}`);
  waitUntil(
    GET_USER_PROFILE,
    {},
    session,
    (message) => text(message, 'bio') === expected.bio,
    `بیو ${index}`,
  );
  requireOk(
    invoke(UPDATE_DISPLAY_NAME, { displayName: expected.displayName }, session, false),
    `نام ${index}`,
  );
  waitUntil(
    GET_USER_PROFILE,
    {},
    session,
    (message) => sameProfile(message, expected),
    `پروفایل ${index}`,
  );
  return expected;
}

export function seedName(session, index) {
  const name = displayName(index, 0);
  requireOk(invoke(UPDATE_DISPLAY_NAME, { displayName: name }, session, false), `نام ${index}`);
  waitUntil(
    GET_USER_PROFILE,
    {},
    session,
    (message) => text(message, 'displayName') === name,
    `نام ${index}`,
  );
  return name;
}
