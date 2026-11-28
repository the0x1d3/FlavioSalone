// La pagina che si apre dal QR dell'abbonamento: PIN del salone, poi il timbro. Prima del PIN non esce nessun dato
// della cliente (nome, sedute, servizio): li manda il server solo dopo un timbro riuscito.

const app = document.getElementById('stamp-app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Il codice sta nel path (/timbra/K7M2QP, riscritto su questa pagina da vercel.json) oppure in ?code=
const code = (() => {
  const fromPath = /^\/timbra\/([^/?#]+)/.exec(location.pathname);
  const raw = fromPath ? fromPath[1] : new URLSearchParams(location.search).get('code') || '';
  return raw.trim().toUpperCase();
})();
const multipiSalone = new URLSearchParams(location.search).get('salon');
const api = (query = '') => '/api/stamp' + (multipiSalone ? `?salon=${encodeURIComponent(multipiSalone)}${query ? '&' + query.slice(1) : ''}` : query);

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5 10-11"/></svg>';
const brand = (name) => `<p class="stamp-brand">${esc(name)}</p>`;
const pinSpaced = () => `<span class="num">${esc(code.split('').join(' '))}</span>`;
const show = (html) => { app.innerHTML = html; };

let busy = false;

function screenMessage(title, text) {
  show(`${brand('Abbonamento')}<h1 class="stamp-title">${esc(title)}</h1><p class="muted">${esc(text)}</p>`);
}

function screenPin(info) {
  show(`
    ${brand(info.salon)}
    <h1 class="stamp-title">Timbra la seduta</h1>
    <div class="stamp-box"><strong>Abbonamento</strong>${pinSpaced()}</div>
    <div class="pin-field">
      <span class="pin-label" id="pin-label">PIN del salone</span>
      <div class="pin-row" id="pin-row" role="group" aria-labelledby="pin-label">
        ${[1, 2, 3, 4].map((i) => `<input type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="1" aria-label="Cifra ${i} del PIN">`).join('')}
      </div>
    </div>
    <button class="btn btn-primary btn-block" id="go">Timbra la seduta</button>
    <p class="stamp-error" id="err" role="status"></p>
    <p class="stamp-note">Su questo telefono lo ricorda per 30 giorni: dalla prossima volta è un tocco solo.</p>`);
  const row = document.getElementById('pin-row'), inputs = [...row.querySelectorAll('input')];
  inputs[0].focus();
  inputs.forEach((el, i) => {
    el.addEventListener('input', () => {
      el.value = el.value.replace(/\D/g, '').slice(-1);
      if (el.value && i < 3) inputs[i + 1].focus();
      if (inputs.every((x) => x.value)) send(inputs.map((x) => x.value).join(''));
    });
    el.addEventListener('keydown', (e) => {
      if ((e.key === 'Backspace' || e.key === 'ArrowLeft') && !el.value && i) { inputs[i - 1].focus(); inputs[i - 1].select?.(); }
      if (e.key === 'ArrowRight' && i < 3) inputs[i + 1].focus();
    });
    el.addEventListener('paste', (e) => {
      const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 4);
      if (!digits) return;
      e.preventDefault();
      digits.split('').forEach((d, k) => { if (inputs[k]) inputs[k].value = d; });
      if (digits.length === 4) send(digits);
      else inputs[digits.length].focus();
    });
  });
  document.getElementById('go').addEventListener('click', () => send(inputs.map((x) => x.value).join('')));
}

// Telefono già riconosciuto: niente PIN, un tocco.
function screenConfirm(info) {
  show(`
    ${brand(info.salon)}
    <h1 class="stamp-title">Timbra la seduta</h1>
    <div class="stamp-box"><strong>Abbonamento</strong>${pinSpaced()}</div>
    <button class="btn btn-primary btn-block" id="go">Timbra la seduta</button>
    <p class="stamp-error" id="err" role="status"></p>
    <p class="stamp-note">Questo telefono è già riconosciuto: il PIN non serve. Lo richiederà di nuovo tra 30 giorni.</p>`);
  document.getElementById('go').addEventListener('click', () => send(''));
}

function screenDone(d) {
  busy = true;
  const left = d.finished ? 'Abbonamento finito: non restano sedute.' : d.left === 1 ? 'Resta 1 seduta.' : `Restano ${d.left} sedute.`;
  show(`
    ${brand(d.salon)}
    <div class="ok-circle">${CHECK}</div>
    <p class="stamp-count">Timbrata ${d.used} di ${d.total}</p>
    <p class="stamp-left">${esc(left)}</p>
    <div class="stamp-box"><strong>${esc(d.name || 'Abbonamento')}</strong><span>${esc(d.service)} · oggi alle ${esc(d.time)}</span></div>
    <p class="stamp-note">Registrata in agenda come visita a prezzo zero, con la nota dell'abbonamento.</p>
    <button class="btn btn-outline btn-block" id="close">Chiudi</button>`);
  document.getElementById('close').addEventListener('click', (e) => {
    window.close();
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Puoi chiudere questa pagina';
  });
}

function wrong(message) {
  busy = false;
  const row = document.getElementById('pin-row'), err = document.getElementById('err'), go = document.getElementById('go');
  if (err) err.textContent = message;
  if (row) {
    row.classList.add('wrong');
    setTimeout(() => row.classList.remove('wrong'), 400);
    row.querySelectorAll('input').forEach((x) => { x.value = ''; });
    row.querySelector('input').focus();
  }
  if (go) { go.disabled = false; go.textContent = 'Timbra la seduta'; }
}

async function send(pin) {
  if (busy) return;
  busy = true;
  const go = document.getElementById('go');
  if (go) { go.disabled = true; go.textContent = 'Timbratura…'; }
  try {
    const r = await fetch(api(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, ...(pin ? { pin } : {}) }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return wrong(d.error || 'Non è stato possibile timbrare la seduta');
    screenDone(d);
  } catch {
    wrong('Manca la connessione: riprova quando torna il segnale');
  }
}

async function start() {
  if (!code) return screenMessage('Manca il codice', 'Apri il link che c’è nel QR dell’abbonamento.');
  let info;
  try {
    const r = await fetch(api('?code=' + encodeURIComponent(code)), { headers: { Accept: 'application/json' } });
    info = await r.json().catch(() => ({}));
    if (!r.ok) return screenMessage('Abbonamento non trovato', info.error || 'Controlla il link e riprova.');
  } catch {
    return screenMessage('Manca la connessione', 'Controlla il segnale e ricarica la pagina.');
  }
  if (!info.pin) return screenMessage('Timbratura non attiva', 'Il salone non ha ancora scelto il PIN: la seduta la registra il parrucchiere dal gestionale.');
  if (info.closed) return screenMessage('Abbonamento chiuso', 'Questo abbonamento è stato chiuso: parla con il salone.');
  if (info.finished) return screenMessage('Abbonamento finito', 'Sono state fatte tutte le sedute: parla con il salone per rinnovarlo.');
  if (info.trusted) return screenConfirm(info);
  screenPin(info);
}

start();
