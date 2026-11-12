// Contacts / Caregivers feature — barrel export
// Consumers: import { useCaregivers, useSaveCaregiver, useCaregiverWatch, useAcceptCaregiverInvite } from '@/features/contacts'

export {
  saveCaregiver,
  getCaregivers,
  acceptCaregiverInvite,
  getCaregiverWatch,
  sendCaregiverInvite,
  cancelCaregiverInvite,
} from './caregivers.service';

export type {
  SaveCaregiverInput,
  WatchedPersonRow,
} from './caregivers.service';

export {
  useCaregivers,
  useSaveCaregiver,
  useCaregiverWatch,
  useAcceptCaregiverInvite,
  useResendCaregiverInvite,
  useCancelCaregiverInvite,
  caregiverKeys,
} from './caregivers.hooks';
