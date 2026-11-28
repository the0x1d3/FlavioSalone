import { handle, fail, db, requireAdmin, limit, hit, clientIp, romeNow, salonOpen, addMin, sessionEpoch, stampCookie, stampTrusted, hashPassword, checkUserPassword } from './_lib.js';
import { getSecret, setSecret, loadConfig } from './_notify.js';

// La timbratura senza gestionale: la cliente inquadra il QR dell'abbonamento, apre /timbra/<codice>, mette il PIN del
// salone e la seduta viene registrata come visita a prezzo zero. Il PIN è uno per salone (lo sceglie il titolare) e sta
// nei segreti del server, mai nel carico dei dati dell'app: con 4 cifre un hash scaricabile si aprirebbe in pochi secondi.

const CODE = /^[A-Z0-9]{4,10}$/, PIN = /^\d{4}$/;

// Same rule as /prenota: ?salon=<slug>, or salon 1 for the single-salon install (links shared before multi-salon).
async function findSalon(sql, slug) {
  const [s] = slug ? await sql`SELECT id, status, trial_end::text AS trial_end FROM salons WHERE slug = ${String(slug)}`
    : await sql`SELECT id, status, trial_end::text AS trial_end FROM salons WHERE id = 1`;
  if (!s) fail(404, 'Salone non trovato');
  return s;
}
const passRow = async (sql, S, code) => (await sql`SELECT id, data FROM docs
  WHERE salon = ${S} AND col = 'passes' AND data->>'code' = ${code}`)[0];

export default handle(async (req, res) => {
  const sql = await db();
  res.setHeader('Cache-Control', 'no-store');

  // ---------- La pagina /timbra/<codice>: prima del PIN esce solo il nome del salone, il resto dopo ----------
  if (req.method === 'GET' && req.query.code) {
    const code = String(req.query.code).trim().toUpperCase();
    if (!CODE.test(code)) fail(400, 'Codice non valido');
    const s = await findSalon(sql, req.query.salon), S = Number(s.id);
    const config = await loadConfig(sql, S), secret = await getSecret(sql, S);
    const pass = await passRow(sql, S, code);
    if (!pass) fail(404, 'Codice non trovato: controlla le lettere sotto il QR');
    const p = pass.data, used = (p.used || []).length;
    return res.json({
      salon: config.salonName || 'Salone',
      pin: Boolean(secret.stampPin), open: salonOpen(s),
      closed: p.status === 'closed', finished: used >= Number(p.total),
      trusted: stampTrusted(req, S, await sessionEpoch(sql, S), secret.stampPinAt),
    });
  }

  // ---------- Il titolare, da Impostazioni: c'è un PIN?, mettilo, toglilo (mai l'hash, mai il PIN indietro) ----------
  if (req.method !== 'POST') {
    const S = (await requireAdmin(req, sql, { owner: true })).salon;
    if (req.method === 'GET') return res.json({ pin: Boolean((await getSecret(sql, S)).stampPin) });
    if (req.method === 'PUT') {
      const pin = String(req.body?.pin || '');
      if (!PIN.test(pin)) fail(400, 'Il PIN è di 4 cifre');
      // `stampPinAt` cambia a ogni PIN nuovo: i telefoni già riconosciuti devono rimetterlo.
      await setSecret(sql, S, { stampPin: await hashPassword(pin), stampPinAt: Date.now() });
      return res.json({ ok: true, pin: true });
    }
    if (req.method === 'DELETE') {
      await setSecret(sql, S, { stampPin: null });
      return res.json({ ok: true, pin: false });
    }
    fail(405, 'Metodo non consentito');
  }

  // ---------- Il timbro, dal telefono della cliente ----------
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!CODE.test(code)) fail(400, 'Codice non valido');
  const s = await findSalon(sql, req.query.salon), S = Number(s.id);
  if (!salonOpen(s)) fail(404, 'Questo salone non prende timbrature online');
  const secret = await getSecret(sql, S);
  if (!secret.stampPin) fail(409, 'Il PIN non è ancora attivato: la seduta la timbra il parrucchiere dal gestionale');

  const epoch = await sessionEpoch(sql, S);
  if (!stampTrusted(req, S, epoch, secret.stampPinAt)) {
    // Solo i PIN sbagliati contano nel limite: un salone con tante clienti non si blocca da solo.
    const key = 'stamp:' + clientIp(req);
    await limit(sql, key, 10, 15); // 10 PIN errati per indirizzo ogni 15 minuti
    const pin = String(req.body?.pin || '');
    if (!PIN.test(pin) || !(await checkUserPassword(pin, secret.stampPin))) {
      await hit(sql, key);
      fail(401, 'PIN errato');
    }
  }

  const pass = await passRow(sql, S, code);
  if (!pass) fail(404, 'Codice non trovato: controlla le lettere sotto il QR');
  const p = pass.data, used = (p.used || []).length, total = Number(p.total);
  if (p.status === 'closed') fail(409, 'Questo abbonamento è chiuso');
  if (used >= total) fail(409, 'Abbonamento finito: sono state fatte tutte le sedute');

  const [clientRow] = await sql`SELECT data FROM docs WHERE salon = ${S} AND col = 'clients' AND id = ${Number(p.clientId)}`;
  const services = (await sql`SELECT data FROM docs WHERE salon = ${S} AND col = 'services'`).map((r) => r.data);
  const config = await loadConfig(sql, S);
  const { date, time } = romeNow();
  const svc = services.find((x) => String(x.name).toLowerCase() === String(p.service).toLowerCase());
  const duration = Number(svc?.duration) || Number(config.slotMinutes) || 30;
  // Una timbrata è una visita vera: stessa agenda e stesso storico, prezzo 0 perché pagata con l'abbonamento.
  const visit = {
    id: Date.now() * 1000 + Math.floor(Math.random() * 1000), clientId: p.clientId, clientName: clientRow?.data.name || '', phone: clientRow?.data.phone || '',
    date, time, end: addMin(time, duration), duration, services: [p.service], price: 0,
    notes: `Abbonamento ${p.name} (${used + 1}/${total})`, source: 'abbonamento', createdAt: new Date().toISOString(),
  };

  // La seduta si aggiunge solo se nel frattempo nessuno ha timbrato (due telefoni insieme): poi la visita.
  const entry = { date, time, apptId: visit.id };
  const updated = await sql`UPDATE docs
    SET data = jsonb_set(data, '{used}', COALESCE(data->'used', '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb)
    WHERE salon = ${S} AND col = 'passes' AND id = ${Number(pass.id)}
      AND jsonb_array_length(COALESCE(data->'used', '[]'::jsonb)) = ${used}
    RETURNING id`;
  if (!updated.length) fail(409, 'Qualcuno ha appena timbrato: ricarica la pagina');
  await sql`INSERT INTO docs (salon, col, id, data) VALUES (${S}, 'appointments', ${visit.id}, ${JSON.stringify(visit)}::jsonb)
    ON CONFLICT (salon, col, id) DO NOTHING`;

  res.setHeader('Set-Cookie', stampCookie(S, epoch, secret.stampPinAt));
  const left = total - (used + 1);
  res.json({
    ok: true, salon: config.salonName || 'Salone', name: clientRow?.data.name || '', service: p.service,
    used: used + 1, total, left, finished: left === 0, date, time,
  });
});
