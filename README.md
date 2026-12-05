# contesto-progetto

Plugin per Claude Code. Ogni sessione parte allineata allo stato condiviso del suo progetto e lo aggiorna a fine lavoro.

> **In English.** A Claude Code plugin that keeps one short, hand-curated status file per project and loads it into every session at start (also after resume, `/clear` and compaction), together with live data: open PRs, latest CI runs and release (via `gh`), branch and uncommitted files (via `git`). A project can span several folders and repos; sessions running in parallel share the same file. A `Stop` hook reminds Claude once per session to update the file when the session made new commits but left it untouched. Prompts, skill and docs are in Italian; tested on Windows with Node 18+. MIT license.

## Cosa fa

- **All'avvio** (e dopo resume, `/clear` e compattazione) un hook riconosce il progetto dalla cartella di lavoro o dal remote git e aggiunge al contesto:
  - il file di stato del progetto (`<id>.md`), scritto dalle sessioni;
  - le regole per aggiornarlo;
  - i dati letti dal vivo: PR aperte, ultime CI sul ramo principale, ultima release (con `gh`), branch e file non committati delle cartelle principali (con `git`).
- **A fine turno** un secondo hook (`Stop`) controlla se, dall'inizio della sessione, la cartella di lavoro o una cartella principale del progetto ha commit nuovi mentre il file di stato non è stato toccato. Se è così chiede a Claude, una sola volta per sessione, di aggiornarlo (o di lasciarlo com'è se il lavoro non cambia lo stato). Il commit di partenza di ogni sessione è annotato in `CONTESTO_PROGETTO_SESSIONI`, altrimenti nella cartella temporanea `contesto-progetto-sessioni`; le note più vecchie di 7 giorni si cancellano da sole.
- **Skill `contesto-progetto`**: come aggiornare lo stato, aggiungere un progetto o una cartella, leggere un altro progetto.
- **Comando `/contesto-progetto:aggiorna`**: aggiorna subito il file di stato con il lavoro della sessione.

Le cartelle che non appartengono a nessun progetto non ricevono niente. Gli hook non bloccano mai l'avvio e, in caso di errore, tacciono.

## Dati

Cartella `CONTESTO_PROGETTO_DIR`, altrimenti `~/.claude/contesti/`:

- `progetti.json`: indice progetto → cartelle, repo, repo da leggere dal vivo, cartelle locali (formato nella skill);
- `<id>.md`: stato di ciascun progetto.

I dati stanno fuori dal plugin: aggiornare o reinstallare il plugin non li tocca.

## Requisiti

`node` e `git` nel PATH; `gh` autenticato per PR, CI e release (senza, quelle righe dicono «non lette»).

## Installazione

Da GitHub:

```
/plugin marketplace add francescozza78/claude-contesto-progetto
/plugin install contesto-progetto@contesto-progetto
```

Dalla cartella locale (sviluppo):

```
/plugin marketplace add C:\work\claude-contesto-progetto
/plugin install contesto-progetto@contesto-progetto
```

Su un computer nuovo vanno copiati anche i dati (`~/.claude/contesti/`) e le cartelle in `progetti.json` devono corrispondere a quelle di quel computer.

Dopo una modifica al plugin: alzare `version` in `plugin.json` e `marketplace.json`, poi `/plugin marketplace update contesto-progetto` e `/plugin update contesto-progetto@contesto-progetto` (la copia installata sta nella cache dei plugin, non si aggiorna da sola).

Provato su Windows con Node 18+; i test sui percorsi Windows vengono saltati sugli altri sistemi.

## Test

```
node --test test/
```

## Licenza

MIT, vedi [LICENSE](LICENSE).
