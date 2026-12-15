// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createMemoryRouter, useNavigate, useParams } from 'react-router-dom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A stand-in for the Wizard: it keeps typed text in state and moves to /customers/:id/edit, like the first auto-save does.
function Form() {
  const { id } = useParams(); const nav = useNavigate();
  const [text, setText] = useState('');
  return <div><span id="url">{id ?? 'new'}</span><input id="t" value={text} onChange={(e) => setText(e.target.value)} /><button id="go" onClick={() => nav('/customers/7/edit', { replace: true })}>go</button><span id="text">{text}</span></div>;
}

describe('routing used by the wizard', () => {
  it('keeps what was typed when the address changes from /customers/new to /customers/:id/edit', async () => {
    const router = createMemoryRouter([
      { path: 'customers/new', element: <Form key="wizard" /> },
      { path: 'customers/:id/edit', element: <Form key="wizard" /> },
    ], { initialEntries: ['/customers/new'] });
    const host = document.createElement('div'); document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(<RouterProvider router={router} />); });
    const input = host.querySelector('#t') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'Raydiant'); input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.querySelector('#text')!.textContent).toBe('Raydiant');
    await act(async () => { (host.querySelector('#go') as HTMLButtonElement).click(); });
    expect(host.querySelector('#url')!.textContent).toBe('7'); // the address changed…
    expect(host.querySelector('#text')!.textContent).toBe('Raydiant'); // …and the form kept its state
    act(() => root.unmount());
  });
});
