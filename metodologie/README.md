# Formativní hodnocení s AI — podklady pro Formativko (v3)

Zdroj pravdy pro všechno, co aplikace posílá modelu. Prompty v `api/_lib/prompts.ts` vycházejí z asistentů 01–05 a znalostní soubory se do kódu vkládají skriptem `npm run gen:knowledge` (výstup `api/_lib/knowledge.generated.ts`; test selže, když se zapomene spustit).

Starší podklady z verze 2 (prompty, metodika a původní datové soubory) jsou v `_archiv/` jen pro dohledání; aplikace je nepoužívá.

## Struktura

```
.
├── README.md
├── asistenti/                    ← systémové prompty rolí 01–05 (01–05 ve verzi z 15. 11. 2026, 06 z 4. 12. 2026)
│   ├── 01-formulace-vzdelavacich-cilu.md
│   ├── 02-formulace-kriterii-hodnoceni.md
│   ├── 03-gradace-kriterii-jctu.md
│   ├── 04-generovani-slovniho-hodnoceni.md
│   ├── 05-radce-pro-formulace-slovniho-hodnoceni.md
│   └── 06-prubeh-hodiny.md                 ← průběh hodiny (schváleno 4. 12. 2026)
├── data/                         ← znalostní soubory
│   ├── Klic_cile_Nova_taxonomie.md          ← Nová taxonomie (Marzano a Kendall), úrovně 1–6
│   ├── Klicove_kompetence.md
│   ├── Pruzerova_temata.md
│   ├── Klasifikace_SVP_MSMT.md
│   ├── Jak_psat_slovni_hodnoceni_Kratochvilova.md
│   ├── Formulace_kriterii_hodnoceni.md
│   ├── Formulace_vzdelavacich_cilu.md
│   └── prubeh-hodiny/03-prubeh-lekce.md     ← E-U-R, 5E, Merrill (pro prompt 06)
├── vysvedceni-jinak/             ← metodika PdF MU po kapitolách 00–08
├── eduvia/                       ← rámec hodnocení Eduvia 0–9 (6.0–6.5 kriteriální tabulky)
└── _archiv/                      ← verze 2, nepoužívá se
```

## Která role potřebuje jaký kontext

| Role | Asistent | Znalosti v promptu |
|---|---|---|
| 1 · Vzdělávací cíl (i „Zkontrolovat cíl“) | `asistenti/01-…` | Klíč (Nová taxonomie), Klíčové kompetence, Průřezová témata |
| 2+3 · Kritéria a škála JČTÚ | `asistenti/02-…`, `03-…` | Klíč, VJ 6.3, VJ 5.2, Klíčové kompetence, Průřezová témata; Klasifikace SVP na konci |
| 4 · Slovní hodnocení | `asistenti/04-…` | Kratochvílová, VJ 02–07, Eduvia 2, 7, 8 |
| 5 · Rádce | `asistenti/05-…` | VJ 02–07, Kratochvílová |
| 6 · Průběh hodiny | `asistenti/06-…` | Metakognice kap. 3 (`data/prubeh-hodiny/03-prubeh-lekce.md`); koncepty a miskoncepce z mapy konceptů |

Pořadí znalostí je pevné (`KNOWLEDGE_FILES` v `scripts/build-knowledge.mjs`), aby se dal využít cache promptu. Každý systémový prompt končí jazykovými zásadami (`api/_lib/style-guide.ts`); kde se liší od instrukcí metodiky, mají přednost instrukce metodiky.

## Co se ukládá

- Cíl lekce: text pro učitele a pro žáky („Učím se…“), úroveň 1–6, myšlenkový proces, dimenze znalostí, dva kontexty učení, kritérium splnění a rozvíjené kompetence (`educational_goals`).
- Kritéria: chování, škála JČTÚ a varianty pro SVP s důvodem.
- Slovní hodnocení: text, věty se zdroji, místa „[doplnit: …]“ v seznamu „K ověření“ (`evaluations.to_verify`), připomínky Rádce včetně jazykových chyb.

## Autorství a licence

- Metodika AI v praxi pedagoga: Eva Nečasová, Michaela Bezděková, Šárka Polanecká (AI dětem, z.s.), CC BY 4.0.
- Rádce (05): systémový prompt Šárka Polanecká (ZŠ Pod Beckovem).
- Vysvědčení JINAK: Jana Kratochvílová et al., PdF MU, projekt TA ČR ÉTA TL05000360 — https://vysvedcenijinak.ped.muni.cz/
- Text „Jak psát slovní hodnocení na vysvědčení?“: Jana Kratochvílová.
- Nová taxonomie: R. J. Marzano, J. S. Kendall.
