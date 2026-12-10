import * as Sentry from '@sentry/react-native';
import { Platform } from 'react-native';
import { sanitizeCrashEvent } from './sentry-event';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();

if (dsn && !__DEV__ && (Platform.OS === 'ios' || Platform.OS === 'android')) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || 'unknown',
    sendDefaultPii: false,
    enableNativeNagger: false,
    enableAutoSessionTracking: false,
    enableAutoPerformanceTracing: false,
    enableCaptureFailedRequests: false,
    enableLogs: false,
    tracesSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    maxBreadcrumbs: 0,
    enableNetworkBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    enableAutoBreadcrumbTracking: false,
    integrations: (integrations) => integrations.filter(
      ({ name }) => name !== 'Breadcrumbs' && name !== 'HttpContext',
    ),
    beforeSend: sanitizeCrashEvent,
  });
}
