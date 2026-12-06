import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getSeo } from '../seo';

export function SeoHead({ seo }) {
    return (
        <>
            <title>{seo.title}</title>
            <link rel='canonical' href={seo.url} />
            {Object.entries(seo.meta).map(([name, content]) => (
                <meta key={name} {...(name.startsWith('og:') ? { property: name } : { name })} content={content} />
            ))}
            <script id='site-schema' type='application/ld+json'
                dangerouslySetInnerHTML={{ __html: JSON.stringify(seo.schema).replace(/</g, '\\u003c') }} />
        </>
    );
}

export default function Seo() {
    const { pathname } = useLocation();
    useEffect(() => {
        const seo = getSeo(pathname);
        document.title = seo.title;
        document.querySelector('link[rel="canonical"]').href = seo.url;
        for (const [name, content] of Object.entries(seo.meta)) {
            const attribute = name.startsWith('og:') ? 'property' : 'name';
            document.querySelector(`meta[${attribute}="${name}"]`).content = content;
        }
        document.getElementById('site-schema').textContent = JSON.stringify(seo.schema);
    }, [pathname]);
    return null;
}
