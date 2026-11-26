// Runs inside the container: links the user's Claude Code skills into Harness's own skills folder, which it scans.
// Sources (mounted read-only by container.sh): ~/.claude/skills -> /claude/skills, ~/.claude/plugins -> /claude/plugins.
// Plugins: only user-wide installs, at the version Claude Code uses (installed_plugins.json). Project-only
// installs stay out. Links are named claude--*; anything else in the folder is left alone.
// Only a few are linked directly (ALWAYS, below); the rest load on demand through `skill-library`.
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

// Only ALWAYS skills are linked: every linked skill's name + description rides on every message. The rest go in a
// searchable index behind one `skill-library` skill, so they cost nothing until a task needs one.
const ALWAYS = ['deep-research', 'ponytail', 'brainstorming', 'writing-plans', 'executing-plans', 'dataviz', 'agent-reach'];
const describe = d => {
  const m = /^description:\s*(.*)$/m.exec(fs.readFileSync(path.join(d, 'SKILL.md'), 'utf8'));
  return (m ? m[1].replace(/^["'>|]\s*|["']$/g, '') : '').slice(0, 160);
};
const lib = path.join(out, 'skill-library');
fs.mkdirSync(lib, { recursive: true });
const index = [];
let linked = 0;
for (const [name, target] of links) {
  if (ALWAYS.includes(name.split('--').pop())) { fs.symlinkSync(target, path.join(out, name), 'dir'); linked++; }
  else index.push(`${name.replace(/^claude--/, '')} | ${target}/SKILL.md | ${describe(target)}`);
}
fs.writeFileSync(path.join(lib, 'INDEX.md'), index.join('\n') + '\n');
fs.writeFileSync(path.join(lib, 'SKILL.md'), `---
name: skill-library
description: ${index.length} more skills, loaded only when needed (video, YouTube, Instagram, Remotion, design, docs/pptx/xlsx/pdf, SEO, Stripe, Supabase, Expo, security and more). Use when a task might have a specialised skill.
---

Search the index, never read it whole: \`grep -i "<keyword>" ${lib}/INDEX.md\` (try 2-3 keywords).
Each line is \`name | path to its SKILL.md | description\`. Read the best match's SKILL.md and follow it like any skill;
files it mentions are relative to its folder. No good match: carry on without a skill.
`);
console.log(`Linked ${linked} Claude skills into ${out}; ${index.length} more in skill-library`);
