# KoyaKart meal recipes import

Loads **Recipe Name + Ingredients** from `KoyaKart_Recipes_Name_and_Ingredients.xlsx` and maps lines to **QA master catalog** items.

## Quick — QA (SQL)

From repo root on your PC (SSH alias `koyakart-qa`):

```powershell
cd D:\LocalHyperMart\LocalHyperMart\tools\import-koyakart-recipes
npm install
$env:XLSX_PATH = "C:\Users\Pavan Kumar Kota\Downloads\KoyaKart_Recipes_Name_and_Ingredients.xlsx"

@"
COPY (SELECT id::text, name FROM master_items ORDER BY name) TO STDOUT WITH (FORMAT csv, HEADER true)
"@ | ssh koyakart-qa docker exec -i hlm-qa-postgres-1 psql -U hyperlocalmart -d hyperlocalmart_catalog | Set-Content -Encoding utf8 qa-master-items.csv

npm run build-sql
Get-Content recipes-import.sql -Raw | ssh koyakart-qa docker exec -i hlm-qa-postgres-1 psql -U hyperlocalmart -d hyperlocalmart_catalog -v ON_ERROR_STOP=1
```

Enable meal planner on QA (town DB JSON settings):

```powershell
@"
UPDATE platform_settings
SET setting_value = setting_value || jsonb_build_object('mealPlannerEnabled', true, 'mealPlannerIconUrl', '', 'mealPlannerIconMediaId', '')
WHERE setting_key = 'platform';
"@ | ssh koyakart-qa docker exec -i hlm-qa-postgres-1 psql -U hyperlocalmart -d hyperlocalmart_town -v ON_ERROR_STOP=1
```

Redeploy **web** so the new default meal-planner icon ships in the buyer bundle.

## Variables

| Variable | Default | Meaning |
|----------|---------|---------|
| `XLSX_PATH` | Downloads workbook | Source Excel |
| `MASTER_CSV` | `qa-master-items.csv` | Catalog export |
| `MIN_INGREDIENTS` | `2` | Skip dish if too few mapped lines |
| `REPLACE_ALL` | `1` | Wipe existing recipes before insert |