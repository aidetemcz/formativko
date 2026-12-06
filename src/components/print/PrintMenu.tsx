import { Link } from "react-router-dom";
import { BookOpen, Map, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** "Tisk" for a class: the progress book and the island map (propustky and the sheet live on each lesson). */
export function PrintMenu({ classId, subjectId, studentId }: { classId?: string | null; subjectId?: string | null; studentId?: string | null }) {
  const q = new URLSearchParams();
  if (classId) q.set("trida", classId);
  if (subjectId) q.set("predmet", subjectId);
  const book = new URLSearchParams(q);
  if (studentId) book.set("zak", studentId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Printer />
          Tisk
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={`/tisk/kniha?${book}`}>
            <BookOpen />
            Kniha pokroku
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={`/tisk/ostrovky?${q}`}>
            <Map />
            Mapa ostrůvků na nástěnku
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
