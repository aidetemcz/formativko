import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, FileUp, Inbox, Loader2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { PaperUploadDialog } from "@/components/paper/PaperUploadDialog";
import { useToast } from "@/hooks/use-toast";
import { useClassPupils } from "@/hooks/usePrint";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import {
  useApprovePending,
  useDiscardPending,
  usePendingItems,
  type PendingItem,
  type PendingLesson,
} from "@/hooks/usePendingItems";
import { getScale } from "@/constants/scales";
import { depseudonymizeAll } from "@/lib/pseudonym";
import { PENDING_KIND_LABELS, pupilsOf, type FotoPayload, type HlasPayload, type KnihaPayload, type PropustkaPayload, type SkenPayload } from "@/lib/pending";


const NONE = "none";

function Preview({ path, label, audio }: { path: string | null; label: string; audio?: boolean }) {
  const { data: url } = useSignedUrl("proof-files", path);
  if (!path) return null;
  if (audio) return url ? <audio controls src={url} className="w-full sm:w-60" aria-label={label} /> : null;
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0">
      <img src={url} alt={label} className="h-40 w-full rounded-lg border object-contain sm:w-32" />
    </a>
  ) : (
    <div className="h-40 w-full rounded-lg bg-muted sm:w-32" />
  );
}

/** The steps of one criterion as buttons; clicking the chosen one clears it. */
function LevelPicker({
  criterion,
  value,
  onChange,
  index,
}: {
  criterion: { id: string; text: string; level_scale: string };
  value: string | null;
  onChange: (v: string | null) => void;
  index: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="min-w-0 flex-1" title={criterion.text}>
        {index + 1}. {criterion.text}
      </span>
      <div className="flex gap-1" role="radiogroup" aria-label={`Kritérium ${index + 1}`}>
        {getScale(criterion.level_scale).levels.map((l) => {
          const on = value === l.code;
          return (
            <Button
              key={l.code}
              type="button"
              size="sm"
              variant={on ? "default" : "outline"}
              className="h-8 min-w-8 px-1.5"
              role="radio"
              aria-checked={on}
              aria-label={l.label}
              onClick={() => onChange(on ? null : l.code)}
            >
              {l.letter}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function PupilPicker({ item, onChange }: { item: PendingItem; onChange: (id: string | null) => void }) {
  const { data: pupils = [] } = useClassPupils(item.class_id);
  return (
    <Select value={item.student_id ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger className="w-60" aria-label="Žák">
        <SelectValue placeholder="Vyberte žáka" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Vyberte žáka</SelectItem>
        {item.student_id && !pupils.some((p) => p.id === item.student_id) && item.students && (
          <SelectItem value={item.student_id}>
            {item.students.first_name} {item.students.last_name}
          </SelectItem>
        )}
        {pupils.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.first_name} {p.last_name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A voice note: the pupils it is about (several possible), the transcript with
 * names back for the teacher, the criterion and — only if said — the level.
 */
function VoiceEditor({ item, lesson, onChange }: { item: PendingItem; lesson: PendingLesson | undefined; onChange: (item: PendingItem) => void }) {
  const { data: pupils = [] } = useClassPupils(item.class_id);
  const p = item.payload as HlasPayload;
  const set = (change: Partial<HlasPayload>) => onChange({ ...item, payload: { ...p, ...change } });
  const criterion = lesson?.criteria.find((c) => c.id === p.criterion_id);
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-x-3 gap-y-1.5" role="group" aria-label="Žáci">
        {pupils.map((pupil) => (
          <label key={pupil.id} className="flex items-center gap-1.5 text-sm">
            <Checkbox
              checked={p.student_ids.includes(pupil.id)}
              onCheckedChange={(v) =>
                set({ student_ids: v === true ? [...p.student_ids, pupil.id] : p.student_ids.filter((id) => id !== pupil.id) })
              }
            />
            {pupil.first_name} {pupil.last_name}
          </label>
        ))}
      </div>
      {p.transcript && (
        <blockquote className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{depseudonymizeAll(p.transcript, pupils)}</blockquote>
      )}
      {lesson && lesson.criteria.length > 0 && (
        <Select value={p.criterion_id ?? NONE} onValueChange={(v) => set({ criterion_id: v === NONE ? null : v, level: null })}>
          <SelectTrigger aria-label="Kritérium">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Bez kritéria</SelectItem>
            {lesson.criteria.map((c, i) => (
              <SelectItem key={c.id} value={c.id}>
                {i + 1}. {c.text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {criterion && (
        <LevelPicker
          criterion={criterion}
          index={lesson!.criteria.indexOf(criterion)}
          value={p.level}
          onChange={(v) => set({ level: v })}
        />
      )}
      <Textarea
        aria-label="Poznámka k důkazu"
        className="min-h-[3rem] text-sm"
        value={depseudonymizeAll(p.note, pupils)}
        onChange={(e) => set({ note: e.target.value })}
      />
    </div>
  );
}

function ItemCard({
  item,
  lessons,
  selected,
  onSelect,
  onChange,
  onApprove,
  onDiscard,
  busy,
}: {
  item: PendingItem;
  lessons: Map<string, PendingLesson>;
  selected: boolean;
  onSelect: (v: boolean) => void;
  onChange: (item: PendingItem) => void;
  onApprove: () => void;
  onDiscard: () => void;
  busy: boolean;
}) {
  const lesson = lessons.get(item.lesson_id ?? "");
  const setPayload = (p: object) => onChange({ ...item, payload: { ...item.payload, ...p } as PendingItem["payload"] });
  const readName = (item.payload as PropustkaPayload).read_name;
  const unclear = (item.payload as PropustkaPayload).unclear;

  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row" data-testid="pending-item">
      <div className="flex items-start gap-3">
        <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label="Vybrat" className="mt-1" />
        <Preview path={item.file_path} label={PENDING_KIND_LABELS[item.kind]} audio={item.kind === "hlas"} />
      </div>
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{PENDING_KIND_LABELS[item.kind]}</Badge>
          {lesson && item.kind !== "kniha" && <span className="text-sm text-muted-foreground">{lesson.title}</span>}
          {item.needs_review && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5" />
              {item.sheet_code ? "zkontrolujte" : "bez QR kódu: zkontrolujte žáka"}
            </span>
          )}
        </div>
        {item.kind === "hlas" ? (
          <VoiceEditor item={item} lesson={lesson} onChange={onChange} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <PupilPicker item={item} onChange={(id) => onChange({ ...item, student_id: id })} />
            {readName && <span className="text-xs text-muted-foreground">Na listu: „{readName}“</span>}
          </div>
        )}

        {item.kind === "foto" && (
          <Input
            aria-label="Poznámka k fotce"
            placeholder="Poznámka (nepovinné)"
            value={(item.payload as FotoPayload).note ?? ""}
            onChange={(e) => setPayload({ note: e.target.value })}
          />
        )}

        {item.kind === "propustka" && lesson && (
          <>
            <div className="space-y-1.5">
              {lesson.criteria.map((c, i) => (
                <LevelPicker
                  key={c.id}
                  criterion={c}
                  index={i}
                  value={(item.payload as PropustkaPayload).levels?.[c.id] ?? null}
                  onChange={(v) => setPayload({ levels: { ...(item.payload as PropustkaPayload).levels, [c.id]: v } })}
                />
              ))}
            </div>
            <Textarea
              aria-label="Co žák napsal"
              className="min-h-[3.5rem] text-sm"
              value={(item.payload as PropustkaPayload).pupil_comment}
              onChange={(e) => setPayload({ pupil_comment: e.target.value })}
            />
          </>
        )}

        {item.kind === "kniha" &&
          (item.payload as KnihaPayload).entries.map((e, ei) => {
            const l = lessons.get(e.lesson_id);
            if (!l) return null;
            const setEntry = (change: object) =>
              setPayload({
                entries: (item.payload as KnihaPayload).entries.map((x, j) => (j === ei ? { ...x, ...change } : x)),
              });
            return (
              <div key={e.lesson_id} className="space-y-1.5 rounded-lg border p-2">
                <p className="text-sm font-medium">
                  {l.title}
                  {e.date && <span className="font-normal text-muted-foreground"> · {e.date}</span>}
                </p>
                {l.criteria.map((c, i) => (
                  <LevelPicker
                    key={c.id}
                    criterion={c}
                    index={i}
                    value={e.levels?.[c.id] ?? null}
                    onChange={(v) => setEntry({ levels: { ...e.levels, [c.id]: v } })}
                  />
                ))}
                <Textarea
                  aria-label={`Co žák napsal, ${l.title}`}
                  className="min-h-[3rem] text-sm"
                  value={e.pupil_comment}
                  onChange={(ev) => setEntry({ pupil_comment: ev.target.value })}
                />
              </div>
            );
          })}
        {item.kind === "kniha" && (
          <div>
            <p className="text-xs text-muted-foreground">Můj cíl na příště</p>
            <Input value={(item.payload as KnihaPayload).own_goal} onChange={(e) => setPayload({ own_goal: e.target.value })} />
          </div>
        )}

        {item.kind === "sken" && (
          <div className="space-y-1.5">
            <Input aria-label="Název důkazu" value={(item.payload as SkenPayload).title} onChange={(e) => setPayload({ title: e.target.value })} />
            <Textarea
              aria-label="Poznámka k důkazu"
              placeholder="Poznámka (nepovinné)"
              className="min-h-[3rem] text-sm"
              value={(item.payload as SkenPayload).note}
              onChange={(e) => setPayload({ note: e.target.value })}
            />
            {(item.payload as SkenPayload).file_paths.length > 1 && (
              <p className="text-xs text-muted-foreground">{(item.payload as SkenPayload).file_paths.length} stránky</p>
            )}
          </div>
        )}

        {unclear && <p className="text-xs text-muted-foreground">Nejisté: {unclear}</p>}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onApprove} disabled={busy || pupilsOf(item).length === 0}>
            <Check />
            Schválit
          </Button>
          <Button size="sm" variant="ghost" onClick={onDiscard} disabled={busy}>
            <Trash2 />
            Zahodit
          </Button>
        </div>
      </div>
    </li>
  );
}

/**
 * Ke schválení (zadání v3 kap. 5.10): everything AI read or a pupil sent waits
 * here; the teacher checks and corrects each proposal in place. Only an
 * approved item becomes a proof or a level.
 */
export function PendingQueue() {
  const { toast } = useToast();
  const { data, isLoading } = usePendingItems();
  const approve = useApprovePending();
  const discard = useDiscardPending();
  const [edits, setEdits] = useState<Map<string, PendingItem>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);

  // Edits of items that are gone (approved or discarded) are dropped.
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.items.map((i) => i.id));
    setEdits((prev) => new Map([...prev].filter(([id]) => ids.has(id))));
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
  }, [data]);

  const items = useMemo(() => (data?.items ?? []).map((i) => edits.get(i.id) ?? i), [data, edits]);
  const lessons = data?.lessons ?? new Map<string, PendingLesson>();
  const chosen = items.filter((i) => selected.has(i.id));
  // Nothing selected: one click approves everything read through a QR code.
  const ready =
    selected.size > 0 ? chosen.filter((i) => pupilsOf(i).length > 0) : items.filter((i) => pupilsOf(i).length > 0 && !i.needs_review);
  const approveLabel = selected.size > 0 ? "Schválit vše vybrané" : "Schválit vše s QR";

  const doApprove = async (list: PendingItem[]) => {
    const failed = await approve.mutateAsync({ items: list, lessons });
    const ok = list.length - failed.length;
    if (ok > 0) toast({ title: ok === 1 ? "Schváleno a uloženo" : `Schváleno a uloženo: ${ok}` });
    if (failed.length > 0) toast({ title: `Neuloženo: ${failed.length}`, description: failed[0].error, variant: "destructive" });
  };

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      {items.length > 0 && (
        <label className="mr-auto flex items-center gap-2 text-sm">
          <Checkbox
            checked={selected.size > 0 && selected.size === items.length}
            onCheckedChange={(v) => setSelected(v === true ? new Set(items.map((i) => i.id)) : new Set())}
          />
          Vybrat vše ({items.length})
        </label>
      )}
      <Button variant="outline" onClick={() => setUploadOpen(true)}>
        <FileUp />
        Nahrát papíry s QR
      </Button>
      {items.length > 0 && (
        <Button onClick={() => doApprove(ready)} disabled={ready.length === 0 || approve.isPending}>
          {approve.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          {approveLabel}
          {ready.length > 0 ? ` (${ready.length})` : ""}
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {header}
      {chosen.length > ready.length && (
        <p className="text-xs text-muted-foreground">Položky bez vybraného žáka se neschválí.</p>
      )}
      {isLoading ? (
        <ListSkeleton count={3} />
      ) : items.length === 0 ? (
        <EmptyState icon={Inbox} title="Nic nečeká na schválení">
          Sem přijdou přečtené propustky, stránky knihy pokroku a skeny prací. Uloží se až po vašem schválení.
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              lessons={lessons}
              selected={selected.has(item.id)}
              onSelect={(v) =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (v) next.add(item.id);
                  else next.delete(item.id);
                  return next;
                })
              }
              onChange={(changed) => setEdits((prev) => new Map(prev).set(item.id, changed))}
              onApprove={() => doApprove([item])}
              onDiscard={() => discard.mutate([item.id])}
              busy={approve.isPending || discard.isPending}
            />
          ))}
        </ul>
      )}
      <PaperUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} mode="papir" />
    </div>
  );
}
