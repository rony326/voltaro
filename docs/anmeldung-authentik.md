# Anmeldung über authentik

Voltaro nutzt OpenID Connect mit Code-Fluss, PKCE, State und Nonce. Lokale Konten bleiben daneben bestehen.

**Nicht gegen eine echte authentik-Instanz geprüft.** Die Schritte beruhen auf dem allgemeinen Aufbau von authentik; Bezeichnungen können je Version abweichen.

## In authentik

1. Anwendung mit Anbieter «OAuth2/OpenID» anlegen.
2. Clienttyp **Confidential**.
3. Weiterleitungs-URI, genau so (Vergleich «Strict»): `https://plan.example.ch/api/oidc/callback`
4. **Signaturschlüssel wählen** (RS256 oder ES256). Ohne Schlüssel signiert authentik mit dem Client-Geheimnis, und Voltaro lehnt die Anmeldung ab.
5. Bereiche `openid`, `email`, `profile`.
6. In der Anwendung festlegen, welche Personen sie nutzen dürfen.

## In Voltaro (`.env`)

```
OIDC_ISSUER=https://auth.example.ch/application/o/<Kürzel>/
OIDC_CLIENT_ID=…
OIDC_CLIENT_SECRET=…
OIDC_NAME=authentik
```

Danach `docker compose up -d`. Der Server muss den Anbieter selbst erreichen können, und er braucht ein gültiges TLS-Zertifikat. Bei einer eigenen Zertifizierungsstelle deren Zertifikat in den Container einbinden und `NODE_EXTRA_CA_CERTS` setzen.

## Konten

- Ein Admin legt das Konto in Voltaro an, mit derselben E-Mail-Adresse wie in authentik, und vergibt die Projektrollen. Das verlangte Passwort kann zufällig sein.
- Bei der ersten Anmeldung wird das Konto mit der Kennung des Anbieters verknüpft. Danach zählt nur noch diese Kennung.
- «Konten → Verknüpfung lösen» hebt sie auf, etwa nach einem Neuaufbau des Anbieters.
- Gruppen aus authentik werden nicht ausgewertet.

## «Der Anmeldedienst bestätigt die E-Mail-Adresse nicht»

Voltaro verlangt `email_verified = true`. Seit Version 2025.10 meldet authentik das standardmässig **nicht** ([Anleitung dazu](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/verify-email-address/)). Zwei Wege:

1. In authentik eine eigene Property Mapping für den Bereich `email` anlegen, die `email_verified` für geprüfte Konten auf wahr setzt, und sie dem Anbieter statt der mitgelieferten zuweisen.
2. `OIDC_TRUST_EMAIL=true` in `.env`. **Nur sicher, wenn niemand seine E-Mail-Adresse in authentik selbst ändern oder sich selbst registrieren kann.** Sonst liesse sich ein noch nicht verknüpftes Voltaro-Konto übernehmen.
