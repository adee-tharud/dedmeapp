// Notifications feature — barrel export
// Consumers: import { useRegisterPushToken } from '@/features/notifications'

export { useRegisterPushToken } from './notifications.hooks';
export {
  signOutWithPushHandoff,
  setupAndroidNotificationChannel,
} from './notifications.service';
