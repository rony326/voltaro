# Voltaro

Elektroplanung im Browser mit Live-Zusammenarbeit. Stand: **Phase 1** (Konten, Projekte, gemeinsamer Projektbaum). Konzept und Phasen: [PLAN.md](PLAN.md).

Proprietär, alle Rechte vorbehalten.

## Entwicklung

Voraussetzung: Node ≥ 22. PostgreSQL wird lokal mitgestartet, Docker ist nicht nötig.

```bash
npm ci
npm run dev                                      # http://localhost:5173
npm run admin -- anna@example.ch "Anna Muster"   # zweites Terminal, fragt nach dem Passwort
npm run check && npm test && npm run test:e2e
```

## Betrieb

```bash
cp .env.example .env      # anpassen
docker compose up -d --build
docker compose exec server node dist/cli.js create-admin anna@example.ch "Anna Muster"
```

Der Dienst `app` lauscht auf `127.0.0.1:8080`. Davor gehört ein Reverse Proxy mit TLS, der `X-Forwarded-For` setzt und für `/ws` WebSocket-Upgrades weiterleitet. `PUBLIC_ORIGIN` muss genau der Adresse im Browser entsprechen.

`deploy/check-compose.sh` baut alles in einem getrennten Projekt, prüft Health, Anmeldung, WebSocket und Zugriffsschutz und räumt wieder auf.

Systemadministratoren verwalten Konten, sehen Projekte aber nur als Mitglied. Backup und Restore folgen in Phase 8.
