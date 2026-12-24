type Node={id:string;parentId:string|null;name:string;chapterNo?:number|null};
type List={chapters?:readonly Node[];topics?:readonly Node[];subtopics?:readonly Node[]}|null|undefined;
export function leadingNumber(name:unknown):string;
export function siblingNumbers(prefix:string,siblings:readonly {id:string;name:string}[]|null|undefined):Map<string,string>;
export function numbered(number:string,name:string):string;
export function chapterPrefix(chapter:{chapterNo?:number|string|null}|null|undefined):string;
export function topicNumber(taxonomy:List,topic:Node|null|undefined):string;
export function topicLabel(taxonomy:List,topic:Node|null|undefined):string;
export function subtopicLabel(taxonomy:List,sub:Node|null|undefined):string;
