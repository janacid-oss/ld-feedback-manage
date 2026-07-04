import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { EmailReplyWithClassification, ParticipantStatus } from "../api/types";

export function useReplies(trainingId: string, needsReview?: boolean) {
  return useQuery<EmailReplyWithClassification[]>({
    queryKey: ["replies", trainingId, needsReview],
    queryFn: () => api.get(`/trainings/${trainingId}/replies${needsReview !== undefined ? `?needsReview=${needsReview}` : ""}`),
    enabled: !!trainingId,
  });
}

export function useResolveReply(trainingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { replyId: string; status: ParticipantStatus }) =>
      api.post(`/trainings/${trainingId}/replies/${params.replyId}/resolve`, { status: params.status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["replies", trainingId] });
      qc.invalidateQueries({ queryKey: ["participants", trainingId] });
    },
  });
}
