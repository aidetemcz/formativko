import { Fragment } from "react";
import { boldParts, textBlocks } from "@/lib/buddyText";

function Inline({ text }: { text: string }) {
  return (
    <>
      {boldParts(text).map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-medium">
            {part}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** An answer from Buddy, with its light Markdown turned into paragraphs and lists. */
export function BuddyText({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-[0.9375rem] leading-relaxed">
      {textBlocks(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            <Inline text={b.text} />
          </p>
        ) : b.type === "h" ? (
          <p key={i} className="font-medium">
            <Inline text={b.text} />
          </p>
        ) : b.type === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ) : b.type === "table" ? (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  {b.head.map((c, j) => (
                    <th key={j} className="border border-border px-2 py-1.5 text-left font-medium">
                      <Inline text={c} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((c, j) => (
                      <td key={j} className="h-8 border border-border px-2 py-1.5 align-top">
                        <Inline text={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ol key={i} className="list-decimal space-y-1 pl-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
