const { build } = require('esbuild');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

async function prerender() {
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'fitzjohn-prerender-'));
    try {
        const bundle = path.join(temporary, 'render.cjs');
        await build({
            entryPoints: ['src/prerender.js'],
            outfile: bundle,
            bundle: true,
            platform: 'node',
            format: 'cjs',
            jsx: 'automatic',
            loader: { '.js': 'jsx', '.css': 'empty' },
            define: { 'process.env.NODE_ENV': '"production"' }
        });
        const { renderPage, pages, siteUrl } = require(bundle);
        const template = await fs.readFile('build/index.html', 'utf8');
        for (const route of [...pages.map((page) => page.path), '/home/', '/404/']) {
            const { html, head } = renderPage(route);
            const output = template
                .replace(/<meta name="seo-start"[^>]*>[\s\S]*?<meta name="seo-end"[^>]*>/, head)
                .replace('<div id="root"></div>', `<div id="root">${html}</div>`);
            if (!output.includes(html) || !output.includes(head)) {
                throw new Error(`Prerender placeholders missing for ${route}`);
            }
            const file = route === '/404/' ? 'build/404.html' : path.join('build', route.slice(1), 'index.html');
            await fs.mkdir(path.dirname(file), { recursive: true });
            await fs.writeFile(file, output);
        }
        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `  <url><loc>${siteUrl}${page.path}</loc></url>`).join('\n')}\n</urlset>\n`;
        await fs.writeFile('build/sitemap.xml', sitemap);
        await fs.writeFile('build/.nojekyll', '');
        console.log(`Prerendered ${pages.length} canonical pages, the home alias, and 404.`);
    } finally {
        await fs.rm(temporary, { recursive: true, force: true });
    }
}

prerender().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
