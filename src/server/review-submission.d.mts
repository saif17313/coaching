export declare const REVIEW_RELATIONS:readonly ['Student','Father','Mother','Guardian','Parent'];
export type ReviewInput={author:string;relationship:string;studentContext:string;rating:number;title:string;body:string;contact:string};
export declare function parseReviewBody(input:unknown,now?:number):ReviewInput|'BOT'|null;
