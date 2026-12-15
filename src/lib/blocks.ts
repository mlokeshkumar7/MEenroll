// Treats an HTML form as a list of movable blocks. <style> is kept but not listed.
function parse(html: string) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const kids = (n: ParentNode) => [...n.children].filter((e) => e.tagName !== 'STYLE');
  let root: ParentNode = t.content;
  while (kids(root).length === 1 && kids(root)[0].tagName === 'DIV' && kids(kids(root)[0]).length) root = kids(root)[0];
  return { t, blocks: kids(root) };
}
export const getBlocks = (html: string) => parse(html).blocks.map((b) => b.outerHTML);
export function moveBlock(html: string, i: number, step: -1 | 1) {
  const { t, blocks } = parse(html);
  const a = blocks[i], b = blocks[i + step];
  if (!a || !b) return html;
  if (step < 0) b.before(a); else b.after(a);
  return t.innerHTML;
}
export function setBlock(html: string, i: number, next: string) {
  const { t, blocks } = parse(html);
  if (!blocks[i]) return html;
  blocks[i].outerHTML = next;
  return t.innerHTML;
}
