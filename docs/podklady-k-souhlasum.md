# Podklady k souhlasům: co Formativko dělá s údaji žáků

Pracovní podklad pro informace rodičům a souhlasy (zadání v3, kap. 5.11). Popisuje, jak aplikace s údaji zachází. Není to právní text: znění souhlasu připraví škola.

## Jména a přezdívky

- Každý žák má v aplikaci **přezdívku** (např. „Modrá vydra“). AI pracuje jen s přezdívkou, jméno nikdy nedostane.
- Potřeby žáka jdou k AI jen jako kódy (skupina podpůrných opatření, stupeň podpory, nadání, přístup k úkolům) a jen když je učitel zaškrtne. Diagnózy aplikace neukládá.
- Tištěné propustky a stránky knihy pokroku nesou přezdívku a QR kód, ne jméno. Jméno je jen na obálce knihy pokroku a na rozdávacím seznamu pro učitele; ty se nefotí.

## Hlasové poznámky učitele

- Učitel může v hodině namluvit krátkou poznámku. Nahrávku přepíše AI do textu.
- **Při přepisu model slyší vše, co v nahrávce zazní, i jména, která učitel vysloví.** Proto aplikace u mikrofonu radí říkat přezdívky.
- Hned po přepisu server nahradí jména žáků třídy přezdívkami. Teprve takto upravený text čte AI, která navrhne žáka, kritérium a případně úroveň.
- Nahrávka i přepis zůstávají u důkazu v účtu učitele. Návrh se uloží jako důkaz až po schválení učitelem.

## Fotky prací od žáků

- Žák může přes QR kód v hodině poslat nejvýš tři fotky své práce, bez přihlášení.
- Server ověří, že kód platí a žák patří do třídy. Z fotky odstraní metadata (EXIF, polohu) a zmenší ji.
- Fotka se uloží do složky učitele a uvidí ji jen učitel. Důkazem se stane až po jeho schválení.

## Papíry čtené AI

- Vyfocené propustky a stránky knihy pokroku: žáka určí QR kód, AI čte jen zaškrtnuté schody a komentáře.
- U listů bez QR kódu a u skenů sešitů AI přečte i napsané jméno; přiřazení k žákovi dělá server a učitel ho vždy schvaluje.

## Kde data leží

- Databáze a soubory jsou v Supabase v EU (region eu-west-1). Funkce aplikace běží ve Frankfurtu (`fra1`).
- Model AI: podle nastavení OpenAI, nebo Gemini (Vertex AI) v EU regionu; viz `docs/presun-do-eu.md`.
