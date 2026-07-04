import { useMutation } from "@tanstack/react-query";
import { api } from "../api/client";
import { AssistantMessageResponse } from "../api/types";

export function useSendAssistantMessage() {
  return useMutation({
    mutationFn: (params: { message: string; trainingId?: string; conversationId?: string }) =>
      api.post<AssistantMessageResponse>("/assistant/messages", params),
  });
}

export function useConfirmAssistantAction() {
  return useMutation({
    mutationFn: (actionToken: string) => api.post<{ result: string }>("/assistant/confirm", { actionToken }),
  });
}
