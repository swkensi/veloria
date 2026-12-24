import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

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

async function seedAliceData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'users', 'alice'), {
      schemaVersion: 1,
      theme: 'light',
      habits: [{ id: 'h0', n: 'Yoga' }],
    });
    await setDoc(doc(adminDb, 'users', 'alice', 'diary', '2026-12-24'), {
      text: 'Alice private diary',
      mood: 'Calm',
      energy: 'High',
      tags: 'private',
      fav: true,
      p: {},
      tasks: [{ id: 't1', t: 'Study', done: false }],
      done: { h0: true },
      photoIds: ['ph1'],
    });
    await setDoc(doc(adminDb, 'users', 'alice', 'career', 'c1'), {
      id: 'c1',
      company: 'Acme',
      role: 'Intern',
      status: 'Applied',
    });
    await setDoc(doc(adminDb, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    });
  });
}

test('signed-out users cannot read, write, or delete User A data including photos', async () => {
  await seedAliceData();
  const db = testEnv.unauthenticatedContext().firestore();

  // Settings
  await assertFails(getDoc(doc(db, 'users', 'alice')));
  await assertFails(setDoc(doc(db, 'users', 'alice'), { schemaVersion: 1, theme: '', habits: [] }));
  await assertFails(deleteDoc(doc(db, 'users', 'alice')));

  // Diary
  await assertFails(getDoc(doc(db, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(setDoc(doc(db, 'users', 'alice', 'diary', '2026-12-24'), { text: 'hijack', fav: false }));
  await assertFails(deleteDoc(doc(db, 'users', 'alice', 'diary', '2026-12-24')));

  // Career item
  await assertFails(getDoc(doc(db, 'users', 'alice', 'career', 'c1')));
  await assertFails(setDoc(doc(db, 'users', 'alice', 'career', 'c1'), { id: 'c1', company: 'Evil' }));
  await assertFails(deleteDoc(doc(db, 'users', 'alice', 'career', 'c1')));

  // Photos
  await assertFails(getDoc(doc(db, 'users', 'alice', 'photos', 'ph1')));
  await assertFails(
    setDoc(doc(db, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );
  await assertFails(deleteDoc(doc(db, 'users', 'alice', 'photos', 'ph1')));
});

test('unverified users cannot read, write, or delete their own or User A data including photos', async () => {
  await seedAliceData();
  const unverifiedAlice = unverifiedUser('alice');

  // Settings
  await assertFails(getDoc(doc(unverifiedAlice, 'users', 'alice')));
  await assertFails(setDoc(doc(unverifiedAlice, 'users', 'alice'), { schemaVersion: 1, theme: '', habits: [] }));
  await assertFails(deleteDoc(doc(unverifiedAlice, 'users', 'alice')));

  // Diary
  await assertFails(getDoc(doc(unverifiedAlice, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(
    setDoc(doc(unverifiedAlice, 'users', 'alice', 'diary', '2026-12-24'), { text: 'secret', fav: false })
  );
  await assertFails(deleteDoc(doc(unverifiedAlice, 'users', 'alice', 'diary', '2026-12-24')));

  // Career item
  await assertFails(getDoc(doc(unverifiedAlice, 'users', 'alice', 'career', 'c1')));
  await assertFails(setDoc(doc(unverifiedAlice, 'users', 'alice', 'career', 'c1'), { id: 'c1', company: 'X' }));
  await assertFails(deleteDoc(doc(unverifiedAlice, 'users', 'alice', 'career', 'c1')));

  // Photos
  await assertFails(getDoc(doc(unverifiedAlice, 'users', 'alice', 'photos', 'ph1')));
  await assertFails(
    setDoc(doc(unverifiedAlice, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );
  await assertFails(deleteDoc(doc(unverifiedAlice, 'users', 'alice', 'photos', 'ph1')));
});

test('verified User B cannot read, write, or delete User A data including photos', async () => {
  await seedAliceData();
  const bob = verifiedUser('bob');

  // Settings
  await assertFails(getDoc(doc(bob, 'users', 'alice')));
  await assertFails(setDoc(doc(bob, 'users', 'alice'), { schemaVersion: 1, theme: 'dark', habits: [] }));
  await assertFails(deleteDoc(doc(bob, 'users', 'alice')));

  // Diary
  await assertFails(getDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24')));
  await assertFails(
    setDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24'), { text: 'Hacked', fav: false })
  );
  await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'diary', '2026-12-24')));

  // Career item
  await assertFails(getDoc(doc(bob, 'users', 'alice', 'career', 'c1')));
  await assertFails(setDoc(doc(bob, 'users', 'alice', 'career', 'c1'), { id: 'c1', company: 'Evil' }));
  await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'career', 'c1')));

  // Photos
  await assertFails(getDoc(doc(bob, 'users', 'alice', 'photos', 'ph1')));
  await assertFails(
    setDoc(doc(bob, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );
  await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'photos', 'ph1')));
});

test('verified User A can read, write, update, and delete own data including photos', async () => {
  const alice = verifiedUser('alice');

  // Settings
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice'), {
      schemaVersion: 1,
      theme: 'light',
      habits: [{ id: 'h0', n: 'Yoga' }],
    })
  );
  await assertSucceeds(getDoc(doc(alice, 'users', 'alice')));
  await assertSucceeds(updateDoc(doc(alice, 'users', 'alice'), { theme: 'dark' }));

  // Diary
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
  await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'diary', '2026-12-24')));
  await assertSucceeds(updateDoc(doc(alice, 'users', 'alice', 'diary', '2026-12-24'), { mood: 'Happy' }));

  // Career item
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'career', 'c1'), {
      id: 'c1',
      company: 'Acme',
      role: 'Intern',
      status: 'Applied',
    })
  );
  await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'career', 'c1')));
  await assertSucceeds(updateDoc(doc(alice, 'users', 'alice', 'career', 'c1'), { status: 'Interview' }));

  // Photos
  await assertSucceeds(
    setDoc(doc(alice, 'users', 'alice', 'photos', 'ph1'), {
      dataUrl: validJpegDataUrl,
      mimeType: 'image/jpeg',
      sizeBytes: validJpegDataUrl.length,
      ownerType: 'diary',
      ownerId: '2026-12-24',
    })
  );
  await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'photos', 'ph1')));

  // Deletes
  await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice', 'photos', 'ph1')));
  await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice', 'career', 'c1')));
  await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice', 'diary', '2026-12-24')));
  await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice')));
});

test('rules reject oversized photos, invalid MIME/URL, raw photo field in items, unknown collections, and bad diary date IDs', async () => {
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
