import {test} from 'node:test';import assert from 'node:assert/strict';
import {loadPlayer,syncGrants,readPractice,refreshGameWallet,chickenPracticeRequest,clearPlayer} from '../src/practice.js';
test('slow background wallet response does not block action or overwrite newer balance',async()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};globalThis.window=new EventTarget();
 let pollResolve,pollStarted;let slow=false;const started=new Promise(r=>pollStarted=r);const response=obj=>({ok:true,json:async()=>obj});
 globalThis.fetch=async(url,opts)=>{if(url.endsWith('/chicken/action'))return response({balance:975});if(slow){pollStarted();return new Promise(r=>pollResolve=()=>r(response({coins:1000})));}return response({coins:1000});};
 loadPlayer({_id:'a',username:'a'});await syncGrants({id:'a',localMatka:true});slow=true;const poll=refreshGameWallet();await started;
 const result=await Promise.race([chickenPracticeRequest('/chicken/action',{action:'start'}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Action blocked by poll')),250))]);assert.equal(result.balance,975);assert.equal(readPractice(),975);pollResolve();await poll;assert.equal(readPractice(),975);clearPlayer();
});
