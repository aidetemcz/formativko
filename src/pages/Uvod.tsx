import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, BookmarkPlus, Check, Copy, Loader2, Plus, Printer, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { BuddyComposer } from "@/components/buddy/BuddyComposer";
import { BuddyText } from "@/components/buddy/BuddyText";
import { HitList } from "@/components/buddy/HitList";
import { ProposalCard } from "@/components/buddy/ProposalCard";
import { PlanAttachmentCard } from "@/components/buddy/PlanAttachment";
import { SkillMenu } from "@/components/buddy/SkillMenu";
import { parseSkill, type SkillId } from "@/lib/skills";
import { usePlanAttachment } from "@/hooks/usePlanAttachment";
import { SaveToLessonDialog } from "@/components/buddy/SaveToLessonDialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  useBuddyConversation,
  useBuddyConversations,
  useDeleteConversation,
  useDiscardProposal,
  useSaveProposal,
} from "@/hooks/useBuddy";
import { useBuddyChat } from "@/hooks/useBuddyChat";
import { CriteriaLaterError } from "@/hooks/useBuddy";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useProfile } from "@/hooks/useProfile";
import { CONTEXT_LABELS, type BuddyContext, type BuddyMessageData, type Proposal } from "@/lib/buddy";
import { greeting, vocative } from "@/lib/greeting";
import expertImage from "@/assets/expert.svg";
import { depseudonymizeAll } from "@/lib/pseudonym";

/** Quick starts under the field (zadání v3 kap. 5.6): open a page, ask Buddy, or start a question. */
interface QuickStart {
  title: string;
  text: string;
  to?: string;
  ask?: string;
  prefill?: string;
  /** The skill the card picks in the field. */
  skill?: SkillId;
}
const QUICK_STARTS: QuickStart[] = [
  { title: "Naplánovat lekce z TP", text: "Nahrajte tematický plán nebo ŠVP a Buddy z něj připraví lekce.", to: "/lekce/novy-plan" },
  { title: "Navrhnout lekci", text: "Cíl a průběh hodiny k výstupu RVP. Kritéria až po uložení.", prefill: "Navrhni mi lekci na 45 minut pro ", skill: "lekce" },
  { title: "Kdo mi chybí k hodnocení?", text: "Žáci a kritéria probraných lekcí, kde ještě chybí vaše úroveň.", ask: "Kdo mi chybí k hodnocení?" },
  { title: "Co čeká na schválení?", text: "Propustky, skeny, hlasové poznámky a fotky od žáků.", ask: "Co čeká na schválení?" },
];
const RECENT_COUNT = 5;
const FIELD_ID = "buddy-field";

const TOOL_LABELS: Record<string, string> = {
  search: "Hledám v aplikaci…",
  list_plans: "Procházím plány…",
  list_classes: "Procházím třídy…",
  get_plan: "Čtu plán…",
  get_lesson: "Čtu lekci…",
  get_class_levels: "Dívám se na úrovně třídy…",
  get_methodology: "Hledám v metodice…",
  get_rvp: "Hledám v RVP…",
  asistent_tematicky_plan: "Asistent 07 skládá tematický plán z výstupů RVP…",
  najdi_metody: "Vybírám metody z katalogu…",
  potreby_zaka: "Dívám se na potřeby žáka…",
  katalog_skupiny: "Čtu Katalog podpůrných opatření…",
  metoda: "Čtu metodu v katalogu…",
  prirucka: "Hledám v příručce aktivizační výuky…",
  asistent_lekce: "Asistenti připravují návrh lekce: cíl a průběh hodiny. Kritéria a škálu napíšou až po uložení…",
  asistent_cil: "Asistent 01 formuluje cíl…",
  asistent_kriteria: "Asistenti 02 a 03 píšou kritéria a škálu…",
  asistent_prubeh_hodiny: "Asistent 06 plánuje průběh hodiny…",
  asistent_zpetna_vazba: "Asistent 04 píše zpětnou vazbu z portfolia…",
  asistent_radce: "Rádce čte text…",
  start_lesson_plan: "Připravuji generátor lekcí…",
  propose_lesson_update: "Připravuji návrh úpravy…",
  propose_lesson_create: "Připravuji návrh lekce…",
  propose_plan_update: "Připravuji návrh plánu…",
};

/**
 * Prints one answer (a worksheet from @individualizace, say) on light paper:
 * everything else is hidden while the dialog is open (`[data-printing]` in index.css).
 */
function printAnswer(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add("print-only", "theme-light");
  document.body.setAttribute("data-printing", "1");
  const cleanup = () => {
    el.classList.remove("print-only", "theme-light");
    document.body.removeAttribute("data-printing");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

/** Copy and print under a longer answer, as in the Katalog PO assistant. */
function AnswerActions({ id, text }: { id: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="mt-1 text-muted-foreground"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* the browser did not allow it */
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Zkopírováno" : "Kopírovat"}
      </Button>
      <Button variant="ghost" size="sm" className="mt-1 text-muted-foreground" onClick={() => printAnswer(id)}>
        <Printer />
        Vytisknout
      </Button>
    </>
  );
}

/** The teacher's message; a skill at its start shows as a chip. */
function UserText({ text }: { text: string }) {
  const { skill, text: rest } = parseSkill(text);
  if (!skill) return <>{text}</>;
  return (
    <>
      <span className="mr-1.5 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">@{skill.id}</span>
      {rest}
    </>
  );
}

function when(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "dnes";
  if (days === 1) return "včera";
  return d.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });
}

/**
 * The welcome page with TinyBuddy (zadání kap. 5). Without a conversation it
 * greets the teacher, offers the field with direct search results, quick
 * suggestions and earlier conversations; `?konverzace=` shows one
 * conversation, where Buddy's answers stream in.
 */
export default function Uvod() {
  usePageTitle("Úvod");
  const { displayName } = useProfile();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const conversationId = params.get("konverzace");

  const [context, setContext] = useState<BuddyContext | null>(
    (location.state as { buddyContext?: BuddyContext } | null)?.buddyContext ?? null,
  );
  useEffect(() => {
    const incoming = (location.state as { buddyContext?: BuddyContext } | null)?.buddyContext;
    if (incoming) setContext(incoming);
  }, [location.state]);

  const openConversation = useCallback(
    (id: string) => setParams({ konverzace: id }, { replace: false }),
    [setParams],
  );
  const chat = useBuddyChat({ onConversation: openConversation });
  const { data: conversations = [] } = useBuddyConversations();
  const { data: current } = useBuddyConversation(conversationId);
  const removeConversation = useDeleteConversation();
  const saveProposal = useSaveProposal();
  const discardProposal = useDiscardProposal();
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveToLesson, setSaveToLesson] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // The skill picked in the field (plus or "@lekce"); it stays until the teacher removes it.
  const [skill, setSkill] = useState<SkillId | null>(null);
  const focusField = () =>
    requestAnimationFrame(() => {
      const el = document.getElementById(FIELD_ID) as HTMLTextAreaElement | null;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  const pickSkill = (id: SkillId) => setSkill(id);
  const bottom = useRef<HTMLDivElement>(null);

  const people = chat.students;
  const show = useCallback((text: string) => depseudonymizeAll(text, people), [people]);

  // Leaving a conversation for the home page forgets an unfinished answer.
  const { reset } = chat;
  useEffect(() => {
    if (!conversationId) reset();
  }, [conversationId, reset]);

  const messages = useMemo(() => current?.messages ?? [], [current]);
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages.length, chat.pending?.answer, chat.pending?.data.proposals?.length]);

  const conversationContext = current?.conversation?.context && "kind" in current.conversation.context ? current.conversation.context : null;

  const plan = usePlanAttachment();
  const send = (text: string) => chat.send(text, conversationId, conversationId ? null : context);

  const save = async (messageId: string | null, proposal: Proposal) => {
    setSavingId(proposal.id);
    try {
      const lessonId = await saveProposal.mutateAsync({ messageId, proposal });
      toast({
        title: proposal.type === "lesson_draft" ? "Lekce uložena" : "Uloženo",
        description:
          proposal.type === "lesson_draft"
            ? "Cíl, průběh hodiny, kritéria a škálu pro žáky najdete v lekci."
            : lessonId
              ? "Změnu najdete v lekci a vrátíte ji v historii změn."
              : undefined,
      });
      if (proposal.type === "lesson_draft" && lessonId) navigate(`/lekce/${lessonId}`);
    } catch (e) {
      if (e instanceof CriteriaLaterError) {
        toast({ title: "Lekce uložena", description: e.message });
        navigate(`/lekce/${e.lessonId}`);
        return;
      }
      toast({ title: "Nepodařilo se uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSavingId(null);
    }
  };

  const renderExtras = (data: BuddyMessageData, messageId: string | null) => (
    <>
      {(data.results?.length ?? 0) > 0 && <HitList hits={data.results!} compact className="mt-2" />}
      {(data.proposals ?? []).map((p) => (
        <div key={p.id} className="mt-3">
          <ProposalCard
            proposal={p}
            saving={savingId === p.id || !messageId}
            onSave={() => save(messageId, p)}
            onDiscard={() => messageId && discardProposal.mutate({ messageId, proposalId: p.id })}
          />
        </div>
      ))}
    </>
  );

  // ─── Home ──────────────────────────────────────────────────────────────────
  if (!conversationId) {
    const hello = greeting(new Date().getHours());
    const recent = conversations.slice(0, RECENT_COUNT);
    const quick = (q: QuickStart) => {
      if (q.to) return navigate(q.to);
      if (q.ask) return send(q.ask);
      setDraft(q.prefill ?? "");
      if (q.skill) setSkill(q.skill);
      focusField();
    };
    return (
      <AppLayout>
        <div className="mx-auto max-w-5xl space-y-12 pb-6">
          {/* As in the Figma home: the creature on the left, the greeting beside it, both above the field. */}
          <header className="flex items-center gap-6 pt-6 md:pt-10">
            <img src={expertImage} alt="" className="relative -top-6 h-28 w-auto shrink-0 md:h-36" />
            <div className="min-w-0">
              <h1 className="text-3xl font-light md:text-[2.125rem] md:leading-tight">
                {hello}
                {displayName ? `, ${vocative(displayName)}` : ""}!
              </h1>
              <p className="mt-2 text-h3 text-muted-foreground">Jak vám mohu dnes pomoci?</p>
            </div>
          </header>

          <div>
            <BuddyComposer
              id={FIELD_ID}
              variant="outline"
              minRows={2}
              withSearch
              hitsPlacement="below"
              sending={chat.sending}
              context={context}
              onRemoveContext={() => setContext(null)}
              value={draft}
              onValueChange={setDraft}
              onSend={send}
              placeholder="Na co se chcete zeptat? Hledejte žáka, lekci nebo třídu, nebo se zeptejte Buddyho. Žáky vidí jen pod přezdívkou."
              skill={skill}
              onSkillChange={setSkill}
              tools={<SkillMenu onPick={pickSkill} onPicked={focusField} onFile={plan.attach} reading={plan.reading} />}
            />
            {plan.attached && (
              <div className="mt-3">
                <PlanAttachmentCard fileName={plan.attached.fileName} source={plan.attached.source} onClose={plan.clear} />
              </div>
            )}
          </div>

            <section aria-labelledby="rychly-start">
              <h2 id="rychly-start" className="mb-5 text-small uppercase tracking-[0.12em] text-muted-foreground">
                Rychlý start
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {QUICK_STARTS.map((q) => (
                  <button
                    key={q.title}
                    type="button"
                    onClick={() => quick(q)}
                    disabled={chat.sending}
                    className="flex items-start gap-3 rounded-2xl bg-card p-5 text-left shadow-sm shadow-foreground/[0.03] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                  >
                    <span className="space-y-0.5">
                      <span className="block font-normal">{q.title}</span>
                      <span className="block text-sm leading-snug text-muted-foreground">{q.text}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {conversations.length > 0 && (
              <section aria-labelledby="nedavne">
                <h2 id="nedavne" className="mb-5 text-small uppercase tracking-[0.12em] text-muted-foreground">
                  Nedávné konverzace
                </h2>
                {/* A plain list aligned with its heading, titles in a quiet violet. */}
                <ul className="space-y-0.5">
                  {recent.map((c) => (
                    <li key={c.id} className="group flex items-center gap-2">
                      <Link to={`/?konverzace=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-p text-subtle hover:text-foreground">
                        <span className="min-w-0 flex-1 truncate">
                          {show(c.title) || "Konverzace"}
                          {"kind" in c.context && (
                            <span className="text-muted-foreground">
                              {" "}
                              · {CONTEXT_LABELS[c.context.kind]} {show(c.context.label)}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{when(c.updated_at)}</span>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="-my-0.5 h-6 w-6 opacity-0 group-hover:opacity-100 focus:opacity-100"
                        title="Smazat konverzaci"
                        aria-label="Smazat konverzaci"
                        onClick={() => removeConversation.mutate(c.id)}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
                {conversations.length > RECENT_COUNT && (
                  <Link to="/konverzace" className="mt-3 inline-block text-sm text-muted-foreground hover:text-foreground">
                    Zobrazit všechny
                  </Link>
                )}
              </section>
            )}
        </div>
      </AppLayout>
    );
  }

  // ─── Conversation ──────────────────────────────────────────────────────────
  const pending = chat.pending;
  return (
    <AppLayout>
      <div className="mx-auto flex min-h-[calc(100vh-7rem)] max-w-3xl flex-col">
        <div className="mb-4 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {current?.conversation ? show(current.conversation.title) : ""}
            {conversationContext && ` · ${CONTEXT_LABELS[conversationContext.kind]} ${show(conversationContext.label)}`}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setContext(null);
              navigate("/");
            }}
          >
            <Plus />
            Nová konverzace
          </Button>
        </div>

        <div className="flex-1 space-y-5">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto max-w-[85%] rounded-2xl bg-secondary px-4 py-2.5 text-[0.9375rem]">
                <UserText text={show(m.content)} />
              </div>
            ) : (
              <div key={m.id}>
                <div id={`odpoved-${m.id}`} className="rounded-xl">
                  <BuddyText text={show(m.content)} />
                </div>
                {renderExtras(m.data ?? {}, m.id)}
                {m.content.length > 200 && (
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" className="mt-1 text-muted-foreground" onClick={() => setSaveToLesson(show(m.content))}>
                      <BookmarkPlus />
                      Uložit do lekce
                    </Button>
                    <AnswerActions id={`odpoved-${m.id}`} text={show(m.content)} />
                  </div>
                )}
              </div>
            ),
          )}

          {pending && (
            <>
              {/* Once the conversation reloads, the question is already among the stored messages. */}
              {!messages.some((m) => m.role === "user" && m.content.trim() === pending.sent.trim()) && (
                <div className="ml-auto max-w-[85%] rounded-2xl bg-secondary px-4 py-2.5 text-[0.9375rem]"><UserText text={pending.question} /></div>
              )}
              <div>
                {pending.answer ? (
                  <BuddyText text={show(pending.answer)} />
                ) : (
                  !pending.error && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {TOOL_LABELS[pending.data.tools?.[pending.data.tools.length - 1] ?? ""] ?? "Buddy přemýšlí…"}
                    </p>
                  )
                )}
                {renderExtras(pending.data, null)}
                {pending.error && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-destructive">
                    <AlertCircle className="h-4 w-4" />
                    {pending.error}
                  </p>
                )}
              </div>
            </>
          )}
          <div ref={bottom} />
        </div>

        <div className="sticky bottom-0 mt-6 bg-background pb-2 pt-2">
          <BuddyComposer
            id={FIELD_ID}
            minRows={3}
            sending={chat.sending}
            onSend={send}
            placeholder="Napište Buddymu…"
            skill={skill}
            onSkillChange={setSkill}
            tools={<SkillMenu onPick={pickSkill} onPicked={focusField} />}
          />
          <p className="mt-1.5 text-center text-xs text-muted-foreground">
            Buddy vidí žáky jen pod přezdívkou. Změny ukáže jako návrh a uloží je, až je potvrdíte.
          </p>
        </div>
      </div>
      <SaveToLessonDialog open={!!saveToLesson} onOpenChange={(o) => !o && setSaveToLesson(null)} text={saveToLesson ?? ""} />
    </AppLayout>
  );
}
