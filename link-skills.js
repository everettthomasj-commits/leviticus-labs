// Runs inside the container: links the user's Claude Code skills into Harness's own skills folder, which it scans.
// Sources (mounted read-only by container.sh): ~/.claude/skills -> /claude/skills, ~/.claude/plugins -> /claude/plugins.
// Plugins: only user-wide installs, at the version Claude Code uses (installed_plugins.json). Project-only
// installs stay out. Links are named claude--*; anything else in the folder is left alone.
// Run again any time (the launcher does on every open) to pick up new or removed skills.
const fs = require('fs');
const path = require('path');

const out = '/root/.dsh/skills';
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (f.startsWith('claude--')) fs.rmSync(path.join(out, f), { force: true });

const has = p => fs.existsSync(path.join(p, 'SKILL.md'));
const links = new Map(); // link name -> target dir
const subdirs = d => { try { return fs.readdirSync(d).map(x => path.join(d, x)).filter(has); } catch { return []; } };

for (const d of subdirs('/claude/skills')) links.set('claude--' + path.basename(d), d);
// Skills synced from claude.ai (docx, pdf, deep-research, your own…) sit one level deeper: skills/synced/<account>/<skill>.
const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
for (const acct of ls('/claude/skills/synced'))
  for (const d of subdirs(path.join('/claude/skills/synced', acct))) {
    const name = 'claude--' + path.basename(d);
    if (!links.has(name)) links.set(name, d); // a same-named local skill wins
  }

let plugins = {};
try { plugins = JSON.parse(fs.readFileSync('/claude/plugins/installed_plugins.json', 'utf8')).plugins; } catch {}
for (const [id, installs] of Object.entries(plugins)) {
  const user = installs.find(i => i.scope === 'user');
  const rel = user && /[\\/]\.claude[\\/]plugins[\\/](.+)$/i.exec(user.installPath);
  if (!rel) continue;
  const root = path.posix.join('/claude/plugins', rel[1].replace(/\\/g, '/'));
  const name = id.split('@')[0];
  if (has(root)) links.set(`claude--${name}`, root); // a plugin that is one skill (SKILL.md at its root)
  for (const d of subdirs(path.join(root, 'skills'))) links.set(`claude--${name}--${path.basename(d)}`, d);
  // Some plugins keep extra agent skills in .agents/skills (e.g. HyperFrames' captions-overlay, motion-doctrine).
  for (const d of subdirs(path.join(root, '.agents', 'skills'))) links.set(`claude--${name}--${path.basename(d)}`, d);
}

for (const [name, target] of links) fs.symlinkSync(target, path.join(out, name), 'dir');
console.log(`Linked ${links.size} Claude skills into ${out}`);
