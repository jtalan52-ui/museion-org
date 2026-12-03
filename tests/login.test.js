const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function storage(initial = {}) {
  const data = { ...initial };
  return { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; }, clear: () => { for (const k in data) delete data[k]; } };
}
function page({ state, session = storage(), name = '', pageName = 'login' } = {}) {
  const elements = Object.fromEntries(['lf', 'u', 'p', 'ok', 'le'].map(id => [id, { value: '', textContent: '' }]));
  const location = { href: '', replace(url) { this.href = url; } };
  const context = vm.createContext({ document: { body: { dataset: { page: pageName } }, getElementById: id => elements[id] || null },
    window: { name }, localStorage: state || storage(), sessionStorage: session, location, console: { error() {} } });
  vm.runInContext(app, context);
  return { elements, location, context };
}
function submit(p, username, password) {
  p.elements.u.value = username; p.elements.p.value = password;
  let prevented = false;
  p.elements.lf.onsubmit({ preventDefault() { prevented = true; } });
  assert.ok(prevented, 'native form submission should be prevented');
}
test('admin and non-admin sign-in persist sessions and route to the right dashboard', () => {
  for (const [username, password, destination, roles] of [['admin', 'admin123', 'admin.html', ['Administrator']], ['curator', 'curator123', 'inventory.html', undefined]]) {
    const state = storage(), session = storage();
    const login = page({ state, session });
    submit(login, username, password);
    assert.equal(login.location.href, destination);
    const dashboard = page({ state, session, pageName: 'dashboard' });
    const user = dashboard.context.window.MU.guard(roles);
    assert.equal(user.username, username);
  }
});
test('bad credentials show an error rather than navigating', () => {
  const p = page(); submit(p, 'admin', 'incorrect');
  assert.equal(p.location.href, '');
  assert.match(p.elements.le.textContent, /wrong username or password/i);
});
test('incompatible stored data cannot cause a silent native form submission or be deleted', () => {
  const raw = '{"users":null}', state = storage({ museion_v2: raw });
  const p = page({ state });
  assert.match(p.elements.le.textContent, /unable to start sign-in/i);
  submit(p, 'admin', 'admin123');
  assert.match(p.elements.le.textContent, /unable to start sign-in/i);
  assert.equal(p.location.href, '');
  assert.equal(state.getItem('museion_v2'), raw);
});
test('login page prevents native submission when the main script is unavailable', () => {
  const html = fs.readFileSync(path.join(root, 'login.html'), 'utf8');
  const match = html.match(/<script>\s*\/\/ Keep the form[\s\S]*?<\/script>/);
  assert.ok(match, 'fallback script should exist');
  const elements = { lf: {}, le: { textContent: '' } };
  vm.runInNewContext(match[0].replace(/^<script>|<\/script>$/g, ''), { document: { getElementById: id => elements[id] } });
  let prevented = false;
  elements.lf.onsubmit({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.match(elements.le.textContent, /sign-in could not load/i);
});
