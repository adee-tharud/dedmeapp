// Auth feature — barrel export
// Consumers: import { useAuth, useProfile, signIn } from '@/features/auth'

export { AuthProvider, useAuth } from './AuthContext';

// Service functions (for callers that need to call directly, e.g. form handlers)
export {
  signUp,
  signIn,
  signOut,
  getAuthUser,
  verifyOtp,
  resendOtp,
  finishPendingSignup,
  requestPasswordReset,
  verifyPasswordResetOtp,
  completePasswordReset,
} from './auth.service';
export {
  getProfile,
  upsertProfile,
  updateProfile,
  getOnboardingStatus,
  completeMemberOnboarding,
} from './profile.service';
export type { OnboardingStatus } from './profile.service';
export {
  recordSessionStart,
  getSessionStartTime,
  isSessionExpired,
  clearSessionMetadata,
  setHasRegistered,
  getHasRegistered,
  getPendingSignup,
  savePendingSignup,
  clearPendingPasswordReset,
  setLastUserRole,
  getLastUserRole,
  ONE_MONTH_MS,
} from './session.service';

// Hooks (preferred for React components)
export {
  useProfile,
  useSignUp,
  useSignIn,
  useSignOut,
  useUpsertProfile,
  useUpdateProfile,
  profileKeys,
} from './auth.hooks';

// Schemas
export { signUpSchema, signInSchema, verifyOtpSchema, passwordResetRequestSchema, passwordResetSchema } from './auth.schema';
export type {
  PasswordResetInput,
  PasswordResetRequestInput,
  SignUpInput,
  SignInInput,
  VerifyOtpInput,
} from './auth.schema';
