// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanCss, renderHtml, sanitizeHtml, sampleData } from './docgen';

const clean = (h: string) => sanitizeHtml(h);

describe('sanitizeHtml', () => {
  it('removes onerror from an image', () => {
    expect(clean('<img src=x onerror=alert(1)>')).not.toMatch(/onerror/i);
  });
  it('removes a javascript: link', () => {
    expect(clean('<a href="javascript:alert(1)">go</a>')).toBe('<a rel="noopener noreferrer">go</a>');
  });
  it('removes javascript: hidden with a tab or an entity (the old filter let this through)', () => {
    expect(clean('<a href="jav&#9;ascript:alert(1)">x</a>')).not.toMatch(/href/i);
    expect(clean('<a href="&#106;avascript:alert(1)">x</a>')).not.toMatch(/href/i);
    expect(clean('<a href=" JaVaScRiPt:alert(1)">x</a>')).not.toMatch(/href/i);
  });
  it('removes data: and vbscript: links', () => {
    expect(clean('<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>')).not.toMatch(/href/i);
    expect(clean('<a href="vbscript:msgbox(1)">x</a>')).not.toMatch(/href/i);
  });
  it('removes scripts, iframes, forms, svg handlers and inline event handlers', () => {
    const out = clean('<script>alert(1)</script><iframe src="https://evil.example"></iframe><form action="https://evil.example"><input></form><svg onload="alert(1)"><a xlink:href="javascript:alert(1)"><text>t</text></a></svg><p onclick="alert(1)" onmouseover="x">ok</p>');
    expect(out).not.toMatch(/<script|<iframe|<form|onload|onclick|onmouseover|javascript:/i);
    expect(out).toContain('ok');
  });
  it('never lets a template load anything from the internet (images, CSS @import, CSS url())', () => {
    expect(clean('<img src="https://evil.example/p.png">')).not.toMatch(/evil/);
    expect(clean('<img src="//evil.example/p.png">')).not.toMatch(/evil/);
    expect(clean('<style>@import url(https://evil.example/x.css); .a{background:url("https://evil.example/p.png")}</style><p>hi</p>')).not.toMatch(/evil/);
    expect(clean('<div style="background:url(https://evil.example/p.png)">x</div>')).not.toMatch(/evil/);
  });
  it('keeps what real templates need: styles, tables, classes, inline data images, ordinary links, {{tags}}', () => {
    const html = '<style>.doc{font-size:12pt}.doc td{border:1px solid #000}</style><div class="doc"><table><tr><td style="width:50%">{{legal_name}}</td></tr></table><img src="data:image/png;base64,iVBORw0KGgo=" alt="logo"><a href="https://www.indiapost.gov.in">site</a></div>';
    const out = clean(html);
    expect(out).toContain('.doc{font-size:12pt}');
    expect(out).toContain('<td style="width:50%">{{legal_name}}</td>');
    expect(out).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    expect(out).toContain('href="https://www.indiapost.gov.in"');
    expect(out).toContain('class="doc"');
  });
  it('is safe when a customer’s own text is merged into the page (HTML in a business name)', () => {
    const out = clean(renderHtml('<p>{{legal_name}}</p>', { ...sampleData(), legal_name: '<img src=x onerror=alert(1)>' }));
    expect(out).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>'); // shown as harmless text, never as an element
  });
  it('cleanCss strips @import and remote url() only', () => {
    expect(cleanCss('@import "a.css"; .a{background:url(http://x/y.png);color:red}')).toBe(' .a{background:none;color:red}');
    expect(cleanCss('.a{background:url(data:image/png;base64,AA==)}')).toBe('.a{background:url(data:image/png;base64,AA==)}');
  });
});
