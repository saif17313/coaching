export const MAX_UPLOAD_BYTES: number;
export const UPLOAD_SIZE_LABEL: string;
export function apiErrorMessage(status: number, code?: string): string;
// API consumers validate their own response envelopes and domain data.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readApiJson(response: Response, options?: {rejectHttpErrors?: boolean}): Promise<any>;
