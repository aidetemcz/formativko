import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Json } from "@/integrations/supabase/types";
import { scaleForModel, type PedagogicalModel, type ScaleCode } from "@/constants/scales";

export type SchoolType = "zs1" | "zs2" | "ss";
export type EvaluationAudience = "zak" | "rodice";
export type PupilAddress = "ty" | "vy";

export const SCHOOL_TYPE_LABELS: Record<SchoolType, string> = {
  zs1: "ZŠ 1. stupeň",
  zs2: "ZŠ 2. stupeň",
  ss: "SŠ",
};

/** The teacher's profile and preferences (zadání v3 kap. 5.2). */
export interface Profile {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  school: string;
  school_types: SchoolType[];
  pedagogical_model: PedagogicalModel;
  taught_subject_ids: string[];
  taught_class_ids: string[];
  /** Default sliders of the evaluation generator. */
  evaluation_defaults: { tone?: string; length?: string };
  evaluation_audience: EvaluationAudience;
  pupil_address: PupilAddress;
  avatar_path: string | null;
}

export type ProfilePatch = Partial<Omit<Profile, "email">>;

const COLUMNS =
  "first_name, last_name, email, school, school_types, pedagogical_model, taught_subject_ids, taught_class_ids, evaluation_defaults, evaluation_audience, pupil_address, avatar_path";

function normalise(row: Record<string, unknown> | null): Profile | null {
  if (!row) return null;
  return {
    first_name: (row.first_name as string) ?? null,
    last_name: (row.last_name as string) ?? null,
    email: (row.email as string) ?? null,
    school: (row.school as string) ?? "",
    school_types: ((row.school_types as SchoolType[]) ?? []).filter((t) => t in SCHOOL_TYPE_LABELS),
    pedagogical_model: row.pedagogical_model === "eduvia" ? "eduvia" : "vysvedceni_jinak",
    taught_subject_ids: (row.taught_subject_ids as string[]) ?? [],
    taught_class_ids: (row.taught_class_ids as string[]) ?? [],
    evaluation_defaults: (row.evaluation_defaults as Profile["evaluation_defaults"]) ?? {},
    evaluation_audience: row.evaluation_audience === "rodice" ? "rodice" : "zak",
    pupil_address: row.pupil_address === "vy" ? "vy" : "ty",
    avatar_path: (row.avatar_path as string) ?? null,
  };
}

export function useProfile() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select(COLUMNS).eq("id", user!.id).maybeSingle();
      if (error) throw error;
      return normalise(data as Record<string, unknown> | null);
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });
  const profile = query.data ?? null;

  const displayName = profile?.first_name ? `${profile.first_name}` : profile?.email?.split("@")[0] ?? "";
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ");
  /** Scale of the criteria this teacher creates. */
  const scale: ScaleCode = scaleForModel(profile?.pedagogical_model);

  return { profile, loading: query.isLoading, displayName, fullName, scale };
}

export function useUpdateProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: ProfilePatch) => {
      const row = { ...patch } as Record<string, unknown>;
      if (patch.evaluation_defaults) row.evaluation_defaults = patch.evaluation_defaults as unknown as Json;
      const { error } = await supabase.from("profiles").update(row).eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["profile"] }),
  });
}

/** Signed URL of the teacher's photo (private bucket), refreshed hourly. */
export function useAvatarUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["avatar_url", path],
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("proof-files").createSignedUrl(path!, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
  });
}

/** Store the photo at `<teacher id>/avatar` (replacing the old one) and remember the path. */
export function useUploadAvatar() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File | null) => {
      const path = `${user!.id}/avatar`;
      // No update policy on the bucket: remove first, then upload anew.
      await supabase.storage.from("proof-files").remove([path]);
      if (file) {
        const { error } = await supabase.storage
          .from("proof-files")
          .upload(path, file, { contentType: file.type, cacheControl: "0" });
        if (error) throw error;
      }
      const { error } = await supabase.from("profiles").update({ avatar_path: file ? path : null }).eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      queryClient.invalidateQueries({ queryKey: ["avatar_url"] });
    },
  });
}
