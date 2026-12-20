# MCC Training Companion

Web-App für den MCC-Unterricht (Citation CJ2, Simulator): Normal Checklists zum Abhaken, Abnormals, Procedures, Limitations, Performance und Charts. Nachfolger der FileMaker-Lösung `MCC.fmp12`.

- **Oberfläche:** reines HTML/JavaScript mit Preact (kein Build-Schritt), Design „Night Cockpit“
- **Hosting:** GitHub Pages (Ordner `app/`)
- **Login, Daten, Dateien:** Supabase (Postgres, Auth, Storage), EU-Region
- **Rollen:** `read` (Schüler) · `edit` (Lehrer) · `admin` (Full access)

> For training and simulator use only.

## Projektstruktur

```
app/                 Die Web-App (wird so wie sie ist veröffentlicht)
  index.html
  css/app.css
  js/                main.js, state.js (Login, Routing), api.js (Daten), views/
  data/              Startinhalte als JSON (auch für den Demo-Modus)
supabase/
  migrations/        001_schema.sql (Tabellen, Rollen, Zugriffsregeln), 002_seed.sql (Startinhalte)
  functions/         admin-users: Nutzer anlegen / einladen (läuft auf dem Server)
tools/build_seed.py  Erzeugt 002_seed.sql aus app/data/*.json
.github/workflows/   Veröffentlicht app/ bei jedem Push auf main
```

## Lokal starten (Demo-Modus)

Solange in `app/js/config.js` keine Supabase-Daten stehen, läuft die App im Demo-Modus: ohne Login, Inhalte aus `app/data`, die Rolle ist unten links umschaltbar.

```bash
python3 -m http.server 5173 --bind 127.0.0.1 --directory app
```

Dann <http://127.0.0.1:5173> öffnen.

## Einrichtung Supabase (einmalig)

1. **Projekt anlegen** auf supabase.com, Region **Frankfurt (eu-central-1)**.
2. **Registrierung abschalten:** *Authentication → Sign In / Providers → Email*: „Allow new users to sign up“ **aus**. Nutzer kommen nur über die Admin-Seite oder das Dashboard dazu.
3. **Adressen eintragen:** *Authentication → URL Configuration*
   - Site URL: die GitHub-Pages-Adresse, z. B. `https://<konto>.github.io/<repo>/`
   - Redirect URLs: dieselbe Adresse und `http://127.0.0.1:5173/`
4. **Datenbank anlegen:** *SQL Editor* → nacheinander `supabase/migrations/001_schema.sql`, das lokal erzeugte `002_seed.sql` (siehe Abschnitt Inhalte), `003_grants.sql`, `004_service_role_grants.sql`, `006_keep_editor.sql`, `007_performance.sql` und `008_chart_marks.sql` einfügen und ausführen. Danach das lokal erzeugte `005_content_update.sql` (`python3 -I tools/build_update.py`) für den aktuellen Inhalt inkl. Performance-Tabellen.
5. **Ersten Admin anlegen:** *Authentication → Users → Add user → Create new user* (E-Mail, Passwort, „Auto Confirm User“). Danach im SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'deine@adresse.at';
   ```
6. **Server-Funktion für die Nutzerverwaltung:** *Edge Functions → Deploy a new function → Via Editor*, Name `admin-users`, Inhalt von `supabase/functions/admin-users/index.ts` einfügen, deployen. Schlüssel müssen nicht eingetragen werden – Supabase stellt sie der Funktion automatisch bereit.
7. **App verbinden:** In `app/js/config.js` `SUPABASE_URL` und `SUPABASE_ANON_KEY` eintragen (*Project Settings → API*). Beide Werte sind öffentlich gedacht. Den `service_role`-Schlüssel **nie** in die App oder ins Repository.

### E-Mails (Einladung, Passwort vergessen)

Der eingebaute Mailversand von Supabase schickt nur an Mitglieder des Supabase-Teams und ist stark begrenzt. Für Einladungen und „Passwort vergessen“ an Schüler braucht es einen eigenen SMTP-Zugang (*Authentication → Emails → SMTP Settings*, z. B. Brevo oder Resend, beide mit Gratis-Kontingent).

Ohne SMTP geht es trotzdem: Auf der Admin-Seite „Create with initial password“ wählen und das Passwort persönlich weitergeben. Unter *Account* kann es jeder selbst ändern.

## Veröffentlichen auf GitHub Pages

1. Repository auf GitHub anlegen und diesen Ordner pushen.
2. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
3. Jeder Push auf `main` veröffentlicht den Ordner `app/`.

Das Repository darf öffentlich sein: Die Inhalte (QRH, Manual, Charts) liegen in Supabase und sind nur nach dem Login sichtbar.

## Rollen und Rechte

| | Read | Edit | Full access |
|---|:-:|:-:|:-:|
| Inhalte lesen, Checklisten abhaken | ✓ | ✓ | ✓ |
| Eigenes Take-off Data Sheet | ✓ | ✓ | ✓ |
| Checklisten, Abnormals, Procedures, Lessons bearbeiten | | ✓ | ✓ |
| Charts hochladen | | ✓ | ✓ |
| Nutzer anlegen, Rollen ändern, sperren | | | ✓ |
| Login-Historie und Änderungsprotokoll | | | ✓ |

Die Rechte werden in der Datenbank geprüft (Row Level Security), nicht nur in der Oberfläche.

## Datenschutz

- Protokolliert werden Logins und Logouts (Zeit, Gerätetyp) sowie Inhaltsänderungen (wer, wann, was).
- Einträge im Aktivitätsprotokoll werden nach 12 Monaten gelöscht: `select public.purge_old_activity();` (oder per `pg_cron` täglich einplanen, siehe Kommentar in `001_schema.sql`).
- Die Nutzer sollten darüber informiert werden (Datenschutzhinweis der Flugschule).
- Die JavaScript-Bibliotheken werden derzeit von `esm.sh` geladen. Zum Selbst-Hosten die Dateien nach `app/vendor/` legen und die Import-Map in `app/index.html` anpassen.

## Inhalte

Startinhalte liegen lokal in `app/data/*.json`. Diese Dateien und das daraus erzeugte `002_seed.sql` sind **nicht im Repository** (siehe `.gitignore`), weil sie Inhalte aus QRH und Manual enthalten. Sicherungskopie außerhalb des Repositorys aufbewahren.

- `checklists.json`: 8 Normal Checklists aus dem QRH (S. 14–15), eindeutige Tippfehler korrigiert.
- `abnormals.json`: 16 Abnormals (Tab-Reihenfolge QRH).
- `lessons.json`: 9 Lessons mit Szenario aus den Lesson-PDFs.
- `procedures.json`, `limitations.json`: Normal Procedures und Limitations aus dem Training Manual.
- `performance.json`: 26 Performance-Tabellen aus dem QRH (S. 4–7), eine pro Gewicht.

Inhaltsänderungen kommen mit `python3 -I tools/build_update.py` → `005_content_update.sql` in die Datenbank; in der App bearbeitete Einträge werden dabei nicht überschrieben.

Nach Änderungen an den JSON-Dateien `python3 -I tools/build_seed.py` ausführen und `002_seed.sql` erneut im SQL Editor laufen lassen (fügt nur fehlende Einträge hinzu). Sobald die App läuft, werden Inhalte direkt in der App bearbeitet.

## Versionen

Jede veröffentlichte Änderung bekommt einen Eintrag in `app/js/changelog.js` (neueste zuerst, Versionsnummer wie `0.9.1`). Die App zeigt die Historie unter „What's new“; der Deploy-Workflow schreibt die Nummer in `version.json`, damit der Update-Hinweis sie anzeigt.
