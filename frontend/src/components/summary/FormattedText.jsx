/** Renders summary text: lines starting with "- " become a bullet list, blank lines split paragraphs. */
function toBlocks(text) {
  const blocks = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { blocks.push({ type: 'p', text: para.join(' ') }); para = []; } };

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      flushPara();
      if (!list) { list = { type: 'ul', items: [] }; blocks.push(list); }
      list.items.push(bullet[1]);
    } else if (!line) {
      flushPara(); list = null;
    } else {
      list = null; para.push(line);
    }
  }
  flushPara();
  return blocks;
}

export default function FormattedText({ text }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-slate-700">
      {toBlocks(text).map((b, i) =>
        b.type === 'ul' ? (
          <ul key={i} className="list-disc space-y-1.5 pl-5">{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
        ) : (
          <p key={i}>{b.text}</p>
        )
      )}
    </div>
  );
}
