import { JWT } from "google-auth-library";
import { getServiceAccountCredentials } from "../../config/env";

/**
 * Builds a service-account JWT client. Pass `subject` to impersonate a
 * Workspace mailbox via domain-wide delegation (used for Gmail); omit it for
 * Sheets/Drive calls where the target file/sheet is instead shared directly
 * with the service account's client_email (see docs/09-google-setup.md).
 */
export function getServiceAccountAuth(scopes: string[], subject?: string): JWT {
  const { client_email, private_key } = getServiceAccountCredentials();
  return new JWT({
    email: client_email,
    key: private_key,
    scopes,
    subject,
  });
}
