import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { AnalyticsSnapshot } from "../api/types";

export function useAnalytics(trainingId: string) {
  return useQuery<AnalyticsSnapshot>({
    queryKey: ["analytics", trainingId],
    queryFn: () => api.get(`/trainings/${trainingId}/analytics`),
    enabled: !!trainingId,
  });
}

export function useRefreshAnalytics(trainingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/trainings/${trainingId}/analytics/refresh`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["analytics", trainingId] }),
  });
}
