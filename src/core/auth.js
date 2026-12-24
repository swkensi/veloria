import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import { getFirebaseServices, clearFirestoreOfflineCache } from '../config/firebase.js';
import { deleteAllUserData, stopListeners, flushPendingDiarySaves } from './db.js';
import { resetState } from './state.js';

export function friendlyAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/requires-recent-login':
      return 'For your security, please enter your current password to confirm deletion.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

export async function signUp(email, password) {
  const { auth } = getFirebaseServices();
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function signIn(email, password) {
  const { auth } = getFirebaseServices();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function resendVerification() {
  const { auth } = getFirebaseServices();
  if (!auth.currentUser) throw new Error('Not signed in.');
  await sendEmailVerification(auth.currentUser);
}

export async function refreshVerificationStatus() {
  const { auth } = getFirebaseServices();
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return Boolean(auth.currentUser.emailVerified);
}

export async function sendReset(email) {
  const { auth } = getFirebaseServices();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutAndClearCache() {
  const { auth } = getFirebaseServices();
  await flushPendingDiarySaves();
  stopListeners();
  resetState();
  await signOut(auth);
  const cacheResult = await clearFirestoreOfflineCache();
  return cacheResult;
}

export async function deleteAccountAndAllData(currentPassword) {
  const { auth } = getFirebaseServices();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');

  if (currentPassword) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  }

  stopListeners();
  // Delete all Firestore documents owned by this user before deleting the auth account
  await deleteAllUserData(user.uid);
  await deleteUser(user);
  resetState();
  const cacheResult = await clearFirestoreOfflineCache();
  return cacheResult;
}
