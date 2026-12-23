// Keeps the budget in one JSON file inside a private GitHub repository.
// The access key stays in this browser's localStorage. It is never part of the data or the backups.
const Sync = (() => {
  const KEY = 'masareef.sync', FILE = 'data/masareef.json', API = 'https://api.github.com/repos/';
  let hooks, timer, busy = false, again = false, remoteCopy = null, status = 'off';

  const meta = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const patch = p => { const m = meta(); if (m) localStorage.setItem(KEY, JSON.stringify({ ...m, ...p })); };
  const set = s => { status = s; hooks.status(); };
  const err = code => Object.assign(new Error(String(code)), { code });

  const toB64 = text => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
  const fromB64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));

  async function call(m, path, options = {}) {
    let r;
    try {
      r = await fetch(API + m.repo + path, { cache: 'no-store', ...options, headers: {
        Accept: 'application/vnd.github+json', Authorization: `Bearer ${m.key}` } });
    } catch { throw err('offline'); }
    if (!r.ok) throw err(r.status);
    return r.json();
  }
  async function read(m) {
    let f;
    try { f = await call(m, '/contents/' + FILE); } catch (e) { if (e.code === 404) return null; throw e; }
    try { return { sha: f.sha, state: Engine.clean(JSON.parse(fromB64(f.content))) }; } catch { throw err('badfile'); }
  }
  async function write(m, state, sha) {
    const r = await call(m, '/contents/' + FILE, { method: 'PUT',
      body: JSON.stringify({ message: 'Update budget data', content: toB64(JSON.stringify(state)), ...(sha && { sha }) }) });
    return r.content.sha;
  }
  // Financial data must never land somewhere the public can read.
  async function checkPrivate(m) {
    const repo = await call(m, '');
    if (repo.private !== true || repo.has_pages) throw err('public');
  }

  async function cycle() {
    let m = meta();
    if (!m || hooks.paused()) return;
    set('busy');
    const remote = await read(m);
    m = meta(); if (!m) return;
    if (remote && remote.sha !== m.sha) {
      const same = JSON.stringify(remote.state) === JSON.stringify(hooks.get());
      if (!same && m.dirty) { remoteCopy = remote; set('conflict'); return; }
      if (!same) {
        if (!hooks.canApply()) { timer = setTimeout(run, 5000); return; }
        hooks.apply(remote.state);
      }
      patch({ sha: remote.sha, dirty: false });
    } else if (m.dirty || !remote) {
      await checkPrivate(m);
      const rev = (m = meta())?.rev; if (!m) return;
      const sha = await write(m, hooks.get(), remote?.sha);
      const changed = meta()?.rev !== rev;
      patch({ sha, dirty: changed }); if (changed) again = true;
    }
    set('ok');
  }
  async function run() {
    clearTimeout(timer);
    if (!meta()) { status = 'off'; return; }
    if (busy) { again = true; return; }
    busy = true;
    let retries = 2;
    do {
      again = false;
      try { await cycle(); } catch (e) {
        if ((e.code === 409 || e.code === 422) && retries-- > 0) again = true; // someone else wrote first: re-read
        else set(e.code === 401 ? 'auth' : e.code === 403 || e.code === 404 ? 'denied' : e.code === 'badfile' || e.code === 'public' ? e.code : 'offline');
      }
    } while (again && meta());
    busy = false;
  }

  return {
    init(h) {
      hooks = h;
      addEventListener('online', run);
      document.addEventListener('visibilitychange', () => { if (!document.hidden || meta()?.dirty) run(); });
      run();
    },
    run,
    touch() {
      const m = meta(); if (!m) return;
      patch({ dirty: true, rev: (m.rev || 0) + 1 });
      if (status === 'conflict') return;
      clearTimeout(timer); timer = setTimeout(run, 2500);
    },
    async connect(repo, key, hasLocal) {
      const m = { repo, key, sha: null, dirty: hasLocal, rev: 0 };
      await checkPrivate(m);
      localStorage.setItem(KEY, JSON.stringify(m));
      await run();
    },
    disconnect() { clearTimeout(timer); localStorage.removeItem(KEY); remoteCopy = null; set('off'); },
    resolve(useRemote) {
      if (!remoteCopy) return;
      if (useRemote) { hooks.apply(remoteCopy.state); patch({ sha: remoteCopy.sha, dirty: false }); }
      else patch({ sha: remoteCopy.sha, dirty: true });
      remoteCopy = null; run();
    },
    repo: () => meta()?.repo || null,
    status: () => status,
  };
})();
