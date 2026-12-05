#!/usr/bin/env node
// Hook Stop del plugin contesto-progetto: promemoria di fine lavorazione.
// Se dall'inizio della sessione una cartella del progetto ha commit nuovi (lavoro committato,
// merge) e il file di stato non è stato toccato, chiede una volta sola di aggiornarlo.
// Altrimenti esce senza dire niente. Non blocca mai: in caso di errore tace.
'use strict';
const fs = require('fs');
const { run, readStdin, fileSessione } = require('./contesto-progetto.js');

async function main() {
  const input = await readStdin();
  if (!input.session_id || input.stop_hook_active) return;
  const f = fileSessione(input.session_id);
  let s;
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return; } // sessione senza progetto
  if (s.avvisata) return;

  let toccato = false;
  try { toccato = fs.statSync(s.file).mtimeMs > s.inizio; } catch {}
  if (toccato) return;

  const cambiate = [];
  await Promise.all(Object.entries(s.teste || {}).map(async ([dir, prima]) => {
    if (!prima) return;
    const ora = await run('git', ['-C', dir, 'rev-parse', 'HEAD']);
    if (ora && ora !== prima) cambiate.push(dir);
  }));
  if (!cambiate.length) return;

  s.avvisata = true;
  try { fs.writeFileSync(f, JSON.stringify(s)); } catch { return; } // senza nota si ripeterebbe: meglio tacere
  const reason = [
    `Promemoria del plugin contesto-progetto: in questa sessione ci sono commit nuovi in ${cambiate.join(', ')}, ma il file di stato ${s.file} non è stato aggiornato.`,
    'Se la lavorazione è finita o ti fermi a metà, aggiornalo adesso seguendo le regole del file (rileggilo, riga «Aggiornato», poi con Edit mirati solo le voci che il lavoro ha cambiato).',
    'Se il lavoro non cambia lo stato del progetto, o è ancora in corso, non toccare il file e chiudi con una riga. Questo promemoria compare una sola volta per sessione.',
  ].join(' ');
  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
}

if (require.main === module) main().catch(() => {});
