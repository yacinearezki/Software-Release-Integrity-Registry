// rebuilds the registry from scratch: keys are kept if they already exist
// (the client pins the server public key), everything else is regenerated
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { canonicalize } from '../shared/canonical.js';
import { generateKeypair, sha256Hex, signBytes, bytesToHex, hexToBytes } from '../shared/crypto.js';
import { dataDir, appendEntry } from '../server/storage.js';
import { hashPassword } from '../server/users.js';
import { serverPublicKeyHex } from '../server/sth.js';

const keysDir = () => path.join(dataDir(), 'keys');
const filesDir = () => path.join(dataDir(), 'files');

function writeKeyIfMissing(name) {
  fs.mkdirSync(keysDir(), { recursive: true });
  const privFile = path.join(keysDir(), `${name}.key`);
  const pubFile = path.join(keysDir(), `${name}.pub`);
  if (!fs.existsSync(privFile)) {
    const { privateKey, publicKey } = generateKeypair();
    fs.writeFileSync(privFile, privateKey);
    fs.writeFileSync(pubFile, publicKey);
    console.log(`generated keypair for ${name}`);
  }
  return {
    privateKey: fs.readFileSync(privFile, 'utf8').trim(),
    publicKey: fs.readFileSync(pubFile, 'utf8').trim(),
  };
}

// 16 releases across three projects, published by alice and bob
const PLAN = [
  ['sentinel-agent', ['1.0.0', '1.0.1', '1.0.2', '1.1.0', '1.1.1', '1.2.0', '1.2.1']],
  ['vaultgate-cli', ['2.3.0', '2.3.1', '2.4.0', '2.4.1', '2.5.0']],
  ['meshrelay', ['0.9.2', '0.9.3', '1.0.0', '1.0.1']],
];

const AUTHORS = ['alice', 'bob'];
const BASE_DATE = Date.UTC(2026, 0, 6, 9, 30, 0);

function fakeRelease(name, i) {
  const header = Buffer.from(`release archive ${name}\nbuild ${i}\n`, 'utf8');
  return Buffer.concat([header, crypto.randomBytes(900 + i * 37)]);
}

function seed() {
  fs.mkdirSync(filesDir(), { recursive: true });
  const server = writeKeyIfMissing('server');
  const maintainerKeys = {
    alice: writeKeyIfMissing('alice'),
    bob: writeKeyIfMissing('bob'),
  };

  // demo accounts; passwords exist only so the login flow can be exercised
  const users = [
    { username: 'admin', role: 'admin', passwordHash: hashPassword('admin123'), publicKey: '' },
    { username: 'alice', role: 'maintainer', passwordHash: hashPassword('alice123'), publicKey: maintainerKeys.alice.publicKey },
    { username: 'bob', role: 'maintainer', passwordHash: hashPassword('bob123'), publicKey: maintainerKeys.bob.publicKey },
  ];
  fs.writeFileSync(path.join(dataDir(), 'users.json'), JSON.stringify(users, null, 2));

  // start from an empty log
  fs.writeFileSync(path.join(dataDir(), 'registry.json'), '[]');

  let i = 0;
  let size = 0;
  for (const [project, versions] of PLAN) {
    for (const version of versions) {
      const author = AUTHORS[i % AUTHORS.length];
      const fileName = `${project}-${version}.zip`;
      const bytes = fakeRelease(fileName, i);
      fs.writeFileSync(path.join(filesDir(), fileName), bytes);
      const date = new Date(BASE_DATE + i * 3 * 24 * 60 * 60 * 1000).toISOString();
      const body = { project, version, file_hash: sha256Hex(bytes), author, date };
      const signature = signBytes(canonicalize(body), maintainerKeys[author].privateKey);
      const stored = appendEntry({ ...body, signature });
      if (!stored.hash) throw new Error('appendEntry did not hash the entry');
      i++;
      size++;
    }
  }

  console.log(`seeded ${size} entries into ${path.join(dataDir(), 'registry.json')}`);
  console.log(`files written to ${filesDir()}`);
  console.log('demo accounts: admin/admin123, alice/alice123, bob/bob123');
  console.log('server public key:', serverPublicKeyHex());
}

seed();
