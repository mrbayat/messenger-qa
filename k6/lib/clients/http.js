import http from 'k6/http';
import { required } from '../runtime/env.js';
import { wireCalls } from '../runtime/metrics.js';

export function gatewayBase() {
  return required('GATEWAY_BASE_URL').replace(/\/$/, '');
}

export function resetJar() {
  http.cookieJar().clear(gatewayBase());
}

function timeoutParams(extra, measured) {
  const params = Object.assign({ timeout: required('HTTP_TIMEOUT') }, extra || {});
  params.headers = Object.assign({}, params.headers || {});
  if (measured) {
    wireCalls.add(1);
  }
  return params;
}

function send(method, path, payload, extra, measured) {
  const params = timeoutParams(extra, measured);
  return http.request(method, `${gatewayBase()}${path}`, payload, params);
}

export function post(path, body, extra, measured) {
  const params = Object.assign({}, extra || {});
  params.headers = Object.assign({}, params.headers || {});
  let payload = null;
  if (body !== null && body !== undefined) {
    params.headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return send('POST', path, payload, params, measured);
}

export function put(path, body, extra, measured) {
  const params = Object.assign({}, extra || {});
  params.headers = Object.assign({}, params.headers || {});
  params.headers['Content-Type'] = 'application/json';
  return send('PUT', path, JSON.stringify(body), params, measured);
}

export function get(path, extra, measured) {
  return send('GET', path, null, extra, measured);
}

export function batch(method, path, payloads, paramsForIndex) {
  resetJar();
  const url = `${gatewayBase()}${path}`;
  const requests = payloads.map((payload, index) => {
    const params = Object.assign({ timeout: required('HTTP_TIMEOUT') }, paramsForIndex(index));
    params.headers = Object.assign({}, params.headers || {});
    let body = null;
    if (payload !== null && payload !== undefined) {
      params.headers['Content-Type'] = 'application/json';
      body = JSON.stringify(payload);
    }
    return [method, url, body, params];
  });
  wireCalls.add(requests.length);
  return http.batch(requests);
}

export function bearer(session) {
  return {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  };
}

export function bearerToken(token) {
  return {
    headers: { Authorization: `Bearer ${token}` },
  };
}

export function webCookies(session, names) {
  const cookies = {};
  const selected = names || ['accessToken', 'refreshToken'];
  for (const name of selected) {
    cookies[name] = session[name];
  }
  return { cookies };
}

export function bodyJson(res) {
  if (!res || res.body === undefined || res.body === null || res.body === '') {
    return null;
  }
  try {
    return res.json();
  } catch (error) {
    return null;
  }
}

export function timedOut(res) {
  if (!res) {
    return true;
  }
  if (res.status === 0) {
    return true;
  }
  const message = res.error ? String(res.error) : '';
  return message.toLowerCase().indexOf('timeout') !== -1;
}

export function dataEmpty(res) {
  const body = bodyJson(res);
  if (!body || body.data === null || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return false;
  }
  return Object.keys(body.data).length === 0;
}

export function emptyBody(res) {
  return Boolean(res) && (res.body === undefined || res.body === null || String(res.body).trim() === '');
}

function setCookieHeader(res) {
  if (!res || !res.headers) {
    return '';
  }
  const raw = res.headers['Set-Cookie'] || res.headers['set-cookie'] || '';
  if (Array.isArray(raw)) {
    return raw.join('\n');
  }
  return String(raw);
}

export function cookieValue(res, name) {
  const list = res && res.cookies ? res.cookies[name] : null;
  if (!list || !list.length || !list[0].value) {
    return '';
  }
  return list[0].value;
}

export function cookieCleared(res, name) {
  const list = res && res.cookies ? res.cookies[name] : null;
  if (list && list.length) {
    const cookie = list[0];
    if (cookie.maxAge !== undefined && cookie.maxAge !== null && Number(cookie.maxAge) < 0) {
      return true;
    }
    if (cookie.value === '') {
      return true;
    }
  }
  const raw = setCookieHeader(res);
  const cleared = new RegExp(`${name}=(?:;|$)`, 'i');
  const aged = new RegExp(`${name}=[^\\n]*max-age=-1`, 'i');
  return cleared.test(raw) || aged.test(raw);
}

export function snippet(res) {
  const text = res && res.body ? String(res.body) : '';
  return text.slice(0, 300);
}
