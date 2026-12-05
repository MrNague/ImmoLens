# ImmoLens — lokale RWI-Forschung: Datenschutzprüfung

**Status:** Vorbereitung. Keine echten RWI-Daten werden von diesem Dokument
oder dem Prüfsystem eingelesen. In GitHub gehören ausschließlich Quellcode,
synthetische Testdaten und allgemeine Dokumentation.

## Grundregeln

- Das RWI-Dataset, seine Zeilen, geschützte Auswertungen und trainierte
  Modelle verbleiben ausschließlich lokal und außerhalb des Git-Verzeichnisses.
- Auch ein **privates** GitHub-Repository ist kein zulässiger Ort für
  diese Dateien oder Artefakte.
- Die konkrete RWI-Lizenz, Löschpflichten und erlaubten
  Veröffentlichungen müssen weiterhin eingehalten werden.
- Ein Modell kann Trainingsinformationen memorieren: Modellgewichte
  gelten nicht automatisch als frei teilbar.

## 1. Verschlüsselung des lokalen Speichers prüfen

Ein Ordner unter C:\Users ist **nicht** verschlüsselt, nur weil der
Windows-Account geschützt ist. Der tatsächlich verwendete Datenträger
oder Container muss vorher nachweislich verschlüsselt sein.

Unter Windows lässt sich der BitLocker-Status beispielsweise auslesen:

\`\`\`powershell
manage-bde -status C:
\`\`\`

Alternativ ist ein freigegebener verschlüsselter **lokaler**
Datenträger/Container zulässig, wenn er tatsächlich aktiv und
entsprechend den Forschungsauflagen konfiguriert ist. Keine
automatische Synchronisierung oder Cloud-Backups.

## 2. Geschützte lokale Ablage konfigurieren

**Nur nach dieser manuellen Überprüfung!** Im Beispiel steht \`X:\`
für einen bereits überprüften verschlüsselten, lokal eingebundenen
Datenträger. X: ist **keine Vorgabe** für deinen PC.

Die PowerShell-Befehle in der Projektwurzel ausführen:

\`\`\`powershell
$root = "X:\ImmoLens\research-private"
New-Item -ItemType Directory -Force "$root\models", "$root\mlruns", "$root\tmp" | Out-Null
$env:IMMOLENS_RESEARCH_DIR = $root
$env:IMMOLENS_REAL_MODEL_DIR = Join-Path $root "models"
$env:MLFLOW_TRACKING_URI = ([System.Uri](Join-Path $root "mlruns")).AbsoluteUri
$env:TMP = Join-Path $root "tmp"
$env:TEMP = Join-Path $root "tmp"
$env:TMPDIR = Join-Path $root "tmp"
.\.venv\Scripts\python.exe -m research.preflight --encrypted-storage-confirmed
\`\`\`

Der Schalter \`--encrypted-storage-confirmed\` ist **nur deine
Bestätigung** einer externen Prüfung, kein technischer
Verschlüsselungsnachweis. Ein PASS bedeutet lediglich, dass die
konfigurierten Pfade zu dieser Bestätigung passen. Er prüft weder
Lizenzbedingungen, Cloud-Sync, sonstige Backups noch Netzverbindungen.

Falls BLOCKED ausgegeben wird: RWI-Daten nicht einlesen. Zuerst
die Speicherbedingungen korrigieren.

## 3. Entwicklungs- und Evaluationsplan

1. Datenadapter und Qualitätsprüfungen zuerst mit künstlichen Fixtures testen.
2. Datenschema und rechtlich erlaubte Verarbeitung nur lokal kontrollieren.
3. Zielvariable: **Angebotspreis**, ausdrücklich nicht notarieller Kaufpreis.
4. Preis-Leakage, Duplikate und unrealistische zufällige Splits vermeiden.
5. Baselines, Modell und Fehleranalyse in der verschlüsselten Umgebung ausführen.
6. Ergebnisse und Modelle niemals committen, in CI hochladen oder remote deployen,
   solange dafür keine ausdrückliche RWI-Freigabe vorliegt.
7. Vertragliche Aufbewahrungs- und Löschpflichten dokumentieren und erfüllen.

Aktuell bleiben \`train.py\` und \`api.py\` synthetisch. Die Umstellung
auf ein reales Modell erfolgt **erst nach** der lokalen Freigabe und
Validierung, ohne Veröffentlichung des trainierten Modellartefakts.
