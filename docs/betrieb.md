# Betrieb

**Stand der Prüfung:** Server, Oberfläche, Datenbank und die Sicherungsskripte sind getestet. `deploy/check-compose.sh` lief am 30.11.2026 auf einem Docker-Rechner fehlerfrei durch: Bau, Healthchecks, Header und Zugriffsschutz über den mitgelieferten nginx, Anmeldung, WebSocket-Verbindungsaufbau, Server ohne Root, Demo-Umgebung, Sicherung und Wiederherstellung, Neustart. **Nie ausgeführt wurden die Proxy-Beispiele hier, der Betrieb mit TLS und sicheren Cookies sowie OIDC im Container.** Vor dem Einsatz `deploy/check-compose.sh` auf dem eigenen Rechner laufen lassen.

## Voraussetzungen

- Rechner mit Docker und Docker Compose
- Eigener Hostname (Domain oder Subdomain). **Betrieb unter einem Unterpfad wird nicht unterstützt.**
- Reverse Proxy mit TLS davor
- Arbeitsspeicher: 4 GB für kleine und mittlere Projekte, 8 GB bei Projekten um 2000 Seiten (siehe «Grössenordnung»)

## Installation

```bash
cp .env.example .env              # anpassen, siehe unten
docker compose up -d --build
docker compose exec server node dist/cli.js create-admin anna@example.ch "Anna Muster"
```

Das Passwort wird abgefragt und ist beim Tippen sichtbar.

| Variable | Bedeutung | Standard |
|---|---|---|
| `POSTGRES_PASSWORD` | Passwort der Datenbank, nur Buchstaben und Ziffern | – |
| `PUBLIC_ORIGIN` | Genau die Adresse im Browser, ohne Pfad | – |
| `COOKIE_SECURE` | `false` nur für Tests ohne TLS | `true` |
| `TRUST_PROXY_HOPS` | Anzahl Proxys vor dem Server: eigener Proxy und mitgelieferter nginx = 2 | `2` |
| `BIND_ADDRESS`, `APP_PORT` | Wo der Dienst `app` lauscht | `127.0.0.1`, `8080` |
| `SESSION_TTL_HOURS` | Gültigkeit einer Anmeldung | `168` |
| `PASSWORD_MIN_LENGTH` | Mindestlänge, wenigstens 8 | `12` |
| `QET_AUTO_IMPORT` | QElectroTech-Symbole beim ersten Start von github.com laden | `true` in der Vorlage |
| `OIDC_…` | Anmeldung über authentik, siehe [anmeldung-authentik.md](anmeldung-authentik.md) | leer |

Ohne `OIDC_…` und mit `QET_AUTO_IMPORT=false` baut der Server keine Verbindung nach aussen auf.

## Reverse Proxy

Der Proxy muss WebSockets unter `/ws` weiterleiten, `X-Forwarded-For` setzen, Anfragen bis 51 MB annehmen und bei grossen Exporten bis zu 6 Minuten warten.

**Caddy** (WebSocket und Kopfzeilen sind selbsttätig):

```
plan.example.ch {
    reverse_proxy 127.0.0.1:8080
}
```

**nginx:**

```nginx
map $http_upgrade $connection_upgrade { default upgrade; '' close; }
server {
    listen 443 ssl;
    server_name plan.example.ch;
    ssl_certificate     /etc/ssl/plan.example.ch.crt;
    ssl_certificate_key /etc/ssl/plan.example.ch.key;
    client_max_body_size 51m;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 1h;
        proxy_send_timeout 1h;
    }
    # Der Rücksprung der Anmeldung enthält einen Einmalcode.
    location = /api/oidc/callback { access_log off; proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }
    # Das Token des Freigabelinks steht in der Adresse (`/s/<Token>`) und gehört in kein Zugriffsprotokoll.
    location /s/ { access_log off; proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }
}
```

**Traefik und Caddy:** Auch hier darf `/s/` in keinem Zugriffsprotokoll stehen. Entweder die Zugriffsprotokolle ausgeschaltet lassen (bei Traefik ist das Standard, bei Caddy ebenso) oder Anfragen unter `/s/` ausnehmen, bei Traefik mit einem Filter in `accessLog`, bei Caddy mit einem eigenen `log`-Block ohne diese Pfade. Die Anwendung selbst schreibt das Token nicht ins Protokoll.

**Traefik** (Datei-Anbieter):

```yaml
http:
  routers:
    voltaro: { rule: "Host(`plan.example.ch`)", entryPoints: [websecure], service: voltaro, tls: {} }
  services:
    voltaro: { loadBalancer: { servers: [{ url: "http://127.0.0.1:8080" }] } }
```

## Konten

- «Konten» (nur Systemadministratoren): anlegen, sperren, Passwort setzen, Verknüpfung zum Anmeldedienst lösen.
- Rollen je Projekt vergibt ein Projekt-Admin unter «Mitglieder». Systemadministratoren sehen Projekte nur als Mitglied.
- Nach 8 Fehlversuchen ist ein Konto 5 Minuten gesperrt; je Adresse sind 30 Anmeldungen in 5 Minuten möglich.
- **Letzter Systemadministrator ausgesperrt:** mit `create-admin` ein zweites Konto anlegen und damit das Passwort neu setzen.

## Sicherung

```bash
deploy/backup.sh /sicherer/ordner
```

Schreibt `voltaro-<Zeit>.dump` samt Prüfsumme, im laufenden Betrieb und nur für den Besitzer lesbar. Enthalten ist alles: Konten (mit Passwort-Prüfwerten), Projekte, Bibliotheken, Kommentare, Versionsstände, Revisionen, Protokolle und die aktiven Freigabelinks **samt Token im Klartext**: Wer die Sicherung lesen kann, kann diese Links abrufen. Sicherungen entsprechend schützen. **Nicht** enthalten ist `.env`; sie separat aufbewahren.

Beispiel für cron, täglich um 02:30:

```
30 2 * * * cd /opt/voltaro && deploy/backup.sh /srv/sicherung/voltaro >> /var/log/voltaro-sicherung.log 2>&1
```

Alte Sicherungen räumt das Skript nicht auf. Bewahre Kopien ausserhalb des Rechners auf, und spiele regelmässig eine probeweise ein.

## Wiederherstellung

Das Skript spielt nur in eine **leere** Datenbank ein und prüft vorher die Prüfsumme.

> **Vorher beachten:** Browser, die noch eine lokale Kopie eines Projekts haben, übertragen neuere Änderungen beim nächsten Verbinden **wieder auf den Server**. Das rettet Arbeit seit der Sicherung, macht aber ein absichtliches Zurücksetzen teilweise rückgängig. Soll das nicht geschehen, in jedem Browser die Websitedaten löschen, bevor der Server wieder erreichbar ist. Einzelne Fehler behebt man besser in der Anwendung unter «Prüfung → Wiederherstellen».

Auf einem neuen Rechner:

```bash
docker compose up -d --wait postgres
deploy/restore.sh /pfad/voltaro-<Zeit>.dump
docker compose up -d --build
```

Einen bestehenden Stand ersetzen (**löscht die jetzige Datenbank**, vorher sichern):

```bash
deploy/backup.sh /sicherer/ordner
docker compose stop app server
docker compose exec postgres dropdb -U voltaro voltaro
docker compose exec postgres createdb -U voltaro voltaro
deploy/restore.sh /pfad/voltaro-<Zeit>.dump
docker compose up -d
```

Anmeldungen, die nach der Sicherung entstanden sind, gelten danach nicht mehr.

## Aktualisieren

1. Sichern.
2. Neuen Stand holen, `docker compose up -d --build`. Datenbankänderungen laufen beim Start selbsttätig.
3. Offene Browser neu laden. Verlangt der Server einen neueren Programmstand, melden sie das und bieten an, den lokalen Stand zu sichern.

Zurück auf eine ältere Version geht nur über die Sicherung von vor der Aktualisierung. Ein Wechsel der PostgreSQL-Hauptversion braucht ebenfalls Sichern und Wiederherstellen.

## Überwachen

- `GET /api/health` antwortet `{"ok":true}`, sonst 503 (Datenbank nicht erreichbar oder Speichern gestört).
- `docker compose logs -f server`
- Anmeldungen, Kontoänderungen, Freigaben und Wiederherstellungen stehen in der Tabelle `audit_log`.
- Plattenplatz: Jeder Versionsstand und jede Revision speichert das ganze Projekt (2000 Seiten rund 7 MB). Eine Aufräumfunktion gibt es nicht, ebenso wenig für das Änderungsprotokoll.

## Grössenordnung

Gemessen mit künstlichen Projekten (40 Symbole je Seite) auf einem Rechner mit 8 GB, Lasttest `scripts/load-test.ts`, jeder Benutzer ändert einmal je Sekunde:

| | 500 Seiten, 20 Benutzer | 2000 Seiten, 8 Benutzer |
|---|---|---|
| Alle verbunden | 13 s | 29 s |
| Änderung beim anderen sichtbar (Median / 95 %) | 5 / 65 ms | 6 / 227 ms |
| Längste Serverantwort | 0,8 s | 0,3 s |
| Speicher des Servers | 0,7 GB | 1,1 GB |

**20 Benutzer gleichzeitig auf 2000 Seiten sind nicht gemessen:** Dem Testprogramm reichte der Speicher dieses Rechners nicht. Ein PDF des ganzen Projekts mit 2000 Seiten braucht zusätzlich rund 2 GB, eine Freigabe dauert dort 35 bis 45 Sekunden. Es läuft genau eine Server-Instanz; mehrere sind nicht vorgesehen.
