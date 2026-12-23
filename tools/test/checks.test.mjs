// The secret finder: what it catches and, as important, what it leaves alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { J } from './load.mjs';

// Made-up shapes, put together here so no file holds something that looks like a real key.
const CAUGHT = [
  'Password: hunter2', 'password: sunshine', 'The Wi-Fi password is Blue!Sky9', '**Password:** Tr0ub4dor', 'PIN: 4821',
  'The PIN is 0042.', 'passcode is 913377', 'The alarm code is 5512', 'pwd=letmein', 'The door code: 2580',
  '| Wi-Fi password | hunter2 |', '| Name | Password |\n|---|---|\n| Till | sunflower7 |',
  'sk-' + 'ant-api03-' + 'a1B2'.repeat(8), 'AKIA' + 'ABCD1234EFGH5678', 'ghp_' + 'a1B2c3D4'.repeat(5), 'AIza' + 'SyA1b2C3d4E5'.repeat(3).slice(0, 35),
  '-----BEGIN ' + 'RSA PRIVATE KEY-----', 'Card 4111 1111 1111 1111', '5500-0000-0000-0004', 'SSN 078-05-1120', 'social security number: 078051120',
];
const LEFT_ALONE = [
  'The password is kept in the blue notebook.', 'Where the password is kept: in the safe', 'Password: ask Lee',
  'The password is in 1Password.', 'Passwords: 1Password', 'The PIN is in the sealed envelope.', 'The PIN is 4 digits.',
  'If it says the password is wrong, call Pat.', 'The password is not written here.', 'Password: [where it is kept]',
  'The passcode is with Robin.', 'The password for the till is kept by Lee.', 'Ask who has the alarm code.',
  '| Where the password is kept | Notebook |', '| Password | Kept in the safe |', '| Who knows the PIN | Robin |',
  '| Account | Where the password is |\n|---|---|\n| Bank | Safe |',
  'Ask Pat, who can open the shared passwords: (212) 555-0152.', 'Who resets the password: 212-555-0142',
  'Call (212) 555-0142.', 'The area code is 212.', 'Order 1234567890123 shipped.', 'Call +44 7911 123456 789.',
  'Pinned notes: 2024', 'Never say your password to a caller.', 'Reset the password at https://example.com/reset',
  'The pin is on the map by the door.', 'Dates: 2026-12-23',
];

test('catches secrets', () => {
  for (const line of CAUGHT) assert.ok(J.findSecrets(line).length, line);
});

test('leaves ordinary sentences alone', () => {
  for (const line of LEFT_ALONE) assert.deepEqual(J.findSecrets(line), [], line);
});

test('gives the line and the kind, never the secret', () => {
  const found = J.findSecrets('# T\n\n<!-- note\n-->\nPassword: hunter2');
  assert.deepEqual(found, [{ line: 5, kind: 'a password or code' }]);
  assert.ok(!JSON.stringify(J.checkBinder({ 'contents.md': '# x\n- [a](a.md)', 'a.md': '# A\nPassword: hunter2' }).secrets).includes('hunter2'));
});

// Shapes added after two testers tried the warning. All made up.
const ALSO = [
  'pw: Tulip$88', 'CVV: 737', 'Backup codes: 4821 9930, 1177 0426', 'Debit card PIN 7390', 'Bank PIN - 7390', 'Alarm: 5512',
  'Username sam, password Tulip$88', 'Login: sam@example.com / Tulip$88', 'Password: sunshine (lowercase)', '## Passwords\n- Gmail: Tulip$88',
  'iPad passcode 640218', 'Disarm with 7719.', 'The safe opens 18 04 33', 'dana@example.com : Cinnamon88!', 'Security answer: Fluffy',
  'The master password is "velvet anchor ninety two".', 'Recovery phrase: apple river cloud stone table lamp', '| Door | Code |\n|---|---|\n| Back | 8065 |',
];
const ALSO_ALONE = [
  'Password changed: 2026-03-03', 'The alarm code is memorized.', 'Password help: 1-800-555-0133', '| Password manager | 1Password | 4.99 | Keep |',
  '| Wi-Fi password | Router-label |', 'Recovery phrase: written on paper in the safe', 'Tracking number 4539 1488 0343 6467 is on the label.',
  'Security code: sent to the phone', 'Error code 503 means the site is down.', 'Back door: use the brass key',
];

test('catches more shapes', () => {
  for (const line of ALSO) assert.ok(J.findSecrets(line).length, line);
});

test('leaves dates, places and order numbers alone', () => {
  for (const line of ALSO_ALONE) assert.deepEqual(J.findSecrets(line), [], line);
});
