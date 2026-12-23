export const START_SLOTS:readonly string[];
export const END_SLOTS:readonly string[];
export function slotLabel(value:unknown):string;
export function slotChoices(kind:'start'|'end',current?:string):string[];
export function hourAfter(start:unknown):string;
