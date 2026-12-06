<p align="center">
  <img alt="Header Image" src="./public/imgs/Fitzjohn-logos_black.png" width="400px"/>
</p>

# [FITZJOHN.dev](https://fitzjohn.dev)
William Fitzjohn's Portfolio and Interactive Resume

![React Badge](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Node Badge](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)

### Design
This app was designed first in Figma.\
`https://www.figma.com/file/KqhiGBA6MMOanEoq5Fddax/Personal-Website?node-id=0%3A1`

### Development
Use Node.js 22 and run from the repository root:

```sh
npm ci
npm start
```

### Deployment
GitHub Actions validates pull requests and deploys pushes to `main` to GitHub
Pages. You can also run the workflow manually from the Actions tab.

One-time setup: in **Settings > Pages > Build and deployment**, select
**GitHub Actions** as the source. Keep the custom domain `fitzjohn.dev` and
**Enforce HTTPS** enabled. No deployment secrets or manual `gh-pages` pushes
are needed. The build preserves `public/CNAME`.

```sh
npm run build
npm run check:build
npm run test:ci
```

The build generates complete HTML for `/`, `/projects/`, `/tools/`, and
`/about/`, with unique titles, descriptions, canonical URLs, social previews,
and structured data. React hydrates these pages for interactivity. `/home/`
is a legacy alias canonicalized to `/`. Assets use root-relative URLs so
direct visits to nested pages work on GitHub Pages.

### Search indexing

After deploying, verify the `fitzjohn.dev` domain in Google Search Console
and submit `https://fitzjohn.dev/sitemap.xml`. Use URL Inspection to check
and request indexing for the four canonical pages.

Google chooses sitelinks automatically; they cannot be forced with markup.
Clear headings, crawlable navigation, distinct page content, and the sitemap
help Google understand the site. Existing legitimate external links and
backlinks need no special SEO attributes; do not mark normal links `nofollow`.

Update page metadata in `src/seo.js` when changing page content. The build
generates the sitemap from the same route list. Favicon and touch/app icons
are generated from the existing personal logo by `npm run icons`.

Create React App's Jest resolver needs the `react-router/dom` mapping in
`package.json` for React Router 7's subpath export. React 18 and the legacy
build toolchain are intentionally retained rather than forcing major upgrades.
