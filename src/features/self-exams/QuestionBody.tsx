import type { QuestionContent } from "@/lib/practice/self-exam-service";
import { OPTION_BN } from "@/lib/practice/self-exam";

const toBn = (n: number) => n.toLocaleString("bn-BD");

function Images({ keys, sizes, base, alt }: { keys: string[]; sizes: [number, number][]; base: string; alt: string }) {
  if (!keys.length) return null;
  return (
    <div className="space-y-1">
      {keys.map((k, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={k}
          src={base + k.slice("question-bank/".length)}
          width={sizes[i]?.[0]}
          height={sizes[i]?.[1]}
          alt={alt}
          loading="lazy"
          className="h-auto max-w-full rounded-lg bg-white"
        />
      ))}
    </div>
  );
}

/**
 * One bank question as printed: its passage, its picture (or text), and the options as text when the
 * question has no picture. Used on the result page and while answering on the site.
 */
export function QuestionBody({ q, base, no, showOptions = true }: { q: QuestionContent; base: string; no: number; showOptions?: boolean }) {
  return (
    <div className="space-y-2">
      {q.stimulus && (q.stimulus.imageKeys.length > 0 || q.stimulus.text) && (
        <div className="rounded-xl bg-sunken p-3">
          <Images keys={q.stimulus.imageKeys} sizes={q.stimulus.sizes} base={base} alt="উদ্দীপক" />
          {q.stimulus.text && <p className="whitespace-pre-wrap text-[15px] text-text">{q.stimulus.text}</p>}
        </div>
      )}
      <Images keys={q.imageKeys} sizes={q.sizes} base={base} alt={`প্রশ্ন ${toBn(no)}`} />
      {q.imageKeys.length === 0 && q.text && <p className="whitespace-pre-wrap text-[15px] text-text">{q.text}</p>}
      {showOptions && q.imageKeys.length === 0 && q.options.some(Boolean) && (
        <ol className="grid gap-1 text-[15px] text-text sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i}>
              ({OPTION_BN[i]}) {o}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
