"use client";

/** 어시스턴트 말풍선: GFM 마크다운, 스트리밍 시 미완성 펜스 보정, 코드 블록 복사 */
import Markdown from "react-markdown";
import { useRef, useState, type ComponentProps } from "react";
import remarkGfm from "remark-gfm";

type MarkdownProps = ComponentProps<typeof Markdown>;

/** 스트리밍 중 닫히지 않은 코드 펜스가 있으면 렌더용으로 임시로 닫아 부분 마크다운이 깨지지 않게 함 */
export function normalizePartialMarkdown(source: string): string {
  if (!source) return source;
  const fences = source.match(/```/g);
  if (!fences || fences.length % 2 === 0) return source;
  return `${source}\n\`\`\`\n`;
}

function PreBlock({ children, ...rest }: ComponentProps<"pre">) {
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);

  const copy = async () => {
    const text = preRef.current?.innerText ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="group relative my-3 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-700">
      <button
        type="button"
        onClick={() => void copy()}
        className="absolute top-2 right-2 z-10 rounded-lg border border-zinc-600 bg-zinc-800 px-2 py-1 text-xs font-medium text-zinc-100 opacity-90 transition hover:bg-zinc-700 hover:opacity-100"
        aria-label="코드 복사"
      >
        {copied ? "복사됨" : "복사"}
      </button>
      <pre
        ref={preRef}
        className="max-h-[min(70vh,32rem)] overflow-x-auto overflow-y-auto p-4 pt-11 text-[13px] leading-relaxed text-zinc-100 [&>code]:block [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit"
        {...rest}
      >
        {children}
      </pre>
    </div>
  );
}

function buildMarkdownComponents(): MarkdownProps["components"] {
  return {
    pre: PreBlock,
    code: ({ className, children, ...props }) => {
      const isFenced = /language-[\w-]+/.test(className ?? "");
      if (isFenced) {
        return (
          <code className={className} {...props}>
            {children}
          </code>
        );
      }
      return (
        <code
          className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.9em] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
          {...props}
        >
          {children}
        </code>
      );
    },
    p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0 leading-relaxed">{children}</p>,
    h1: ({ children }) => (
      <h1 className="mt-4 mb-2 border-b border-zinc-200 pb-1 text-lg font-semibold dark:border-zinc-600">
        {children}
      </h1>
    ),
    h2: ({ children }) => <h2 className="mt-3 mb-2 text-base font-semibold">{children}</h2>,
    h3: ({ children }) => <h3 className="mt-3 mb-1 text-base font-semibold">{children}</h3>,
    ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
    blockquote: ({ children }) => (
      <blockquote className="my-2 border-l-4 border-zinc-300 pl-4 text-zinc-600 italic dark:border-zinc-600 dark:text-zinc-400">
        {children}
      </blockquote>
    ),
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-600 underline underline-offset-2 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
      >
        {children}
      </a>
    ),
    hr: () => <hr className="my-4 border-zinc-200 dark:border-zinc-700" />,
    table: ({ children }) => (
      <div className="my-3 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
        <table className="w-full min-w-[16rem] border-collapse text-left text-base">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-zinc-100 dark:bg-zinc-800">{children}</thead>,
    th: ({ children }) => (
      <th className="border border-zinc-200 px-3 py-2 font-semibold dark:border-zinc-700">{children}</th>
    ),
    td: ({ children }) => (
      <td className="border border-zinc-200 px-3 py-2 align-top dark:border-zinc-700">{children}</td>
    ),
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  };
}

const MARKDOWN_COMPONENTS = buildMarkdownComponents();

type AssistantMarkdownProps = {
  content: string;
  /** 스트리밍 중이면 펜스 보정 적용 */
  isStreaming?: boolean;
};

export function AssistantMarkdown({ content, isStreaming }: AssistantMarkdownProps) {
  if (content.trim() === "" && isStreaming) {
    return <span className="text-zinc-400">…</span>;
  }

  const prepared = isStreaming ? normalizePartialMarkdown(content) : content;

  return (
    <div className="md-chat text-base leading-relaxed break-words text-zinc-900 dark:text-zinc-100">
      <Markdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
        {prepared}
      </Markdown>
    </div>
  );
}
