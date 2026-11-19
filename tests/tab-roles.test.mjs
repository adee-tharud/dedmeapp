import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import React from 'react';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('../src/app/(tabs)/_layout.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
assert.deepEqual(compiled.diagnostics, [], "Tab layout must parse without errors");
const output = compiled.outputText;

const Tabs = Object.assign(() => null, { Screen: () => null, Protected: () => null });
let role = null;
let watchEnabled;
const modules = {
  'expo-router': { Tabs },
  'react-native': { View: 'View', Text: 'Text', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: value => value } },
  '@expo/vector-icons': { Ionicons: () => null },
  '../../theme/tokens': require('../src/theme/tokens.ts'),
  '../../features/auth/AuthContext': { useAuth: () => ({ user: { id: 'account' }, userRole: role }) },
  '../../features/contacts': { useCaregiverWatch: (_id, enabled) => { watchEnabled = enabled; return { data: [] }; } },
  '../../utils': { computeWatchStatus: () => 'ok' },
};
const sandbox = { exports: {}, require: name => name in modules ? modules[name] : require(name) };
vm.runInNewContext(output, sandbox);
const render = sandbox.exports.default;

// Follow Protected guards to inspect which screen registrations the navigator receives.
function availableScreens(element) {
  if (!React.isValidElement(element)) return [];
  if (element.type === Tabs.Protected && !element.props.guard) return [];
  if (element.type === Tabs.Screen) return [element.props.name];
  return React.Children.toArray(element.props.children).flatMap(availableScreens);
}

for (const [accountRole, expected] of [
  ['user', ['index', 'messages', 'contacts', 'settings']],
  ['caregiver', ['caregiver-home', 'alerts', 'settings']],
  ['user', ['index', 'messages', 'contacts', 'settings']],
]) {
  test(`${accountRole} navigation exposes only its permitted tabs, including after a role switch`, () => {
    role = accountRole;
    const tree = render();
    assert.deepEqual(availableScreens(tree), expected);
    assert.equal(tree.props.initialRouteName, accountRole === 'caregiver' ? 'caregiver-home' : 'index');
    assert.equal(watchEnabled, accountRole === 'caregiver');
    // Every role-specific route must be guarded, rather than merely hidden visually.
    const unguarded = React.Children.toArray(tree.props.children)
      .filter(child => child.type === Tabs.Screen).map(child => child.props.name);
    assert.deepEqual(unguarded, ['settings']);
  });
}

test('unresolved roles expose no tabs and do not enable caregiver queries', () => {
  role = null;
  assert.deepEqual(availableScreens(render()), []);
  assert.equal(watchEnabled, false);
});
