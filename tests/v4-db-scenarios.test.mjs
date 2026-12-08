import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
// Replays all migrations on a local WASM Postgres and runs the V4 attendance/identity and question-bank/paper scenarios.
test('V4 database scenarios pass on a fresh local database',{timeout:300000},()=>{
 const r=spawnSync(process.execPath,['tests/db/run-db-tests.mjs'],{encoding:'utf8'});
 assert.equal(r.status,0,r.stdout+r.stderr);
});
