const { test } = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs');
test('the original login and signup pages are distinct and use Supabase auth', () => {
  const login=fs.readFileSync('login.html','utf8'), signup=fs.readFileSync('signup.html','utf8'), cloud=fs.readFileSync('cloud.html','utf8');
  assert.match(login, /<form class="login" id="lf">/); assert.match(login, /Username/); assert.match(login, /href="signup.html"/);
  assert.match(signup, /<form class="login" id="sf">/); assert.match(signup, /id="su"/); assert.match(signup, /type="email"/);
  assert.match(login, /auth\.mjs/); assert.match(signup, /auth\.mjs/); assert.doesNotMatch(login, /admin123/);
  assert.doesNotMatch(cloud, /id="signup"/); assert.match(cloud, /href="login.html"/);
});
test('administrator and inventory use their restored layouts and shared dashboard module', () => {
  for (const [file, page] of [['admin.html','admin'], ['inventory.html','inventory']]) {
    const html = fs.readFileSync(file,'utf8');
    assert.match(html, new RegExp(`data-dashboard="${page}"`));
    assert.match(html, /dashboard\.mjs/);
    assert.doesNotMatch(html, /src="app\.js/);
  }
});
