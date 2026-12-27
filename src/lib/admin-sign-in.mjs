/** Turns what was pasted from the sign-in email into a sign-in request: the
    one-time link of our own project, or the 6 to 10 digit code.
    @param {string} pasted @param {string} email @param {string} projectUrl
    @returns {any} */
export function readSignIn(pasted, email, projectUrl) {
  const value = String(pasted ?? '').trim();
  if (/^\d{6,10}$/.test(value)) return email ? { email: email.trim().toLowerCase(), token: value, type: 'email' } : null;
  try {
    const link = new URL(value);
    if (link.origin !== new URL(projectUrl).origin || link.pathname !== '/auth/v1/verify') return null;
    const token_hash = link.searchParams.get('token_hash') || link.searchParams.get('token');
    const type = link.searchParams.get('type');
    return token_hash && ['magiclink', 'signup', 'email'].includes(type ?? '') ? { token_hash, type } : null;
  } catch { return null; }
}
