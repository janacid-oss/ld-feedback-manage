import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { CreateTrainingInput, Paginated, ParticipantImportPreviewResponse, Training, TrainingListItem, TrainingStatus } from "../api/types";

export interface TrainingFilters {
  status?: TrainingStatus;
  search?: string;
}

function toQuery(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v && qs.set(k, v));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export function useTrainings(filters: TrainingFilters) {
  return useQuery<Paginated<TrainingListItem>>({
    queryKey: ["trainings", filters],
    queryFn: () => api.get(`/trainings${toQuery(filters)}`),
  });
}

export function useTraining(trainingId: string | undefined) {
  return useQuery<Training>({
    queryKey: ["training", trainingId],
    queryFn: () => api.get(`/trainings/${trainingId}`),
    enabled: !!trainingId,
  });
}

function useInvalidateTrainings() {
  const qc = useQueryClient();
  return (trainingId?: string) => {
    qc.invalidateQueries({ queryKey: ["trainings"] });
    if (trainingId) qc.invalidateQueries({ queryKey: ["training", trainingId] });
  };
}

export function useCreateTraining() {
  const invalidate = useInvalidateTrainings();
  return useMutation({
    mutationFn: (input: CreateTrainingInput) => api.post<Training>("/trainings", input),
    onSuccess: () => invalidate(),
  });
}

export function useImportPreview() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.postForm<ParticipantImportPreviewResponse>("/participants/import/preview", form);
    },
  });
}

function useLifecycleAction(action: "start" | "pause" | "resume" | "stop") {
  const invalidate = useInvalidateTrainings();
  return useMutation({
    mutationFn: (trainingId: string) => api.post<Training>(`/trainings/${trainingId}/${action}`),
    onSuccess: (_data, trainingId) => invalidate(trainingId),
  });
}

export const useStartTraining = () => useLifecycleAction("start");
export const usePauseTraining = () => useLifecycleAction("pause");
export const useResumeTraining = () => useLifecycleAction("resume");
export const useStopTraining = () => useLifecycleAction("stop");

export function useDeleteTraining() {
  const invalidate = useInvalidateTrainings();
  return useMutation({
    mutationFn: (trainingId: string) => api.del(`/trainings/${trainingId}`),
    onSuccess: () => invalidate(),
  });
}
