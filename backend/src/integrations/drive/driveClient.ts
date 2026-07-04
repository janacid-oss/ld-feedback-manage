import { Readable } from "stream";
import { google } from "googleapis";
import { env } from "../../config/env";
import { getServiceAccountAuth } from "../google-auth/serviceAccountAuth";

const SCOPES = ["https://www.googleapis.com/auth/drive.file"];

function getClient() {
  const auth = getServiceAccountAuth(SCOPES);
  return google.drive({ version: "v3", auth });
}

export interface UploadedFile {
  fileId: string;
  webViewLink: string;
  webContentLink: string;
}

/** Uploads a buffer into the shared Drive root folder (see docs/09-google-setup.md for granting access). */
export async function uploadFile(filename: string, mimeType: string, content: Buffer): Promise<UploadedFile> {
  const drive = getClient();
  const { data } = await drive.files.create({
    requestBody: { name: filename, parents: [env.driveRootFolderId] },
    media: { mimeType, body: Readable.from(content) },
    fields: "id, webViewLink, webContentLink",
  });
  if (!data.id) throw new Error("Drive upload did not return a file id");
  return {
    fileId: data.id,
    webViewLink: data.webViewLink ?? "",
    webContentLink: data.webContentLink ?? "",
  };
}
