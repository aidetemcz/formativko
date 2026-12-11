# Data v EU: Supabase, Vercel a jazykový model

Formativko zpracovává data žáků. Všechno má běžet v EU: databáze, serverové
funkce i jazykový model. Tento postup provede Eva sama; nic z něj se nedělá
automaticky.

## 1. Vercel: funkce ve Frankfurtu

Hotovo v kódu: `vercel.json` má `"regions": ["fra1"]`, takže všechny funkce
v `api/` běží ve Frankfurtu. Po nasazení to ověříte ve Vercelu:
projekt → Settings → Functions → Function Region by mělo ukazovat
*Frankfurt, Germany (fra1)*.

## 2. Supabase: zjistit region

V Supabase otevřete projekt → **Project Settings → General**. U položky
*Region* je uvedeno, kde projekt běží.

- **Central EU (Frankfurt)** `eu-central-1`, případně jiný region EU
  (Irsko, Londýn, Paříž, Stockholm, Curych): nic dalšího není potřeba.
- Region mimo EU (např. *East US*): pokračujte krokem 3.

**Stav (4. 12. 2026):** projekt Formativka běží v `eu-west-1` (West EU,
Irsko). Data jsou v EU, krok 3 není potřeba.

## 3. Přesun do nového projektu ve Frankfurtu

Přesun je potřeba udělat **před pilotem**, dokud v aplikaci nejsou skutečná
data žáků. Testovací data se nepřenášejí, vytvoří je seed skript (fáze 11).

1. **Nový projekt.** V Supabase *New project*, region **Central EU
   (Frankfurt)**. Silné heslo databáze si uložte do správce hesel.
2. **Migrace.** V novém projektu otevřete *SQL Editor* a postupně spusťte
   všechny soubory ze složky `supabase/migrations/` **v pořadí podle názvu**
   (začínají datem). Každý musí skončit hláškou *Success*. Pokud některý
   selže, zastavte se a pošlete chybu Claudovi.
3. **Úložiště.** Migrace založí soukromé buckety `proof-files` a
   `course-files` i jejich pravidla. V *Storage* zkontrolujte, že oba
   existují a mají vypnuté *Public bucket*.
4. **Pozvaní učitelé.** Ve starém projektu v SQL Editoru spusťte
   `select email from public.allowed_emails order by email;` a výsledek
   vložte do nového projektu:
   ```sql
   insert into public.allowed_emails (email) values
     ('ucitel1@skola.cz'),
     ('ucitel2@skola.cz')
   on conflict do nothing;
   ```
5. **Přihlašování.** V novém projektu *Authentication → URL Configuration*:
   *Site URL* = adresa aplikace na Vercelu, *Redirect URLs* stejné jako ve
   starém projektu (zkopírujte je). Pokud jste ve starém projektu měnili
   e-mailové šablony, zkopírujte i ty.
6. **Testovací účty** si učitelé založí znovu přes registraci (e-mail musí
   být v `allowed_emails`).
7. **Proměnné ve Vercelu** (*Settings → Environment Variables*, pro
   Production i Preview) přepište hodnotami z nového projektu
   (*Project Settings → API*):
   - `VITE_SUPABASE_URL`, `SUPABASE_URL` – Project URL,
   - `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` – anon (publishable) key,
   - `SUPABASE_SERVICE_ROLE_KEY` – service role key (jen na serveru, nikdy do
     proměnné začínající `VITE_`).
8. **Nasazení.** Ve Vercelu *Deployments → Redeploy* poslední produkční
   nasazení, aby se nové proměnné načetly.
9. **Kontrola.** Přihlaste se, založte třídu se dvěma žáky (u žáků se musí
   objevit přezdívky), nahrajte fotku důkazu a vygenerujte cíl lekce.
10. Starý projekt nechte týden běžet a pak ho v *Project Settings → General*
    pozastavte nebo smažte.

## 4. Jazykový model: Gemini přes Vertex AI v EU

Aplikace volá model přes jeden adaptér (`api/_lib/llm.ts`). Dokud není
rozhodnutý model a projekt v Google Cloudu, běží na OpenAI
(`LLM_PROVIDER` nenastavené nebo `openai`).

Přepnutí na Gemini:

1. **Projekt v Google Cloudu** s povoleným *Vertex AI API* a fakturací
   (kredity od Google).
2. **Region.** Vyberte region v EU, kde je zvolený model dostupný (seznam
   je v dokumentaci Vertex AI u modelu, oddíl *Locations*), např.
   `europe-west3` (Frankfurt) pro Gemini 3.5 Flash, nebo EU multi-region
   `eu`. Aplikace region mimo EU (i `global`) odmítne.
3. **Servisní účet** s rolí *Vertex AI User*. Vytvořte mu klíč typu JSON.
4. **Proměnné ve Vercelu** (Production i Preview):
   - `LLM_PROVIDER` = `gemini`
   - `GEMINI_MODEL` = název modelu (stejný jako v Tiny)
   - `GOOGLE_CLOUD_PROJECT` = ID projektu
   - `GOOGLE_CLOUD_LOCATION` = region z kroku 2
   - `GOOGLE_SERVICE_ACCOUNT_KEY` = celý obsah JSON klíče (může být i
     zakódovaný v base64)
5. **Redeploy** a vyzkoušet: vygenerovat cíl lekce, kritéria, hodnocení,
   zeptat se Buddyho a přečíst fotku propustky.
6. Živý test metodiky lokálně (stojí pár centů):
   `LLM_PROVIDER=gemini RUN_LIVE_AI=1 npx vitest run api/_lib/methodology.live.test.ts`
   s týmiž proměnnými v prostředí.

Zpět na OpenAI stačí nastavit `LLM_PROVIDER=openai` (nebo proměnnou smazat)
a znovu nasadit. Kód pro OpenAI se odstraní, až pilot poběží na Gemini.
