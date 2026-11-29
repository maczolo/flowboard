/* Pure helpers from the optional collaboration server. No HTTP server is started. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { base32Encode, base32Decode, totpCode, verifyTotp, calendarICS, publicUser } = require('../server.js');

test('TOTP codes round-trip and reject wrong values', () => {
  const secret = base32Encode(Buffer.from('flowboard-test-secret-1234'));
  assert.equal(Buffer.from(base32Decode(secret)).toString(), 'flowboard-test-secret-1234');
  const code = totpCode(secret, Date.now());
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotp(secret, code), true);
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal(verifyTotp(secret, wrong), false);
  assert.equal(verifyTotp(secret, '12345'), false);
});

test('publicUser hides two-factor secrets', () => {
  const safe = publicUser({
    id: 'u1', name: 'Test', passwordHash: 'hash',
    twoFactorPending: 'pending',
    twoFactor: { enabled: true, secret: 'SECRET', recoveryCodes: ['A1', 'B2'] },
  });
  assert.equal(safe.passwordHash, undefined);
  assert.equal(safe.twoFactorPending, undefined);
  assert.equal(safe.twoFactor.secret, undefined);
  assert.equal(safe.twoFactor.enabled, true);
  assert.equal(safe.twoFactor.recoveryLeft, 2);
});

test('calendarICS builds a valid feed and filters by board', () => {
  const due = Date.UTC(2026, 11, 24, 12, 0, 0);
  const boards = [
    {
      id: 'b1', title: 'Board, One', lists: [{ id: 'l1', title: 'To do', cards: [
        { id: 'c1', title: 'Ship it', desc: 'A; B', due },
        { id: 'c2', title: 'Archived', due, archived: true },
        { id: 'c3', title: 'No due', due: null },
      ] }],
    },
    { id: 'b2', title: 'Board Two', lists: [{ id: 'l2', title: 'To do', cards: [{ id: 'c4', title: 'Other', due }] }] },
  ];
  const all = calendarICS(boards);
  assert.match(all, /BEGIN:VCALENDAR/);
  assert.match(all, /SUMMARY:Ship it/);
  assert.match(all, /SUMMARY:Other/);
  assert.doesNotMatch(all, /SUMMARY:Archived/);
  assert.match(all, /DESCRIPTION:Board\\, One · To do · A\\; B/);
  const one = calendarICS(boards, 'b1');
  assert.match(one, /SUMMARY:Ship it/);
  assert.doesNotMatch(one, /SUMMARY:Other/);
});
