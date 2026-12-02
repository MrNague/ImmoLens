# Entraîner ImmoLens sur un CSV local

Ouvre PowerShell à la racine du dépôt. Les commandes lisent le fichier sur ton
ordinateur. Le script ne contacte aucun service et ne configure aucun suivi MLflow.

## Préparer Python

Si l'environnement du projet existe déjà, utilise-le. Sinon, lance ces deux
commandes une seule fois.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Afficher les en-têtes

Remplace le chemin par celui de ton CSV. Cet appel lit uniquement l'en-tête
et affiche les noms de colonnes sous forme de liste JSON. Garde le résultat
chez toi si les noms sont eux aussi confidentiels.

```powershell
$python = ".\.venv\Scripts\python.exe"
$csv = "C:\MesDonnees\immobilier.csv"
& $python scripts/train_local.py --csv $csv --separator ';' --columns
```

Utilise `--separator ','` si le fichier est séparé par des virgules. Pour un
CSV Windows encodé en Windows-1252, ajoute `--encoding cp1252` aux deux appels.

## Entraîner et évaluer

Voici un exemple avec des noms fictifs. Remplace-les par ceux de ton fichier.
Les prix doivent être des montants totaux en euros. Avec `--decimal ','`,
écris les nombres comme `74,5` dans le fichier, sans séparateur de milliers.

```powershell
$run = Join-Path $env:LOCALAPPDATA ("ImmoLens\run-" + (Get-Date -Format "yyyyMMdd-HHmmssfff"))
& $python scripts/train_local.py --csv $csv --separator ';' --decimal ',' `
  --target "prix_eur" --price-kind sale `
  --numeric "surface_m2" "pieces" `
  --categorical "ville" `
  --date-column "date_vente" `
  --output $run
```

Le caractère accent grave en fin de ligne indique à PowerShell que la commande
continue. Laisse-le en dernier caractère de la ligne.

- `--price-kind sale` correspond à un prix de vente signé. Utilise `asking`
  pour un prix d'annonce. Cette information est inscrite dans le rapport.
- `--numeric` et `--categorical` sélectionnent les champs disponibles au
  moment de l'estimation. Omets le bloc dont tu n'as pas besoin. Laisse hors
  de ces listes les adresses exactes, le texte libre, les identifiants et les
  données qui ne sont connues qu'après la vente.
- `--date-column` réserve les dates les plus récentes au test. Les dates
  doivent être au format `AAAA-MM-JJ` et les lignes d'une même date restent
  ensemble. Si un même bien apparaît plusieurs fois, utilise plutôt
  `--group-column "id_bien"` pour éviter qu'il passe d'un lot à l'autre.
  Si chaque ligne représente un bien distinct et que la chronologie n'est
  pas pertinente, retire l'option de découpage pour obtenir un tirage fixe
  avec la graine 42.

Le script réserve environ 60 % pour l'entraînement, 20 % pour la validation
et 20 % pour le test. Les proportions portent sur les dates ou les groupes
si tu as choisi l'une de ces options. La validation départage deux profondeurs
d'arbre. Le modèle retenu est réentraîné sur les lots d'entraînement et de
validation, puis évalué sur le test. Le rapport compare son erreur absolue
moyenne et son erreur quadratique moyenne à celles d'une prédiction simple
qui utilise le prix médian.

```powershell
Get-Content (Join-Path $run "metrics.json")
```

La commande enregistre aussi `model.joblib`. Garde cet artefact dans
l'emplacement privé, car il peut contenir les catégories apprises. Le modèle
est un candidat à évaluer avec ton schéma local. Le serveur de démonstration
continue d'utiliser son bundle synthétique et son propre schéma.
