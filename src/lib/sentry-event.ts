import type { ReactNativeOptions } from '@sentry/react-native';

const ERROR_TYPES = new Set([
  'AggregateError', 'Error', 'EvalError', 'RangeError',
  'ReferenceError', 'SyntaxError', 'TypeError', 'URIError',
]);

export const sanitizeCrashEvent: NonNullable<ReactNativeOptions['beforeSend']> = (event, hint) => {
  const exceptions = event.exception?.values;
  if (!exceptions?.length) return null;

  // Exception messages, request data, and attachments can contain private app data.
  // Keep the fields needed to group crashes and resolve their stack frames.
  hint.attachments = [];
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    dist: event.dist,
    debug_meta: event.debug_meta,
    tags: { 'event.origin': 'javascript', 'event.environment': 'javascript' },
    contexts: {
      device: { model: event.contexts?.device?.model },
      os: { name: event.contexts?.os?.name, version: event.contexts?.os?.version },
    },
    exception: {
      values: exceptions.map(({ type, mechanism, stacktrace }) => ({
        type: type && ERROR_TYPES.has(type) ? type : 'Error',
        value: 'JavaScript exception',
        mechanism: mechanism && {
          type: mechanism.type,
          handled: mechanism.handled,
        },
        stacktrace: stacktrace && {
          frames: stacktrace.frames?.map((frame) => ({
            filename: frame.filename?.split(/[?#]/, 1)[0],
            abs_path: frame.abs_path?.split(/[?#]/, 1)[0],
            function: frame.function,
            lineno: frame.lineno,
            colno: frame.colno,
            in_app: frame.in_app,
            debug_id: frame.debug_id,
          })),
        },
      })),
    },
  };
};
