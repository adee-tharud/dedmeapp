import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeCrashEvent } from '../src/lib/sentry-event.ts';

test('crash reports retain release and stack data while stripping sensitive fields', () => {
  const privateValue = 'private-fixture';
  const debugImage = { type: 'sourcemap', code_file: 'app:///index.android.bundle', debug_id: 'test-id' };
  const hint = { attachments: [{ filename: 'example.txt', data: privateValue }] };
  const event = sanitizeCrashEvent({
    event_id: 'test-event',
    release: 'com.peartap.app@1.0.1+42',
    dist: '42',
    level: 'fatal',
    debug_meta: { images: [debugImage] },
    message: privateValue,
    user: { email: privateValue },
    request: { url: privateValue },
    breadcrumbs: [{ message: privateValue }],
    extra: { metadata: privateValue },
    contexts: { device: { id: privateValue, model: 'Device model' } },
    exception: {
      values: [{
        type: 'TypeError',
        value: privateValue,
        mechanism: { type: 'onerror', handled: false, data: { token: privateValue } },
        stacktrace: {
          frames: [{
            filename: `app:///index.android.bundle?${privateValue}`,
            function: 'renderScreen',
            lineno: 1,
            colno: 123,
            vars: { message: privateValue },
          }],
        },
      }],
    },
  }, hint);

  assert.equal(event.release, 'com.peartap.app@1.0.1+42');
  assert.equal(event.dist, '42');
  assert.equal(event.level, 'fatal');
  assert.deepEqual(event.debug_meta.images, [debugImage]);
  const [exception] = event.exception.values;
  assert.equal(exception.type, 'TypeError');
  assert.equal(exception.mechanism.handled, false);
  assert.equal(exception.stacktrace.frames[0].filename, 'app:///index.android.bundle');
  assert.equal(exception.stacktrace.frames[0].colno, 123);
  assert.doesNotMatch(JSON.stringify(event), /private-fixture/);
  assert.deepEqual(hint.attachments, []);
});

test('message-only events are dropped', () => {
  assert.equal(sanitizeCrashEvent({ message: 'private-fixture' }, {}), null);
});
