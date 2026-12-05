#!/usr/bin/env node
// Hook SessionStart del plugin contesto-progetto.
// Carica il contesto del progetto su cui lavora la sessione:
//   - indice:   <dir>/progetti.json (progetto -> cartelle, repo GitHub, repo da leggere dal vivo)
//   - stato:    <dir>/<file>.md, scritto e aggiornato dalle sessioni
//   - dati vivi letti ora: PR aperte, ultime CI, ultima release (gh), branch e file modificati (git)
// <dir> = variabile CONTESTO_PROGETTO_DIR, altrimenti ~/.claude/contesti.
// Non blocca mai l'avvio: in caso di errore non aggiunge niente.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const DIR = process.env.CONTESTO_PROGETTO_DIR || path.join(os.homedir(), '.claude', 'contesti');
const MAX = 9500; // il contesto aggiunto da un hook viene troncato oltre ~10.000 caratteri

const REGOLE = [
  'Regole per questo file (plugin contesto-progetto):',
  '1. È il punto di partenza: allinéati a quello che dice; se è sbagliato o superato, correggilo.',
  '2. A fine lavorazione (dopo merge e rilascio, o quando ti fermi a metà) aggiornalo: data e argomento nella riga «Aggiornato», poi solo le voci che il tuo lavoro cambia in «Stato attuale», «In corso», «Problemi aperti», «Prossimi passi». Togli le voci chiuse.',
  '3. Modifiche mirate con Edit, mai riscrivere il file intero: altre sessioni possono aggiornarlo insieme a te. Rileggilo subito prima.',
  '4. Breve (circa 4.000 caratteri al massimo), niente PR aperte né esiti CI (li calcola questo hook), niente segreti.',
  '5. Progetto o cartella nuova: skill «contesto-progetto» (voce in progetti.json e file con le sezioni standard).',
].join('\n');

const norm = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 7000, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout) =>
      resolve(err ? null : String(stdout).trim())
    );
  });
}

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve({});
    let d = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (d += c));
    process.stdin.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); }
    });
    setTimeout(() => resolve({}), 1500);
  });
}

function repoFromUrl(u) {
  const m = String(u || '').match(/github\.com[:/]([^/]+\/[^/\s]+?)(?:\.git)?\/?$/i);
  return m ? m[1].toLowerCase() : null;
}

// Il remote git vince sul prefisso di cartella; fra i prefissi vince il più lungo.
function scegliProgetto(progetti, cwd, remote) {
  if (remote) {
    const p = progetti.find((x) => (x.repo || []).some((r) => r.toLowerCase() === remote));
    if (p) return p;
  }
  const c = norm(cwd);
  let best = null, len = -1;
  for (const p of progetti) {
    for (const cart of p.cartelle || []) {
      const n = norm(cart);
      if ((c === n || c.startsWith(n + path.sep)) && n.length > len) { best = p; len = n.length; }
    }
  }
  return best;
}

const giorno = (s) => (s ? String(s).slice(0, 10) : '');

async function vivoRepo(v) {
  const ramo = v.ramo || 'main';
  const [prs, runs, rel] = await Promise.all([
    run('gh', ['pr', 'list', '-R', v.repo, '--state', 'open', '-L', '15', '--json', 'number,title,isDraft,updatedAt']),
    run('gh', ['run', 'list', '-R', v.repo, '-b', ramo, '-L', '4', '--json', 'workflowName,conclusion,status,createdAt']),
    run('gh', ['release', 'list', '-R', v.repo, '-L', '1', '--json', 'tagName,name,publishedAt']),
  ]);
  const out = [`**${v.nome || v.repo}** (${v.repo}, ramo ${ramo})`];
  try {
    const r = JSON.parse(rel || 'null');
    if (!r) throw 0;
    out.push(r[0] ? `- ultima release: ${r[0].name || r[0].tagName} (${giorno(r[0].publishedAt)})` : '- nessuna release');
  } catch { out.push('- release: non lette'); }
  try {
    const a = JSON.parse(runs || 'null');
    if (!a) throw 0;
    out.push(`- ultime CI su ${ramo}: ` + (a.length ? a.map((x) => `${x.workflowName} ${x.conclusion || x.status} (${giorno(x.createdAt)})`).join('; ') : 'nessuna'));
  } catch { out.push('- CI: non lette'); }
  try {
    const a = JSON.parse(prs || 'null');
    if (!a) throw 0;
    out.push(a.length ? '- PR aperte: ' + a.map((x) => `#${x.number} ${x.title}${x.isDraft ? ' [bozza]' : ''} (agg. ${giorno(x.updatedAt)})`).join(' · ') : '- PR aperte: nessuna');
  } catch { out.push('- PR: non lette'); }
  return out.join('\n');
}

async function vivoLocale(dir) {
  if (!fs.existsSync(dir)) return `- ${dir}: cartella assente`;
  const [ramo, stato, ultimo] = await Promise.all([
    run('git', ['-C', dir, 'branch', '--show-current']),
    run('git', ['-C', dir, 'status', '--porcelain']),
    run('git', ['-C', dir, 'log', '-1', '--format=%h %s (%cs)']),
  ]);
  if (ramo === null && stato === null) return `- ${dir}: non è un repo git`;
  const n = stato ? stato.split('\n').filter(Boolean).length : 0;
  return `- ${dir}: branch ${ramo || '(staccato)'}, ${n ? n + ' file modificati non committati' : 'pulito'}; ultimo commit ${ultimo || '?'}`;
}

function componi({ p, file, stato, vivi, locali, altri, cwd, adesso }) {
  let testo = [
    `# Contesto di progetto: ${p.nome}`,
    `Caricato all'avvio per la cartella ${cwd}. File di stato condiviso da tutte le sessioni del progetto: ${file}.`,
    '',
    stato,
    '',
    REGOLE,
    '',
    `## Dati vivi (letti ora, ${adesso} UTC, da non copiare nel file)`,
    ...vivi,
    ...(locali.length ? ['**Cartelle principali**', ...locali] : []),
    '',
    altri ? `Altri progetti con contesto in ${DIR}: ${altri}.` : '',
  ].join('\n');
  if (testo.length > MAX) testo = testo.slice(0, MAX - 120) + `\n…(troncato: leggi ${file} per intero)`;
  return testo;
}

async function main() {
  const input = await readStdin();
  const cwd = input.cwd || process.cwd();
  let indice;
  try { indice = JSON.parse(fs.readFileSync(path.join(DIR, 'progetti.json'), 'utf8')); } catch { return; }
  const progetti = indice.progetti || [];
  const remote = repoFromUrl(await run('git', ['-C', cwd, 'remote', 'get-url', 'origin']));
  const p = scegliProgetto(progetti, cwd, remote);
  if (!p) return; // cartella non collegata a nessun progetto

  const file = path.join(DIR, p.file);
  let stato;
  try { stato = fs.readFileSync(file, 'utf8').trim(); } catch { stato = '(file di stato non ancora scritto: crealo con la skill contesto-progetto)'; }

  const [vivi, locali] = await Promise.all([
    Promise.all((p.vivi || []).map(vivoRepo)),
    Promise.all((p.locali || []).map(vivoLocale)),
  ]);
  const altri = progetti.filter((x) => x !== p).map((x) => `${x.id} (${x.file})`).join(', ');
  const adesso = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const testo = componi({ p, file, stato, vivi, locali, altri, cwd, adesso });
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: testo } }));
}

if (require.main === module) main().catch(() => {});
module.exports = { scegliProgetto, repoFromUrl, componi, MAX };
