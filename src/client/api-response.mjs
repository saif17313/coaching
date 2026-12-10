/** Shared browser response handling. Hosting errors may be plain text or HTML. */
export {MAX_UPLOAD_BYTES, UPLOAD_SIZE_LABEL} from '../shared/upload-limits.mjs';

const messages = {
 INVALID_CREDENTIALS: 'The email address, Student ID or password is incorrect. Please check and try again.',
 TOO_MANY_ATTEMPTS: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
 UNAUTHORIZED: 'Your session has expired. Please sign in again.',
 FORBIDDEN: 'Your account does not have permission to do this.',
 INVALID_MATERIAL_SIZE: 'Choose a file of 4 MB or smaller. Compress the file or split it into smaller files.',
 INVALID_MEDIA_SIZE: 'Choose an image of 4 MB or smaller.',
 INVALID_PDF: 'This file could not be opened as a PDF. Export it as a PDF and try again.',
 PDF_REQUIRED: 'Please choose a PDF file.',
 INVALID_IMAGE_SIGNATURE: 'This image could not be opened. Save it as JPG or PNG and try again.',
 MUTATIONS_DISABLED: 'Saving is temporarily unavailable. Please try again later.',
 WRITE_SERVICE_UNAVAILABLE: 'Saving is temporarily unavailable. Please try again later.',
 IDEMPOTENCY_CONFLICT: 'This request has already been used for different details. Refresh and check the saved record before trying again.',
 REVISION_CONFLICT: 'This record has changed. Refresh it before making further changes.',
 MATERIAL_NOT_FOUND: 'This study material is no longer available.',
 PAYMENT_EXCEEDS_BALANCE: 'The amount received is more than the remaining fees due.',
};
export function apiErrorMessage(status, code) {
 if (status === 413) return messages.INVALID_MATERIAL_SIZE;
 if (messages[code]) return messages[code];
 if (status === 401) return messages.UNAUTHORIZED;
 if (status === 403) return messages.FORBIDDEN;
 if (status === 404) return 'The requested record is unavailable. Refresh the page and try again.';
 if (status === 409) return 'This record has changed or the request was already processed. Refresh and check before trying again.';
 if (status === 429) return 'Too many requests. Please wait a moment and try again.';
 if (status >= 500) return 'The service is temporarily unavailable. Refresh and check whether your changes were saved before trying again.';
 return 'The request could not be completed. Check the details and try again.';
}
export async function readApiJson(response, {rejectHttpErrors = true} = {}) {
 let body;
 try { body = await response.json(); }
 catch { throw new Error(response.ok
  ? 'The server response could not be read. Refresh and check whether your changes were saved before trying again.'
  : apiErrorMessage(response.status)); }
 if (rejectHttpErrors && !response.ok) throw new Error(apiErrorMessage(response.status, body?.error?.code));
 return body;
}
