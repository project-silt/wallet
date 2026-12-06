// Copyright 2026 Silt contributors. SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {readStake} from '../apps/extension/src/ui/domains/Silt/chain/staking-rpc.js';
import {supportsSpec} from '../apps/extension/src/ui/domains/Silt/chain/network.js';
import {importWalletKey, signStake} from '../apps/extension/src/core/domains/accounts/silt-wallet.js';
const artifact = new URL('../apps/extension/public/silt-crypto/wallet-crypto.wasm',import.meta.url);
const wasm = await readFile(artifact);
globalThis.chrome = {runtime:{getURL:path=>{assert.equal(path,'silt-crypto/wallet-crypto.wasm');return artifact.href;}}};
globalThis.fetch = async url=>{assert.equal(url,artifact.href);return new Response(wasm);};
const password = 'disposable test password';
const seed = Uint8Array.from({length:32},(_,i)=>i);
const common = { genesis:'ab'.repeat(32), nonce:'18446744073709551614' };
test('staking signer binds both payee variants and freezes the choice before password unlock', async () => {
  const {vault} = await importWalletKey(seed,password);
  const validator = '29'.repeat(32);
  // Older runtimes expect a direct Nominate, without the Paid/Stake envelope.
  const legacy = await signStake(vault,password,{...common,operation:'nominate',validator,amount:'5'});
  const legacyCall = Buffer.from(legacy.extrinsic.slice(2),'hex');
  assert.equal(legacyCall[13],1);
  assert.equal(legacyCall.readBigUInt64LE(14),5n);
  for (const [destination, tag] of [['Free',0],['Staked',1]]) {
    const change = {operation:'setPayee',destination,...common};
    const pending = signStake(vault,password,change);
    change.destination = tag ? 'Free' : 'Staked';
    const signed = await pending;
    const raw = Buffer.from(signed.extrinsic.slice(2),'hex');
    assert.deepEqual([...raw.subarray(13,18)],[3,0,6,8,tag]);
    const nomination = await signStake(vault,password,{...common,operation:'nominate',validator,amount:'5',destination});
    const bytes = Buffer.from(nomination.extrinsic.slice(2),'hex');
    assert.deepEqual([...bytes.subarray(13,17)],[3,0,6,9]);
    assert.equal(bytes.readBigUInt64LE(17),5n);
    assert.equal(bytes[25],4);
    assert.equal(bytes.subarray(26,58).toString('hex'),validator);
    assert.equal(bytes[58],tag);
  }
  for (const fields of [{operation:'setPayee',destination:'unknown'},{operation:'withdraw',destination:'Free'},
    {operation:'setPayee',destination:'Staked',amount:'1'}, {operation:'nominate',validator,amount:'2',destination:1}])
    await assert.rejects(signStake(vault,password,{...common,...fields}));
});


test('the staking view queries the destination only after activation at the selected block', async () => {
  const account = '33'.repeat(32), block = '0x' + '44'.repeat(32);
  const state = {version:33, stored:'00', lookups:0};
  const call = async (method, ...args) => {
    assert.equal(args.at(-1),block);
    if (method === 'state_getStorage') {
      const params = '0x0934b225d29c10c315cd2a2b1fea992b9a6912ecfeb5c6102fecac8201de0a8f';
      // 26-byte prefix, a nonzero u64 minimum self-bond, then u32 maturity.
      return args[0] === params ? '0x' + '00'.repeat(26) + '01' + '00'.repeat(7) + '02000000' : '0x00';
    }
    assert.equal(method,'state_call');
    if (args[0] === 'SiltStakeExitApi_active') return '0x01';
    assert.equal(args[0],'SiltApi_holder_query');
    if (args[1] === '0x01' + account) return '0x01' + '00'.repeat(24+1+1+32+1+8+1);
    assert.equal(args[1],'0x65' + account);
    state.lookups++;
    return '0x65' + state.stored;
  };
  const load=()=>readStake({call,at:block,height:42,version:state.version,pos:true,provisional:false},account);
  assert.equal(supportsSpec({specVersion:33,specName:'silt-pq'}),true);
  assert.equal(supportsSpec({specVersion:34,specName:'silt-pq'}),true);
  assert.equal(supportsSpec({specVersion:35,specName:'silt-pq'}),true);
  assert.equal(supportsSpec({specVersion:42,specName:'silt-scp-lab'}),true);
  assert.equal(supportsSpec({specVersion:42,specName:'silt-pq'}),false);
  assert.equal(supportsSpec({specVersion:43,specName:'silt-scp-lab'}),false);
  const current=await load();
  assert.equal(current.canChoosePayee,false);
  assert.equal(current.rewardDestination,'Free');
  assert.equal(state.lookups,0);
  state.version=34;
  const upgraded=await load();
  assert.equal(upgraded.canChoosePayee,true);
  assert.equal(upgraded.rewardDestination,'Free');
  state.stored='01';
  assert.equal((await load()).rewardDestination,'Staked');
  state.stored='02';
  await assert.rejects(load);
  assert.equal(state.lookups,3);
});
