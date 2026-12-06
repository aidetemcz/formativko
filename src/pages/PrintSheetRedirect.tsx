import { Navigate, useParams } from "react-router-dom";
import { usePrintSheet } from "@/hooks/usePrint";
import { usePageTitle } from "@/hooks/usePageTitle";

/**
 * Where a printed sheet's QR leads when the teacher scans it with a phone:
 * the lesson in the sheet's class, or the pupil's profile for a book page.
 * Others only see a note; the code says nothing about the pupil by itself.
 */
export default function PrintSheetRedirect() {
  usePageTitle("List z tisku");
  const { code } = useParams<{ code: string }>();
  const { data, isLoading } = usePrintSheet(code);
  if (isLoading) return <div className="p-8 text-muted-foreground">Načítání…</div>;
  if (!data) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <p className="text-lg font-medium">Tenhle list patří do Formativka</p>
        <p className="mt-2 text-sm text-muted-foreground">Odevzdej ho prosím učiteli. Vyplněné listy si učitel nahraje sám.</p>
      </div>
    );
  }
  if (data.kind === "propustka") {
    return <Navigate replace to={`/lekce/${data.lesson_ids[0]}${data.class_id ? `?trida=${data.class_id}` : ""}`} />;
  }
  return <Navigate replace to={`/zaci/${data.student_id}`} />;
}
