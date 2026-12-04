import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Goals as stored in `educational_goals`. Only what the remaining old screens
 * (subject list, adding a proof) still read.
 */
export interface EducationalGoal {
  id: string;
  teacher_id: string;
  class_id: string;
  title: string;
  description: string;
  subject_id: string | null;
  course_id: string | null;
  created_at: string;
  updated_at: string;
  subjects?: { id: string; name: string } | null;
}

export function useGoals() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["goals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("educational_goals")
        .select("*, subjects(id, name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as EducationalGoal[];
    },
    enabled: !!user,
  });
}

export function useGoalsForClass(classId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["goals", "class", classId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("educational_goals")
        .select("*, subjects(id, name)")
        .eq("class_id", classId!)
        .order("title");
      if (error) throw error;
      return (data as EducationalGoal[]).sort((a, b) => {
        const aName = a.subjects?.name || "";
        const bName = b.subjects?.name || "";
        return aName.localeCompare(bName) || a.title.localeCompare(b.title);
      });
    },
    enabled: !!user && !!classId,
  });
}
