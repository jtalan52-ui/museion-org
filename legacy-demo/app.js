/* MUSEION shared module: data store, accounts, sessions, roles. Demo only: runs in the browser, so it is not real security. */
(function () {
    const K = 'museion_v2', SS = 'museion_session', FL = 'museion_flash', ME = 'Alex Morgan';
    const hrs = n => new Date(Date.now() - n * 36e5).toISOString(), mon = o => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - o); return d.toISOString().slice(0, 7) };
    const _seed = () => ({
        users: [['u1', 'Alex Morgan', 'alex@citymuseum.org', 'Administrator', 'All collections', 'Active', 0.1], ['u2', 'Maya Chen', 'maya@citymuseum.org', 'Registrar', 'Archaeology', 'Active', 2], ['u3', 'James Okafor', 'james@citymuseum.org', 'Curator', 'Decorative arts', 'Active', 26], ['u4', 'Flora Park', 'flora@citymuseum.org', 'Conservator', 'Fine art', 'Active', 72], ['u5', 'John Tailor', 'john@citymuseum.org', 'Conservator', 'Fine art', 'Invited', null], ['u6', 'Sofia Reyes', 'sofia@citymuseum.org', 'Researcher', 'Natural history', 'Active', 200], ['u7', 'Oliver Reed', 'oliver@citymuseum.org', 'Researcher', 'Natural history', 'Suspended', 300]].map(([id, name, email, role, access, status, h]) => ({ id, name, email, role, access, status, la: h == null ? null : hrs(h) })),
        objects: [['OBJ-0398', 'Landscape at Dusk', 'Fine art', 'Storage B, Rack 3', 'In storage', 5], ['OBJ-0377', 'Silver ceremonial bowl', 'Decorative arts', 'Hartfield Museum', 'On loan', 3], ['OBJ-0351', 'Botanical study, plate V', 'Natural history', 'Conservation lab', 'Conservation', 2], ['OBJ-0340', 'Woven ceremonial cloth', 'Decorative arts', 'Gallery 01', 'On display', 1], ['OBJ-0322', 'Bronze ceremonial vessel', 'Archaeology', 'Gallery 02, Case 4', 'On display', 4], ['OBJ-0305', 'Marble torso fragment', 'Archaeology', 'Storage A, Shelf 2', 'In storage', 5], ['OBJ-0291', 'Oil study of a harbour', 'Fine art', 'Gallery 03', 'On display', 3], ['OBJ-0276', 'Porcelain tea service', 'Decorative arts', 'Gallery 01', 'On display', 2], ['OBJ-0264', 'Fossil fern slab', 'Natural history', 'Storage C, Drawer 7', 'Needs inspection', 1], ['OBJ-0250', 'Silk court robe', 'Decorative arts', 'Storage B, Rack 1', 'In storage', 0], ['OBJ-0233', 'Etruscan mirror', 'Archaeology', '', 'Needs inspection', 0], ['OBJ-0219', 'Pressed herbarium album', 'Natural history', 'Reading room', 'On display', 4]].map(([id, name, collection, location, status, m]) => ({ id, name, collection, location, status, m: mon(m) })),
        requests: [{ id: 'r1', type: 'New accession record', title: 'Attic red-figure amphora', by: 'Maya Chen', pri: 'High priority', note: 'Provenance and condition report attached. Ready for final accession review.', obj: { name: 'Attic red-figure amphora', collection: 'Archaeology', location: 'Gallery 02, Case 12', status: 'On display' }, status: 'pending', t: hrs(3) },
        { id: 'r2', type: 'Outgoing loan request', title: 'Loan: Oil study of a harbour', by: 'James Okafor', pri: 'Due today', note: 'Loan to Hartfield Museum for a spring exhibition.', objId: 'OBJ-0291', status: 'pending', t: hrs(5) },
        { id: 'r3', type: 'Collection access request', title: 'Researcher access: Sofia Reyes', by: 'Sofia Reyes', pri: 'Standard', note: 'Requests access to Archaeology records for research.', userId: 'u6', access: 'Archaeology', status: 'pending', t: hrs(20) },
        { id: 'r4', type: 'Conservation treatment', title: 'Landscape at Dusk', by: 'Flora Park', pri: 'High priority', note: 'Surface cleaning and varnish check recommended.', objId: 'OBJ-0398', status: 'pending', t: hrs(28) },
        { id: 'r5', type: 'Object record update', title: 'Silk court robe: new location', by: 'Maya Chen', pri: 'Standard', note: 'Move to Gallery 04 for the textile display.', objId: 'OBJ-0250', newLoc: 'Gallery 04', status: 'pending', t: hrs(30) }],
        audit: [['User invitation sent', 'john@citymuseum.org', 'perm', 2], ['Loan request approved', 'Loan #1176', 'record', 4], ['Access permissions updated', 'Maya Chen', 'perm', 26], ['Accession submitted for review', 'Attic red-figure amphora', 'record', 3], ['Failed sign-in attempt', 'unknown@example.com', 'auth', 1, 'Blocked', '203.0.113.9'], ['Inventory report generated', 'Collection overview', 'report', 6]].map(([event, target, cat, h, result, ip]) => ({ event, target, cat, user: result ? 'Unknown' : ME, ip: ip || '192.0.2.18', result: result || 'Success', t: hrs(h) })),
        reports: [{ id: 'p1', name: 'Collection overview', by: 'Alex Morgan', t: hrs(6), period: 'This month', status: 'Ready' }, { id: 'p2', name: 'Loans & movements', by: 'James Okafor', t: hrs(30), period: 'Last 30 days', status: 'Ready' }],
        settings: { name: 'City Museum', addr: 'city.museion.example.org', email: 'collections@citymuseum.org', tz: 'UTC (Coordinated Universal Time)', lang: 'English (United Kingdom)', prefix: 'OBJ', tfa: true, timeout: true, lock: false, aAcc: true, aLoan: true, aAcs: true, nUrg: true, nFail: true, nWeek: true }
    });
    const H = s => { let x = 5381; for (const c of String(s)) x = (x * 33 ^ c.charCodeAt(0)) >>> 0; return x.toString(36) };
    const CRED = { u1: ['admin', 'admin123'], u2: ['registrar', 'registrar123'], u3: ['curator', 'curator123'], u4: ['conservator', 'conservator123'], u6: ['researcher', 'researcher123'] };
    function seed() { const s = _seed(); s.users.forEach(u => { const c = CRED[u.id]; u.username = c ? c[0] : u.email.split('@')[0]; if (c) u.pw = H(c[1]) }); s.users.push({ id: 'u8', name: 'Sam Rivera', email: 'sam@citymuseum.org', role: 'Museum Staff', access: 'All collections', status: 'Active', la: hrs(6), username: 'staff', pw: H('staff123') }); return s }
    function save(S) { try { localStorage.setItem(K, JSON.stringify(S)) } catch (e) { } }
    function load() {
        let s; try { s = JSON.parse(localStorage.getItem(K)) } catch (e) { } let d = !s; if (!s) s = seed();
        s.users.forEach(u => { const c = CRED[u.id]; if (!u.username || (c && u.username == u.email.split('@')[0])) { u.username = c ? c[0] : u.email.split('@')[0]; d = 1 } if (c && !u.pw) { u.pw = H(c[1]); d = 1 } });
        if (!s.users.some(u => u.username == 'staff')) { s.users.push(seed().users.find(u => u.id == 'u8')); d = 1 }
        if (d) save(s); return s
    }
    const PERM = { Administrator: { admin: 1, add: 'direct', edit: 1, del: 1 }, Registrar: { add: 'request', edit: 1 }, Curator: { add: 'request', edit: 1 }, Conservator: { edit: 1 }, 'Museum Staff': { add: 'request', edit: 1 }, Researcher: {} };
    const home = u => u && u.role == 'Administrator' ? 'admin.html' : 'inventory.html';
    function log(S, event, target, cat, user, result) { S.audit.unshift({ event, target, cat, user: user || ME, ip: '192.0.2.18', result: result || 'Success', t: new Date().toISOString() }) }
    const sget = () => { let v = null; try { v = sessionStorage.getItem(SS) } catch (e) { } if (!v && String(window.name).indexOf('museion:') == 0) v = window.name.slice(8); return v };
    const sset = v => { try { sessionStorage.setItem(SS, v) } catch (e) { } window.name = 'museion:' + v };
    function me(S) { const id = sget(); return id && S.users.find(u => u.id == id && u.status == 'Active') || null }
    function login(un, pw) {
        const S = load(), u = S.users.find(x => String(x.username).toLowerCase() == String(un).trim().toLowerCase());
        if (!u || !u.pw || u.pw != H(pw)) { log(S, 'Failed sign-in attempt', un || 'unknown', 'auth', 'Unknown', 'Blocked'); save(S); return { err: u && !u.pw ? 'This account has no password yet. Sign up with the same username to accept your invitation.' : 'Wrong username or password.' } }
        if (u.status != 'Active') { log(S, 'Blocked sign-in', u.name, 'auth', u.name, 'Blocked'); save(S); return { err: u.status == 'Suspended' ? 'This account is suspended. Please contact an Administrator.' : 'This invitation is not active yet.' } }
        u.la = new Date().toISOString(); log(S, 'Signed in', u.name, 'auth', u.name); save(S); sset(u.id); return { user: u }
    }
    function signup(name, un, pw) {
        const S = load(), ex = S.users.find(x => String(x.username).toLowerCase() == un.toLowerCase());
        if (ex && ex.status == 'Invited' && !ex.pw) { ex.pw = H(pw); ex.status = 'Active'; ex.name = name.trim(); log(S, 'Invitation accepted', ex.name, 'perm', ex.name); save(S); return { ok: 1, msg: 'Invitation accepted as ' + ex.role + '. You can log in now.' } }
        if (ex) return { err: 'That username is already taken.' };
        S.users.push({ id: 'u' + Date.now().toString(36), name: name.trim(), email: un + '@signup.local', role: 'Researcher', access: 'All collections', status: 'Active', la: null, username: un, pw: H(pw) });
        log(S, 'Account created', name.trim(), 'perm', name.trim()); save(S); return { ok: 1, msg: 'Account created with view-only access. You can log in now.' }
    }
    function guard(only) {
        const S = load(), u = me(S); if (!u) { location.replace('login.html'); throw new Error('redirect') }
        if (only && !only.includes(u.role)) { location.replace(home(u)); throw new Error('redirect') } return u
    }
    function logout() { try { sessionStorage.removeItem(SS) } catch (e) { } window.name = ''; location.href = 'login.html' }
    function pages() {
        const p = document.body && document.body.dataset.page, $ = id => document.getElementById(id);
        if (p == 'login') {
            const le = $('le'), lf = $('lf');
            const loginError = () => { if (le) le.textContent = 'Unable to start sign-in. Please refresh the page or try another browser. Your browser data has not been deleted.' };
            if (lf) lf.onsubmit = e => {
                e.preventDefault(); if (le) le.textContent = '';
                try { const r = login($('u').value, $('p').value); if (r.err) { if (le) le.textContent = r.err } else location.href = home(r.user) }
                catch (error) { console.error('Sign-in failed:', error); loginError() }
            };
            try {
                const u = me(load()); if (u) return location.replace(home(u)); let f = null; try { f = sessionStorage.getItem(FL); sessionStorage.removeItem(FL) } catch (e) { } if (f && $('ok')) $('ok').textContent = f;
            } catch (error) { console.error('Sign-in initialization failed:', error); loginError() }
            const rs = $('rs'); if (rs) rs.onclick = e => { e.preventDefault(); try { localStorage.removeItem(K); sessionStorage.clear() } catch (x) { } window.name = ''; if (le) le.textContent = ''; const ok = $('ok'); if (ok) ok.textContent = 'Demo data reset. Log in with admin / admin123.' };
        }
        if (p == 'signup') {
            const sf = $('sf'); if (sf) sf.onsubmit = e => {
                e.preventDefault(); $('se').textContent = ''; if ($('sp').value !== $('sc').value) return $('se').textContent = 'Passwords do not match.';
                const r = signup($('fn').value, $('su').value.trim(), $('sp').value); if (r.err) return $('se').textContent = r.err; try { sessionStorage.setItem(FL, r.msg) } catch (e) { } location.href = 'login.html'
            }
        }
    }
    window.MU = { K, load, save, seed, me, guard, logout, home, PERM, log, login, signup };
    pages();
})();
