import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
async function moduleAt(path,modules={},jsx=ts.JsxEmit.React) {
 const source=await readFile(new URL('../'+path,import.meta.url),'utf8');
 const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx,esModuleInterop:true}}).outputText;
 const sandbox={exports:{},require:name=>name in modules?modules[name]:require(name),console,Date,Error,setTimeout,clearTimeout,setInterval:(...args)=>setInterval(...args).unref(),clearInterval};
 vm.runInNewContext(output,sandbox);return sandbox.exports;
}
const {useDraftStore}=await moduleAt('src/features/messages/messages.draft.store.ts');
const store=useDraftStore;
const caregiverEmail = await moduleAt('src/features/contacts/caregiver-email.ts');

test('the caregiver watch and welfare detail use the same server-resolved check-in state', async () => {
 const queries = [];
 let state = 'pending';
 let rpcError;
 const supabase = {
  from(table) {
   assert.equal(table, 'caregivers');
   return { select: () => ({ eq: () => ({ eq: () => ({ order: async () => ({
    data: [{ id: 'link', user_id: 'member' }], error: null,
   }) }) }) }) };
  },
  async rpc(name, args) {
   assert.equal(name, 'caregiver_welfare_status');
   queries.push(JSON.parse(JSON.stringify(args)));
   return { data: [{ monitored_user_id: 'member', monitored_person_name: 'Member',
    frequency_days: 1, last_check_in_at: '2026-12-18T10:00:00Z', state,
    escalation_event_id: 'event', confirmation_id: 'confirmation',
    deadline_at: '2026-12-19T10:00:00Z', confirmation_created_at: '2026-12-17T10:00:00Z' }], error: rpcError };
  },
 };
 const welfare = await moduleAt('src/features/welfare-check/welfare-check.service.ts', { '@/lib/supabase': { supabase } });
 const contacts = await moduleAt('src/features/contacts/caregivers.service.ts', {
  './caregiver-email': caregiverEmail,
  '@/lib/supabase': { supabase }, '@/features/limits/account-limits': {},
  '@/features/welfare-check/welfare-check.service': welfare,
 });
 assert.equal((await contacts.getCaregiverWatch('caregiver'))[0].hasPendingWelfareCheck, true);
 assert.equal((await welfare.getPendingWelfareCheck('member', 'caregiver', 'event')).confirmation.id, 'confirmation');
 assert.deepEqual(queries.at(-1), { p_monitored_user_id: 'member', p_escalation_event_id: 'event' });
 state = 'checked_in';
 const watched = (await contacts.getCaregiverWatch('caregiver'))[0];
 assert.equal(watched.hasPendingWelfareCheck, false);
 assert.equal(watched.lastCheckInAt, '2026-12-18T10:00:00Z');
 const detail = await welfare.getPendingWelfareCheck('member', 'caregiver', 'event');
 assert.equal(detail.state, 'checked_in');
 assert.equal(detail.confirmation, null);
 rpcError = { message: 'offline' };
 await assert.rejects(contacts.getCaregiverWatch('caregiver'), /offline/);
 await assert.rejects(welfare.getPendingWelfareCheck('member', 'caregiver', 'event'), /offline/);
});

test('draft account binding purges recipient/plaintext on sign-out, identity switch and same-account relogin',()=>{
 store.getState().bindToUser('a');store.getState().setRecipient('Private','private@example.test','123');store.getState().setBody('Private letter');
 const generation=store.getState().generation;
 store.getState().bindToUser('a');assert.equal(store.getState().body,'Private letter');
 store.getState().bindToUser('b');assert.equal(store.getState().body,'');assert.equal(store.getState().recipientEmail,'');
 assert.ok(store.getState().generation>generation);
 store.getState().setBody('Another letter');store.getState().bindToUser(null);store.getState().bindToUser('b');assert.equal(store.getState().body,'');
});

test('in-flight composer stops after account switch and cannot repopulate caches or activate the draft',async()=>{
 let resolveCreate;const calls=[];
 const service={countStoredMessages:async()=>0,createMessage:()=>new Promise(resolve=>{resolveCreate=resolve;}),activateMessage:async()=>calls.push('activate'),fetchMessage:async()=>({status:'active'}),messageKeys:{count:id=>['count',id],detail:(id,userId)=>['detail',userId,id],byUser:id=>['messages',id]}};
 const qc={setQueryData:(...args)=>calls.push(['cache',...args]),invalidateQueries:async()=>{}};
 const hooks=await moduleAt('src/features/messages/useSaveAndActivateMessage.ts',{
  react:{useRef:()=>({current:null}),useState:()=>[null,()=>{}]},'@tanstack/react-query':{useMutation:config=>config,useQueryClient:()=>qc},
  './messages.service':service,'./messages.draft.store':{useDraftStore:store},'@/features/limits/account-limits':{ACCOUNT_LIMITS:{secretMessages:2},AccountLimitError:Error},
 });
 store.getState().bindToUser('a');
 const config=hooks.useSaveAndActivateMessage('a');const pending=config.mutationFn({body:'secret'});
 await new Promise(resolve=>setTimeout(resolve,0));assert.ok(resolveCreate);
 calls.length=0;store.getState().bindToUser('b');resolveCreate({id:'saved-under-a'});
 await assert.rejects(pending,/account changed/);assert.deepEqual(calls,[]);
 config.onSuccess({id:'saved-under-a'});assert.deepEqual(calls,[]);
});

test('reset context is email/attempt bound, rejects old formats, clears all secrets, and propagates storage failure',async()=>{
 const values=new Map();let fail=false;
 const storage={setItemAsync:async(k,v)=>{if(fail)throw Error('storage unavailable');values.set(k,v);},getItemAsync:async k=>values.get(k)??null,deleteItemAsync:async k=>{values.delete(k);}};
 const session=await moduleAt('src/features/auth/session.service.ts',{'expo-secure-store':storage});
 const challenge='a'.repeat(64),grant='b'.repeat(64);
 await session.savePasswordResetChallenge(' User@Example.test ',challenge);
 assert.equal(await session.getPasswordResetChallenge('user@example.test'),challenge);
 await session.savePendingPasswordReset('user@example.test',challenge,grant);
 const pending=await session.getPendingPasswordReset('user@example.test');assert.equal(pending.challenge,challenge);assert.equal(pending.grant,grant);
 assert.equal(await session.getPendingPasswordReset('other@example.test'),null);
 values.set('deadme_pending_password_reset_v1',JSON.stringify({email:'user@example.test',grant,verifiedAt:Date.now()}));
 await session.clearPendingPasswordReset();assert.equal(values.size,0);
 fail=true;await assert.rejects(session.savePasswordResetChallenge('user@example.test',challenge),/storage unavailable/);
 await assert.rejects(session.savePendingPasswordReset('user@example.test',challenge,grant),/storage unavailable/);
 fail=false;values.set('msg_key_user','secret-key');values.set('deadme_last_checkin_user','private-time');
 await session.clearDeletedAccountStorage('user');assert.equal(values.size,0);
});

test('signup resend cooldown uses the original send time and expires at the configured boundary', async () => {
 const { resendSecondsLeft, signupCodeHasExpired, SIGNUP_CODE_TTL_MS } = await moduleAt('src/features/auth/signup-verification.ts');
 const config = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
 assert.equal(Number(config.match(/^otp_expiry = (\d+)$/m)[1]) * 1000, SIGNUP_CODE_TTL_MS);
 const sentAt = 10_000;
 assert.equal(resendSecondsLeft(sentAt, sentAt + 48_000), 12);
 assert.equal(resendSecondsLeft(sentAt, sentAt + 59_999), 1);
 assert.equal(resendSecondsLeft(sentAt, sentAt + 60_000), 0);
 assert.equal(resendSecondsLeft(null, sentAt), 0);
 assert.equal(signupCodeHasExpired(sentAt, sentAt + SIGNUP_CODE_TTL_MS - 1), false);
 assert.equal(signupCodeHasExpired(sentAt, sentAt + SIGNUP_CODE_TTL_MS), true);
});

test('signup screen resumes a matching email and carries the edited name without creating another account', async () => {
 const state = [], effects = [];
 let cursor = 0, route, saved;
 const original = { email: 'pending@example.test', userId: 'pending-user', requestedAt: Date.now() - 120_000 };
 const values = new Proxy({}, { get: () => 1 });
 const react = {
  createElement: (_, props, ...children) => ({ props: { ...props, children } }),
  useState(initial) {
   const slot = cursor++;
   if (!(slot in state)) state[slot] = initial;
   return [state[slot], value => { state[slot] = value; }];
  },
  useRef(value) {
   const slot = cursor++;
   return state[slot] ?? (state[slot] = { current: value });
  },
  useCallback: fn => fn,
  useEffect: fn => effects.push(fn),
 };
 const schema = await moduleAt('src/features/auth/auth.schema.ts');
 const { default: Signup } = await moduleAt('src/app/(auth)/index.tsx', {
  react,
  'react-native': { StyleSheet: { create: value => value }, Platform: { OS: 'ios' } },
  'expo-router': { router: { push: value => { route = value; } }, useFocusEffect() {} },
  'react-native-safe-area-context': {}, 'react-native-svg': {}, '../../components/ui/Input': {},
  '@/components/ui/ButtonSpinner': { ButtonSpinner: () => null },
  '../../theme/tokens': { colors: { brand: values, grey: values }, fontSizes: values, fontWeights: values, radii: values, spacing: values },
  '@/features/auth/AuthLegalNotice': { AuthLegalNotice: () => null },
  '@/features/auth/useTurnstile': { useTurnstile: () => ({
   requestCaptchaToken: async () => assert.fail('A resumed signup should go directly to email verification'),
   turnstileChallenge: null,
  }) },
  '@/features/auth': {
   ...schema, useAuth: () => ({}), getPendingSignup: async email => email === original.email ? original : null,
   savePendingSignup: async value => { saved = value; },
   signUp: async () => { assert.fail('A resumed signup must preserve the original account and code'); },
  },
 });
 const render = () => { cursor = 0; return Signup(); };
 function find(element, property, value) {
  if (!element?.props) return undefined;
  if (element.props[property] === value) return element.props;
  for (const child of element.props.children.flat()) {
   const match = find(child, property, value);
   if (match) return match;
  }
 }
 find(render(), 'label', 'Email').onChangeText('  PENDING@example.test ');
 render();
 effects.at(-1)();
 await Promise.resolve();
 const resume = render();
 assert.equal(find(resume, 'label', 'Password'), undefined);
 find(resume, 'label', 'Name (optional)').onChangeText('  Updated Name  ');
 await find(render(), 'accessibilityLabel', 'Continue verification').onPress();
 assert.equal(saved.editedName, 'Updated Name');
 assert.equal(saved.requestedAt, original.requestedAt);
 assert.equal(route.pathname, '/(auth)/verify-otp');
 assert.equal(route.params.userId, original.userId);
 assert.equal(route.params.resumed, '1');
});

test('Turnstile tokens travel only with the Supabase auth request that uses them', async () => {
 const requests = [];
 const record = method => async payload => {
  requests.push([method, payload]);
  return { data: {}, error: null };
 };
 const auth = await moduleAt('src/features/auth/auth.service.ts', {
  '@/lib/supabase': { supabase: { auth: {
   signInWithPassword: record('signIn'), signUp: record('signUp'), resend: record('resend'),
  } } },
  './session.service': { getPendingSignup: async () => null },
  './profile.service': {},
  '@/features/notifications': {},
  '@/features/messages/messages.draft.store': {},
  '@/lib/queryClient': {},
 });
 const email = 'member@example.test', password = 'secret-password';
 await auth.signIn({ email, password, captchaToken: 'login-token' });
 await auth.signUp({ name: ' Member ', email, password, captchaToken: 'signup-token' });
 await auth.resendOtp(email, 'resend-token');
 await auth.signIn({ email, password });
 assert.deepEqual(JSON.parse(JSON.stringify(requests)), [
  ['signIn', { email, password, options: { captchaToken: 'login-token' } }],
  ['signUp', { email, password, options: { data: { name: 'Member' }, captchaToken: 'signup-token' } }],
  ['resend', { type: 'signup', email, options: { captchaToken: 'resend-token' } }],
  ['signIn', { email, password }],
 ]);
});

test('initial password recovery and resends use fresh CAPTCHA tokens and preserve a throttled challenge', async () => {
 const requests = [], saved = [], routes = [];
 const email = 'member@example.test';
 let throttle = false, captchaAttempts = 0, cancel = true;
 const auth = await moduleAt('src/features/auth/auth.service.ts', {
  '@/lib/supabase': { supabase: { functions: { invoke: async (name, options) => {
   requests.push([name, JSON.parse(JSON.stringify(options.body))]);
   if (throttle) return { error: { context: { json: async () => ({ error: 'Too many requests' }) } } };
   return { data: { challenge: requests.length.toString(16).padStart(64, '0') } };
  } } } },
  './session.service': { savePasswordResetChallenge: async (address, challenge) => saved.push([address, challenge]) },
  './profile.service': {}, '@/features/notifications': {}, '@/features/messages/messages.draft.store': {}, '@/lib/queryClient': {},
 });
 await assert.rejects(auth.requestPasswordReset({ email }), /Security check/);
 assert.deepEqual(requests, []);
 const state = [];
 let cursor = 0;
 const react = {
  createElement: (_, props, ...children) => ({ props: { ...props, children } }),
  useState(initial) {
   const slot = cursor++;
   if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
   return [state[slot], value => { state[slot] = value; }];
  },
  useRef(value) { const slot = cursor++; return state[slot] ?? (state[slot] = { current: value }); },
  useEffect() {}, useCallback: fn => fn,
 };
 const theme = new Proxy({}, { get: (_, key) => key === Symbol.toPrimitive ? () => 1 : theme });
 const schema = await moduleAt('src/features/auth/auth.schema.ts');
 const common = {
  react,
  'react-native': { StyleSheet: { create: value => value }, Platform: { OS: 'android' }, Dimensions: { get: () => ({ width: 400 }) }, Animated: { Value: class {} } },
  'expo-router': { router: { push: route => routes.push(JSON.parse(JSON.stringify(route))) }, useLocalSearchParams: () => ({ context: 'recovery', email }) },
  'react-native-safe-area-context': {}, 'react-native-svg': {}, '../../components/ui/Input': {},
  '@/components/ui/ButtonSpinner': { ButtonSpinner: () => null },
  '../../theme/tokens': { colors: theme, fontSizes: theme, fontWeights: theme, radii: theme, spacing: theme },
  '@/features/auth/AuthLegalNotice': {}, '@/features/auth': { ...schema, ...auth, useAuth: () => ({}) },
  '@/features/auth/useTurnstile': { useTurnstile: () => ({ turnstileChallenge: null, requestCaptchaToken: async () => {
   captchaAttempts++;
   if (cancel) throw new Error('Security check canceled');
   return `captcha-${captchaAttempts}`;
  } }) },
 };
 const { default: SignIn } = await moduleAt('src/app/(auth)/sign-in.tsx', { ...common, '../../../assets/visual-story.jpg': 1 });
 const render = Screen => { cursor = 0; return Screen(); };
 function find(element, property, value) {
  if (!element?.props) return undefined;
  if (element.props[property] === value) return element.props;
  for (const child of element.props.children.flat()) {
   const found = find(child, property, value);
   if (found) return found;
  }
 }
 find(render(SignIn), 'label', 'Email').onChangeText(email);
 await find(render(SignIn), 'accessibilityLabel', 'Forgot password').onPress();
 assert.deepEqual(requests, []);
 assert.deepEqual(routes, []);
 cancel = false;
 await find(render(SignIn), 'accessibilityLabel', 'Forgot password').onPress();
 assert.equal(routes.at(-1).params.context, 'recovery');
 assert.equal(saved.length, 1);

 state.length = 0;
 const { default: VerifyOtp } = await moduleAt('src/app/(auth)/verify-otp.tsx', {
  ...common,
  '@/features/auth/signup-verification': await moduleAt('src/features/auth/signup-verification.ts'),
 });
 render(VerifyOtp);
 state[7] = Date.now() - 61_000; // requestedAt
 state[8] = Date.now();
 throttle = true;
 await find(render(VerifyOtp), 'accessibilityLabel', 'Resend verification code').onPress();
 assert.equal(saved.length, 1); // keep the challenge from the previous email
 throttle = false;
 await find(render(VerifyOtp), 'accessibilityLabel', 'Resend verification code').onPress();
 assert.equal(saved.length, 2);
 assert.deepEqual(requests, [
  ['request-password-reset', { email, captchaToken: 'captcha-2' }],
  ['request-password-reset', { email, captchaToken: 'captcha-3' }],
  ['request-password-reset', { email, captchaToken: 'captcha-4' }],
 ]);
});

test('account deletion waits for a fresh Turnstile token and forwards it for both deletion methods', async () => {
 const requests = [], routes = [], state = [];
 let cursor = 0, challenge, challengeCount = 0;
 let deletionError = null;
 const user = { id: 'current-account' };
 const auth = await moduleAt('src/features/auth/auth.service.ts', {
  '@/lib/supabase': { supabase: {
   auth: { getUser: async () => ({ data: { user } }), signOut: async () => ({}) },
   functions: { invoke: async (name, request) => {
    requests.push([name, JSON.parse(JSON.stringify(request))]);
    return deletionError ? { error: deletionError } : { data: { deleted: true } };
   } },
  } },
  './session.service': { clearDeletedAccountStorage: async () => {} },
  './profile.service': {}, '@/features/notifications': {},
  '@/features/messages/messages.draft.store': { useDraftStore: { getState: () => ({ bindToUser() {} }) } },
  '@/lib/queryClient': { queryClient: { cancelQueries: async () => {}, clear() {} } },
 });
 const jsx = (type, props) => ({ type, props });
 const { AccountDeletionForm } = await moduleAt('src/features/auth/AccountDeletionForm.tsx', {
  react: {
   useState(initial) {
    const slot = cursor++;
    if (!(slot in state)) state[slot] = initial;
    return [state[slot], value => { state[slot] = value; }];
   },
   useRef(value) {
    const slot = cursor++;
    return state[slot] ?? (state[slot] = { current: value });
   },
  },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'react-native': { Alert: { alert: () => assert.fail('Unexpected cleanup error') } },
  'expo-router': { router: { replace: route => routes.push(route) } },
  '@/components/ui/Input': {}, '@/components/ui/Button': {}, '@/theme/tokens': { colors: {} },
  './auth.service': auth,
  './useTurnstile': { useTurnstile: () => ({
   turnstileChallenge: jsx('challenge', {}),
   requestCaptchaToken: () => {
    challengeCount++;
    return new Promise((resolve, reject) => { challenge = { resolve, reject }; });
   },
  }) },
 }, ts.JsxEmit.ReactJSX);
 const render = props => { cursor = 0; return AccountDeletionForm(props); };
 const find = (element, label) => {
  if (!element?.props) return undefined;
  if (element.props.label === label) return element.props;
  for (const child of [element.props.children].flat()) {
   const found = find(child, label);
   if (found) return found;
  }
 };
 const press = props => {
  find(render(props), 'Current password').onChangeText('current-password');
  const button = find(render(props), 'Permanently delete account');
  button.onPress();
  button.onPress(); // rapid duplicate presses must share a single attempt
 };
 const settle = () => new Promise(resolve => setImmediate(resolve));
 press({});
 assert.equal(challengeCount, 1);
 assert.deepEqual(requests, []);
 challenge.reject(new Error('Security check canceled.'));
 await settle();
 assert.deepEqual(requests, []);
 assert.deepEqual(routes, []);

 deletionError = { context: { json: async () => ({ error: 'Incorrect password' }) } };
 press({});
 challenge.resolve('first-token');
 await settle();
 assert.deepEqual(routes, []);

 deletionError = null;
 press({});
 challenge.resolve('retry-token');
 await settle();
 assert.deepEqual(routes, ['/(auth)/sign-in']);

 let unfinishedDeleted = false;
 const unfinishedAccount = { id: user.id, email: 'member@example.test', onDeleted: () => { unfinishedDeleted = true; } };
 press({ unfinishedAccount });
 challenge.resolve('unfinished-token');
 await settle();
 assert.equal(unfinishedDeleted, true);
 assert.equal(challengeCount, 4);
 assert.deepEqual(requests, [
  ['delete-account', { method: 'POST', body: { password: 'current-password', captchaToken: 'first-token' } }],
  ['delete-account', { method: 'POST', body: { password: 'current-password', captchaToken: 'retry-token' } }],
  ['delete-account', { method: 'DELETE', body: { password: 'current-password', unfinishedAccountId: user.id, captchaToken: 'unfinished-token' } }],
 ]);
});

test('the invite screen recovers from the wrong email and retries the same code under the new account', async () => {
 const code = 'bcb6cb2b-04c0-49fa-a09c-cde4f230f138';
 const calls = [];
 const auth = {
  user: { id: 'wrong', email: 'wrong@example.test' }, onboardingStatus: 'incomplete', userRole: 'user',
  pendingCaregiverInvite: null,
  setPendingCaregiverInvite(value) { auth.pendingCaregiverInvite = value; },
  refreshUserRole: async () => 'caregiver', refreshOnboardingStatus: async () => 'complete',
 };
 const { CaregiverInviteEmailMismatchError, acceptCaregiverInvite } = await moduleAt('src/features/contacts/caregivers.service.ts', {
  './caregiver-email': caregiverEmail,
  '@/features/limits/account-limits': {},
  '@/features/welfare-check/welfare-check.service': {},
  '@/lib/supabase': { supabase: { rpc: async (_name, { token_input, caregiver_id }) => {
   calls.push([token_input, caregiver_id]);
   return caregiver_id === 'right'
    ? { data: { caregiver_user_id: caregiver_id } }
    : { error: { message: 'Sign in with the verified email address this invitation was sent to.' } };
  } } },
 });
 const state = [];
 let cursor = 0;
 let failSwitch = true;
 const theme = new Proxy({}, { get: (_, key) => key === Symbol.toPrimitive ? () => 1 : theme });
 const { default: Screen } = await moduleAt('src/app/(onboarding)/caregiver-join.tsx', {
  react: {
   createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
   useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = initial;
    return [state[index], value => { state[index] = value; }];
   },
   useCallback: fn => fn,
  },
  'react-native': { StyleSheet: { create: value => value }, Platform: { OS: 'android' } },
  'expo-router': { router: { replace: href => calls.push(href) }, useFocusEffect() {} },
  'react-native-safe-area-context': {}, '@expo/vector-icons': {}, '@/components/common': {},
  '@/components/ui/Input': {}, '@/components/ui/Button': {}, '@/theme/tokens': theme,
  '@/features/auth/AuthContext': { useAuth: () => auth },
  '@/features/auth/AccountDeletionForm': {},
  '@/features/auth/auth.service': { signOut: async scope => {
   assert.equal(scope, 'local');
   if (failSwitch) throw new Error('Offline');
  } },
  '@/features/contacts/caregivers.service': { CaregiverInviteEmailMismatchError },
  '@/features/contacts': { useAcceptCaregiverInvite: id => ({ mutateAsync: value => acceptCaregiverInvite(value, id) }) },
 });
 const render = () => { cursor = 0; return Screen().type(); };
 function find(element, value) {
  if (!element?.props) return undefined;
  if (element.props.label === value || element.props.children.includes(value)) return element.props;
  for (const child of element.props.children.flat()) {
   const match = find(child, value);
   if (match) return match;
  }
 }
 const press = async label => {
  find(render(), label).onPress();
  await new Promise(resolve => setImmediate(resolve));
 };
 find(render(), 'Invite code').onChangeText(code);
 await press('Link My Account');
 assert.ok(find(render(), 'Use a different email'));
 assert.ok(find(render(), 'Delete this unfinished account'));
 await press('Use a different email');
 assert.equal(auth.pendingCaregiverInvite, null);
 assert.ok(find(render(), 'Could not sign out. Please try again.'));
 assert.deepEqual(calls, [[code, 'wrong']]);

 failSwitch = false;
 await press('Use a different email');
 assert.equal(auth.pendingCaregiverInvite, code);
 assert.equal(calls.at(-1), '/(auth)/sign-in');
 auth.user = { id: 'right', email: 'right@example.test' };
 state.length = 0;
 assert.equal(find(render(), 'Invite code').value, code);
 await press('Link My Account');
 assert.equal(auth.pendingCaregiverInvite, null);
 assert.deepEqual(calls.slice(-2), [[code, 'right'], '/(tabs)/caregiver-home']);
});

test('resumed signup keeps the latest name through resend, verification and a failed profile write', async () => {
 const values = new Map();
 const storage = {
  setItemAsync: async (key, value) => { values.set(key, value); },
  getItemAsync: async key => values.get(key) ?? null,
  deleteItemAsync: async key => { values.delete(key); },
 };
 const session = await moduleAt('src/features/auth/session.service.ts', { 'expo-secure-store': storage });
 const email = 'pending@example.test';
 const userId = 'pending-user';
 const requestedAt = Date.now() - 11 * 60_000;
 values.set('deadme_pending_signup_v1', JSON.stringify({ email, userId, requestedAt }));
 assert.equal(await session.getPendingSignup('other@example.test'), null);
 const original = await session.getPendingSignup(email);
 assert.equal(original.requestedAt, requestedAt);
 await session.savePendingSignup({ ...original, editedName: 'Updated Name' });
 assert.equal((await session.getPendingSignup(email)).requestedAt, requestedAt);

 const calls = [];
 let user = { id: userId, email, user_metadata: { name: 'Original Name' } };
 let profileName = 'Original Name';
 let failResend = true;
 let failProfile = true;
 const auth = await moduleAt('src/features/auth/auth.service.ts', {
  '@/lib/supabase': { supabase: { auth: {
   getUser: async () => ({ data: { user }, error: null }),
   resend: async ({ type, email: recipient }) => {
    calls.push(['resend', type, recipient]);
    return { error: failResend ? new Error('Rate limited') : null };
   },
   verifyOtp: async () => {
    calls.push(['verify']);
    user = { ...user, email_confirmed_at: new Date().toISOString() };
    return { data: { session: { user } }, error: null };
   },
   updateUser: async ({ data }) => {
    calls.push(['auth-name', data.name]);
    user = { ...user, user_metadata: data };
    return { data: { user }, error: null };
   },
  } } },
  './session.service': session,
  './profile.service': { updateProfile: async (id, { name }) => {
   assert.equal(id, userId);
   calls.push(['profile-name', name]);
   if (failProfile) throw new Error('Profile unavailable');
   profileName = name;
  } },
  '@/features/notifications': {},
  '@/features/messages/messages.draft.store': {},
  '@/lib/queryClient': {},
 });

 await assert.rejects(auth.finishPendingSignup(userId, email), /account you verified/);
 assert.deepEqual(calls, []);
 await assert.rejects(auth.resendOtp(email), /Rate limited/);
 assert.equal((await session.getPendingSignup(email)).requestedAt, requestedAt);
 failResend = false;
 const newSendTime = await auth.resendOtp(email);
 assert.equal((await session.getPendingSignup(email)).requestedAt, newSendTime);
 await auth.verifyOtp({ email, token: '123456', type: 'signup' });
 assert.equal((await session.getPendingSignup(email)).editedName, 'Updated Name');
 await auth.finishPendingSignup('other-user', email);
 assert.equal(user.user_metadata.name, 'Original Name');
 await assert.rejects(auth.finishPendingSignup(userId, email), /Profile unavailable/);
 assert.equal((await session.getPendingSignup(email)).editedName, 'Updated Name');
 assert.equal(user.user_metadata.name, 'Updated Name');
 assert.equal(profileName, 'Original Name');
 failProfile = false;
 await auth.finishPendingSignup(userId, email);
 assert.equal(profileName, 'Updated Name');
 assert.equal(await session.getPendingSignup(email), null);
 assert.deepEqual(calls.map(([operation]) => operation), ['resend', 'resend', 'verify', 'auth-name', 'profile-name', 'profile-name']);
});

test('pending-deletion sessions route to their retry screen and cannot enter onboarding or message links',async()=>{
 const {getAuthRedirect}=await import('../src/features/auth/navigation.utils.ts');
 for(const segment of ['message','(tabs)','(onboarding)','(auth)']) assert.equal(getAuthRedirect({authenticated:true,isLoading:false,onboardingStatus:'pending_deletion',userRole:'user',hasRegistered:true,segment}),'/account-deletion');
 assert.equal(getAuthRedirect({authenticated:true,isLoading:false,onboardingStatus:'pending_deletion',userRole:'user',hasRegistered:true,segment:'account-deletion'}),null);
 assert.equal(getAuthRedirect({authenticated:false,isLoading:false,onboardingStatus:null,userRole:null,hasRegistered:true,segment:'account-deletion'}),'/(auth)/sign-in');
});

test('a Stage 3 signal clears private state and locally signs out; a fresh sign-in can return', async () => {
 const effects = [], state = [], listeners = {}, scopes = [];
 let index = 0, listener, safetySignal, allowed = true, offline = false, reads = 0, cleared = 0;
 let currentSession = null;
 const noop = async () => {};
 const react = { createContext:()=>({Provider:()=>null}), useContext:()=>({}), useEffect:fn=>effects.push(fn),
  useState:initial=>{const slot=index++;state[slot]=initial;return[initial,v=>{state[slot]=typeof v==='function'?v(state[slot]):v;}];},createElement:()=>null };
 const supabase = {
  auth: {
   onAuthStateChange: fn => { listener=fn; return { data:{ subscription:{ unsubscribe(){} } } }; },
   getSession: async()=>({data:{session:currentSession}}),
   signOut: async ({scope}) => { scopes.push(scope);currentSession=null;listener('SIGNED_OUT',null);return {error:null}; },
  },
  rpc: async name => { assert.equal(name,'safety_session_allowed'); return offline ? {data:null,error:{message:'offline'}} : {data:allowed,error:null}; },
  channel:()=>({on(_event, _filter, callback){ safetySignal=callback;return this; }, subscribe(){return this;}}), removeChannel:noop,
  from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{monitoring_enabled:true},error:null})}),
 };
 const metadata={recordSessionStart:noop,getSessionStartTime:async()=>Date.now(),isSessionExpired:async()=>false,clearSessionMetadata:noop,setHasRegistered:noop,getHasRegistered:async()=>true,setLastUserRole:noop};
 const auth=await moduleAt('src/features/auth/AuthContext.tsx', {
  react,'react-native':{AppState:{currentState:'active',addEventListener:(name,fn)=>{listeners[name]=fn;return{remove(){}};}}},'@/lib/supabase':{supabase},'./session.service':metadata,
  './profile.service':{getOnboardingStatus:async()=>{reads++;return 'complete';},syncProfileTimeZone:noop},
  '@/features/checkin':{getCachedCheckIn:async()=>null,checkInKeys:{latest:id=>['checkins',id]}},
  '@/lib/queryClient':{queryClient:{clear(){cleared++;},cancelQueries:noop,setQueryData(){}}},
  '@/features/notifications':{signOutWithPushHandoff:(_id,signOut)=>signOut()},'@/features/messages/messages.draft.store':{useDraftStore:store},
  '@/features/messages/vault.service':{lockVault:()=>store.getState().reset()},
 });
 auth.AuthProvider({children:null});const cleanup=effects[0]();
 const flush=()=>new Promise(resolve=>setTimeout(resolve,10));
 try {
  currentSession={user:{id:'member'},access_token:'old'};listener('SIGNED_IN',currentSession);await flush();
  assert.equal(state[0].user.id,'member');assert.equal(state[1],false);
  // Foreground access must fail closed when the server cannot be reached.
  offline=true;listeners.change('background');assert.equal(state[1],true);
  const readsBefore=reads;listeners.change('active');await flush();
  assert.equal(state[1],true);assert.equal(state[2],true);assert.equal(reads,readsBefore);
  offline=false;listeners.change('active');await flush();assert.equal(state[1],false);
  store.getState().setBody('Private message');const previousClears=cleared;
  allowed=false;safetySignal();assert.equal(state[1],true);await flush();
  assert.equal(state[0],null);assert.equal(state[3],true);assert.equal(state[1],false);
  assert.deepEqual(scopes,['local']);assert.equal(store.getState().body,'');assert.ok(cleared>previousClears);
  allowed=true;currentSession={user:{id:'member'},access_token:'new'};listener('SIGNED_IN',currentSession);await flush();
  assert.equal(state[0].access_token,'new');assert.equal(state[3],false);assert.deepEqual(scopes,['local']);
 } finally {cleanup();}
});

test('auth callback releases the SDK lock and ignores old account reads after a switch',async()=>{
 const effects=[],state=[],listeners={};let index=0,listener,resolveOld;
 const noop=async()=>{};
 const react={createContext:()=>({Provider:()=>null}),useContext:()=>({}),useEffect:fn=>effects.push(fn),useState:initial=>{const slot=index++;state[slot]=initial;return[initial,v=>{state[slot]=typeof v==='function'?v(state[slot]):v;}];},createElement:()=>null};
 const supabase={auth:{onAuthStateChange:fn=>{listener=fn;return{data:{subscription:{unsubscribe(){}}}};},getSession:async()=>({data:{session:null}})},rpc:async()=>({data:true,error:null}),channel:()=>({on(){return this;},subscribe(){return this;}}),removeChannel:async()=>{},from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{monitoring_enabled:true},error:null})})};
 const metadata={recordSessionStart:noop,getSessionStartTime:async()=>Date.now(),isSessionExpired:async()=>false,clearSessionMetadata:noop,setHasRegistered:noop,getHasRegistered:async()=>true,setLastUserRole:noop};
 const auth=await moduleAt('src/features/auth/AuthContext.tsx',{
  react,'react-native':{AppState:{addEventListener:(name,fn)=>{listeners[name]=fn;return{remove(){}};}}},'@/lib/supabase':{supabase},'./session.service':metadata,
  './profile.service':{getOnboardingStatus:id=>id==='a'?new Promise(resolve=>{resolveOld=resolve;}):Promise.resolve('complete'),syncProfileTimeZone:noop},
  '@/features/checkin':{getCachedCheckIn:async()=>null,checkInKeys:{latest:id=>['checkins',id]}},'@/lib/queryClient':{queryClient:{clear(){},cancelQueries:noop,setQueryData(){}}},
  '@/features/notifications':{signOutWithPushHandoff:(_id,signOut)=>signOut()},'@/features/messages/messages.draft.store':{useDraftStore:store},
  '@/features/messages/vault.service':{lockVault:()=>store.getState().reset()},
 });
 auth.AuthProvider({children:null});const cleanup=effects[0]();
 assert.equal(listener('SIGNED_IN',{user:{id:'a'}}),undefined);
 await new Promise(resolve=>setTimeout(resolve,10));assert.ok(resolveOld);
 store.getState().setBody('A private letter');
 assert.equal(listener('SIGNED_IN',{user:{id:'b'}}),undefined);
 assert.equal(store.getState().body,'');
 await new Promise(resolve=>setTimeout(resolve,10));assert.equal(state[0].user.id,'b');
 resolveOld('complete');await new Promise(resolve=>setTimeout(resolve,10));assert.equal(state[0].user.id,'b');
 listener('SIGNED_OUT',null);assert.equal(state[0],null);assert.equal(store.getState().ownerId,null);
 cleanup();
});

async function loadPushService(platform, rpc, storage) {
  const token = 'ExpoPushToken[client-fixture]';
  const proof = '4fb696a8-5835-4038-a870-05e241f8f58a';
  const service = await moduleAt('src/features/notifications/notifications.service.ts', {
    'expo-notifications': {
      getPermissionsAsync: async () => ({ status: 'granted' }),
      getExpoPushTokenAsync: async () => ({ data: token }),
      setNotificationChannelAsync: async () => {},
      AndroidImportance: { MAX: 5 },
    },
    'expo-constants': { easConfig: { projectId: 'synthetic-project' } },
    'expo-crypto': { randomUUID: () => proof },
    'expo-secure-store': {
      getItemAsync: async () => storage.value,
      setItemAsync: async (_key, value) => { storage.value = value; },
    },
    'react-native': { Platform: { OS: platform } },
    '@/lib/supabase': { supabase: { rpc } },
    '@/theme/tokens': { colors: { accent: { notify: '#000000' } } },
  });
  return { service, token, proof };
}

for (const platform of ['ios', 'android']) {
  test(`push handoff waits for in-flight registration and persists the proof before release on ${platform}`, async () => {
    const storage = { value: null };
    const calls = [];
    let finishRegistration;
    const registrationStarted = Promise.withResolvers();
    const { service, token, proof } = await loadPushService(platform, (name, args) => {
      calls.push(name);
      if (name === 'register_push_token' && args.p_expected_user_id === 'previous') {
        return new Promise(resolve => {
          finishRegistration = resolve;
          registrationStarted.resolve();
        });
      }
      assert.equal(args.p_token, token);
      assert.equal(args.p_handoff_proof, proof);
      assert.equal(JSON.parse(storage.value).handoffProof, proof);
      return Promise.resolve({ error: null });
    }, storage);

    const registration = service.registerPushToken('previous', () => true, true);
    await registrationStarted.promise;
    const signOut = service.signOutWithPushHandoff('previous', async () => { calls.push('sign-out'); });
    finishRegistration({ error: null });
    assert.equal(await registration, 'registered');
    assert.equal(await signOut, true);
    assert.deepEqual(calls, ['register_push_token', 'release_push_token', 'sign-out']);

    assert.equal(await service.registerPushToken('next', () => true, true), 'registered');
    assert.deepEqual(JSON.parse(storage.value), { userId: 'next', token });
  });
}

test('a failed push release preserves the proof and a conflicted login preserves the previous registration', async () => {
  const storage = { value: JSON.stringify({ userId: 'previous', token: 'ExpoPushToken[client-fixture]' }) };
  const { service, proof, token } = await loadPushService('ios', async name => ({
    error: { code: name === 'release_push_token' ? 'offline' : 'PT409' },
  }), storage);

  let signedOut = false;
  assert.equal(await service.signOutWithPushHandoff('previous', async () => { signedOut = true; }), false);
  assert.equal(signedOut, true);
  assert.equal(await service.registerPushToken('next', () => true, true), 'handoff_required');
  assert.deepEqual(JSON.parse(storage.value), { userId: 'previous', token, handoffProof: proof });
});

test('push registration distinguishes device capacity from handoff and rate limiting', async () => {
  const storage = { value: null };
  let error = { code: 'PT409', details: 'push_device_limit_reached' };
  const { service } = await loadPushService('ios', async () => ({ error }), storage);
  assert.equal(await service.registerPushToken('member', () => true, true), 'device_limit');
  assert.equal(storage.value, null);
  error = { code: 'PT429' };
  assert.equal(await service.registerPushToken('member', () => true, true), 'rate_limited');
  assert.equal(storage.value, null);
  error = null;
  assert.equal(await service.registerPushToken('member', () => true, true), 'registered');
  assert.equal(JSON.parse(storage.value).userId, 'member');
});

test('Expo Router preserves deep link query parameters on a round trip', () => {
  const routerRequire = createRequire(require.resolve('expo-router/package.json'));
  const { getStateFromPath } = routerRequire('./build/fork/getStateFromPath');
  const { getPathFromState } = routerRequire('./build/fork/getPathFromState');
  const config = { screens: { Message: 'message/:id' } };
  const link = '/message/abc?from=check%20in&x=one&x=two&empty=&flag&email=user%40example.test&q=100%';
  const expectedParams = {
    id: 'abc',
    from: 'check in',
    x: ['one', 'two'],
    empty: '',
    flag: '',
    email: 'user@example.test',
    q: '100%',
  };

  const state = getStateFromPath(link, config);
  assert.deepEqual(state.routes[0].params, expectedParams);

  const roundTrip = getStateFromPath(getPathFromState(state, config), config);
  assert.deepEqual(roundTrip.routes[0].params, expectedParams);
});

// Run the screen handlers with native views and the network replaced by test doubles.
async function mountScreen(path, modules, props = {}) {
 const state = [], effects = [];
 let cursor = 0;
 const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  useState(initial) {
   const slot = cursor++;
   if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
   return [state[slot], value => { state[slot] = value; }];
  },
  useRef(value) {
   const slot = cursor++;
   return state[slot] ?? (state[slot] = { current: value });
  },
  useEffect: fn => effects.push(fn),
  useCallback: fn => fn,
 };
 const theme = new Proxy({}, { get: (_, key) => key === Symbol.toPrimitive ? () => 1 : theme });
 const loaded = await moduleAt(path, {
  react,
  'react-native': { StyleSheet: { create: value => value }, Platform: { OS: 'ios' }, Animated: { Value: class {} } },
  'react-native-safe-area-context': {}, 'react-native-svg': {}, '@expo/vector-icons': {},
  '@/theme/tokens': theme, '../../theme/tokens': theme, '@/components/ui/Input': {}, '../../components/ui/Input': {},
  '@/components/ui/ButtonSpinner': {}, '@/components/common': {}, '@/components/contacts/CaregiverForm': {},
  '@/components/onboarding/FeatureWalkthrough': {}, '@/features/auth/AuthLegalNotice': {},
  '@/features/auth/useTurnstile': { useTurnstile: () => ({ requestCaptchaToken: async () => 'test' }) },
  ...modules,
 });
 const Screen = loaded.default ?? loaded.CaregiverForm;
 function find(element, key, value) {
  if (!element?.props) return;
  if (element.props[key] === value) return element.props;
  for (const child of element.props.children.flat()) {
   const match = find(child, key, value);
   if (match) return match;
  }
 }
 const read = (key, value) => {
  cursor = 0;
  return find(Screen(props), key, value);
 };
 const field = label => read('label', label);
 const button = label => read('accessibilityLabel', label);
 const press = async label => {
  const control = button(label);
  assert.equal(control.disabled ?? false, false);
  await control.onPress();
  await new Promise(resolve => setImmediate(resolve));
 };
 return { read, field, button, press, effects };
}

test('signup → OTP → I want care → own email stays in setup, then Circle blocks the same address', async () => {
 const email = 'betteradepts@gmail.com';
 const user = { id: 'member', email };
 let route, pending, session, status = 'incomplete';
 const calls = [];
 const navigate = value => { route = typeof value === 'string' ? { pathname: value } : value; };
 const router = { push: navigate, replace: navigate };
 const supabase = {
  auth: {
   signUp: async input => {
    assert.equal(input.email, email);
    calls.push('otp sent');
    return { data: { user, session: null } };
   },
   verifyOtp: async input => {
    assert.equal(input.email, email);
    assert.equal(input.token, '123456');
    assert.equal(input.type, 'signup');
    session = { user };
    return { data: { user, session } };
   },
  },
  from: () => ({ update: () => ({ eq: async () => ({}) }) }),
 };
 const storage = {
  getPendingSignup: async () => pending,
  savePendingSignup: async value => { pending = value; },
  clearPendingSignup: async () => { pending = undefined; },
  recordSessionStart: async () => {},
 };
 const auth = await moduleAt('src/features/auth/auth.service.ts', {
  '@/lib/supabase': { supabase }, './session.service': storage, '@/features/notifications': {},
  '@/features/messages/messages.draft.store': {}, '@/lib/queryClient': {}, './profile.service': {},
 });
 const useAuth = () => ({ session, user: session?.user, userRole: 'user' });
 const limits = await moduleAt('src/features/limits/account-limits.ts');
 const modules = {
  'expo-router': { router, useLocalSearchParams: () => route.params, useFocusEffect() {} },
  '@/features/auth': { ...auth, ...storage, useAuth, setHasRegistered: async () => {},
   ...await moduleAt('src/features/auth/auth.schema.ts') },
  '@/features/auth/AuthContext': { useAuth },
  '../../features/auth/AuthContext': { useAuth },
  '@/features/auth/signup-verification': await moduleAt('src/features/auth/signup-verification.ts'),
  '@/features/contacts/caregiver-email': caregiverEmail,
  '@/features/limits/account-limits': limits,
 };
 const signup = await mountScreen('src/app/(auth)/index.tsx', modules);
 signup.field('Username').onChangeText('Member');
 signup.field('Email').onChangeText(email);
 signup.field('Password').onChangeText('FixturePassword1');
 await signup.press('Create account');
 assert.equal(route.pathname, '/(auth)/verify-otp');
 const otp = await mountScreen('src/app/(auth)/verify-otp.tsx', modules);
 otp.read('textContentType', 'oneTimeCode').onChangeText('123456');
 await new Promise(resolve => setImmediate(resolve));
 assert.equal(route.pathname, '/(onboarding)/role-select');
 const role = await mountScreen('src/app/(onboarding)/role-select.tsx', modules);
 role.button('I want care').onPress();
 await role.effects[0]();
 await new Promise(resolve => setImmediate(resolve));
 await role.press('Continue');
 assert.equal(route.pathname, '/(onboarding)/trusted-circle');
 const walkthrough = await mountScreen('src/app/(onboarding)/trusted-circle.tsx', modules);
 walkthrough.read('step', 'trusted-circle').onNext();
 assert.equal(route.pathname, '/(onboarding)/caregiver');

 const saved = [];
 const { getAuthRedirect } = await import('../src/features/auth/navigation.utils.ts');
 const redirect = () => getAuthRedirect({ authenticated: true, isLoading: false, userRole: 'user',
  hasRegistered: true, onboardingStatus: status, segment: '(onboarding)' });
 const save = async details => { calls.push('invite'); saved.push(details); };
 const caregivers = { data: saved };
 const setupHook = await moduleAt('src/features/auth/useMemberSetup.ts', {
  ...modules,
  './AuthContext': { useAuth: () => ({ ...useAuth(), refreshOnboardingStatus: async () => status }) },
  './member-setup': await import('../src/features/auth/member-setup.ts'),
  './profile.service': { completeMemberOnboarding: async () => { status = 'complete'; } },
  '@/features/contacts/caregivers.hooks': { caregiverKeys: { byUser: id => ['caregivers', id] } },
  '@/features/contacts/caregivers.service': { getCaregivers: async () => saved, saveCaregiver: save },
  '@tanstack/react-query': {
   useQuery: options => ({ data: options.select(saved) }),
   useMutation: options => ({ mutateAsync: options.mutationFn }),
   useQueryClient: () => ({ fetchQuery: options => options.queryFn(), setQueryData() {} }),
  },
 });
 modules['@/features/auth/useMemberSetup'] = setupHook;
 modules['@/features/contacts'] = { useCaregivers: () => caregivers, useSaveCaregiver: () => ({ mutateAsync: save }) };
 async function checkForm(screen, label) {
  const form = await mountScreen('src/components/contacts/CaregiverForm.tsx', modules, screen.read('submitLabel', label));
  form.field('Name').onChangeText('Friend');
  await form.press('Select relationship');
  await form.press('Friend');
  for (const address of [email, '  BetterAdepts@GMAIL.com  ']) {
   form.field('Email').onChangeText(address);
   assert.match(form.field('Email').error, /your own email/);
   assert.equal(form.button(label).disabled, true);
   await form.button(label).onPress();
  }
  form.field('Email').onChangeText('friend@example.test');
  assert.equal(form.field('Email').error, undefined);
  assert.equal(form.field('Name').value, 'Friend');
  return form;
 }
 const setup = await mountScreen('src/app/(onboarding)/caregiver.tsx', modules);
 const first = await checkForm(setup, 'Finish setup');
 assert.equal(redirect(), null);
 assert.equal(route.pathname, '/(onboarding)/caregiver');
 assert.deepEqual(calls, ['otp sent']);
 await first.press('Finish setup');
 assert.equal(redirect(), '/(tabs)');

 navigate('/invite-caregiver');
 const circle = await mountScreen('src/app/invite-caregiver.tsx', modules);
 const second = await checkForm(circle, 'Send invitation');
 assert.equal(route.pathname, '/invite-caregiver');
 assert.deepEqual(calls, ['otp sent', 'invite']);
 second.field('Email').onChangeText('other@example.test');
 await second.press('Send invitation');
 assert.equal(route.pathname, '/(tabs)/contacts');
 assert.deepEqual(saved.map(row => row.email), ['friend@example.test', 'other@example.test']);

 saved.splice(0, saved.length, { email, status: 'pending' });
 status = 'incomplete';
 const resumed = setupHook.useMemberSetup();
 assert.equal(resumed.caregivers.data.length, 0);
 await assert.rejects(resumed.completion.mutateAsync(undefined), /Add a caregiver/);
 assert.equal(redirect(), null);
});

test('caregiver service blocks a self-invite before lookup and handles a stale account email', async () => {
 const email = 'member@example.test';
 const calls = [];
 const query = {
  select: () => query, eq: () => query, insert: () => query,
  maybeSingle: async () => ({ data: null }),
  single: async () => ({ error: { code: '23514', details: 'caregiver_self_invite' } }),
 };
 const { saveCaregiver } = await moduleAt('src/features/contacts/caregivers.service.ts', {
  './caregiver-email': caregiverEmail,
  '@/features/limits/account-limits': await moduleAt('src/features/limits/account-limits.ts'),
  '@/features/welfare-check/welfare-check.service': {},
  '@/lib/supabase': { supabase: { from: () => { calls.push('query'); return query; } } },
 });
 const details = { name: 'Friend', email, userId: 'member' };
 await assert.rejects(saveCaregiver({ ...details, accountEmail: ' MEMBER@example.test ' }), /your own email/);
 assert.deepEqual(calls, []);
 await assert.rejects(saveCaregiver({ ...details, accountEmail: 'old@example.test' }), /your own email/);
 assert.deepEqual(calls, ['query', 'query']);
});
