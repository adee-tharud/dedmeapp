import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ts = require('typescript');
async function load(path, mocks = {}) {
  const source = await readFile(new URL('../' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const sandbox = { exports: {}, require: name => mocks[name] ?? require(name), Date, Response, Error };
  vm.runInNewContext(outputText, sandbox);
  return sandbox.exports;
}

const { useDraftStore } = await load('src/features/messages/messages.draft.store.ts');
const calls = [];
let serverAllowed = true;
const supabase = {
  functions: { invoke: async (_name, { body }) => { calls.push(body); return { data: { status: 'ok' } }; } },
  rpc(name) {
    assert.equal(name, 'secret_message_vault_allowed');
    return { setHeader: async (name, value) => { calls.push([name, value]); return { data: serverAllowed }; } };
  },
};
const queryClient = {
  cancelQueries: async ({ queryKey }) => calls.push(['cancel', ...queryKey]),
  removeQueries: ({ queryKey }) => calls.push(['remove', ...queryKey]),
  getMutationCache: () => ({ findAll: () => ['private-mutation'], remove: mutation => calls.push(['remove', mutation]) }),
};
const vault = await load('src/features/messages/vault.service.ts', {
  '@/lib/supabase': { supabase }, '@/lib/queryClient': { queryClient }, './messages.draft.store': { useDraftStore },
});
const token = 'a'.repeat(64);
const result = { status: 'ok', token, expires_at: new Date(Date.now() + 900_000).toISOString() };

test('lock clears draft, queries, mutations and local grant; late unlock cannot restore it', async () => {
  useDraftStore.getState().bindToUser('member');
  const generation = vault.useVaultStore.getState().generation;
  vault.acceptVaultGrant('member', generation, result);
  const grant = vault.requireVaultGrant('member');
  useDraftStore.getState().setBody('private unsaved body');
  await vault.validateVaultGrant(grant);
  assert.deepEqual(calls.at(-1), ['x-vault-token', token]);
  vault.lockVault();
  assert.equal(useDraftStore.getState().body, '');
  assert.equal(vault.useVaultStore.getState().grant, null);
  assert.throws(() => vault.requireVaultGrant('member'), /Unlock/);
  assert.throws(() => vault.acceptVaultGrant('member', generation, result), /closed/);
  assert.ok(calls.some(call => call[0] === 'remove' && call[1] === 'messages'));
  assert.ok(calls.some(call => call[0] === 'remove' && call[1] === 'private-mutation'));
  assert.ok(calls.some(call => call.action === 'lock' && call.token === token));
});

test('a remotely revoked grant fails closed and an account switch cannot use another account grant', async () => {
  useDraftStore.getState().bindToUser('member');
  vault.acceptVaultGrant('member', vault.useVaultStore.getState().generation, result);
  const grant = vault.requireVaultGrant('member');
  assert.throws(() => vault.requireVaultGrant('other'), /Unlock/);
  serverAllowed = false;
  await assert.rejects(vault.validateVaultGrant(grant), /expired/);
  assert.equal(vault.useVaultStore.getState().grant, null);
  useDraftStore.getState().bindToUser('other');
  assert.throws(() => vault.acceptVaultGrant('member', vault.useVaultStore.getState().generation, result), /closed/);
});

test('vault Edge Function verifies the caller and password, hashes PINs and returns only opaque grants', async () => {
  const helperSource = await readFile(new URL('../supabase/functions/_shared/recovery.ts', import.meta.url), 'utf8');
  const edgeSource = (await readFile(new URL('../supabase/functions/secret-message-vault/index.ts', import.meta.url), 'utf8'))
    .replace(/import \{ createClient \} from 'npm:[^']+';/, 'const { createClient } = injected;')
    .replace(/import \{[^}]+\} from '\.\.\/_shared\/recovery.ts';/, '');
  const { outputText } = ts.transpileModule(helperSource.replace(/export /g, '') + '\n' + edgeSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let handler, passwordCorrect = false, identityValid = true;
  const owner = '6c29a465-b18a-4b08-a99e-aa5cdecaad37';
  const session = '20af6ab4-ed8f-46f5-82b3-e9fcb93d1a40';
  const rpcCalls = [], passwordCalls = [];
  const admin = {
    auth: {
      getUser: async jwt => ({ data: { user: identityValid && jwt === 'verified' ? { id: owner, email: 'member@example.test' } : null } }),
      getClaims: async () => ({ data: { claims: { sub: owner, session_id: session } } }),
    },
    rpc: async (name, args) => { rpcCalls.push([name, args]); return { data: { status: 'ok', expires_at: '2026-12-18T11:00:00Z' } }; },
  };
  const verifier = { auth: {
    signInWithPassword: async args => { passwordCalls.push(args); return passwordCorrect ? { data: { user: { id: owner }, session: {} } } : { data: {}, error: { message: 'invalid' } }; },
    signOut: async ({ scope }) => { assert.equal(scope, 'local'); },
  } };
  const env = { SUPABASE_URL: 'https://synthetic.example.test', SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', SECRET_MESSAGE_VAULT_PEPPER: 'synthetic-vault-pepper-more-than-32-chars' };
  vm.runInNewContext(outputText, {
    exports: {}, injected: { createClient: (_url, key) => key === 'service' ? admin : verifier },
    Deno: { serve(fn) { handler = fn; }, env: { get: key => env[key] } },
    crypto, TextEncoder, TextDecoder, Uint8Array, Uint32Array, Response, Request,
  });
  const invoke = body => handler(new Request('https://synthetic.example.test', { method: 'POST', headers: { Authorization: 'Bearer verified' }, body: JSON.stringify(body) }));
  identityValid = false;
  assert.equal((await invoke({ action: 'unlock', pin: '1234' })).status, 401);
  identityValid = true;
  assert.equal((await invoke({ action: 'setup', newPin: '1234', password: 'wrong' })).status, 403);
  assert.equal(rpcCalls.length, 0);
  passwordCorrect = true;
  const response = await invoke({ action: 'setup', newPin: '0123', password: 'verified-password', captchaToken: 'verified-captcha', userId: 'attacker-supplied' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const grant = await response.json();
  assert.match(grant.token, /^[a-f0-9]{64}$/);
  assert.equal(passwordCalls.at(-1).email, 'member@example.test');
  assert.equal(passwordCalls.at(-1).options.captchaToken, 'verified-captcha');
  const [name, args] = rpcCalls.at(-1);
  assert.equal(name, 'secret_message_vault_action');
  assert.equal(args.p_user_id, owner);
  assert.equal(args.p_session_id, session);
  assert.match(args.p_new_pin_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(args.p_token_hash, grant.token);
  assert.ok(!JSON.stringify(args).includes('verified-password'));
  assert.ok(!JSON.stringify(args).includes('attacker-supplied'));
  const previousCount = passwordCalls.length;
  const unlocked = await invoke({ action: 'unlock', pin: '0123' });
  assert.equal(unlocked.status, 200);
  assert.equal(passwordCalls.length, previousCount);
  assert.equal(rpcCalls.at(-1)[1].p_pin_hash, args.p_new_pin_hash);
});

test('PIN keypad verifies once on the fourth digit, clears failures, and closes safely from Back', async () => {
  const state = [], effects = [], requests = [];
  let cursor = 0, generation = 1, navigatedHome = false, resolveUnlock, accepted = false;
  const react = {
    useState(initial) {
      const slot = cursor++;
      if (!(slot in state)) state[slot] = initial;
      return [state[slot], value => { state[slot] = typeof value === 'function' ? value(state[slot]) : value; }];
    },
    useRef(initial) {
      const slot = cursor++;
      return state[slot] ?? (state[slot] = { current: initial });
    },
    useEffect(effect) { effects.push(effect); },
  };
  const native = Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'ScrollView', 'Text', 'TextInput', 'TouchableOpacity', 'View'].map(name => [name, name]));
  const theme = await load('src/theme/tokens.ts');
  const vaultMock = {
    useVaultStore: { getState: () => ({ generation }) },
    lockVault: () => { generation++; },
    acceptVaultGrant: () => { accepted = true; },
    vaultRequest: async request => {
      requests.push(request);
      if (request.action === 'status') return { status: 'ok', enrolled: true };
      if (request.action === 'unlock') return new Promise(resolve => { resolveUnlock = resolve; });
      return { status: 'ok' };
    },
  };
  const { VaultPinModal } = await load('src/components/messages/VaultPinModal.tsx', {
    react, 'react-native': { ...native, StyleSheet: { create: styles => styles }, Platform: { OS: 'ios' } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/ButtonSpinner': { ButtonSpinner: 'ButtonSpinner' },
    '@/features/auth/useTurnstile': { useTurnstile: () => ({ requestCaptchaToken: async () => undefined }) },
    '@/features/messages/vault.service': vaultMock, '@/theme/tokens': theme,
  });
  const render = () => { cursor = 0; return VaultPinModal({ userId: 'member', onCancel: () => { navigatedHome = true; } }); };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  render(); effects.forEach(effect => effect()); await flush();
  const screen = render();
  const find = (element, label) => {
    if (!element?.props) return undefined;
    if (element.props.accessibilityLabel === label) return element.props;
    if (typeof element.type === 'function') return find(element.type(element.props), label);
    return [element.props.children].flat(Infinity).map(child => find(child, label)).find(Boolean);
  };
  const press = digit => find(screen, String(digit)).onPress();
  press(0); press(1); press(2);
  assert.equal(requests.filter(request => request.action === 'unlock').length, 0);
  find(render(), 'Delete last digit').onPress();
  // Rapid taps from the same rendered keypad must preserve every digit.
  press(3); press(4); press(9);
  assert.deepEqual(requests.filter(request => request.action === 'unlock').map(request => request.pin), ['0134']);
  assert.ok(find(render(), 'Verifying PIN'));
  resolveUnlock({ status: 'incorrect' }); await flush();
  assert.ok(find(render(), '0 of 4 PIN digits entered'));
  assert.match(render().props.error, /Incorrect PIN/);
  press(1); press(2); press(3); press(4);
  find(render(), 'Back to Home').onPress();
  resolveUnlock({ status: 'ok', token: 'late-token' }); await flush();
  assert.equal(navigatedHome, true);
  assert.equal(accepted, false);
  assert.ok(requests.some(request => request.action === 'lock' && request.token === 'late-token'));
});
