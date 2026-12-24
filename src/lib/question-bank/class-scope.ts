/**
 * Owner 2026-12-24: the centre teaches Class 6–10 (SSC) only, so no HSC, admission-prep or other level is offered
 * anywhere. The shared question-bank list still holds such classes (and any questions saved under them); they are
 * left in the database and only kept out of every picker and list.
 */
const OFF_SCOPE = /hsc|এইচএসসি|একাদশ|দ্বাদশ|উচ্চ\s*মাধ্যমিক|ভর্তি|admission|intermediate|class\s*1[12]\b/i;

/** True for a class the centre teaches (Class 6–10 / SSC); false for HSC, admission prep and the like. */
export function isCentreClass(name: string): boolean {
  return !OFF_SCOPE.test(name.normalize("NFC"));
}

interface Node {
  id: string;
  parentId: string | null;
}

/** Keeps only the centre's classes and everything under them (subjects, chapters, topics, subtopics). */
export function centreTaxonomy<T extends { classes: (Node & { name: string })[]; subjects: Node[]; chapters: Node[]; topics: Node[]; subtopics: Node[] }>(t: T): T {
  const keep = (nodes: Node[], parents: Set<string>) => nodes.filter((n) => n.parentId !== null && parents.has(n.parentId));
  const classes = t.classes.filter((c) => isCentreClass(c.name));
  const subjects = keep(t.subjects, new Set(classes.map((c) => c.id)));
  const chapters = keep(t.chapters, new Set(subjects.map((n) => n.id)));
  const topics = keep(t.topics, new Set(chapters.map((n) => n.id)));
  const subtopics = keep(t.subtopics, new Set(topics.map((n) => n.id)));
  return { ...t, classes, subjects, chapters, topics, subtopics } as T;
}
