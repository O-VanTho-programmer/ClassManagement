"use client";

import React from "react";

interface MarkdownMessageProps {
  content: string;
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/")
  );
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, **bold**, [label](url), or *italic*
  const tokenRegex = /(`[^`]+`|\*\*[^*]+?\*\*|\[[^\]]+\]\([^)]+\)|\*[^*\s][^*]*?\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`code-${keyIdx++}`}
          className="px-1 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong
          key={`bold-${keyIdx++}`}
          className="font-semibold text-slate-900"
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeUrl(linkMatch[2])) {
        const [, label, href] = linkMatch;
        const isExternal = href.startsWith("http");
        nodes.push(
          <a
            key={`link-${keyIdx++}`}
            href={href}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            className="text-indigo-600 underline hover:text-indigo-800 font-medium"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`em-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface BulletItem {
  text: string;
  children: string[];
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  if (!content) return null;

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block
    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      elements.push(
        <pre
          key={`pre-${blockKey++}`}
          className="bg-slate-900 text-slate-100 rounded-lg p-2.5 text-[11px] font-mono overflow-x-auto my-1.5"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // 2. Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // 3. Headings (#, ##, ###)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      elements.push(
        <div
          key={`h-${blockKey++}`}
          className={`${
            level <= 2 ? "text-[13px]" : "text-xs"
          } font-bold text-slate-900 mt-1.5 mb-0.5`}
        >
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    // 4. Unordered list (supports 2+ space nested sub-bullets)
    const bulletMatch = line.match(/^(\s*)([*\-•])\s+(.+)$/);
    if (bulletMatch) {
      const items: BulletItem[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([*\-•])\s+(.+)$/);
        if (!m) break;
        const indent = m[1].length;
        const text = m[3];
        if (indent >= 2 && items.length > 0) {
          items[items.length - 1].children.push(text);
        } else {
          items.push({ text, children: [] });
        }
        i++;
      }

      elements.push(
        <ul
          key={`ul-${blockKey++}`}
          className="list-disc pl-4 space-y-1 text-slate-800"
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              <span>{renderInline(item.text)}</span>
              {item.children.length > 0 && (
                <ul className="list-[circle] pl-4 mt-0.5 space-y-0.5 text-slate-600">
                  {item.children.map((sub, subIdx) => (
                    <li key={subIdx}>{renderInline(sub)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 5. Ordered list
    const orderedMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (orderedMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*\d+\.\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i++;
      }

      elements.push(
        <ol
          key={`ol-${blockKey++}`}
          className="list-decimal pl-4 space-y-1 text-slate-800"
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // 6. Paragraph (consume consecutive normal lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^(\s*)([*\-•])\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    elements.push(
      <p key={`p-${blockKey++}`} className="leading-relaxed break-words">
        {paraLines.map((pLine, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pLine)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="space-y-1.5 break-words">{elements}</div>;
}
