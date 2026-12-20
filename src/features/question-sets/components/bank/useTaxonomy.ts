"use client";
import { useCallback, useEffect, useState } from "react";
import { getTaxonomyAction } from "@/app/actions/question-bank";
import type { Taxonomy } from "@/lib/question-bank/model";

/** The bank's classes, subjects, chapters and topics, loaded once and reloaded after a change. */
export function useTaxonomy() {
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const res = await getTaxonomyAction();
    if (res.success) {
      setTaxonomy(res.data);
      setError(null);
    } else setError(res.message);
    return res.success ? res.data : null;
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { taxonomy, error, reload };
}
