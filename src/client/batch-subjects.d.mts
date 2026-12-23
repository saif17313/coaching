export type CatalogSubject={readonly code:string;readonly title:string;readonly bn:string};
export const SUBJECTS_BY_CLASS:Readonly<Record<string,readonly CatalogSubject[]>>;
export const ALL_SUBJECTS:readonly CatalogSubject[];
export function subjectsForClass(level:unknown):readonly CatalogSubject[];
export function findSubject(value:unknown):CatalogSubject|null;
export function batchSubjectChoices(level:unknown,current?:string):string[];
export function addableSubjects(level:unknown,existing?:readonly {title?:unknown;code?:unknown}[]):CatalogSubject[];
