const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

async function checkBuild() {
    const titles = new Set();
    const routes = ['/', '/projects/', '/tools/', '/about/'];
    for (const route of routes) {
        const html = await fs.readFile(path.join('build', route.slice(1), 'index.html'), 'utf8');
        const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
        assert.ok(title, `Missing title: ${route}`);
        assert.ok(!titles.has(title), `Duplicate title: ${route}`);
        titles.add(title);
        assert.match(html, new RegExp(`<link rel="canonical" href="https://fitzjohn\\.dev${route}"`));
        assert.match(html, /<meta name="description" content="[^"]+"/);
        assert.equal((html.match(/<h1>/g) || []).length, 1, `Expected one main heading: ${route}`);
        assert.ok(!html.includes('sessionStorage.redirect'), `Unexpected 404 redirect: ${route}`);
        for (const link of routes) assert.ok(html.includes(`href="${link}"`), `Missing navigation: ${route} -> ${link}`);
        const schema = JSON.parse(html.match(/<script id="site-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        assert.equal(schema['@graph'].find((node) => node['@id'].endsWith('#webpage')).url, `https://fitzjohn.dev${route}`);
        for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
            const resource = match[1];
            if (/^(https?:|#)/.test(resource) || routes.includes(resource)) continue;
            assert.ok(resource.startsWith('/'), `Non-root-relative asset: ${resource}`);
            await fs.access(path.join('build', resource.slice(1)));
        }
    }
    const sitemap = await fs.readFile('build/sitemap.xml', 'utf8');
    assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]),
        routes.map((route) => `https://fitzjohn.dev${route}`));
    assert.equal((await fs.readFile('build/CNAME', 'utf8')).trim(), 'fitzjohn.dev');
    assert.match(await fs.readFile('build/robots.txt', 'utf8'), /Sitemap: https:\/\/fitzjohn.dev\/sitemap.xml/);
    assert.match(await fs.readFile('build/404.html', 'utf8'), /noindex, follow/);
    assert.match(await fs.readFile('build/home/index.html', 'utf8'), /rel="canonical" href="https:\/\/fitzjohn.dev\/"/);
    const manifest = JSON.parse(await fs.readFile('build/manifest.json', 'utf8'));
    for (const icon of [...manifest.icons, { src: '/favicon-48.png', sizes: '48x48' }, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
        const metadata = await sharp(path.join('build', icon.src.slice(1))).metadata();
        assert.equal(`${metadata.width}x${metadata.height}`, icon.sizes);
    }
    console.log('Verified prerendered content, metadata, navigation, assets, sitemap, custom domain, and icon dimensions.');
}

checkBuild().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
