import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
async function moduleAt(path,modules={}) {
 const source=await readFile(new URL('../'+path,import.meta.url),'utf8');
 const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const sandbox={exports:{},require:name=>name in modules?modules[name]:require(name),console,Date,setTimeout,clearTimeout};
 vm.runInNewContext(output,sandbox);return sandbox.exports;
}
const {useDraftStore}=await moduleAt('src/features/messages/messages.draft.store.ts');
const store=useDraftStore;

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

test('pending-deletion sessions route to their retry screen and cannot enter onboarding or message links',async()=>{
 const {getAuthRedirect}=await import('../src/features/auth/navigation.utils.ts');
 for(const segment of ['message','(tabs)','(onboarding)','(auth)']) assert.equal(getAuthRedirect({authenticated:true,isLoading:false,onboardingStatus:'pending_deletion',userRole:'user',hasRegistered:true,segment}),'/account-deletion');
 assert.equal(getAuthRedirect({authenticated:true,isLoading:false,onboardingStatus:'pending_deletion',userRole:'user',hasRegistered:true,segment:'account-deletion'}),null);
 assert.equal(getAuthRedirect({authenticated:false,isLoading:false,onboardingStatus:null,userRole:null,hasRegistered:true,segment:'account-deletion'}),'/(auth)/sign-in');
});

test('auth callback releases the SDK lock and ignores old account reads after a switch',async()=>{
 const effects=[],state=[],listeners={};let index=0,listener,resolveOld;
 const noop=async()=>{};
 const react={createContext:()=>({Provider:()=>null}),useContext:()=>({}),useEffect:fn=>effects.push(fn),useState:initial=>{const slot=index++;state[slot]=initial;return[initial,v=>{state[slot]=typeof v==='function'?v(state[slot]):v;}];},createElement:()=>null};
 const supabase={auth:{onAuthStateChange:fn=>{listener=fn;return{data:{subscription:{unsubscribe(){}}}};},getSession:async()=>({data:{session:null}})},from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{monitoring_enabled:true},error:null})})};
 const metadata={recordSessionStart:noop,getSessionStartTime:async()=>Date.now(),isSessionExpired:async()=>false,clearSessionMetadata:noop,setHasRegistered:noop,getHasRegistered:async()=>true,setLastUserRole:noop};
 const auth=await moduleAt('src/features/auth/AuthContext.tsx',{
  react,'react-native':{AppState:{addEventListener:(name,fn)=>{listeners[name]=fn;return{remove(){}};}}},'@/lib/supabase':{supabase},'./session.service':metadata,
  './profile.service':{getOnboardingStatus:id=>id==='a'?new Promise(resolve=>{resolveOld=resolve;}):Promise.resolve('complete'),syncProfileTimeZone:noop},
  '@/features/checkin':{getCachedCheckIn:async()=>null,checkInKeys:{latest:id=>['checkins',id]}},'@/lib/queryClient':{queryClient:{clear(){},cancelQueries:noop,setQueryData(){}}},
  '@/features/notifications':{signOutWithPushHandoff:(_id,signOut)=>signOut()},'@/features/messages/messages.draft.store':{useDraftStore:store},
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

test('Expo Router keeps query parsing/serialization with the patched decoder bridge',()=>{
 const routerRequire=createRequire(require.resolve('expo-router/package.json'));
 const qs=routerRequire('query-string');
 assert.deepEqual({...qs.parse('email=user%40example.test&x=one&x=two&empty=&flag')},{email:'user@example.test',empty:'',flag:null,x:['one','two']});
 assert.equal(qs.stringify({name:'A B',ids:['a','b']}),'ids=a&ids=b&name=A%20B');
 const {getStateFromPath}=require('expo-router/build/react-navigation/core/getStateFromPath');
 const {getPathFromState}=require('expo-router/build/react-navigation/core/getPathFromState');
 const config={screens:{Message:'message/:id'}};
 const state=getStateFromPath('/message/abc?from=check%20in',config);
 assert.equal(state.routes[0].params.id,'abc');assert.equal(state.routes[0].params.from,'check in');
 assert.equal(getPathFromState(state,config),'/message/abc?from=check%20in');
 // Malformed percent runs from the advisory must terminate under a bounded test timeout.
 const malformed='%'.repeat(10000)+'%E0%A4%A';
 assert.equal(typeof qs.parse('q='+malformed).q,'string');
});
