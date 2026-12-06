/** @jest-environment node */

import { renderPage } from './prerender';
import { getSeo } from './seo';

test.each([
  ['/', 'William Fitzjohn', 'Building bold tools'],
  ['/projects/', 'Projects', 'RFP Gator'],
  ['/tools/', 'Tools', 'Waveform Viewer'],
  ['/about/', 'About', 'Bachelor of Computing']
])('renders %s content without browser APIs', (path, heading, content) => {
  const { html, head } = renderPage(path);
  expect(html).toContain(`<h1>${heading}</h1>`);
  expect(html.match(/<h1>/g)).toHaveLength(1);
  expect(html).toContain(content);
  for (const route of ['/', '/projects/', '/tools/', '/about/']) {
    expect(html).toContain(`href="${route}"`);
  }
  expect(head).toContain(`href="https://fitzjohn.dev${path}"`);
  expect(head).toContain('application/ld+json');
});

test('canonicalizes legacy home and slashless routes', () => {
  expect(getSeo('/home').url).toBe('https://fitzjohn.dev/');
  expect(getSeo('/home/').url).toBe('https://fitzjohn.dev/');
  expect(getSeo('/projects').url).toBe('https://fitzjohn.dev/projects/');
});

test('unknown routes show a real not-found page and are not indexed', () => {
  const { html, head } = renderPage('/missing/');
  expect(html).toContain('<h1>Page not found</h1>');
  expect(head).toContain('content="noindex, follow"');
});
