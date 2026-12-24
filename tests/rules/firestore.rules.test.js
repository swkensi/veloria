import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';

const PROJECT_ID = 'my-life-os-rules-test';
let testEnv;

const validJpegDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(200);
const oversizedJpegDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(205000);

before(async () => {
  const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

function verifiedUser(uid) {
  return testEnv.authenticatedContext(uid, { email_verified: true }).firestore();
}

function unverifiedUser(uid) {
  return testEnv.authenticatedContext(uid, { email_verified: false }).firestore();
}

test('unauthenticated users cannot read or write any data', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'users', 'alice')));
  await assertFails(setDoc(doc(db, 'users', 'alice'), { schemaVersion: 1, theme: '', habits: [] }));
});

test('unverified email users cannot read or write their own data', async () => {
  const db = unverifiedUser('alice');
  await assertFails(setDoc(doc(db, 'users', 'alice'), { schemaVersion: 1, theme: '', habits: [] }));
  await assertFails(getDoc(doc(db, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(
    setDoc(doc(db, 'users', 'alice', 'diary', '2026-12-24'), { text: 'secret', fav: false })
  );
});

test('verified user can read/write own settings, diary, career, and photos', async () => {
  const alice = verifiedUser('alice');
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice'), {
      schemaVersion: 1,
      theme: 'light',
      habits: [{ id: 'h0', n: 'Yoga' }],
    })
  );
  await assertSucceeds(getDoc(doc(alice, 'users', 'alice')));

  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'diary', '2026-12-24'), {
      text: 'Private note',
      mood: 'Calm',
      energy: 'High',
      tags: 'test',
      fav: true,
      p: {},
      tasks: [{ id: 't1', t: 'Study', done: false }],
      done: { h0: true },
      photoIds: ['ph1'],
    })
  );

  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'career', 'c1'), {
      id: 'c1',
      company: 'Acme',
      role: 'Intern',
      status: 'Applied',
    })
  );

  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );

  await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice', 'photos', 'ph1')));
});

test('user B cannot read, modify, or delete user A data (strict isolation)', async () => {
  const alice = verifiedUser('alice');
  const bob = verifiedUser('bob');

  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'diary', '2026-12-24'), {
      text: 'Alice private diary',
      fav: false,
    })
  );
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );

  await assertFails(getDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(
    setDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24'), { text: 'Hacked', fav: false })
  );
  await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(getDoc(doc(bob, 'users', 'alice', 'photos', 'ph1')));
  await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'photos', 'ph1')));
});

test('rules reject oversized photos, invalid MIME types, raw photo field in items, and invalid collections', async () => {
  const alice = verifiedUser('alice');

  await assertFails(
    setDoc(doc(alice, 'users', 'alice', 'photos', 'big'), {
      dataUrl: oversizedJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: oversizedJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );

  await assertFails(
    setDoc(doc(alice, 'users', 'alice', 'photos', 'bad'), {
      dataUrl: 'https://evil.example/a.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 30,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );

  await assertFails(
    setDoc(doc(alice, 'users', 'alice', 'memories', 'm1'), {
      id: 'm1',
      title: 'Raw photo forbidden',
      photo: validJpegDataUrl,
    })
  );

  await assertFails(
    setDoc(doc(alice, 'users', 'alice', 'unknown_col', 'x1'), {
      hello: 'world',
    })
  );

  await assertFails(
    setDoc(doc(alice, 'users', 'alice', 'diary', 'not-a-date'), {
      text: 'bad key',
    })
  );
});
