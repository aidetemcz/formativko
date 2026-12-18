import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ArchiveRestore, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { GradeSelect } from "@/components/class/GradeSelect";
import { useArchiveClass, useDeleteClass, useRenameClass, type SchoolClass } from "@/hooks/useClasses";

/**
 * "Upravit třídu" (teacher's decision 16. 12. 2026): the name, the grade
 * (required since 18. 12. 2026), archiving and deleting. Pupils and groups are managed right on the class page.
 */
export function EditClassDialog({ cls, open, onOpenChange }: { cls: SchoolClass | undefined; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const rename = useRenameClass();
  const archive = useArchiveClass();
  const remove = useDeleteClass();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const archived = !!cls?.archived_at;

  useEffect(() => {
    if (open && cls) {
      setName(cls.name);
      setGrade(cls.grade ?? "");
    }
  }, [open, cls]);

  if (!cls) return null;
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: e instanceof Error ? e.message : undefined, variant: "destructive" });

  const save = () => {
    if (!name.trim() || !grade) return;
    rename.mutate(
      { classId: cls.id, name: name.trim(), grade },
      { onSuccess: () => onOpenChange(false), onError: fail("Název se nepodařilo uložit") },
    );
  };

  const toggleArchive = () =>
    archive.mutate(
      { classId: cls.id, archived: !archived },
      {
        onSuccess: () => {
          toast({ title: archived ? "Třída je zase mezi aktivními" : "Třída je archivovaná" });
          onOpenChange(false);
        },
        onError: fail("Nepodařilo se to uložit"),
      },
    );

  const deleteClass = () =>
    remove.mutate(cls.id, {
      onSuccess: () => {
        toast({ title: "Třída je smazaná" });
        navigate("/tridy");
      },
      onError: fail("Třídu se nepodařilo smazat"),
    });

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upravit třídu</DialogTitle>
            <DialogDescription>Žáky a skupiny přidáte přímo na stránce třídy.</DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="class-name">Název třídy</Label>
            <Input id="class-name" className="mt-2.5" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
          </div>
          <div>
            <Label htmlFor="class-grade">Ročník</Label>
            <div className="mt-2.5">
              <GradeSelect id="class-grade" value={grade} onChange={setGrade} invalid={!grade} />
            </div>
            {!grade && <p className="mt-2 text-sm text-muted-foreground">Vyberte ročník, podle něj Tiny vybírá výstupy z RVP.</p>}
          </div>
          <div className="space-y-8 border-t pt-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xs text-sm text-muted-foreground">
                {archived
                  ? "Třída je archivovaná. Obnovením se vrátí mezi aktivní třídy."
                  : "Archivovaná třída zmizí z nabídek, žáci, lekce, úrovně i důkazy zůstanou."}
              </p>
              <Button variant="outline" onClick={toggleArchive} disabled={archive.isPending}>
                {archived ? <ArchiveRestore /> : <Archive />}
                {archived ? "Obnovit třídu" : "Archivovat třídu"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xs text-sm text-muted-foreground">Smazání nelze vrátit. Žáci zůstanou, jen už nebudou ve třídě.</p>
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
                Smazat třídu
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Zrušit
            </Button>
            <Button onClick={save} disabled={!name.trim() || !grade || rename.isPending}>
              {rename.isPending && <Loader2 className="animate-spin" />}
              Uložit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Smazat třídu „{cls.name}“?</AlertDialogTitle>
            <AlertDialogDescription>
              Žáci nebudou smazáni, jen odpojeni od třídy. Pokud třídu jen nechcete vídat, archivujte ji.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction onClick={deleteClass} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Smazat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
