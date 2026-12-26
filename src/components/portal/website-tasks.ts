/** Website: four simple jobs for staff (owner's brief, পর্ব ৫): ছবি দিন, নোটিশ দিন, ফল দেখান, রিভিউ অনুমোদন.
 * Each is a short form that adds a card to the right page and publishes it. The full design editor
 * (sections, cards, numbers, colours) is the admin's, under "উন্নত". */
export type WebsiteTaskId='photos'|'notice'|'results'|'reviews';
export type WebsiteTask={id:WebsiteTaskId;title:string;hint:string;icon:string};
export const WEBSITE_TASKS:readonly WebsiteTask[]=[
 {id:'photos',title:'ছবি দিন',hint:'গ্যালারিতে নতুন অ্যালবাম, কয়েকটা ছবি একসাথে',icon:'gallery'},
 {id:'notice',title:'নোটিশ দিন',hint:'ওয়েবসাইটের খবর ও ঘোষণা',icon:'announcements'},
 {id:'results',title:'ফল দেখান',hint:'ভালো ফল করা ছাত্রের কার্ড',icon:'results'},
 {id:'reviews',title:'রিভিউ অনুমোদন',hint:'ওয়েবসাইট থেকে আসা মতামত দেখে প্রকাশ করুন',icon:'reviews'},
];
export const FULL_EDITOR_TARGET='website-overview-all-published-pages';
/** Editor parts staff may open: none. Staff use the four forms; the full editor is the admin's. */
export const staffWebsiteTargets:ReadonlySet<string>=new Set<string>();
/** A request header must be plain text (Latin-1); a Bangla title would make the browser refuse the upload. */
export const headerSafe=(alt:string)=>/^[\x20-\x7e]*$/.test(alt)?alt.slice(0,200):'Website photo';
