# Startinhalte (nicht im Repository)

Die JSON-Dateien in diesem Ordner (`checklists.json`, `abnormals.json`, `lessons.json`) enthalten Inhalte aus QRH, Training Manual und den Lesson-PDFs. Sie sind per `.gitignore` vom Repository ausgeschlossen, damit sie nicht öffentlich auf GitHub oder GitHub Pages landen.

Sie werden nur lokal gebraucht:

- für den Demo-Modus (`app/js/config.js` ohne Supabase-Daten),
- für `python3 -I tools/build_seed.py`, das daraus `supabase/migrations/002_seed.sql` erzeugt.

Im Betrieb liegen die Inhalte in Supabase und sind nur nach dem Login sichtbar. Bitte eine Sicherungskopie dieses Ordners außerhalb des Repositorys aufbewahren.
