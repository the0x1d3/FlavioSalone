// Admin app: client archive, selection and CSV, "Da richiamare", client card with photos.

// ---------- Clienti ----------
// ---------- Selezione multipla e filtro "senza telefono" ----------
let selClients = new Set(), noPhoneOnly = false;
const noPhone = (c) => !(c.phone || '').replace(/\D/g, '');
function visibleClients() {
  const q = $('cli-search').value.trim().toLowerCase();
  return sortedClients().filter((c) => (c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)) && (!noPhoneOnly || noPhone(c)));
}
function toggleNoPhone() {
  noPhoneOnly = !noPhoneOnly;
  renderClients();
}
function selectAllClients(on) {
  if (on) visibleClients().forEach((c) => selClients.add(c.id));
  else selClients.clear();
  renderClients();
}
// Updates the row and the bar without redrawing the list, so the checkbox keeps keyboard focus.
function toggleClientSel(id, box) {
  if (box.checked) selClients.add(id);
  else selClients.delete(id);
  box.closest('.row').classList.toggle('selected', box.checked);
  updateClientBulk();
}
function updateClientBulk() {
  const vis = visibleClients(), n = selClients.size, all = vis.length > 0 && vis.every((c) => selClients.has(c.id));
  $('cli-bulk').hidden = !n;
  $('cli-bulk-n').textContent = n === 1 ? '1 selezionata' : `${n} selezionate`;
  $('cli-all').checked = all;
  $('cli-all').indeterminate = !all && vis.some((c) => selClients.has(c.id));
}
function deleteSelectedClients() {
  const list = db.clients.filter((c) => selClients.has(c.id));
  if (!list.length) return;
  // Names in the question: the selection can include clients hidden by the current search or filter.
  const names = list.slice(0, 5).map((c) => c.name).join(', ') + (list.length > 5 ? ` e altre ${list.length - 5}` : '');
  if (!confirm(`Eliminare ${list.length === 1 ? 'la scheda' : `${list.length} schede`} con le foto?\n${names}.\nGli appuntamenti restano in agenda.`)) return;
  db.clients = db.clients.filter((c) => !selClients.has(c.id));
  dropMany('clients', list.map((c) => c.id)).then((r) => r.every(Boolean) && toast(list.length === 1 ? 'Scheda eliminata' : `${list.length} schede eliminate`));
  selClients.clear();
  renderClients();
  renderGdpr();
  renderAgenda();
}

// ---------- CSV clienti ----------
function exportClientsCsv() {
  if (!db.clients.length) return toast('Nessuna cliente da esportare', 'error');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toCsv([CLIENT_CSV_HEAD, ...sortedClients().map(clientCsvRow)])], { type: 'text/csv;charset=utf-8' }));
  a.download = `clienti_${todayStr()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(db.clients.length === 1 ? '1 cliente esportata' : `${db.clients.length} clienti esportate`);
}
async function importClientsCsv(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > 5e6) return toast('File troppo grande (massimo 5 MB)', 'error');
  const buf = await file.arrayBuffer();
  let text, r;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); } // Excel's plain "CSV" is not UTF-8
  try { r = clientsFromCsv(text, db.clients); } catch (e) { return toast(e.message, 'error'); }
  const skipped = [r.noPhone && `${r.noPhone} senza telefono`, r.noName && `${r.noName} senza nome`].filter(Boolean).join(', ');
  const what = [r.added.length && `${r.added.length} ${r.added.length === 1 ? 'nuova' : 'nuove'}`, r.updated.length && `${r.updated.length} da aggiornare`].filter(Boolean).join(' e ');
  if (!what) return toast(`Nessuna cliente da importare${skipped ? ` (escluse: ${skipped})` : ''}`, 'error');
  if (!confirm(`Importare dal file ${what}?${skipped ? `\nEscluse: ${skipped}.` : ''}`)) return;
  const base = newId(), added = r.added.map((c, i) => ({ ...c, id: base + i })), changed = new Map(r.updated.map((c) => [c.id, c]));
  db.clients = [...db.clients.map((c) => changed.get(c.id) || c), ...added];
  persistMany('clients', [...added, ...r.updated]).then((res) => res.every(Boolean)
    && toast(`Importazione completata: ${[added.length && `${added.length} ${added.length === 1 ? 'nuova' : 'nuove'}`, r.updated.length && `${r.updated.length} ${r.updated.length === 1 ? 'aggiornata' : 'aggiornate'}`].filter(Boolean).join(', ')}`));
  renderClients();
  renderGdpr();
  renderAgenda();
}

function renderClients() {
  const q = $('cli-search').value.trim().toLowerCase(), list = visibleClients(), np = db.clients.filter(noPhone).length;
  selClients = new Set(db.clients.filter((c) => selClients.has(c.id)).map((c) => c.id)); // forget clients deleted meanwhile
  $('cli-count').textContent = db.clients.length === 1 ? '1 cliente' : `${db.clients.length} clienti`;
  $('cli-nophone').hidden = !np && !noPhoneOnly;
  $('cli-nophone').classList.toggle('on', noPhoneOnly);
  $('cli-nophone').setAttribute('aria-pressed', noPhoneOnly);
  $('cli-nophone').lastChild.textContent = `Senza telefono (${np})`;
  $('clients-list').innerHTML = list.map((c) => {
    const allergy = c.allergy && c.allergy.toLowerCase() !== 'nessuna', sel = selClients.has(c.id);
    return `
    <div class="row client${sel ? ' selected' : ''}">
      <label class="sel"><input type="checkbox" ${sel ? 'checked' : ''} data-change="toggleClientSel" data-id="${c.id}" aria-label="Seleziona ${esc(c.name)}"></label>
      <span class="avatar" aria-hidden="true">${esc(initials(c.name))}</span>
      <div class="row-main">
        <div class="row-title"><button class="link" data-click="openClientCard" data-id="${c.id}">${esc(c.name)}</button>${c.phone ? `<a class="muted num" href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ''}</div>
        <div class="badges">
          ${allergy ? `<span class="badge badge-danger"><i class="ph ph-warning" aria-hidden="true"></i>${esc(c.allergy)}</span>` : ''}
          ${c.gdprConsent ? `<span class="badge badge-ok"><i class="ph ph-shield-check" aria-hidden="true"></i>GDPR ${esc(fmtDate(c.gdprDate))}</span>` : '<span class="badge badge-warn"><i class="ph ph-shield-warning" aria-hidden="true"></i>Consenso GDPR mancante</span>'}
          ${c.source === 'web' ? '<span class="badge badge-accent"><i class="ph ph-globe-simple" aria-hidden="true"></i>Web</span>' : ''}
          ${birthdayBadge(c)}
        </div>
        <p class="note formula"><i class="ph ph-palette" aria-hidden="true"></i><span>${esc(c.formula || 'Nessuna formula registrata')}</span></p>
      </div>
      <div class="row-actions">
        ${c.phone ? `<button class="btn btn-outline btn-sm" data-click="contactClient" data-id="${c.id}"><i class="ph ph-megaphone" aria-hidden="true"></i>Scrivi</button>` : ''}
        <button class="btn btn-outline btn-sm" data-click="openClientCard" data-id="${c.id}"><i class="ph ph-identification-card" aria-hidden="true"></i>Scheda</button>
      </div>
    </div>`;
  }).join('') || (q ? empty('ph-magnifying-glass', 'Nessun risultato', `Nessuna cliente corrisponde a "${esc(q)}".`)
                    : noPhoneOnly ? empty('ph-phone', 'Nessuna cliente senza telefono', 'Tutte le clienti in archivio hanno un numero.')
                    : empty('ph-users', 'Archivio vuoto', 'Registra la prima cliente qui sopra, o importa un file CSV. Le clienti che prenotano online vengono aggiunte da sole.'));
  updateClientBulk();
  renderRecall();
  renderBirthdays();
}

function addClient() {
  const name = $('cli-name').value.trim();
  const allergy = $('cli-allergy').value.trim();
  if (!name) return toast('Inserisci il nome della cliente', 'error');
  if (allergy && !$('cli-gdpr-health').checked) return toast('Per annotare allergie serve il consenso art. 9', 'error');
  const c = {
    id: newId(), name, phone: $('cli-phone').value.trim(), allergy: allergy || 'Nessuna', formula: $('cli-formula').value.trim(),
    gdprConsent: $('cli-gdpr-base').checked, healthConsent: $('cli-gdpr-health').checked, gdprDate: todayStr(),
  };
  db.clients.push(c);
  persist('clients', c).then((r) => r && toast('Cliente registrata'));
  ['cli-name', 'cli-phone', 'cli-allergy', 'cli-formula'].forEach((id) => { $(id).value = ''; });
  $('cli-gdpr-health').checked = false;
  renderClients();
  renderGdpr();
}

function deleteClient(id) {
  const c = db.clients.find((x) => x.id === id);
  if (!c || !confirm(`Eliminare la scheda di ${c.name} e le sue foto? Gli appuntamenti restano in agenda.`)) return;
  db.clients = db.clients.filter((x) => x.id !== id);
  drop('clients', id); // the server deletes the client's photos too
  closeModal('cli-modal');
  renderClients();
  renderGdpr();
  renderAgenda();
}

// ---------- Da richiamare ----------
const weeksAgo = (ds) => Math.round((new Date(todayStr() + 'T12:00:00Z') - new Date(ds + 'T12:00:00Z')) / 6048e5);
const recallText = (c) => `Ciao ${c.name.split(' ')[0]}! È passato un po' di tempo dalla tua ultima visita da ${db.config.salonName}. Quando vuoi, puoi prenotare qui: ${location.origin}${bookingPath()}`;

function renderRecall() {
  const weeks = Number(db.config.recallWeeks ?? 6);
  const list = recallList(db.clients, db.appointments, todayStr(), weeks);
  $('recall').hidden = !list.length;
  $('recall-count').textContent = list.length;
  $('recall-hint').textContent = `Ultima visita da più di ${weeks} settimane e niente in agenda`;
  $('recall-list').innerHTML = list.map(({ client: c, last }) => `
    <div class="row rem">
      <span class="avatar" aria-hidden="true">${esc(initials(c.name))}</span>
      <div class="row-main">
        <div class="row-title"><button class="link" data-click="openClientCard" data-id="${c.id}">${esc(c.name)}</button></div>
        <span class="row-sub">Ultima visita ${esc(fmtDate(last.date))}, ${weeksAgo(last.date)} settimane fa${last.services?.length ? `: ${esc(last.services.join(' + '))}` : ''}</span>
      </div>
      <div class="row-actions">
        ${c.phone ? `<button class="btn btn-outline btn-sm" data-click="contactRecall" data-id="${c.id}"><i class="ph ph-whatsapp-logo" aria-hidden="true"></i>Scrivi</button>` : ''}
        <button class="btn btn-ghost btn-sm" data-click="markRecalled" data-id="${c.id}"><i class="ph ph-check" aria-hidden="true"></i>Richiamata</button>
      </div>
    </div>`).join('');
}
// Hides the client from the list for another `recallWeeks` weeks (or until she books again).
function markRecalled(id) {
  const c = db.clients.find((x) => x.id === id);
  if (!c) return;
  c.recalledAt = todayStr();
  persist('clients', c);
  renderRecall();
}

// ---------- Compleanni ----------
// The birthday lives in the client's card (a full date; only day and month are used). Around that day the client
// shows up in "Compleanni in arrivo" with the message of wishes already written and the salon's discount.
const BD_DEFAULT = { enabled: true, days: 7, discount: 20 };
const bdCfg = () => ({ ...BD_DEFAULT, ...(db.config.birthday || {}) });
const birthdayParts = (c) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.birthday || '');
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};
const birthdayLabel = (c) => {
  const p = birthdayParts(c);
  return p ? dayLabel(`${p.y}-${pad(p.m)}-${pad(p.d)}`, { day: 'numeric', month: 'long' }) : '';
};
// Days from today to the next recurrence (0 = today), or null when the card has no birthday.
function daysToBirthday(c) {
  const p = birthdayParts(c);
  if (!p) return null;
  const today = new Date(todayStr() + 'T12:00');
  const next = new Date(today.getFullYear(), p.m - 1, p.d, 12);
  if (localDate(next) < todayStr()) next.setFullYear(today.getFullYear() + 1);
  return Math.round((next - today) / 864e5);
}
// Message of wishes with the salon's discount: the price in the agenda is never changed automatically.
function birthdayText(c) {
  const { enabled, days, discount } = bdCfg(), first = c.name.trim().split(/\s+/)[0], when = birthdayLabel(c);
  if (!when) return `Ciao ${first}! Ti scriviamo da ${db.config.salonName}: `;
  const off = enabled && discount ? ` Hai il ${discount}% di sconto su un servizio o un prodotto, valido da ${days} giorni prima a ${days} giorni dopo.` : '';
  return `Ciao ${first}! ${cap(when)} è il tuo compleanno: tantissimi auguri da ${db.config.salonName}!${off} Ti aspettiamo!`;
}
function birthdayBadge(c) {
  const { enabled, days } = bdCfg(), left = daysToBirthday(c);
  if (!enabled || left === null || left > days) return '';
  return `<span class="badge badge-accent"><i class="ph ph-sparkle" aria-hidden="true"></i>${left === 0 ? 'Compleanno oggi' : `Compleanno ${esc(birthdayLabel(c).replace(/ \d{4}$/, ''))}`}</span>`;
}
function renderBirthdays() {
  const { enabled, days, discount } = bdCfg();
  const list = enabled
    ? db.clients.map((c) => ({ c, left: daysToBirthday(c) })).filter((x) => x.left !== null && x.left <= days).sort((a, b) => a.left - b.left)
    : [];
  $('birthdays').hidden = !list.length;
  $('bd-count').textContent = list.length;
  $('bd-hint').textContent = discount ? `Sconto ${discount}% valido ${days} giorni prima e dopo` : 'Solo auguri, senza sconto';
  $('bd-list').innerHTML = list.map(({ c, left }) => `
    <div class="row rem">
      <span class="avatar" aria-hidden="true">${esc(initials(c.name))}</span>
      <div class="row-main">
        <div class="row-title"><button class="link" data-click="openClientCard" data-id="${c.id}">${esc(c.name)}</button></div>
        <span class="row-sub">${esc(cap(birthdayLabel(c)))} · ${left === 0 ? 'oggi' : left === 1 ? 'domani' : `tra ${left} giorni`}${discount ? ` · sconto ${discount}%` : ''}</span>
      </div>
      <div class="row-actions">
        ${c.phone ? `<button class="btn btn-outline btn-sm" data-click="contactClientBirthday" data-id="${c.id}"><i class="ph ph-sparkle" aria-hidden="true"></i>Auguri</button>` : ''}
      </div>
    </div>`).join('');
}

// ---------- Scheda cliente ----------
let cardPhotos = [], openPhotoItem = null;
const cardId = () => Number($('cm-id').value);

function openClientCard(id) {
  const c = db.clients.find((x) => x.id === id);
  if (!c) return;
  const today = todayStr(), visits = visitsByClient(db.appointments, db.clients).get(id) || [];
  const past = visits.filter((a) => a.date < today), next = visits.filter((a) => a.date >= today).reverse();
  $('cm-id').value = id;
  $('cm-title').textContent = c.name;
  $('cm-avatar').textContent = initials(c.name);
  $('cm-since').textContent = c.gdprDate ? `Cliente dal ${fmtDate(c.gdprDate)}` : '';
  $('cm-stats').innerHTML = `
    <div><span class="metric-val num">${past.length}</span><span class="metric-lbl">${past.length === 1 ? 'visita' : 'visite'}</span></div>
    <div><span class="metric-val num">${euro(past.reduce((s, a) => s + (Number(a.price) || 0), 0))}</span><span class="metric-lbl">spesi in salone</span></div>
    <div><span class="metric-val num">${past[0] ? esc(fmtDate(past[0].date).slice(0, 6) + past[0].date.slice(2, 4)) : 'Mai'}</span><span class="metric-lbl">ultima visita</span></div>`;
  $('cm-name').value = c.name;
  $('cm-phone').value = c.phone || '';
  $('cm-birthday').value = c.birthday || '';
  $('cm-allergy').value = c.allergy && c.allergy.toLowerCase() !== 'nessuna' ? c.allergy : '';
  $('cm-formula').value = c.formula || '';
  $('cm-notes').value = c.notes || '';
  $('cm-gdpr').checked = !!c.gdprConsent;
  $('cm-health').checked = !!c.healthConsent;
  const visit = (a, upcoming) => `
    <div class="visit${upcoming ? ' next' : ''}">
      <span class="num">${esc(fmtDate(a.date))}</span>
      <span>${upcoming ? `<span class="badge badge-accent">In agenda, ore ${esc(a.time)}</span> ` : ''}${esc((a.services || []).join(' + ') || 'Appuntamento')}</span>
      <span class="num">${euro(a.price)}</span>
      ${a.notes ? `<p class="note"><i class="ph ph-note" aria-hidden="true"></i><span>${esc(a.notes)}</span></p>` : ''}
    </div>`;
  $('cm-history').innerHTML = [...next.map((a) => visit(a, true)), ...past.map((a) => visit(a))].join('')
    || '<p class="muted small">Ancora nessuna visita registrata.</p>';
  // Photos are fetched only when the card opens, so the main load stays light.
  renderPasses();
  cardPhotos = [];
  renderPhotos('caricamento...');
  openModal('cli-modal');
  api('GET', `/api/data?photos=${id}`)
    .then((r) => { if (cardId() === id) { cardPhotos = r.photos; renderPhotos(); } })
    .catch((e) => { if (cardId() === id) renderPhotos(isNetwork(e) ? 'visibili solo con la connessione' : e.message); });
}

function saveClientCard() {
  const c = db.clients.find((x) => x.id === cardId());
  const name = $('cm-name').value.trim(), allergy = $('cm-allergy').value.trim(), gdpr = $('cm-gdpr').checked;
  if (!c) return;
  if (!name) return toast('Inserisci il nome della cliente', 'error');
  if (allergy && !$('cm-health').checked) return toast('Per annotare allergie serve il consenso art. 9', 'error');
  Object.assign(c, {
    name, phone: $('cm-phone').value.trim(), birthday: $('cm-birthday').value || '',
    allergy: allergy || 'Nessuna', formula: $('cm-formula').value.trim(), notes: $('cm-notes').value.trim(),
    gdprConsent: gdpr, healthConsent: $('cm-health').checked, gdprDate: gdpr && !c.gdprConsent ? todayStr() : c.gdprDate,
  });
  persist('clients', c).then((r) => r && toast('Scheda salvata'));
  closeModal('cli-modal');
  renderClients();
  renderGdpr();
  renderAgenda();
}

// `status`: text shown instead of the photos (loading, offline, error).
function renderPhotos(status) {
  $('cm-photo-info').textContent = status || `${cardPhotos.length ? cardPhotos.length + ' foto, ' : ''}ridotte a 480p per occupare poco spazio`;
  $('cm-photos').innerHTML = status ? '' : `
    <label class="photo add"><input type="file" accept="image/*" multiple data-change="addPhotos"><i class="ph ph-camera-plus" aria-hidden="true"></i>Aggiungi</label>`
    + cardPhotos.map((p, i) => `
    <button class="photo" data-click="openPhoto" data-id="${i}" aria-label="Foto del ${esc(fmtDate(p.date))}${p.note ? ', ' + esc(p.note) : ''}"><img src="${esc(p.img)}" alt="" loading="lazy"><span>${esc(p.note || fmtDate(p.date))}</span></button>`).join('');
}

// Shrinks a photo on the device to 480p JPEG (usually 40-80 KB), so it costs little in Neon and Vercel traffic.
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Formato non supportato, scegli una foto JPEG o PNG'); }
  const k = Math.min(1, 480 / Math.min(bmp.width, bmp.height), 854 / Math.max(bmp.width, bmp.height));
  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent PNGs would turn black in JPEG
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  for (const q of [0.75, 0.6, 0.45]) {
    const url = cv.toDataURL('image/jpeg', q);
    if (url.length <= 200000) return url; // the server accepts up to 220000 characters
  }
  throw new Error('Foto troppo pesante anche dopo la riduzione');
}

// Photos go straight to the server, never into the offline queue: they would fill the device storage.
async function addPhotos(input) {
  const id = cardId(), files = [...input.files];
  input.value = '';
  for (const f of files) {
    try {
      const p = { id: newId(), clientId: id, date: todayStr(), note: '', img: await shrink(f) };
      await api('PUT', '/api/data', { col: 'photos', item: p });
      if (cardId() === id) { cardPhotos.unshift(p); renderPhotos(); }
    } catch (e) {
      return toast(isNetwork(e) ? 'Serve la connessione per caricare le foto' : e.message, 'error');
    }
  }
  if (files.length) toast(files.length === 1 ? 'Foto aggiunta' : `${files.length} foto aggiunte`);
}

function openPhoto(i) {
  openPhotoItem = cardPhotos[i];
  $('pv-img').src = openPhotoItem.img;
  $('pv-date').textContent = `Foto del ${fmtDate(openPhotoItem.date)}`;
  $('pv-note').value = openPhotoItem.note || '';
  openModal('photo-modal');
}
function closePhoto() {
  savePhotoNote();
  closeModal('photo-modal');
}
function savePhotoNote() {
  const p = openPhotoItem, note = $('pv-note').value.trim();
  if (!p || note === p.note) return;
  p.note = note;
  renderPhotos();
  api('PUT', '/api/data', { col: 'photos', item: p }).catch((e) => toast('Nota non salvata: ' + (isNetwork(e) ? 'manca la connessione' : e.message), 'error'));
}
function deletePhoto() {
  const p = openPhotoItem;
  if (!p || !confirm('Eliminare questa foto?')) return;
  api('DELETE', `/api/data?col=photos&id=${p.id}`)
    .then(() => {
      cardPhotos = cardPhotos.filter((x) => x !== p);
      openPhotoItem = null;
      closeModal('photo-modal');
      renderPhotos();
      toast('Foto eliminata');
    })
    .catch((e) => toast(isNetwork(e) ? 'Serve la connessione per eliminare le foto' : e.message, 'error'));
}

// ---------- Abbonamenti ----------
// A pass is a number of sessions of one service, paid once. Each stamp is also a visit at price 0 in the agenda.
const PASS_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1: they get misread when typed by hand
const passUsed = (p) => (p.used || []).length;
const passFull = (p) => passUsed(p) >= Number(p.total);
function passCode() {
  const a = crypto.getRandomValues(new Uint8Array(6));
  return [...a].map((n) => PASS_CHARS[n % PASS_CHARS.length]).join('');
}

function renderPasses() {
  const id = cardId();
  const list = (db.passes || []).filter((p) => p.clientId === id).sort((a, b) => String(b.created).localeCompare(String(a.created)));
  $('cm-pass-info').textContent = list.length ? `${list.length} in scheda` : 'nessuno';
  $('cm-passes').innerHTML = list.map((p) => {
    const done = passFull(p), closed = p.status === 'closed';
    const badge = done ? `<span class="badge badge-ok">${closed ? 'Chiuso' : 'Finito'}</span>`
      : `<span class="badge badge-accent">${passUsed(p)} di ${p.total}</span>`;
    return `
    <div class="row pass${closed ? ' pass-closed' : ''}">
      <div class="row-main">
        <div class="row-title"><strong>${esc(p.name)}</strong>${badge}</div>
        <p class="muted small">${esc(p.service)} · codice <strong>${esc(p.code)}</strong> · ${euro(p.price)} · dal ${esc(fmtDate(p.created))}</p>
      </div>
      <div class="row-actions">
        <button class="btn btn-outline btn-sm" data-click="openPass" data-id="${p.id}"><i class="ph ph-identification-card" aria-hidden="true"></i>QR</button>
        ${closed ? '' : `<button class="btn btn-ghost btn-sm" data-click="openStamp" data-id="${p.id}"><i class="ph ph-check" aria-hidden="true"></i>Timbra</button>`}
        ${done && !closed ? `<button class="btn btn-ghost btn-sm" data-click="closePass" data-id="${p.id}"><i class="ph ph-x" aria-hidden="true"></i>Chiudi</button>` : ''}
      </div>
    </div>`;
  }).join('') || '<p class="muted small">Nessun abbonamento. Creane uno qui sotto quando una cliente paga una carta di più sedute.</p>';
  // The service list comes from the price list; writing it by hand is for what is not in the listino.
  const sel = $('ps-service'), keep = sel.value;
  sel.innerHTML = '<option value="">Scrivi a mano…</option>' + (db.services || [])
    .map((s) => `<option value="${esc(s.name)}">${esc(s.name)} · ${euro(s.price)}</option>`).join('');
  sel.value = keep;
}

function createPass() {
  const c = db.clients.find((x) => x.id === cardId());
  if (!c) return toast('Riapri la scheda cliente', 'error');
  const total = Number($('ps-total').value), price = Number($('ps-price').value || 0);
  const service = ($('ps-custom').value.trim() || $('ps-service').value || '').trim();
  if (!service) return toast('Scegli il servizio dal listino o scrivilo a mano', 'error');
  if (!Number.isInteger(total) || total < 1 || total > 50) return toast('Le sedute vanno da 1 a 50', 'error');
  if (!(price >= 0)) return toast('Controlla il prezzo pagato', 'error');
  const name = $('ps-name').value.trim() || `${total} ${service}`;
  let code = passCode();
  while ((db.passes || []).some((p) => p.code === code)) code = passCode();
  const p = { id: newId(), clientId: c.id, name, service, total, price, code, used: [], status: 'active', created: todayStr() };
  db.passes.push(p);
  persist('passes', p).then((r) => r && toast('Abbonamento creato'));
  $('ps-name').value = ''; $('ps-custom').value = ''; $('ps-service').value = '';
  renderPasses();
  openPass(p.id);
}

let currentPass = null, currentBlob = null;
function openPass(id) {
  const p = (db.passes || []).find((x) => x.id === id);
  if (!p) return;
  currentPass = p;
  currentBlob = null;
  passImage(p).then((b) => { if (currentPass?.id === p.id) currentBlob = b; }).catch(() => {});
  const c = db.clients.find((x) => x.id === p.clientId) || {};
  const logo = db.config.logo ? `<img class="qr-logo" src="${esc(db.config.logo)}" alt="">` : '';
  $('pass-title').textContent = p.name;
  $('pass-body').innerHTML = `
    <div class="pass-card">
      <div class="pass-qr">${qrSvg(passLink(p.code))}${logo}</div>
      <div class="pass-details">
        <p class="muted small">${esc(c.name || '')}</p>
        <p><strong>${esc(p.service)}</strong></p>
        <p class="muted small">${passUsed(p)} di ${p.total} sedute fatte${p.status === 'closed' ? ' · chiuso' : ''}</p>
        <p class="pass-code num">${esc(p.code)}</p>
        <p class="muted small">La cliente inquadra il QR con la fotocamera e timbra da sola col PIN del salone: ogni seduta finisce in agenda come visita a prezzo zero. Il codice scritto sotto serve quando il telefono non legge.</p>
      </div>
    </div>`;
  openModal('pass-modal');
}

// QR: dentro c'è il link alla pagina di timbratura, così la fotocamera del telefono lo apre con un tocco.
// Il codice scritto sotto è lo stesso link in chiaro, per quando la fotocamera non legge.
// Livello H: corregge fino al 30%, quindi il logo al centro non rompe il codice.
const passLink = (code) => `${location.origin}/timbra/${code}`;
function makeQr(text) { const q = qrcode(0, 'H'); q.addData(text); q.make(); return q; }
const qrSvg = (text) => makeQr(text).createSvgTag(4, 2);
const fitText = (ctx, text, max) => { let t = String(text || ''); while (t.length > 1 && ctx.measureText(t).width > max) t = t.slice(0, -1); return t; };

// JPEG card for WhatsApp: the salon sends the image, nothing to print.
async function passImage(p) {
  // The card is white for WhatsApp and for printing, so it keeps the light palette even when the app is on dark.
  const ink = '#18181b', muted = '#5f5f67', accent = '#b02a5b', soft = '#fbe9f0';
  const c = db.clients.find((x) => x.id === p.clientId) || {};
  const cv = Object.assign(document.createElement('canvas'), { width: 760, height: 1080 }), ctx = cv.getContext('2d');
  const font = (weight, size) => `${weight} ${size}px Geist, system-ui, sans-serif`;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 760, 1080);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, 760, 12);
  ctx.fillStyle = soft; ctx.fillRect(0, 12, 760, 128);
  ctx.fillStyle = accent; ctx.font = font(600, 25);
  ctx.fillText(fitText(ctx, (db.config.salonName || 'Salone').toUpperCase(), 664), 48, 74);
  ctx.fillStyle = muted; ctx.font = font(400, 19);
  ctx.fillText('Abbonamento', 48, 108);
  ctx.fillStyle = ink; ctx.font = font(600, 38);
  ctx.fillText(fitText(ctx, c.name || 'Cliente', 664), 48, 214);
  ctx.fillStyle = muted; ctx.font = font(400, 25);
  ctx.fillText(fitText(ctx, p.service, 664), 48, 254);
  // No session count on the image: the card is printed or forwarded once, so a number baked into it would be wrong by the next visit.
  // The count stays where it updates itself: the pass card on screen and the client's stamp page.
  // onload instead of img.decode(): on Chrome the decode promise of a detached data: GIF never settles.
  const img = new Image();
  await new Promise((r) => { img.onload = r; img.onerror = r; img.src = makeQr(passLink(p.code)).createDataURL(16, 2); });
  const qs = 440, qx = (760 - qs) / 2;
  ctx.strokeStyle = '#e4e4e7'; ctx.lineWidth = 2; ctx.strokeRect(qx - 16, 320, qs + 32, qs + 32);
  ctx.drawImage(img, qx, 336, qs, qs);
  if (db.config.logo) {
    const lg = new Image();
    await new Promise((r) => { lg.onload = r; lg.onerror = r; lg.src = db.config.logo; });
    // The logo goes in whole, so it gets a clean area of its own: the modules behind it are wiped and the drawing
    // sits on white, the way a logo sits on a card. A disc would clip the ring of text around the emblem.
    const ls = Math.round(qs * 0.34), lx = 380 - ls / 2, ly = 336 + qs / 2 - ls / 2, pad = Math.round(ls * 0.04);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx - pad, ly - pad, ls + pad * 2, ls + pad * 2, Math.round(ls * 0.12));
    else ctx.rect(lx - pad, ly - pad, ls + pad * 2, ls + pad * 2);
    ctx.fill();
    ctx.drawImage(lg, lx, ly, ls, ls);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = ink; ctx.font = '600 44px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(p.code.split('').join(' '), 380, 898);
  ctx.fillStyle = muted; ctx.font = font(400, 20);
  ctx.fillText('Inquadra il QR con la fotocamera del telefono', 380, 946);
  ctx.fillText('e inserisci il PIN del salone', 380, 976);
  ctx.textAlign = 'left';
  return new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92));
}

const passFileName = (p) => `abbonamento-${p.code}.jpg`;
// A data: URL instead of blob:, which the page's Content-Security-Policy blocks.
function downloadImage(blob, name) {
  const fr = new FileReader();
  fr.onload = () => {
    const a = Object.assign(document.createElement('a'), { href: fr.result, download: name });
    document.body.append(a); a.click(); a.remove();
  };
  fr.readAsDataURL(blob);
}
// «Invia su WhatsApp» opens the phone's share sheet with the JPEG inside, so it can go straight to the client.
async function sendPass(kind) {
  const p = currentPass;
  if (!p) return;
  let blob = currentBlob;
  if (!blob) { toast('Preparo l\'immagine…'); blob = await passImage(p); currentBlob = blob; }
  if (kind === 'share') {
    const file = new File([blob], passFileName(p), { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: p.name }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    downloadImage(blob, file.name);
    return toast('Immagine salvata: allega il file su WhatsApp');
  }
  downloadImage(blob, passFileName(p));
  toast('Immagine salvata');
}

// ---------- Timbrature ----------
let stampPassId = null;
function stampSay(msg, bad) {
  $('stamp-result').textContent = msg;
  $('stamp-result').className = 'small ' + (bad ? 'error-text' : 'muted');
}
// With every session done there is nothing left to type: the only useful action is closing the pass.
function stampDone(on) {
  $('stamp-code').parentElement.hidden = on;
  $('stamp-go').hidden = on;
  $('stamp-close').hidden = !on;
  $('stamp-close').className = 'btn ' + (on ? 'btn-primary' : 'btn-outline');
}
function openStamp(id) {
  const p = (db.passes || []).find((x) => x.id === id);
  if (!p) return toast('Abbonamento non trovato', 'error');
  stampPassId = p.id;
  const c = db.clients.find((x) => x.id === p.clientId);
  $('stamp-code').value = '';
  $('stamp-title').textContent = 'Timbra: ' + p.name;
  $('stamp-info').textContent = `${c ? c.name + ' · ' : ''}${passUsed(p)} di ${p.total} sedute fatte.`;
  stampDone(passFull(p) || p.status === 'closed');
  stampSay('');
  openModal('stamp-modal');
}
function stampByCode() {
  const code = $('stamp-code').value.trim().toUpperCase();
  // Opened from a client card the pass is already known: an empty field stamps that one, a typed code picks another.
  const p = (db.passes || []).find(code ? (x) => x.code === code : (x) => x.id === stampPassId);
  if (!p) return stampSay(code ? 'Codice non trovato: controlla le lettere sotto il QR.' : 'Abbonamento non trovato.', true);
  stampPassId = p.id;
  stampPass(p);
}
function stampPass(p) {
  const c = db.clients.find((x) => x.id === p.clientId);
  if (!c) return stampSay('La scheda della cliente non c\'è più.', true);
  if (p.status === 'closed') { stampDone(true); return stampSay('Questo abbonamento è chiuso.', false); }
  const used = passUsed(p);
  if (used >= Number(p.total)) { stampDone(true); return stampSay('Abbonamento finito: sono state fatte tutte le sedute. Puoi chiuderlo qui.', false); }
  // A stamp is a real visit: same agenda and history, price 0 because it was paid with the pass.
  const time = nowHHMM();
  const svc = (db.services || []).find((s) => String(s.name).toLowerCase() === String(p.service).toLowerCase());
  const duration = Number(svc?.duration) || 30;
  const visit = {
    id: newId(), clientId: c.id, clientName: c.name, phone: c.phone || '',
    date: todayStr(), time, end: addMin(time, duration), duration, services: [p.service], price: 0,
    notes: `Abbonamento ${p.name} (${used + 1}/${p.total})`, source: 'abbonamento', createdAt: new Date().toISOString(),
  };
  p.used = [...(p.used || []), { date: visit.date, time, apptId: visit.id }];
  db.appointments.push(visit);
  persist('appointments', visit);
  persist('passes', p).then((r) => r && toast(`Timbrata ${used + 1} di ${p.total}`));
  const left = Number(p.total) - (used + 1);
  stampDone(left === 0);
  const done = `Timbrata ${used + 1} di ${p.total}: abbonamento finito! Puoi chiuderlo qui.`;
  const rest = `Timbrata ${used + 1} di ${p.total}. ${left === 1 ? 'Resta 1 seduta.' : `Restano ${left} sedute.`}`;
  stampSay(left ? rest : done, false);
  $('stamp-code').value = '';
  $('stamp-info').textContent = `${c.name} · ${used + 1} di ${p.total} sedute fatte.`;
  renderPasses();
  renderAgenda();
  renderClients();
}
function closePass(id) {
  const p = (db.passes || []).find((x) => x.id === id);
  if (!p) return;
  if (!confirm(`Chiudere l'abbonamento "${p.name}"? Resta nella scheda come chiuso.`)) return;
  p.status = 'closed';
  p.closedAt = todayStr();
  persist('passes', p).then((r) => r && toast('Abbonamento chiuso'));
  renderPasses();
  if (currentPass?.id === p.id) closeModal('pass-modal');
}
// Removing a pass for good: a wrong one, or two created by mistake. The visits it already stamped stay in the agenda.
function deletePass() {
  const p = currentPass;
  if (!p) return;
  if (!confirm(`Eliminare l'abbonamento "${p.name}"? Il QR smette di funzionare. Le visite già timbrate restano in agenda.`)) return;
  db.passes = (db.passes || []).filter((x) => x.id !== p.id);
  drop('passes', p.id);
  currentPass = null; currentBlob = null;
  closeModal('pass-modal');
  renderPasses();
  toast('Abbonamento eliminato');
}
// ---------- Actions (data-click & co. in index.html and in the templates above, see common.js) ----------
Object.assign(actions.click, {
  addClient, toggleNoPhone, exportClientsCsv, deleteSelectedClients, saveClientCard, closePhoto, deletePhoto,
  pickCsv: () => $('cli-csv').click(),
  clearClientSel: () => selectAllClients(false),
  openClientCard: (el) => openClientCard(Number(el.dataset.id)),
  deleteCardClient: () => deleteClient(cardId()),
  contactClient: (el) => openContact(Number(el.dataset.id)),
  contactClientBirthday: (el) => openContact(Number(el.dataset.id), null, false, 'birthday'),
  contactCardClient: () => openContact(cardId()),
  contactRecall: (el) => openContact(Number(el.dataset.id), null, true),
  markRecalled: (el) => markRecalled(Number(el.dataset.id)),
  openPhoto: (el) => openPhoto(Number(el.dataset.id)),
});
Object.assign(actions.change, {
  importClientsCsv, addPhotos, savePhotoNote,
  selectAllClients: (el) => selectAllClients(el.checked),
  toggleClientSel: (el) => toggleClientSel(Number(el.dataset.id), el),
});
Object.assign(actions.click, {
  createPass,
  openPass: (el) => openPass(Number(el.dataset.id)),
  openStamp: (el) => openStamp(Number(el.dataset.id)),
  stampByCode, closeStampPass: () => closePass(stampPassId),
  closePass: (el) => closePass(Number(el.dataset.id)),
  deletePass,
  sharePassImage: () => sendPass('share'),
  downloadPassImage: () => sendPass('download'),
});
actions.change.passPick = () => { $('ps-custom').value = ''; };
actions.input.stampCodeInput = (el) => { el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
actions.input.renderClients = renderClients;
