---
name: contesto-progetto
description: Stato condiviso dei progetti fra le sessioni. Usala quando devi aggiornare il file di stato del progetto a fine lavorazione, quando il contesto caricato all'avvio è sbagliato o superato, quando una cartella o un progetto non ha ancora un contesto («aggiungi questo progetto al contesto», «allinea le sessioni», «aggiorna lo stato del progetto», «perché questa sessione non sa niente del progetto?»), o quando vuoi leggere lo stato di un altro progetto.
---

# Contesto di progetto

Il plugin carica all'avvio di ogni sessione (e dopo resume, `/clear` e compattazione) lo stato del progetto della cartella di lavoro, più i dati letti dal vivo: PR aperte, ultime CI e ultima release da GitHub, branch e file modificati delle cartelle principali.

A fine turno, se la sessione ha fatto commit nuovi nel progetto e il file di stato non è stato toccato, un hook lo ricorda una sola volta. Se arriva il promemoria: aggiorna come sotto se la lavorazione è finita o ti fermi a metà; se il lavoro non cambia lo stato o è ancora in corso, non toccare il file e chiudi con una riga.

## Dove stanno i dati

Cartella: `CONTESTO_PROGETTO_DIR` se impostata, altrimenti `~/.claude/contesti/`.

- `progetti.json`: l'indice. Per ogni progetto:
  - `id`, `nome`, `file` (il file di stato in questa cartella);
  - `cartelle`: cartelle di lavoro (vince il prefisso più lungo);
  - `repo`: repo GitHub `owner/nome` (il remote `origin` della cartella di lavoro vince sulle cartelle: così le worktree sparse si riconoscono da sole);
  - `vivi`: repo di cui leggere PR, CI e release, ciascuno con `repo`, `ramo` (il ramo principale vero), `nome`;
  - `locali`: cartelle git principali di cui mostrare branch e file non committati.
- `<id>.md`: lo stato del progetto, uno per progetto.

## Aggiornare lo stato a fine lavorazione

1. Rileggi il file subito prima: un'altra sessione può averlo cambiato.
2. Riga `Aggiornato: AAAA-MM-GG — <argomento>`.
3. Con Edit mirati tocca solo le voci che il tuo lavoro cambia: «Stato attuale» (versione e data dell'ultimo rilascio), «In corso», «Problemi aperti», «Prossimi passi». Togli le voci chiuse invece di accumularle.
4. Mai riscrivere il file intero, mai copiarci PR aperte, esiti CI o segreti. Circa 4.000 caratteri al massimo: oltre i 6.000 l'hook di avvio carica solo l'inizio del file e chiede di accorciarlo. La cronaca delle versioni sta nelle release, i fatti stabili nelle skill o nei documenti del repo.
5. Fatti verificati (git, GitHub, codice), non ricordi.

## Aggiungere un progetto o una cartella

1. Controlla in `progetti.json` se il progetto c'è già: se sì, aggiungi solo la cartella o il repo mancante.
2. Altrimenti aggiungi la voce (ramo principale vero da `gh repo view <repo> --json defaultBranchRef`) e crea `<id>.md` con queste sezioni:

```
# <Nome del progetto>
Aggiornato: AAAA-MM-GG — prima stesura

## Cos'è
## Dove sta e come si rilascia
## Regole del progetto
## Stato attuale
## In corso
## Problemi aperti
## Prossimi passi
```

3. Riempilo da fonti vere: CLAUDE.md e README del progetto, memoria, `git log`, release e PR su GitHub. Dove non sai: «Niente di noto».
4. Prova il risultato: `echo '{"cwd":"<cartella>"}' | node "<plugin>/hooks/contesto-progetto.js"` deve stampare il contesto del progetto giusto.

## Leggere un altro progetto

In fondo al contesto c'è l'elenco degli altri progetti: leggi direttamente il loro `<id>.md`.
