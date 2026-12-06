import { renderToString, renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App from './App';
import { SeoHead } from './components/Seo';
import { getSeo } from './seo';

export { pages, siteUrl } from './seo';

export function renderPage(path) {
    return {
        html: renderToString(<StaticRouter location={path}><App /></StaticRouter>),
        head: renderToStaticMarkup(<SeoHead seo={getSeo(path)} />)
    };
}
