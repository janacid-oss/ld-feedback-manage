import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { Paginated, Reminder } from "../api/types";

export function useReminders(trainingId: string) {
  return useQuery<Paginated<Reminder>>({
    queryKey: ["reminders", trainingId],
    queryFn: () => api.get(`/trainings/${trainingId}/reminders`),
    enabled: !!trainingId,
  });
}
