const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('all public entry points reach the shared Supabase workspace, not the old local demo', () => {
  for (const file of ['index.html','login.html','signup.html','admin.html','inventory.html']) {
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /location\.replace\('cloud\.html(?:#signup)?'\)/);
    assert.doesNotMatch(html, /src="app\.js/);
  }
});
test('shared workspace offers real sign-in and clearly labels archived data', () => {
  const html = fs.readFileSync('cloud.html', 'utf8');
  assert.match(html, /id="login"/);
  assert.match(html, /id="signup"/);
  assert.match(html, /archived browser-only demo/);
  assert.doesNotMatch(html, /admin123/);
});
