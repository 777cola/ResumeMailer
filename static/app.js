/* ResumeMailer · 简历投递助手 — 前端逻辑 */
(function () {
'use strict';

// ── 状态 ──
let config = {};
let recipients = [];
let attachments = [];        // {name, path, size, on}
let currentJob = null;
let pollTimer = null;
let lastPreview = null;
let previewOffset = 0;
const PREVIEW_LIMIT = 1;
let previewOnlyIssues = false;
let saveRecipientsTimer = null;
let bodyChatHistory = [];
const TOKEN_KEY = 'resumemailer_token';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// 恢复出厂后刷新页面：把提示接上（toast 会随刷新消失）
setTimeout(() => {
  const notice = localStorage.getItem('rm_reset_notice');
  if (notice) { localStorage.removeItem('rm_reset_notice'); toast(notice, 'success', 12000); }
}, 600);

function toast(msg, type = 'info', ms = 3200) {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast ${type} show`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function fmtSize(n) {
  if (!n) return '0 B';
  if (n < 1024) return n + ' B';
  return n > 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
}

// ── API ──
async function api(method, url, body, retried) {
  const opts = { method, headers: {} };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) opts.headers['X-Token'] = token;
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const resp = await fetch(url, opts);
  let data = {};
  try { data = await resp.json(); } catch (e) { /* 空响应 */ }
  if (resp.status === 401 && data.need_token && !retried) {
    const t = prompt('这个实例开启了访问口令（RESUMEMAILER_TOKEN），请输入：');
    if (t) { localStorage.setItem(TOKEN_KEY, t.trim()); return api(method, url, body, true); }
    throw new Error('需要访问口令');
  }
  if (!resp.ok && data.ok !== true) {
    throw new Error(data.error || data.msg || data.detail || `请求失败 (${resp.status})`);
  }
  return data;
}

function download(url) {
  const t = localStorage.getItem(TOKEN_KEY);
  location.href = t ? url + (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(t) : url;
}

// ── Tab ──
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    $('tab-' + tab.dataset.tab).classList.add('active');
    try { history.replaceState(null, '', '#' + tab.dataset.tab); } catch (e) {}
    if (tab.dataset.tab === 'send') { previewOffset = 0; loadPreview(); }
    if (tab.dataset.tab === 'attachments') loadMailPreview();
    if (tab.dataset.tab === 'logs') { loadLogs(); loadContacts(); }
    if (tab.dataset.tab === 'guide') loadGuide();
  });
});

function openEntry(name) {
  document.querySelectorAll('.entry-card').forEach(c => {
    c.classList.toggle('active', c.dataset.entry === name);
  });
  document.querySelectorAll('.entry-panel').forEach(p => p.classList.remove('active'));
  const panel = $('entry-' + name);
  if (panel) panel.classList.add('active');
  if (name === 'ai') loadSoul();
}

document.querySelectorAll('.entry-card').forEach(card => {
  card.addEventListener('click', () => openEntry(card.dataset.entry));
});

// 从别处跳过来配 AI
function openAiEntry() {
  switchTab('recipients');
  openEntry('ai');
  const box = $('aiProviderCards');
  if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ── 邮箱配置 ──
let PRESETS = {};

function applyEmailPreset(name) {
  const p = PRESETS[name];
  if (!p) { $('presetHint').textContent = ''; return; }
  $('smtpHost').value = p.smtp_host;
  $('smtpPort').value = p.smtp_port;
  $('imapHost').value = p.imap_host;
  $('imapPort').value = p.imap_port;
  $('useSsl').value = p.use_ssl ? 'true' : 'false';
  $('presetHint').textContent = p.daily_hint
    ? `该邮箱每日发信量参考上限约 ${p.daily_hint} 封，超过会被服务商拦截。`
    : '';
  if (!$('dailyLimitInput').value || $('dailyLimitInput').value === '0') {
    $('dailyLimitInput').value = p.daily_hint || 0;
  }
}

function initEmailPresets() {
  const sel = $('emailPreset');
  const names = Object.keys(PRESETS);
  // QQ 邮箱在国内求职场景最常用，放第一个；没有已保存配置时直接就选它
  sel.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')
    + '<option value="">手动填写</option>';
  sel.addEventListener('change', () => applyEmailPreset(sel.value));

  const saved = config.email && config.email.email;
  const pick = names.includes('QQ邮箱') ? 'QQ邮箱' : names[0];
  if (!saved) { sel.value = pick; applyEmailPreset(pick); }
}

function gatherEmailConfig() {
  return {
    email: $('emailAddr').value.trim(),
    smtp_host: $('smtpHost').value.trim(),
    smtp_port: parseInt($('smtpPort').value) || 465,
    imap_host: $('imapHost').value.trim(),
    imap_port: parseInt($('imapPort').value) || 993,
    use_ssl: $('useSsl').value === 'true',
    auth_code: $('authCode').value.trim(),
    sender_name: $('senderName').value.trim(),
  };
}

$('testConnBtn').addEventListener('click', async () => {
  const btn = $('testConnBtn');
  btn.disabled = true; btn.textContent = '测试中…';
  const box = $('testResult');
  box.className = 'test-result'; box.textContent = '';
  try {
    const res = await api('POST', '/api/email/test', gatherEmailConfig());
    const smtp = res.smtp || { ok: true, msg: res.msg };
    const imap = res.imap || { ok: true, msg: '' };
    const imapOk = imap.ok || imap.skipped;
    box.className = 'test-result ' + (imapOk ? 'success' : 'warn');
    box.innerHTML = `<div class="test-line"><span class="test-tag ok">SMTP 正常</span><span>${esc(smtp.msg)}</span></div>`
      + (imap.msg ? `<div class="test-line"><span class="test-tag ${imap.ok ? 'ok' : 'warn'}">${imap.ok ? 'IMAP 正常' : (imap.skipped ? 'IMAP 未填' : 'IMAP 未开')}</span><span>${esc(imap.msg)}</span></div>` : '');
  } catch (e) {
    box.textContent = e.message; box.className = 'test-result error';
  }
  btn.disabled = false; btn.textContent = '测试连接';
});

$('saveEmailBtn').addEventListener('click', async () => {
  try {
    await api('POST', '/api/config/email', gatherEmailConfig());
    $('authCode').value = '';
    config = await api('GET', '/api/config');
    toast('邮箱配置已保存', 'success');
  } catch (e) { toast(e.message, 'error'); }
});

// ── 收件人 ──
function renderRecipients() {
  const wrap = $('recipientTableWrapper');
  wrap.style.display = recipients.length ? 'block' : 'none';
  $('recipientCount').textContent = recipients.length + ' 条';

  const varNames = new Set();
  recipients.forEach(r => Object.keys(r.vars || {}).forEach(k => varNames.add(k)));
  $('recipientVars').textContent = varNames.size ? '可用变量：' + [...varNames].map(v => `{${v}}`).join(' ') : '';

  const tbody = $('recipientTable').querySelector('tbody');
  tbody.innerHTML = '';
  recipients.forEach((r, i) => {
    const tr = document.createElement('tr');
    const chips = Object.entries(r.vars || {})
      .map(([k, v]) => `<span class="chip">${esc(k)}=${esc(v)}</span>`).join(' ');
    const noteHtml = r.note ? `<div class="note-pill">${esc(r.note)}</div>` : '';
    tr.innerHTML = `<td>${i + 1}</td>
      <td><input class="cell-input" data-i="${i}" data-k="company" value="${esc(r.company)}"></td>
      <td><input class="cell-input" data-i="${i}" data-k="email" value="${esc(r.email)}" placeholder="请补充邮箱">${noteHtml}</td>
      <td><input class="cell-input" data-i="${i}" data-k="subject" value="${esc(r.subject || '')}" placeholder="留空用主题模板"></td>
      <td class="chip-cell">${chips || '<span class="tip">—</span>'}</td>
      <td><button class="btn btn-secondary btn-xs" data-del="${i}">删除</button></td>`;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('.cell-input').forEach(inp => {
    inp.addEventListener('input', () => {
      const i = +inp.dataset.i, k = inp.dataset.k;
      recipients[i][k] = inp.value;
      clearTimeout(saveRecipientsTimer);
      saveRecipientsTimer = setTimeout(saveRecipients, 600);
    });
  });
  tbody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      recipients.splice(+btn.dataset.del, 1);
      renderRecipients(); saveRecipients();
    });
  });
  updateSendStats();
}

function saveRecipients() {
  return api('POST', '/api/recipients/save', { recipients }).catch(() => {});
}

function showParseErrors(errors, warnings) {
  const box = $('parseErrors');
  const parts = [];
  (warnings || []).forEach(w =>parts.push(`<p class="warn-line">${esc(w)}</p>`));
  (errors || []).forEach(e =>parts.push(`<p>${esc(e)}</p>`));
  box.innerHTML = parts.slice(0, 40).join('');
  if (parts.length > 40) box.innerHTML += `<p>…还有 ${parts.length - 40} 条</p>`;
}

function splitEmailCell(raw) {
  return String(raw || '')
    .split(/[,;，；、]+/)
    .map(t => {
      const m = t.match(/<([^<>]+)>/);
      return (m ? m[1] : t).trim();
    })
    .filter(Boolean);
}

function applyRecipients(rows) {
  // 一格多邮箱 → 拆成多行，别让两个 HR 出现在同一个 To 里
  const incoming = [];
  (rows || []).forEach(r => {
    const emails = splitEmailCell(r.email);
    (emails.length ? emails : ['']).forEach(em => {
      incoming.push({
        seq: incoming.length + 1, company: r.company || '', email: em,
        subject: r.subject || '', vars: r.vars || {}, note: r.note || '',
      });
    });
  });

  // 永远按邮箱合并：已有的不动，新邮箱追加
  const seen = new Set(recipients.map(r => (r.email || '').toLowerCase()).filter(Boolean));
  let added = 0, dup = 0;
  for (const r of incoming) {
    const key = (r.email || '').toLowerCase();
    if (key && seen.has(key)) { dup += 1; continue; }
    seen.add(key);
    recipients.push(Object.assign({}, r, { seq: recipients.length + 1 }));
    added += 1;
  }
  return { added, dup };
}

async function applyParsed(res) {
  const { added, dup } = applyRecipients(res.recipients);
  renderRecipients();
  updateVarHint();
  await saveRecipients();
  showParseErrors(res.errors, res.warnings);
  toast(`新增 ${added} 条${dup ? `，${dup} 条已存在跳过` : ''}，当前共 ${recipients.length} 条`,
    added ? 'success' : 'info', 4200);
}

const excelZone = $('excelUploadZone');
excelZone.addEventListener('click', () => $('excelFileInput').click());
excelZone.addEventListener('dragover', e => { e.preventDefault(); excelZone.classList.add('dragover'); });
excelZone.addEventListener('dragleave', () => excelZone.classList.remove('dragover'));
excelZone.addEventListener('drop', e => {
  e.preventDefault(); excelZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) uploadTable(e.dataTransfer.files[0]);
});
$('excelFileInput').addEventListener('change', e => {
  if (e.target.files.length) uploadTable(e.target.files[0]);
  e.target.value = '';
});

async function uploadTable(file) {
  const fd = new FormData();
  fd.append('file', file);
  try {
    toast('解析中…', 'info', 1500);
    await applyParsed(await api('POST', '/api/template/parse', fd));
  } catch (e) { toast(e.message, 'error'); }
}

$('pasteParseBtn').addEventListener('click', async () => {
  const text = $('pasteInput').value;
  if (!text.trim()) { toast('先粘贴点内容', 'error'); return; }
  try {
    await applyParsed(await api('POST', '/api/recipients/parse-text', { text }));
  } catch (e) { toast(e.message, 'error'); }
});

// ── AI 输入：任意文件（截图 / PDF / Word / Excel / 文本）→ 收件人 ──
let pendingFiles = [];

const aiZone = $('aiUploadZone');
if (aiZone) {
  aiZone.addEventListener('click', () => $('aiFileInput').click());
  aiZone.addEventListener('dragover', e => { e.preventDefault(); aiZone.classList.add('dragover'); });
  aiZone.addEventListener('dragleave', () => aiZone.classList.remove('dragover'));
  aiZone.addEventListener('drop', e => {
    e.preventDefault(); aiZone.classList.remove('dragover');
    addFiles(e.dataTransfer.files);
  });
  $('aiFileInput').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
}

function addFiles(list) {
  for (const f of list || []) {
    if (f.size > 12 * 1024 * 1024) { toast(`${f.name} 超过 12MB，压缩或截半再传`, 'error'); continue; }
    if (pendingFiles.length >= 6) { toast('一次最多 6 个文件，分批也行', 'error'); break; }
    if (pendingFiles.some(x => x.name === f.name && x.size === f.size)) continue;
    pendingFiles.push(f);
  }
  renderFileList();
}

function renderFileList() {
  const box = $('aiFileList');
  if (!box) return;
  box.innerHTML = pendingFiles.map((f, i) => `
    <div class="file-item">
      <span class="file-name">${esc(f.name)}</span>
      <span class="tip">${fmtSize(f.size)}</span>
      <span class="file-del" data-delfile="${i}">移除</span>
    </div>`).join('');
  box.querySelectorAll('[data-delfile]').forEach(btn => {
    btn.addEventListener('click', () => {
      pendingFiles.splice(+btn.dataset.delfile, 1);
      renderFileList();
    });
  });
}

// 收件人页 ⌘V / Ctrl+V 直接粘截图
document.addEventListener('paste', e => {
  const panel = $('tab-recipients');
  if (!panel || !panel.classList.contains('active')) return;
  if (!$('entry-ai').classList.contains('active')) return;
  const files = Array.from((e.clipboardData && e.clipboardData.files) || [])
    .filter(f => f.type && f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); addFiles(files); }
});

$('aiParseBtn').addEventListener('click', async () => {
  const text = ($('aiText') && $('aiText').value.trim()) || '';
  if (!pendingFiles.length && !text) { toast('先丢文件进来，或者粘一段文字', 'error'); return; }
  if (!aiConfigured()) { toast('先在上面选一个提供商、粘贴 Key', 'error', 6000); openAiEntry(); return; }

  const btn = $('aiParseBtn');
  btn.disabled = true; btn.textContent = 'AI 正在读…（大文件要十几秒）';
  const fd = new FormData();
  pendingFiles.forEach(f => fd.append('files', f));
  if (text) fd.append('files', new File([text], '粘贴的文字.txt', { type: 'text/plain' }));
  fd.append('hint', $('aiHint').value.trim());
  try {
    const res = await api('POST', '/api/ai/parse-files', fd);
    const { added, dup } = applyRecipients(res.recipients);
    renderRecipients();
    updateVarHint();
    await saveRecipients();
    const skipped = res.files_skipped || [];
    showParseErrors(skipped, res.recipients.length ? [] : ['没读出一家公司，换一份材料，或在「补充说明」里写清楚要什么']);
    $('aiParseResult').innerHTML = `<p class="tip">读了：${esc((res.files_used || []).join('、'))}`
      + `${skipped.length ? '；跳过：' + esc(skipped.join('；')) : ''}</p>`
      + `<p class="tip">识别出 ${res.recipients.length} 条，用的是 ${esc(res.model || '')}。识别结果在下方的收件人表里，可直接改。</p>`;
    pendingFiles = []; renderFileList();
    $('aiText').value = ''; $('aiHint').value = '';
    toast(`新增 ${added} 条${dup ? `，${dup} 条重复已跳过` : ''}，当前共 ${recipients.length} 条`,
      added ? 'success' : 'error', 5000);
  } catch (e) {
    toast(e.message, 'error', 9000);
  }
  btn.disabled = false; btn.textContent = '让 AI 读这些材料';
});

// AI 的角色设定（prompts/recipient_soul.md），让用户知道它按什么规则在干活
let soulLoaded = false;
async function loadSoul() {
  if (soulLoaded) return;
  try {
    const r = await api('GET', '/api/ai/soul?name=recipient');
    $('soulPreview').textContent = r.content;
    soulLoaded = true;
  } catch (e) {
    $('soulPreview').textContent = '（读取失败：' + e.message + '）';
  }
}

// ── AI 设置 ──
let aiState = { provider: "" };

function aiConfigured() {
  return !!(config.ai && config.ai.configured);
}

function renderAiStatus() {
  const a = config.ai || {};
  const line = aiConfigured()
    ? `当前 AI：<strong>${esc(a.provider)} · ${esc(a.model)}</strong>`
    : '还没配置 AI（只影响 AI 输入、读简历、改写正文；Excel 导入不需要它）';
  ['aiStatusRecipients', 'aiStatusBody'].forEach(id => {
    const el = $(id); if (!el) return;
    el.innerHTML = line + ' · <a href="#" data-goto-ai>去配置</a>';
  });
  const setup = $('aiSetup');
  if (setup) setup.open = !aiConfigured();
  const el = $('aiStatus');
  if (el) {
    el.innerHTML = aiConfigured()
      ? ` ${line}${a.api_key ? ' · Key 已保存' : ''}`
      : '未配置。选一个提供商、粘贴 Key，点「测试连接」确认可用。';
  }
  document.querySelectorAll('[data-goto-ai]').forEach(link => {
    link.addEventListener('click', e => { e.preventDefault(); openAiEntry(); });
  });
}

// 各家的官方标志（simple-icons / Font Awesome 单色路径，颜色取品牌色）
const PROVIDER_LOGOS = {
  "DeepSeek": { c: "#4D6BFE", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45"/></svg>` },
  "腾讯混元": { c: "#0052D9", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0a1 1 0 0 1 0 24 1 1 0 0 1 0-24m1.65 1.12c.533.097 1.023.233 1.41.404 6.086 2.686 7.398 9.217 1.603 14.341a3.782 3.782 0 0 1-6.126-1.75 3.66 3.66 0 0 1-.095-1.622c-1.934.6-3.295 2.305-3.524 4.45-.204 1.912.324 4.044 2.056 5.634A11 11 0 1 0 13.65 1.12M2.748 6.21A11 11 0 0 0 8.9 22.55c-5.377-4.022-6.06-8.4-2.43-13.87a2.234 2.234 0 1 0-3.722-2.47m10.157-5.172c4.408 1.33 3.61 5.41 2.447 6.924-.86 1.117-2.922 1.46-3.708 2.238a4.18 4.18 0 0 0-1.212 2.292A5.3 5.3 0 0 1 12 12.258a5.672 5.672 0 0 0 1.404-11.169 11 11 0 0 0-.5-.052"/></svg>` },
  "Kimi": { c: "#1A1A1A", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.765.351C22.998.351 24 1.353 24 2.586S22.998 4.82 21.765 4.82h-1.974c-.15 0-.26-.12-.26-.26V2.586A2.237 2.237 0 0 1 21.765.35M9.41 13.388l8.447-8.377c.16-.16.07-.471-.14-.471h-4.55s-.1.02-.14.06l-9.099 9.029c-.14.14-.35.02-.35-.21V4.81c0-.15-.1-.27-.221-.27H.22c-.12 0-.22.12-.22.27v18.57c0 .15.1.27.22.27h3.137c.12 0 .22-.12.22-.27v-3.79c0-.08.03-.16.08-.21l2.826-2.796c.07-.07.16-.08.241-.03l7.546 5.551a8.9 8.9 0 0 0 4.018 1.493c.12.01.23-.11.23-.27V19.76c0-.14-.08-.25-.19-.26a5.8 5.8 0 0 1-2.355-.942l-6.533-4.73c-.14-.09-.15-.32-.03-.441"/></svg>` },
  "通义千问": { c: "#615CED", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.919 14.545 20.817 9.17l1.47-2.544a.56.56 0 0 0 0-.566l-1.633-2.83a.57.57 0 0 0-.49-.283h-6.207L12.487.402a.57.57 0 0 0-.49-.284H8.732a.56.56 0 0 0-.49.284L5.139 5.775h-2.94a.56.56 0 0 0-.49.284L.077 8.887a.56.56 0 0 0 0 .567L3.18 14.83l-1.47 2.545a.56.56 0 0 0 0 .566l1.634 2.83a.57.57 0 0 0 .49.283h6.205l1.47 2.545a.57.57 0 0 0 .49.284h3.266a.57.57 0 0 0 .49-.284l3.104-5.375h2.94a.57.57 0 0 0 .49-.283l1.634-2.828a.55.55 0 0 0-.004-.568M8.733.686l1.634 2.828-1.634 2.828H21.8L20.164 9.17H7.425L5.63 6.06Zm1.306 19.801-6.205-.002 1.634-2.83h3.265L2.201 6.344h3.267q3.182 5.517 6.367 11.032zm10.124-5.66L18.53 12l-6.532 11.315-1.634-2.83c2.129-3.673 4.25-7.351 6.373-11.028h3.592l3.102 5.374z"/></svg>` },
  "GLM": { c: "#2F2F33", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.606 1.806l-1.677 2.388c-0.258 0.374-0.697 0.606-1.161 0.606h-9.162V1.794C0.594 1.806 12.606 1.806 12.606 1.806zM24 1.806L9.6 22.206 0 22.206 14.4 1.806zM11.394 22.206l1.69-2.4c0.258-0.374 0.697-0.606 1.161-0.606h9.149v3.006H11.394z"/></svg>` },
  "MIMO": { c: "#FF6900", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0C8.016 0 4.756.255 2.493 2.516.23 4.776 0 8.033 0 12.012c0 3.98.23 7.235 2.494 9.497C4.757 23.77 8.017 24 12 24c3.983 0 7.243-.23 9.506-2.491C23.77 19.247 24 15.99 24 12.012c0-3.984-.233-7.243-2.502-9.504C19.234.252 15.978 0 12 0zM4.906 7.405h5.624c1.47 0 3.007.068 3.764.827.746.746.827 2.233.83 3.676v4.54a.15.15 0 0 1-.152.147h-1.947a.15.15 0 0 1-.152-.148V11.83c-.002-.806-.048-1.634-.464-2.051-.358-.36-1.026-.441-1.72-.458H7.158a.15.15 0 0 0-.151.147v6.98a.15.15 0 0 1-.152.148H4.906a.15.15 0 0 1-.15-.148V7.554a.15.15 0 0 1 .15-.149zm12.131 0h1.949a.15.15 0 0 1 .15.15v8.892a.15.15 0 0 1-.15.148h-1.949a.15.15 0 0 1-.151-.148V7.554a.15.15 0 0 1 .151-.149zM8.92 10.948h2.046c.083 0 .15.066.15.147v5.352a.15.15 0 0 1-.15.148H8.92a.15.15 0 0 1-.152-.148v-5.352a.15.15 0 0 1 .152-.147Z"/></svg>` },
  "ChatGPT": { c: "#0F0F0F", s: `<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="M196.4 185.8l0-48.6c0-4.1 1.5-7.2 5.1-9.2l97.8-56.3c13.3-7.7 29.2-11.3 45.6-11.3 61.4 0 100.4 47.6 100.4 98.3 0 3.6 0 7.7-.5 11.8L343.3 111.1c-6.1-3.6-12.3-3.6-18.4 0L196.4 185.8zM424.7 375.2l0-116.2c0-7.2-3.1-12.3-9.2-15.9L287 168.4 329 144.3c3.6-2 6.7-2 10.2 0L437 200.7c28.2 16.4 47.1 51.2 47.1 85 0 38.9-23 74.8-59.4 89.6l0 0zM166.2 272.8l-42-24.6c-3.6-2-5.1-5.1-5.1-9.2l0-112.6c0-54.8 42-96.3 98.8-96.3 21.5 0 41.5 7.2 58.4 20L175.4 108.5c-6.1 3.6-9.2 8.7-9.2 15.9l0 148.5 0 0zm90.4 52.2l-60.2-33.8 0-71.7 60.2-33.8 60.2 33.8 0 71.7-60.2 33.8zm38.7 155.7c-21.5 0-41.5-7.2-58.4-20l100.9-58.4c6.1-3.6 9.2-8.7 9.2-15.9l0-148.5 42.5 24.6c3.6 2 5.1 5.1 5.1 9.2l0 112.6c0 54.8-42.5 96.3-99.3 96.3l0 0zM173.8 366.5L76.1 310.2c-28.2-16.4-47.1-51.2-47.1-85 0-39.4 23.6-74.8 59.9-89.6l0 116.7c0 7.2 3.1 12.3 9.2 15.9l128 74.2-42 24.1c-3.6 2-6.7 2-10.2 0zm-5.6 84c-57.9 0-100.4-43.5-100.4-97.3 0-4.1 .5-8.2 1-12.3l100.9 58.4c6.1 3.6 12.3 3.6 18.4 0l128.5-74.2 0 48.6c0 4.1-1.5 7.2-5.1 9.2l-97.8 56.3c-13.3 7.7-29.2 11.3-45.6 11.3l0 0zm127 60.9c62 0 113.7-44 125.4-102.4 57.3-14.9 94.2-68.6 94.2-123.4 0-35.8-15.4-70.7-43-95.7 2.6-10.8 4.1-21.5 4.1-32.3 0-73.2-59.4-128-128-128-13.8 0-27.1 2-40.4 6.7-23-22.5-54.8-36.9-89.6-36.9-62 0-113.7 44-125.4 102.4-57.3 14.8-94.2 68.6-94.2 123.4 0 35.8 15.4 70.7 43 95.7-2.6 10.8-4.1 21.5-4.1 32.3 0 73.2 59.4 128 128 128 13.8 0 27.1-2 40.4-6.7 23 22.5 54.8 36.9 89.6 36.9z"/></svg>` },
  "Claude": { c: "#D97757", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>` },
  "Gemini": { c: "#4285F4", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/></svg>` },
  "Ollama": { c: "#111111", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.361 10.26a.894.894 0 0 0-.558.47l-.072.148.001.207c0 .193.004.217.059.353.076.193.152.312.291.448.24.238.51.3.872.205a.86.86 0 0 0 .517-.436.752.752 0 0 0 .08-.498c-.064-.453-.33-.782-.724-.897a1.06 1.06 0 0 0-.466 0zm-9.203.005c-.305.096-.533.32-.65.639a1.187 1.187 0 0 0-.06.52c.057.309.31.59.598.667.362.095.632.033.872-.205.14-.136.215-.255.291-.448.055-.136.059-.16.059-.353l.001-.207-.072-.148a.894.894 0 0 0-.565-.472 1.02 1.02 0 0 0-.474.007Zm4.184 2c-.131.071-.223.25-.195.383.031.143.157.288.353.407.105.063.112.072.117.136.004.038-.01.146-.029.243-.02.094-.036.194-.036.222.002.074.07.195.143.253.064.052.076.054.255.059.164.005.198.001.264-.03.169-.082.212-.234.15-.525-.052-.243-.042-.28.087-.355.137-.08.281-.219.324-.314a.365.365 0 0 0-.175-.48.394.394 0 0 0-.181-.033c-.126 0-.207.03-.355.124l-.085.053-.053-.032c-.219-.13-.259-.145-.391-.143a.396.396 0 0 0-.193.032zm.39-2.195c-.373.036-.475.05-.654.086-.291.06-.68.195-.951.328-.94.46-1.589 1.226-1.787 2.114-.04.176-.045.234-.045.53 0 .294.005.357.043.524.264 1.16 1.332 2.017 2.714 2.173.3.033 1.596.033 1.896 0 1.11-.125 2.064-.727 2.493-1.571.114-.226.169-.372.22-.602.039-.167.044-.23.044-.523 0-.297-.005-.355-.045-.531-.288-1.29-1.539-2.304-3.072-2.497a6.873 6.873 0 0 0-.855-.031zm.645.937a3.283 3.283 0 0 1 1.44.514c.223.148.537.458.671.662.166.251.26.508.303.82.02.143.01.251-.043.482-.08.345-.332.705-.672.957a3.115 3.115 0 0 1-.689.348c-.382.122-.632.144-1.525.138-.582-.006-.686-.01-.853-.042-.57-.107-1.022-.334-1.35-.68-.264-.28-.385-.535-.45-.946-.03-.192.025-.509.137-.776.136-.326.488-.73.836-.963.403-.269.934-.46 1.422-.512.187-.02.586-.02.773-.002zm-5.503-11a1.653 1.653 0 0 0-.683.298C5.617.74 5.173 1.666 4.985 2.819c-.07.436-.119 1.04-.119 1.503 0 .544.064 1.24.155 1.721.02.107.031.202.023.208a8.12 8.12 0 0 1-.187.152 5.324 5.324 0 0 0-.949 1.02 5.49 5.49 0 0 0-.94 2.339 6.625 6.625 0 0 0-.023 1.357c.091.78.325 1.438.727 2.04l.13.195-.037.064c-.269.452-.498 1.105-.605 1.732-.084.496-.095.629-.095 1.294 0 .67.009.803.088 1.266.095.555.288 1.143.503 1.534.071.128.243.393.264.407.007.003-.014.067-.046.141a7.405 7.405 0 0 0-.548 1.873c-.062.417-.071.552-.071.991 0 .56.031.832.148 1.279L3.42 24h1.478l-.05-.091c-.297-.552-.325-1.575-.068-2.597.117-.472.25-.819.498-1.296l.148-.29v-.177c0-.165-.003-.184-.057-.293a.915.915 0 0 0-.194-.25 1.74 1.74 0 0 1-.385-.543c-.424-.92-.506-2.286-.208-3.451.124-.486.329-.918.544-1.154a.787.787 0 0 0 .223-.531c0-.195-.07-.355-.224-.522a3.136 3.136 0 0 1-.817-1.729c-.14-.96.114-2.005.69-2.834.563-.814 1.353-1.336 2.237-1.475.199-.033.57-.028.776.01.226.04.367.028.512-.041.179-.085.268-.19.374-.431.093-.215.165-.333.36-.576.234-.29.46-.489.822-.729.413-.27.884-.467 1.352-.561.17-.035.25-.04.569-.04.319 0 .398.005.569.04a4.07 4.07 0 0 1 1.914.997c.117.109.398.457.488.602.034.057.095.177.132.267.105.241.195.346.374.43.14.068.286.082.503.045.343-.058.607-.053.943.016 1.144.23 2.14 1.173 2.581 2.437.385 1.108.276 2.267-.296 3.153-.097.15-.193.27-.333.419-.301.322-.301.722-.001 1.053.493.539.801 1.866.708 3.036-.062.772-.26 1.463-.533 1.854a2.096 2.096 0 0 1-.224.258.916.916 0 0 0-.194.25c-.054.109-.057.128-.057.293v.178l.148.29c.248.476.38.823.498 1.295.253 1.008.231 2.01-.059 2.581a.845.845 0 0 0-.044.098c0 .006.329.009.732.009h.73l.02-.074.036-.134c.019-.076.057-.3.088-.516.029-.217.029-1.016 0-1.258-.11-.875-.295-1.57-.597-2.226-.032-.074-.053-.138-.046-.141.008-.005.057-.074.108-.152.376-.569.607-1.284.724-2.228.031-.26.031-1.378 0-1.628-.083-.645-.182-1.082-.348-1.525a6.083 6.083 0 0 0-.329-.7l-.038-.064.131-.194c.402-.604.636-1.262.727-2.04a6.625 6.625 0 0 0-.024-1.358 5.512 5.512 0 0 0-.939-2.339 5.325 5.325 0 0 0-.95-1.02 8.097 8.097 0 0 1-.186-.152.692.692 0 0 1 .023-.208c.208-1.087.201-2.443-.017-3.503-.19-.924-.535-1.658-.98-2.082-.354-.338-.716-.482-1.15-.455-.996.059-1.8 1.205-2.116 3.01a6.805 6.805 0 0 0-.097.726c0 .036-.007.066-.015.066a.96.96 0 0 1-.149-.078A4.857 4.857 0 0 0 12 3.03c-.832 0-1.687.243-2.456.698a.958.958 0 0 1-.148.078c-.008 0-.015-.03-.015-.066a6.71 6.71 0 0 0-.097-.725C8.997 1.392 8.337.319 7.46.048a2.096 2.096 0 0 0-.585-.041Zm.293 1.402c.248.197.523.759.682 1.388.03.113.06.244.069.292.007.047.026.152.041.233.067.365.098.76.102 1.24l.002.475-.12.175-.118.178h-.278c-.324 0-.646.041-.954.124l-.238.06c-.033.007-.038-.003-.057-.144a8.438 8.438 0 0 1 .016-2.323c.124-.788.413-1.501.696-1.711.067-.05.079-.049.157.013zm9.825-.012c.17.126.358.46.498.888.28.854.36 2.028.212 3.145-.019.14-.024.151-.057.144l-.238-.06a3.693 3.693 0 0 0-.954-.124h-.278l-.119-.178-.119-.175.002-.474c.004-.669.066-1.19.214-1.772.157-.623.434-1.185.68-1.382.078-.062.09-.063.159-.012z"/></svg>` },
  "OpenRouter": { c: "#5B5BF0", s: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.778 1.844v1.919q-.569-.026-1.138-.032-.708-.008-1.415.037c-1.93.126-4.023.728-6.149 2.237-2.911 2.066-2.731 1.95-4.14 2.75-.396.223-1.342.574-2.185.798-.841.225-1.753.333-1.751.333v4.229s.768.108 1.61.333c.842.224 1.789.575 2.185.799 1.41.798 1.228.683 4.14 2.75 2.126 1.509 4.22 2.11 6.148 2.236.88.058 1.716.041 2.555.005v1.918l7.222-4.168-7.222-4.17v2.176c-.86.038-1.611.065-2.278.021-1.364-.09-2.417-.357-3.979-1.465-2.244-1.593-2.866-2.027-3.68-2.508.889-.518 1.449-.906 3.822-2.59 1.56-1.109 2.614-1.377 3.978-1.466.667-.044 1.418-.017 2.278.02v2.176L24 6.014Z"/></svg>` },
  "自定义": { c: "#6B7A90", s: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.2" cy="7.5" r="2.3"/><circle cx="8.8" cy="16.5" r="2.3"/></svg>` },
};

function providerLogo(name) {
  const key = String(name).split(/[（(]/)[0].trim();
  const ic = PROVIDER_LOGOS[key];
  return ic ? `<span class="pv-logo" style="color:${ic.c}">${ic.s}</span>` : '';
}

function renderProviderCards() {
  const box = $('aiProviderCards');
  if (!box) return;
  box.innerHTML = (config.ai_providers || []).map(p => {
    const active = p.name === aiState.provider ? 'active' : '';
    const vision = (p.vision && p.vision.length)
      ? '<span class="pv-tag">支持看图</span>' : '';
    return `<div class="provider-card ${active}" data-provider="${esc(p.name)}">
      <div class="pv-head">${providerLogo(p.name)}<span class="pv-name">${esc(p.name)}</span></div>${vision}</div>`;
  }).join('');
  box.querySelectorAll('[data-provider]').forEach(card => {
    card.addEventListener('click', () => selectProvider(card.dataset.provider));
  });
}

function updateVisionHint(preset, modelName) {
  const hintEl = $('aiVisionHint');
  if (!hintEl) return;
  const models = preset.models || [];
  if (!models.length || modelName === '__custom__') {
    hintEl.textContent = '是否支持看图取决于所选模型';
    return;
  }
  const visionList = preset.vision || [];
  hintEl.textContent = visionList.includes(modelName)
    ? '当前模型支持看图'
    : '当前模型仅读文字，截图请换支持看图的模型';
}

function selectProvider(name) {
  aiState.provider = name;
  const preset = (config.ai_providers || []).find(p => p.name === name) || {};
  const models = preset.models || [];
  const isCustom = name.indexOf('自定义') === 0;
  const sel = $('aiModelSelect');
  const custom = $('aiModelCustom');
  sel.innerHTML = models.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('')
    + '<option value="__custom__">其它模型（手动输入）</option>';
  const manual = isCustom || !models.length;
  sel.style.display = manual ? 'none' : 'block';
  custom.style.display = manual ? 'block' : 'none';
  sel.onchange = () => {
    const picked = sel.value === '__custom__';
    custom.style.display = picked ? 'block' : 'none';
    if (picked) custom.focus();
    updateVisionHint(preset, sel.value);
  };
  $('aiBaseUrlGroup').style.display = isCustom ? 'block' : 'none';

  const keyInput = $('aiKeyInput');
  if (preset.needs_key === false) {
    keyInput.placeholder = '本地 Ollama 无需填写 Key（留空即可）';
  } else {
    const sameSaved = config.ai && config.ai.provider === name && config.ai.api_key;
    keyInput.placeholder = sameSaved ? '已保存（留空则沿用）' : '粘贴 API Key';
  }

  const link = $('aiDocsLink');
  if (preset.docs) { link.href = preset.docs; link.style.display = 'inline-block'; }
  else { link.style.display = 'none'; }

  updateVisionHint(preset, manual ? '__custom__' : sel.value);
  $('aiTestResult').style.display = 'none';
  renderProviderCards();
}

function currentAiForm() {
  const provider = aiState.provider;
  const sel = $('aiModelSelect');
  const manual = sel.style.display === 'none' || sel.value === '__custom__';
  return {
    provider,
    model: manual ? $('aiModelCustom').value.trim() : sel.value,
    api_key: $('aiKeyInput').value.trim(),
    base_url: provider.indexOf('自定义') === 0 ? $('aiBaseUrlInput').value.trim() : '',
  };
}

function fillAiFormFromConfig() {
  const a = config.ai || {};
  renderProviderCards();
  if (a.provider) {
    selectProvider(a.provider);
  } else {
    const first = (config.ai_providers || [])[0];
    if (first) selectProvider(first.name);
    else { aiState.provider = ""; renderProviderCards(); }
  }
  if (a.model) {
    const sel = $('aiModelSelect');
    const manual = sel.style.display === 'none';
    if (manual) {
      $('aiModelCustom').value = a.model;
    } else {
      // 存过但不在预设列表里的模型名，也要能显示出来
      if (![...sel.options].some(o => o.value === a.model)) {
        sel.insertAdjacentHTML('beforeend',
          `<option value="${esc(a.model)}">${esc(a.model)}</option>`);
      }
      sel.value = a.model;
    }
  }
  $('aiBaseUrlInput').value = a.base_url || '';
  $('aiKeyInput').value = '';
  $('aiKeyInput').placeholder = a.api_key ? '已保存（留空则沿用）' : '粘贴 API Key';
  renderAiStatus();
}

$('saveAiBtn').addEventListener('click', async () => {
  const f = currentAiForm();
  if (!f.provider) { toast('先选一个提供商', 'error'); return; }
  if (!f.model) { toast('模型不能为空', 'error'); return; }
  if (f.provider.indexOf('自定义') === 0 && !f.base_url) { toast('自定义提供商要填 Base URL', 'error'); return; }
  try {
    await api('POST', '/api/config/ai', f);
    config = await api('GET', '/api/config');
    $('aiKeyInput').value = '';
    $('aiKeyInput').placeholder = config.ai.api_key ? '已保存（留空则沿用）' : '粘贴 API Key';
    renderAiStatus();
    toast('AI 配置已保存', 'success');
  } catch (e) { toast(e.message, 'error'); }
});

$('testAiBtn').addEventListener('click', async () => {
  const f = currentAiForm();
  if (!f.provider || !f.model) { toast('先选提供商和模型', 'error'); return; }
  const btn = $('testAiBtn');
  btn.disabled = true; btn.textContent = '测试中…';
  const box = $('aiTestResult');
  box.style.display = 'block'; box.className = 'test-result'; box.textContent = '正在让模型回一句话…';
  try {
    const r = await api('POST', '/api/ai/test', f);
    box.className = 'test-result success';
    box.textContent = `连接成功：${r.provider} · ${r.model}，${r.latency_ms} ms，模型回复「${r.reply}」`;
    await api('POST', '/api/config/ai', f);
    config = await api('GET', '/api/config');
    $('aiKeyInput').value = '';
    $('aiKeyInput').placeholder = '已保存（留空则沿用）';
    renderAiStatus();
  } catch (e) {
    box.className = 'test-result error';
    box.textContent = e.message;
  }
  btn.disabled = false; btn.textContent = '测试连接';
});

// ── 从简历自动填写个人信息 ──
$('resumeFillBtn').addEventListener('click', async () => {
  const picked = selectedAttachments();
  if (!picked.length) {
    toast('先去「附件」页上传简历并勾选，这里才能读', 'error', 6000);
    switchTab('attachments');
    return;
  }
  // 勾了多份时优先读文件名像简历的那份
  const resume = picked.find(a => /简历|resume|cv/i.test(a.name)) || picked[0];
  if (!aiConfigured()) {
    toast('自动读简历要先配 AI（只配一次）', 'error', 6000);
    openAiEntry();
    return;
  }
  const btn = $('resumeFillBtn');
  btn.disabled = true; btn.textContent = '正在读简历…';
  try {
    const res = await api('POST', '/api/ai/resume-fill', { filename: resume.path });
    const f = res.fields || {};
    const map = { '姓名': 'userName', '学校': 'userSchool', '专业': 'userMajor',
                  '年级': 'userGrade', '电话': 'userPhone', '邮箱': 'userEmail' };
    let filled = 0, missed = [];
    Object.entries(map).forEach(([k, id]) => {
      const val = (f[k] || '').trim();
      if (val) { $(id).value = val; filled += 1; } else { missed.push(k); }
    });
    $('resumeFillHint').textContent = filled
      ? `已从「${res.filename}」填入 ${filled} 项${missed.length ? '，没读到的：' + missed.join('、') + '（自己补一下）' : ''}。核对后点「保存个人信息」。`
      : `这份简历里没读到可用信息${f.note ? '：' + f.note : ''}。手动填一下，或换一份文字版简历。`;
    toast(filled ? `读到了 ${filled} 项，核对后保存` : '没读到信息，手动填一下', filled ? 'success' : 'error', 6000);
  } catch (e) {
    toast(e.message, 'error', 9000);
  }
  btn.disabled = false; btn.textContent = '从简历自动填写';
});

// ── 发出的邮件长什么样 ──
let mailPreviewTimer = null;

function queueMailPreview() {
  clearTimeout(mailPreviewTimer);
  mailPreviewTimer = setTimeout(loadMailPreview, 500);
}

async function loadMailPreview() {
  const box = $('mailPreview');
  if (!box) return;
  const chosen = selectedAttachments();
  const first = recipients[0];
  if (!first) {
    box.innerHTML = '<p class="tip">先在「收件人」页导入名单。这里会显示收件人实际看到的邮件。</p>';
    return;
  }
  try {
    const res = await api('POST', '/api/preview', {
      recipients: recipients.slice(0, 1), limit: 1,
      body: $('bodyEditor').value, subject: $('subjectEditor').value, user: gatherUser(),
      body_mode: bodyMode(),
    });
    const it = (res.items || [])[0];
    if (!it) throw new Error('预览为空');
    const fromName = $('senderName').value.trim();
    const fromMail = $('emailAddr').value.trim();
    const fromText = fromMail
      ? `${esc(fromName || '（未填发件人名称）')} &lt;${esc(fromMail)}&gt;`
      : '<span class="tip">还没配发件邮箱，去「邮箱配置」填一下</span>';
    const attachHtml = chosen.length
      ? chosen.map(a => `<span class="attach-chip"><span class="attach-name">${esc(a.name)}</span>`
          + `<span class="attach-size">${fmtSize(a.size)}</span></span>`).join('')
      : '<span class="tip">没有勾选附件——投简历却忘了附简历是最常见的翻车。</span>';
    box.innerHTML = `
      <div class="mail-card">
        <div class="mail-head">
          <div class="mail-line"><span class="mail-label">发件人</span>
            <span>${fromText}</span></div>
          <div class="mail-line"><span class="mail-label">收件人</span>
            <span>${esc(it.company || '')} &lt;${esc(it.email)}&gt;</span></div>
          <div class="mail-line"><span class="mail-label">主题</span>
            <strong class="mail-subject">${esc(it.subject || '（空主题）')}</strong></div>
        </div>
        <div class="mail-body">${it.html || `<pre>${esc(it.body || '')}</pre>`}</div>
        <div class="mail-attach">
          <div class="mail-label">附件 ${chosen.length ? '· ' + chosen.length + ' 个' : ''}</div>
          <div class="attach-chips">${attachHtml}</div>
        </div>
      </div>
      <p class="tip">这是第 1 封的样子（${esc(it.company || it.email)}）。其余每封只有变量不同。</p>`;
  } catch (e) {
    box.innerHTML = `<p class="tip">做不出预览：${esc(e.message)}</p>`;
  }
}

// ── 正文 ──
function gatherUser() {
  return {
    '姓名': $('userName').value.trim(), '学校': $('userSchool').value.trim(),
    '专业': $('userMajor').value.trim(), '年级': $('userGrade').value.trim(),
    '电话': $('userPhone').value.trim(), '邮箱': $('userEmail').value.trim(),
  };
}

// 把个人信息替换进正文/主题（只换本人相关变量，公司名/岗位这类逐封不同的不动）
function fillPersonalIntoText() {
  const u = gatherUser();
  const map = { '姓名': u['姓名'], '学校': u['学校'], '专业': u['专业'],
                '年级': u['年级'], '电话': u['电话'], '邮箱': u['邮箱'] };
  let hit = 0;
  ['bodyEditor', 'subjectEditor'].forEach(id => {
    const el = $(id);
    if (!el) return;
    let text = el.value;
    Object.entries(map).forEach(([k, v]) => {
      if (!v) return;
      const token = `{${k}}`;
      if (text.includes(token)) {
        hit += text.split(token).length - 1;
        text = text.split(token).join(v);
      }
    });
    el.value = text;
  });
  return hit;
}

$('saveUserInfoBtn').addEventListener('click', async () => {
  try {
    const u = gatherUser();
    await api('POST', '/api/config/user', {
      name: u['姓名'], school: u['学校'], major: u['专业'],
      grade: u['年级'], phone: u['电话'], email: u['邮箱'],
    });
    config.user = { name: u['姓名'], school: u['学校'], major: u['专业'],
                    grade: u['年级'], phone: u['电话'], email: u['邮箱'] };
    let hit = 0;
    if (bodyMode() === 'fixed') {
      hit = fillPersonalIntoText();
      if (hit) {
        await api('POST', '/api/config/settings', {
          body_template: $('bodyEditor').value,
          subject_template: $('subjectEditor').value,
        });
      }
    }
    if ($('mailPreview')) queueMailPreview();
    updateVarHint();
    toast(hit
      ? `个人信息已保存，正文和主题里替换了 ${hit} 处`
      : '个人信息已保存，发送时会自动填入正文和主题', 'success', 5000);
  } catch (e) { toast(e.message, 'error'); }
});

$('saveBodyBtn').addEventListener('click', async () => {
  try {
    await api('POST', '/api/config/settings', {
      body_template: $('bodyEditor').value,
      subject_template: $('subjectEditor').value,
    });
    toast('正文与主题已保存', 'success');
    queueMailPreview();
  } catch (e) { toast(e.message, 'error'); }
});

['bodyEditor', 'subjectEditor', 'senderName', 'emailAddr'].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener('input', () => { if ($('mailPreview')) queueMailPreview(); });
});


// ── 正文模式：每封不一样 / 所有邮件同一封 ──
function bodyMode() {
  const el = document.querySelector('input[name="bodyMode"]:checked');
  return el ? el.value : 'vars';
}

function highlightActivePreset() {
  const presets = config.body_presets || {};
  const cur = ($('bodyEditor').value || '').trim();
  document.querySelectorAll('.preset-chip').forEach(btn => {
    const text = (presets[btn.dataset.preset] || '').trim();
    btn.classList.toggle('active', !!text && cur === text);
  });
}

document.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('.preset-chip');
  if (!btn) return;
  const presets = config.body_presets || {};
  const next = presets[btn.dataset.preset];
  if (!next) return;
  const cur = ($('bodyEditor').value || '').trim();
  const isKnown = !cur || Object.values(presets).some(v => v.trim() === cur)
    || (config.default_body || '').trim() === cur;
  if (!isKnown && !confirm(`切换到「${btn.dataset.preset}」模板会覆盖当前编辑器里的内容，继续？`)) return;
  $('bodyEditor').value = next;
  highlightActivePreset();
  if ($('mailPreview')) queueMailPreview();
  toast(`已载入「${btn.dataset.preset}」模板，改完记得点「保存正文与主题」`, 'info', 4500);
});

$('bodyEditor').addEventListener('input', highlightActivePreset);

function applyBodyMode(mode, opts = {}) {
  const fixed = mode === 'fixed';
  document.querySelectorAll('input[name="bodyMode"]').forEach(r => { r.checked = r.value === mode; });
  const bar = document.querySelector('.var-bar');
  if (bar) bar.style.display = fixed ? 'none' : '';
  const chipTip = document.getElementById('bodyModeHint');
  if (chipTip) {
    chipTip.textContent = fixed
      ? '所有邮件一字不差；点上面「保存个人信息」，姓名学校会自动填进正文和主题'
      : '每封按收件人替换变量';
  }
  const fill = $('fillMeBtn');
  if (fill) fill.style.display = fixed ? '' : 'none';
  const desc = document.querySelector('.body-mode').closest('.card');
  if (!opts.silent) {
    api('POST', '/api/config/settings', { body_mode: mode }).catch(() => {});
    if ($('mailPreview')) queueMailPreview();
  }
}

document.querySelectorAll('input[name="bodyMode"]').forEach(r => {
  r.addEventListener('change', () => {
    config.body_mode = bodyMode();
    applyBodyMode(bodyMode());
    toast(bodyMode() === 'fixed'
      ? '已切换：所有邮件用同一封正文，变量不再替换'
      : '已切换：每封按收件人替换 {姓名} {公司名} 等变量', 'info', 5000);
  });
});

$('fillMeBtn').addEventListener('click', () => {
  const u = gatherUser();
  const map = { '姓名': u['姓名'], '学校': u['学校'], '专业': u['专业'], '年级': u['年级'],
                '电话': u['电话'], '邮箱': u['邮箱'] };
  let text = $('bodyEditor').value;
  Object.entries(map).forEach(([k, v]) => {
    if (v) text = text.split(`{${k}}`).join(v);
  });
  const left = (text.match(/\{[^{}\n]{1,24}\}/g) || []);
  $('bodyEditor').value = text;
  if ($('mailPreview')) queueMailPreview();
  toast(left.length
    ? `已填入个人信息；还剩 ${[...new Set(left)].join(' ')} 需要你自己改`
    : '已填入个人信息', left.length ? 'info' : 'success', 8000);
});

function updateVarHint() {
  const bar = document.querySelector('.var-bar');
  if (!bar) return;
  bar.querySelectorAll('.var-chip-custom').forEach(el => el.remove());
  const names = new Set();
  recipients.forEach(r => Object.keys(r.vars || {}).forEach(k => names.add(k)));
  const existing = new Set([...bar.querySelectorAll('.var-chip')].map(c => c.dataset.var));
  [...names].forEach(name => {
    if (existing.has(`{${name}}`)) return;      // 内置按钮已经有了就别重复
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'var-chip var-chip-custom';
    chip.dataset.var = `{${name}}`;
    chip.textContent = `{${name}}`;
    bar.appendChild(chip);
  });
}

// 点变量插入到光标处
document.addEventListener('click', e => {
  const chip = e.target.closest && e.target.closest('.var-chip');
  if (!chip) return;
  const ta = $('bodyEditor');
  if (!ta) return;
  const token = chip.dataset.var || '';
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? start;
  ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = start + token.length;
  if ($('mailPreview')) queueMailPreview();
});

// 恢复出厂：清空全部设置（先备份）
$('resetAllBtn').addEventListener('click', async () => {
  const ok = confirm(
    '恢复出厂设置？\n\n' +
    '会清空：\n' +
    '· 邮箱地址与授权码\n' +
    '· AI Key 与模型设置\n' +
    '· 个人信息、正文与主题\n' +
    '· 收件人名单（' + recipients.length + ' 条）\n' +
    '· 已上传的简历附件\n' +
    '· 投递记录与退信、回复状态\n\n' +
    '原数据会先备份一份（backup-日期时间），误点还能找回。'
  );
  if (!ok) return;
  try {
    const res = await api('POST', '/api/reset', {});
    localStorage.setItem('rm_reset_notice',
      res.backup ? `已恢复出厂设置；原数据备份在 ${res.backup}` : '已恢复出厂设置（原本就没有数据）');
    location.reload();
  } catch (e) { toast(e.message, 'error', 8000); }
});

$('resetBodyBtn').addEventListener('click', () => {
  if (!confirm('用默认模板覆盖现在的正文？你改过的内容会丢。')) return;
  $('bodyEditor').value = config.default_body || '';
  if ($('mailPreview')) queueMailPreview();
  toast('已恢复默认模板，改完记得点「保存正文与主题」', 'success', 6000);
});

$('bodyChatSend').addEventListener('click', sendBodyChat);
$('bodyChatInput').addEventListener('keydown', e => {
  // 中文输入法选词时的回车不能当成发送
  if (e.key === 'Enter' && !e.isComposing) sendBodyChat();
});

function appendChatMsg(text, role) {
  const div = document.createElement('div');
  div.className = `chat-msg ${role}`;
  div.textContent = text;
  $('bodyChatMsgs').appendChild(div);
  $('bodyChatMsgs').scrollTop = $('bodyChatMsgs').scrollHeight;
  return div;
}

async function sendBodyChat() {
  const input = $('bodyChatInput');
  const msg = input.value.trim();
  if (!msg) return;
  if (!aiConfigured()) {
    toast('先在「收件人 → AI 输入」里接上 AI', 'error', 6000);
    openAiEntry(); return;
  }
  input.value = '';
  appendChatMsg(msg, 'user');
  bodyChatHistory.push({ role: 'user', content: msg });
  const loading = appendChatMsg('思考中…', 'assistant');
  try {
    const res = await api('POST', '/api/ai/body-chat', {
      history: bodyChatHistory.slice(-10),
      current_body: $('bodyEditor').value,
      user: gatherUser(),
    });
    loading.remove();
    bodyChatHistory.push({ role: 'assistant', content: res.content });
    appendChatMsg(res.content, 'assistant');
    const useBtn = document.createElement('button');
    useBtn.className = 'btn btn-warning btn-xs';
    useBtn.style.margin = '4px 0 10px';
    useBtn.textContent = '使用此正文';
    useBtn.addEventListener('click', () => {
      $('bodyEditor').value = res.content;
      highlightActivePreset();
      if ($('mailPreview')) queueMailPreview();
      toast('已填入编辑框，记得点「保存正文与主题」', 'success');
    });
    $('bodyChatMsgs').appendChild(useBtn);
  } catch (e) {
    loading.remove();
    appendChatMsg('错误：' + e.message, 'error');
  }
}

// ── 附件 ──
const attachZone = $('attachUploadZone');
attachZone.addEventListener('click', () => $('attachFileInput').click());
attachZone.addEventListener('dragover', e => { e.preventDefault(); attachZone.classList.add('dragover'); });
attachZone.addEventListener('dragleave', () => attachZone.classList.remove('dragover'));
attachZone.addEventListener('drop', e => {
  e.preventDefault(); attachZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) uploadAttachments(e.dataTransfer.files);
});
$('attachFileInput').addEventListener('change', e => {
  if (e.target.files.length) uploadAttachments(e.target.files);
  e.target.value = '';
});

async function uploadAttachments(files) {
  const uploaded = [];
  for (const file of files) {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api('POST', '/api/attachments/upload', fd);
      uploaded.push(res.file.path);
    } catch (e) { toast(`${file.name}: ${e.message}`, 'error', 6000); }
  }
  await loadAttachments(uploaded);
  await saveSelectedAttachments();
  queueMailPreview();
  if (uploaded.length) toast('附件已上传，已在当前列表勾选', 'success');
}

function saveSelectedAttachments() {
  const paths = selectedAttachments().map(a => a.path);
  config.last_attachments = paths;
  return api('POST', '/api/config/settings', { last_attachments: paths }).catch(() => {});
}

async function loadAttachments(newPaths) {
  let res;
  try { res = await api('GET', '/api/attachments'); } catch (e) { return; }
  const keep = new Set(attachments.filter(a => a.on).map(a => a.path));
  (newPaths || []).forEach(p => keep.add(p));
  const chosen = new Set(config.last_attachments || []);
  attachments = (res.files || []).map(f => ({
    name: f.name, path: f.path, size: f.size,
    on: (newPaths !== false && keep.size) ? keep.has(f.path) : chosen.has(f.path),
  }));
  renderAttachments();
}

function renderAttachments() {
  const list = $('attachList');
  if (!attachments.length) {
    list.innerHTML = '<p class="tip">暂无附件。没有简历就发出去等于白发。</p>';
    updateSendStats();
    return;
  }
  list.innerHTML = attachments.map((f, i) => `
    <div class="file-item">
      <label class="file-check">
        <input type="checkbox" data-att="${i}" ${f.on ? 'checked' : ''}>
        <span class="file-name">${esc(f.name)}</span>
        <span class="tip">${fmtSize(f.size)}</span>
      </label>
      <span class="file-del" data-delatt="${i}">删除</span>
    </div>`).join('');
  list.querySelectorAll('[data-att]').forEach(cb => {
    cb.addEventListener('change', () => {
      attachments[+cb.dataset.att].on = cb.checked;
      updateSendStats();
      saveSelectedAttachments();
      queueMailPreview();
    });
  });
  list.querySelectorAll('[data-delatt]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const f = attachments[+btn.dataset.delatt];
      try {
        await api('DELETE', '/api/attachments/' + encodeURIComponent(f.name));
        config.last_attachments = (config.last_attachments || []).filter(p => p !== f.path);
        await loadAttachments(false);
        queueMailPreview();
      } catch (e) { toast(e.message, 'error'); }
    });
  });
  updateSendStats();
}

function selectedAttachments() {
  return attachments.filter(a => a.on);
}

function updateSendStats() {
  $('sendTotal').textContent = recipients.length;
  $('sendAttachCount').textContent = selectedAttachments().length;
}

// ── 预览 / 预检 ──
async function loadPreview() {
  updateSendStats();
  if (!recipients.length) {
    $('sendPreview').innerHTML = '<p class="tip">还没有收件人。先去「收件人」页导入表格。</p>';
    $('preflight').innerHTML = '';
    if ($('previewToolbar')) $('previewToolbar').style.display = 'none';
    refreshFirstBatch();
    return;
  }
  $('sendPreview').innerHTML = '<p class="tip">渲染中…</p>';
  try {
    lastPreview = await api('POST', '/api/preview', {
      recipients,
      body: $('bodyEditor').value,
      subject: $('subjectEditor').value,
      user: gatherUser(),
      body_mode: bodyMode(),
      limit: PREVIEW_LIMIT,
      offset: previewOffset,
      only_issues: previewOnlyIssues,
    });
    previewOffset = lastPreview.offset || 0;
    renderPreflight(lastPreview);
    renderPreviewCards(lastPreview);
    if (lastPreview.today) $('todaySent').textContent = lastPreview.today.sent;
    refreshFirstBatch();
  } catch (e) {
    $('sendPreview').innerHTML = `<p class="tip">预览失败：${esc(e.message)}</p>`;
  }
}

$('previewPrevBtn').addEventListener('click', () => {
  previewOffset = Math.max(0, previewOffset - PREVIEW_LIMIT);
  loadPreview();
});
$('previewNextBtn').addEventListener('click', () => {
  if (!lastPreview) return;
  const maxTotal = lastPreview.filtered_total ?? lastPreview.total;
  if (previewOffset + PREVIEW_LIMIT < maxTotal) {
    previewOffset += PREVIEW_LIMIT;
    loadPreview();
  }
});
$('previewOnlyIssues').addEventListener('change', e => {
  previewOnlyIssues = e.target.checked;
  previewOffset = 0;
  loadPreview();
});

function renderPreflight(p) {
  const box = $('preflight');
  const items = [];
  const remaining = p.today.limit ? Math.max(0, p.today.limit - p.today.sent) : Infinity;

  if (p.unknown_variables.length) {
    items.push(['error', `正文/主题里有未识别的变量：${p.unknown_variables.map(v => '{' + v + '}').join(' ')}。它们会原样发出去。`]);
  }
  if (p.empty_variables && p.empty_variables.length) {
    items.push(['error', `这些变量当前是空的：${p.empty_variables.map(v => '{' + v + '}').join(' ')}。去「正文」页补齐，否则主题会出现「实习申请--行研」这种空洞。`]);
  }
  if (p.today.limit && p.total > remaining) {
    items.push(['error', `今日还可发 ${remaining} 封，本批 ${p.total} 封，超出部分会被跳过。`]);
  }
  if (p.invalid_address_count) {
    const names = (p.invalid_addresses || []).slice(0, 3)
      .map(x => `${x.company || '—'}（${x.reason}）`).join('、');
    items.push(['error', `${p.invalid_address_count} 行邮箱有问题，这些行不会发送：${names}${p.invalid_address_count > 3 ? '…' : ''}`]);
  }
  if (p.dead_address_count) {
    const names = p.dead_addresses.slice(0, 3).map(x => x.company || x.email).join('、');
    items.push(['warn', `${p.dead_address_count} 个地址之前退信过（${names}${p.dead_address_count > 3 ? '…' : ''}），发送时会自动跳过。要强制重试，去「投递记录」勾选「忽略退信记录」。`]);
  }
  const contactedCount = p.already_contacted_count || p.already_contacted.length;
  if (contactedCount) {
    const names = p.already_contacted.slice(0, 5).map(x => `${x.company || x.email}`).join('、');
    items.push(['warn', `${contactedCount} 个邮箱之前已成功投过（${names}${contactedCount > 5 ? '…' : ''}）。勾选下方「跳过已投递」可避免重复打扰。`]);
  }
  if (p.duplicates_in_batch.length) {
    items.push(['warn', `批内有 ${p.duplicates_in_batch.length} 个重复邮箱。`]);
  }
  if (p.missing_company.length) {
    items.push(['warn', `${p.missing_company.length} 行没有公司名，{公司名} 会是空白。`]);
  }
  const bodyText = ($('bodyEditor').value || '');
  if (bodyMode() === 'fixed' && /\{[^{}\n]{1,24}\}/.test(bodyText)) {
    const tokens = [...new Set(bodyText.match(/\{[^{}\n]{1,24}\}/g) || [])].join(' ');
    items.push(['warn', `「所有邮件同一封」模式下花括号不替换，这些会原样发给 HR：${tokens}。回「正文」页点「保存个人信息」会自动填进去，或切到「每封不一样」。`]);
  }
  if (/X{3,}/.test(bodyText) || /X{2,}大学|X{2,}专业/.test(bodyText)) {
    items.push(['warn', '正文里还留着 XXX / XXXX大学 这类占位符，发出去就是「我是XXX」。换成自己的信息，或用 {姓名} {学校} 这些变量。']);
  }
  const chosenAtt = selectedAttachments();
  const attMb = chosenAtt.reduce((s, a) => s + (a.size || 0), 0) / 1024 / 1024;
  if (!chosenAtt.length) {
    items.push(['warn', '当前没有勾选任何附件——投简历却忘了附简历是最常见的翻车。']);
  } else if (attMb > 20) {
    items.push(['warn', `附件共 ${attMb.toFixed(1)}MB，接近多数邮箱 25MB 上限（base64 后还会膨胀约 33%）。`]);
  }
  const secs = Math.ceil(p.total * 60 / (parseInt($('rateInput').value) || 20));
  const dur = secs >= 60 ? `${Math.ceil(secs / 60)} 分钟` : `${secs} 秒`;
  items.push(['info', `今日已发 ${p.today.sent} 封${p.today.limit ? ' / 上限 ' + p.today.limit : ''}。整批约需 ${dur}。`]);

  const klass = { error: 'pre-error', warn: 'pre-warn', info: 'pre-info' };
  const skipBox = contactedCount
    ? `<label class="checkbox-label" style="margin-top:8px;">
         <input type="checkbox" id="skipSent" checked>
         跳过已投递过的邮箱（${contactedCount} 个）
       </label>`
    : '<input type="checkbox" id="skipSent" hidden>';
  box.innerHTML = items.map(([k, t]) => `<div class="pre-line ${klass[k]}">${esc(t)}</div>`).join('') + skipBox;
}

function renderPreviewCards(p) {
  const tb = $('previewToolbar');
  const filteredTotal = p.filtered_total != null ? p.filtered_total : p.total;
  if (tb) {
    tb.style.display = p.total ? 'flex' : 'none';
    const start = filteredTotal ? (p.offset || 0) + 1 : 0;
    const end = filteredTotal ? Math.min(filteredTotal, (p.offset || 0) + p.items.length) : 0;
    $('previewRange').textContent = filteredTotal
      ? `正在预览第 ${start}${end > start ? '–' + end : ''} 封 / 共 ${filteredTotal} 封${previewOnlyIssues ? '（仅问题行）' : ''}`
      : '没有异常行，全部收件人看起来正常';
    $('previewIssuesLabel').textContent = `只看有问题 (${p.issue_count || 0})`;
    $('previewPrevBtn').disabled = (p.offset || 0) <= 0;
    $('previewNextBtn').disabled = (p.offset || 0) + p.items.length >= filteredTotal;
  }
  if (!p.items.length) {
    $('sendPreview').innerHTML = '<p class="tip">这一筛选条件下没有待显示的预览卡片。</p>';
    return;
  }
  const cards = p.items.map(it => {
    const tags = [
      `<span class="preview-idx">#${it.index || it.seq || ''}</span>`,
      it.already_sent ? '<span class="preview-tag sent">此前已投</span>' : '',
      it.is_dead ? '<span class="preview-tag dead">历史退信</span>' : '',
    ].filter(Boolean).join('');
    return `
      <div class="preview-card${it.error || it.is_dead ? ' preview-bad' : ''}">
        <div class="preview-subject">${esc(it.subject || '(无主题)')}</div>
        <div class="preview-to">${tags}<span>${esc(it.company || '—')} &lt;${esc(it.email)}&gt;</span></div>
        ${it.error ? `<div class="preview-error">这行不会发出去：${esc(it.error)}</div>` : ''}
        <div class="preview-body">${esc(it.body)}</div>
      </div>`;
  }).join('');
  $('sendPreview').innerHTML = cards;
}

$('rateInput').addEventListener('change', updateSendStats);

$('saveSettingsBtn').addEventListener('click', async () => {
  try {
    await api('POST', '/api/config/settings', {
      send_rate: parseInt($('rateInput').value) || 20,
      daily_limit: parseInt($('dailyLimitInput').value) || 0,
      cc_self: $('ccSelf').checked,
    });
    $('dailyInfo').textContent = (parseInt($('dailyLimitInput').value) || 0) || '不限';
    toast('发送设置已保存', 'success');
  } catch (e) { toast(e.message, 'error'); }
});

// ── 测试发给自己 ──
$('testBtn').addEventListener('click', async () => {
  if (!config.email || !config.email.email) { toast('先配置邮箱', 'error'); return; }
  const btn = $('testBtn');
  btn.disabled = true; btn.textContent = '发送中…';
  try {
    const res = await api('POST', '/api/send/test', {
      recipients, body: $('bodyEditor').value, subject: $('subjectEditor').value,
      body_mode: bodyMode(),
      user: gatherUser(), attachments: selectedAttachments().map(a => a.path),
    });
    toast(res.msg, 'success', 6000);
  } catch (e) { toast(e.message, 'error', 8000); }
  btn.disabled = false; btn.textContent = '先发给自己';
});

// ── 发送 ──
function expectedSendCount() {
  const skip = $('skipSent') && $('skipSent').checked;
  const contactedCount = (lastPreview && lastPreview.already_contacted_count) || 0;
  return skip ? Math.max(0, recipients.length - contactedCount) : recipients.length;
}

$('draftBtn').addEventListener('click', () => {
  if (!guardSend()) return;
  const count = expectedSendCount();
  if (!count) { toast('没有需要处理的收件人', 'error'); return; }
  if (!confirm(`把 ${count} 封邮件存进草稿箱？（不会直接发出）`)) return;
  startSending('draft');
});

$('sendBtn').addEventListener('click', () => {
  if (!guardSend()) return;
  $('warningInput').value = '';
  $('warningConfirm').disabled = true;
  $('sendWarning').style.display = 'flex';
});

$('warningInput').addEventListener('input', () => {
  $('warningConfirm').disabled = $('warningInput').value.trim() !== '确认发送';
});
$('warningCancel').addEventListener('click', () => { $('sendWarning').style.display = 'none'; });
$('warningConfirm').addEventListener('click', () => {
  $('sendWarning').style.display = 'none';
  startSending('send');
});

// ── 先发第一封 ──
let firstBatchSent = 0;

function refreshFirstBatch() {
  const box = $('firstBatchBox');
  if (!box) return;
  if (recipients.length < 2) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  const sent = (lastPreview && lastPreview.already_contacted_count) || 0;
  firstBatchSent = sent;
  const rest = Math.max(0, recipients.length - sent);
  $('firstSendBtn').style.display = sent ? 'none' : '';
  $('restSendBtn').style.display = sent && rest ? '' : 'none';
  $('restSendBtn').textContent = `发剩下 ${rest} 封`;
  $('fbRest').textContent = sent ? rest : Math.max(0, recipients.length - 1);
  $('firstBatchState').textContent = sent
    ? `已发 ${sent} / ${recipients.length} 封 · 还剩 ${rest} 封`
    : `共 ${recipients.length} 封 · 一封都还没发`;
}

$('firstSendBtn').addEventListener('click', async () => {
  if (!guardSend()) return;
  const firstPreview = (lastPreview && lastPreview.items && lastPreview.items[0]) || null;
  const firstRec = firstPreview || recipients[0];
  if (!firstRec) { toast('没有需要发的收件人', 'error'); return; }
  const atts = selectedAttachments();
  const attText = atts.length ? atts.map(a => a.name).join('、') : '未勾选附件';
  $('firstSendDetail').innerHTML = `
    <div class="fc-row"><span class="fc-k">收件人</span><span class="fc-v">${esc(firstRec.company || '—')} &lt;${esc(firstRec.email)}&gt;</span></div>
    <div class="fc-row"><span class="fc-k">主题</span><span class="fc-v"><strong>${esc(firstRec.subject || $('subjectEditor').value || '(无主题)')}</strong></span></div>
    <div class="fc-row"><span class="fc-k">附件</span><span class="fc-v">${esc(attText)}</span></div>`;

  const warns = [];
  if (!atts.length) warns.push(['error', '当前没有勾选任何简历附件。']);
  if (firstPreview && firstPreview.error) warns.push(['error', `第 1 行邮箱有问题：${firstPreview.error}`]);
  if (lastPreview && lastPreview.unknown_variables && lastPreview.unknown_variables.length) {
    warns.push(['error', `存在未识别变量：${lastPreview.unknown_variables.map(v => '{' + v + '}').join(' ')}`]);
  }
  if (lastPreview && lastPreview.empty_variables && lastPreview.empty_variables.length) {
    warns.push(['error', `存在空变量：${lastPreview.empty_variables.map(v => '{' + v + '}').join(' ')}`]);
  }
  if (bodyMode() === 'fixed' && /\{[^{}\n]{1,24}\}/.test($('bodyEditor').value || '')) {
    warns.push(['warn', '当前是「所有邮件同一封」模式，正文里的花括号不会替换。']);
  }
  $('firstSendWarn').innerHTML = warns.map(([k, t]) =>
    `<div class="pre-line ${k === 'error' ? 'pre-error' : 'pre-warn'}">${esc(t)}</div>`).join('');
  $('firstSendOverlay').style.display = 'flex';
});

$('firstConfirmCancel').addEventListener('click', () => {
  $('firstSendOverlay').style.display = 'none';
});
$('firstConfirmOk').addEventListener('click', () => {
  $('firstSendOverlay').style.display = 'none';
  startSending('send', { limit: 1, skipSent: true });
});

$('restSendBtn').addEventListener('click', () => {
  if (!guardSend()) return;
  const rest = Math.max(0, recipients.length - firstBatchSent);
  if (!rest) { toast('没有需要发的收件人了', 'error'); return; }
  if (!confirm(`发出剩下的 ${rest} 封？已经发过的会自动跳过。`)) return;
  startSending('send', { limit: 0, skipSent: true });
});

function guardSend() {
  if (!recipients.length) { toast('收件人为空', 'error'); return false; }
  if (!config.email || !config.email.email) { toast('先配置邮箱', 'error'); return false; }
  return true;
}

async function startSending(mode, opts = {}) {
  const list = opts.list || recipients.slice();
  if (!list.length) { toast('没有需要发的收件人', 'error'); return; }
  const skipSent = opts.skipSent !== undefined
    ? !!opts.skipSent
    : !!($('skipSent') && $('skipSent').checked);
  $('draftBtn').disabled = true;
  $('sendBtn').disabled = true;
  $('testBtn').disabled = true;
  $('sendResult').style.display = 'none';
  $('sendProgress').style.display = 'block';
  $('progressLog').innerHTML = '';
  $('progressFill').style.width = '0%';
  $('progressText').textContent = '准备中…';
  $('cancelBtn').style.display = 'none';

  try {
    const res = await api('POST', '/api/send/start', {
      recipients: list,
      body: $('bodyEditor').value,
      subject: $('subjectEditor').value,
      attachments: selectedAttachments().map(a => a.path),
      send_mode: mode,
      rate: parseInt($('rateInput').value) || 20,
      daily_limit: parseInt($('dailyLimitInput').value) || 0,
      cc_self: $('ccSelf').checked,
      include_dead: !!($('includeDead') && $('includeDead').checked),
      body_mode: bodyMode(),
      skip_sent: skipSent,
      limit: opts.limit || 0,
    });
    currentJob = res.job_id;
    if (res.dead_skipped) toast(`已自动跳过 ${res.dead_skipped} 个退信地址`, 'info', 6000);
    if (res.already_sent) toast(`跳过 ${res.already_sent} 个已经发过的地址`, 'info', 5000);
    if (opts.limit === 1) toast('这是第一封。发完去邮箱的「已发送」看一眼再发剩下的', 'info', 9000);
    $('cancelBtn').style.display = 'inline-block';
    $('progressText').textContent = `0 / ${res.total}`;
    pollJob();
  } catch (e) {
    finishUI();
    $('progressText').textContent = '启动失败：' + e.message;
  }
}

async function pollJob() {
  if (!currentJob) return;
  let st;
  try {
    st = await api('GET', '/api/send/status/' + currentJob);
  } catch (e) {
    $('progressText').textContent = '查询进度失败：' + e.message;
    finishUI();
    return;
  }
  const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
  $('progressFill').style.width = pct + '%';
  $('progressText').textContent = `${st.done} / ${st.total}（成功 ${st.success}，失败 ${st.failed}）`;
  $('progressLog').innerHTML = st.results.slice(-12).map(r => {
    const label = r.status === 'sent' ? '已发送' : r.status === 'draft' ? '存草稿'
      : r.status === 'dry' ? '试跑' : r.status === 'skipped' ? '跳过' : '失败';
    return `<p class="${r.success ? 'success' : 'error'}"><span class="status-dot ${esc(r.status)}"></span>`
      + `<span class="log-label">${label}</span> ${esc(r.company || r.email)}`
      + `${r.error ? ' — ' + esc(r.error) : ''}</p>`;
  }).join('');
  $('progressLog').scrollTop = $('progressLog').scrollHeight;

  if (st.status === 'running') {
    pollTimer = setTimeout(pollJob, 900);
    return;
  }
  currentJob = null;
  $('cancelBtn').style.display = 'none';
  finishUI();
  renderResults(st);
  if (st.mode === 'draft' && st.success) {
    toast(`已存入草稿箱：${st.draft_box || 'Drafts'}`, 'info', 6000);
  }
  if (st.status === 'error') toast('批次异常：' + st.error, 'error', 8000);
  else if (st.mode === 'dry') toast('试跑完成，没有真的发出', 'info', 5000);
  else if (st.stopped) toast(st.stopped, 'info', 7000);
  else toast('批次完成', 'success');
}

$('cancelBtn').addEventListener('click', async () => {
  if (!currentJob) return;
  try {
    await api('POST', '/api/send/cancel/' + currentJob);
    $('cancelBtn').disabled = true;
    $('progressText').textContent += ' — 已请求停止，当前这封发完即停';
  } catch (e) { toast(e.message, 'error'); }
});

function finishUI() {
  refreshFirstBatch();
  $('draftBtn').disabled = false;
  $('sendBtn').disabled = false;
  $('testBtn').disabled = false;
  $('cancelBtn').disabled = false;
}

function renderResults(st) {
  $('sendResult').style.display = 'block';
  const summary = $('resultSummary');
  const totalDone = st.success + st.failed + st.skipped;
  if (st.mode === 'dry') {
    summary.textContent = `试跑完成：${st.success} 封已完整组装（正文、主题、附件），但没有真的发出`;
    summary.style.background = '#eef3fa'; summary.style.color = '#1A4B8C';
  } else if (st.failed === 0 && st.skipped === 0) {
    summary.textContent = `全部成功：${st.success} 封${st.mode === 'send' ? '已发送' : '已存入草稿箱'}`;
    summary.style.background = '#e8f5e9'; summary.style.color = '#2e7d32';
  } else {
    summary.textContent = `成功 ${st.success} · 失败 ${st.failed} · 跳过 ${st.skipped}（共 ${totalDone}）${st.stopped ? ' — ' + st.stopped : ''}`;
    summary.style.background = st.success ? '#fff3e0' : '#fbe9e7';
    summary.style.color = st.success ? '#b45309' : '#b3261e';
  }
  if (st.failed && st.mode !== 'dry') {
    summary.textContent += ' — 修好原因后回本页重跑，勾选「跳过已投递」就只会补发失败的。';
  }
  const tbody = $('resultTable').querySelector('tbody');
  tbody.innerHTML = (st.results || []).map(r => {
    const icon = r.status === 'sent' ? '已发送' : r.status === 'draft' ? '存草稿'
      : r.status === 'dry' ? '试跑' : r.status === 'skipped' ? '跳过' : '失败';
    return `<tr><td>${esc(r.company)}</td><td>${esc(r.email)}</td><td>${esc(r.subject)}</td>
      <td>${icon}</td><td style="color:${r.success ? '#888' : '#b3261e'}">${esc(r.error || '-')}</td></tr>`;
  }).join('');
  loadPreview();
}

$('exportBtn').addEventListener('click', () => download('/api/report/export'));

// ── 日志 ──
async function loadLogs() {
  try {
    const res = await api('GET', '/api/logs');
    const tbody = $('logTable').querySelector('tbody');
    tbody.innerHTML = (res.logs || []).slice().reverse().map(log => {
      const time = log.time ? new Date(log.time).toLocaleString('zh-CN', { hour12: false }) : '-';
      return `<tr><td>${esc(time)}</td><td>${esc(log.company)}</td><td>${esc(log.email)}</td>
        <td>${esc(log.subject || '')}</td>
        <td>${log.mode === 'send' ? '发送' : '存草稿'}</td>
        <td style="color:${log.success ? '#2e7d32' : '#b3261e'}">${log.success ? '成功' : '失败'}</td>
        <td style="color:${log.success ? '#888' : '#b3261e'}">${esc(log.error || '-')}</td></tr>`;
    }).join('');
  } catch (e) { toast(e.message, 'error'); }
  loadEvents();
}

async function loadEvents() {
  const table = $('eventTable');
  if (!table) return;
  const tbody = table.querySelector('tbody');
  try {
    const res = await api('GET', '/api/events');
    const rows = res.events || [];
    tbody.innerHTML = rows.length
      ? rows.map(ev => `<tr><td>${esc(ev.time || '')}</td><td>${esc(ev.text || '')}</td></tr>`).join('')
      : '<tr><td colspan="2" class="tip" style="color:#8a99ab;">还没有系统操作记录。</td></tr>';
  } catch (e) { /* 读不到不影响投递记录 */ }
}


$('refreshLogsBtn').addEventListener('click', () => { loadLogs(); loadContacts(); });
$('exportLogsBtn').addEventListener('click', () => download('/api/report/export'));
$('clearLogsBtn').addEventListener('click', async () => {
  if (!confirm('清空所有投递记录、发送日志及退信/回复状态？导出过就别清了。')) return;
  await api('DELETE', '/api/logs');
  loadLogs();
  loadContacts();
  toast('投递记录和日志已清空', 'success');
});

// ── 投递记录 / 收件箱扫描 ──
function fmtTime(s) {
  if (!s) return '—';
  const d = new Date(s);
  return isNaN(d.getTime()) ? String(s) : d.toLocaleString('zh-CN', { hour12: false });
}

async function loadContacts() {
  let data;
  try { data = await api('GET', '/api/contacts'); } catch (e) { return; }
  $('statSent').textContent = data.counts.sent || 0;
  $('statReplied').textContent = data.counts.replied || 0;
  if ($('statAutoReplied')) $('statAutoReplied').textContent = data.counts.auto_replied || 0;
  $('statBounced').textContent = data.counts.bounced || 0;

  const tbody = $('contactTable').querySelector('tbody');
  const rows = (data.contacts || []).map(c => {
    const label = c.status === 'replied' ? '已回复'
      : c.status === 'auto_replied' ? '自动回执'
      : c.status === 'bounced' ? '退信' : '已投递';
    const color = c.status === 'bounced' ? '#b3261e'
      : c.status === 'replied' ? '#2e7d32'
      : c.status === 'auto_replied' ? '#2563eb' : '#5a6b80';
    return `<tr><td>${esc(c.company || '—')}</td><td>${esc(c.email)}</td>
      <td>${esc(fmtTime(c.sent_at))}</td>
      <td><span class="status-dot ${esc(c.status || 'sent')}"></span>${label}</td>
      <td style="color:${color}">${esc(c.detail || '—')}</td></tr>`;
  }).join('');
  tbody.innerHTML = rows || '<tr><td colspan="5" class="tip">最近 30 天没有投递记录</td></tr>';

  $('scanInfo').textContent = data.last_scan
    ? `上次检查：${fmtTime(data.last_scan)}（只读最近 14 天邮件，不会改成已读）`
    : '还没检查过收件箱。点「检查退信与回复」会读取最近 14 天的邮件（只读，不会改成已读）。';
}

$('scanBtn').addEventListener('click', async () => {
  const btn = $('scanBtn');
  btn.disabled = true; btn.textContent = '扫描中…（大邮箱要几秒）';
  try {
    const res = await api('POST', '/api/inbox/scan', { days: 14 });
    await loadContacts();
    const bits = [`扫描 ${res.scanned} 封`];
    if (res.new_bounced) bits.push(`新增退信 ${res.new_bounced}`);
    if (res.new_replied) bits.push(`新增真人回复 ${res.new_replied}`);
    if (res.new_auto_replied) bits.push(`新增自动回执 ${res.new_auto_replied}`);
    if (!res.new_bounced && !res.new_replied && !res.new_auto_replied) bits.push('没有新的退信或回复');
    toast(bits.join('，'), res.new_bounced || res.new_replied || res.new_auto_replied ? 'success' : 'info', 6000);
  } catch (e) {
    toast(e.message, 'error', 8000);
  }
  btn.disabled = false; btn.textContent = '检查退信与回复';
});

// ── 上手引导 ──
function switchTab(name) {
  const tab = document.querySelector(`.tab[data-tab="${name}"]`);
  if (tab) tab.click();
}

async function loadGuide() {
  let data;
  try { data = await api('GET', '/api/onboarding'); } catch (e) { return null; }
  const box = $('guideChecklist');
  box.innerHTML = data.steps.map((s, i) => `
    <div class="guide-step ${s.done ? 'done' : ''}">
      <span class="gs-num">${s.done
        ? '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 6.2l2.6 2.6L10 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : i + 1}</span>
      <div class="gs-body">
        <div class="gs-title">${esc(s.title)}${s.done ? ' <span class="gs-badge">完成</span>' : ''}</div>
        <div class="gs-hint">${esc(s.hint)}${s.detail ? ' · ' + esc(s.detail) : ''}</div>
      </div>
      <button class="btn ${s.done ? 'btn-secondary' : 'btn-primary'} btn-xs" data-goto="${esc(s.tab)}">${s.done ? '再看' : '去完成'}</button>
    </div>`).join('');
  box.querySelectorAll('[data-goto]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });
  const done = data.steps.filter(s => s.done).length;
  $('guideTip').textContent = done === data.steps.length
    ? '全部完成了。以后想复看这份清单，随时回到这一页。'
    : (data.first_run
        ? '第一次用？先点「载入示例数据」，再点「试跑一遍」，整个流程不用真发信就能看明白。'
        : '示例用的是 example.com 保留域名，不会发给任何真人。');
  return data;
}

$('demoBtn').addEventListener('click', async () => {
  try {
    const res = await api('POST', '/api/demo/load', {});
    config = await api('GET', '/api/config');
    recipients = (config.last_recipients || res.recipients || []).map((r, i) => ({
      seq: i + 1, company: r.company || '', email: r.email || '',
      subject: r.subject || '', vars: r.vars || {}, note: r.note || '',
    }));
    renderRecipients();
    updateVarHint();
    $('bodyEditor').value = config.body_template || '';
    $('subjectEditor').value = config.subject_template || '';
    highlightActivePreset();
    const u = config.user || {};
    $('userName').value = u.name || '';
    $('userSchool').value = u.school || '';
    $('userMajor').value = u.major || '';
    $('userGrade').value = u.grade || '';
    $('userPhone').value = u.phone || '';
    $('userEmail').value = u.email || '';
    await loadGuide();
    toast(res.user_filled && res.user_filled.length
      ? '已载入示例数据（含示例个人信息，记得改成你自己的）'
      : '已载入 3 条示例，接着点「试跑一遍」', 'success', 6000);
  } catch (e) { toast(e.message, 'error'); }
});

$('dryBtn').addEventListener('click', () => {
  if (!recipients.length) { toast('先载入示例数据，或去「收件人」页导入你的表格', 'error'); return; }
  switchTab('send');
  startSending('dry');
});

// ── 初始化 ──
async function init() {
  try {
    config = await api('GET', '/api/config');
  } catch (e) {
    toast('读取配置失败：' + e.message, 'error', 8000);
    return;
  }

  PRESETS = config.email_presets || {};
  initEmailPresets();

  const e = config.email || {};
  $('emailAddr').value = e.email || '';
  $('senderName').value = e.sender_name || '';
  $('smtpHost').value = e.smtp_host || '';
  $('smtpPort').value = e.smtp_port || 465;
  $('imapHost').value = e.imap_host || '';
  $('imapPort').value = e.imap_port || 993;
  $('useSsl').value = e.use_ssl ? 'true' : 'false';
  $('authCode').placeholder = e.auth_code ? '已保存（留空则沿用）' : '16 位授权码';
  $('presetHint').textContent = '';
  if (e.email) {
    // 只有配过邮箱才反查服务商；否则保留默认的 QQ
    for (const [name, p] of Object.entries(PRESETS)) {
      if (p.smtp_host === e.smtp_host) {
        $('emailPreset').value = name;
        if (p.daily_hint) $('presetHint').textContent = `该邮箱每日发信量参考上限约 ${p.daily_hint} 封。`;
        break;
      }
    }
  }

  fillAiFormFromConfig();
  if (config.version) $('appVersion').textContent = 'v' + config.version;

  const u = config.user || {};
  $('userName').value = u.name || '';
  $('userSchool').value = u.school || '';
  $('userMajor').value = u.major || '';
  $('userGrade').value = u.grade || '';
  $('userPhone').value = u.phone || '';
  $('userEmail').value = u.email || '';

  $('bodyEditor').value = config.body_template || '';
  $('subjectEditor').value = config.subject_template || '';
  applyBodyMode(config.body_mode || 'vars', { silent: true });
  highlightActivePreset();
  $('rateInput').value = config.send_rate || 20;
  $('dailyLimitInput').value = config.daily_limit || 0;
  $('dailyInfo').textContent = config.daily_limit || '不限';
  $('ccSelf').checked = !!config.cc_self;
  $('todaySent').textContent = (config.today && config.today.sent) || 0;

  recipients = (config.last_recipients || []).map(r => ({
    seq: r.seq, company: r.company || '', email: r.email || '',
    subject: r.subject || '', vars: r.vars || {}, note: r.note || '',
  }));
  renderRecipients();
  updateVarHint();
  await loadAttachments(false);

  const guide = await loadGuide();
  const hashTab = (location.hash || '').replace('#', '');
  if (hashTab && document.querySelector(`.tab[data-tab="${hashTab}"]`)) {
    switchTab(hashTab);
  } else if (guide && guide.first_run && !recipients.length) {
    switchTab('guide');
  }

  if (config.running_job) {
    currentJob = config.running_job;
    $('sendProgress').style.display = 'block';
    pollJob();
  }
}

init();
})();
