import { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useCreateStudentGroup, useDeleteStudentGroup, useStudentGroups, useUpdateStudentGroup } from "@/hooks/useStudentGroups";
import { cn } from "@/lib/utils";

interface Pupil {
  id: string;
  first_name: string;
  last_name: string;
}

const name = (p: Pupil) => `${p.first_name} ${p.last_name}`.trim();
const pupilsLabel = (n: number) => `${n} ${n === 1 ? "žák" : n >= 2 && n <= 4 ? "žáci" : "žáků"}`;

/**
 * Skupiny žáků on the class page (teacher's decision 16. 12. 2026, moved from
 * the old edit page): name a group, tick its members from the class's pupils,
 * rename or delete it. The capture tool offers the same groups.
 */
export function ClassGroups({ classId, pupils }: { classId: string; pupils: Pupil[] }) {
  const { toast } = useToast();
  const { data: groups = [] } = useStudentGroups(classId);
  const create = useCreateStudentGroup();
  const update = useUpdateStudentGroup();
  const remove = useDeleteStudentGroup();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<{ id: string; name: string } | null>(null);
  const byId = new Map(pupils.map((p) => [p.id, p]));
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: e instanceof Error ? e.message : undefined, variant: "destructive" });

  const startEdit = (id: string, groupName: string, memberIds: string[]) => {
    setEditing(id);
    setEditName(groupName);
    setMembers(memberIds.filter((m) => byId.has(m)));
  };

  const add = () => {
    const n = newName.trim();
    if (!n) return;
    create.mutate(
      { classId, name: n, memberIds: [] },
      {
        onSuccess: (group) => {
          setNewName("");
          startEdit(group.id, n, []);
        },
        onError: fail("Skupinu se nepodařilo vytvořit"),
      },
    );
  };

  const save = (groupId: string) =>
    update.mutate(
      { groupId, classId, name: editName.trim(), memberIds: members },
      { onSuccess: () => setEditing(null), onError: fail("Skupinu se nepodařilo uložit") },
    );

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-medium">Skupiny žáků</h2>
      {groups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Zatím žádné skupiny. Hodí se pro práci ve skupinách a pro rychlý zápis v hodině.
        </p>
      )}
      <ul className="space-y-3">
        {groups.map((g) =>
          editing === g.id ? (
            <li key={g.id} className="space-y-3 rounded-xl border border-primary/60 p-4">
              <div className="flex items-center gap-2">
                <Input aria-label="Název skupiny" value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus />
                <Button size="icon" aria-label="Uložit skupinu" disabled={!editName.trim() || update.isPending} onClick={() => save(g.id)}>
                  <Check />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Zrušit" onClick={() => setEditing(null)}>
                  <X />
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">Klikněte na žáky, kteří do skupiny patří.</p>
              <div className="flex flex-wrap gap-2">
                {pupils.map((p) => {
                  const on = members.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setMembers((prev) => (on ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                      className={cn(
                        "rounded-full border px-3 py-1 text-sm transition-colors",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-foreground hover:text-foreground",
                      )}
                    >
                      {name(p)}
                    </button>
                  );
                })}
              </div>
            </li>
          ) : (
            <li key={g.id} className="flex items-start justify-between gap-3 rounded-xl border p-4">
              <div className="min-w-0 space-y-2">
                <p className="text-sm">
                  <span className="font-medium">{g.name}</span>
                  <span className="ml-2 text-muted-foreground">{pupilsLabel(g.member_ids.filter((m) => byId.has(m)).length)}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {g.member_ids
                    .map((m) => byId.get(m))
                    .filter(Boolean)
                    .map((p) => (
                      <span key={p!.id} className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                        {name(p!)}
                      </span>
                    ))}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" aria-label={`Upravit skupinu ${g.name}`} onClick={() => startEdit(g.id, g.name, g.member_ids)}>
                  <Pencil />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Smazat skupinu ${g.name}`}
                  onClick={() => setToDelete({ id: g.id, name: g.name })}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ),
        )}
      </ul>
      <div className="flex items-center gap-2">
        <Input
          aria-label="Název nové skupiny"
          placeholder="Název nové skupiny"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Button variant="outline" onClick={add} disabled={!newName.trim() || create.isPending}>
          <Plus />
          Přidat skupinu
        </Button>
      </div>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat skupinu „{toDelete?.name}“?</AlertDialogTitle>
            <AlertDialogDescription>Žáci ve třídě zůstanou, zmizí jen skupina.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (toDelete) remove.mutate({ groupId: toDelete.id, classId }, { onError: fail("Skupinu se nepodařilo smazat") });
                setToDelete(null);
              }}
            >
              Smazat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
