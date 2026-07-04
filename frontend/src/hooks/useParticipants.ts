import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { Paginated, Participant, ParticipantStatus } from "../api/types";

export interface ParticipantFilters {
  status?: ParticipantStatus;
  search?: string;
  department?: string;
}

function toQuery(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v && qs.set(k, v));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export function useParticipants(trainingId: string, filters: ParticipantFilters) {
  return useQuery<Paginated<Participant>>({
    queryKey: ["participants", trainingId, filters],
    queryFn: () => api.get(`/trainings/${trainingId}/participants${toQuery(filters)}`),
    enabled: !!trainingId,
  });
}

export function useUpdateParticipant(trainingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { participantId: string; patch: Partial<Pick<Participant, "status" | "statusReason" | "nextReminderAt">> }) =>
      api.patch<Participant>(`/trainings/${trainingId}/participants/${params.participantId}`, params.patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["participants", trainingId] }),
  });
}

export function useCommitImport(trainingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (importToken: string) => api.post<{ imported: number }>(`/trainings/${trainingId}/participants/import`, { importToken }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["participants", trainingId] });
      qc.invalidateQueries({ queryKey: ["training", trainingId] });
    },
  });
}

export function useSendReminderNow(trainingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (participantId: string) => api.post(`/trainings/${trainingId}/participants/${participantId}/send-reminder-now`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["participants", trainingId] }),
  });
}
