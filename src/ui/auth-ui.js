import { esc } from '../utils/dom.js';

export function renderSetupMissing() {
  return `
    <div class="auth-shell">
      <div class="auth-card">
        <h1>Veloria</h1>
        <p class="muted" style="margin-top:-6px;"><em>The Quiet Making</em></p>
        <div class="hero-divider" aria-hidden="true"><span class="hero-diamond"></span></div>
        <p>Firebase configuration is not set up yet.</p>
        <p class="muted">Copy <code>.env.example</code> to <code>.env.local</code>, add your Firebase Web App keys from Firebase Console, and restart Vite.</p>
      </div>
    </div>
  `;
}

export function renderAuthScreen(mode = 'login', prefillEmail = '') {
  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';

  return `
    <div class="auth-shell">
      <div class="auth-card">
        <h1 class="hero-title" style="margin-bottom:4px;">Veloria</h1>
        <p class="muted" style="margin:0 0 4px;"><em>The Quiet Making</em></p>
        <div class="hero-divider" aria-hidden="true"><span class="hero-diamond"></span></div>
        <p class="muted">Your private digital diary, planner, and career tracker.</p>

        <div class="auth-tabs" role="tablist">
          <button type="button" class="${mode === 'login' ? 'btn-primary' : 'btn-ghost'}" data-auth-mode="login">Sign in</button>
          <button type="button" class="${isSignup ? 'btn-primary' : 'btn-ghost'}" data-auth-mode="signup">Create account</button>
        </div>

        <form id="auth-form" data-mode="${esc(mode)}">
          <label>
            <span class="field-label">Email</span>
            <input class="w" type="email" name="email" autocomplete="email" required value="${esc(prefillEmail)}" placeholder="you@example.com">
          </label>
          ${
            isReset
              ? ''
              : `<label>
                  <span class="field-label">Password</span>
                  <input class="w" type="password" name="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" minlength="6" required placeholder="At least 6 characters">
                </label>`
          }
          <div class="btn-row" style="margin-top:14px;">
            <button type="submit" class="btn-primary w">
              ${isReset ? 'Send reset link' : isSignup ? 'Create account & send verification' : 'Sign in'}
            </button>
          </div>
        </form>

        <div style="margin-top:14px;text-align:center;">
          ${
            isReset
              ? `<button type="button" class="btn-ghost btn-sm" data-auth-mode="login">Back to sign in</button>`
              : `<button type="button" class="btn-ghost btn-sm" data-auth-mode="reset">Forgot password?</button>`
          }
        </div>
        ${
          isReset
            ? ''
            : `<p class="small muted" style="margin:16px 0 0;padding-top:12px;border-top:1px solid var(--line);text-align:center;">Your data is stored in Google Firebase. Other users cannot see it. The project owner can access it through the Firebase Console. It is not end-to-end encrypted.</p>`
        }
      </div>
    </div>
  `;
}

export function renderVerifyEmailScreen(email) {
  return `
    <div class="auth-shell">
      <div class="auth-card">
        <h1 class="hero-title">Verify your email</h1>
        <div class="hero-divider" aria-hidden="true"><span class="hero-diamond"></span></div>
        <p>We sent a verification link to <strong>${esc(email || '')}</strong>.</p>
        <p class="muted">For privacy, your diary and data stay locked until your email is verified.</p>
        <div class="btn-row">
          <button type="button" class="btn-primary" id="verify-check">I verified — continue</button>
          <button type="button" class="btn-ghost" id="verify-resend">Resend email</button>
          <button type="button" class="btn-ghost" id="verify-logout">Sign out</button>
        </div>
      </div>
    </div>
  `;
}

export function renderDeleteModal() {
  return `
    <div class="modal-backdrop" id="delete-modal">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="del-title">
        <h2 id="del-title">Delete account permanently?</h2>
        <p class="muted">This deletes your profile, all diary entries, habits, synced photos, and every module from Firestore, then removes your login.</p>
        <form id="delete-account-form">
          <label>
            <span class="field-label">Current password (required for security)</span>
            <input class="w" type="password" name="password" required autocomplete="current-password">
          </label>
          <label>
            <span class="field-label">Type DELETE to confirm</span>
            <input class="w" type="text" name="confirm" required autocomplete="off" placeholder="DELETE">
          </label>
          <div class="btn-row">
            <button type="submit" class="btn-danger">Delete everything</button>
            <button type="button" class="btn-ghost" id="delete-modal-cancel">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
