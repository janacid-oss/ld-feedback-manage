import { useMutation } from "@tanstack/react-query";
import { api } from "../api/client";
import { ReportType } from "../api/types";

export function useGenerateReport(trainingId: string) {
  return useMutation({
    mutationFn: (params: { types: ReportType[]; format: "csv" | "pdf"; saveToDrive: boolean }) =>
      api.post<{ downloadUrl: string; driveUrl: string | null }>(`/trainings/${trainingId}/reports`, params),
  });
}
