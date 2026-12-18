-- Ukázková data pro verzi 3 (zadání v3, fáze 11).
--
-- Tři třídy pro jednoho učitele:
-- * 3.A (ukázka)  1. stupeň, Prvouka, škála JČTÚ, téma Rostliny
-- * 7.B (ukázka)  2. stupeň, Matematika, škála JČTÚ, téma Zlomky
-- * 2.G (ukázka)  střední škola, Biologie, škála Eduvia, téma Buňka
-- Každá třída má žáky (někteří se skupinou podpůrných opatření nebo
-- nadáním), tematický plán, lekce s cílem podle Nové taxonomie a třemi
-- kritérii, probrané i naplánované lekce, úrovně od učitele i sebehodnocení,
-- propustky, důkazy, jednu schválenou individualizaci a položku ve frontě
-- Ke schválení.
--
-- Jak spustit: v Supabase → SQL Editor vložte celý soubor, na řádku
-- v_email napište e-mail svého účtu ve Formativku a spusťte. Skript jde
-- spustit znovu: nejdřív smaže třídy „(ukázka)“ i se vším, co k nim patří
-- (žáky, lekce, úrovně, důkazy), a vytvoří je znovu. Vaše jiná data
-- nemění. Předměty použije existující se stejným názvem, jinak je vytvoří.

do $$
declare
  v_email text := 'sem-napiste@vas-email.cz';
  t uuid;
  spec jsonb := $spec$
[
  {
    "class": "3.A (ukázka)", "grade": "zs-3", "subject": "Prvouka", "scale": "jctu", "topic": "Rostliny",
    "pupils": [
      {"first": "Adam", "last": "Bílý"},
      {"first": "Bára", "last": "Horáková"},
      {"first": "Daniel", "last": "Kovář"},
      {"first": "Ema", "last": "Malá"},
      {"first": "Filip", "last": "Novotný"},
      {"first": "Klára", "last": "Pokorná"},
      {"first": "Tomáš", "last": "Novák", "groups": ["spuch"], "level": 2, "approach": "nizka_sebeduvera", "needs": "Delší text mu pomůže rozdělit na kratší části a dát víc času na zápis."},
      {"first": "Viktorie", "last": "Svobodová", "gifted": true, "approach": "zvidavost"}
    ],
    "lessons": [
      {"title": "Části rostliny", "month": "září", "taught": "2026-09-15", "island": "Poznám části rostliny",
       "goal": "Žák pojmenuje a ukáže kořen, stonek, list, květ a plod na skutečné rostlině.",
       "pupil": "Pojmenuji a ukážu části rostliny.", "mk": [1, "vybaveni", "deklarativni-znalosti"],
       "criteria": [["Pojmenuje kořen, stonek a list na obrázku.", "Pojmenuji kořen, stonek a list."],
                    ["Ukáže květ a plod na skutečné rostlině.", "Ukážu květ a plod na rostlině."],
                    ["Popíše jednou větou, k čemu slouží kořen.", "Řeknu, k čemu je kořen."]]},
      {"title": "Jak rostlina roste", "month": "září", "taught": "2026-09-22", "island": "Vím, co rostlina potřebuje",
       "goal": "Žák vysvětlí vlastními slovy, co rostlina potřebuje k růstu, a znázorní to obrázkem.",
       "pupil": "Vysvětlím, co rostlina potřebuje k růstu.", "mk": [2, "integrace", "deklarativni-znalosti"],
       "criteria": [["Vyjmenuje tři věci, které rostlina potřebuje.", "Vyjmenuji, co rostlina potřebuje."],
                    ["Nakreslí, jak voda putuje rostlinou.", "Nakreslím cestu vody rostlinou."],
                    ["Vysvětlí spolužákovi, proč rostlina ve tmě vadne.", "Vysvětlím, proč rostlina ve tmě vadne."]]},
      {"title": "Porovnáme rostliny", "month": "říjen", "taught": "2026-10-06", "island": "Porovnám dvě rostliny",
       "goal": "Žák porovná dvě rostliny podle tří znaků a zapíše shody a rozdíly do tabulky.",
       "pupil": "Porovnám dvě rostliny podle tří znaků.", "mk": [3, "porovnavani", "deklarativni-znalosti"],
       "criteria": [["Najde dva znaky, ve kterých se rostliny liší.", "Najdu dva rozdíly."],
                    ["Najde jeden znak, ve kterém se shodují.", "Najdu jednu shodu."],
                    ["Zapíše porovnání do tabulky.", "Zapíšu porovnání do tabulky."]]},
      {"title": "Pozorujeme klíčení", "month": "říjen", "taught": null, "island": "Pozoruji, jak klíčí semínko",
       "goal": "Žák naplánuje jednoduchý pokus s klíčením fazole a zaznamenává pozorování po dobu týdne.",
       "pupil": "Naplánuji pokus a zapíšu, jak klíčí semínko.", "mk": [4, "experimentovani", "myslenkove-postupy"],
       "criteria": [["Zapíše, co čeká, že se stane.", "Napíšu, co si myslím, že se stane."],
                    ["Každý den zaznamená pozorování.", "Každý den zapíšu, co vidím."],
                    ["Porovná výsledek se svým odhadem.", "Porovnám, co se stalo, s odhadem."]]}
    ]
  },
  {
    "class": "7.B (ukázka)", "grade": "zs-7", "subject": "Matematika", "scale": "jctu", "topic": "Zlomky",
    "pupils": [
      {"first": "Jakub", "last": "Beneš"},
      {"first": "Lucie", "last": "Čermáková"},
      {"first": "Matěj", "last": "Černý", "groups": ["sp"], "level": 2, "approach": "bezna_podpora", "needs": "Sedí v první lavici, zadání potřebuje vidět napsané na tabuli."},
      {"first": "Karolína", "last": "Dvořáková", "gifted": true, "approach": "zvidavost"},
      {"first": "Ondřej", "last": "Fiala"},
      {"first": "Natálie", "last": "Jelínková"},
      {"first": "Petr", "last": "Kratochvíl"},
      {"first": "Sofie", "last": "Marková"}
    ],
    "lessons": [
      {"title": "Co je zlomek", "month": "září", "taught": "2026-09-10", "island": "Vím, co je zlomek",
       "goal": "Žák znázorní zlomek jako část celku a zapíše ho čitatelem a jmenovatelem.",
       "pupil": "Znázorním a zapíšu zlomek.", "mk": [2, "symbolizace", "deklarativni-znalosti"],
       "criteria": [["Vybarví danou část obrazce podle zlomku.", "Vybarvím část obrazce podle zlomku."],
                    ["Zapíše zlomek k obrázku.", "Zapíšu zlomek k obrázku."],
                    ["Vysvětlí, co znamená čitatel a jmenovatel.", "Vysvětlím čitatel a jmenovatel."]]},
      {"title": "Porovnávání zlomků", "month": "září", "taught": "2026-09-24", "island": "Porovnám zlomky",
       "goal": "Žák porovná dva zlomky se stejným i různým jmenovatelem a zdůvodní, který je větší.",
       "pupil": "Porovnám dva zlomky a řeknu, proč je jeden větší.", "mk": [3, "porovnavani", "myslenkove-postupy"],
       "criteria": [["Porovná zlomky se stejným jmenovatelem.", "Porovnám zlomky se stejným jmenovatelem."],
                    ["Převede zlomky na společného jmenovatele.", "Převedu zlomky na společného jmenovatele."],
                    ["Zdůvodní, proč je jeden zlomek větší.", "Vysvětlím, proč je zlomek větší."]]},
      {"title": "Sčítání zlomků", "month": "říjen", "taught": "2026-10-08", "island": "Sečtu zlomky",
       "goal": "Žák sečte dva zlomky s různým jmenovatelem a ověří výsledek obrázkem.",
       "pupil": "Sečtu dva zlomky a ověřím výsledek obrázkem.", "mk": [1, "provedeni", "myslenkove-postupy"],
       "criteria": [["Najde společného jmenovatele.", "Najdu společného jmenovatele."],
                    ["Sečte zlomky a výsledek zkrátí.", "Sečtu zlomky a výsledek zkrátím."],
                    ["Ověří výsledek obrázkem.", "Ověřím výsledek obrázkem."]]},
      {"title": "Zlomky v receptu", "month": "listopad", "taught": null, "island": "Použiji zlomky v receptu",
       "goal": "Žák upraví recept pro jiný počet porcí a rozhodne, jak zaokrouhlit množství surovin.",
       "pupil": "Upravím recept pro jiný počet porcí.", "mk": [4, "reseni-problemu", "myslenkove-postupy"],
       "criteria": [["Spočítá množství surovin pro nový počet porcí.", "Spočítám suroviny pro jiný počet porcí."],
                    ["Rozhodne, jak zaokrouhlit, a zdůvodní to.", "Rozhodnu, jak zaokrouhlit, a řeknu proč."],
                    ["Zkontroluje, že recept dává smysl.", "Zkontroluji, že recept dává smysl."]]}
    ]
  },
  {
    "class": "2.G (ukázka)", "grade": "ss-2", "subject": "Biologie", "scale": "eduvia", "topic": "Buňka",
    "pupils": [
      {"first": "Anna", "last": "Doležalová"},
      {"first": "David", "last": "Hájek"},
      {"first": "Eliška", "last": "Kolářová", "groups": ["nks"], "level": 1, "approach": "bezna_podpora", "needs": "Odpověď může ukázat písemně nebo na obrázku místo ústního projevu."},
      {"first": "Jan", "last": "Král"},
      {"first": "Tereza", "last": "Němcová"},
      {"first": "Vojtěch", "last": "Šimek", "gifted": true, "approach": "zvidavost"}
    ],
    "lessons": [
      {"title": "Stavba buňky", "month": "září", "taught": "2026-09-12", "island": "Popíšu stavbu buňky",
       "goal": "Student popíše stavbu rostlinné a živočišné buňky a přiřadí organelám jejich funkci.",
       "pupil": "Popíšu stavbu buňky a přiřadím organelám funkci.", "mk": [2, "integrace", "deklarativni-znalosti"],
       "criteria": [["Pojmenuje organely na schématu buňky.", "Pojmenuji organely na schématu."],
                    ["Přiřadí organelám jejich funkci.", "Přiřadím organelám funkci."],
                    ["Vysvětlí rozdíl mezi rostlinnou a živočišnou buňkou.", "Vysvětlím rozdíl mezi buňkami."]]},
      {"title": "Mikroskopování", "month": "říjen", "taught": "2026-10-03", "island": "Připravím a popíšu preparát",
       "goal": "Student připraví preparát cibulové pokožky, pozoruje ho mikroskopem a nákres porovná se schématem.",
       "pupil": "Připravím preparát a porovnám, co vidím, se schématem.", "mk": [4, "zkoumani", "psychomotoricke-dovednosti"],
       "criteria": [["Připraví preparát podle postupu.", "Připravím preparát podle postupu."],
                    ["Zaostří mikroskop a zakreslí, co vidí.", "Zaostřím a zakreslím, co vidím."],
                    ["Porovná nákres se schématem a popíše rozdíly.", "Porovnám nákres se schématem."]]},
      {"title": "Buněčné dělení", "month": "listopad", "taught": null, "island": "Vysvětlím buněčné dělení",
       "goal": "Student vysvětlí fáze mitózy a zdůvodní, proč je dělení pro organismus důležité.",
       "pupil": "Vysvětlím fáze buněčného dělení.", "mk": [3, "zobecnovani", "deklarativni-znalosti"],
       "criteria": [["Seřadí fáze mitózy.", "Seřadím fáze mitózy."],
                    ["Popíše, co se děje v každé fázi.", "Popíšu, co se děje v každé fázi."],
                    ["Zdůvodní význam dělení pro organismus.", "Vysvětlím, proč je dělení důležité."]]}
    ]
  }
]
$spec$;
  c jsonb;
  l jsonb;
  p jsonb;
  cr jsonb;
  v_subject uuid;
  v_class uuid;
  v_course uuid;
  v_lesson uuid;
  v_goal uuid;
  v_crit uuid;
  v_student uuid;
  v_ticket uuid;
  v_proof uuid;
  v_codes text[];
  v_pos int;
  v_ci int;
  v_h int;
  v_level text;
  v_pupils uuid[];
  v_crits uuid[];
  v_first_lessons uuid[] := '{}';
  seed_classes uuid[];
  seed_students uuid[];
  seed_lessons uuid[];
  seed_goals uuid[];
begin
  select id into t from auth.users where lower(email) = lower(trim(v_email));
  if t is null then
    raise exception 'Účet s e-mailem % neexistuje. Napište do v_email e-mail, kterým se přihlašujete.', v_email;
  end if;

  -- ── Úklid předchozí ukázky ──────────────────────────────────────────────
  select coalesce(array_agg(id), '{}') into seed_classes from public.classes where teacher_id = t and name like '% (ukázka)';
  select coalesce(array_agg(distinct student_id), '{}') into seed_students from public.class_students where class_id = any(seed_classes);
  select coalesce(array_agg(id), '{}') into seed_lessons from public.lessons where teacher_id = t and class_id = any(seed_classes);
  select coalesce(array_agg(distinct goal_id), '{}') into seed_goals from public.lesson_goals where lesson_id = any(seed_lessons);
  delete from public.proofs_of_learning where teacher_id = t and lesson_id = any(seed_lessons);
  delete from public.pending_items where teacher_id = t and (lesson_id = any(seed_lessons) or student_id = any(seed_students));
  delete from public.lessons where id = any(seed_lessons);
  delete from public.educational_goals where id = any(seed_goals);
  delete from public.students where teacher_id = t and id = any(seed_students);
  delete from public.courses where teacher_id = t and class_id = any(seed_classes);
  delete from public.classes where id = any(seed_classes);

  -- ── Třídy, žáci, plány, lekce ───────────────────────────────────────────
  for c in select * from jsonb_array_elements(spec) loop
    v_codes := case when c->>'scale' = 'eduvia' then array['D', 'C', 'BM', 'BP', 'A', 'Z'] else array['J', 'C', 'T', 'U'] end;

    select id into v_subject from public.subjects where teacher_id = t and name = c->>'subject' limit 1;
    if v_subject is null then
      insert into public.subjects (teacher_id, name) values (t, c->>'subject') returning id into v_subject;
    end if;
    insert into public.classes (teacher_id, name, grade) values (t, c->>'class', c->>'grade') returning id into v_class;
    insert into public.courses (teacher_id, class_id, subject_id, name, school_year, period)
    values (t, v_class, v_subject, (c->>'subject') || ' ' || split_part(c->>'class', ' ', 1), '2026/27', 'celý rok')
    returning id into v_course;

    v_pupils := '{}';
    for p in select * from jsonb_array_elements(c->'pupils') loop
      insert into public.students (teacher_id, first_name, last_name, support_groups, support_level, gifted, task_approach, needs_text)
      values (
        t, p->>'first', p->>'last',
        coalesce(array(select jsonb_array_elements_text(p->'groups')), '{}'),
        (p->>'level')::int,
        coalesce((p->>'gifted')::boolean, false),
        p->>'approach',
        p->>'needs'
      )
      returning id into v_student;
      insert into public.class_students (class_id, student_id) values (v_class, v_student);
      v_pupils := v_pupils || v_student;
    end loop;

    v_pos := 0;
    for l in select * from jsonb_array_elements(c->'lessons') loop
      v_pos := v_pos + 1;
      insert into public.educational_goals (teacher_id, class_id, subject_id, course_id, title, pupil_text, mk_level, mk_process, mk_dimension, success_criterion)
      values (t, v_class, v_subject, v_course, l->>'goal', l->>'pupil', (l->'mk'->>0)::int, l->'mk'->>1, l->'mk'->>2,
              'Splní alespoň dvě ze tří kritérií na úrovni „zvládá“.')
      returning id into v_goal;
      -- The home class and course place the lesson in the class (trigger lesson_into_home_class).
      insert into public.lessons (teacher_id, class_id, course_id, subject_id, title, topic, month, position, status, island_text, hours)
      values (t, v_class, v_course, v_subject, l->>'title', c->>'topic', l->>'month', v_pos, 'ready', l->>'island', 1)
      returning id into v_lesson;
      insert into public.lesson_goals (lesson_id, goal_id) values (v_lesson, v_goal);
      update public.lesson_classes
         set position = v_pos,
             status = case when l->>'taught' is null then 'planned' else 'taught' end,
             taught_on = (l->>'taught')::date
       where lesson_id = v_lesson and class_id = v_class;

      v_crits := '{}';
      v_ci := 0;
      for cr in select * from jsonb_array_elements(l->'criteria') loop
        v_ci := v_ci + 1;
        insert into public.evaluation_criteria (goal_id, description, teacher_text, pupil_text, position, sort_order, level_scale)
        values (v_goal, cr->>0, cr->>0, cr->>1, v_ci, v_ci - 1, c->>'scale')
        returning id into v_crit;
        v_crits := v_crits || v_crit;
      end loop;

      if l->>'taught' is not null then
        -- Levels for taught lessons: most pupils have one from the teacher (a
        -- few are missing, so the semafor shows "pár důkazů chybí"), many
        -- also have their own from the online propustka.
        foreach v_student in array v_pupils loop
          v_h := abs(hashtext(v_student::text || v_lesson::text));
          if v_h % 3 <> 0 then
            insert into public.exit_tickets (teacher_id, lesson_id, student_id, source, pupil_comment, submitted_at)
            values (t, v_lesson, v_student, 'self_qr',
                    case v_h % 4 when 0 then 'Co mi pomohlo: obrázek na tabuli' when 1 then 'Na čem chci ještě pracovat: zapsat to vlastními slovy' else '' end,
                    (l->>'taught')::date + time '10:40')
            returning id into v_ticket;
          else
            v_ticket := null;
          end if;
          v_ci := 0;
          foreach v_crit in array v_crits loop
            v_ci := v_ci + 1;
            v_h := abs(hashtext(v_student::text || v_crit::text));
            if v_h % 9 <> 0 then
              -- Mostly the upper half of the scale, sometimes lower.
              v_level := v_codes[greatest(1, array_length(v_codes, 1) - (v_h % 3) - case when v_h % 5 = 0 then 1 else 0 end)];
              insert into public.criterion_assessments (teacher_id, student_id, criterion_id, level, source, lesson_id, assessed_at, confirmed_by_teacher)
              values (t, v_student, v_crit, v_level, 'teacher', v_lesson, (l->>'taught')::date + time '14:00', true);
            end if;
            if v_ticket is not null then
              v_level := v_codes[greatest(1, array_length(v_codes, 1) - ((v_h / 7) % 3))];
              insert into public.criterion_assessments (teacher_id, student_id, criterion_id, level, source, lesson_id, exit_ticket_id, assessed_at)
              values (t, v_student, v_crit, v_level, 'self_qr', v_lesson, v_ticket, (l->>'taught')::date + time '10:40');
            end if;
          end loop;
        end loop;

        -- One note as a proof for the first two pupils.
        insert into public.proofs_of_learning (teacher_id, title, type, note, date, lesson_id)
        values (t, 'Poznámka z hodiny', 'text', 'Ve dvojici vysvětlili postup spolužákům a sami našli chybu v zápisu.', (l->>'taught')::date, v_lesson)
        returning id into v_proof;
        insert into public.proof_students (proof_id, student_id) values (v_proof, v_pupils[1]), (v_proof, v_pupils[2]);
        insert into public.proof_goals (proof_id, goal_id) values (v_proof, v_goal);
      else
        v_first_lessons := v_first_lessons || v_lesson;
      end if;
    end loop;
  end loop;

  -- ── Schválená individualizace: Tomáš (3.A, PO skupina spuch) v lekci Pozorujeme klíčení ──
  select s.id into v_student from public.students s
    join public.class_students cs on cs.student_id = s.id
    join public.classes k on k.id = cs.class_id
   where s.teacher_id = t and s.first_name = 'Tomáš' and k.name = '3.A (ukázka)';
  select l.id, lg.goal_id into v_lesson, v_goal from public.lessons l join public.lesson_goals lg on lg.lesson_id = l.id
   where l.teacher_id = t and l.title = 'Pozorujeme klíčení' and l.id = any(v_first_lessons);
  insert into public.lesson_individualizations (teacher_id, lesson_id, student_id, goal_pupil, criteria, support_notes, approved_at)
  select t, v_lesson, v_student,
         'Každý den nakreslím, jak semínko klíčí.',
         jsonb_agg(jsonb_build_object(
           'criterion_id', ec.id,
           'teacher_text', ec.teacher_text,
           'pupil_text', case ec.position when 1 then 'Nakreslím, co si myslím, že se stane.' when 2 then 'Každý den nakreslím semínko.' else 'Ukážu, co se změnilo.' end,
           'scale_texts', '{}'::jsonb,
           'reason', 'Kresba místo psaní snižuje nároky na zápis.'
         ) order by ec.position),
         E'- Zadání dejte i písemně s obrázkem.\n- Počítejte s delším časem na zápis.\n- Pozorování může zaznamenat kresbou.',
         now()
    from public.evaluation_criteria ec where ec.goal_id = v_goal;

  -- ── Jedna položka ve frontě Ke schválení: propustka bez QR (7.B, Sčítání zlomků) ──
  select l.id, l.class_id into v_lesson, v_class from public.lessons l
    join public.classes k on k.id = l.class_id
   where l.teacher_id = t and l.title = 'Sčítání zlomků' and k.name = '7.B (ukázka)';
  insert into public.pending_items (teacher_id, kind, source, payload, lesson_id, class_id, needs_review)
  select t, 'propustka', 'self_paper',
         jsonb_build_object(
           'levels', jsonb_object_agg(ec.id, case ec.position when 1 then 'T' when 2 then 'C' else null end),
           'pupil_comment', 'Co mi pomohlo: obrázek s pizzou',
           'unclear', 'kritérium 3 – nic nezaškrtnuto',
           'read_name', 'Petr K.'
         ),
         v_lesson, v_class, true
    from public.lesson_goals lg join public.evaluation_criteria ec on ec.goal_id = lg.goal_id
   where lg.lesson_id = v_lesson;

  raise notice 'Hotovo: třídy 3.A, 7.B a 2.G (ukázka) jsou připravené.';
end $$;
