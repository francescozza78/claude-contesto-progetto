'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scegliProgetto, repoFromUrl, componi, MAX, LIMITE_STATO } = require('../hooks/contesto-progetto.js');

const progetti = [
  { id: 'ws', nome: 'WS', file: 'ws.md', cartelle: ['C:\\work\\ws'], repo: ['acme/app'] },
  { id: 'sotto', nome: 'Sotto', file: 'sotto.md', cartelle: ['C:\\work\\ws\\giochi'], repo: [] },
  { id: 'altro', nome: 'Altro', file: 'altro.md', cartelle: ['C:\\work\\altro'], repo: ['acme/altro'] },
];

test('riconosce il repo dai vari formati di remote', () => {
  assert.strictEqual(repoFromUrl('https://github.com/Acme/App.git'), 'acme/app');
  assert.strictEqual(repoFromUrl('git@github.com:acme/app.git'), 'acme/app');
  assert.strictEqual(repoFromUrl('https://github.com/acme/app'), 'acme/app');
  assert.strictEqual(repoFromUrl('https://gitlab.com/acme/app.git'), null);
  assert.strictEqual(repoFromUrl(null), null);
});

test('il prefisso più lungo vince', () => {
  if (process.platform !== 'win32') return; // percorsi Windows
  assert.strictEqual(scegliProgetto(progetti, 'C:\\work\\ws\\giochi\\x', null).id, 'sotto');
  assert.strictEqual(scegliProgetto(progetti, 'c:/work/ws/wt-1', null).id, 'ws');
  assert.strictEqual(scegliProgetto(progetti, 'C:\\work\\wsx', null), null);
});

test('il remote vince sulla cartella', () => {
  if (process.platform !== 'win32') return;
  assert.strictEqual(scegliProgetto(progetti, 'C:\\work\\ws\\giochi', 'acme/altro').id, 'altro');
  assert.strictEqual(scegliProgetto(progetti, 'D:\\ovunque', 'acme/app').id, 'ws');
  assert.strictEqual(scegliProgetto(progetti, 'D:\\ovunque', 'acme/ignoto'), null);
});

test('il testo resta sotto il limite e porta le regole', () => {
  const t = componi({ p: progetti[0], file: 'x.md', stato: 'a'.repeat(20000), vivi: [], locali: [], altri: '', cwd: 'C:\\', adesso: 'ora' });
  assert.ok(t.length <= MAX);
  assert.match(t, /troncato/);
  const corto = componi({ p: progetti[0], file: 'x.md', stato: 'stato breve', vivi: ['**R**'], locali: [], altri: 'altro (altro.md)', cwd: 'C:\\', adesso: 'ora' });
  assert.match(corto, /Regole per questo file/);
  assert.match(corto, /stato breve/);
});

test('stato troppo lungo: avviso in testa, taglio nello stato, regole e dati vivi salvi', () => {
  const base = { p: progetti[0], file: 'x.md', vivi: ['**Repo vivo**'], locali: ['- cartella: pulito'], altri: '', cwd: 'C:\\', adesso: 'ora' };
  const lungo = componi({ ...base, stato: 'INIZIO ' + 'a'.repeat(LIMITE_STATO) + ' CODA' });
  assert.ok(lungo.length <= MAX);
  assert.match(lungo, /ATTENZIONE: il file di stato è lungo \d+ caratteri/);
  assert.ok(lungo.indexOf('ATTENZIONE') < lungo.indexOf('INIZIO'));
  assert.doesNotMatch(lungo, /CODA/);
  assert.match(lungo, /Regole per questo file/);
  assert.match(lungo, /Repo vivo/);
  assert.match(lungo, /cartella: pulito/);
  const giusto = componi({ ...base, stato: 'b'.repeat(LIMITE_STATO) });
  assert.doesNotMatch(giusto, /ATTENZIONE/);
  assert.doesNotMatch(giusto, /troncato/);
});

test('hook completo: cartella collegata e non collegata', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contesti-'));
  const lavoro = fs.mkdtempSync(path.join(os.tmpdir(), 'lavoro-'));
  fs.writeFileSync(path.join(dir, 'progetti.json'), JSON.stringify({ progetti: [{ id: 'p', nome: 'Prova', file: 'p.md', cartelle: [lavoro] }] }));
  fs.writeFileSync(path.join(dir, 'p.md'), '# Prova\nstato di prova');
  const hook = path.join(__dirname, '..', 'hooks', 'contesto-progetto.js');
  const env = { ...process.env, CONTESTO_PROGETTO_DIR: dir };
  const out = execFileSync(process.execPath, [hook], { input: JSON.stringify({ cwd: lavoro }), env }).toString();
  const ctx = JSON.parse(out).hookSpecificOutput;
  assert.strictEqual(ctx.hookEventName, 'SessionStart');
  assert.match(ctx.additionalContext, /stato di prova/);
  const vuoto = execFileSync(process.execPath, [hook], { input: JSON.stringify({ cwd: os.tmpdir() }), env }).toString();
  assert.strictEqual(vuoto, '');
});

test('promemoria di fine sessione: solo con commit nuovi, stato non toccato, una volta', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contesti-'));
  const sessioni = fs.mkdtempSync(path.join(os.tmpdir(), 'sessioni-'));
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'primo');
  fs.writeFileSync(path.join(dir, 'progetti.json'), JSON.stringify({ progetti: [{ id: 'p', nome: 'Prova', file: 'p.md', cartelle: [repo], locali: [repo] }] }));
  const stato = path.join(dir, 'p.md');
  fs.writeFileSync(stato, '# Prova');
  const antico = new Date(Date.now() - 60000);
  fs.utimesSync(stato, antico, antico);
  const env = { ...process.env, CONTESTO_PROGETTO_DIR: dir, CONTESTO_PROGETTO_SESSIONI: sessioni };
  const avvio = path.join(__dirname, '..', 'hooks', 'contesto-progetto.js');
  const stop = path.join(__dirname, '..', 'hooks', 'promemoria.js');
  const lancia = (h, input) => execFileSync(process.execPath, [h], { input: JSON.stringify(input), env }).toString();

  // sessione A: niente commit -> silenzio; commit -> promemoria; poi più niente
  lancia(avvio, { cwd: repo, session_id: 'A' });
  assert.strictEqual(lancia(stop, { session_id: 'A' }), '');
  git('commit', '-q', '--allow-empty', '-m', 'lavoro');
  const r = JSON.parse(lancia(stop, { session_id: 'A' }));
  assert.strictEqual(r.decision, 'block');
  assert.match(r.reason, /p\.md/);
  assert.strictEqual(lancia(stop, { session_id: 'A' }), '');
  // il resume non azzera l'inizio: niente secondo promemoria
  lancia(avvio, { cwd: repo, session_id: 'A' });
  assert.strictEqual(lancia(stop, { session_id: 'A' }), '');

  // sessione B: commit ma stato aggiornato -> silenzio
  lancia(avvio, { cwd: repo, session_id: 'B' });
  git('commit', '-q', '--allow-empty', '-m', 'altro lavoro');
  fs.writeFileSync(stato, '# Prova\naggiornato');
  assert.strictEqual(lancia(stop, { session_id: 'B' }), '');

  // stop_hook_active e sessioni sconosciute -> silenzio
  assert.strictEqual(lancia(stop, { session_id: 'C', stop_hook_active: true }), '');
  assert.strictEqual(lancia(stop, { session_id: 'ignota' }), '');
});
