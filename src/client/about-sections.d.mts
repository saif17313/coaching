import type {FieldSchema} from './cms-fields.mjs';
type AboutSection={sectionKey?:string;content?:Record<string,unknown>};
export const ABOUT_PARTS:Readonly<Record<string,{entry:string;label:string;list:string;heading:string;row:Record<string,string>}>>;
export function aboutEditorSchema(key:string,content?:Record<string,unknown>):FieldSchema|null;
export function aboutEntries(section:AboutSection|null|undefined):Record<string,unknown>[];
export function isAboutPart(key?:string):boolean;
export function isAboutProfile(section:AboutSection|null|undefined):boolean;
