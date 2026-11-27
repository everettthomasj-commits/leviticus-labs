// Runs in the Leviticus Labs page.

// 0. Branded "starting" screen while Harness is down, instead of Chrome's connection error (sw.js).
navigator.serviceWorker?.register('./leviticus-sw.js').catch(() => {});

// 1. Window title: Harness sets "<chat> — DeepSeek Harness"; show "Leviticus Labs — <chat>" (taskbar, Alt+Tab).
const fixTitle = () => {
  let t = document.title.replace('DeepSeek Harness', 'Leviticus Labs');
  const chat = /^(.*\S)\s+[—–-]\s+Leviticus Labs$/.exec(t);
  if (chat) t = `Leviticus Labs — ${chat[1]}`;
  if (t !== document.title) document.title = t;
};
new MutationObserver(fixTitle).observe(document.head, { subtree: true, childList: true, characterData: true });
fixTitle();

// 2. Update in place: when the window comes back into focus (e.g. its taskbar icon is clicked) and a newer
// version has been installed since this page loaded, reload this same window. install.sh writes skin-rev.
let loadedRev;
const checkForUpdate = async () => {
  try {
    const rev = (await (await fetch('./skin-rev', { cache: 'no-store' })).text()).trim();
    if (loadedRev === undefined) loadedRev = rev;
    else if (rev && rev !== loadedRev) location.reload();
  } catch { /* Harness restarting: try again on the next focus */ }
};
checkForUpdate();
addEventListener('focus', checkForUpdate);

// 3. /clear, as in Claude Code: start a fresh chat (the old one stays in the sidebar). Harness has no such
// command, so sending exactly "/clear" is caught here and turned into a click on its New session button.
// shortcut: not listed in the / menu; a real Harness command plugin would be needed for that.
const COMPOSER = '[contenteditable="true"], textarea';
const isClear = box => !!box && (box.value ?? box.textContent).trim() === '/clear';
const composerOf = () => document.querySelector(COMPOSER);
const newSession = () => [...document.querySelectorAll('button')]
  .find(b => /^new session$/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
// Harness's editor keeps its own text model and only accepts edits through beforeinput (execCommand,
// paste and direct DOM edits get reverted), so select everything and send it a delete.
const emptyComposer = () => {
  const box = composerOf();
  if (!box) return;
  box.focus();
  const all = document.createRange(); all.selectNodeContents(box);
  getSelection().removeAllRanges(); getSelection().addRange(all);
  box.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
};
const clearChat = e => {
  e.preventDefault(); e.stopImmediatePropagation();
  // Harness keeps a draft per chat and restores it, so: empty this chat's draft, let it save, switch, empty again.
  emptyComposer();
  setTimeout(() => { newSession()?.click(); setTimeout(emptyComposer, 400); }, 150);
};
addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && isClear(e.target.closest?.(COMPOSER))) clearChat(e);
}, true);
addEventListener('click', e => {
  const send = e.target.closest?.('button[class*="_primary"]');
  if (send && isClear(composerOf())) clearChat(e);
}, true);

// 4. VS Code-style top bar: logo on the left, the current project in the middle; clicking it lists recent
// projects and their chats. It sits in the window's title bar (the installed app's window-controls overlay;
// skin.css falls back to a slim bar when the overlay is off). Harness's sidebar stays mounted but hidden
// (skin.css): this menu reads its rows and clicks them, so every action still goes through Harness itself.
const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sidebarRows = () => [...document.querySelectorAll('[class*="sidebarCol"] [data-row-key]')];
const titleOf = row => row.querySelector('[class*="_title"]')?.textContent.trim() ?? '';
// Projects in sidebar order, each with the chats listed under it.
const projects = () => {
  const out = [];
  for (const row of sidebarRows()) {
    const key = row.dataset.rowKey;
    if (key.startsWith('workspace:')) out.push({ name: titleOf(row), row, chats: [] });
    else if (key.startsWith('session:') && out.length) out.at(-1).chats.push({ name: titleOf(row), row, open: row.getAttribute('aria-selected') === 'true' });
  }
  return out;
};
const currentProject = () => {
  const all = projects();
  return all.find(p => p.chats.some(c => c.open))
    ?? all.find(p => p.row.querySelector('[class*="folderActive"]'))
    ?? all[0];
};
const clickLabel = label => document.querySelector(`[class*="sidebarCol"] button[aria-label="${label}"]`)?.click();

const bar = h('div', { id: 'lv-bar' },
  h('span', { id: 'lv-logo', ariaHidden: 'true' }),
  h('span', { id: 'lv-brand' }, 'Leviticus ', h('em', {}, 'Labs')),
  h('button', { id: 'lv-project', type: 'button', ariaHasPopup: 'menu' }, h('span', { id: 'lv-project-name' }), h('span', { className: 'lv-caret', ariaHidden: 'true' })));
const menu = h('div', { id: 'lv-menu', role: 'menu', hidden: true });
// Chat / Code: this page is the Code app. The desktop window keeps the Chat app loaded beside it and switches
// instantly (app/preload.js); in a plain browser, the Chat app's own page opens instead.
const toChat = () => (window.leviticus?.switchTo ? window.leviticus.switchTo('chat') : (location.href = '/leviticus/index.html'));
const apps = h('div', { id: 'lv-apps', role: 'tablist', ariaLabel: 'Apps' },
  h('button', { type: 'button', role: 'tab', ariaSelected: 'false', title: 'Chat (Ctrl+1)', onclick: toChat }, 'Chat'),
  h('button', { type: 'button', role: 'tab', ariaSelected: 'true' }, 'Code'));
bar.insertBefore(apps, bar.querySelector('#lv-project'));

// A chat in the menu: open it, or "⋯" for Delete chat, which needs a second click within 4s to go through.
// Harness has no real delete ("sessions can be archived but never deleted"), so Delete archives the chat:
// gone from every list, recoverable inside Harness.
const chatRow = c => {
  const del = h('button', { type: 'button', className: 'lv-item lv-delete', hidden: true }, 'Delete chat');
  let armed;
  del.onclick = () => {
    if (!armed) {
      del.classList.add('lv-armed'); del.textContent = 'Click again to delete';
      armed = setTimeout(() => { armed = null; del.classList.remove('lv-armed'); del.textContent = 'Delete chat'; }, 4000);
      return;
    }
    clearTimeout(armed);
    c.row.querySelector('button[aria-label="Archive session"]')?.click();
    closeMenu();
  };
  const dots = h('button', { type: 'button', className: 'lv-item lv-dots', title: 'Chat options', ariaLabel: `Options for ${c.name}` }, '⋯');
  dots.onclick = () => { del.hidden = !del.hidden; };
  return h('div', { className: 'lv-chatline' },
    h('div', { className: 'lv-chatrow' }, item(c.name, () => c.row.click(), 'lv-chat' + (c.open ? ' lv-open' : '')), dots),
    del);
};
const item = (text, onPick, cls = '') => h('button', { type: 'button', role: 'menuitem', className: `lv-item ${cls}`, onclick: () => { closeMenu(); onPick(); } }, text);
const openMenu = () => {
  const now = currentProject();
  menu.replaceChildren(h('div', { className: 'lv-heading' }, 'Recent projects'));
  for (const p of projects()) {
    const head = h('div', { className: 'lv-project' + (p === now ? ' lv-current' : '') },
      item(p.name, () => (p.chats[0]?.row ?? p.row).click(), 'lv-project-name'),
      item('+', () => clickLabel(`New session in ${p.name}`), 'lv-new'));
    head.lastChild.title = `New chat in ${p.name}`;
    menu.append(head, ...p.chats.slice(0, 6).map(chatRow));
  }
  menu.append(h('div', { className: 'lv-sep' }),
    item('Open folder as project…', () => clickLabel('Add workspace')),
    // Settings lives in the hidden sidebar's account menu (also Ctrl+Alt+,): open that menu, pick Settings.
    item('Settings  (models, API keys)', () => setTimeout(() => {
      // Deferred: opened during this click, the account menu would see the same click as "outside" and close.
      clickLabel('Account menu');
      // it takes a moment to open: wait for its Settings item (up to 2s), then pick it
      let tries = 0;
      const pick = setInterval(() => {
        const s = [...document.querySelectorAll('[role="menuitem"]')].find(m => !m.closest('#lv-menu') && m.textContent.trim().startsWith('Settings'));
        if (s || ++tries > 40) { clearInterval(pick); s?.click(); }
      }, 50);
    }, 50)),
    item('Plugins', () => clickLabel('Plugins')),
    item('Automation tasks', () => clickLabel('Automation tasks')));
  menu.hidden = false;
  bar.querySelector('#lv-project').setAttribute('aria-expanded', 'true');
  menu.querySelector('.lv-item')?.focus();
};
const closeMenu = () => { menu.hidden = true; bar.querySelector('#lv-project').setAttribute('aria-expanded', 'false'); };
bar.querySelector('#lv-project').onclick = () => (menu.hidden ? openMenu() : closeMenu());
addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeMenu(); });
addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !bar.contains(e.target)) closeMenu(); }, true);

// Keep the project name current as chats and projects change.
const showProject = () => {
  const name = currentProject()?.name ?? 'Leviticus Labs';
  const label = bar.querySelector('#lv-project-name');
  if (label.textContent !== name) label.textContent = name;
};
// 5. Model picker: model names only ("Opus 5.5", not "Anthropic: Claude Opus 5.5"). The pill shows just the
// model (skin.css); clicking it opens Model and Effort. The label's text node is edited in place (not
// replaced), so Harness can still update it later.
// OpenRouter's Auto is shown as "Best value" (the permission mode is called Auto).
const shortModelName = s => (s.trim() === 'Auto' ? 'Best value' : s.replace(/^[^:]{1,30}:\s*/, '').replace(/^Claude\s+/, ''));
const tidyModelPicker = () => {
  for (const label of document.querySelectorAll('[data-slot="conversation.input.model.label"]')) {
    const text = label.firstChild;
    if (text?.nodeType === Node.TEXT_NODE && shortModelName(text.nodeValue) !== text.nodeValue) text.nodeValue = shortModelName(text.nodeValue);
  }
  for (const item of document.querySelectorAll('[role="menu"] [data-model-id="openrouter/auto"]')) {
    const walk = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.nodeValue.trim() === 'Auto') n.nodeValue = 'Best value';
  }
};

// 5b. Leviticus wording instead of the engine's, in place (text nodes only, so the engine can still update them).
// The engine's own hidden sidebar is left alone: the project menu reads names from it.
const WORDS = new Map([
  ['Standard mode', 'Code'], ['Default workspace', 'Home'], ['default-workspace', 'Home'],
  ['API key is invalid', 'Model sign-in problem: check your key in Settings'],
]);
const relabel = () => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const v = n.nodeValue;
    if (v.length > 40 || !v.trim()) continue;
    const t = v.trim();
    let to = WORDS.get(t);
    if (!to && t === 'Completed in' && n.parentElement?.closest('[data-turn-process]')) to = 'Worked for';
    if (to && !n.parentElement?.closest('[class*="sidebarCol"]')) n.nodeValue = v.replace(t, to);
  }
  // Failure text: drop the HTTP status the engine puts in front ("402 Daily spending cap…").
  for (const el of document.querySelectorAll('[class*="turnErrorMessage"]')) {
    const n = el.firstChild;
    if (n?.nodeType === Node.TEXT_NODE && /^\d{3}:?\s/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/^\d{3}:?\s+/, '');
  }
};

// 5c. Live line: under the dots (skin.css hides the steps while a reply runs), say what it is doing now and for how long.
const startedAt = new WeakMap();
const liveStep = () => {
  const run = document.querySelector('[data-chat-running]');
  if (!run) return;
  if (!startedAt.has(run)) startedAt.set(run, Date.now());
  let step = 'Thinking';
  // The newest step's own title ("Running Bash · wait a moment", "Analyzing the request · …"), skipping context-only rows.
  for (let el = run.previousElementSibling; el && el.getAttribute('data-chat-flow-kind') !== 'user'; el = el.previousElementSibling) {
    const title = [...el.querySelectorAll('button[aria-expanded][data-process-activity]')].filter(b => b.dataset.processActivity !== 'context').at(-1);
    const t = (title?.innerText ?? (el.getAttribute('data-chat-flow-kind') === 'assistant-step' ? el.innerText : '')).replace(/\s+/g, ' ').trim();
    if (t) { step = t.length > 70 ? t.slice(0, 69).trimEnd() + '…' : t; break; }
  }
  const s = Math.round((Date.now() - startedAt.get(run)) / 1000);
  const line = s >= 2 ? `${step} · ${s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's'}` : step;
  if (run.dataset.lvStep !== line) run.dataset.lvStep = line;
};
setInterval(liveStep, 1000);

// 6. Suggested next step, as in Claude Code: the agent ends a reply with <!-- next: … --> when there is an obvious
// next message (AGENTS.md). Harness shows that line as text: hide it, put the suggestion in the empty message
// box's placeholder, and let Tab type it in (through beforeinput, the only way Harness's editor accepts text).
// Type text into Harness's editor at the caret. It takes beforeinput when it owns the selection; when it ignores
// that (it does after normal typing), execCommand inserts at the caret and the editor picks the change up.
const typeInto = (box, text) => {
  box.focus();
  // Re-place the caret at the end (where it already is): the editor then trusts the selection and takes the text.
  const end = document.createRange();
  end.selectNodeContents(box);
  end.collapse(false);
  getSelection().removeAllRanges();
  getSelection().addRange(end);
  const ev = new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true });
  box.dispatchEvent(ev);
  if (!ev.defaultPrevented) document.execCommand('insertText', false, text);
};
const NEXT = /<!--\s*next:\s*([\s\S]*?)\s*-->\s*$/i;
let suggestion = '', lastReply = null;
const running = () => !!document.querySelector('[data-chat-running]');
const nextStep = () => {
  const replies = document.querySelectorAll('[class*="_markdown_"]');
  const latest = replies[replies.length - 1] ?? null;
  let found = '';
  for (const md of replies) {
    const walk = document.createTreeWalker(md, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (!n.nodeValue.includes('<!--')) continue;
      const m = NEXT.exec(n.nodeValue);
      if (!m) continue;
      if (md === latest) found = m[1].trim();
      n.nodeValue = n.nodeValue.replace(NEXT, '');
      const p = n.parentElement;
      if (p && p !== md && !p.textContent.trim()) p.style.display = 'none';
    }
  }
  // A new reply replaces the suggestion (with its own, or none); the same reply keeps it once its marker is hidden.
  if (latest !== lastReply) { lastReply = latest; suggestion = found; } else if (found) suggestion = found;
  const ph = document.querySelector('[data-composer-placeholder="true"]');
  if (!ph) return;
  ph.dataset.lvOriginal ??= ph.textContent;
  const show = !!suggestion && !running();
  const want = show ? suggestion : ph.dataset.lvOriginal;
  if (ph.textContent !== want) ph.textContent = want;
  ph.classList.toggle('lv-next', show);
};
addEventListener('keydown', e => {
  if (e.key !== 'Tab' || e.shiftKey || !suggestion || running()) return;
  const box = e.target.closest?.('[data-composer-input]');
  if (!box || box.textContent.trim()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  typeInto(box, suggestion);
}, true);

// 7. Tab autocomplete: after a short pause in typing, the desktop window (app/preload.js) predicts the rest of the
// sentence; it shows grey right after the caret and Tab types it in. Only with the caret at the end of the text.
const predictEl = h('span', { id: 'lv-predict', hidden: true });
let prediction = '', predictTimer = 0, predictFor = '';
const caretAtEnd = box => {
  const sel = getSelection();
  if (!sel.rangeCount || !sel.isCollapsed || !box.contains(sel.focusNode)) return false;
  const rest = document.createRange();
  rest.selectNodeContents(box);
  rest.setStart(sel.focusNode, sel.focusOffset);
  return !rest.toString().replace(/\n$/, '').length;
};
const hidePrediction = () => { prediction = ''; predictEl.hidden = true; };
const showPrediction = box => {
  let rect = getSelection().getRangeAt(0).getBoundingClientRect();
  if (!rect.height) rect = box.getBoundingClientRect();
  const cs = getComputedStyle(box);
  Object.assign(predictEl.style, { left: `${rect.right}px`, top: `${rect.top}px`, font: cs.font, lineHeight: cs.lineHeight });
  predictEl.textContent = prediction;
  predictEl.hidden = false;
};
document.addEventListener('input', e => {
  const box = e.target.closest?.('[data-composer-input]');
  if (!box) return;
  hidePrediction();
  clearTimeout(predictTimer);
  if (!window.leviticus?.complete) return;
  predictTimer = setTimeout(async () => {
    const text = box.innerText.replace(/\n$/, '');
    if (text.trim().length < 4 || text.startsWith('/') || !caretAtEnd(box)) return;
    const replies = document.querySelectorAll('[class*="_markdown_"]');
    predictFor = text;
    const next = await window.leviticus.complete(text, replies[replies.length - 1]?.innerText.slice(-800));
    if (next && predictFor === text && box.innerText.replace(/\n$/, '') === text && caretAtEnd(box)) { prediction = next; showPrediction(box); }
  }, 450);
}, true);
addEventListener('keydown', e => {
  if (!prediction) return;
  const box = e.target.closest?.('[data-composer-input]');
  if (e.key === 'Tab' && !e.shiftKey && box) {
    e.preventDefault(); e.stopImmediatePropagation();
    const text = prediction;
    hidePrediction();
    typeInto(box, text);
  } else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) hidePrediction();
}, true);
document.addEventListener('focusout', e => { if (e.target.closest?.('[data-composer-input]')) hidePrediction(); }, true); // only the message box losing focus

let queued = false;
const mountBar = () => {
  if (queued) return; // the chat streams many DOM changes; refresh at most once per frame
  queued = true;
  requestAnimationFrame(() => { queued = false; if (!bar.isConnected) document.body.append(bar, menu); if (!predictEl.isConnected) document.body.append(predictEl); showProject(); tidyModelPicker(); relabel(); liveStep(); nextStep(); });
};
new MutationObserver(mountBar).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
if (document.body) mountBar(); else addEventListener('DOMContentLoaded', mountBar);
