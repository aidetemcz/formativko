import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { BuddyComposer } from "@/components/buddy/BuddyComposer";
import { BuddyText } from "@/components/buddy/BuddyText";
import { HitList } from "@/components/buddy/HitList";
import { ProposalCard } from "@/components/buddy/ProposalCard";
import { PlanAttachmentCard } from "@/components/buddy/PlanAttachment";
import { SkillMenu } from "@/components/buddy/SkillMenu";
import { SKILLS, parseSkill, withSkill, type SkillId } from "@/lib/skills";
import { usePlanAttachment } from "@/hooks/usePlanAttachment";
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
import type { DraftSaveResult } from "@/hooks/useBuddy";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useProfile } from "@/hooks/useProfile";
import { CONTEXT_LABELS, type BuddyContext, type BuddyMessageData, type Proposal } from "@/lib/buddy";
import { greeting, vocative } from "@/lib/greeting";
import expertImage from "@/assets/expert.svg";
import { depseudonymizeAll } from "@/lib/pseudonym";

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
  asistent_tematicky_plan: "Asistent pro tematický plán skládá plán z výstupů RVP…",
  najdi_metody: "Vybírám metody z katalogu…",
  potreby_zaka: "Dívám se na potřeby žáka…",
  katalog_skupiny: "Čtu Katalog podpůrných opatření…",
  metoda: "Čtu metodu v katalogu…",
  prirucka: "Hledám v příručce aktivizační výuky…",
  asistent_napady_lekce: "Tiny pomocníci vymýšlejí nápady na lekci.",
  asistent_lekce: "Tiny pomocníci připravují návrh lekce. Prosí Vás o strpení.",
  asistent_cil: "Asistent pro výukové cíle formuluje cíl…",
  asistent_kriteria: "Asistent pro kritéria hodnocení píše kritérium a škálu…",
  asistent_prubeh_hodiny: "Asistent pro průběh hodiny plánuje hodinu…",
  asistent_zpetna_vazba: "Asistent pro slovní hodnocení píše zpětnou vazbu z portfolia…",
  asistent_radce: "Rádce pro slovní hodnocení čte text…",
  start_lesson_plan: "Připravuji generátor lekcí…",
  propose_lesson_update: "Připravuji návrh úpravy…",
  propose_lesson_create: "Připravuji návrh lekce…",
  propose_plan_update: "Připravuji návrh plánu…",
};

/** The teacher's message, without the skill mention at its start (the chip lives only in the field). */
/** What saving a lesson worked out in the chat filled in, for the toast. */
function draftSavedText(r: DraftSaveResult): string {
  if (!r.goal) return "Výstup z RVP, cíl a kritérium se nepodařilo doplnit. Doplníte je v lekci v části Cíl a kritérium hodnocení.";
  if (!r.criteria) return "Cíl je v lekci. Kritérium se nepodařilo napsat, doplníte ho v lekci tlačítkem pro návrh kritérií.";
  const individual = r.individualized
    ? ` Pro ${r.individualized} ${r.individualized === 1 ? "žáka" : "žáků"} s podporou čeká návrh individualizace ke schválení.`
    : "";
  return `Průběh hodiny, výstup z RVP, cíl a kritérium se škálou najdete v lekci.${individual}`;
}

function UserText({ text }: { text: string }) {
  return <>{parseSkill(text).text}</>;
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
  // The skill picked in the field (plus or "@lekce"); it stays until the teacher removes it.
  const [skill, setSkill] = useState<SkillId | null>(null);
  // Tiny may move the conversation to another skill (the advisor drafting a lesson); the chip follows.
  const chat = useBuddyChat({ onConversation: openConversation, onSkill: (id) => setSkill(id) });
  const { data: conversations = [] } = useBuddyConversations();
  const { data: current } = useBuddyConversation(conversationId);
  const removeConversation = useDeleteConversation();
  const saveProposal = useSaveProposal();
  const discardProposal = useDiscardProposal();
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingStep, setSavingStep] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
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


  const plan = usePlanAttachment();
  const send = (text: string) => chat.send(text, conversationId, conversationId ? null : context);

  // A page can open Tiny with a skill and a first message (the lesson's
  // "Navrhnout průběh hodiny"): the conversation starts at once, as if typed.
  const started = useRef(false);
  useEffect(() => {
    const state = location.state as { buddyContext?: BuddyContext; buddySkill?: SkillId; buddyStart?: string } | null;
    if (started.current || conversationId || !state?.buddyStart) return;
    started.current = true;
    if (state.buddySkill) setSkill(state.buddySkill);
    chat.send(withSkill(state.buddySkill ?? null, state.buddyStart), null, state.buddyContext ?? null);
    navigate(".", { replace: true, state: null });
  }, [location.state, conversationId, chat, navigate]);

  const save = async (messageId: string | null, proposal: Proposal) => {
    setSavingId(proposal.id);
    let draft: DraftSaveResult | null = null;
    try {
      const lessonId = await saveProposal.mutateAsync({
        messageId,
        proposal,
        onStep: setSavingStep,
        onDraftSaved: (r) => (draft = r),
      });
      toast({
        title: proposal.type === "lesson_draft" ? "Lekce uložena" : "Uloženo",
        description: draft ? draftSavedText(draft) : lessonId ? "Změnu najdete v lekci a vrátíte ji v historii změn." : undefined,
      });
      if (proposal.type === "lesson_draft" && lessonId) navigate(`/lekce/${lessonId}`);
    } catch (e) {
      toast({ title: "Nepodařilo se uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSavingId(null);
      setSavingStep(null);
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
            savingStep={savingId === p.id ? savingStep : null}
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
    const startSkill = (id: SkillId) => {
      setSkill(id);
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
              placeholder="Zeptejte se Tiny na cokoliv nebo vyvolejte dovednost přes zavináč. Žáka, lekci nebo třídu najdete lupou."
              skill={skill}
              onSkillChange={setSkill}
              tools={
                <SkillMenu
                  onPick={pickSkill}
                  onPicked={focusField}
                  onFile={plan.attach}
                  reading={plan.reading}
                  skillActive={!!skill}
                  onClearSkill={() => setSkill(null)}
                  fileActive={!!plan.attached}
                  onClearFile={plan.clear}
                />
              }
            />
            {plan.attached && (
              <div className="mt-3">
                <PlanAttachmentCard fileName={plan.attached.fileName} source={plan.attached.source} onClose={plan.clear} />
              </div>
            )}
          </div>

            {/* The skills under the field, two columns; a card picks the skill in the field (teacher's decision 9. 12. 2026). */}
            <section aria-labelledby="dovednosti">
              <h2 id="dovednosti" className="mb-5 text-small uppercase tracking-[0.12em] text-muted-foreground">
                Dovednosti
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {SKILLS.filter((x) => x.ready).map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => startSkill(x.id)}
                    disabled={chat.sending}
                    aria-pressed={skill === x.id}
                    className="flex items-start gap-3 rounded-2xl bg-card p-5 text-left shadow-sm shadow-foreground/[0.03] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                  >
                    <span className="space-y-0.5">
                      <span className="block font-normal">{x.label}</span>
                      <span className="block text-sm leading-snug text-muted-foreground">{x.hint}</span>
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
                        <span className="shrink-0 text-xs text-subtle">{when(c.updated_at)}</span>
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
      {/* The column is exactly the window: messages scroll inside it, the field stays put at the bottom. */}
      <div className="mx-auto -mb-24 flex h-[calc(100dvh-4rem)] max-w-3xl flex-col md:h-[calc(100dvh-1.5rem)]">
        <div className="-mr-3 flex-1 space-y-8 overflow-y-auto pr-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto max-w-[85%] rounded-2xl bg-secondary px-4 py-2.5 text-[0.9375rem]">
                <UserText text={show(m.content)} />
              </div>
            ) : (
              <div key={m.id}>
                <BuddyText text={show(m.content)} />
                {renderExtras(m.data ?? {}, m.id)}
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
                      {TOOL_LABELS[pending.data.tools?.[pending.data.tools.length - 1] ?? ""] ?? "Tiny přemýšlí…"}
                    </p>
                  )
                )}
                {renderExtras(pending.data, null)}
                {/* The text is there, but the answer is not finished yet (a proposal, saving the conversation). */}
                {chat.sending && pending.answer && !pending.error && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" role="status">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Tiny ještě dokončuje odpověď…
                  </p>
                )}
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

        <div className="shrink-0 pb-4 pt-4">
          {chat.outdated && (
            <p className="mb-3 flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
              Tiny má novou verzi. Aby se odpovědi ukázaly celé, obnovte stránku.
              <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
                Obnovit stránku
              </Button>
            </p>
          )}
          <BuddyComposer
            id={FIELD_ID}
            minRows={3}
            sending={chat.sending}
            onSend={send}
            placeholder="Napište Tinymu…"
            skill={skill}
            onSkillChange={setSkill}
            tools={<SkillMenu onPick={pickSkill} onPicked={focusField} skillActive={!!skill} onClearSkill={() => setSkill(null)} />}
          />
          <p className="mt-3 text-center text-xs text-subtle">Tiny je AI a může dělat chyby. Žáky vidí pouze pod přezdívkou.</p>
        </div>
      </div>
    </AppLayout>
  );
}
