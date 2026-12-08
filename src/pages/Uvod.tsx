import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, BookmarkPlus, CalendarRange, Inbox, Lightbulb, ListChecks, Loader2, MessageSquare, Plus, Trash2, type LucideIcon } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { BuddyComposer } from "@/components/buddy/BuddyComposer";
import { BuddyText } from "@/components/buddy/BuddyText";
import { HitList } from "@/components/buddy/HitList";
import { ProposalCard } from "@/components/buddy/ProposalCard";
import { AttachPlanButton, PlanAttachmentCard } from "@/components/buddy/PlanAttachment";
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
import eliImage from "@/assets/Eli.svg";
import { depseudonymizeAll } from "@/lib/pseudonym";

/** Quick starts under the field (zadání v3 kap. 5.6): open a page, ask Buddy, or start a question. */
interface QuickStart {
  icon: LucideIcon;
  title: string;
  text: string;
  to?: string;
  ask?: string;
  prefill?: string;
}
const QUICK_STARTS: QuickStart[] = [
  { icon: CalendarRange, title: "Naplánovat lekce z TP", text: "Nahrajte tematický plán nebo ŠVP a Buddy z něj připraví lekce.", to: "/lekce/novy-plan" },
  { icon: Lightbulb, title: "Navrhnout lekci", text: "Cíl a průběh hodiny k výstupu RVP. Kritéria až po uložení.", prefill: "Navrhni mi lekci na 45 minut pro " },
  { icon: ListChecks, title: "Kdo mi chybí k hodnocení?", text: "Žáci a kritéria probraných lekcí, kde ještě chybí vaše úroveň.", ask: "Kdo mi chybí k hodnocení?" },
  { icon: Inbox, title: "Co čeká na schválení?", text: "Propustky, skeny, hlasové poznámky a fotky od žáků.", ask: "Co čeká na schválení?" },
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
  const [showAll, setShowAll] = useState(false);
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
    const recent = showAll ? conversations : conversations.slice(0, RECENT_COUNT);
    const quick = (q: QuickStart) => {
      if (q.to) return navigate(q.to);
      if (q.ask) return send(q.ask);
      setDraft(q.prefill ?? "");
      requestAnimationFrame(() => {
        const el = document.getElementById(FIELD_ID) as HTMLTextAreaElement | null;
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
    };
    return (
      <AppLayout>
        <div className="mx-auto max-w-5xl space-y-8 pb-6">
          <section className="grid items-center gap-6 rounded-3xl bg-card p-6 shadow-sm shadow-foreground/[0.03] md:grid-cols-[1fr_auto] md:p-8">
            <div className="min-w-0">
              <h1 className="text-3xl font-light md:text-4xl">
                {hello}
                {displayName ? `, ${vocative(displayName)}` : ""}!
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Zeptejte se Buddyho na lekci, třídu nebo žáka, nebo rovnou hledejte. Žáky vidí jen pod přezdívkou.
              </p>
              <div className="mt-5">
                <BuddyComposer
                  id={FIELD_ID}
                  minRows={2}
                  withSearch
                  hitsPlacement="below"
                  autoFocus
                  sending={chat.sending}
                  context={context}
                  onRemoveContext={() => setContext(null)}
                  value={draft}
                  onValueChange={setDraft}
                  onSend={send}
                  placeholder="S čím vám mám pomoct? Nebo hledejte žáka, lekci, třídu…"
                  tools={<AttachPlanButton reading={plan.reading} onFile={plan.attach} />}
                />
              </div>
              {plan.attached && (
                <div className="mt-3">
                  <PlanAttachmentCard fileName={plan.attached.fileName} source={plan.attached.source} onClose={plan.clear} />
                </div>
              )}
            </div>
            <img src={eliImage} alt="" className="hidden h-36 w-auto md:block" />
          </section>

            <section aria-labelledby="rychly-start">
              <h2 id="rychly-start" className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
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
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                      <q.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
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
                <h2 id="nedavne" className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Nedávné konverzace
                </h2>
                <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl bg-card shadow-sm shadow-foreground/[0.03]">
                  {recent.map((c) => (
                    <li key={c.id} className="group flex items-center gap-2 pr-2">
                      <Link to={`/?konverzace=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-sm hover:bg-accent/40">
                        <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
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
                        className="h-8 w-8 opacity-0 group-hover:opacity-100 focus:opacity-100"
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
                  <Button variant="ghost" size="sm" className="mt-2 text-muted-foreground" onClick={() => setShowAll((v) => !v)}>
                    {showAll ? "Zobrazit méně" : `Zobrazit všechny (${conversations.length})`}
                  </Button>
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
                {show(m.content)}
              </div>
            ) : (
              <div key={m.id}>
                <BuddyText text={show(m.content)} />
                {renderExtras(m.data ?? {}, m.id)}
                {m.content.length > 200 && (
                  <Button variant="ghost" size="sm" className="mt-1 text-muted-foreground" onClick={() => setSaveToLesson(show(m.content))}>
                    <BookmarkPlus />
                    Uložit do lekce
                  </Button>
                )}
              </div>
            ),
          )}

          {pending && (
            <>
              {/* Once the conversation reloads, the question is already among the stored messages. */}
              {!messages.some((m) => m.role === "user" && m.content.trim() === pending.sent.trim()) && (
                <div className="ml-auto max-w-[85%] rounded-2xl bg-secondary px-4 py-2.5 text-[0.9375rem]">{pending.question}</div>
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
          <BuddyComposer minRows={3} sending={chat.sending} onSend={send} placeholder="Napište Buddymu…" />
          <p className="mt-1.5 text-center text-xs text-muted-foreground">
            Buddy vidí žáky jen pod přezdívkou. Změny ukáže jako návrh a uloží je, až je potvrdíte.
          </p>
        </div>
      </div>
      <SaveToLessonDialog open={!!saveToLesson} onOpenChange={(o) => !o && setSaveToLesson(null)} text={saveToLesson ?? ""} />
    </AppLayout>
  );
}
